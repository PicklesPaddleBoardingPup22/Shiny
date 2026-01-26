import { useState, useEffect, useRef } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { usePageContext } from '../contexts/PageContext';
import ReactMarkdown from 'react-markdown';
import html2pdf from 'html2pdf.js';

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

const ratingDescriptions = {
  stink_bomb: 'Rethink this — missing too many fundamentals',
  bunsen_burner: 'Promising in some areas, but not a home run',
  chain_reaction: 'Solid experiment, worth running',
  nuclear_fusion: 'High potential across the board — prioritize this',
};

const taskTypeLabels = {
  human: '👤 Human',
  agent: '🤖 Agent',
  draft_for_review: '📝 Agent Draft',
};

function formatDate(dateString) {
  return new Date(dateString).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export default function ExperimentDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { setPageContext, clearPageContext } = usePageContext();
  const [experiment, setExperiment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);

  // Menu and modal state
  const [menuOpen, setMenuOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const menuRef = useRef(null);

  // Task execution state
  const [executingTaskId, setExecutingTaskId] = useState(null);
  const [taskOutputModal, setTaskOutputModal] = useState({ open: false, task: null });
  const [bulkExecuting, setBulkExecuting] = useState(false);
  const [bulkProgress, setBulkProgress] = useState({ current: 0, total: 0 });
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const pdfContentRef = useRef(null);

  // Task feedback state
  const [feedbackModal, setFeedbackModal] = useState({ open: false, task: null });
  const [feedbackMessages, setFeedbackMessages] = useState([]);
  const [feedbackInput, setFeedbackInput] = useState('');
  const [feedbackLoading, setFeedbackLoading] = useState(false);
  const feedbackMessagesEndRef = useRef(null);

  // Watch topics and signals state
  const [watchTopics, setWatchTopics] = useState([]);
  const [signals, setSignals] = useState([]);
  const [watchTopicsLoading, setWatchTopicsLoading] = useState(false);
  const [generatingTopics, setGeneratingTopics] = useState(false);
  const [showAddTopic, setShowAddTopic] = useState(false);
  const [newTopic, setNewTopic] = useState({ topic: '', keywords: '' });

  useEffect(() => {
    fetchExperiment();
    fetchWatchTopics();
    fetchSignals();
  }, [id]);

  const fetchWatchTopics = () => {
    fetch(`/api/experiments/${id}/watch-topics`)
      .then(res => res.json())
      .then(data => setWatchTopics(data))
      .catch(err => console.error('Failed to fetch watch topics:', err));
  };

  const fetchSignals = () => {
    fetch(`/api/experiments/${id}/signals`)
      .then(res => res.json())
      .then(data => setSignals(data))
      .catch(err => console.error('Failed to fetch signals:', err));
  };

  const handleGenerateWatchTopics = async () => {
    setGeneratingTopics(true);
    try {
      const res = await fetch(`/api/experiments/${id}/generate-watch-topics`, {
        method: 'POST',
      });
      if (!res.ok) throw new Error('Failed to generate watch topics');
      const data = await res.json();
      setWatchTopics(prev => [...data.watch_topics, ...prev]);
    } catch (err) {
      alert(err.message);
    }
    setGeneratingTopics(false);
  };

  const handleAddWatchTopic = async (e) => {
    e.preventDefault();
    if (!newTopic.topic.trim()) return;

    try {
      const res = await fetch(`/api/experiments/${id}/watch-topics`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: newTopic.topic.trim(),
          keywords: newTopic.keywords.split(',').map(k => k.trim()).filter(k => k),
        }),
      });
      if (!res.ok) throw new Error('Failed to add watch topic');
      const topic = await res.json();
      setWatchTopics(prev => [topic, ...prev]);
      setNewTopic({ topic: '', keywords: '' });
      setShowAddTopic(false);
    } catch (err) {
      alert(err.message);
    }
  };

  const handleToggleWatchTopic = async (topicId, currentActive) => {
    try {
      const res = await fetch(`/api/experiments/${id}/watch-topics/${topicId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !currentActive }),
      });
      if (!res.ok) throw new Error('Failed to toggle watch topic');
      const updated = await res.json();
      setWatchTopics(prev => prev.map(t => t.id === topicId ? updated : t));
    } catch (err) {
      alert(err.message);
    }
  };

  const handleDeleteWatchTopic = async (topicId) => {
    if (!confirm('Delete this watch topic?')) return;
    try {
      const res = await fetch(`/api/experiments/${id}/watch-topics/${topicId}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Failed to delete watch topic');
      setWatchTopics(prev => prev.filter(t => t.id !== topicId));
    } catch (err) {
      alert(err.message);
    }
  };

  const handleUpdateSignalStatus = async (signalId, status) => {
    try {
      const res = await fetch(`/api/experiments/${id}/signals/${signalId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, acknowledgedByEmail: 'erin@layercode.com' }),
      });
      if (!res.ok) throw new Error('Failed to update signal');
      const updated = await res.json();
      setSignals(prev => prev.map(s => s.id === signalId ? updated : s));
    } catch (err) {
      alert(err.message);
    }
  };

  // Set page context when experiment loads
  useEffect(() => {
    if (experiment) {
      setPageContext({
        page_type: 'experiment_detail',
        experiment_id: id,
        experiment_name: experiment.name,
      });
    }
    return () => clearPageContext();
  }, [experiment, id, setPageContext, clearPageContext]);

  // Close menu when clicking outside
  useEffect(() => {
    function handleClickOutside(event) {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const fetchExperiment = () => {
    fetch(`/api/experiments/${id}`)
      .then(res => {
        if (!res.ok) throw new Error('Experiment not found');
        return res.json();
      })
      .then(data => {
        setExperiment(data);
        setLoading(false);
      })
      .catch(err => {
        setError(err.message);
        setLoading(false);
      });
  };

  const handleStartExperiment = async () => {
    setActionLoading(true);
    try {
      const res = await fetch(`/api/experiments/${id}/start`, { method: 'POST' });
      if (!res.ok) throw new Error('Failed to start experiment');
      const updated = await res.json();
      setExperiment(updated);
    } catch (err) {
      alert(err.message);
    }
    setActionLoading(false);
  };

  const handleToggleTask = async (taskId, currentStatus) => {
    const newStatus = currentStatus === 'completed' ? 'pending' : 'completed';
    try {
      const res = await fetch(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      });
      if (!res.ok) throw new Error('Failed to update task');
      fetchExperiment();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleReopenExperiment = async () => {
    setActionLoading(true);
    setMenuOpen(false);
    try {
      const res = await fetch(`/api/experiments/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'active' }),
      });
      if (!res.ok) throw new Error('Failed to re-open experiment');
      const updated = await res.json();
      setExperiment(updated);
    } catch (err) {
      alert(err.message);
    }
    setActionLoading(false);
  };

  const handleDeleteExperiment = async () => {
    setActionLoading(true);
    try {
      const res = await fetch(`/api/experiments/${id}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Failed to delete experiment');
      navigate('/experiments');
    } catch (err) {
      alert(err.message);
      setActionLoading(false);
      setDeleteModalOpen(false);
    }
  };

  const [ratingLoading, setRatingLoading] = useState(false);

  const handleGetRating = async () => {
    setRatingLoading(true);
    try {
      const res = await fetch(`/api/experiments/${id}/rate`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to get rating');
      }
      setExperiment(data);
    } catch (err) {
      alert(err.message);
    }
    setRatingLoading(false);
  };

  const handleRunTask = async (task) => {
    setExecutingTaskId(task.id);
    try {
      const res = await fetch(`/api/tasks/${task.id}/execute`, {
        method: 'POST',
      });
      if (!res.ok) throw new Error('Failed to execute task');
      const result = await res.json();

      // Update experiment to get latest task data
      fetchExperiment();

      // Show the output modal
      setTaskOutputModal({
        open: true,
        task: {
          ...task,
          outputContent: result.output,
          outputType: result.outputType,
          executionNotes: result.executionNotes,
          status: result.status,
        },
      });
    } catch (err) {
      alert(err.message);
    } finally {
      setExecutingTaskId(null);
    }
  };

  const handleViewTaskOutput = (task) => {
    setTaskOutputModal({ open: true, task });
  };

  const handleDownloadPdf = async () => {
    if (!pdfContentRef.current) {
      alert('PDF content not ready. Please try again.');
      return;
    }
    setDownloadingPdf(true);

    const element = pdfContentRef.current;
    const taskName = taskOutputModal.task?.description?.substring(0, 50) || 'task-output';
    const fileName = `${taskName.replace(/[^a-z0-9]/gi, '-').toLowerCase()}.pdf`;

    const opt = {
      margin: [0.5, 0.5, 0.5, 0.5],
      filename: fileName,
      image: { type: 'jpeg', quality: 0.95 },
      html2canvas: {
        scale: 1.5,
        useCORS: true,
        logging: false,
        allowTaint: true,
      },
      jsPDF: { unit: 'in', format: 'letter', orientation: 'portrait' },
    };

    try {
      await html2pdf().set(opt).from(element).save();
    } catch (err) {
      console.error('PDF generation failed:', err);
      // Try a simpler configuration as fallback
      try {
        const simpleOpt = {
          margin: 0.5,
          filename: fileName,
          html2canvas: { scale: 1 },
          jsPDF: { unit: 'in', format: 'letter', orientation: 'portrait' },
        };
        await html2pdf().set(simpleOpt).from(element).save();
      } catch (fallbackErr) {
        console.error('PDF fallback also failed:', fallbackErr);
        alert('Failed to generate PDF. Try copying the content instead.');
      }
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleOpenFeedback = (task) => {
    setFeedbackModal({ open: true, task });
    setFeedbackMessages([
      {
        role: 'assistant',
        content: `I generated this output for the task "${task.description}". What would you like me to improve or change?`
      }
    ]);
    setFeedbackInput('');
  };

  const handleSubmitFeedback = async (e) => {
    e.preventDefault();
    if (!feedbackInput.trim() || feedbackLoading) return;

    const userMessage = feedbackInput.trim();
    setFeedbackInput('');
    setFeedbackMessages(prev => [...prev, { role: 'user', content: userMessage }]);
    setFeedbackLoading(true);

    try {
      const res = await fetch(`/api/experiments/${id}/tasks/${feedbackModal.task.id}/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ feedback: userMessage }),
      });

      if (!res.ok) throw new Error('Failed to process feedback');

      const data = await res.json();

      setFeedbackMessages(prev => [...prev, {
        role: 'assistant',
        content: data.message || "I've updated the output based on your feedback. You can close this window to see the changes."
      }]);

      // Refresh experiment data to get updated task output
      fetchExperiment();

      // Update the task in the feedback modal with new output
      setFeedbackModal(prev => ({
        ...prev,
        task: { ...prev.task, outputContent: data.updatedOutput, executionNotes: data.executionNotes }
      }));

    } catch (err) {
      console.error('Feedback error:', err);
      setFeedbackMessages(prev => [...prev, {
        role: 'assistant',
        content: 'Sorry, I encountered an error processing your feedback. Please try again.'
      }]);
    } finally {
      setFeedbackLoading(false);
    }
  };

  // Scroll feedback messages to bottom
  useEffect(() => {
    feedbackMessagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [feedbackMessages]);

  const handleRunAllAgentTasks = async () => {
    // Get all pending agent/draft_for_review tasks (only pending, not pending_review)
    const agentTasks = experiment.tasks?.filter(
      t => (t.taskType === 'agent' || t.taskType === 'draft_for_review') && t.status === 'pending'
    ) || [];

    if (agentTasks.length === 0) {
      alert('No pending agent tasks to run');
      return;
    }

    setBulkExecuting(true);
    setBulkProgress({ current: 0, total: agentTasks.length });

    for (let i = 0; i < agentTasks.length; i++) {
      const task = agentTasks[i];
      setBulkProgress({ current: i + 1, total: agentTasks.length });
      setExecutingTaskId(task.id);

      try {
        const res = await fetch(`/api/tasks/${task.id}/execute`, {
          method: 'POST',
        });
        if (!res.ok) {
          console.error(`Failed to execute task ${task.id}`);
        }
      } catch (err) {
        console.error(`Error executing task ${task.id}:`, err);
      }
    }

    setExecutingTaskId(null);
    setBulkExecuting(false);
    setBulkProgress({ current: 0, total: 0 });
    fetchExperiment(); // Refresh to get updated task states
  };

  const handleAcceptDraft = async (taskId) => {
    try {
      const res = await fetch(`/api/tasks/${taskId}/accept`, {
        method: 'POST',
      });
      if (!res.ok) throw new Error('Failed to accept draft');
      fetchExperiment();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleRejectDraft = async (taskId) => {
    try {
      const res = await fetch(`/api/tasks/${taskId}/reject`, {
        method: 'POST',
      });
      if (!res.ok) throw new Error('Failed to reject draft');
      fetchExperiment();
    } catch (err) {
      alert(err.message);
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

  if (error) {
    return (
      <div className="max-w-4xl mx-auto">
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

  const completedTasks = experiment.tasks?.filter(t => t.status === 'completed').length || 0;
  const totalTasks = experiment.tasks?.length || 0;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Link
          to="/experiments"
          className="text-gray-500 hover:text-gray-700 transition-colors"
        >
          ← Back
        </Link>
      </div>

      {/* Title & Status */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
        <div className="flex items-start justify-between gap-6">
          <div className="flex-1">
            <div className="flex items-center flex-wrap gap-3 mb-2">
              <h1 className="text-2xl font-bold text-gray-800">{experiment.name}</h1>
              <div className="flex items-center gap-4">
                <span className={`px-3 py-1 rounded-full text-sm font-medium ${statusColors[experiment.status]}`}>
                  {statusLabels[experiment.status]}
                </span>
                {experiment.claudeRating && (
                  <span className="text-2xl" title={ratingLabels[experiment.claudeRating]}>
                    {ratingEmojis[experiment.claudeRating]}
                  </span>
                )}
              </div>
            </div>
            <p className="text-gray-500 flex items-center gap-1">
              Created by
              <img
                src={experiment.createdBy?.profilePicUrl || `/team/${experiment.createdBy?.name?.toLowerCase()}.png`}
                alt=""
                className="w-5 h-5 rounded-full object-cover inline-block ml-1"
              />
              <span className="text-blue-600 font-medium">{experiment.createdBy?.scientistName}</span>
            </p>
          </div>

          {/* Action Buttons */}
          <div className="flex gap-2">
            {experiment.status === 'draft' && (
              <button
                onClick={handleStartExperiment}
                disabled={actionLoading}
                className="inline-flex items-center gap-2 bg-green-600 text-white px-4 py-2 rounded-lg font-medium hover:bg-green-700 transition-colors disabled:opacity-50"
              >
                <span>▶️</span>
                Start Experiment
              </button>
            )}
            {experiment.status === 'active' && (
              <button
                onClick={() => navigate(`/experiments/${id}/complete`)}
                className="inline-flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg font-medium hover:bg-blue-700 transition-colors"
              >
                <span>✅</span>
                Complete Experiment
              </button>
            )}
            {experiment.status === 'completed' && (
              <button
                onClick={() => navigate(`/experiments/${id}/report`)}
                className="inline-flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg font-medium hover:bg-blue-700 transition-colors"
              >
                <span>📊</span>
                View Report
              </button>
            )}

            {/* More Options Menu - Available for all statuses */}
            <div className="relative" ref={menuRef}>
              <button
                onClick={() => setMenuOpen(!menuOpen)}
                className="p-2 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
                title="More options"
              >
                <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                  <path d="M10 6a2 2 0 110-4 2 2 0 010 4zM10 12a2 2 0 110-4 2 2 0 010 4zM10 18a2 2 0 110-4 2 2 0 010 4z" />
                </svg>
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2 w-56 bg-white rounded-xl shadow-xl border border-gray-100 py-2 z-20">
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      navigate(`/experiments/${id}/edit`);
                    }}
                    className="w-full px-4 py-2.5 text-left hover:bg-gray-50 flex items-center gap-3 transition-colors text-gray-700"
                  >
                    <span>✏️</span>
                    <span>Edit Experiment Details</span>
                  </button>
                  {experiment.status === 'completed' && (
                    <button
                      onClick={() => {
                        setMenuOpen(false);
                        navigate(`/experiments/${id}/edit-results`);
                      }}
                      className="w-full px-4 py-2.5 text-left hover:bg-gray-50 flex items-center gap-3 transition-colors text-gray-700"
                    >
                      <span>📊</span>
                      <span>Edit Results</span>
                    </button>
                  )}
                  {experiment.status === 'completed' && (
                    <>
                      <div className="border-t border-gray-100 my-1"></div>
                      <button
                        onClick={handleReopenExperiment}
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
                    onClick={() => {
                      setMenuOpen(false);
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
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {deleteModalOpen && (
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
                This experiment will no longer appear in your completed experiments list.
                <strong className="text-red-600"> All data from this experiment will be permanently erased</strong>,
                including results, KPIs, tasks, and chat history.
              </p>
              <p className="text-sm text-gray-500 mb-6">
                Are you sure you want to delete "<span className="font-medium">{experiment.name}</span>"?
              </p>
            </div>
            <div className="flex gap-3 px-6 py-4 bg-gray-50 border-t border-gray-100">
              <button
                onClick={() => setDeleteModalOpen(false)}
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

      {/* Task Output Modal */}
      {taskOutputModal.open && taskOutputModal.task && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl shadow-2xl max-w-4xl w-full mx-4 max-h-[90vh] overflow-hidden flex flex-col">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-gray-100 bg-gradient-to-r from-blue-600 to-red-500">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center">
                    <span className="text-xl">🧪</span>
                  </div>
                  <div className="text-white">
                    <h3 className="text-lg font-bold">Task Report</h3>
                    <p className="text-sm text-white/80">
                      {taskOutputModal.task.outputType && (
                        <span className="bg-white/20 px-2 py-0.5 rounded text-xs mr-2">
                          {taskOutputModal.task.outputType}
                        </span>
                      )}
                      Generated by Shiny Labs
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setTaskOutputModal({ open: false, task: null })}
                  className="p-2 text-white/80 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Scrollable Content */}
            <div className="flex-1 overflow-y-auto">
              {/* PDF Content Area */}
              <div ref={pdfContentRef} className="bg-white">
                {/* PDF Header with branding */}
                <div className="px-8 pt-8 pb-4 border-b border-gray-100">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2">
                      <span className="text-2xl">🧪</span>
                      <span className="font-bold text-xl bg-gradient-to-r from-blue-600 to-red-500 bg-clip-text text-transparent">Shiny Labs</span>
                    </div>
                    <div className="text-right text-sm text-gray-500">
                      <p>Layercode</p>
                      <p>{new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</p>
                    </div>
                  </div>
                  <div className="bg-gray-50 rounded-lg p-4">
                    <h4 className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Task</h4>
                    <p className="text-gray-800 font-medium">{taskOutputModal.task.description}</p>
                  </div>
                  {taskOutputModal.task.executionNotes && (
                    <div className="mt-3 bg-amber-50 rounded-lg p-3 border-l-4 border-amber-400">
                      <p className="text-sm text-amber-800 italic">{taskOutputModal.task.executionNotes}</p>
                    </div>
                  )}
                </div>

                {/* Formatted Output */}
                <div className="px-8 py-6">
                  <div className="report-content">
                    <ReactMarkdown>{taskOutputModal.task.outputContent}</ReactMarkdown>
                  </div>
                </div>

                {/* PDF Footer */}
                <div className="px-8 py-4 border-t border-gray-100 bg-gray-50">
                  <div className="flex items-center justify-between text-xs text-gray-500">
                    <p>Generated by Shiny Labs - Layercode Experimentation Platform</p>
                    <p>Experiment: {experiment?.name}</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Footer with Actions */}
            <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 flex gap-3">
              <button
                onClick={handleDownloadPdf}
                disabled={downloadingPdf}
                className="flex-1 px-4 py-2.5 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {downloadingPdf ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                    Generating PDF...
                  </>
                ) : (
                  <>
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                    Download PDF
                  </>
                )}
              </button>
              {/* Give Feedback button for agent tasks */}
              {(taskOutputModal.task.taskType === 'agent' || taskOutputModal.task.taskType === 'draft_for_review') && (
                <button
                  onClick={() => {
                    const task = taskOutputModal.task;
                    setTaskOutputModal({ open: false, task: null });
                    handleOpenFeedback(task);
                  }}
                  className="px-6 py-2.5 bg-purple-600 text-white rounded-lg font-medium hover:bg-purple-700 transition-colors flex items-center justify-center gap-2"
                >
                  <span>💬</span>
                  Give Feedback
                </button>
              )}
              <button
                onClick={() => setTaskOutputModal({ open: false, task: null })}
                className="px-6 py-2.5 bg-gray-200 text-gray-700 rounded-lg font-medium hover:bg-gray-300 transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Task Feedback Modal */}
      {feedbackModal.open && feedbackModal.task && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl shadow-2xl max-w-4xl w-full mx-4 max-h-[90vh] overflow-hidden flex flex-col">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-gray-100 bg-gradient-to-r from-purple-600 to-blue-500">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center">
                    <span className="text-xl">💬</span>
                  </div>
                  <div className="text-white">
                    <h3 className="text-lg font-bold">Refine Output</h3>
                    <p className="text-sm text-white/80 truncate max-w-md">
                      {feedbackModal.task.description}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setFeedbackModal({ open: false, task: null })}
                  className="p-2 text-white/80 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Two-column layout */}
            <div className="flex-1 flex overflow-hidden">
              {/* Left: Current Output Preview */}
              <div className="w-1/2 border-r border-gray-200 overflow-y-auto bg-gray-50">
                <div className="p-4 border-b border-gray-200 bg-white sticky top-0">
                  <h4 className="font-medium text-gray-700 flex items-center gap-2">
                    <span>📄</span> Current Output
                  </h4>
                </div>
                <div className="p-4">
                  <div className="report-content text-sm">
                    <ReactMarkdown>{feedbackModal.task.outputContent}</ReactMarkdown>
                  </div>
                </div>
              </div>

              {/* Right: Chat Interface */}
              <div className="w-1/2 flex flex-col">
                <div className="p-4 border-b border-gray-200 bg-white">
                  <h4 className="font-medium text-gray-700 flex items-center gap-2">
                    <span>🤖</span> Chat with Agent
                  </h4>
                </div>

                {/* Messages */}
                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                  {feedbackMessages.map((msg, idx) => (
                    <div
                      key={idx}
                      className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[85%] px-4 py-2 rounded-2xl text-sm ${
                          msg.role === 'user'
                            ? 'bg-purple-600 text-white rounded-br-md'
                            : 'bg-gray-100 text-gray-800 rounded-bl-md'
                        }`}
                      >
                        <p className="whitespace-pre-wrap">{msg.content}</p>
                      </div>
                    </div>
                  ))}
                  {feedbackLoading && (
                    <div className="flex justify-start">
                      <div className="bg-gray-100 text-gray-800 px-4 py-2 rounded-2xl rounded-bl-md">
                        <div className="flex items-center gap-1">
                          <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></span>
                          <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></span>
                          <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></span>
                        </div>
                      </div>
                    </div>
                  )}
                  <div ref={feedbackMessagesEndRef} />
                </div>

                {/* Input */}
                <form onSubmit={handleSubmitFeedback} className="p-4 border-t border-gray-200 bg-white">
                  <div className="flex items-end gap-2">
                    <textarea
                      value={feedbackInput}
                      onChange={(e) => setFeedbackInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleSubmitFeedback(e);
                        }
                      }}
                      placeholder="Tell me what to change or improve..."
                      rows={2}
                      className="flex-1 px-4 py-2 border border-gray-200 rounded-xl resize-none focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent text-sm"
                    />
                    <button
                      type="submit"
                      disabled={!feedbackInput.trim() || feedbackLoading}
                      className="px-4 py-2 bg-purple-600 text-white rounded-xl hover:bg-purple-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                      </svg>
                    </button>
                  </div>
                  <p className="text-xs text-gray-400 mt-2">
                    Press Enter to send, Shift+Enter for new line
                  </p>
                </form>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column - Main Info */}
        <div className="lg:col-span-2 space-y-6">
          {/* Hypothesis */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
                <span>💡</span> Hypothesis
              </h2>
              <Link
                to={`/experiments/${id}/edit`}
                className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                title="Edit hypothesis"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                </svg>
              </Link>
            </div>
            <p className="text-gray-700 bg-blue-50 p-4 rounded-lg border-l-4 border-blue-500">
              {experiment.hypothesis}
            </p>
          </div>

          {/* Approach (if provided) */}
          {experiment.approach && (
            <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
                  <span>🔬</span> Approach
                </h2>
                <Link
                  to={`/experiments/${id}/edit`}
                  className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                  title="Edit approach"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                  </svg>
                </Link>
              </div>
              <p className="text-gray-700">{experiment.approach}</p>
            </div>
          )}

          {/* KPIs */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
                <span>📊</span> Success Metrics (KPIs)
              </h2>
              <Link
                to={`/experiments/${id}/edit`}
                className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                title="Edit KPIs"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                </svg>
              </Link>
            </div>
            {experiment.kpis && experiment.kpis.length > 0 ? (
              <div className="space-y-3">
                {experiment.kpis.map((kpi) => (
                  <div
                    key={kpi.id}
                    className="flex items-center justify-between p-3 bg-gray-50 rounded-lg"
                  >
                    <div className="flex items-center gap-3">
                      <span className={`px-2 py-1 rounded text-xs font-medium whitespace-nowrap ${
                        kpi.priority === 'primary'
                          ? 'bg-blue-100 text-blue-700'
                          : 'bg-gray-200 text-gray-600'
                      }`}>
                        {kpi.priority === 'primary' ? '⭐ Primary' : 'Secondary'}
                      </span>
                      <span className="font-medium text-gray-800">{kpi.name}</span>
                    </div>
                    <div className="text-right">
                      <p className="text-sm text-gray-500">Target: <span className="font-medium text-gray-800">{kpi.targetValue}</span></p>
                      {kpi.actualValue && (
                        <p className="text-sm">
                          Actual: <span className={`font-medium ${
                            kpi.achievedPercentage >= 80 ? 'text-green-600' : 'text-amber-600'
                          }`}>{kpi.actualValue}</span>
                          {kpi.achievedPercentage !== null && (
                            <span className="text-gray-400 ml-1">({kpi.achievedPercentage}%)</span>
                          )}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-gray-500 text-center py-4">No KPIs defined</p>
            )}
          </div>

          {/* Tasks */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
                <span>✅</span> Tasks
              </h2>
              <div className="flex items-center gap-3">
                <Link
                  to={`/experiments/${id}/edit`}
                  className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                  title="Edit tasks"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                  </svg>
                </Link>
                {totalTasks > 0 && (
                  <span className="text-sm text-gray-500">
                    {completedTasks}/{totalTasks} completed
                  </span>
                )}
                {/* Run All Agent Tasks button */}
                {experiment.status === 'active' && experiment.tasks?.some(
                  t => (t.taskType === 'agent' || t.taskType === 'draft_for_review') && t.status === 'pending'
                ) && (
                  <button
                    onClick={handleRunAllAgentTasks}
                    disabled={bulkExecuting || executingTaskId}
                    className="inline-flex items-center gap-2 px-3 py-1.5 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {bulkExecuting ? (
                      <>
                        <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                        Running {bulkProgress.current} of {bulkProgress.total}...
                      </>
                    ) : (
                      <>
                        <span>▶️</span>
                        Run All Agent Tasks
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
            {experiment.tasks && experiment.tasks.length > 0 ? (
              <div className="space-y-2">
                {experiment.tasks.map((task) => (
                  <div
                    key={task.id}
                    className={`p-3 rounded-lg transition-colors ${
                      task.status === 'completed' ? 'bg-green-50' :
                      task.status === 'pending_review' ? 'bg-amber-50 border border-amber-200' : 'bg-gray-50'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      {experiment.status === 'active' && (
                        <input
                          type="checkbox"
                          checked={task.status === 'completed'}
                          onChange={() => handleToggleTask(task.id, task.status)}
                          className="w-5 h-5 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                        />
                      )}
                      {experiment.status !== 'active' && (
                        <span className={`w-5 h-5 flex items-center justify-center rounded ${
                          task.status === 'completed' ? 'bg-green-500 text-white' : 'bg-gray-300'
                        }`}>
                          {task.status === 'completed' && '✓'}
                        </span>
                      )}
                      <span className={`flex-1 ${task.status === 'completed' ? 'line-through text-gray-400' : 'text-gray-700'}`}>
                        {task.description}
                      </span>
                      <span className="text-xs text-gray-500 bg-white px-2 py-1 rounded">
                        {taskTypeLabels[task.taskType]}
                      </span>
                      {task.status === 'pending_review' && (
                        <span className="text-xs text-amber-700 bg-amber-100 px-2 py-1 rounded font-medium">
                          ⏳ Needs Review
                        </span>
                      )}
                      {task.owner && (
                        <span className="text-xs text-blue-600 bg-blue-50 px-2 py-1 rounded">
                          {task.owner.name}
                        </span>
                      )}
                      {/* Run button for agent/draft_for_review tasks in pending status */}
                      {experiment.status === 'active' && (task.taskType === 'agent' || task.taskType === 'draft_for_review') && task.status === 'pending' && (
                        <button
                          onClick={() => handleRunTask(task)}
                          disabled={executingTaskId === task.id}
                          className="inline-flex items-center gap-1 px-3 py-1 text-xs font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {executingTaskId === task.id ? (
                            <>
                              <span className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                              Running...
                            </>
                          ) : (
                            <>
                              <span>▶️</span>
                              Run
                            </>
                          )}
                        </button>
                      )}
                      {/* View output button for tasks with output */}
                      {task.outputContent && (
                        <button
                          onClick={() => handleViewTaskOutput(task)}
                          className="inline-flex items-center gap-1 px-3 py-1 text-xs font-medium bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition-colors"
                        >
                          <span>📄</span>
                          View Output
                        </button>
                      )}
                      {/* Give Feedback button for agent tasks with output */}
                      {task.outputContent && (task.taskType === 'agent' || task.taskType === 'draft_for_review') && (
                        <button
                          onClick={() => handleOpenFeedback(task)}
                          className="inline-flex items-center gap-1 px-3 py-1 text-xs font-medium bg-purple-100 text-purple-700 rounded-lg hover:bg-purple-200 transition-colors"
                        >
                          <span>💬</span>
                          Give Feedback
                        </button>
                      )}
                      {/* Accept/Reject buttons for pending_review tasks */}
                      {experiment.status === 'active' && task.status === 'pending_review' && (
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleAcceptDraft(task.id)}
                            className="inline-flex items-center gap-1 px-3 py-1 text-xs font-medium bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors"
                          >
                            <span>✓</span>
                            Accept
                          </button>
                          <button
                            onClick={() => handleRejectDraft(task.id)}
                            className="inline-flex items-center gap-1 px-3 py-1 text-xs font-medium bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors"
                          >
                            <span>✗</span>
                            Reject
                          </button>
                        </div>
                      )}
                    </div>
                    {/* Execution notes preview */}
                    {task.executionNotes && (
                      <p className="mt-2 ml-8 text-xs text-gray-500 italic">
                        {task.executionNotes}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-gray-500 text-center py-4">No tasks defined</p>
            )}
          </div>

          {/* Monitoring Section (for active experiments) */}
          {experiment.status === 'active' && (
            <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
              <div className="flex items-center justify-between mb-1">
                <h2 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
                  <span>🔭</span> Monitoring
                </h2>
                <div className="flex gap-2">
                  {!showAddTopic && (
                    <button
                      onClick={() => setShowAddTopic(true)}
                      className="text-sm text-blue-600 hover:text-blue-700 font-medium"
                    >
                      + Add Topic
                    </button>
                  )}
                  <button
                    onClick={handleGenerateWatchTopics}
                    disabled={generatingTopics}
                    className="text-sm text-blue-600 hover:text-blue-700 font-medium disabled:opacity-50"
                  >
                    {generatingTopics ? '🤖 Generating...' : '🤖 Suggest Topics'}
                  </button>
                </div>
              </div>
              <p className="text-sm text-gray-500 mb-4">Up to 2 Slack alerts per day will be sent to #finding-pmf</p>

              {/* Add Topic Form */}
              {showAddTopic && (
                <form onSubmit={handleAddWatchTopic} className="mb-4 p-4 bg-gray-50 rounded-lg">
                  <div className="space-y-3">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Topic</label>
                      <input
                        type="text"
                        value={newTopic.topic}
                        onChange={(e) => setNewTopic({ ...newTopic, topic: e.target.value })}
                        placeholder="e.g., Vapi product updates"
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-800 bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                        autoFocus
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Keywords (comma-separated)</label>
                      <input
                        type="text"
                        value={newTopic.keywords}
                        onChange={(e) => setNewTopic({ ...newTopic, keywords: e.target.value })}
                        placeholder="e.g., Vapi, voice AI, new features"
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-800 bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={!newTopic.topic.trim()}
                        className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        Add Topic
                      </button>
                      <button
                        type="button"
                        onClick={() => { setShowAddTopic(false); setNewTopic({ topic: '', keywords: '' }); }}
                        className="px-4 py-2 text-gray-500 hover:text-gray-700 text-sm"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {/* Signals Alert Banner */}
              {signals.filter(s => s.status === 'new').length > 0 && (
                <div className="mb-4 p-3 bg-amber-50 border border-amber-200 rounded-lg">
                  <div className="flex items-center gap-2 text-amber-800">
                    <span>🔔</span>
                    <span className="font-medium">
                      {signals.filter(s => s.status === 'new').length} new signal{signals.filter(s => s.status === 'new').length !== 1 ? 's' : ''} detected
                    </span>
                  </div>
                </div>
              )}

              {/* Signals List */}
              {signals.length > 0 && (
                <div className="mb-4">
                  <h3 className="text-sm font-semibold text-gray-700 mb-2">Recent Signals</h3>
                  <div className="space-y-2">
                    {signals.slice(0, 5).map(signal => (
                      <div
                        key={signal.id}
                        className={`p-3 rounded-lg border ${
                          signal.status === 'new'
                            ? 'bg-amber-50 border-amber-200'
                            : signal.status === 'dismissed'
                            ? 'bg-gray-50 border-gray-200 opacity-60'
                            : 'bg-gray-50 border-gray-200'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1">
                            <div className="flex items-center gap-2 mb-1">
                              <span className={`text-xs px-2 py-0.5 rounded font-medium ${
                                signal.urgency === 'high'
                                  ? 'bg-red-100 text-red-700'
                                  : signal.urgency === 'medium'
                                  ? 'bg-amber-100 text-amber-700'
                                  : 'bg-gray-100 text-gray-700'
                              }`}>
                                {signal.urgency}
                              </span>
                              {signal.watchTopic && (
                                <span className="text-xs text-gray-500">{signal.watchTopic.topic}</span>
                              )}
                            </div>
                            <p className="text-sm text-gray-800">{signal.signalSummary}</p>
                            {signal.impactAssessment && (
                              <p className="text-xs text-gray-600 mt-1">{signal.impactAssessment}</p>
                            )}
                            {signal.sourceUrl && (
                              <a
                                href={signal.sourceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs text-blue-600 hover:underline mt-1 inline-block"
                              >
                                View source →
                              </a>
                            )}
                          </div>
                          {signal.status === 'new' && (
                            <div className="flex gap-1">
                              <button
                                onClick={() => handleUpdateSignalStatus(signal.id, 'acknowledged')}
                                className="text-xs px-2 py-1 bg-blue-100 text-blue-700 rounded hover:bg-blue-200"
                              >
                                Ack
                              </button>
                              <button
                                onClick={() => handleUpdateSignalStatus(signal.id, 'dismissed')}
                                className="text-xs px-2 py-1 bg-gray-100 text-gray-600 rounded hover:bg-gray-200"
                              >
                                Dismiss
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Watch Topics List */}
              {watchTopics.length > 0 ? (
                <div>
                  <h3 className="text-sm font-semibold text-gray-700 mb-2">Watch Topics</h3>
                  <div className="space-y-2">
                    {watchTopics.map(topic => (
                      <div
                        key={topic.id}
                        className={`p-3 rounded-lg border ${topic.isActive ? 'bg-white border-gray-200' : 'bg-gray-50 border-gray-200 opacity-60'}`}
                      >
                        <div className="flex items-start justify-between">
                          <div className="flex-1">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-gray-800">{topic.topic}</span>
                              {!topic.isActive && (
                                <span className="text-xs text-gray-500">(paused)</span>
                              )}
                            </div>
                            {topic.keywords && topic.keywords.length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-1">
                                {topic.keywords.map((keyword, idx) => (
                                  <span
                                    key={idx}
                                    className="text-xs px-2 py-0.5 bg-gray-100 text-gray-600 rounded"
                                  >
                                    {keyword}
                                  </span>
                                ))}
                              </div>
                            )}
                            {topic.reasoning && (
                              <p className="text-xs text-gray-500 mt-1">{topic.reasoning}</p>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => handleToggleWatchTopic(topic.id, topic.isActive)}
                              className={`text-xs px-2 py-1 rounded ${
                                topic.isActive
                                  ? 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                                  : 'bg-blue-100 text-blue-700 hover:bg-blue-200'
                              }`}
                            >
                              {topic.isActive ? 'Pause' : 'Resume'}
                            </button>
                            <button
                              onClick={() => handleDeleteWatchTopic(topic.id)}
                              className="text-xs text-red-500 hover:text-red-700"
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="text-center py-6 text-gray-500">
                  <span className="text-3xl block mb-2">🔭</span>
                  <p>No watch topics configured</p>
                  <p className="text-sm mt-1">Click "Suggest Topics" to let Claude recommend what to monitor</p>
                </div>
              )}
            </div>
          )}

          {/* Results (if completed) */}
          {experiment.status === 'completed' && experiment.results && (
            <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
                  <span>📋</span> Results
                </h2>
                <Link
                  to={`/experiments/${id}/edit-results`}
                  className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                  title="Edit results"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                  </svg>
                </Link>
              </div>
              <p className="text-gray-700">{experiment.results}</p>
            </div>
          )}

          {/* Key Learnings (if completed) */}
          {experiment.status === 'completed' && experiment.keyLearnings && (
            <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
                  <span>🎓</span> Key Learnings
                  {experiment.highLearningValue && (
                    <span className="text-xs bg-red-100 text-red-600 px-2 py-1 rounded">
                      High Learning Value
                    </span>
                  )}
                </h2>
                <Link
                  to={`/experiments/${id}/edit-results`}
                  className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                  title="Edit learnings"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                  </svg>
                </Link>
              </div>
              <p className="text-gray-700">{experiment.keyLearnings}</p>
            </div>
          )}
        </div>

        {/* Right Column - Sidebar */}
        <div className="space-y-6">
          {/* Owners */}
          {experiment.owners && experiment.owners.length > 0 && (
            <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
                  <span>👥</span> Owners
                </h2>
                <Link
                  to={`/experiments/${id}/edit`}
                  className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                  title="Edit owners"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                  </svg>
                </Link>
              </div>
              <div className="space-y-3">
                {experiment.owners.map((owner) => (
                  <div key={owner.id} className="flex items-center gap-3">
                    <img
                      src={owner.user.profilePicUrl || `/team/${owner.user.name?.toLowerCase()}.png`}
                      alt={owner.user.name}
                      className="w-10 h-10 rounded-full object-cover"
                    />
                    <div className="flex-1">
                      <p className="font-medium text-gray-800 flex items-center gap-2">
                        {owner.user.name}
                        {owner.role === 'lead' && (
                          <span className="text-xs bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded">
                            Lead
                          </span>
                        )}
                      </p>
                      <p className="text-sm text-blue-600">{owner.user.scientistName}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Overview */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
                <span>📅</span> Overview
              </h2>
              <Link
                to={`/experiments/${id}/edit`}
                className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                title="Edit dates & budget"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                </svg>
              </Link>
            </div>
            <div className="space-y-3">
              <div className="flex justify-between">
                <span className="text-gray-500">Start</span>
                <span className="font-medium text-gray-800">{formatDate(experiment.startDate)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">End</span>
                <span className="font-medium text-gray-800">{formatDate(experiment.endDate)}</span>
              </div>
              {experiment.budgetTime && (
                <div className="flex justify-between">
                  <span className="text-gray-500">Time Required</span>
                  <span className="font-medium text-gray-800">{experiment.budgetTime}</span>
                </div>
              )}
              {experiment.budgetMoney && (
                <div className="flex justify-between">
                  <span className="text-gray-500">Budget Required</span>
                  <span className="font-medium text-gray-800">${parseFloat(experiment.budgetMoney).toLocaleString()}</span>
                </div>
              )}
            </div>
          </div>

          {/* Success Score (if completed) */}
          {experiment.status === 'completed' && experiment.successScore !== null && (
            <div className={`rounded-xl shadow-sm border p-6 ${
              parseFloat(experiment.successScore) >= 80
                ? 'bg-green-50 border-green-200'
                : 'bg-amber-50 border-amber-200'
            }`}>
              <h2 className="text-lg font-semibold text-gray-800 mb-2 flex items-center gap-2">
                <span>🏆</span> Success Score
              </h2>
              <p className={`text-4xl font-bold ${
                parseFloat(experiment.successScore) >= 80 ? 'text-green-600' : 'text-amber-600'
              }`}>
                {parseFloat(experiment.successScore).toFixed(0)}%
              </p>
            </div>
          )}

          {/* Claude's Opinion */}
          <div className="bg-gradient-to-br from-blue-50 to-red-50 rounded-xl shadow-sm border border-blue-100 p-6">
            <h2 className="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2">
              <span>🧪</span> Claude's Opinion
            </h2>

            {/* Rating Spectrum */}
            <div className="flex justify-between items-center mb-4 p-2 bg-white/50 rounded-lg">
              {['stink_bomb', 'bunsen_burner', 'chain_reaction', 'nuclear_fusion'].map((rating) => {
                const isSelected = experiment.claudeRating === rating;
                return (
                  <div
                    key={rating}
                    className={`flex flex-col items-center p-2 rounded-lg transition-all ${
                      isSelected
                        ? 'bg-white shadow-md scale-110 ring-2 ring-blue-400'
                        : experiment.claudeRating
                        ? 'opacity-70'
                        : 'opacity-80'
                    }`}
                  >
                    <span className={`text-2xl ${isSelected ? '' : 'grayscale'}`}>
                      {ratingEmojis[rating]}
                    </span>
                    <span className={`text-xs mt-1 text-center leading-tight ${
                      isSelected ? 'text-gray-800 font-medium' : 'text-gray-600'
                    }`}>
                      {ratingLabels[rating].split(' ').map((word, i) => (
                        <span key={i} className="block">{word}</span>
                      ))}
                    </span>
                  </div>
                );
              })}
            </div>

            {experiment.claudeRating ? (
              <div className="space-y-3">
                <p className="text-xs text-center text-gray-500">
                  {ratingDescriptions[experiment.claudeRating]}
                </p>
                {experiment.claudeRationale && (
                  <p className="text-sm text-gray-700 italic bg-white/50 p-3 rounded-lg">
                    "{experiment.claudeRationale}"
                  </p>
                )}
                {experiment.suggestedExperts && experiment.suggestedExperts.length > 0 && (
                  <div>
                    <p className="text-xs text-gray-500 mb-1">Suggested experts:</p>
                    <div className="flex flex-wrap gap-1">
                      {experiment.suggestedExperts.map((expert, i) => (
                        <span key={i} className="text-xs bg-white px-2 py-1 rounded text-blue-600">
                          {expert}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                <button
                  onClick={handleGetRating}
                  disabled={ratingLoading}
                  className="w-full text-sm text-blue-600 hover:text-blue-700 font-medium mt-2 disabled:opacity-50"
                >
                  {ratingLoading ? '⏳ Analyzing...' : '🔄 Refresh Rating'}
                </button>
              </div>
            ) : (
              <div className="text-center">
                <p className="text-gray-500 text-sm mb-3">No rating yet</p>
                <button
                  onClick={handleGetRating}
                  disabled={ratingLoading}
                  className="text-sm bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50"
                >
                  {ratingLoading ? '⏳ Analyzing...' : '🧪 Get Claude\'s Opinion'}
                </button>
              </div>
            )}
          </div>

        </div>
      </div>
    </div>
  );
}
