import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { usePageContext } from '../contexts/PageContext';

const statusColors = {
  draft: 'bg-gray-100 text-gray-700',
  active: 'bg-green-100 text-green-700',
  completed: 'bg-blue-100 text-blue-700',
};

const statusLabels = {
  draft: 'Draft',
  active: 'Active',
  completed: 'Completed',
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

function formatDate(dateString) {
  return new Date(dateString).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function daysRemaining(endDate) {
  const end = new Date(endDate);
  const now = new Date();
  const diff = Math.ceil((end - now) / (1000 * 60 * 60 * 24));
  return diff;
}

export default function Experiments() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { setPageContext, clearPageContext } = usePageContext();
  const [experiments, setExperiments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Initialize filter from URL query param or default to 'all'
  const initialFilter = searchParams.get('status') || 'all';
  const [filter, setFilter] = useState(initialFilter);

  // Menu and modal state
  const [openMenuId, setOpenMenuId] = useState(null);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [experimentToDelete, setExperimentToDelete] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);
  const menuRef = useRef(null);

  // Set page context
  useEffect(() => {
    setPageContext({ page_type: 'experiments_list' });
    return () => clearPageContext();
  }, [setPageContext, clearPageContext]);

  useEffect(() => {
    fetchExperiments();
  }, [filter]);

  // Close menu when clicking outside
  useEffect(() => {
    function handleClickOutside(event) {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setOpenMenuId(null);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleReopenExperiment = async (expId, e) => {
    e.preventDefault();
    e.stopPropagation();
    setActionLoading(true);
    setOpenMenuId(null);
    try {
      const res = await fetch(`/api/experiments/${expId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'active' }),
      });
      if (!res.ok) throw new Error('Failed to re-open experiment');
      fetchExperiments();
    } catch (err) {
      alert(err.message);
    }
    setActionLoading(false);
  };

  const handleDeleteExperiment = async () => {
    if (!experimentToDelete) return;
    setActionLoading(true);
    try {
      const res = await fetch(`/api/experiments/${experimentToDelete.id}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Failed to delete experiment');
      setDeleteModalOpen(false);
      setExperimentToDelete(null);
      fetchExperiments();
    } catch (err) {
      alert(err.message);
    }
    setActionLoading(false);
  };

  const fetchExperiments = () => {
    setLoading(true);
    const url = filter === 'all'
      ? '/api/experiments'
      : `/api/experiments?status=${filter}`;

    fetch(url)
      .then(res => res.json())
      .then(data => {
        setExperiments(data);
        setLoading(false);
      })
      .catch(err => {
        setError('Failed to load experiments');
        setLoading(false);
      });
  };

  const filters = [
    { key: 'all', label: 'All' },
    { key: 'draft', label: 'Draft' },
    { key: 'active', label: 'Active' },
    { key: 'completed', label: 'Completed' },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
            <span>🧪</span> Experiments
          </h1>
          <p className="text-gray-500 mt-1">All your experiments in one place</p>
        </div>
        <Link
          to="/experiments/new"
          className="inline-flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg font-medium hover:bg-blue-700 transition-colors"
        >
          <span>+</span>
          New Experiment
        </Link>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4">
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
      </div>

      {/* Loading State */}
      {loading && (
        <div className="flex items-center justify-center h-64">
          <div className="text-center">
            <span className="text-4xl animate-pulse">🧪</span>
            <p className="text-gray-500 mt-2">Loading experiments...</p>
          </div>
        </div>
      )}

      {/* Error State */}
      {error && !loading && (
        <div className="bg-red-50 text-red-600 p-4 rounded-lg">
          {error}
        </div>
      )}

      {/* Experiments List */}
      {!loading && !error && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-100">
          {experiments.length > 0 ? (
            <div className="divide-y divide-gray-100">
              {experiments.map((exp) => {
                const days = daysRemaining(exp.endDate);
                const isOverdue = exp.status === 'active' && days < 0;
                const isUrgent = exp.status === 'active' && days >= 0 && days <= 3;

                return (
                  <div key={exp.id} className="relative">
                    <Link
                      to={`/experiments/${exp.id}`}
                      className="block p-6 hover:bg-gray-50 transition-colors"
                    >
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          <div className="flex items-center gap-3">
                            <h3 className="font-semibold text-gray-800 text-lg">
                              {exp.name}
                            </h3>
                            <span className={`px-2 py-1 rounded-full text-xs font-medium ${statusColors[exp.status]}`}>
                              {statusLabels[exp.status]}
                            </span>
                            {exp.claudeRating && (
                              <span className="text-xl" title={ratingLabels[exp.claudeRating]}>
                                {ratingEmojis[exp.claudeRating]}
                              </span>
                            )}
                          </div>
                          <p className="text-gray-500 mt-1 line-clamp-2">
                            {exp.hypothesis}
                          </p>
                          <div className="flex items-center gap-4 mt-3 text-sm text-gray-500">
                            {exp.owners && exp.owners.length > 0 ? (
                              <span className="flex items-center gap-1.5">
                                {exp.owners[0].user.profilePicUrl ? (
                                  <img
                                    src={exp.owners[0].user.profilePicUrl}
                                    alt=""
                                    className="w-5 h-5 rounded-full"
                                  />
                                ) : (
                                  <span className="w-5 h-5 rounded-full bg-gradient-to-br from-blue-400 to-red-400 flex items-center justify-center text-white text-xs">
                                    {exp.owners[0].user.name[0]}
                                  </span>
                                )}
                                {exp.owners[0].user.scientistName || exp.owners[0].user.name}
                                {exp.owners.length > 1 && (
                                  <span className="text-gray-400">+{exp.owners.length - 1}</span>
                                )}
                              </span>
                            ) : (
                              <span className="flex items-center gap-1">
                                <span>👤</span>
                                {exp.createdBy?.scientistName || exp.createdBy?.name}
                              </span>
                            )}
                            <span className="flex items-center gap-1">
                              <span>📅</span>
                              {formatDate(exp.startDate)} — {formatDate(exp.endDate)}
                            </span>
                            {exp._count && (
                              <>
                                <span className="flex items-center gap-1">
                                  <span>📊</span>
                                  {exp._count.kpis} KPIs
                                </span>
                                <span className="flex items-center gap-1">
                                  <span>✅</span>
                                  {exp._count.tasks} Tasks
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="ml-4 mr-10 flex items-start gap-3">
                          <div className="text-right">
                            {exp.status === 'active' && (
                              <span className={`text-sm font-medium ${
                                isOverdue ? 'text-red-500' : isUrgent ? 'text-amber-500' : 'text-gray-500'
                              }`}>
                                {isOverdue
                                  ? `${Math.abs(days)} days overdue`
                                  : `${days} days left`}
                              </span>
                            )}
                            {exp.status === 'completed' && exp.successScore !== null && (
                              <div>
                                <span className={`text-2xl font-bold ${
                                  parseFloat(exp.successScore) >= 80 ? 'text-green-600' : 'text-amber-600'
                                }`}>
                                  {parseFloat(exp.successScore).toFixed(0)}%
                                </span>
                                <p className="text-xs text-gray-400">Success</p>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </Link>

                    {/* Menu Button */}
                    <div
                      className="absolute top-4 right-4"
                      ref={openMenuId === exp.id ? menuRef : null}
                    >
                      <button
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setOpenMenuId(openMenuId === exp.id ? null : exp.id);
                        }}
                        className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                        title="More options"
                      >
                        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                          <path d="M10 6a2 2 0 110-4 2 2 0 010 4zM10 12a2 2 0 110-4 2 2 0 010 4zM10 18a2 2 0 110-4 2 2 0 010 4z" />
                        </svg>
                      </button>

                      {openMenuId === exp.id && (
                        <div className="absolute right-0 mt-1 w-56 bg-white rounded-xl shadow-xl border border-gray-100 py-2 z-20">
                          <button
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setOpenMenuId(null);
                              navigate(`/experiments/${exp.id}/edit`);
                            }}
                            className="w-full px-4 py-2.5 text-left hover:bg-gray-50 flex items-center gap-3 transition-colors text-gray-700"
                          >
                            <span>✏️</span>
                            <span>Edit Experiment Details</span>
                          </button>
                          {exp.status === 'completed' && (
                            <button
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setOpenMenuId(null);
                                navigate(`/experiments/${exp.id}/edit-results`);
                              }}
                              className="w-full px-4 py-2.5 text-left hover:bg-gray-50 flex items-center gap-3 transition-colors text-gray-700"
                            >
                              <span>📊</span>
                              <span>Edit Results</span>
                            </button>
                          )}
                          {exp.status === 'completed' && (
                            <>
                              <div className="border-t border-gray-100 my-1"></div>
                              <button
                                onClick={(e) => handleReopenExperiment(exp.id, e)}
                                disabled={actionLoading}
                                className="w-full px-4 py-2.5 text-left hover:bg-gray-50 flex items-center gap-3 transition-colors text-gray-700 disabled:opacity-50"
                              >
                                <span>🔄</span>
                                <span>Re-open Experiment</span>
                              </button>
                            </>
                          )}
                          <div className="border-t border-gray-100 my-1"></div>
                          <button
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setOpenMenuId(null);
                              setExperimentToDelete(exp);
                              setDeleteModalOpen(true);
                            }}
                            className="w-full px-4 py-2.5 text-left hover:bg-red-50 flex items-center gap-3 transition-colors text-red-600"
                          >
                            <span>🗑️</span>
                            <span>Delete Experiment</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-6">
              <div className="text-center py-12 text-gray-500">
                <span className="text-5xl mb-4 block">🧫</span>
                <p className="text-lg">
                  {filter === 'all'
                    ? 'No experiments yet'
                    : `No ${filter} experiments`}
                </p>
                <p className="text-sm mt-1">
                  {filter === 'all'
                    ? 'Create your first experiment to get started!'
                    : 'Try changing the filter or create a new experiment.'}
                </p>
                <Link
                  to="/experiments/new"
                  className="mt-4 inline-flex items-center gap-2 text-blue-600 hover:text-blue-700 font-medium"
                >
                  <span>🧪</span>
                  Create Experiment
                </Link>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteModalOpen && experimentToDelete && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full mx-4 overflow-hidden">
            <div className="p-6">
              <div className="flex items-center gap-4 mb-4">
                <div className="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center">
                  <span className="text-2xl">⚠️</span>
                </div>
                <div>
                  <h3 className="text-lg font-bold text-gray-800">Delete Experiment?</h3>
                  <p className="text-sm text-gray-500">This action cannot be undone</p>
                </div>
              </div>
              <p className="text-gray-600 mb-6">
                This experiment will no longer appear in your experiments list.
                <strong className="text-red-600"> All data from this experiment will be permanently erased</strong>,
                including results, KPIs, tasks, and chat history.
              </p>
              <p className="text-sm text-gray-500 mb-6">
                Are you sure you want to delete "<span className="font-medium">{experimentToDelete.name}</span>"?
              </p>
            </div>
            <div className="flex gap-3 px-6 py-4 bg-gray-50 border-t border-gray-100">
              <button
                onClick={() => {
                  setDeleteModalOpen(false);
                  setExperimentToDelete(null);
                }}
                disabled={actionLoading}
                className="flex-1 px-4 py-2.5 border border-gray-300 text-gray-700 rounded-lg font-medium hover:bg-gray-100 transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteExperiment}
                disabled={actionLoading}
                className="flex-1 px-4 py-2.5 bg-red-600 text-white rounded-lg font-medium hover:bg-red-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {actionLoading ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                    Deleting...
                  </>
                ) : (
                  <>
                    <span>🗑️</span>
                    Delete Permanently
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
