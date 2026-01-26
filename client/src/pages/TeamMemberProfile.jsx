import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { usePageContext } from '../contexts/PageContext';
import { useAuth } from '../contexts/AuthContext';

const ratingEmojis = {
  stink_bomb: '💩',
  bunsen_burner: '🔬',
  chain_reaction: '⚗️',
  nuclear_fusion: '☢️',
};

const statusColors = {
  draft: 'bg-gray-100 text-gray-700',
  active: 'bg-blue-100 text-blue-700',
  completed: 'bg-green-100 text-green-700',
};

const roleColors = {
  lead: 'bg-amber-100 text-amber-700',
  contributor: 'bg-blue-100 text-blue-700',
};

function formatDate(dateString) {
  return new Date(dateString).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export default function TeamMemberProfile() {
  const { id } = useParams();
  const { setPageContext, clearPageContext } = usePageContext();
  const { user: currentUser } = useAuth();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState('all');
  const [showAddSkill, setShowAddSkill] = useState(false);
  const [newSkill, setNewSkill] = useState('');
  const [addingSkill, setAddingSkill] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editForm, setEditForm] = useState({
    name: '',
    scientistName: '',
    bio: '',
    profilePicUrl: '',
  });
  const [saving, setSaving] = useState(false);

  // Fetch profile user
  useEffect(() => {
    fetch(`/api/users/${id}`)
      .then(res => {
        if (!res.ok) throw new Error('User not found');
        return res.json();
      })
      .then(data => {
        setUser(data);
        setLoading(false);
      })
      .catch(err => {
        setError(err.message);
        setLoading(false);
      });
  }, [id]);

  // Set page context when user loads
  useEffect(() => {
    if (user) {
      setPageContext({
        page_type: 'team_profile',
        user_id: id,
        user_name: user.name,
      });
    }
    return () => clearPageContext();
  }, [user, id, setPageContext, clearPageContext]);


  // Check if current user can edit skills (own profile or admin)
  const canEditSkills = currentUser && user && (
    currentUser.email === user.email || currentUser.email === 'erin@layercode.com'
  );

  // Check if this is the user's own profile
  const isOwnProfile = currentUser && user && currentUser.email === user.email;

  const openEditModal = () => {
    setEditForm({
      name: user.name || '',
      scientistName: user.scientistName || '',
      bio: user.bio || '',
      profilePicUrl: user.profilePicUrl || '',
    });
    setShowEditModal(true);
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!editForm.name.trim() || !editForm.scientistName.trim()) {
      alert('Name and Scientist Name are required');
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/users/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...editForm,
          currentUserEmail: currentUser.email,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        alert(data.error || 'Failed to update profile');
        return;
      }

      const updatedUser = await res.json();
      setUser({ ...user, ...updatedUser });
      setShowEditModal(false);
    } catch (err) {
      alert('Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  const handleAddSkill = async (e) => {
    e.preventDefault();
    if (!newSkill.trim() || !currentUser) return;

    setAddingSkill(true);
    try {
      const res = await fetch(`/api/users/${id}/skills`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          skill: newSkill.trim(),
          currentUserEmail: currentUser.email,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        alert(data.error || 'Failed to add skill');
        return;
      }

      const data = await res.json();
      setUser({ ...user, skills: data.skills });
      setNewSkill('');
      setShowAddSkill(false);
    } catch (err) {
      alert('Failed to add skill');
    } finally {
      setAddingSkill(false);
    }
  };

  const handleRemoveSkill = async (skillToRemove) => {
    if (!currentUser || !confirm(`Remove "${skillToRemove}" from skills?`)) return;

    try {
      const res = await fetch(`/api/users/${id}/skills`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          skill: skillToRemove,
          currentUserEmail: currentUser.email,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        alert(data.error || 'Failed to remove skill');
        return;
      }

      const data = await res.json();
      setUser({ ...user, skills: data.skills });
    } catch (err) {
      alert('Failed to remove skill');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <span className="text-4xl animate-pulse">👤</span>
          <p className="text-gray-500 mt-2">Loading profile...</p>
        </div>
      </div>
    );
  }

  if (error || !user) {
    return (
      <div className="max-w-3xl mx-auto">
        <div className="bg-red-50 text-red-600 p-6 rounded-lg text-center">
          <span className="text-4xl mb-4 block">🔍</span>
          <p className="text-lg font-medium">{error || 'User not found'}</p>
          <Link to="/team" className="text-blue-600 hover:underline mt-2 inline-block">
            ← Back to Team
          </Link>
        </div>
      </div>
    );
  }

  const filteredExperiments = user.experiments?.filter(exp => {
    if (filter === 'all') return true;
    return exp.status === filter;
  }) || [];

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Back Link */}
      <Link
        to="/team"
        className="inline-flex items-center gap-1 text-gray-500 hover:text-gray-700 text-sm"
      >
        ← Back to Team
      </Link>

      {/* Profile Header */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
        <div className="flex items-start gap-6">
          <img
            src={user.profilePicUrl || `/team/${user.name.toLowerCase()}.png`}
            alt={user.name}
            className="w-24 h-24 rounded-full object-cover shadow-lg"
          />
          <div className="flex-1">
            <div className="flex items-start justify-between">
              <div>
                <h1 className="text-2xl font-bold text-gray-800">{user.name}</h1>
                <p className="text-blue-600 font-medium text-lg">"{user.scientistName}"</p>
                {user.email && (
                  <a
                    href={`mailto:${user.email}`}
                    className="text-gray-500 text-sm hover:text-blue-600 mt-1 inline-block"
                  >
                    {user.email}
                  </a>
                )}
              </div>
              {isOwnProfile && (
                <button
                  onClick={openEditModal}
                  className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors flex items-center gap-2"
                >
                  <span>✏️</span> Edit Profile
                </button>
              )}
            </div>
            {user.bio && (
              <p className="text-gray-600 mt-3">{user.bio}</p>
            )}
          </div>
        </div>

        {/* Skills */}
        <div className="mt-6 pt-6 border-t border-gray-100">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-gray-700">Skills & Expertise</h3>
            {canEditSkills && !showAddSkill && (
              <button
                onClick={() => setShowAddSkill(true)}
                className="text-sm text-blue-600 hover:text-blue-700 font-medium"
              >
                + Add Skill
              </button>
            )}
          </div>

          {/* Add Skill Form */}
          {showAddSkill && (
            <form onSubmit={handleAddSkill} className="mb-4 flex gap-2">
              <input
                type="text"
                value={newSkill}
                onChange={(e) => setNewSkill(e.target.value)}
                placeholder="Enter a skill..."
                className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-800 bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                autoFocus
              />
              <button
                type="submit"
                disabled={!newSkill.trim() || addingSkill}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {addingSkill ? 'Adding...' : 'Add'}
              </button>
              <button
                type="button"
                onClick={() => { setShowAddSkill(false); setNewSkill(''); }}
                className="px-3 py-2 text-gray-500 hover:text-gray-700 text-sm"
              >
                Cancel
              </button>
            </form>
          )}

          {user.skills && user.skills.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {user.skills.map((skill, idx) => (
                <span
                  key={idx}
                  className={`px-3 py-1 bg-gradient-to-r from-blue-50 to-indigo-50 text-blue-700 rounded-full text-sm font-medium ${
                    canEditSkills ? 'group relative pr-7' : ''
                  }`}
                >
                  {skill}
                  {canEditSkills && (
                    <button
                      onClick={() => handleRemoveSkill(skill)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-blue-400 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                      title="Remove skill"
                    >
                      ×
                    </button>
                  )}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-gray-400 text-sm italic">No skills added yet.</p>
          )}
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 text-center">
          <div className="text-3xl font-bold text-blue-600">{user.stats?.experimentsLed || 0}</div>
          <div className="text-sm text-gray-500 mt-1">Experiments Led</div>
        </div>
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 text-center">
          <div className="text-3xl font-bold text-indigo-600">{user.stats?.experimentsContributed || 0}</div>
          <div className="text-sm text-gray-500 mt-1">Contributed To</div>
        </div>
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 text-center">
          <div className="text-3xl font-bold text-green-600">
            {user.stats?.successRate !== null ? `${user.stats.successRate}%` : '—'}
          </div>
          <div className="text-sm text-gray-500 mt-1">Success Rate</div>
        </div>
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 text-center">
          <div className="text-3xl font-bold text-amber-600">
            {user.stats?.avgScore !== null ? user.stats.avgScore : '—'}
          </div>
          <div className="text-sm text-gray-500 mt-1">Avg Score</div>
        </div>
      </div>

      {/* Experiments Section */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
            <span>🧪</span> Experiments
          </h2>
          <div className="flex gap-2">
            {['all', 'active', 'completed'].map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`px-3 py-1 rounded-full text-sm font-medium transition-colors ${
                  filter === f
                    ? 'bg-blue-100 text-blue-700'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                {f.charAt(0).toUpperCase() + f.slice(1)}
              </button>
            ))}
          </div>
        </div>

        {filteredExperiments.length > 0 ? (
          <div className="space-y-3">
            {filteredExperiments.map((exp) => (
              <Link
                key={exp.id}
                to={`/experiments/${exp.id}`}
                className="block p-4 rounded-lg bg-gray-50 hover:bg-gray-100 transition-colors"
              >
                <div className="flex items-center justify-between">
                  <div className="flex-1">
                    <h3 className="font-medium text-gray-800">{exp.name}</h3>
                    <p className="text-sm text-gray-500 mt-1">
                      {formatDate(exp.startDate)} — {formatDate(exp.endDate)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`text-xs px-2 py-1 rounded font-medium ${roleColors[exp.userRole]}`}>
                      {exp.userRole === 'lead' ? '👑 Lead' : '🤝 Contributor'}
                    </span>
                    <span className={`text-xs px-2 py-1 rounded font-medium ${statusColors[exp.status]}`}>
                      {exp.status.charAt(0).toUpperCase() + exp.status.slice(1)}
                    </span>
                    {exp.claudeRating && (
                      <span className="text-lg" title={exp.claudeRating}>
                        {ratingEmojis[exp.claudeRating]}
                      </span>
                    )}
                    {exp.status === 'completed' && exp.successScore && (
                      <span className="text-sm font-semibold text-gray-700">
                        {Math.round(parseFloat(exp.successScore))}%
                      </span>
                    )}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <div className="text-center py-8 text-gray-500">
            <span className="text-3xl block mb-2">🔬</span>
            <p>No {filter === 'all' ? '' : filter} experiments yet.</p>
          </div>
        )}
      </div>

      {/* Edit Profile Modal */}
      {showEditModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg">
            {/* Modal Header */}
            <div className="p-6 border-b border-gray-100">
              <h2 className="text-xl font-semibold text-gray-800 flex items-center gap-2">
                <span>✏️</span> Edit Profile
              </h2>
            </div>

            {/* Modal Body */}
            <form onSubmit={handleEditSubmit}>
              <div className="p-6 space-y-4">
                {/* Profile Picture URL */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Profile Picture URL
                  </label>
                  <input
                    type="url"
                    value={editForm.profilePicUrl}
                    onChange={(e) => setEditForm({ ...editForm, profilePicUrl: e.target.value })}
                    placeholder="https://example.com/photo.jpg"
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-400 mt-1">Leave empty to use default avatar</p>
                </div>

                {/* Name */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={editForm.name}
                    onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                    placeholder="Your name"
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                    required
                  />
                </div>

                {/* Scientist Name */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Scientist Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={editForm.scientistName}
                    onChange={(e) => setEditForm({ ...editForm, scientistName: e.target.value })}
                    placeholder="Your lab nickname"
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                    required
                  />
                </div>

                {/* Bio */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Bio
                  </label>
                  <textarea
                    value={editForm.bio}
                    onChange={(e) => setEditForm({ ...editForm, bio: e.target.value })}
                    rows={3}
                    placeholder="Tell us about yourself..."
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none resize-none"
                  />
                </div>

                {/* Email (read-only) */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    value={user.email}
                    disabled
                    className="w-full px-4 py-2 border border-gray-200 rounded-lg bg-gray-50 text-gray-500 cursor-not-allowed"
                  />
                  <p className="text-xs text-gray-400 mt-1">Email cannot be changed</p>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="p-6 border-t border-gray-100 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="px-4 py-2 text-gray-600 hover:text-gray-800 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || !editForm.name.trim() || !editForm.scientistName.trim()}
                  className="px-6 py-2 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
