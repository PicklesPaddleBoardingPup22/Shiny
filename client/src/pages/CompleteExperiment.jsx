import { useState, useEffect } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';

// Extract numeric value from a string (handles "45", "45%", "> 20%", "3.5+", etc.)
function extractNumber(str) {
  if (!str) return null;
  // Find all numbers (including decimals) in the string
  const matches = str.toString().match(/[\d.]+/g);
  if (matches && matches.length > 0) {
    return parseFloat(matches[0]);
  }
  return null;
}

// Calculate percentage achieved based on actual value and target
function calculatePercentage(actualValue, targetValue) {
  const actual = extractNumber(actualValue);
  const target = extractNumber(targetValue);

  if (actual === null || target === null || target === 0) {
    return null;
  }

  // Calculate percentage (actual / target * 100)
  const percentage = Math.round((actual / target) * 100);
  return Math.min(percentage, 999); // Cap at 999% for display
}

export default function CompleteExperiment() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [experiment, setExperiment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  // Form state
  const [results, setResults] = useState('');
  const [keyLearnings, setKeyLearnings] = useState('');
  const [highLearningValue, setHighLearningValue] = useState(false);
  const [kpiValues, setKpiValues] = useState({});

  useEffect(() => {
    fetch(`/api/experiments/${id}`)
      .then(res => {
        if (!res.ok) throw new Error('Experiment not found');
        return res.json();
      })
      .then(data => {
        setExperiment(data);
        // Initialize KPI values
        const initialKpis = {};
        data.kpis?.forEach(kpi => {
          initialKpis[kpi.id] = { actualValue: kpi.actualValue || '', achievedPercentage: '' };
        });
        setKpiValues(initialKpis);
        setLoading(false);
      })
      .catch(err => {
        setError(err.message);
        setLoading(false);
      });
  }, [id]);

  const updateKpiValue = (kpiId, field, value, targetValue = null) => {
    setKpiValues(prev => {
      const updated = {
        ...prev,
        [kpiId]: { ...prev[kpiId], [field]: value },
      };

      // Auto-calculate percentage when actualValue changes
      if (field === 'actualValue' && targetValue) {
        const percentage = calculatePercentage(value, targetValue);
        if (percentage !== null) {
          updated[kpiId].achievedPercentage = percentage.toString();
        }
      }

      return updated;
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      // Update each KPI with actual values
      for (const kpi of experiment.kpis || []) {
        const values = kpiValues[kpi.id];
        if (values?.actualValue) {
          await fetch(`/api/kpis/${kpi.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              actualValue: values.actualValue,
              achievedPercentage: values.achievedPercentage
                ? parseFloat(values.achievedPercentage)
                : null,
            }),
          });
        }
      }

      // Update experiment with results and complete it
      const res = await fetch(`/api/experiments/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'completed',
          results,
          keyLearnings,
          highLearningValue,
        }),
      });

      if (!res.ok) throw new Error('Failed to complete experiment');

      navigate(`/experiments/${id}`);
    } catch (err) {
      setError(err.message);
      setSubmitting(false);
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

  if (error && !experiment) {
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
            <span>✅</span> Complete Experiment
          </h1>
          <p className="text-gray-500 mt-1">{experiment.name}</p>
        </div>
      </div>

      {/* Error Alert */}
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* KPI Results */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 space-y-4">
          <h2 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
            <span>📊</span> KPI Results
          </h2>
          <p className="text-sm text-gray-500">
            Enter the actual values achieved for each KPI.
          </p>

          <div className="space-y-4">
            {experiment.kpis?.map((kpi) => (
              <div key={kpi.id} className="p-4 bg-gray-50 rounded-lg">
                <div className="flex items-center gap-2 mb-3">
                  <span className={`px-2 py-1 rounded text-xs font-medium ${
                    kpi.priority === 'primary'
                      ? 'bg-blue-100 text-blue-700'
                      : 'bg-gray-200 text-gray-600'
                  }`}>
                    {kpi.priority === 'primary' ? '⭐ Primary' : 'Secondary'}
                  </span>
                  <span className="font-medium text-gray-800">{kpi.name}</span>
                  <span className="text-gray-400">|</span>
                  <span className="text-sm text-gray-500">Target: {kpi.targetValue}</span>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Actual Value
                    </label>
                    <input
                      type="text"
                      value={kpiValues[kpi.id]?.actualValue || ''}
                      onChange={(e) => updateKpiValue(kpi.id, 'actualValue', e.target.value, kpi.targetValue)}
                      placeholder="e.g., 18%"
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      % of Target Achieved
                    </label>
                    <input
                      type="number"
                      value={kpiValues[kpi.id]?.achievedPercentage || ''}
                      onChange={(e) => updateKpiValue(kpi.id, 'achievedPercentage', e.target.value)}
                      placeholder="(auto calculated)"
                      min="0"
                      max="999"
                      className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-gray-200 text-gray-600 placeholder-gray-500"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Results */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 space-y-4">
          <h2 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
            <span>📋</span> Results
          </h2>
          <textarea
            value={results}
            onChange={(e) => setResults(e.target.value)}
            rows={4}
            placeholder="Describe the outcomes of this experiment. What happened? What did you observe?"
            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
          />
        </div>

        {/* Key Learnings */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 space-y-4">
          <h2 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
            <span>🎓</span> Key Learnings
          </h2>
          <textarea
            value={keyLearnings}
            onChange={(e) => setKeyLearnings(e.target.value)}
            rows={4}
            placeholder="What did you learn from this experiment? What insights will inform future decisions?"
            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
          />

          {/* High Learning Value Toggle */}
          <div className="flex items-start gap-3 p-4 bg-red-50 rounded-lg border border-red-200">
            <input
              type="checkbox"
              id="highLearningValue"
              checked={highLearningValue}
              onChange={(e) => setHighLearningValue(e.target.checked)}
              className="w-5 h-5 mt-0.5 rounded border-gray-300 text-red-500 focus:ring-red-500 cursor-pointer"
            />
            <label htmlFor="highLearningValue" className="cursor-pointer">
              <p className="font-medium text-gray-800 flex items-center gap-2">
                <span>🪦</span> Mark as Spectacular Flameout
              </p>
              <p className="text-sm text-gray-500 mt-1">
                Check this if the experiment didn't meet its goals but provided valuable learnings.
                It will be featured in the "Spectacular Flameouts" section.
              </p>
            </label>
          </div>
        </div>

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
            disabled={submitting}
            className="inline-flex items-center gap-2 bg-blue-600 text-white px-6 py-3 rounded-lg font-semibold hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting ? (
              <>
                <span className="animate-spin">⏳</span>
                Completing...
              </>
            ) : (
              <>
                <span>✅</span>
                Complete Experiment
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
