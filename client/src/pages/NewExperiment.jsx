import { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

export default function NewExperiment() {
  const { user: currentUser } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const fromIdeaId = searchParams.get('fromIdea');

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [sourceIdea, setSourceIdea] = useState(null);

  // Form state
  const [formData, setFormData] = useState({
    name: '',
    hypothesis: '',
    approach: '',
    startDate: '',
    endDate: '',
    budgetMoney: '',
  });

  const [kpis, setKpis] = useState([
    { name: '', targetValue: '', priority: 'primary' }
  ]);

  const [tasks, setTasks] = useState([
    { description: '', taskType: 'human', ownerId: '', classifying: false, suggested: null }
  ]);
  const [suggestingTasks, setSuggestingTasks] = useState(false);

  const [selectedOwners, setSelectedOwners] = useState([]);

  // Fetch users for task owner dropdown
  useEffect(() => {
    fetch('/api/users')
      .then(res => res.json())
      .then(data => setUsers(data))
      .catch(err => console.error('Failed to fetch users:', err));
  }, []);

  // Fetch source idea if coming from backlog
  useEffect(() => {
    if (fromIdeaId) {
      fetch(`/api/backlog/${fromIdeaId}`)
        .then(res => res.json())
        .then(idea => {
          setSourceIdea(idea);
          setFormData(prev => ({
            ...prev,
            name: idea.name || '',
            hypothesis: idea.description || '',
          }));
        })
        .catch(err => console.error('Failed to fetch idea:', err));
    }
  }, [fromIdeaId]);

  // Form handlers
  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  // KPI handlers
  const addKpi = () => {
    setKpis([...kpis, { name: '', targetValue: '', priority: 'secondary' }]);
  };

  const removeKpi = (index) => {
    if (kpis.length > 1) {
      setKpis(kpis.filter((_, i) => i !== index));
    }
  };

  const updateKpi = (index, field, value) => {
    const updated = [...kpis];
    updated[index][field] = value;
    setKpis(updated);
  };

  // Task handlers
  const addTask = () => {
    setTasks([...tasks, { description: '', taskType: 'human', ownerId: '', classifying: false, suggested: null }]);
  };

  const removeTask = (index) => {
    if (tasks.length > 1) {
      setTasks(tasks.filter((_, i) => i !== index));
    }
  };

  const updateTask = (index, field, value) => {
    const updated = [...tasks];
    updated[index][field] = value;
    setTasks(updated);
  };

  // Suggest tasks based on hypothesis and approach
  const suggestTasks = async () => {
    if (!formData.hypothesis.trim()) {
      alert('Please enter a hypothesis first');
      return;
    }

    setSuggestingTasks(true);
    try {
      const res = await fetch('/api/tasks/suggest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: formData.name,
          hypothesis: formData.hypothesis,
          approach: formData.approach,
        }),
      });

      if (res.ok) {
        const result = await res.json();
        if (result.tasks && result.tasks.length > 0) {
          // Add suggested tasks, keeping any existing non-empty tasks
          const existingTasks = tasks.filter(t => t.description.trim());
          const newTasks = result.tasks.map(t => ({
            description: t.description,
            taskType: t.taskType,
            ownerId: '',
            classifying: false,
            suggested: null,
          }));
          setTasks([...existingTasks, ...newTasks]);
        }
      }
    } catch (err) {
      console.error('Failed to suggest tasks:', err);
    } finally {
      setSuggestingTasks(false);
    }
  };

  // Auto-classify task type when description changes
  const classifyTask = async (index) => {
    const task = tasks[index];
    if (!task.description.trim() || task.description.length < 5) return;

    // Mark as classifying
    const updated = [...tasks];
    updated[index].classifying = true;
    setTasks(updated);

    try {
      const res = await fetch('/api/tasks/classify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description: task.description }),
      });

      if (res.ok) {
        const result = await res.json();
        setTasks(prev => {
          const newTasks = [...prev];
          newTasks[index].classifying = false;
          newTasks[index].suggested = result;
          // Auto-apply if confidence is high
          if (result.confidence === 'high') {
            newTasks[index].taskType = result.suggested_type;
          }
          return newTasks;
        });
      } else {
        setTasks(prev => {
          const newTasks = [...prev];
          newTasks[index].classifying = false;
          return newTasks;
        });
      }
    } catch (err) {
      console.error('Failed to classify task:', err);
      setTasks(prev => {
        const newTasks = [...prev];
        newTasks[index].classifying = false;
        return newTasks;
      });
    }
  };

  // Auto-select current user as lead owner when component mounts
  useEffect(() => {
    if (currentUser && selectedOwners.length === 0) {
      setSelectedOwners([currentUser.id]);
    }
  }, [currentUser]);

  // Owner handlers
  const toggleOwner = (userId) => {
    if (selectedOwners.includes(userId)) {
      setSelectedOwners(selectedOwners.filter(id => id !== userId));
    } else if (selectedOwners.length < 3) {
      setSelectedOwners([...selectedOwners, userId]);
    }
  };

  // Submit handler
  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    // Validate required fields and collect missing ones
    const missingFields = [];
    if (!formData.name) missingFields.push('Experiment Name');
    if (!formData.hypothesis) missingFields.push('Hypothesis');
    if (!formData.startDate) missingFields.push('Start Date');
    if (!formData.endDate) missingFields.push('End Date');

    // Filter out empty KPIs and tasks
    const validKpis = kpis.filter(k => k.name && k.targetValue);
    const validTasks = tasks.filter(t => t.description);

    if (validKpis.length === 0) missingFields.push('At least one KPI (with name and target)');
    if (selectedOwners.length === 0) missingFields.push('At least one Owner');

    if (missingFields.length > 0) {
      setError(`Please complete the following before creating your experiment:\n• ${missingFields.join('\n• ')}`);
      setLoading(false);
      // Scroll to top to show error
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    try {
      const response = await fetch('/api/experiments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          ...formData,
          budgetMoney: formData.budgetMoney || null,
          createdById: currentUser?.id,
          kpis: validKpis,
          tasks: validTasks.map(t => ({
            ...t,
            ownerId: t.ownerId || null,
          })),
          ownerIds: selectedOwners,
          fromIdeaId: fromIdeaId || null,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to create experiment');
      }

      const experiment = await response.json();
      navigate(`/experiments/${experiment.id}`);
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Link
          to={sourceIdea ? '/backlog' : '/experiments'}
          className="text-gray-500 hover:text-gray-700 transition-colors"
        >
          ← Back
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
            <span>🧪</span> {sourceIdea ? 'Promote to Experiment' : 'New Experiment'}
          </h1>
          <p className="text-gray-500 mt-1">
            {sourceIdea ? 'Turn your idea into a full experiment' : 'Design your next experiment'}
          </p>
        </div>
      </div>

      {/* Source Idea Banner */}
      {sourceIdea && (
        <div className="bg-blue-50 border border-blue-200 text-blue-700 px-4 py-3 rounded-lg flex items-center gap-2">
          <span>💡</span>
          <span>Creating experiment from idea: <strong>{sourceIdea.name}</strong></span>
        </div>
      )}

      {/* Error Alert */}
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg whitespace-pre-line">
          {error}
        </div>
      )}

      {/* Form */}
      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Basic Info */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 space-y-4">
          <h2 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
            <span>📋</span> Basic Info
          </h2>

          {/* Name */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Experiment Name <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              name="name"
              value={formData.name}
              onChange={handleChange}
              placeholder="e.g., Voice Agent Landing Page A/B Test"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
            />
          </div>

          {/* Hypothesis */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Hypothesis <span className="text-red-500">*</span>
            </label>
            <textarea
              name="hypothesis"
              value={formData.hypothesis}
              onChange={handleChange}
              rows={3}
              placeholder="If we [action], then [outcome], because [reason]."
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
            />
            <p className="text-xs text-gray-500 mt-1 flex items-start gap-1">
              <span>💡</span>
              <span>
                <strong>Good hypothesis formula:</strong> Action (what you're doing) → Outcome (measurable result) → Because (the assumption you're testing)
              </span>
            </p>
          </div>

          {/* Approach (optional) */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Approach <span className="text-gray-400 font-normal">(optional)</span>
            </label>
            <textarea
              name="approach"
              value={formData.approach}
              onChange={handleChange}
              rows={2}
              placeholder="How will you run this experiment? What's your methodology?"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
            />
          </div>

          {/* Owners */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Owners <span className="text-red-500">*</span>
              <span className="text-gray-400 font-normal ml-1">(select 1-3)</span>
            </label>
            <p className="text-xs text-gray-500 mb-2">
              First selected will be the lead owner.
            </p>
            <div className="flex flex-wrap gap-2">
              {users.map((user, index) => {
                const isSelected = selectedOwners.includes(user.id);
                const ownerIndex = selectedOwners.indexOf(user.id);
                const isLead = ownerIndex === 0;
                return (
                  <button
                    key={user.id}
                    type="button"
                    onClick={() => toggleOwner(user.id)}
                    disabled={!isSelected && selectedOwners.length >= 3}
                    className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 ${
                      isSelected
                        ? 'bg-blue-100 text-blue-700 ring-2 ring-blue-500'
                        : selectedOwners.length >= 3
                        ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                        : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                    }`}
                  >
                    <img
                      src={user.profilePicUrl || `/team/${user.name.toLowerCase()}.png`}
                      alt=""
                      className="w-5 h-5 rounded-full object-cover"
                    />
                    {user.name}
                    {isLead && <span className="text-xs bg-blue-200 px-1.5 py-0.5 rounded">Lead</span>}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Timeline & Budget */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 space-y-4">
          <h2 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
            <span>📅</span> Timeline & Budget
          </h2>

          <div className="grid grid-cols-2 gap-4">
            {/* Start Date */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Start Date <span className="text-red-500">*</span>
              </label>
              <input
                type="date"
                name="startDate"
                value={formData.startDate}
                onChange={handleChange}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
              />
            </div>

            {/* End Date */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                End Date <span className="text-red-500">*</span>
              </label>
              <input
                type="date"
                name="endDate"
                value={formData.endDate}
                onChange={handleChange}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
              />
            </div>

            {/* Budget Money */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Budget Required <span className="text-gray-400 font-normal">(optional)</span>
              </label>
              <input
                type="number"
                name="budgetMoney"
                value={formData.budgetMoney}
                onChange={handleChange}
                placeholder="e.g., 500"
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
              />
            </div>
          </div>
        </div>

        {/* KPIs */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
              <span>📊</span> Success Metrics (KPIs)
            </h2>
            <button
              type="button"
              onClick={addKpi}
              className="text-sm text-blue-600 hover:text-blue-700 font-medium"
            >
              + Add KPI
            </button>
          </div>

          <p className="text-xs text-gray-500">
            Primary KPIs are weighted 2x in final scoring. Add at least one KPI.
          </p>

          <div className="space-y-3">
            {kpis.map((kpi, index) => (
              <div key={index} className="flex gap-3 items-start p-3 bg-gray-50 rounded-lg">
                <div className="flex-1">
                  <input
                    type="text"
                    value={kpi.name}
                    onChange={(e) => updateKpi(index, 'name', e.target.value)}
                    placeholder="KPI name (e.g., Conversion rate)"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  />
                </div>
                <div className="w-40">
                  <input
                    type="text"
                    value={kpi.targetValue}
                    onChange={(e) => updateKpi(index, 'targetValue', e.target.value)}
                    placeholder="Target (e.g., 20%)"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => updateKpi(index, 'priority', kpi.priority === 'primary' ? 'secondary' : 'primary')}
                    className={`px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                      kpi.priority === 'primary'
                        ? 'bg-blue-100 text-blue-700'
                        : 'bg-gray-200 text-gray-600'
                    }`}
                  >
                    {kpi.priority === 'primary' ? '⭐ Primary' : 'Secondary'}
                  </button>
                  {kpis.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeKpi(index)}
                      className="text-gray-400 hover:text-red-500 transition-colors"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Tasks */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
              <span>✅</span> Tasks
            </h2>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={suggestTasks}
                disabled={suggestingTasks || !formData.hypothesis.trim()}
                className="text-sm text-blue-600 hover:text-blue-700 font-medium disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1"
              >
                {suggestingTasks ? (
                  <>
                    <span className="w-3 h-3 border-2 border-blue-400/30 border-t-blue-600 rounded-full animate-spin"></span>
                    Suggesting...
                  </>
                ) : (
                  <>
                    <span>🤖</span>
                    Suggest Tasks
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={addTask}
                className="text-sm text-blue-600 hover:text-blue-700 font-medium"
              >
                + Add Task
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {tasks.map((task, index) => (
              <div key={index} className="p-3 bg-gray-50 rounded-lg space-y-2">
                <div className="flex gap-3 items-start">
                  <div className="flex-1">
                    <input
                      type="text"
                      value={task.description}
                      onChange={(e) => updateTask(index, 'description', e.target.value)}
                      onBlur={() => classifyTask(index)}
                      placeholder="Task description"
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                    />
                  </div>
                  <div className="w-36 relative">
                    <select
                      value={task.taskType}
                      onChange={(e) => updateTask(index, 'taskType', e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white"
                    >
                      <option value="human">👤 Human</option>
                      <option value="agent">🤖 Agent</option>
                      <option value="draft_for_review">📝 Agent Draft</option>
                    </select>
                    {task.classifying && (
                      <span className="absolute right-10 top-2.5 text-xs animate-pulse">🤖</span>
                    )}
                  </div>
                  <div className="w-36">
                    <select
                      value={task.ownerId}
                      onChange={(e) => updateTask(index, 'ownerId', e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white"
                    >
                      <option value="">Unassigned</option>
                      {users.map(user => (
                        <option key={user.id} value={user.id}>
                          {user.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  {tasks.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeTask(index)}
                      className="text-gray-400 hover:text-red-500 transition-colors pt-2"
                    >
                      ✕
                    </button>
                  )}
                </div>
                {/* Classification suggestion */}
                {task.suggested && task.suggested.suggested_type !== task.taskType && (
                  <div className="flex items-center gap-2 text-xs text-gray-500 ml-0.5">
                    <span>💡</span>
                    <span>Suggested: <strong>{task.suggested.suggested_type === 'agent' ? '🤖 Agent' : task.suggested.suggested_type === 'draft_for_review' ? '📝 Agent Draft' : '👤 Human'}</strong></span>
                    <span className="text-gray-400">—</span>
                    <span className="italic">{task.suggested.reasoning}</span>
                    <button
                      type="button"
                      onClick={() => updateTask(index, 'taskType', task.suggested.suggested_type)}
                      className="text-blue-600 hover:text-blue-700 font-medium ml-1"
                    >
                      Apply
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Submit */}
        <div className="flex items-center justify-between pt-4">
          <Link
            to="/experiments"
            className="text-gray-500 hover:text-gray-700 transition-colors"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 bg-blue-600 text-white px-6 py-3 rounded-lg font-semibold hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? (
              <>
                <span className="animate-spin">⏳</span>
                Creating...
              </>
            ) : (
              <>
                <span>🧪</span>
                Create Experiment
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
