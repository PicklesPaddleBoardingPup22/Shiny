import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { usePageContext } from '../contexts/PageContext';
import { useAuth } from '../contexts/AuthContext';

const effortColors = {
  small: 'bg-green-100 text-green-700',
  medium: 'bg-amber-100 text-amber-700',
  large: 'bg-red-100 text-red-700',
};

const effortLabels = {
  small: 'Small',
  medium: 'Medium',
  large: 'Large',
};

const ratingEmojis = {
  stink_bomb: '💩',
  bunsen_burner: '🔬',
  chain_reaction: '⚗️',
  nuclear_fusion: '☢️',
};

const ratingLabels = {
  stink_bomb: 'Stink Bomb',
  bunsen_burner: 'Bunsen Burner',
  chain_reaction: 'Chain Reaction',
  nuclear_fusion: 'Nuclear Fusion',
};

const statusColors = {
  backlog: 'bg-blue-100 text-blue-700',
  promoted: 'bg-green-100 text-green-700',
  archived: 'bg-gray-100 text-gray-500',
};

const statusLabels = {
  backlog: 'Backlog',
  promoted: 'Promoted',
  archived: 'Archived',
};

export default function Backlog() {
  const navigate = useNavigate();
  const { setPageContext, clearPageContext } = usePageContext();
  const { user: currentUser } = useAuth();
  const [ideas, setIdeas] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('newest');
  const [menuOpenId, setMenuOpenId] = useState(null);

  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [editingIdea, setEditingIdea] = useState(null);
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    suggestedById: '',
    effortEstimate: '',
    tags: '',
  });
  const [saving, setSaving] = useState(false);
  const [upvotingId, setUpvotingId] = useState(null);
  const [ratingId, setRatingId] = useState(null);

  // Set page context
  useEffect(() => {
    setPageContext({ page_type: 'backlog' });
    return () => clearPageContext();
  }, [setPageContext, clearPageContext]);

  useEffect(() => {
    fetchIdeas();
    fetchUsers();
  }, [filter, sort]);

  const fetchUsers = () => {
    fetch('/api/users')
      .then(res => res.json())
      .then(data => setUsers(data))
      .catch(err => console.error('Failed to fetch users:', err));
  };

  const fetchIdeas = () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (filter !== 'all') params.append('status', filter);
    params.append('sort', sort);

    fetch(`/api/backlog?${params}`)
      .then(res => res.json())
      .then(data => {
        setIdeas(data);
        setLoading(false);
      })
      .catch(err => {
        setError('Failed to load backlog ideas');
        setLoading(false);
      });
  };

  const filters = [
    { key: 'all', label: 'All' },
    { key: 'backlog', label: 'Backlog' },
    { key: 'promoted', label: 'Promoted' },
    { key: 'archived', label: 'Archived' },
  ];

  const sortOptions = [
    { key: 'newest', label: 'Newest' },
    { key: 'upvotes', label: 'Most Upvoted' },
    { key: 'updated', label: 'Recently Updated' },
  ];

  // Modal handlers
  const openAddModal = () => {
    setEditingIdea(null);
    setFormData({
      name: '',
      description: '',
      suggestedById: currentUser?.id || '',
      effortEstimate: '',
      tags: '',
    });
    setShowModal(true);
  };

  const openEditModal = (idea) => {
    setEditingIdea(idea);
    setFormData({
      name: idea.name,
      description: idea.description || '',
      suggestedById: idea.suggestedById || '',
      effortEstimate: idea.effortEstimate || '',
      tags: idea.tags?.join(', ') || '',
    });
    setShowModal(true);
    setMenuOpenId(null);
  };

  const closeModal = () => {
    setShowModal(false);
    setEditingIdea(null);
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name.trim()) return;

    setSaving(true);

    const payload = {
      name: formData.name.trim(),
      description: formData.description.trim() || null,
      suggestedById: formData.suggestedById || null,
      effortEstimate: formData.effortEstimate || null,
      tags: formData.tags
        ? formData.tags.split(',').map(t => t.trim()).filter(Boolean)
        : [],
    };

    try {
      const url = editingIdea
        ? `/api/backlog/${editingIdea.id}`
        : '/api/backlog';
      const method = editingIdea ? 'PUT' : 'POST';

      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });

      if (!response.ok) throw new Error('Failed to save idea');

      closeModal();
      fetchIdeas();
    } catch (err) {
      console.error('Save error:', err);
    } finally {
      setSaving(false);
    }
  };

  const handleUpvote = async (ideaId) => {
    setUpvotingId(ideaId);
    try {
      const response = await fetch(`/api/backlog/${ideaId}/upvote`, {
        method: 'POST',
      });
      if (!response.ok) throw new Error('Failed to upvote');
      const updatedIdea = await response.json();

      // Update the idea in state without refetching all
      setIdeas(prev => prev.map(idea =>
        idea.id === ideaId ? updatedIdea : idea
      ));
    } catch (err) {
      console.error('Upvote error:', err);
    } finally {
      setTimeout(() => setUpvotingId(null), 300);
    }
  };

  const handleArchive = async (ideaId) => {
    setMenuOpenId(null);
    try {
      const response = await fetch(`/api/backlog/${ideaId}/archive`, {
        method: 'PATCH',
      });
      if (!response.ok) throw new Error('Failed to archive');
      // Refetch the list to ensure we have the latest state
      fetchIdeas();
    } catch (err) {
      console.error('Archive error:', err);
    }
  };

  const handlePromote = (ideaId) => {
    setMenuOpenId(null);
    navigate(`/experiments/new?fromIdea=${ideaId}`);
  };

  const handleDelete = async (ideaId) => {
    if (!confirm('Are you sure you want to delete this idea? This cannot be undone.')) {
      return;
    }
    setMenuOpenId(null);
    try {
      const response = await fetch(`/api/backlog/${ideaId}`, {
        method: 'DELETE',
      });
      if (!response.ok) {
        const data = await response.json();
        alert(data.error || 'Failed to delete idea');
        return;
      }
      fetchIdeas();
    } catch (err) {
      console.error('Delete error:', err);
      alert('Failed to delete idea');
    }
  };

  const handleRate = async (ideaId) => {
    setMenuOpenId(null);
    setRatingId(ideaId);
    try {
      const response = await fetch(`/api/backlog/${ideaId}/rate`, {
        method: 'POST',
      });
      if (!response.ok) throw new Error('Failed to rate');
      const updatedIdea = await response.json();
      setIdeas(prev => prev.map(idea =>
        idea.id === ideaId ? updatedIdea : idea
      ));
    } catch (err) {
      console.error('Rate error:', err);
    } finally {
      setRatingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
            <span>💡</span> Idea Backlog
          </h1>
          <p className="text-gray-500 mt-1">Ideas waiting to become experiments</p>
        </div>
        <button
          onClick={openAddModal}
          className="inline-flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg font-medium hover:bg-blue-700 transition-colors"
        >
          <span>+</span>
          Add Idea
        </button>
      </div>

      {/* Filters and Sort */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4">
        <div className="flex items-center justify-between flex-wrap gap-4">
          {/* Filter Tabs */}
          <div className="flex items-center gap-4">
            <span className="text-sm text-gray-500">Filter:</span>
            <div className="flex gap-2">
              {filters.map((f) => (
                <button
                  key={f.key}
                  onClick={() => setFilter(f.key)}
                  className={`px-3 py-1 rounded-full text-sm font-medium transition-colors ${
                    filter === f.key
                      ? 'bg-blue-100 text-blue-700'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Sort Dropdown */}
          <div className="flex items-center gap-2">
            <span className="text-sm text-gray-500">Sort:</span>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-gray-200 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            >
              {sortOptions.map((option) => (
                <option key={option.key} value={option.key}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Loading State */}
      {loading && (
        <div className="flex items-center justify-center h-64">
          <div className="text-center">
            <span className="text-4xl animate-pulse">💡</span>
            <p className="text-gray-500 mt-2">Loading ideas...</p>
          </div>
        </div>
      )}

      {/* Error State */}
      {error && !loading && (
        <div className="bg-red-50 text-red-600 p-4 rounded-lg">
          {error}
        </div>
      )}

      {/* Ideas List */}
      {!loading && !error && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-100">
          {ideas.length > 0 ? (
            <div className="divide-y divide-gray-100">
              {ideas.map((idea) => (
                <div
                  key={idea.id}
                  className={`p-6 hover:bg-gray-50 transition-colors ${
                    idea.status === 'archived' ? 'bg-gray-50' : ''
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      {/* Title Row */}
                      <div className="flex items-center gap-3 flex-wrap">
                        <h3 className={`font-semibold text-lg ${
                          idea.status === 'archived' ? 'text-gray-400' : 'text-gray-800'
                        }`}>
                          {idea.name}
                        </h3>
                        {idea.status !== 'backlog' && (
                          <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusColors[idea.status]}`}>
                            {statusLabels[idea.status]}
                          </span>
                        )}
                        {idea.effortEstimate && (
                          <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${effortColors[idea.effortEstimate]}`}>
                            {effortLabels[idea.effortEstimate]}
                          </span>
                        )}
                        {ratingId === idea.id ? (
                          <span className="text-lg animate-pulse">🧪</span>
                        ) : idea.claudeQuickRating && (
                          <span
                            className="text-lg"
                            title={ratingLabels[idea.claudeQuickRating]}
                          >
                            {ratingEmojis[idea.claudeQuickRating]}
                          </span>
                        )}
                      </div>

                      {/* Description */}
                      {idea.description && (
                        <p className={`mt-2 line-clamp-2 ${
                          idea.status === 'archived' ? 'text-gray-400' : 'text-gray-500'
                        }`}>
                          {idea.description}
                        </p>
                      )}

                      {/* Meta Row */}
                      <div className="flex items-center gap-4 mt-3 text-sm text-gray-500 flex-wrap">
                        {/* Suggested By */}
                        {idea.suggestedBy && (
                          <span className="flex items-center gap-1.5">
                            {idea.suggestedBy.profilePicUrl ? (
                              <img
                                src={idea.suggestedBy.profilePicUrl}
                                alt=""
                                className="w-5 h-5 rounded-full"
                              />
                            ) : (
                              <span className="w-5 h-5 rounded-full bg-gradient-to-br from-blue-400 to-red-400 flex items-center justify-center text-white text-xs">
                                {idea.suggestedBy.name[0]}
                              </span>
                            )}
                            {idea.suggestedBy.scientistName || idea.suggestedBy.name}
                          </span>
                        )}

                        {/* Upvotes */}
                        <button
                          onClick={() => handleUpvote(idea.id)}
                          disabled={upvotingId === idea.id}
                          className={`flex items-center gap-1 px-2 py-1 rounded-lg transition-all hover:bg-blue-50 hover:text-blue-600 ${
                            upvotingId === idea.id ? 'scale-110 text-blue-600' : ''
                          }`}
                        >
                          <span className={upvotingId === idea.id ? 'animate-bounce' : ''}>👍</span>
                          <span className={upvotingId === idea.id ? 'font-semibold text-blue-600' : ''}>
                            {idea.upvotes}
                          </span>
                        </button>

                        {/* Tags */}
                        {idea.tags && idea.tags.length > 0 && (
                          <div className="flex items-center gap-1">
                            {idea.tags.map((tag, idx) => (
                              <span
                                key={idx}
                                className="px-2 py-0.5 bg-gray-100 text-gray-600 rounded text-xs"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}

                        {/* Promoted Link */}
                        {idea.status === 'promoted' && idea.promotedToExperiment && (
                          <Link
                            to={`/experiments/${idea.promotedToExperiment.id}`}
                            className="text-blue-600 hover:text-blue-700 flex items-center gap-1"
                          >
                            <span>🧪</span>
                            View Experiment
                          </Link>
                        )}
                      </div>
                    </div>

                    {/* Actions Menu */}
                    <div className="relative ml-4">
                      <button
                        onClick={() => setMenuOpenId(menuOpenId === idea.id ? null : idea.id)}
                        className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                      >
                        •••
                      </button>
                      {menuOpenId === idea.id && (
                        <div
                          className="absolute right-0 top-full mt-1 w-48 bg-white rounded-lg shadow-lg border border-gray-200 py-1 z-50"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            onClick={() => openEditModal(idea)}
                            className="w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => handleArchive(idea.id)}
                            className="w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
                          >
                            {idea.status === 'archived' ? 'Unarchive' : 'Archive'}
                          </button>
                          {idea.status !== 'promoted' && (
                            <button
                              onClick={() => handleDelete(idea.id)}
                              className="w-full px-4 py-2 text-left text-sm text-red-600 hover:bg-red-50"
                            >
                              Delete
                            </button>
                          )}
                          {idea.status === 'backlog' && (
                            <>
                              <button
                                onClick={() => handleRate(idea.id)}
                                className="w-full px-4 py-2 text-left text-sm text-red-500 hover:bg-red-50"
                              >
                                {idea.claudeQuickRating ? '🔄 Re-rate Idea' : '🧪 Get Quick Rating'}
                              </button>
                              <button
                                onClick={() => handlePromote(idea.id)}
                                className="w-full px-4 py-2 text-left text-sm text-blue-600 hover:bg-blue-50"
                              >
                                Promote to Experiment
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-6">
              <div className="text-center py-12 text-gray-500">
                <span className="text-5xl mb-4 block">💭</span>
                <p className="text-lg">
                  {filter === 'all'
                    ? 'No ideas in the backlog yet'
                    : `No ${filter} ideas`}
                </p>
                <p className="text-sm mt-1">
                  {filter === 'all'
                    ? 'Add your first idea to start building your experiment pipeline!'
                    : 'Try changing the filter or add a new idea.'}
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Click outside to close menu */}
      {menuOpenId && (
        <div
          className="fixed inset-0 z-40"
          onClick={() => setMenuOpenId(null)}
        />
      )}

      {/* Add/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg">
            {/* Modal Header */}
            <div className="p-6 border-b border-gray-100">
              <h2 className="text-xl font-semibold text-gray-800 flex items-center gap-2">
                <span>💡</span>
                {editingIdea ? 'Edit Idea' : 'Add New Idea'}
              </h2>
            </div>

            {/* Modal Body */}
            <form onSubmit={handleSubmit}>
              <div className="p-6 space-y-4">
                {/* Name */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Idea Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    name="name"
                    value={formData.name}
                    onChange={handleChange}
                    placeholder="What's the idea?"
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                    required
                  />
                </div>

                {/* Description */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Description
                  </label>
                  <textarea
                    name="description"
                    value={formData.description}
                    onChange={handleChange}
                    rows={3}
                    placeholder="Describe the idea in more detail..."
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  />
                </div>

                {/* Suggested By */}
                {!editingIdea && (
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Suggested By
                    </label>
                    <select
                      name="suggestedById"
                      value={formData.suggestedById}
                      onChange={handleChange}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                    >
                      <option value="">Select person...</option>
                      {users.map((user) => (
                        <option key={user.id} value={user.id}>
                          {user.name} ({user.scientistName})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Effort Estimate */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Effort Estimate
                  </label>
                  <div className="flex gap-2">
                    {['small', 'medium', 'large'].map((effort) => (
                      <button
                        key={effort}
                        type="button"
                        onClick={() => setFormData(prev => ({
                          ...prev,
                          effortEstimate: prev.effortEstimate === effort ? '' : effort
                        }))}
                        className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                          formData.effortEstimate === effort
                            ? effortColors[effort] + ' ring-2 ring-offset-1 ring-gray-400'
                            : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                        }`}
                      >
                        {effortLabels[effort]}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Tags */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Tags
                  </label>
                  <input
                    type="text"
                    name="tags"
                    value={formData.tags}
                    onChange={handleChange}
                    placeholder="growth, mobile, api (comma-separated)"
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-400 mt-1">Separate tags with commas</p>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="p-6 border-t border-gray-100 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={closeModal}
                  className="px-4 py-2 text-gray-600 hover:text-gray-800 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || !formData.name.trim()}
                  className="px-6 py-2 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {saving ? 'Saving...' : editingIdea ? 'Save Changes' : 'Add Idea'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
