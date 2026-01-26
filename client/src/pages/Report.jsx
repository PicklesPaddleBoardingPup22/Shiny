import { useState, useEffect, useRef } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import pptxgen from 'pptxgenjs';

// Skeleton component for loading states
function Skeleton({ className = '' }) {
  return (
    <div className={`animate-pulse bg-gray-200 rounded ${className}`} />
  );
}

// Toast notification component
function Toast({ message, type = 'error', onClose }) {
  useEffect(() => {
    const timer = setTimeout(onClose, 4000);
    return () => clearTimeout(timer);
  }, [onClose]);

  const bgColor = type === 'error' ? 'bg-red-600' : type === 'success' ? 'bg-green-600' : 'bg-blue-600';

  return (
    <div className={`fixed bottom-4 right-4 ${bgColor} text-white px-6 py-3 rounded-lg shadow-lg flex items-center gap-3 z-50 animate-slide-up`}>
      <span>{type === 'error' ? '❌' : type === 'success' ? '✅' : 'ℹ️'}</span>
      <span>{message}</span>
      <button onClick={onClose} className="ml-2 hover:opacity-70">×</button>
    </div>
  );
}

// Report skeleton loader
function ReportSkeleton() {
  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-12">
      {/* Action bar skeleton */}
      <div className="flex items-center justify-between">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-10 w-40" />
      </div>

      {/* Header skeleton */}
      <div className="bg-gradient-to-r from-blue-400 to-red-400 rounded-2xl p-8 animate-pulse">
        <div className="flex items-start justify-between">
          <div className="flex-1 space-y-3">
            <div className="flex gap-2">
              <Skeleton className="h-6 w-32 bg-white/30" />
              <Skeleton className="h-6 w-24 bg-white/30" />
            </div>
            <Skeleton className="h-10 w-3/4 bg-white/30" />
            <Skeleton className="h-5 w-1/2 bg-white/30" />
          </div>
          <Skeleton className="w-24 h-24 rounded-full bg-white/30" />
        </div>
      </div>

      {/* Section skeletons */}
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 space-y-4">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-4 w-4/6" />
        </div>
      ))}
    </div>
  );
}

const ratingEmojis = {
  stink_bomb: '🧪',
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
  stink_bomb: 'Missing too many fundamentals',
  bunsen_burner: 'Promising in some areas, but not a home run',
  chain_reaction: 'Solid experiment, worth running',
  nuclear_fusion: 'High potential across the board',
};

function formatDate(dateString) {
  return new Date(dateString).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function getAchievementIcon(percentage) {
  if (percentage >= 80) return '✅';
  if (percentage >= 50) return '⚠️';
  return '❌';
}

function getSuccessLabel(score) {
  if (score >= 80) return { text: 'Success', color: 'text-green-600' };
  if (score >= 50) return { text: 'Partial Success', color: 'text-amber-600' };
  return { text: 'Did Not Meet Goals', color: 'text-red-600' };
}

function generateExecutiveSummary(experiment) {
  const score = parseFloat(experiment.successScore) || 0;
  const succeeded = score >= 80;
  const partial = score >= 50 && score < 80;

  // What was tested
  const hypothesisSummary = experiment.hypothesis.length > 100
    ? experiment.hypothesis.substring(0, 100) + '...'
    : experiment.hypothesis;

  // Outcome
  let outcome;
  if (succeeded) {
    outcome = `The experiment succeeded with a ${score}% success score.`;
  } else if (partial) {
    outcome = `The experiment showed partial success with a ${score}% success score.`;
  } else {
    outcome = `The experiment did not meet its goals, achieving a ${score}% success score.`;
  }

  // Key takeaway
  let takeaway = '';
  if (experiment.keyLearnings) {
    const firstSentence = experiment.keyLearnings.split(/[.!?]/)[0];
    takeaway = firstSentence ? `Key insight: ${firstSentence}.` : '';
  }

  return `This experiment tested: "${hypothesisSummary}" ${outcome} ${takeaway}`.trim();
}

export default function Report() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [experiment, setExperiment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [generatingSlides, setGeneratingSlides] = useState(false);
  const [nextSteps, setNextSteps] = useState(null);
  const [generatingNextSteps, setGeneratingNextSteps] = useState(false);
  const [exportDropdownOpen, setExportDropdownOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const reportRef = useRef(null);
  const exportDropdownRef = useRef(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event) {
      if (exportDropdownRef.current && !exportDropdownRef.current.contains(event.target)) {
        setExportDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleGenerateNextSteps = async () => {
    if (!experiment || generatingNextSteps) return;

    setGeneratingNextSteps(true);

    try {
      const res = await fetch(`/api/experiments/${id}/suggest-next-steps`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });

      if (!res.ok) throw new Error('Failed to generate suggestions');

      const data = await res.json();
      setNextSteps(data.suggestions);
    } catch (err) {
      console.error('Next steps generation failed:', err);
      setToast({ message: 'Failed to generate suggestions. Please try again.', type: 'error' });
    } finally {
      setGeneratingNextSteps(false);
    }
  };

  const handleDownloadSlides = async () => {
    if (!experiment || generatingSlides) return;

    setGeneratingSlides(true);

    try {
      const pptx = new pptxgen();

      // Set presentation properties
      pptx.author = 'Layercode';
      pptx.title = `${experiment.name} - Experiment Report`;
      pptx.subject = 'Experiment Report';

      // Layercode brand colors
      const accentRed = 'C94C4C'; // Coral/salmon red for headers
      const textBlack = '1A1A1A'; // Near black for body text
      const textGray = '666666'; // Medium gray for secondary text
      const bgLight = 'F5F5F3'; // Light warm gray background

      // Slide 1: Title Slide
      const slide1 = pptx.addSlide();
      slide1.background = { color: bgLight };

      slide1.addText('The Experiment', {
        x: 0.75,
        y: 0.6,
        w: '90%',
        fontSize: 16,
        color: accentRed,
        fontFace: 'Georgia',
      });

      // Title with experiment name in red, description in black
      slide1.addText([
        { text: experiment.name, options: { color: accentRed, bold: false } },
      ], {
        x: 0.75,
        y: 1.0,
        w: 8.5,
        fontSize: 40,
        fontFace: 'Georgia',
        lineSpacing: 48,
      });

      const successScore = parseFloat(experiment.successScore) || 0;
      const successText = successScore >= 80 ? 'Success' : successScore >= 50 ? 'Partial Success' : 'Did Not Meet Goals';

      slide1.addText(`What we tested:`, {
        x: 0.75,
        y: 2.4,
        w: '90%',
        fontSize: 14,
        bold: true,
        color: textBlack,
        fontFace: 'Arial',
      });

      // Truncate hypothesis for slide
      const hypothesisSummary = experiment.hypothesis.length > 200
        ? experiment.hypothesis.substring(0, 200) + '...'
        : experiment.hypothesis;

      slide1.addText(`• ${hypothesisSummary}`, {
        x: 0.75,
        y: 2.8,
        w: 8.5,
        fontSize: 14,
        color: textBlack,
        fontFace: 'Arial',
        lineSpacing: 22,
      });

      slide1.addText(`Result: ${successScore}% — ${successText}`, {
        x: 0.75,
        y: 4.2,
        w: '90%',
        fontSize: 14,
        bold: true,
        color: textBlack,
        fontFace: 'Arial',
      });

      slide1.addText(`${formatDate(experiment.startDate)} → ${formatDate(experiment.endDate)}`, {
        x: 0.75,
        y: 4.6,
        w: '90%',
        fontSize: 12,
        color: textGray,
        fontFace: 'Arial',
      });

      // Helper function to estimate text height (rough calculation)
      const estimateTextHeight = (text, fontSize, lineSpacing, width) => {
        // Approximate characters per line based on width and font size
        const charsPerLine = Math.floor((width * 72) / (fontSize * 0.6));
        const lines = Math.ceil(text.length / charsPerLine);
        const lineHeightInches = (lineSpacing || fontSize * 1.2) / 72;
        return lines * lineHeightInches;
      };

      // Slide 2: Hypothesis (on its own slide to prevent overflow)
      const slide2 = pptx.addSlide();
      slide2.background = { color: bgLight };

      slide2.addText('The Hypothesis', {
        x: 0.75,
        y: 0.6,
        w: '90%',
        fontSize: 16,
        color: accentRed,
        fontFace: 'Georgia',
      });

      // Adjust font size based on hypothesis length
      const hypothesisLength = experiment.hypothesis.length;
      let hypothesisFontSize = 28;
      let hypothesisLineSpacing = 36;
      if (hypothesisLength > 400) {
        hypothesisFontSize = 18;
        hypothesisLineSpacing = 26;
      } else if (hypothesisLength > 250) {
        hypothesisFontSize = 22;
        hypothesisLineSpacing = 30;
      }

      slide2.addText(experiment.hypothesis, {
        x: 0.75,
        y: 1.1,
        w: 8.5,
        h: 4.0, // Constrain height to prevent overflow
        fontSize: hypothesisFontSize,
        color: textBlack,
        fontFace: 'Georgia',
        lineSpacing: hypothesisLineSpacing,
        valign: 'top',
        shrinkText: true, // Allow text to shrink if needed
      });

      // Slide 3: Approach (separate slide if approach exists)
      if (experiment.approach) {
        const slide3Approach = pptx.addSlide();
        slide3Approach.background = { color: bgLight };

        slide3Approach.addText('Our Approach', {
          x: 0.75,
          y: 0.6,
          w: '90%',
          fontSize: 16,
          color: accentRed,
          fontFace: 'Georgia',
        });

        // Adjust font size based on approach length
        const approachLength = experiment.approach.length;
        let approachFontSize = 18;
        let approachLineSpacing = 26;
        if (approachLength > 600) {
          approachFontSize = 14;
          approachLineSpacing = 22;
        } else if (approachLength > 400) {
          approachFontSize = 16;
          approachLineSpacing = 24;
        }

        slide3Approach.addText(experiment.approach, {
          x: 0.75,
          y: 1.1,
          w: 8.5,
          h: 4.2, // Constrain height
          fontSize: approachFontSize,
          color: textBlack,
          fontFace: 'Arial',
          lineSpacing: approachLineSpacing,
          valign: 'top',
          shrinkText: true,
        });
      }

      // Results Slide: Success Score
      const slideResults = pptx.addSlide();
      slideResults.background = { color: bgLight };

      slideResults.addText('The Results', {
        x: 0.75,
        y: 0.6,
        w: '90%',
        fontSize: 16,
        color: accentRed,
        fontFace: 'Georgia',
      });

      slideResults.addText(`${successScore.toFixed(0)}%`, {
        x: 0.75,
        y: 1.5,
        w: 8.5,
        fontSize: 72,
        color: accentRed,
        fontFace: 'Georgia',
        bold: true,
      });

      slideResults.addText('Success Score', {
        x: 0.75,
        y: 2.8,
        w: 8.5,
        fontSize: 24,
        color: textBlack,
        fontFace: 'Georgia',
      });

      // Add brief summary if results exist
      if (experiment.results) {
        const briefResults = experiment.results.length > 150
          ? experiment.results.substring(0, 150) + '...'
          : experiment.results;
        slideResults.addText(briefResults, {
          x: 0.75,
          y: 3.6,
          w: 8.5,
          h: 1.5,
          fontSize: 14,
          color: textGray,
          fontFace: 'Arial',
          valign: 'top',
        });
      }

      // KPIs Slide (separate slide if KPIs exist)
      if (experiment.kpis && experiment.kpis.length > 0) {
        const slideKpis = pptx.addSlide();
        slideKpis.background = { color: bgLight };

        slideKpis.addText('KPI Performance', {
          x: 0.75,
          y: 0.6,
          w: '90%',
          fontSize: 16,
          color: accentRed,
          fontFace: 'Georgia',
        });

        // Separate primary and secondary KPIs
        const primaryKpis = experiment.kpis.filter(k => k.isPrimary);
        const secondaryKpis = experiment.kpis.filter(k => !k.isPrimary);

        let currentY = 1.1;

        // Primary KPIs
        if (primaryKpis.length > 0) {
          slideKpis.addText('Primary KPIs (used in success score):', {
            x: 0.75,
            y: currentY,
            w: '90%',
            fontSize: 12,
            bold: true,
            color: textBlack,
            fontFace: 'Arial',
          });
          currentY += 0.4;

          primaryKpis.forEach((kpi) => {
            const achievement = parseFloat(kpi.achievedPercentage) || 0;
            const statusIcon = achievement >= 80 ? '✓' : achievement >= 50 ? '~' : '✗';
            const statusColor = achievement >= 80 ? '22C55E' : achievement >= 50 ? 'F59E0B' : 'EF4444';

            slideKpis.addText(`${kpi.name}`, {
              x: 0.75,
              y: currentY,
              w: 5,
              fontSize: 14,
              color: textBlack,
              fontFace: 'Arial',
            });
            slideKpis.addText(`${kpi.actualValue || '—'} / ${kpi.targetValue}`, {
              x: 5.75,
              y: currentY,
              w: 2,
              fontSize: 14,
              color: textGray,
              fontFace: 'Arial',
            });
            slideKpis.addText(`${achievement.toFixed(0)}% ${statusIcon}`, {
              x: 7.75,
              y: currentY,
              w: 1.5,
              fontSize: 14,
              color: statusColor,
              fontFace: 'Arial',
              bold: true,
            });
            currentY += 0.4;
          });
          currentY += 0.2;
        }

        // Secondary KPIs
        if (secondaryKpis.length > 0) {
          slideKpis.addText('Secondary KPIs (for context):', {
            x: 0.75,
            y: currentY,
            w: '90%',
            fontSize: 12,
            bold: true,
            color: textGray,
            fontFace: 'Arial',
          });
          currentY += 0.4;

          secondaryKpis.forEach((kpi) => {
            const achievement = parseFloat(kpi.achievedPercentage) || 0;

            slideKpis.addText(`${kpi.name}`, {
              x: 0.75,
              y: currentY,
              w: 5,
              fontSize: 12,
              color: textGray,
              fontFace: 'Arial',
            });
            slideKpis.addText(`${kpi.actualValue || '—'} / ${kpi.targetValue}`, {
              x: 5.75,
              y: currentY,
              w: 2,
              fontSize: 12,
              color: textGray,
              fontFace: 'Arial',
            });
            slideKpis.addText(`${achievement.toFixed(0)}%`, {
              x: 7.75,
              y: currentY,
              w: 1.5,
              fontSize: 12,
              color: textGray,
              fontFace: 'Arial',
            });
            currentY += 0.35;
          });
        }
      }

      // Key Learnings Slide
      const slideLearnings = pptx.addSlide();
      slideLearnings.background = { color: bgLight };

      slideLearnings.addText('Key Learnings', {
        x: 0.75,
        y: 0.6,
        w: '90%',
        fontSize: 16,
        color: accentRed,
        fontFace: 'Georgia',
      });

      if (experiment.highLearningValue) {
        slideLearnings.addText('⭐ High Learning Value Experiment', {
          x: 0.75,
          y: 1.1,
          w: 8.5,
          fontSize: 14,
          color: accentRed,
          fontFace: 'Arial',
          bold: true,
        });
      }

      const learningsYPos = experiment.highLearningValue ? 1.5 : 1.1;
      const learningsText = experiment.keyLearnings || 'No key learnings recorded.';

      // Adjust font size based on learnings length
      const learningsLength = learningsText.length;
      let learningsFontSize = 24;
      let learningsLineSpacing = 32;
      if (learningsLength > 400) {
        learningsFontSize = 16;
        learningsLineSpacing = 24;
      } else if (learningsLength > 250) {
        learningsFontSize = 18;
        learningsLineSpacing = 26;
      }

      slideLearnings.addText(learningsText, {
        x: 0.75,
        y: learningsYPos,
        w: 8.5,
        h: 3.8, // Constrain height
        fontSize: experiment.keyLearnings ? learningsFontSize : 18,
        color: experiment.keyLearnings ? textBlack : textGray,
        fontFace: 'Georgia',
        italic: !experiment.keyLearnings,
        lineSpacing: learningsLineSpacing,
        valign: 'top',
        shrinkText: true,
      });

      // Slide 5: What's Next
      const slide5 = pptx.addSlide();
      slide5.background = { color: bgLight };

      slide5.addText("What's Next", {
        x: 0.75,
        y: 0.6,
        w: '90%',
        fontSize: 16,
        color: accentRed,
        fontFace: 'Georgia',
      });

      slide5.addText('Recommended actions:', {
        x: 0.75,
        y: 1.1,
        w: '90%',
        fontSize: 14,
        bold: true,
        color: textBlack,
        fontFace: 'Arial',
      });

      const nextStepsText = successScore >= 80
        ? '• Scale this initiative based on proven results\n\n• Document best practices for the team\n\n• Consider follow-up experiments to optimize further'
        : successScore >= 50
          ? '• Analyze what worked and what didn\'t\n\n• Consider pivoting the approach\n\n• Run a follow-up experiment with adjustments'
          : '• Review learnings and share with the team\n\n• Consider if the hypothesis needs revision\n\n• Explore alternative approaches';

      slide5.addText(nextStepsText, {
        x: 0.75,
        y: 1.6,
        w: 8.5,
        fontSize: 16,
        color: textBlack,
        fontFace: 'Arial',
        lineSpacing: 24,
        valign: 'top',
      });

      // Team info at bottom
      if (experiment.owners && experiment.owners.length > 0) {
        const ownerNames = experiment.owners.map(o => o.user.scientistName || o.user.name).join(', ');
        slide5.addText(`Team: ${ownerNames}`, {
          x: 0.75,
          y: 4.5,
          w: '90%',
          fontSize: 12,
          color: textGray,
          fontFace: 'Arial',
        });
      }

      // Slide 6: Thank You
      const slide6 = pptx.addSlide();
      slide6.background = { color: bgLight };

      slide6.addText('Thank You', {
        x: 0.75,
        y: 2.0,
        w: 8.5,
        fontSize: 48,
        color: accentRed,
        fontFace: 'Georgia',
      });

      slide6.addText('Questions?', {
        x: 0.75,
        y: 3.0,
        w: 8.5,
        fontSize: 24,
        color: textBlack,
        fontFace: 'Georgia',
      });

      slide6.addText(`${experiment.name} • ${formatDate(experiment.endDate)}`, {
        x: 0.75,
        y: 4.8,
        w: '90%',
        fontSize: 12,
        color: textGray,
        fontFace: 'Arial',
      });

      // Save the presentation
      await pptx.writeFile({ fileName: `${experiment.name.replace(/[^a-z0-9]/gi, '_')}_Report.pptx` });
      setToast({ message: 'Slides downloaded successfully!', type: 'success' });
    } catch (err) {
      console.error('Slide generation failed:', err);
      setToast({ message: 'Failed to generate slides. Please try again.', type: 'error' });
    } finally {
      setGeneratingSlides(false);
      setExportDropdownOpen(false);
    }
  };

  useEffect(() => {
    fetch(`/api/experiments/${id}`)
      .then(res => {
        if (!res.ok) throw new Error('Experiment not found');
        return res.json();
      })
      .then(data => {
        // Only allow viewing report for completed experiments
        if (data.status !== 'completed') {
          setError('Report is only available for completed experiments');
          setLoading(false);
          return;
        }
        setExperiment(data);
        setLoading(false);
      })
      .catch(err => {
        setError(err.message);
        setLoading(false);
      });
  }, [id]);

  if (loading) {
    return <ReportSkeleton />;
  }

  if (error) {
    return (
      <div className="max-w-4xl mx-auto">
        <div className="bg-red-50 border border-red-200 text-red-700 px-6 py-4 rounded-lg">
          <p className="font-medium">{error}</p>
          <Link to={`/experiments/${id}`} className="text-red-600 underline mt-2 inline-block">
            ← Back to experiment
          </Link>
        </div>
      </div>
    );
  }

  const successScore = parseFloat(experiment.successScore) || 0;
  const successLabel = getSuccessLabel(successScore);

  const isExporting = generatingSlides;

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-12">
      {/* Toast Notification */}
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}

      {/* Action Bar */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <Link
          to={`/experiments/${id}`}
          className="text-gray-500 hover:text-gray-700 transition-colors flex items-center gap-2 font-medium"
        >
          <span>←</span> Back to Experiment
        </Link>

        {/* Export Dropdown */}
        <div className="relative" ref={exportDropdownRef}>
          <button
            onClick={() => setExportDropdownOpen(!exportDropdownOpen)}
            disabled={isExporting}
            className="flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-blue-600 to-red-500 text-white rounded-lg hover:from-blue-700 hover:to-red-600 transition-all shadow-md hover:shadow-lg disabled:opacity-50 disabled:cursor-not-allowed font-medium"
          >
            {isExporting ? (
              <>
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                <span>Generating...</span>
              </>
            ) : (
              <>
                <span>📤</span>
                <span>Export</span>
                <span className={`ml-1 transition-transform ${exportDropdownOpen ? 'rotate-180' : ''}`}>▾</span>
              </>
            )}
          </button>

          {exportDropdownOpen && !isExporting && (
            <div className="absolute right-0 mt-2 w-56 bg-white rounded-xl shadow-xl border border-gray-100 py-2 z-20 animate-fade-in">
              <button
                onClick={() => { window.print(); setExportDropdownOpen(false); }}
                className="w-full px-4 py-3 text-left hover:bg-blue-50 flex items-center gap-3 transition-colors"
              >
                <span className="text-xl">📄</span>
                <div>
                  <p className="font-medium text-gray-800">Save as PDF</p>
                  <p className="text-xs text-gray-500">Opens print dialog</p>
                </div>
              </button>
              <button
                onClick={handleDownloadSlides}
                className="w-full px-4 py-3 text-left hover:bg-red-50 flex items-center gap-3 transition-colors"
              >
                <span className="text-xl">📽️</span>
                <div>
                  <p className="font-medium text-gray-800">Download Slides</p>
                  <p className="text-xs text-gray-500">PowerPoint presentation</p>
                </div>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* PDF Content Container */}
      <div ref={reportRef} className="space-y-8">
      {/* Report Header */}
      <div className="bg-gradient-to-r from-blue-600 to-red-500 rounded-2xl p-8 text-white shadow-lg">
        <div className="flex items-start justify-between">
          <div className="flex-1">
            <div className="flex items-center gap-3 mb-2">
              <span className="px-3 py-1 bg-white/20 rounded-full text-sm font-medium">
                📊 Experiment Report
              </span>
              <span className="px-3 py-1 bg-blue-400/30 rounded-full text-sm font-medium">
                Completed
              </span>
            </div>
            <h1 className="text-3xl font-bold mb-3">{experiment.name}</h1>
            <p className="text-blue-100 flex items-center gap-4 flex-wrap">
              <span>📅 {formatDate(experiment.startDate)} → {formatDate(experiment.endDate)}</span>
              {experiment.claudeRating && (
                <span className="flex items-center gap-1">
                  {ratingEmojis[experiment.claudeRating]} {ratingLabels[experiment.claudeRating]}
                </span>
              )}
            </p>
          </div>

          {/* Success Score Circle */}
          <div className="text-center">
            <div className="relative w-24 h-24">
              <svg className="w-24 h-24 transform -rotate-90">
                <circle
                  cx="48"
                  cy="48"
                  r="40"
                  stroke="rgba(255,255,255,0.2)"
                  strokeWidth="8"
                  fill="none"
                />
                <circle
                  cx="48"
                  cy="48"
                  r="40"
                  stroke="white"
                  strokeWidth="8"
                  fill="none"
                  strokeDasharray={`${(successScore / 100) * 251.2} 251.2`}
                  strokeLinecap="round"
                />
              </svg>
              <div className="absolute inset-0 flex items-center justify-center">
                <span className="text-2xl font-bold">{successScore}%</span>
              </div>
            </div>
            <p className="text-sm mt-1 text-blue-100">Success Score</p>
          </div>
        </div>
      </div>

      {/* Section 1: Executive Summary */}
      <section className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 md:p-8">
        <div className="flex items-center gap-3 mb-4">
          <span className="w-8 h-8 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center text-sm font-bold">1</span>
          <h2 className="text-xl font-bold text-gray-800">Executive Summary</h2>
        </div>
        <p className="text-gray-600 leading-relaxed text-base md:text-lg">
          {generateExecutiveSummary(experiment)}
        </p>
        <div className={`mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-semibold ${
          successScore >= 80 ? 'bg-green-100 text-green-700' :
          successScore >= 50 ? 'bg-amber-100 text-amber-700' :
          'bg-red-100 text-red-700'
        }`}>
          <span className="text-lg">{successScore >= 80 ? '✅' : successScore >= 50 ? '⚠️' : '❌'}</span>
          <span>{successLabel.text}</span>
        </div>
      </section>

      {/* Section 2: Hypothesis & Approach */}
      <section className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 md:p-8">
        <div className="flex items-center gap-3 mb-5">
          <span className="w-8 h-8 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center text-sm font-bold">2</span>
          <h2 className="text-xl font-bold text-gray-800">Hypothesis & Approach</h2>
        </div>
        <div className="space-y-6">
          <div>
            <h3 className="text-xs font-semibold text-blue-600 uppercase tracking-wider mb-3 flex items-center gap-2">
              <span>🎯</span> Hypothesis
            </h3>
            <p className="text-gray-700 bg-gradient-to-r from-blue-50 to-red-50 p-5 rounded-lg border-l-4 border-blue-500 text-base leading-relaxed">
              {experiment.hypothesis}
            </p>
          </div>
          {experiment.approach && (
            <div>
              <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3 flex items-center gap-2">
                <span>🔬</span> Approach
              </h3>
              <p className="text-gray-700 whitespace-pre-wrap leading-relaxed">{experiment.approach}</p>
            </div>
          )}
        </div>
      </section>

      {/* Section 3: Results */}
      <section className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 md:p-8">
        <div className="flex items-center gap-3 mb-5">
          <span className="w-8 h-8 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center text-sm font-bold">3</span>
          <h2 className="text-xl font-bold text-gray-800">Results</h2>
        </div>

        {experiment.results ? (
          <div className="mb-6">
            <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3 flex items-center gap-2">
              <span>📝</span> What Happened
            </h3>
            <p className="text-gray-700 whitespace-pre-wrap leading-relaxed">{experiment.results}</p>
          </div>
        ) : (
          <div className="mb-6 p-4 bg-gray-50 rounded-lg border border-dashed border-gray-300">
            <p className="text-gray-400 italic text-center">No results summary recorded.</p>
          </div>
        )}

        {experiment.kpis && experiment.kpis.length > 0 && (
          <div>
            <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4 flex items-center gap-2">
              <span>📊</span> KPI Performance
            </h3>
            {/* Mobile-friendly cards for KPIs */}
            <div className="block md:hidden space-y-3">
              {experiment.kpis.map((kpi) => {
                const achievement = parseFloat(kpi.achievedPercentage) || 0;
                return (
                  <div key={kpi.id} className="bg-gray-50 rounded-lg p-4 border border-gray-100">
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-semibold text-gray-800">{kpi.name}</span>
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                        kpi.priority === 'primary'
                          ? 'bg-blue-100 text-blue-700'
                          : 'bg-gray-200 text-gray-600'
                      }`}>
                        {kpi.priority === 'primary' ? '⭐ Primary' : 'Secondary'}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-sm">
                      <div>
                        <p className="text-gray-500 text-xs">Target</p>
                        <p className="font-medium">{kpi.targetValue}</p>
                      </div>
                      <div>
                        <p className="text-gray-500 text-xs">Actual</p>
                        <p className="font-medium">{kpi.actualValue || '—'}</p>
                      </div>
                      <div>
                        <p className="text-gray-500 text-xs">Achievement</p>
                        <span className={`inline-flex items-center gap-1 font-semibold ${
                          achievement >= 80 ? 'text-green-600' :
                          achievement >= 50 ? 'text-amber-600' :
                          'text-red-600'
                        }`}>
                          {getAchievementIcon(achievement)} {achievement}%
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            {/* Desktop table for KPIs */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b-2 border-gray-200 bg-gray-50">
                    <th className="text-left py-3 px-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">KPI</th>
                    <th className="text-left py-3 px-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Target</th>
                    <th className="text-left py-3 px-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Actual</th>
                    <th className="text-left py-3 px-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Achievement</th>
                    <th className="text-left py-3 px-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Priority</th>
                  </tr>
                </thead>
                <tbody>
                  {experiment.kpis.map((kpi) => {
                    const achievement = parseFloat(kpi.achievedPercentage) || 0;
                    return (
                      <tr key={kpi.id} className="border-b border-gray-100 hover:bg-gray-50 transition-colors">
                        <td className="py-4 px-4 font-semibold text-gray-800">{kpi.name}</td>
                        <td className="py-4 px-4 text-gray-600">{kpi.targetValue}</td>
                        <td className="py-4 px-4 text-gray-600 font-medium">{kpi.actualValue || '—'}</td>
                        <td className="py-4 px-4">
                          <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-semibold ${
                            achievement >= 80 ? 'bg-green-100 text-green-700' :
                            achievement >= 50 ? 'bg-amber-100 text-amber-700' :
                            'bg-red-100 text-red-700'
                          }`}>
                            {getAchievementIcon(achievement)} {achievement}%
                          </span>
                        </td>
                        <td className="py-4 px-4">
                          <span className={`px-3 py-1 rounded-full text-xs font-semibold ${
                            kpi.priority === 'primary'
                              ? 'bg-blue-100 text-blue-700'
                              : 'bg-gray-100 text-gray-600'
                          }`}>
                            {kpi.priority === 'primary' ? '⭐ Primary' : 'Secondary'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Section 4: Key Learnings */}
      <section className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 md:p-8">
        <div className="flex items-center gap-3 mb-5">
          <span className="w-8 h-8 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center text-sm font-bold">4</span>
          <h2 className="text-xl font-bold text-gray-800 flex items-center gap-3">
            Key Learnings
            {experiment.highLearningValue && (
              <span className="px-3 py-1 bg-gradient-to-r from-orange-100 to-amber-100 text-orange-700 rounded-full text-xs font-semibold border border-orange-200 flex items-center gap-1">
                <span>🔥</span> Spectacular Flameout
              </span>
            )}
          </h2>
        </div>
        {experiment.keyLearnings ? (
          <div className="bg-gradient-to-r from-amber-50 to-yellow-50 border border-amber-200 rounded-lg p-5">
            <div className="flex items-start gap-3">
              <span className="text-2xl">💡</span>
              <p className="text-gray-700 whitespace-pre-wrap leading-relaxed flex-1">
                {experiment.keyLearnings}
              </p>
            </div>
          </div>
        ) : (
          <div className="p-4 bg-gray-50 rounded-lg border border-dashed border-gray-300">
            <p className="text-gray-400 italic text-center">No key learnings recorded.</p>
          </div>
        )}
      </section>

      {/* Section 5: Team */}
      <section className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 md:p-8">
        <div className="flex items-center gap-3 mb-5">
          <span className="w-8 h-8 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center text-sm font-bold">5</span>
          <h2 className="text-xl font-bold text-gray-800">Team</h2>
        </div>
        <div className="space-y-5">
          {experiment.owners && experiment.owners.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3 flex items-center gap-2">
                <span>👥</span> Experiment Owners
              </h3>
              <div className="flex flex-wrap gap-3">
                {experiment.owners.map((owner) => (
                  <div
                    key={owner.id}
                    className="flex items-center gap-3 bg-gradient-to-r from-gray-50 to-blue-50 px-4 py-3 rounded-xl border border-gray-100 hover:shadow-sm transition-shadow"
                  >
                    {owner.user.profilePicUrl ? (
                      <img
                        src={owner.user.profilePicUrl}
                        alt=""
                        className="w-10 h-10 rounded-full ring-2 ring-white shadow-sm"
                      />
                    ) : (
                      <span className="w-10 h-10 rounded-full bg-gradient-to-br from-blue-500 to-red-500 flex items-center justify-center text-white font-semibold shadow-sm ring-2 ring-white">
                        {owner.user.name[0]}
                      </span>
                    )}
                    <div>
                      <p className="font-semibold text-gray-800">{owner.user.scientistName || owner.user.name}</p>
                      <p className="text-xs text-blue-600 font-medium capitalize">{owner.role === 'lead' ? '⭐ Lead' : 'Contributor'}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {experiment.createdBy && (
            <div className="pt-4 border-t border-gray-100">
              <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">Created By</h3>
              <div className="flex items-center gap-3 text-gray-600">
                {experiment.createdBy.profilePicUrl ? (
                  <img
                    src={experiment.createdBy.profilePicUrl}
                    alt=""
                    className="w-7 h-7 rounded-full"
                  />
                ) : (
                  <span className="w-7 h-7 rounded-full bg-gradient-to-br from-blue-400 to-red-400 flex items-center justify-center text-white text-xs font-semibold">
                    {experiment.createdBy.name[0]}
                  </span>
                )}
                <span className="font-medium">{experiment.createdBy.scientistName || experiment.createdBy.name}</span>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Section 6: Claude's Assessment */}
      {experiment.claudeRating && (
        <section className="bg-gradient-to-br from-red-50 to-blue-50 rounded-xl shadow-sm border-l-4 border-l-red-500 border border-red-200 p-6 md:p-8 relative overflow-hidden">
          {/* Subtle lab pattern overlay */}
          <div className="absolute top-0 right-0 w-32 h-32 opacity-5 pointer-events-none">
            <svg viewBox="0 0 100 100" className="w-full h-full text-red-900">
              <path d="M30 80 L50 30 L70 80 Z M40 80 L50 50 L60 80 Z" fill="currentColor" />
              <circle cx="50" cy="20" r="8" fill="currentColor" />
            </svg>
          </div>

          <div className="flex items-center gap-3 mb-5">
            <span className="w-8 h-8 rounded-full bg-red-200 text-red-600 flex items-center justify-center text-sm font-bold">6</span>
            <h2 className="text-xl font-bold text-gray-800">Claude's Pre-Experiment Assessment</h2>
            <span className="text-xs font-semibold text-red-500 bg-red-100 px-2 py-1 rounded-full">🤖 AI Rating</span>
          </div>

          <div className="flex items-start gap-4">
            <div className="w-16 h-16 bg-white rounded-xl shadow-sm flex items-center justify-center text-4xl border border-red-100">
              {ratingEmojis[experiment.claudeRating]}
            </div>
            <div className="flex-1">
              <h3 className="text-xl font-bold text-gray-800 mb-1">
                {ratingLabels[experiment.claudeRating]}
              </h3>
              <p className="text-red-500 text-sm font-medium mb-3">
                {ratingDescriptions[experiment.claudeRating]}
              </p>
              {experiment.claudeRationale && (
                <blockquote className="text-gray-700 whitespace-pre-wrap italic border-l-2 border-red-300 pl-4 py-1 bg-white/50 rounded-r-lg">
                  "{experiment.claudeRationale}"
                </blockquote>
              )}
            </div>
          </div>

          {experiment.suggestedExperts && experiment.suggestedExperts.length > 0 && (
            <div className="mt-5 pt-4 border-t border-red-200/50">
              <h3 className="text-xs font-semibold text-red-500 uppercase tracking-wider mb-2 flex items-center gap-1">
                <span>👥</span> Suggested Experts
              </h3>
              <div className="flex flex-wrap gap-2">
                {experiment.suggestedExperts.map((expert, idx) => (
                  <span
                    key={idx}
                    className="px-3 py-1.5 bg-white rounded-full text-sm text-red-600 border border-red-200 shadow-sm font-medium"
                  >
                    {expert}
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Section 7: What's Next */}
      <section className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 md:p-8">
        <div className="flex items-center justify-between flex-wrap gap-4 mb-5">
          <div className="flex items-center gap-3">
            <span className="w-8 h-8 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center text-sm font-bold">7</span>
            <h2 className="text-xl font-bold text-gray-800">What's Next</h2>
          </div>
          {!nextSteps && (
            <button
              onClick={handleGenerateNextSteps}
              disabled={generatingNextSteps}
              className="flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-blue-500 to-red-500 text-white rounded-lg hover:from-blue-600 hover:to-red-500 transition-all shadow-md hover:shadow-lg disabled:opacity-50 disabled:cursor-not-allowed font-medium"
            >
              {generatingNextSteps ? (
                <>
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                  <span>Thinking...</span>
                </>
              ) : (
                <>
                  <span>🤖</span>
                  <span>Ask Claude for Suggestions</span>
                </>
              )}
            </button>
          )}
        </div>

        {nextSteps ? (
          <div className="space-y-3">
            {nextSteps.map((step, idx) => {
              const typeConfig = {
                scale: { bg: 'bg-green-50', border: 'border-green-200', icon: '📈', text: 'text-green-700', label: 'Scale' },
                iterate: { bg: 'bg-blue-50', border: 'border-blue-200', icon: '🔄', text: 'text-blue-700', label: 'Iterate' },
                pivot: { bg: 'bg-amber-50', border: 'border-amber-200', icon: '🔀', text: 'text-amber-700', label: 'Pivot' },
                learn: { bg: 'bg-red-50', border: 'border-red-200', icon: '📚', text: 'text-red-600', label: 'Learn' },
                archive: { bg: 'bg-gray-50', border: 'border-gray-200', icon: '📦', text: 'text-gray-700', label: 'Archive' },
              };
              const config = typeConfig[step.type] || typeConfig.learn;

              return (
                <div
                  key={idx}
                  className={`${config.bg} ${config.border} border rounded-xl p-4 md:p-5 flex items-start gap-4 hover:shadow-sm transition-shadow`}
                >
                  <span className="text-2xl mt-0.5">{config.icon}</span>
                  <div className="flex-1 min-w-0">
                    <h3 className={`font-semibold ${config.text} text-base`}>{step.title}</h3>
                    <p className="text-gray-600 text-sm mt-1 leading-relaxed">{step.description}</p>
                  </div>
                  <span className={`px-3 py-1 rounded-full text-xs font-semibold ${config.bg} ${config.text} border ${config.border} whitespace-nowrap`}>
                    {config.label}
                  </span>
                </div>
              );
            })}
            <div className="pt-4 mt-4 border-t border-gray-100">
              <p className="text-xs text-gray-400 flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-red-100 flex items-center justify-center text-red-500">🤖</span>
                <span>Generated by Claude based on experiment results and learnings</span>
              </p>
            </div>
          </div>
        ) : (
          <div className="bg-gradient-to-r from-blue-50 to-red-50 border border-dashed border-blue-200 rounded-xl p-8 text-center">
            <span className="text-4xl block mb-3">🚀</span>
            <p className="text-gray-600 font-medium mb-1">Ready for recommendations?</p>
            <p className="text-gray-400 text-sm">
              Click "Ask Claude for Suggestions" to get AI-powered next steps based on your experiment results.
            </p>
          </div>
        )}
      </section>

      {/* Footer */}
      <footer className="text-center pt-6 mt-6 border-t border-gray-200">
        <div className="flex items-center justify-center gap-2 text-gray-400 text-sm">
          <span className="text-lg">🧪</span>
          <span>Generated by <strong className="text-blue-500">Shiny Labs</strong></span>
          <span>•</span>
          <span>{new Date().toLocaleDateString('en-US', {
            month: 'long',
            day: 'numeric',
            year: 'numeric'
          })}</span>
        </div>
      </footer>
      </div>{/* End PDF Content Container */}
    </div>
  );
}
