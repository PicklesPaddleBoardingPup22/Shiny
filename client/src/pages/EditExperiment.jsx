import { useState, useEffect } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';

function formatDateForInput(dateString) {
  if (!dateString) return '';
  return new Date(dateString).toISOString().split('T')[0];
}

export default function EditExperiment() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [users, setUsers] = useState([]);

  // Form state
  const [formData, setFormData] = useState({
    name: '',
    hypothesis: '',
    approach: '',
    startDate: '',
    endDate: '',
    budgetTime: '',
    budgetMoney: '',
    results: '',
    keyLearnings: '',
    highLearningValue: false,
  });

  const [kpis, setKpis] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [originalStatus, setOriginalStatus] = useState(null);
  const [suggestingTasks, setSuggestingTasks] = useState(false);

  useEffect(() => {
    // Fetch users for task assignment
    fetch('/api/users')
      .then(res => res.json())
      .then(data => setUsers(data))
      .catch(err => console.error('Failed to load users:', err));

    // Fetch experiment data
    fetch(`/api/experiments/${id}`)
      .then(res => {
        if (!res.ok) throw new Error('Experiment not found');
        return res.json();
      })
      .then(data => {
        setFormData({
          name: data.name || '',
          hypothesis: data.hypothesis || '',
          approach: data.approach || '',
          startDate: formatDateForInput(data.startDate),
          endDate: formatDateForInput(data.endDate),
          budgetTime: data.budgetTime || '',
          budgetMoney: data.budgetMoney || '',
          results: data.results || '',
          keyLearnings: data.keyLearnings || '',
          highLearningValue: data.highLearningValue || false,
        });
        // Load existing KPIs
        if (data.kpis && data.kpis.length > 0) {
          setKpis(data.kpis.map(k => ({
            id: k.id,
            name: k.name,
            targetValue: k.targetValue,
            priority: k.priority,
            actualValue: k.actualValue || '',
            achievedPercentage: k.achievedPercentage || '',
          })));
        } else {
          setKpis([{ name: '', targetValue: '', priority: 'primary' }]);
        }
        // Load existing tasks
        if (data.tasks && data.tasks.length > 0) {
          setTasks(data.tasks.map(t => ({
            id: t.id,
            description: t.description,
            taskType: t.taskType,
            ownerId: t.ownerId || '',
            status: t.status,
          })));
        } else {
          setTasks([{ description: '', taskType: 'human', ownerId: '' }]);
        }
        setOriginalStatus(data.status);
        setLoading(false);
      })
      .catch(err => {
        setError(err.message);
        setLoading(false);
      });
  }, [id]);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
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
          // Add suggested tasks, keeping any existing tasks
          const newTasks = result.tasks.map(t => ({
            description: t.description,
            taskType: t.taskType,
            ownerId: '',
            classifying: false,
            suggested: null,
          }));
          setTasks([...tasks, ...newTasks]);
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
          if (result.confidence === 'high' && !task.id) {
            // Only auto-apply for new tasks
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

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);

    if (!formData.name || !formData.hypothesis) {
      setError('Name and hypothesis are required');
      setSaving(false);
      return;
    }

    // Filter out empty KPIs and tasks
    const validKpis = kpis.filter(k => k.name && k.targetValue);
    const validTasks = tasks.filter(t => t.description);

    try {
      const res = await fetch(`/api/experiments/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: formData.name,
          hypothesis: formData.hypothesis,
          approach: formData.approach,
          startDate: formData.startDate,
          endDate: formData.endDate,
          budgetTime: formData.budgetTime,
          budgetMoney: formData.budgetMoney || null,
          results: formData.results,
          keyLearnings: formData.keyLearnings,
          highLearningValue: formData.highLearningValue,
          kpis: validKpis.map(k => ({
            id: k.id,
            name: k.name,
            targetValue: k.targetValue,
            priority: k.priority,
          })),
          tasks: validTasks.map(t => ({
            id: t.id,
            description: t.description,
            taskType: t.taskType,
            ownerId: t.ownerId || null,
          })),
        }),
      });

      if (!res.ok) throw new Error('Failed to update experiment');

      navigate(`/experiments/${id}`);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <span className="text-4xl animate-pulse">🧪</span>
          <p className="text-gray-500 mt-2">Loading experiment...</p>
        </div>
      </div>
    );
  }

  if (error && !formData.name) {
    return (
      <div className="max-w-3xl mx-auto">
        <div className="bg-red-50 text-red-600 p-6 rounded-lg text-center">
          <span className="text-4xl mb-4 block">🔍</span>
          <p className="text-lg font-medium">{error}</p>
          <Link to="/experiments" className="text-blue-600 hover:underline mt-2 inline-block">
            ← Back to Experiments
          </Link>
        </div>
      </div>
    );
  }

  const isCompleted = originalStatus === 'completed';

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Link
          to={`/experiments/${id}`}
          className="text-gray-500 hover:text-gray-700 transition-colors"
        >
          ← Back
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
            <span>✏️</span> Edit Experiment
          </h1>
          <p className="text-gray-500 mt-1">{formData.name}</p>
        </div>
      </div>

      {/* Error Alert */}
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Basic Info */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 space-y-4">
          <h2 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
            <span>📋</span> Basic Information
          </h2>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Experiment Name <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              name="name"
              value={formData.name}
              onChange={handleChange}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
              placeholder="e.g., LinkedIn Outreach Test"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Hypothesis <span className="text-red-500">*</span>
            </label>
            <textarea
              name="hypothesis"
              value={formData.hypothesis}
              onChange={handleChange}
              rows={3}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
              placeholder="If we do X, then Y will happen because Z..."
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Approach
            </label>
            <textarea
              name="approach"
              value={formData.approach}
              onChange={handleChange}
              rows={3}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
              placeholder="How will you test this hypothesis?"
            />
          </div>
        </div>

        {/* Timeline & Budget */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 space-y-4">
          <h2 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
            <span>📅</span> Timeline & Budget
          </h2>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Start Date
              </label>
              <input
                type="date"
                name="startDate"
                value={formData.startDate}
                onChange={handleChange}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                End Date
              </label>
              <input
                type="date"
                name="endDate"
                value={formData.endDate}
                onChange={handleChange}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Time Budget
              </label>
              <input
                type="text"
                name="budgetTime"
                value={formData.budgetTime}
                onChange={handleChange}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                placeholder="e.g., 2 weeks, 10 hours"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Money Budget ($)
              </label>
              <input
                type="number"
                name="budgetMoney"
                value={formData.budgetMoney}
                onChange={handleChange}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                placeholder="0"
                min="0"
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
            Primary KPIs are weighted 2x in final scoring.
          </p>

          <div className="space-y-3">
            {kpis.map((kpi, index) => (
              <div key={kpi.id || index} className="flex gap-3 items-start p-3 bg-gray-50 rounded-lg">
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
              <div key={task.id || index} className="p-3 bg-gray-50 rounded-lg space-y-2">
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
                      <option value="draft_for_review">📝 Draft</option>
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
                    <span>Suggested: <strong>{task.suggested.suggested_type === 'agent' ? '🤖 Agent' : task.suggested.suggested_type === 'draft_for_review' ? '📝 Draft' : '👤 Human'}</strong></span>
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

        {/* Results & Learnings (only for completed experiments) */}
        {isCompleted && (
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 space-y-4">
            <h2 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
              <span>📊</span> Results & Learnings
            </h2>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Results
              </label>
              <textarea
                name="results"
                value={formData.results}
                onChange={handleChange}
                rows={4}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                placeholder="Describe the outcomes of this experiment..."
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Key Learnings
              </label>
              <textarea
                name="keyLearnings"
                value={formData.keyLearnings}
                onChange={handleChange}
                rows={4}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                placeholder="What did you learn from this experiment?"
              />
            </div>

            <div className="flex items-start gap-3 p-4 bg-red-50 rounded-lg border border-red-200">
              <input
                type="checkbox"
                id="highLearningValue"
                name="highLearningValue"
                checked={formData.highLearningValue}
                onChange={handleChange}
                className="w-5 h-5 mt-0.5 rounded border-gray-300 text-red-500 focus:ring-red-500 cursor-pointer"
              />
              <label htmlFor="highLearningValue" className="cursor-pointer">
                <p className="font-medium text-gray-800 flex items-center gap-2">
                  <span>🔥</span> Spectacular Flameout
                </p>
                <p className="text-sm text-gray-500 mt-1">
                  Mark this if the experiment provided valuable learnings despite not meeting its goals.
                </p>
              </label>
            </div>
          </div>
        )}

        {/* Submit */}
        <div className="flex items-center justify-between pt-4">
          <Link
            to={`/experiments/${id}`}
            className="text-gray-500 hover:text-gray-700 transition-colors"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 bg-blue-600 text-white px-6 py-3 rounded-lg font-semibold hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {saving ? (
              <>
                <span className="animate-spin">⏳</span>
                Saving...
              </>
            ) : (
              <>
                <span>💾</span>
                Save Changes
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
