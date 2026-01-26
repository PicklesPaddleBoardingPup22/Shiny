import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { usePageContext } from '../contexts/PageContext';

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
  });
}

function daysRemaining(endDate) {
  const end = new Date(endDate);
  const now = new Date();
  const diff = Math.ceil((end - now) / (1000 * 60 * 60 * 24));
  return diff;
}

export default function Dashboard() {
  const { setPageContext, clearPageContext } = usePageContext();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Set page context
  useEffect(() => {
    setPageContext({ page_type: 'dashboard' });
    return () => clearPageContext();
  }, [setPageContext, clearPageContext]);

  useEffect(() => {
    fetch('/api/dashboard', {
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache',
        'Pragma': 'no-cache'
      }
    })
      .then(res => res.json())
      .then(data => {
        setData(data);
        setLoading(false);
      })
      .catch(err => {
        setError('Failed to load dashboard');
        setLoading(false);
      });
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <span className="text-4xl animate-pulse">🧪</span>
          <p className="text-gray-500 mt-2">Loading lab data...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-50 text-red-600 p-4 rounded-lg">
        {error}
      </div>
    );
  }

  const { stats, activeExperiments, recentCompleted, leaderboard, flameouts, hotIdeas } = data;

  return (
    <div className="space-y-8">
      {/* Welcome Banner */}
      <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-red-900 rounded-2xl p-8 text-white shadow-lg flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold mb-2">
            Welcome to Shiny Labs
          </h1>
          <p className="text-blue-300 text-lg">
            Turning curiosity into proof since 2026. ✨
          </p>
          <Link
            to="/experiments/new"
            className="mt-6 inline-flex items-center gap-2 bg-white text-blue-900 px-6 py-3 rounded-lg font-semibold hover:bg-blue-50 transition-colors shadow-md"
          >
            <span className="text-xl">🧪</span>
            Start New Experiment
          </Link>
        </div>
        <img
          src="/images/layercode-logo.svg"
          alt="Layercode"
          className="h-16 opacity-80"
        />
      </div>

      {/* Stats Section */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Link
          to="/experiments"
          className="bg-white rounded-xl p-6 shadow-sm border border-gray-100 hover:shadow-md hover:border-amber-200 transition-all cursor-pointer"
        >
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-amber-100 rounded-lg flex items-center justify-center">
              <span className="text-2xl">⚡</span>
            </div>
            <div>
              <p className="text-2xl font-bold text-gray-800">{stats.activeCount}</p>
              <p className="text-sm text-gray-500">Active Experiments</p>
            </div>
          </div>
        </Link>

        <Link
          to="/experiments?status=completed"
          className="bg-white rounded-xl p-6 shadow-sm border border-gray-100 hover:shadow-md hover:border-green-200 transition-all cursor-pointer"
        >
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-green-100 rounded-lg flex items-center justify-center">
              <span className="text-2xl">📊</span>
            </div>
            <div>
              <p className="text-2xl font-bold text-gray-800">{stats.successRate}%</p>
              <p className="text-sm text-gray-500">Success Rate</p>
            </div>
          </div>
        </Link>

        <Link
          to="/experiments"
          className="bg-white rounded-xl p-6 shadow-sm border border-gray-100 hover:shadow-md hover:border-blue-200 transition-all cursor-pointer"
        >
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-blue-100 rounded-lg flex items-center justify-center">
              <span className="text-2xl">🧪</span>
            </div>
            <div>
              <p className="text-2xl font-bold text-gray-800">{stats.totalExperiments}</p>
              <p className="text-sm text-gray-500">Total Experiments</p>
            </div>
          </div>
        </Link>
      </div>

      {/* Hot Ideas Section - only show if there are entries */}
      {hotIdeas && hotIdeas.length > 0 && (
        <div className="bg-gradient-to-br from-red-50 to-orange-50 rounded-xl shadow-sm border border-red-200">
          <div className="p-6 border-b border-red-200 flex items-center justify-between">
            <h2 className="text-xl font-semibold text-gray-800 flex items-center gap-2">
              <span>🔥</span> Hot Ideas
            </h2>
            <Link
              to="/backlog"
              className="text-sm text-red-600 hover:text-red-700 font-medium"
            >
              View all →
            </Link>
          </div>
          <div className="p-6">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {hotIdeas.slice(0, 3).map((idea) => (
                <Link
                  key={idea.id}
                  to="/backlog"
                  className="bg-white rounded-lg p-4 hover:shadow-md transition-all border border-red-100 group"
                >
                  <div className="flex items-start justify-between">
                    <h3 className="font-semibold text-gray-800 group-hover:text-red-600 transition-colors line-clamp-1">
                      {idea.name}
                    </h3>
                    {idea.claudeQuickRating && (
                      <span className="text-lg ml-2">{ratingEmojis[idea.claudeQuickRating]}</span>
                    )}
                  </div>
                  {idea.description && (
                    <p className="text-gray-500 text-sm mt-1 line-clamp-2">
                      {idea.description}
                    </p>
                  )}
                  <div className="flex items-center justify-between mt-3">
                    <div className="flex items-center gap-2">
                      <span className="text-lg">👍</span>
                      <span className="font-semibold text-pink-600">{idea.upvotes}</span>
                    </div>
                    {idea.suggestedBy && (
                      <div className="flex items-center gap-1.5">
                        <img
                          src={idea.suggestedBy.profilePicUrl || `/team/${idea.suggestedBy.name.toLowerCase()}.png`}
                          alt=""
                          className="w-4 h-4 rounded-full object-cover"
                        />
                        <span className="text-xs text-gray-500">{idea.suggestedBy.scientistName}</span>
                      </div>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* All-Time Best Section - only show if there are entries */}
      {leaderboard && leaderboard.length > 0 && (
        <div className="bg-gradient-to-br from-yellow-50 to-amber-50 rounded-xl shadow-sm border border-amber-200">
          <div className="p-6 border-b border-amber-200">
            <h2 className="text-xl font-semibold text-gray-800 flex items-center gap-2">
              <span>🏆</span> All-Time Best
            </h2>
          </div>
          <div className="p-6">
            <div className="flex justify-center gap-8">
              {leaderboard.map((exp, idx) => {
                const leadOwner = exp.owners?.[0]?.user || exp.createdBy;
                return (
                  <Link
                    key={exp.id}
                    to={`/experiments/${exp.id}`}
                    className="text-center group"
                  >
                    <div className="text-4xl mb-2">
                      {idx === 0 ? '🥇' : idx === 1 ? '🥈' : '🥉'}
                    </div>
                    <img
                      src={leadOwner?.profilePicUrl || `/team/${leadOwner?.name?.toLowerCase()}.png`}
                      alt={leadOwner?.name}
                      className="w-16 h-16 rounded-full mx-auto shadow-md group-hover:scale-110 transition-transform object-cover"
                    />
                    <p className="mt-2 font-medium text-gray-800 group-hover:text-blue-600 transition-colors">
                      {exp.name}
                    </p>
                    <p className="text-sm text-blue-600">{leadOwner?.scientistName}</p>
                    <p className="text-lg font-bold text-amber-600">{parseFloat(exp.successScore).toFixed(0)}%</p>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Spectacular Flameouts - only show if there are entries */}
      {flameouts && flameouts.length > 0 && (
        <div className="bg-gradient-to-br from-gray-800 to-gray-900 rounded-xl shadow-sm">
          <div className="p-6 border-b border-gray-700">
            <h2 className="text-xl font-semibold text-white flex items-center gap-2">
              <span>🪦</span> Spectacular Flameouts
              <span className="text-sm font-normal text-gray-400 ml-2">
                (Failed gloriously, learned massively)
              </span>
            </h2>
          </div>
          <div className="p-6">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {flameouts.map((exp) => (
                <Link
                  key={exp.id}
                  to={`/experiments/${exp.id}`}
                  className="bg-gray-700/50 rounded-lg p-4 hover:bg-gray-700 transition-colors group"
                >
                  <div className="text-center">
                    <span className="text-3xl">🪦</span>
                    <p className="text-white font-medium mt-2 group-hover:text-blue-300 transition-colors">
                      {exp.name}
                    </p>
                    <p className="text-gray-400 text-sm">
                      {formatDate(exp.startDate)} — {formatDate(exp.endDate)}
                    </p>
                    {exp.keyLearnings && (
                      <p className="text-gray-300 text-sm mt-2 italic line-clamp-2">
                        "{exp.keyLearnings.substring(0, 80)}..."
                      </p>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Active Experiments Section */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100">
        <div className="p-6 border-b border-gray-100">
          <h2 className="text-xl font-semibold text-gray-800 flex items-center gap-2">
            <span>⚗️</span> Active Experiments
          </h2>
        </div>
        <div className="p-6">
          {activeExperiments && activeExperiments.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {activeExperiments.map((exp) => {
                const days = daysRemaining(exp.endDate);
                const completedTasks = exp.tasks?.filter(t => t.status === 'completed').length || 0;
                const totalTasks = exp.tasks?.length || 0;
                const leadOwner = exp.owners?.[0]?.user || exp.createdBy;

                return (
                  <Link
                    key={exp.id}
                    to={`/experiments/${exp.id}`}
                    className="border border-gray-200 rounded-lg p-4 hover:border-blue-300 hover:shadow-md transition-all"
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <h3 className="font-semibold text-gray-800">{exp.name}</h3>
                        <div className="flex items-center gap-1.5 mt-1">
                          <img
                            src={leadOwner?.profilePicUrl || `/team/${leadOwner?.name?.toLowerCase()}.png`}
                            alt=""
                            className="w-4 h-4 rounded-full object-cover"
                          />
                          <span className="text-sm text-blue-600">{leadOwner?.scientistName}</span>
                          {exp.owners?.length > 1 && (
                            <span className="text-xs text-gray-400">+{exp.owners.length - 1}</span>
                          )}
                        </div>
                      </div>
                      {exp.claudeRating && (
                        <span className="text-2xl" title={ratingLabels[exp.claudeRating]}>
                          {ratingEmojis[exp.claudeRating]}
                        </span>
                      )}
                    </div>
                    <div className="mt-3 flex items-center justify-between text-sm">
                      <span className={`${days < 0 ? 'text-red-500' : days <= 3 ? 'text-amber-500' : 'text-gray-500'}`}>
                        {days < 0 ? `${Math.abs(days)} days overdue` : `${days} days left`}
                      </span>
                      <span className="text-gray-500">
                        {completedTasks}/{totalTasks} tasks
                      </span>
                    </div>
                    {totalTasks > 0 && (
                      <div className="mt-2 bg-gray-200 rounded-full h-2 overflow-hidden">
                        <div
                          className="bg-blue-500 h-full transition-all"
                          style={{ width: `${(completedTasks / totalTasks) * 100}%` }}
                        />
                      </div>
                    )}
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="text-center py-8 text-gray-500">
              <span className="text-4xl mb-4 block">🔬</span>
              <p>No active experiments yet.</p>
              <p className="text-sm mt-1">Start your first experiment to see it here!</p>
            </div>
          )}
        </div>
      </div>

      {/* Recently Completed Section */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100">
        <div className="p-6 border-b border-gray-100">
          <h2 className="text-xl font-semibold text-gray-800 flex items-center gap-2">
            <span>✅</span> Recently Completed
          </h2>
        </div>
        <div className="p-6">
          {recentCompleted && recentCompleted.length > 0 ? (
            <div className="space-y-3">
              {recentCompleted.map((exp) => {
                const leadOwner = exp.owners?.[0]?.user || exp.createdBy;
                return (
                  <Link
                    key={exp.id}
                    to={`/experiments/${exp.id}`}
                    className="flex items-center justify-between p-3 rounded-lg hover:bg-gray-50 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      {exp.claudeRating && (
                        <span className="text-xl">{ratingEmojis[exp.claudeRating]}</span>
                      )}
                      <div>
                        <p className="font-medium text-gray-800">{exp.name}</p>
                        <div className="flex items-center gap-1.5">
                          <img
                            src={leadOwner?.profilePicUrl || `/team/${leadOwner?.name?.toLowerCase()}.png`}
                            alt=""
                            className="w-4 h-4 rounded-full object-cover"
                          />
                          <span className="text-sm text-gray-500">{leadOwner?.scientistName}</span>
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      {exp.successScore !== null && (
                        <p className={`font-bold ${parseFloat(exp.successScore) >= 80 ? 'text-green-600' : 'text-amber-600'}`}>
                          {parseFloat(exp.successScore).toFixed(0)}%
                        </p>
                      )}
                      <p className="text-sm text-gray-400">{formatDate(exp.updatedAt)}</p>
                    </div>
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="text-center py-8 text-gray-500">
              <span className="text-4xl mb-4 block">📋</span>
              <p>No completed experiments yet.</p>
              <p className="text-sm mt-1">Completed experiments will appear here.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
