import { useState, useEffect } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';

// Extract numeric value from a string (handles "45", "45%", "> 20%", "3.5+", etc.)
function extractNumber(str) {
  if (!str) return null;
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

  const percentage = Math.round((actual / target) * 100);
  return Math.min(percentage, 999); // Cap at 999% for display
}

export default function EditResults() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [experimentName, setExperimentName] = useState('');

  // Form state
  const [formData, setFormData] = useState({
    results: '',
    keyLearnings: '',
    highLearningValue: false,
  });

  const [kpis, setKpis] = useState([]);

  useEffect(() => {
    fetch(`/api/experiments/${id}`)
      .then(res => {
        if (!res.ok) throw new Error('Experiment not found');
        return res.json();
      })
      .then(data => {
        if (data.status !== 'completed') {
          setError('Only completed experiments can have their results edited');
          setLoading(false);
          return;
        }
        setExperimentName(data.name || '');
        setFormData({
          results: data.results || '',
          keyLearnings: data.keyLearnings || '',
          highLearningValue: data.highLearningValue || false,
        });
        setKpis(data.kpis?.map(kpi => ({
          id: kpi.id,
          name: kpi.name,
          targetValue: kpi.targetValue,
          actualValue: kpi.actualValue || '',
          priority: kpi.priority,
        })) || []);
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

  const handleKpiChange = (kpiId, value) => {
    setKpis(prev => prev.map(kpi =>
      kpi.id === kpiId ? { ...kpi, actualValue: value } : kpi
    ));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);

    try {
      // Update experiment results
      const experimentRes = await fetch(`/api/experiments/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          results: formData.results,
          keyLearnings: formData.keyLearnings,
          highLearningValue: formData.highLearningValue,
        }),
      });

      if (!experimentRes.ok) throw new Error('Failed to update results');

      // Update each KPI's actual value and calculated percentage
      for (const kpi of kpis) {
        const achievedPercentage = calculatePercentage(kpi.actualValue, kpi.targetValue);
        console.log('Saving KPI:', kpi.name, 'actual:', kpi.actualValue, 'target:', kpi.targetValue, 'calculated %:', achievedPercentage);
        const kpiRes = await fetch(`/api/kpis/${kpi.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            actualValue: kpi.actualValue || null,
            achievedPercentage: achievedPercentage,
          }),
        });
        if (!kpiRes.ok) {
          console.error('Failed to update KPI:', kpi.id);
        }
      }

      // Recalculate success score after KPI updates
      await fetch(`/api/experiments/${id}/recalculate-score`, {
        method: 'POST',
      });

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
          <span className="text-4xl animate-pulse">📊</span>
          <p className="text-gray-500 mt-2">Loading results...</p>
        </div>
      </div>
    );
  }

  if (error && !experimentName) {
    return (
      <div className="max-w-3xl mx-auto">
        <div className="bg-red-50 text-red-600 p-6 rounded-lg text-center">
          <span className="text-4xl mb-4 block">🔍</span>
          <p className="text-lg font-medium">{error}</p>
          <Link to="/experiments" className="text-blue-600 hover:underline mt-2 inline-block">
            Back to Experiments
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
          Back
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
            <span>📊</span> Edit Results
          </h1>
          <p className="text-gray-500 mt-1">{experimentName}</p>
        </div>
      </div>

      {/* Error Alert */}
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* KPI Actual Values */}
        {kpis.length > 0 && (
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 space-y-4">
            <h2 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
              <span>📈</span> KPI Results
            </h2>
            <p className="text-sm text-gray-500">
              Enter the actual values achieved for each KPI.
            </p>

            <div className="space-y-4">
              {kpis.map((kpi) => (
                <div key={kpi.id} className="bg-gray-50 rounded-lg p-4">
                  <div className="flex items-start justify-between mb-2">
                    <div>
                      <p className="font-medium text-gray-800 flex items-center gap-2">
                        {kpi.name}
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          kpi.priority === 'primary'
                            ? 'bg-blue-100 text-blue-700'
                            : 'bg-gray-200 text-gray-600'
                        }`}>
                          {kpi.priority === 'primary' ? 'Primary' : 'Secondary'}
                        </span>
                      </p>
                      <p className="text-sm text-gray-500">Target: {kpi.targetValue}</p>
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Actual Value
                    </label>
                    <input
                      type="text"
                      value={kpi.actualValue}
                      onChange={(e) => handleKpiChange(kpi.id, e.target.value)}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                      placeholder="Enter actual result..."
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Results & Learnings */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 space-y-4">
          <h2 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
            <span>📋</span> Results & Learnings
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
                Save Results
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
