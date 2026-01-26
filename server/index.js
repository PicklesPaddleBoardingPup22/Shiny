import express from 'express';
import cors from 'cors';
import session from 'express-session';
import passport from 'passport';
import { Strategy as GoogleStrategy } from 'passport-google-oauth20';
import { PrismaClient } from '@prisma/client';
import Anthropic from '@anthropic-ai/sdk';
import { tavily } from '@tavily/core';
import { WebClient } from '@slack/web-api';
import cron from 'node-cron';
import dotenv from 'dotenv';

// Load environment variables from root .env file
dotenv.config({ path: '../.env' });

// Validate Anthropic API key
if (!process.env.ANTHROPIC_API_KEY) {
  console.warn('WARNING: ANTHROPIC_API_KEY not found in environment. Claude features will not work.');
}

// Initialize Anthropic client with explicit API key
const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

// Initialize Tavily client (optional - only if API key is provided)
const tavilyClient = process.env.TAVILY_API_KEY
  ? tavily({ apiKey: process.env.TAVILY_API_KEY })
  : null;

// Initialize Slack client (optional - only if bot token is provided)
const slackClient = process.env.SLACK_BOT_TOKEN
  ? new WebClient(process.env.SLACK_BOT_TOKEN)
  : null;
const slackChannelId = process.env.SLACK_CHANNEL_ID;
const slackFindingPmfChannelId = process.env.SLACK_FINDING_PMF_CHANNEL_ID;

// Slack user mapping for @mentions in daily focus posts
const SLACK_USER_MAP = {
  'Aidan': '@aidan',
  'Hanan': '@hanan',
  'Damien': '@damien',
  'Erin': '@erin sullivan',
  'Jack': '@jack bridger',
  'Stuart': '@stuart bowness',
  'Travis': '@travis longoria',
};

const app = express();
const PORT = 3001;
const prisma = new PrismaClient();

// Trust proxy - required for secure cookies behind Vercel/Render proxy
app.set('trust proxy', 1);

// CORS configuration - allow credentials for session cookies
app.use(cors({
  origin: process.env.CLIENT_URL || 'http://localhost:5173',
  credentials: true,
}));
app.use(express.json());

// Session configuration
app.use(session({
  secret: process.env.SESSION_SECRET || 'shiny-lab-secret-change-in-production',
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: process.env.NODE_ENV === 'production',
    httpOnly: true,
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
  },
}));

// Passport initialization
app.use(passport.initialize());
app.use(passport.session());

// Passport serialization
passport.serializeUser((user, done) => {
  done(null, user.id);
});

passport.deserializeUser(async (id, done) => {
  try {
    const user = await prisma.user.findUnique({ where: { id } });
    done(null, user);
  } catch (error) {
    done(error, null);
  }
});

// Google OAuth Strategy
if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  passport.use(new GoogleStrategy({
    clientID: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    callbackURL: process.env.GOOGLE_CALLBACK_URL || 'http://localhost:3001/auth/google/callback',
  }, async (accessToken, refreshToken, profile, done) => {
    try {
      const email = profile.emails?.[0]?.value;

      if (!email) {
        return done(null, false, { message: 'No email found in Google profile' });
      }

      // Check if email is from layercode.com domain
      if (!email.endsWith('@layercode.com')) {
        return done(null, false, { message: 'Only @layercode.com emails are allowed' });
      }

      // Find existing user by email - DO NOT create new users
      const user = await prisma.user.findUnique({
        where: { email },
      });

      if (!user) {
        return done(null, false, { message: 'You are not part of the Shiny team. Ask an admin to add you.' });
      }

      // Return existing user WITHOUT updating their profile pic from Google
      return done(null, user);
    } catch (error) {
      return done(error, null);
    }
  }));
  console.log('Google OAuth configured');
} else {
  console.log('Google OAuth not configured - missing GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET');
}

// Auth middleware for protected routes
const requireAuth = (req, res, next) => {
  if (req.isAuthenticated()) {
    return next();
  }
  res.status(401).json({ error: 'Authentication required' });
};

// =============================================================================
// AUTH ROUTES
// =============================================================================

// Start Google OAuth flow
app.get('/auth/google', passport.authenticate('google', {
  scope: ['profile', 'email'],
}));

// Google OAuth callback with custom error handling
app.get('/auth/google/callback', (req, res, next) => {
  passport.authenticate('google', (err, user, info) => {
    if (err) {
      console.error('OAuth error:', err);
      return res.redirect(`${process.env.CLIENT_URL || 'http://localhost:3000'}/login?error=server_error`);
    }
    if (!user) {
      // Authentication failed - check the message
      const errorType = info?.message?.includes('not part of the Shiny team')
        ? 'not_team_member'
        : info?.message?.includes('layercode.com')
        ? 'invalid_domain'
        : 'auth_failed';
      return res.redirect(`${process.env.CLIENT_URL || 'http://localhost:3000'}/login?error=${errorType}`);
    }
    // Log in the user
    req.logIn(user, (loginErr) => {
      if (loginErr) {
        console.error('Login error:', loginErr);
        return res.redirect(`${process.env.CLIENT_URL || 'http://localhost:3000'}/login?error=login_failed`);
      }
      // Successful authentication, redirect to dashboard
      return res.redirect(process.env.CLIENT_URL || 'http://localhost:3000');
    });
  })(req, res, next);
});

// Logout
app.post('/auth/logout', (req, res) => {
  req.logout((err) => {
    if (err) {
      return res.status(500).json({ error: 'Failed to logout' });
    }
    res.json({ success: true });
  });
});

// Get current user
app.get('/api/auth/me', (req, res) => {
  if (req.isAuthenticated()) {
    res.json({ user: req.user });
  } else {
    res.json({ user: null });
  }
});

// =============================================================================
// SLACK NOTIFICATIONS
// =============================================================================

// Helper to send Slack notifications
async function sendSlackNotification(message, blocks = null) {
  if (!slackClient || !slackChannelId) {
    console.log('Slack not configured, skipping notification:', message);
    return null;
  }

  try {
    const result = await slackClient.chat.postMessage({
      channel: slackChannelId,
      text: message,
      blocks: blocks,
    });
    console.log('Slack notification sent:', result.ts);
    return result;
  } catch (error) {
    console.error('Failed to send Slack notification:', error);
    return null;
  }
}

// Notify when an experiment starts (status changes to active)
async function notifyExperimentStarted(experiment, owners) {
  const ownerNames = owners.map(o => o.user.name).join(', ');
  const message = `🧪 *New experiment started!*\n*${experiment.name}*\nLed by: ${ownerNames}\nHypothesis: ${experiment.hypothesis?.substring(0, 150)}${experiment.hypothesis?.length > 150 ? '...' : ''}`;

  const blocks = [
    {
      type: 'header',
      text: {
        type: 'plain_text',
        text: '🧪 New Experiment Started!',
        emoji: true,
      },
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*${experiment.name}*`,
      },
    },
    {
      type: 'section',
      fields: [
        {
          type: 'mrkdwn',
          text: `*Led by:*\n${ownerNames}`,
        },
        {
          type: 'mrkdwn',
          text: `*Timeline:*\n${new Date(experiment.startDate).toLocaleDateString()} - ${new Date(experiment.endDate).toLocaleDateString()}`,
        },
      ],
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*Hypothesis:*\n${experiment.hypothesis?.substring(0, 300)}${experiment.hypothesis?.length > 300 ? '...' : ''}`,
      },
    },
    {
      type: 'divider',
    },
  ];

  return sendSlackNotification(message, blocks);
}

// Notify when an experiment is completed
async function notifyExperimentCompleted(experiment, owners) {
  const ownerNames = owners.map(o => o.user.name).join(', ');
  const score = experiment.successScore ? parseFloat(experiment.successScore) : null;
  const ratingEmoji = {
    nuclear_fusion: '☢️',
    chain_reaction: '⚡',
    bunsen_burner: '🔥',
    stink_bomb: '💨',
  };
  const emoji = experiment.claudeRating ? ratingEmoji[experiment.claudeRating] || '🔬' : '🔬';

  const isSuccess = score !== null && score >= 80;
  const statusEmoji = isSuccess ? '✅' : (experiment.highLearningValue ? '💡' : '📊');

  const message = `${statusEmoji} *Experiment completed!*\n*${experiment.name}*\nScore: ${score !== null ? `${score}%` : 'Not rated'} ${emoji}\nLed by: ${ownerNames}`;

  const blocks = [
    {
      type: 'header',
      text: {
        type: 'plain_text',
        text: `${statusEmoji} Experiment Completed!`,
        emoji: true,
      },
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*${experiment.name}*`,
      },
    },
    {
      type: 'section',
      fields: [
        {
          type: 'mrkdwn',
          text: `*Success Score:*\n${score !== null ? `${score}%` : 'Not rated'}`,
        },
        {
          type: 'mrkdwn',
          text: `*Claude Rating:*\n${emoji} ${experiment.claudeRating?.replace('_', ' ') || 'Pending'}`,
        },
      ],
    },
    {
      type: 'section',
      fields: [
        {
          type: 'mrkdwn',
          text: `*Led by:*\n${ownerNames}`,
        },
        {
          type: 'mrkdwn',
          text: `*High Learning Value:*\n${experiment.highLearningValue ? 'Yes 💡' : 'No'}`,
        },
      ],
    },
  ];

  if (experiment.keyLearnings) {
    blocks.push({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*Key Learnings:*\n${experiment.keyLearnings.substring(0, 300)}${experiment.keyLearnings.length > 300 ? '...' : ''}`,
      },
    });
  }

  blocks.push({ type: 'divider' });

  return sendSlackNotification(message, blocks);
}

// Send daily pulse summary
async function sendDailyPulse() {
  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  // Get today's stats
  const [activeExperiments, completedToday, newIdeas, totalBacklog] = await Promise.all([
    prisma.experiment.count({ where: { status: 'active' } }),
    prisma.experiment.count({
      where: {
        status: 'completed',
        updatedAt: { gte: startOfDay },
      },
    }),
    prisma.backlogIdea.count({
      where: {
        createdAt: { gte: startOfDay },
      },
    }),
    prisma.backlogIdea.count({ where: { status: 'backlog' } }),
  ]);

  // Get active experiments with owners
  const activeExps = await prisma.experiment.findMany({
    where: { status: 'active' },
    include: {
      owners: { include: { user: true } },
    },
    orderBy: { endDate: 'asc' },
    take: 5,
  });

  const message = `☀️ *Daily Lab Pulse*\n🧪 ${activeExperiments} active experiments\n✅ ${completedToday} completed today\n💡 ${totalBacklog} ideas in backlog`;

  const blocks = [
    {
      type: 'header',
      text: {
        type: 'plain_text',
        text: '☀️ Daily Lab Pulse',
        emoji: true,
      },
    },
    {
      type: 'section',
      fields: [
        {
          type: 'mrkdwn',
          text: `*Active Experiments:*\n🧪 ${activeExperiments}`,
        },
        {
          type: 'mrkdwn',
          text: `*Completed Today:*\n✅ ${completedToday}`,
        },
      ],
    },
    {
      type: 'section',
      fields: [
        {
          type: 'mrkdwn',
          text: `*New Ideas Today:*\n💡 ${newIdeas}`,
        },
        {
          type: 'mrkdwn',
          text: `*Total Backlog:*\n📋 ${totalBacklog}`,
        },
      ],
    },
  ];

  if (activeExps.length > 0) {
    blocks.push({
      type: 'divider',
    });
    blocks.push({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: '*Currently Running:*',
      },
    });

    activeExps.forEach(exp => {
      const leads = exp.owners.filter(o => o.role === 'lead').map(o => o.user.name);
      const daysLeft = Math.ceil((new Date(exp.endDate) - now) / (1000 * 60 * 60 * 24));
      const urgency = daysLeft <= 3 ? '🔴' : daysLeft <= 7 ? '🟡' : '🟢';

      blocks.push({
        type: 'context',
        elements: [
          {
            type: 'mrkdwn',
            text: `${urgency} *${exp.name}* — ${leads.join(', ')} — ${daysLeft} days left`,
          },
        ],
      });
    });
  }

  blocks.push({ type: 'divider' });

  return sendSlackNotification(message, blocks);
}

// =============================================================================
// DAILY EXPERIMENT FOCUS POSTS
// =============================================================================

// Helper to get Slack mention for a user
function getSlackMention(userName) {
  // Try exact match first
  if (SLACK_USER_MAP[userName]) {
    return SLACK_USER_MAP[userName];
  }
  // Try first name match
  const firstName = userName.split(' ')[0];
  if (SLACK_USER_MAP[firstName]) {
    return SLACK_USER_MAP[firstName];
  }
  // Fallback to just the name
  return userName;
}

// Generate focus content using Claude
async function generateExperimentFocus(experiment) {
  const now = new Date();
  const daysLeft = Math.ceil((new Date(experiment.endDate) - now) / (1000 * 60 * 60 * 24));

  // Format KPIs
  const kpiList = experiment.kpis && experiment.kpis.length > 0
    ? experiment.kpis.map(k => `- ${k.name}: Target ${k.targetValue} (${k.priority})`).join('\n')
    : 'No KPIs defined';

  // Format tasks by status
  const pendingTasks = experiment.tasks?.filter(t => t.status !== 'completed') || [];
  const completedTasks = experiment.tasks?.filter(t => t.status === 'completed') || [];

  const taskList = pendingTasks.length > 0
    ? pendingTasks.map(t => `- ${t.description} (${t.taskType}, ${t.status})`).join('\n')
    : 'No pending tasks';

  // Get owner names
  const owners = experiment.owners?.map(o => o.user.name) || [];

  const prompt = `You are a helpful assistant for an experimentation team at a startup called Layercode. Based on the experiment data below, generate a brief daily focus message (2-3 sentences max) that tells the experiment owner(s) what they should focus on today.

EXPERIMENT DATA:
- Name: ${experiment.name}
- Hypothesis: ${experiment.hypothesis || 'Not specified'}
- Days remaining: ${daysLeft}
- Status: ${experiment.status}

KPIs:
${kpiList}

Pending Tasks:
${taskList}

Tasks Completed: ${completedTasks.length}

RULES:
- Be direct and actionable
- If there are pending tasks, prioritize mentioning the most urgent ones
- If time is running low (< 5 days), emphasize urgency
- Focus on what moves the experiment forward today
- Keep it conversational but brief
- Do NOT use emojis
- Do NOT start with "Today" or "Focus on"
- Do NOT mention the experiment name

Return ONLY the focus message, nothing else.`;

  try {
    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 200,
      messages: [{ role: 'user', content: prompt }],
    });

    return response.content[0].text.trim();
  } catch (error) {
    console.error('Failed to generate focus for experiment:', experiment.name, error);
    // Fallback message if Claude fails
    const fallback = pendingTasks.length > 0
      ? `Work on: ${pendingTasks[0].description}`
      : 'Review experiment progress and update KPIs';
    return fallback;
  }
}

// Send daily focus post for a single experiment
async function sendExperimentFocusPost(experiment, focusMessage) {
  if (!slackClient || !slackFindingPmfChannelId) {
    console.log('Slack #finding-pmf not configured, skipping focus post for:', experiment.name);
    return null;
  }

  // Get owner mentions
  const owners = experiment.owners?.map(o => getSlackMention(o.user.name)) || [];
  const ownerMentions = owners.length > 0 ? owners.join(' ') : 'Team';

  // Count pending tasks
  const pendingTasks = experiment.tasks?.filter(t => t.status !== 'completed') || [];

  // Calculate days left
  const now = new Date();
  const daysLeft = Math.ceil((new Date(experiment.endDate) - now) / (1000 * 60 * 60 * 24));

  // Build the message
  const text = `*${experiment.name}*

*Today's priorities:* ${focusMessage}

*Pending tasks:* ${pendingTasks.length}
*Days left:* ${daysLeft}

${ownerMentions}`;

  const blocks = [
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*${experiment.name}*`,
      },
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*Today's priorities:* ${focusMessage}`,
      },
    },
    {
      type: 'context',
      elements: [
        {
          type: 'mrkdwn',
          text: `*Pending tasks:* ${pendingTasks.length}  |  *Days left:* ${daysLeft}`,
        },
      ],
    },
    {
      type: 'context',
      elements: [
        {
          type: 'mrkdwn',
          text: ownerMentions,
        },
      ],
    },
    {
      type: 'divider',
    },
  ];

  try {
    const result = await slackClient.chat.postMessage({
      channel: slackFindingPmfChannelId,
      text: text,
      blocks: blocks,
    });
    console.log('Focus post sent for:', experiment.name, result.ts);
    return result;
  } catch (error) {
    console.error('Failed to send focus post for:', experiment.name, error);
    return null;
  }
}

// Send all daily focus posts
async function sendAllDailyFocusPosts() {
  console.log('Starting daily focus posts...');

  // Get all active experiments with their details
  const activeExperiments = await prisma.experiment.findMany({
    where: { status: 'active' },
    include: {
      owners: { include: { user: true } },
      tasks: { include: { owner: true } },
      kpis: true,
    },
    orderBy: { endDate: 'asc' },
  });

  if (activeExperiments.length === 0) {
    console.log('No active experiments to post focus for');
    return { success: true, count: 0 };
  }

  console.log(`Found ${activeExperiments.length} active experiments`);

  const results = [];
  for (const experiment of activeExperiments) {
    try {
      // Generate focus message using Claude
      const focusMessage = await generateExperimentFocus(experiment);

      // Send the post
      const result = await sendExperimentFocusPost(experiment, focusMessage);
      results.push({
        experiment: experiment.name,
        success: !!result,
        focusMessage,
      });

      // Small delay between posts to avoid rate limiting
      await new Promise(resolve => setTimeout(resolve, 500));
    } catch (error) {
      console.error('Error processing experiment:', experiment.name, error);
      results.push({
        experiment: experiment.name,
        success: false,
        error: error.message,
      });
    }
  }

  const successCount = results.filter(r => r.success).length;
  console.log(`Daily focus posts complete: ${successCount}/${activeExperiments.length} successful`);

  return {
    success: true,
    total: activeExperiments.length,
    posted: successCount,
    results,
  };
}

// Dashboard API
app.get('/api/dashboard', async (req, res) => {
  try {
    const experiments = await prisma.experiment.findMany({
      include: { createdBy: true },
    });

    const totalExperiments = experiments.length;
    const activeExperiments = experiments.filter(e => e.status === 'active');
    const completedExperiments = experiments.filter(e => e.status === 'completed');

    // Calculate average success score of all completed experiments
    const experimentsWithScores = completedExperiments.filter(
      e => e.successScore !== null && e.successScore !== undefined
    );
    const successRate = experimentsWithScores.length > 0
      ? Math.round(
          experimentsWithScores.reduce((sum, e) => sum + parseFloat(e.successScore), 0) /
          experimentsWithScores.length
        )
      : 0;

    const recentCompleted = await prisma.experiment.findMany({
      where: { status: 'completed' },
      orderBy: { updatedAt: 'desc' },
      take: 5,
      include: { createdBy: true, owners: { include: { user: true }, orderBy: { role: 'asc' } } },
    });

    const activeList = await prisma.experiment.findMany({
      where: { status: 'active' },
      orderBy: { startDate: 'asc' },
      include: { createdBy: true, tasks: true, owners: { include: { user: true }, orderBy: { role: 'asc' } } },
    });

    // All-time best experiments (top 3 by success score)
    const leaderboard = await prisma.experiment.findMany({
      where: { status: 'completed', successScore: { gte: 0 } },
      orderBy: { successScore: 'desc' },
      take: 3,
      include: { createdBy: true, owners: { include: { user: true }, orderBy: { role: 'asc' } } },
    });

    const flameouts = await prisma.experiment.findMany({
      where: {
        status: 'completed',
        highLearningValue: true,
        OR: [{ successScore: { lt: 80 } }, { successScore: null }],
      },
      orderBy: { updatedAt: 'desc' },
      take: 5,
      include: { createdBy: true, owners: { include: { user: true }, orderBy: { role: 'asc' } } },
    });

    // Hot ideas from the backlog (most upvoted)
    const hotIdeas = await prisma.backlogIdea.findMany({
      where: { status: 'backlog' },
      orderBy: { upvotes: 'desc' },
      take: 5,
      include: { suggestedBy: true },
    });

    res.json({
      stats: { totalExperiments, activeCount: activeExperiments.length, successRate },
      activeExperiments: activeList,
      recentCompleted,
      leaderboard,
      flameouts,
      hotIdeas,
    });
  } catch (error) {
    console.error('Dashboard error:', error);
    res.status(500).json({ error: 'Failed to fetch dashboard data' });
  }
});

// Users API
app.get('/api/users', async (req, res) => {
  try {
    const users = await prisma.user.findMany({ orderBy: { name: 'asc' } });
    res.json(users);
  } catch (error) {
    console.error('Users error:', error);
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

// Get single user profile with stats
app.get('/api/users/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const user = await prisma.user.findUnique({
      where: { id },
      include: {
        ownedExperiments: {
          include: {
            experiment: {
              include: {
                owners: { include: { user: true } },
              },
            },
          },
        },
      },
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Calculate stats
    const experimentsLed = user.ownedExperiments.filter(oe => oe.role === 'lead').length;
    const experimentsContributed = user.ownedExperiments.filter(oe => oe.role === 'contributor').length;

    // Get completed experiments for success rate calculation
    const completedExperiments = user.ownedExperiments
      .map(oe => oe.experiment)
      .filter(exp => exp.status === 'completed');

    const successfulExperiments = completedExperiments.filter(
      exp => exp.successScore && parseFloat(exp.successScore) >= 80
    );

    const successRate = completedExperiments.length > 0
      ? Math.round((successfulExperiments.length / completedExperiments.length) * 100)
      : null;

    const avgScore = completedExperiments.length > 0
      ? Math.round(
          completedExperiments
            .filter(exp => exp.successScore)
            .reduce((sum, exp) => sum + parseFloat(exp.successScore), 0) /
          completedExperiments.filter(exp => exp.successScore).length
        )
      : null;

    // Get all experiments (for the experiments list)
    const experiments = user.ownedExperiments.map(oe => ({
      ...oe.experiment,
      userRole: oe.role,
    }));

    res.json({
      ...user,
      stats: {
        experimentsLed,
        experimentsContributed,
        successRate,
        avgScore,
        totalCompleted: completedExperiments.length,
      },
      experiments,
    });
  } catch (error) {
    console.error('User profile error:', error);
    res.status(500).json({ error: 'Failed to fetch user profile' });
  }
});

// Add skill to user profile
app.post('/api/users/:id/skills', async (req, res) => {
  try {
    const { id } = req.params;
    const { skill, currentUserEmail } = req.body;

    if (!skill || !skill.trim()) {
      return res.status(400).json({ error: 'Skill is required' });
    }

    // Get the target user
    const targetUser = await prisma.user.findUnique({ where: { id } });
    if (!targetUser) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Check authorization: user can add to own profile, or Erin (admin) can add to anyone
    const isOwnProfile = targetUser.email === currentUserEmail;
    const isAdmin = currentUserEmail === 'erin@layercode.com';

    if (!isOwnProfile && !isAdmin) {
      return res.status(403).json({ error: 'Not authorized to add skills to this profile' });
    }

    // Check if skill already exists (case-insensitive)
    const normalizedSkill = skill.trim().toLowerCase();
    if (targetUser.skills.some(s => s.toLowerCase() === normalizedSkill)) {
      return res.status(400).json({ error: 'Skill already exists' });
    }

    // Add the skill
    const updatedUser = await prisma.user.update({
      where: { id },
      data: {
        skills: [...targetUser.skills, skill.trim()],
      },
    });

    res.json({ skills: updatedUser.skills });
  } catch (error) {
    console.error('Add skill error:', error);
    res.status(500).json({ error: 'Failed to add skill' });
  }
});

// Delete skill from user profile
app.delete('/api/users/:id/skills', async (req, res) => {
  try {
    const { id } = req.params;
    const { skill, currentUserEmail } = req.body;

    if (!skill) {
      return res.status(400).json({ error: 'Skill is required' });
    }

    // Get the target user
    const targetUser = await prisma.user.findUnique({ where: { id } });
    if (!targetUser) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Check authorization
    const isOwnProfile = targetUser.email === currentUserEmail;
    const isAdmin = currentUserEmail === 'erin@layercode.com';

    if (!isOwnProfile && !isAdmin) {
      return res.status(403).json({ error: 'Not authorized to remove skills from this profile' });
    }

    // Remove the skill
    const updatedSkills = targetUser.skills.filter(
      s => s.toLowerCase() !== skill.toLowerCase()
    );

    const updatedUser = await prisma.user.update({
      where: { id },
      data: { skills: updatedSkills },
    });

    res.json({ skills: updatedUser.skills });
  } catch (error) {
    console.error('Delete skill error:', error);
    res.status(500).json({ error: 'Failed to remove skill' });
  }
});

// Update user profile
app.put('/api/users/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { name, scientistName, bio, profilePicUrl, currentUserEmail } = req.body;

    // Get the target user
    const targetUser = await prisma.user.findUnique({ where: { id } });
    if (!targetUser) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Check authorization - only allow editing own profile
    if (targetUser.email !== currentUserEmail) {
      return res.status(403).json({ error: 'You can only edit your own profile' });
    }

    // Build update data (email cannot be changed)
    const updateData = {};
    if (name !== undefined) updateData.name = name.trim();
    if (scientistName !== undefined) updateData.scientistName = scientistName.trim();
    if (bio !== undefined) updateData.bio = bio.trim() || null;
    if (profilePicUrl !== undefined) updateData.profilePicUrl = profilePicUrl.trim() || null;

    const updatedUser = await prisma.user.update({
      where: { id },
      data: updateData,
    });

    res.json(updatedUser);
  } catch (error) {
    console.error('Update user error:', error);
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

// Experiments API
app.get('/api/experiments', async (req, res) => {
  try {
    const { status } = req.query;
    const where = status && status !== 'all' ? { status } : {};

    const experiments = await prisma.experiment.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        createdBy: true,
        owners: { include: { user: true }, orderBy: { role: 'asc' } },
        _count: { select: { tasks: true, kpis: true } },
      },
    });
    res.json(experiments);
  } catch (error) {
    console.error('Experiments list error:', error);
    res.status(500).json({ error: 'Failed to fetch experiments' });
  }
});

app.post('/api/experiments', async (req, res) => {
  try {
    const {
      name, hypothesis, approach, startDate, endDate,
      budgetTime, budgetMoney, createdById, kpis, tasks, ownerIds, fromIdeaId,
    } = req.body;

    const experiment = await prisma.experiment.create({
      data: {
        name,
        hypothesis,
        approach,
        startDate: new Date(startDate),
        endDate: new Date(endDate),
        budgetTime,
        budgetMoney: budgetMoney ? parseFloat(budgetMoney) : null,
        createdById,
        status: 'draft',
        kpis: {
          create: kpis?.map(kpi => ({
            name: kpi.name,
            targetValue: kpi.targetValue,
            priority: kpi.priority,
          })) || [],
        },
        tasks: {
          create: tasks?.map(task => ({
            description: task.description,
            taskType: task.taskType,
            ownerId: task.ownerId || null,
          })) || [],
        },
        owners: {
          create: ownerIds?.map((userId, index) => ({
            userId,
            role: index === 0 ? 'lead' : 'contributor',
          })) || [],
        },
      },
      include: {
        createdBy: true,
        kpis: true,
        tasks: { include: { owner: true } },
        owners: { include: { user: true }, orderBy: { role: 'asc' } },
      },
    });

    // If this experiment was promoted from a backlog idea, update the idea
    if (fromIdeaId) {
      await prisma.backlogIdea.update({
        where: { id: fromIdeaId },
        data: {
          status: 'promoted',
          promotedToExperimentId: experiment.id,
        },
      });
    }

    res.status(201).json(experiment);
  } catch (error) {
    console.error('Create experiment error:', error);
    res.status(500).json({ error: 'Failed to create experiment' });
  }
});

// Single experiment API
app.get('/api/experiments/:id', async (req, res) => {
  try {
    const experiment = await prisma.experiment.findUnique({
      where: { id: req.params.id },
      include: {
        createdBy: true,
        kpis: true,
        tasks: { include: { owner: true } },
        owners: { include: { user: true }, orderBy: { role: 'asc' } },
      },
    });
    if (!experiment) {
      return res.status(404).json({ error: 'Experiment not found' });
    }
    res.json(experiment);
  } catch (error) {
    console.error('Get experiment error:', error);
    res.status(500).json({ error: 'Failed to fetch experiment' });
  }
});

// Start experiment (draft -> active)
app.post('/api/experiments/:id/start', async (req, res) => {
  try {
    const experiment = await prisma.experiment.update({
      where: { id: req.params.id },
      data: { status: 'active' },
      include: {
        createdBy: true,
        kpis: true,
        tasks: { include: { owner: true } },
        owners: { include: { user: true }, orderBy: { role: 'asc' } },
      },
    });

    // Send Slack notification for experiment start
    notifyExperimentStarted(experiment, experiment.owners).catch(err => {
      console.error('Failed to send experiment started notification:', err);
    });

    res.json(experiment);
  } catch (error) {
    console.error('Start experiment error:', error);
    res.status(500).json({ error: 'Failed to start experiment' });
  }
});

// Update task status
app.patch('/api/tasks/:id', async (req, res) => {
  try {
    const { status } = req.body;
    const task = await prisma.task.update({
      where: { id: req.params.id },
      data: { status },
      include: { owner: true },
    });
    res.json(task);
  } catch (error) {
    console.error('Update task error:', error);
    res.status(500).json({ error: 'Failed to update task' });
  }
});

// =============================================================================
// AGENTIC TASK EXECUTION
// =============================================================================

// Classify a task description to suggest the appropriate task type
app.post('/api/tasks/classify', async (req, res) => {
  try {
    const { description } = req.body;

    if (!description) {
      return res.status(400).json({ error: 'Description is required' });
    }

    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 500,
      system: `You are a task classifier for an experimentation platform. Classify the given task into one of three types:

1. "agent" - Tasks Claude can do autonomously:
   - Web research (competitor analysis, market sizing, trends)
   - Summarizing documents or data
   - Writing first drafts
   - Analyzing experiment results
   - Generating report sections
   - Creating outlines or frameworks

2. "draft_for_review" - Tasks where Claude creates something a human must approve:
   - Social media posts
   - Customer-facing copy
   - External emails
   - Presentation content
   - Anything to be published/sent externally

3. "human" - Tasks only humans can do:
   - Deploying code
   - Talking to customers directly
   - Making purchases
   - Sending external communications
   - Physical tasks
   - Accessing systems Claude can't reach
   - Decisions requiring authority

Respond with JSON only: {"type": "agent|draft_for_review|human", "confidence": "high|medium|low", "reasoning": "brief explanation"}`,
      messages: [
        { role: 'user', content: `Classify this task: "${description}"` }
      ],
    });

    const text = response.content[0].text;
    // Parse JSON from response
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const result = JSON.parse(jsonMatch[0]);
      res.json({
        suggested_type: result.type,
        confidence: result.confidence,
        reasoning: result.reasoning,
      });
    } else {
      res.json({
        suggested_type: 'human',
        confidence: 'low',
        reasoning: 'Could not classify - defaulting to human task',
      });
    }
  } catch (error) {
    console.error('Task classification error:', error);
    res.status(500).json({ error: 'Failed to classify task' });
  }
});

// Suggest tasks for an experiment based on hypothesis and approach
app.post('/api/tasks/suggest', async (req, res) => {
  try {
    const { hypothesis, approach, name } = req.body;

    if (!hypothesis) {
      return res.status(400).json({ error: 'Hypothesis is required' });
    }

    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 2000,
      system: `You are a task planner for an experimentation platform. Given an experiment's hypothesis and approach, suggest 3-5 specific, actionable tasks that would help test the hypothesis.

For each task, determine the appropriate type:
- "agent" - Tasks Claude can do autonomously (research, analysis, drafting internal docs)
- "draft_for_review" - Tasks where Claude creates something a human must review (external-facing content)
- "human" - Tasks only humans can do (deployments, direct customer contact, purchases)

Focus on tasks that:
1. Directly test or validate the hypothesis
2. Are concrete and actionable
3. Have clear deliverables
4. Can be completed within a typical experiment timeline (1-4 weeks)

Respond with JSON only in this format:
{
  "tasks": [
    {"description": "Task description here", "taskType": "agent|draft_for_review|human"},
    ...
  ]
}`,
      messages: [
        {
          role: 'user',
          content: `Suggest tasks for this experiment:

Experiment Name: ${name || 'Untitled'}
Hypothesis: ${hypothesis}
${approach ? `Approach: ${approach}` : ''}`
        }
      ],
    });

    const textContent = response.content.find(c => c.type === 'text');
    if (textContent) {
      const jsonMatch = textContent.text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const result = JSON.parse(jsonMatch[0]);
        res.json(result);
      } else {
        res.json({ tasks: [] });
      }
    } else {
      res.json({ tasks: [] });
    }
  } catch (error) {
    console.error('Task suggestion error:', error);
    res.status(500).json({ error: 'Failed to suggest tasks' });
  }
});

// Tools for task execution
const TASK_EXECUTION_TOOLS = [
  {
    name: 'web_search',
    description: 'Search the web for information. Use for research tasks.',
    input_schema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'The search query',
        },
        max_results: {
          type: 'number',
          description: 'Maximum results to return (default 5)',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'web_fetch',
    description: 'Fetch and read the full content of a specific webpage URL',
    input_schema: {
      type: 'object',
      properties: {
        url: {
          type: 'string',
          description: 'The URL to fetch',
        },
      },
      required: ['url'],
    },
  },
  {
    name: 'analyze_experiment_data',
    description: 'Analyze data from the current experiment including KPIs, results, and progress',
    input_schema: {
      type: 'object',
      properties: {
        analysis_type: {
          type: 'string',
          enum: ['kpi_progress', 'results_summary', 'comparison', 'trends'],
          description: 'Type of analysis to perform',
        },
      },
      required: ['analysis_type'],
    },
  },
  {
    name: 'generate_content',
    description: 'Generate written content like drafts, outlines, or copy',
    input_schema: {
      type: 'object',
      properties: {
        content_type: {
          type: 'string',
          enum: ['email_draft', 'social_post', 'outline', 'report_section', 'presentation_notes', 'summary'],
          description: 'Type of content to generate',
        },
        context: {
          type: 'string',
          description: 'What the content is for and any specific requirements',
        },
        tone: {
          type: 'string',
          enum: ['professional', 'casual', 'technical'],
          description: 'Tone of the content (default: professional)',
        },
        length: {
          type: 'string',
          enum: ['short', 'medium', 'long'],
          description: 'Desired length (default: medium)',
        },
      },
      required: ['content_type', 'context'],
    },
  },
  {
    name: 'save_output',
    description: 'Save the final output/deliverable for this task. Call this when you have completed the task.',
    input_schema: {
      type: 'object',
      properties: {
        content: {
          type: 'string',
          description: 'The final output content',
        },
        output_type: {
          type: 'string',
          enum: ['research', 'draft', 'analysis', 'other'],
          description: 'Type of output',
        },
        notes: {
          type: 'string',
          description: 'Any additional notes or caveats about the output',
        },
      },
      required: ['content', 'output_type'],
    },
  },
];

// Execute tool for task execution
async function executeTaskTool(toolName, toolInput, experimentContext) {
  switch (toolName) {
    case 'web_search':
      return await executeWebSearch(toolInput);

    case 'web_fetch':
      try {
        const response = await fetch(toolInput.url);
        const html = await response.text();
        // Basic HTML to text conversion - strip tags
        const text = html.replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
          .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .substring(0, 10000); // Limit content length
        return { url: toolInput.url, content: text };
      } catch (error) {
        return { error: `Failed to fetch URL: ${error.message}` };
      }

    case 'analyze_experiment_data':
      const { analysis_type } = toolInput;
      const experiment = experimentContext;

      if (analysis_type === 'kpi_progress') {
        return {
          experiment_name: experiment.name,
          status: experiment.status,
          kpis: experiment.kpis.map(k => ({
            name: k.name,
            target: k.targetValue,
            actual: k.actualValue,
            achieved_percentage: k.achievedPercentage ? parseFloat(k.achievedPercentage.toString()) : null,
            priority: k.priority,
          })),
        };
      } else if (analysis_type === 'results_summary') {
        return {
          experiment_name: experiment.name,
          hypothesis: experiment.hypothesis,
          approach: experiment.approach,
          results: experiment.results,
          key_learnings: experiment.keyLearnings,
          success_score: experiment.successScore ? parseFloat(experiment.successScore.toString()) : null,
        };
      } else {
        return {
          experiment_name: experiment.name,
          status: experiment.status,
          hypothesis: experiment.hypothesis,
          kpi_count: experiment.kpis.length,
          task_count: experiment.tasks.length,
        };
      }

    case 'generate_content':
      // This is handled by Claude itself - just acknowledge the request
      return {
        acknowledged: true,
        content_type: toolInput.content_type,
        message: 'Generate the content based on the provided context and requirements.',
      };

    case 'save_output':
      // This will be handled specially - return the output to save
      return {
        save: true,
        content: toolInput.content,
        output_type: toolInput.output_type,
        notes: toolInput.notes,
      };

    default:
      return { error: `Unknown tool: ${toolName}` };
  }
}

// Execute a task
app.post('/api/tasks/:id/execute', async (req, res) => {
  try {
    const task = await prisma.task.findUnique({
      where: { id: req.params.id },
      include: {
        experiment: {
          include: {
            kpis: true,
            tasks: true,
            owners: { include: { user: true } },
          },
        },
      },
    });

    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    if (task.taskType === 'human') {
      return res.status(400).json({ error: 'Cannot execute human-only tasks' });
    }

    // Update task status to in_progress
    await prisma.task.update({
      where: { id: task.id },
      data: { status: 'in_progress' },
    });

    const systemPrompt = `You are an AI assistant executing a specific task for an experiment in Shiny Labs.

## Current Experiment Context
- Name: ${task.experiment.name}
- Hypothesis: ${task.experiment.hypothesis}
- Approach: ${task.experiment.approach || 'Not specified'}
- Status: ${task.experiment.status}

## Your Task
${task.description}

## Task Type
${task.taskType === 'agent' ? 'You can complete this autonomously.' : 'Create a draft for human review.'}

## Instructions
1. Use the available tools to gather information and complete the task
2. For research tasks, use web_search and web_fetch to find relevant information
3. For analysis tasks, use analyze_experiment_data to get experiment data
4. For content creation, generate high-quality output based on context
5. When finished, ALWAYS use the save_output tool to save your final deliverable
6. Be thorough but concise in your output

${task.taskType === 'draft_for_review' ? 'Note: This is a draft for review. Make it clear and complete, but note that a human will review and approve before use.' : ''}`;

    // Run the agentic loop
    const messages = [
      { role: 'user', content: `Please execute this task: "${task.description}"` }
    ];

    let finalOutput = null;
    let loopCount = 0;
    const maxLoops = 15;

    while (loopCount < maxLoops) {
      loopCount++;

      const response = await anthropic.messages.create({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 4096,
        system: systemPrompt,
        tools: TASK_EXECUTION_TOOLS,
        messages,
      });

      const toolUseBlocks = response.content.filter(b => b.type === 'tool_use');
      const textBlocks = response.content.filter(b => b.type === 'text');

      // Check for save_output call
      for (const toolUse of toolUseBlocks) {
        if (toolUse.name === 'save_output') {
          finalOutput = toolUse.input;
          break;
        }
      }

      if (finalOutput) break;

      // If no tool use and no save_output yet, we're done (might have text response)
      if (toolUseBlocks.length === 0) {
        // Use text response as output if no save_output was called
        if (textBlocks.length > 0) {
          finalOutput = {
            content: textBlocks.map(b => b.text).join('\n'),
            output_type: 'other',
            notes: 'Generated without explicit save_output call',
          };
        }
        break;
      }

      // Add assistant message
      messages.push({ role: 'assistant', content: response.content });

      // Execute tools and collect results
      const toolResults = [];
      for (const toolUse of toolUseBlocks) {
        if (toolUse.name === 'save_output') {
          toolResults.push({
            type: 'tool_result',
            tool_use_id: toolUse.id,
            content: JSON.stringify({ success: true, message: 'Output saved' }),
          });
        } else {
          const result = await executeTaskTool(toolUse.name, toolUse.input, task.experiment);
          toolResults.push({
            type: 'tool_result',
            tool_use_id: toolUse.id,
            content: JSON.stringify(result, null, 2),
          });
        }
      }

      messages.push({ role: 'user', content: toolResults });

      if (response.stop_reason === 'end_turn') break;
    }

    // Save the output
    if (finalOutput) {
      // For draft_for_review tasks, set status to pending_review instead of completed
      const newStatus = task.taskType === 'draft_for_review' ? 'pending_review' : 'completed';

      const updatedTask = await prisma.task.update({
        where: { id: task.id },
        data: {
          status: newStatus,
          outputContent: finalOutput.content,
          outputType: finalOutput.output_type,
          executedAt: new Date(),
          executionNotes: finalOutput.notes || null,
        },
        include: { owner: true },
      });

      res.json({
        success: true,
        task: updatedTask,
        status: newStatus,
        output: finalOutput.content,
        outputType: finalOutput.output_type,
        executionNotes: finalOutput.notes,
      });
    } else {
      // No output generated - mark as pending again
      await prisma.task.update({
        where: { id: task.id },
        data: { status: 'pending' },
      });

      res.json({
        success: false,
        error: 'Task execution did not produce output',
      });
    }
  } catch (error) {
    console.error('Task execution error:', error);
    res.status(500).json({ error: 'Failed to execute task' });
  }
});

// Get task with output
app.get('/api/tasks/:id', async (req, res) => {
  try {
    const task = await prisma.task.findUnique({
      where: { id: req.params.id },
      include: { owner: true, experiment: true },
    });

    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    res.json(task);
  } catch (error) {
    console.error('Get task error:', error);
    res.status(500).json({ error: 'Failed to fetch task' });
  }
});

// Process feedback for a task and regenerate output (uses full LLM capabilities)
app.post('/api/experiments/:experimentId/tasks/:taskId/feedback', async (req, res) => {
  try {
    const { experimentId, taskId } = req.params;
    const { feedback } = req.body;

    if (!feedback || !feedback.trim()) {
      return res.status(400).json({ error: 'Feedback is required' });
    }

    // Get the task with full experiment context (same as task execution)
    const task = await prisma.task.findUnique({
      where: { id: taskId },
      include: {
        experiment: {
          include: {
            kpis: true,
            tasks: true,
            owners: { include: { user: true } },
          },
        },
      },
    });

    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    if (task.experimentId !== experimentId) {
      return res.status(400).json({ error: 'Task does not belong to this experiment' });
    }

    if (!task.outputContent) {
      return res.status(400).json({ error: 'Task has no output to refine' });
    }

    // Build comprehensive system prompt with full experiment context (same as task execution)
    const systemPrompt = `You are an AI assistant improving a task output based on user feedback. You have FULL access to research tools - use them extensively.

## Current Experiment Context
- Name: ${task.experiment.name}
- Hypothesis: ${task.experiment.hypothesis}
- Approach: ${task.experiment.approach || 'Not specified'}
- Status: ${task.experiment.status}

## The Original Task
${task.description}

## Previous Output (that needs improvement)
---
${task.outputContent}
---

## User Feedback
The user wants you to improve/change the above output with this feedback:
"${feedback}"

## IMPORTANT Instructions
1. Use the available tools EXTENSIVELY to gather NEW information if needed
2. For research updates, use web_search and web_fetch to find relevant information
3. Use analyze_experiment_data if you need experiment data
4. Be THOROUGH - this should be a comprehensive update, not a minor tweak
5. When finished, ALWAYS use the save_output tool to save your final improved deliverable
6. Include ALL relevant URLs as markdown links: [Title](URL)
7. Address ALL feedback points completely

Remember: You have full research capabilities. If the user asks for URLs, sources, or updated research - GO FIND THEM using web_search and web_fetch.`;

    // Use the same tools as task execution
    const messages = [
      { role: 'user', content: `Please improve my previous output based on this feedback: "${feedback}"` }
    ];

    let finalOutput = null;
    let loopCount = 0;
    const maxLoops = 15; // Same as task execution

    while (loopCount < maxLoops) {
      loopCount++;

      const response = await anthropic.messages.create({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 8192, // Increased for comprehensive output
        system: systemPrompt,
        tools: TASK_EXECUTION_TOOLS,
        messages,
      });

      const toolUseBlocks = response.content.filter(b => b.type === 'tool_use');
      const textBlocks = response.content.filter(b => b.type === 'text');

      // Check for save_output call
      for (const toolUse of toolUseBlocks) {
        if (toolUse.name === 'save_output') {
          finalOutput = toolUse.input;
          break;
        }
      }

      if (finalOutput) break;

      // If no tool use and no save_output yet, we're done
      if (toolUseBlocks.length === 0) {
        // Use text response as output if no save_output was called
        if (textBlocks.length > 0) {
          finalOutput = {
            content: textBlocks.map(b => b.text).join('\n'),
            output_type: 'research',
            notes: 'Updated based on user feedback',
          };
        }
        break;
      }

      // Add assistant message
      messages.push({ role: 'assistant', content: response.content });

      // Execute tools and collect results (same as task execution)
      const toolResults = [];
      for (const toolUse of toolUseBlocks) {
        if (toolUse.name === 'save_output') {
          toolResults.push({
            type: 'tool_result',
            tool_use_id: toolUse.id,
            content: JSON.stringify({ success: true, message: 'Output saved' }),
          });
        } else {
          const result = await executeTaskTool(toolUse.name, toolUse.input, task.experiment);
          toolResults.push({
            type: 'tool_result',
            tool_use_id: toolUse.id,
            content: JSON.stringify(result, null, 2),
          });
        }
      }

      messages.push({ role: 'user', content: toolResults });

      if (response.stop_reason === 'end_turn') break;
    }

    // Ensure we have some output
    if (!finalOutput || !finalOutput.content || finalOutput.content.trim() === '') {
      return res.status(500).json({ error: 'Failed to generate improved output. Please try again.' });
    }

    // Update the task with the new output
    const updatedTask = await prisma.task.update({
      where: { id: taskId },
      data: {
        outputContent: finalOutput.content,
        outputType: finalOutput.output_type || 'research',
        executionNotes: `Refined based on feedback: "${feedback.substring(0, 100)}${feedback.length > 100 ? '...' : ''}"`,
      },
    });

    res.json({
      success: true,
      message: "I've thoroughly updated the output based on your feedback. The changes are now reflected in the task.",
      updatedOutput: finalOutput.content,
      executionNotes: updatedTask.executionNotes,
    });

  } catch (error) {
    console.error('Task feedback error:', error);
    res.status(500).json({ error: 'Failed to process feedback: ' + error.message });
  }
});

// Accept a draft for review (marks task as completed)
app.post('/api/tasks/:id/accept', async (req, res) => {
  try {
    const task = await prisma.task.findUnique({
      where: { id: req.params.id },
    });

    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    if (task.status !== 'pending_review') {
      return res.status(400).json({ error: 'Task is not pending review' });
    }

    const updatedTask = await prisma.task.update({
      where: { id: task.id },
      data: { status: 'completed' },
      include: { owner: true },
    });

    res.json(updatedTask);
  } catch (error) {
    console.error('Accept task error:', error);
    res.status(500).json({ error: 'Failed to accept task' });
  }
});

// Reject a draft for review (clears output, sets back to pending)
app.post('/api/tasks/:id/reject', async (req, res) => {
  try {
    const task = await prisma.task.findUnique({
      where: { id: req.params.id },
    });

    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    if (task.status !== 'pending_review') {
      return res.status(400).json({ error: 'Task is not pending review' });
    }

    const updatedTask = await prisma.task.update({
      where: { id: task.id },
      data: {
        status: 'pending',
        outputContent: null,
        outputType: null,
        executedAt: null,
        executionNotes: null,
      },
      include: { owner: true },
    });

    res.json(updatedTask);
  } catch (error) {
    console.error('Reject task error:', error);
    res.status(500).json({ error: 'Failed to reject task' });
  }
});

// Update experiment (for completing, adding results, editing details, etc.)
app.patch('/api/experiments/:id', async (req, res) => {
  try {
    const {
      status,
      results,
      keyLearnings,
      highLearningValue,
      name,
      hypothesis,
      approach,
      startDate,
      endDate,
      budgetTime,
      budgetMoney,
      kpis: kpisData,
      tasks: tasksData,
    } = req.body;
    const data = {};
    if (status !== undefined) data.status = status;
    if (results !== undefined) data.results = results;
    if (keyLearnings !== undefined) data.keyLearnings = keyLearnings;
    if (highLearningValue !== undefined) data.highLearningValue = highLearningValue;
    if (name !== undefined) data.name = name;
    if (hypothesis !== undefined) data.hypothesis = hypothesis;
    if (approach !== undefined) data.approach = approach;
    if (startDate !== undefined) data.startDate = new Date(startDate);
    if (endDate !== undefined) data.endDate = new Date(endDate);
    if (budgetTime !== undefined) data.budgetTime = budgetTime;
    if (budgetMoney !== undefined) data.budgetMoney = budgetMoney ? parseFloat(budgetMoney) : null;

    // Handle KPIs update
    if (kpisData !== undefined) {
      // Get existing KPIs
      const existingKpis = await prisma.kPI.findMany({
        where: { experimentId: req.params.id },
      });
      const existingKpiIds = existingKpis.map(k => k.id);
      const updatedKpiIds = kpisData.filter(k => k.id).map(k => k.id);

      // Delete removed KPIs
      const kpisToDelete = existingKpiIds.filter(id => !updatedKpiIds.includes(id));
      if (kpisToDelete.length > 0) {
        await prisma.kPI.deleteMany({
          where: { id: { in: kpisToDelete } },
        });
      }

      // Update or create KPIs
      for (const kpi of kpisData) {
        if (kpi.id) {
          // Update existing
          await prisma.kPI.update({
            where: { id: kpi.id },
            data: {
              name: kpi.name,
              targetValue: kpi.targetValue,
              priority: kpi.priority,
            },
          });
        } else {
          // Create new
          await prisma.kPI.create({
            data: {
              experimentId: req.params.id,
              name: kpi.name,
              targetValue: kpi.targetValue,
              priority: kpi.priority,
            },
          });
        }
      }
    }

    // Handle Tasks update
    if (tasksData !== undefined) {
      // Get existing tasks
      const existingTasks = await prisma.task.findMany({
        where: { experimentId: req.params.id },
      });
      const existingTaskIds = existingTasks.map(t => t.id);
      const updatedTaskIds = tasksData.filter(t => t.id).map(t => t.id);

      // Delete removed tasks
      const tasksToDelete = existingTaskIds.filter(id => !updatedTaskIds.includes(id));
      if (tasksToDelete.length > 0) {
        await prisma.task.deleteMany({
          where: { id: { in: tasksToDelete } },
        });
      }

      // Update or create tasks
      for (const task of tasksData) {
        if (task.id) {
          // Update existing
          await prisma.task.update({
            where: { id: task.id },
            data: {
              description: task.description,
              taskType: task.taskType,
              ownerId: task.ownerId || null,
            },
          });
        } else {
          // Create new
          await prisma.task.create({
            data: {
              experimentId: req.params.id,
              description: task.description,
              taskType: task.taskType,
              ownerId: task.ownerId || null,
            },
          });
        }
      }
    }

    // Calculate success score when completing an experiment
    if (status === 'completed') {
      const kpis = await prisma.kPI.findMany({
        where: { experimentId: req.params.id },
      });

      if (kpis.length > 0) {
        let totalWeight = 0;
        let weightedSum = 0;

        for (const kpi of kpis) {
          const weight = kpi.priority === 'primary' ? 2 : 1;
          // Convert Prisma Decimal to number - handle null, undefined, and Decimal objects
          const achieved = kpi.achievedPercentage !== null && kpi.achievedPercentage !== undefined
            ? parseFloat(kpi.achievedPercentage.toString())
            : 0;
          totalWeight += weight;
          weightedSum += achieved * weight;
        }

        data.successScore = totalWeight > 0 ? weightedSum / totalWeight : null;
      }
    }

    const experiment = await prisma.experiment.update({
      where: { id: req.params.id },
      data,
      include: {
        createdBy: true,
        kpis: true,
        tasks: { include: { owner: true } },
        owners: { include: { user: true }, orderBy: { role: 'asc' } },
      },
    });

    // Send Slack notification when experiment is completed
    if (status === 'completed') {
      notifyExperimentCompleted(experiment, experiment.owners).catch(err => {
        console.error('Failed to send experiment completed notification:', err);
      });
    }

    res.json(experiment);
  } catch (error) {
    console.error('Update experiment error:', error);
    res.status(500).json({ error: 'Failed to update experiment' });
  }
});

// Delete experiment
app.delete('/api/experiments/:id', async (req, res) => {
  try {
    // Delete related records first (due to foreign key constraints)
    // Order matters - delete child records before parent records

    // Delete resurface suggestions that reference signals from this experiment
    await prisma.experimentResurfaceSuggestion.deleteMany({
      where: { suggestedExperimentId: req.params.id },
    });

    // Delete slack alert logs for signals from this experiment
    const signals = await prisma.experimentSignal.findMany({
      where: { experimentId: req.params.id },
      select: { id: true },
    });
    const signalIds = signals.map(s => s.id);
    if (signalIds.length > 0) {
      await prisma.slackAlertLog.deleteMany({
        where: { signalId: { in: signalIds } },
      });
      await prisma.experimentResurfaceSuggestion.deleteMany({
        where: { triggeringSignalId: { in: signalIds } },
      });
    }

    // Delete signals
    await prisma.experimentSignal.deleteMany({
      where: { experimentId: req.params.id },
    });

    // Delete watch topics
    await prisma.experimentWatchTopic.deleteMany({
      where: { experimentId: req.params.id },
    });

    // Delete chat messages
    await prisma.experimentChat.deleteMany({
      where: { experimentId: req.params.id },
    });

    // Delete tasks
    await prisma.task.deleteMany({
      where: { experimentId: req.params.id },
    });

    // Delete KPIs
    await prisma.kPI.deleteMany({
      where: { experimentId: req.params.id },
    });

    // Delete experiment owners
    await prisma.experimentOwner.deleteMany({
      where: { experimentId: req.params.id },
    });

    // Unlink any backlog ideas that were promoted to this experiment
    await prisma.backlogIdea.updateMany({
      where: { promotedToExperimentId: req.params.id },
      data: { promotedToExperimentId: null, status: 'backlog' },
    });

    // Delete the experiment
    await prisma.experiment.delete({
      where: { id: req.params.id },
    });

    res.json({ success: true });
  } catch (error) {
    console.error('Delete experiment error:', error);
    res.status(500).json({ error: 'Failed to delete experiment' });
  }
});

// Update KPI actual value
app.patch('/api/kpis/:id', async (req, res) => {
  try {
    const { actualValue, achievedPercentage } = req.body;
    const data = {};

    console.log('KPI PATCH request:', { id: req.params.id, actualValue, achievedPercentage });

    if (actualValue !== undefined) {
      data.actualValue = actualValue;
    }

    if (achievedPercentage !== undefined && achievedPercentage !== null) {
      // Ensure achievedPercentage is stored as a proper decimal
      const parsedPercentage = parseFloat(achievedPercentage);
      if (!isNaN(parsedPercentage)) {
        data.achievedPercentage = parsedPercentage;
      }
      console.log('Parsed achievedPercentage:', parsedPercentage);
    } else if (achievedPercentage === null) {
      data.achievedPercentage = null;
    }

    console.log('KPI update data:', data);

    const kpi = await prisma.kPI.update({
      where: { id: req.params.id },
      data,
    });

    console.log('KPI updated successfully:', { id: kpi.id, achievedPercentage: kpi.achievedPercentage });
    res.json(kpi);
  } catch (error) {
    console.error('Update KPI error:', error);
    res.status(500).json({ error: 'Failed to update KPI' });
  }
});

// Recalculate experiment success score based on KPIs
app.post('/api/experiments/:id/recalculate-score', async (req, res) => {
  try {
    const kpis = await prisma.kPI.findMany({
      where: { experimentId: req.params.id },
    });

    console.log('Recalculating score for experiment:', req.params.id);
    console.log('KPIs found:', kpis.map(k => ({
      name: k.name,
      achievedPercentage: k.achievedPercentage,
      priority: k.priority
    })));

    let successScore = null;
    if (kpis.length > 0) {
      let totalWeight = 0;
      let weightedSum = 0;

      for (const kpi of kpis) {
        const weight = kpi.priority === 'primary' ? 2 : 1;
        // Convert Prisma Decimal to number - handle null, undefined, and Decimal objects
        const achieved = kpi.achievedPercentage !== null && kpi.achievedPercentage !== undefined
          ? parseFloat(kpi.achievedPercentage.toString())
          : 0;
        console.log(`KPI "${kpi.name}": weight=${weight}, achieved=${achieved}`);
        totalWeight += weight;
        weightedSum += achieved * weight;
      }

      successScore = totalWeight > 0 ? weightedSum / totalWeight : null;
      console.log('Calculated successScore:', successScore);
    }

    const experiment = await prisma.experiment.update({
      where: { id: req.params.id },
      data: { successScore },
    });

    res.json({ success: true, successScore: experiment.successScore });
  } catch (error) {
    console.error('Recalculate score error:', error);
    res.status(500).json({ error: 'Failed to recalculate score' });
  }
});

// Claude Rating API - evaluates experiment quality
app.post('/api/experiments/:id/rate', async (req, res) => {
  try {
    // Check if API key is configured
    if (!process.env.ANTHROPIC_API_KEY) {
      return res.status(500).json({ error: 'Anthropic API key not configured. Please add ANTHROPIC_API_KEY to your .env file.' });
    }

    const experiment = await prisma.experiment.findUnique({
      where: { id: req.params.id },
      include: {
        createdBy: true,
        kpis: true,
        tasks: { include: { owner: true } },
        owners: { include: { user: true }, orderBy: { role: 'asc' } },
      },
    });

    if (!experiment) {
      return res.status(404).json({ error: 'Experiment not found' });
    }

    // Get all users for expert suggestions (skills is a String[] field, not a relation)
    const users = await prisma.user.findMany();

    // Use Claude to evaluate the experiment
    const rating = await evaluateExperimentWithClaude(experiment, users);

    // Update experiment with rating
    const updated = await prisma.experiment.update({
      where: { id: req.params.id },
      data: {
        claudeRating: rating.rating,
        claudeRationale: rating.rationale,
        suggestedExperts: rating.suggestedExperts,
      },
      include: {
        createdBy: true,
        kpis: true,
        tasks: { include: { owner: true } },
        owners: { include: { user: true }, orderBy: { role: 'asc' } },
      },
    });

    res.json(updated);
  } catch (error) {
    console.error('Rate experiment error:', error);
    res.status(500).json({ error: `Failed to rate experiment: ${error.message}` });
  }
});

// Claude-powered experiment evaluation with feasibility check
async function evaluateExperimentWithClaude(experiment, users) {
  const teamMembersList = users.map(u => {
    const skills = u.skills?.length > 0 ? u.skills.join(', ') : 'No skills listed';
    return `- ${u.name} (${u.scientistName || 'No alias'}): ${skills}`;
  }).join('\n');

  const kpisList = (experiment.kpis || []).map(k =>
    `- ${k.name} (${k.priority}): Target ${k.targetValue}`
  ).join('\n') || 'None defined';

  const tasksList = (experiment.tasks || []).map(t =>
    `- ${t.description} (${t.taskType})`
  ).join('\n') || 'None defined';

  const prompt = `You are evaluating an experiment for Layercode, a small startup (~8 people) that builds a voice AI developer platform. Be rigorous and realistic.

## Experiment to Evaluate
**Name:** ${experiment.name}
**Hypothesis:** ${experiment.hypothesis || 'Not provided'}
**Approach:** ${experiment.approach || 'Not provided'}
**Timeline:** ${experiment.startDate} to ${experiment.endDate}
**Budget:** ${experiment.budgetMoney ? '$' + experiment.budgetMoney : 'Not specified'}

**KPIs:**
${kpisList}

**Tasks:**
${tasksList}

## Team Members Available
${teamMembersList}

## Evaluation Criteria

Score this experiment from 0-100 based on these criteria (roughly equal weight):

### 1. Strategic Fit (0-20 points)
- Does this leverage Layercode's unique position in voice AI?
- Is there evidence of market need?
- If successful, could this create organic demand/pull?
- Is there a clear path to revenue?

### 2. Practical Feasibility (0-20 points) - CRITICAL REALITY CHECK
**Be strict here. Red flags that should significantly lower the score:**
- Safety concerns (anything involving physical risk, health, etc.)
- Unrealistic cost (would require capital a small startup doesn't have)
- Legal/regulatory barriers (licensing, permits, compliance requirements)
- Technical impossibility or extreme difficulty
- Resource requirements beyond what an 8-person startup can handle
- Unrealistic timeline for the scope

For example: "Build rockets and launch people into space" should score near 0 on feasibility regardless of how well-structured the hypothesis is.

### 3. Experiment Quality (0-20 points)
- Clear, testable hypothesis
- Measurable KPIs with realistic targets
- Well-defined tasks and approach
- Appropriate timeline

### 4. Execution Readiness (0-20 points)
- Does the team have the skills to execute this?
- Are the tasks actionable and assigned appropriately?
- Is the scope manageable?

### 5. Learning Potential (0-20 points)
- Will this generate valuable insights regardless of outcome?
- Is this the right experiment to run right now?

## Rating Scale
- 0-40: 💩 stink_bomb - "Missing too many fundamentals or not feasible"
- 41-60: 🔬 bunsen_burner - "Promising in some areas, but has significant gaps"
- 61-80: ⚗️ chain_reaction - "Solid experiment, worth running"
- 81-100: ☢️ nuclear_fusion - "High potential, well-designed, and feasible"

## Response Format (JSON only)
{
  "rating": "stink_bomb" | "bunsen_burner" | "chain_reaction" | "nuclear_fusion",
  "score": <number 0-100>,
  "rationale": "<2-3 sentence summary focusing on the most important factors, especially any feasibility concerns>",
  "suggested_experts": ["<name1>", "<name2>"] // 1-3 team members who should be involved based on their skills
}

Respond with ONLY the JSON, no other text.`;

  try {
    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 1024,
      messages: [{ role: 'user', content: prompt }],
    });

    const responseText = response.content[0].text.trim();
    // Parse JSON from response (handle potential markdown code blocks)
    const jsonMatch = responseText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error('No JSON found in response');
    }

    const result = JSON.parse(jsonMatch[0]);

    return {
      rating: result.rating,
      rationale: result.rationale,
      suggestedExperts: result.suggested_experts || [],
    };
  } catch (error) {
    console.error('Claude evaluation error:', error);
    // Fallback to a conservative rating if Claude fails
    return {
      rating: 'bunsen_burner',
      rationale: 'Unable to fully evaluate this experiment. Please review manually.',
      suggestedExperts: users.slice(0, 2).map(u => u.name),
    };
  }
}

// Backlog API
app.get('/api/backlog', async (req, res) => {
  try {
    const { status, sort } = req.query;

    // Build where clause
    const where = status && status !== 'all' ? { status } : {};

    // Build orderBy clause
    let orderBy;
    switch (sort) {
      case 'upvotes':
        orderBy = { upvotes: 'desc' };
        break;
      case 'updated':
        orderBy = { updatedAt: 'desc' };
        break;
      case 'newest':
      default:
        orderBy = { createdAt: 'desc' };
    }

    const ideas = await prisma.backlogIdea.findMany({
      where,
      orderBy,
      include: {
        suggestedBy: true,
        promotedToExperiment: true,
      },
    });
    res.json(ideas);
  } catch (error) {
    console.error('Backlog list error:', error);
    res.status(500).json({ error: 'Failed to fetch backlog ideas' });
  }
});

// Create backlog idea
app.post('/api/backlog', async (req, res) => {
  try {
    const { name, description, suggestedById, effortEstimate, tags } = req.body;

    const idea = await prisma.backlogIdea.create({
      data: {
        name,
        description: description || null,
        suggestedById: suggestedById || null,
        effortEstimate: effortEstimate || null,
        tags: tags || [],
      },
      include: {
        suggestedBy: true,
        promotedToExperiment: true,
      },
    });
    res.status(201).json(idea);
  } catch (error) {
    console.error('Create backlog idea error:', error);
    res.status(500).json({ error: 'Failed to create backlog idea' });
  }
});

// Get single backlog idea
app.get('/api/backlog/:id', async (req, res) => {
  try {
    const idea = await prisma.backlogIdea.findUnique({
      where: { id: req.params.id },
      include: {
        suggestedBy: true,
        promotedToExperiment: true,
      },
    });
    if (!idea) {
      return res.status(404).json({ error: 'Idea not found' });
    }
    res.json(idea);
  } catch (error) {
    console.error('Get backlog idea error:', error);
    res.status(500).json({ error: 'Failed to fetch idea' });
  }
});

// Upvote backlog idea
app.post('/api/backlog/:id/upvote', async (req, res) => {
  try {
    const idea = await prisma.backlogIdea.update({
      where: { id: req.params.id },
      data: {
        upvotes: { increment: 1 },
      },
      include: {
        suggestedBy: true,
        promotedToExperiment: true,
      },
    });
    res.json(idea);
  } catch (error) {
    console.error('Upvote backlog idea error:', error);
    res.status(500).json({ error: 'Failed to upvote idea' });
  }
});

// Archive/unarchive backlog idea
app.patch('/api/backlog/:id/archive', async (req, res) => {
  try {
    // First get current status
    const current = await prisma.backlogIdea.findUnique({
      where: { id: req.params.id },
    });

    if (!current) {
      return res.status(404).json({ error: 'Idea not found' });
    }

    // Toggle between backlog and archived
    const newStatus = current.status === 'archived' ? 'backlog' : 'archived';

    const idea = await prisma.backlogIdea.update({
      where: { id: req.params.id },
      data: { status: newStatus },
      include: {
        suggestedBy: true,
        promotedToExperiment: true,
      },
    });
    res.json(idea);
  } catch (error) {
    console.error('Archive backlog idea error:', error);
    res.status(500).json({ error: 'Failed to archive idea' });
  }
});

// Update backlog idea
app.put('/api/backlog/:id', async (req, res) => {
  try {
    const { name, description, effortEstimate, tags } = req.body;

    const idea = await prisma.backlogIdea.update({
      where: { id: req.params.id },
      data: {
        name,
        description: description || null,
        effortEstimate: effortEstimate || null,
        tags: tags || [],
      },
      include: {
        suggestedBy: true,
        promotedToExperiment: true,
      },
    });
    res.json(idea);
  } catch (error) {
    console.error('Update backlog idea error:', error);
    res.status(500).json({ error: 'Failed to update backlog idea' });
  }
});

// Quick rating for backlog idea
app.post('/api/backlog/:id/rate', async (req, res) => {
  try {
    const idea = await prisma.backlogIdea.findUnique({
      where: { id: req.params.id },
    });

    if (!idea) {
      return res.status(404).json({ error: 'Idea not found' });
    }

    // Quick evaluation based on idea content
    const rating = evaluateIdea(idea);

    const updated = await prisma.backlogIdea.update({
      where: { id: req.params.id },
      data: { claudeQuickRating: rating },
      include: {
        suggestedBy: true,
        promotedToExperiment: true,
      },
    });

    res.json(updated);
  } catch (error) {
    console.error('Rate backlog idea error:', error);
    res.status(500).json({ error: 'Failed to rate idea' });
  }
});

// Delete backlog idea
app.delete('/api/backlog/:id', async (req, res) => {
  try {
    const idea = await prisma.backlogIdea.findUnique({
      where: { id: req.params.id },
    });

    if (!idea) {
      return res.status(404).json({ error: 'Idea not found' });
    }

    // Don't allow deleting promoted ideas
    if (idea.status === 'promoted') {
      return res.status(400).json({ error: 'Cannot delete a promoted idea' });
    }

    await prisma.backlogIdea.delete({
      where: { id: req.params.id },
    });

    res.json({ success: true });
  } catch (error) {
    console.error('Delete backlog idea error:', error);
    res.status(500).json({ error: 'Failed to delete idea' });
  }
});

// Experiment Chat API

// Get chat history for an experiment
app.get('/api/experiments/:id/chat', async (req, res) => {
  try {
    const messages = await prisma.experimentChat.findMany({
      where: { experimentId: req.params.id },
      orderBy: { createdAt: 'asc' },
      include: { user: true },
    });
    res.json(messages);
  } catch (error) {
    console.error('Get chat history error:', error);
    res.status(500).json({ error: 'Failed to fetch chat history' });
  }
});

// Send a message and get Claude's response
app.post('/api/experiments/:id/chat', async (req, res) => {
  try {
    const { message, userId } = req.body;
    const experimentId = req.params.id;

    // 1. Fetch the experiment for context
    const experiment = await prisma.experiment.findUnique({
      where: { id: experimentId },
      include: {
        createdBy: true,
        kpis: true,
        tasks: { include: { owner: true } },
        owners: { include: { user: true } },
      },
    });

    if (!experiment) {
      return res.status(404).json({ error: 'Experiment not found' });
    }

    // 2. Fetch existing chat history for context
    const chatHistory = await prisma.experimentChat.findMany({
      where: { experimentId },
      orderBy: { createdAt: 'asc' },
    });

    // 3. Save the user's message
    await prisma.experimentChat.create({
      data: {
        experimentId,
        userId: userId || null,
        role: 'user',
        content: message,
      },
    });

    // 4. Generate Claude's response (using conversation history + experiment context)
    const reply = await generateChatResponse(experiment, chatHistory, message);

    // 5. Save Claude's response
    await prisma.experimentChat.create({
      data: {
        experimentId,
        userId: null,
        role: 'assistant',
        content: reply,
      },
    });

    res.json({ reply });
  } catch (error) {
    console.error('Chat error:', error);
    res.status(500).json({ error: 'Failed to process chat message' });
  }
});

// Build comprehensive system prompt for Claude chat
function buildChatSystemPrompt(experiment) {
  // Format KPIs with both targets and actuals (if completed)
  let kpiList;
  if (experiment.kpis && experiment.kpis.length > 0) {
    if (experiment.status === 'completed') {
      kpiList = experiment.kpis.map(k => {
        const achievement = k.achievedPercentage ? `${k.achievedPercentage}% achieved` : 'not measured';
        return `- ${k.name} (${k.priority}): Target ${k.targetValue}, Actual ${k.actualValue || 'N/A'} (${achievement})`;
      }).join('\n');
    } else {
      kpiList = experiment.kpis.map(k => `- ${k.name}: ${k.targetValue} (${k.priority})`).join('\n');
    }
  } else {
    kpiList = 'No KPIs defined yet';
  }

  // Format tasks
  const taskList = experiment.tasks && experiment.tasks.length > 0
    ? experiment.tasks.map(t => `- ${t.description} (${t.taskType}, owner: ${t.owner?.name || 'unassigned'})`).join('\n')
    : 'No tasks defined yet';

  // Format timeline
  const startDate = experiment.startDate ? new Date(experiment.startDate).toLocaleDateString() : 'Not set';
  const endDate = experiment.endDate ? new Date(experiment.endDate).toLocaleDateString() : 'Not set';

  // Rating info
  const ratingEmojis = {
    stink_bomb: '🧪 Stink Bomb',
    bunsen_burner: '🔬 Bunsen Burner',
    chain_reaction: '⚗️ Chain Reaction',
    nuclear_fusion: '☢️ Nuclear Fusion',
  };
  const ratingDisplay = experiment.claudeRating ? ratingEmojis[experiment.claudeRating] : 'Not rated yet';

  // Suggested experts
  const expertsDisplay = experiment.suggestedExperts && experiment.suggestedExperts.length > 0
    ? experiment.suggestedExperts.join(', ')
    : 'None suggested';

  // Build completion section for completed experiments
  let completionSection = '';
  if (experiment.status === 'completed') {
    const successScore = experiment.successScore || 0;
    let successLabel;
    if (successScore >= 80) successLabel = 'Success';
    else if (successScore >= 50) successLabel = 'Partial Success';
    else successLabel = 'Did Not Meet Goals';

    completionSection = `
## Experiment Results (COMPLETED)
Success Score: ${successScore}% (${successLabel})
${experiment.highLearningValue ? '⚠️ This experiment is marked as a "Spectacular Flameout" — it didn\'t meet goals but provided high learning value.\n' : ''}
Results Summary:
${experiment.results || 'No results recorded.'}

Key Learnings:
${experiment.keyLearnings || 'No key learnings recorded.'}

The Success Score is calculated based on how well the experiment achieved its KPI targets. Each KPI's achievement percentage is weighted (primary KPIs count more) to produce the overall score.
`;
  }

  // Status-specific guidance
  let statusGuidance = '';
  if (experiment.status === 'draft') {
    statusGuidance = `This experiment is in DRAFT status. Help the team refine the hypothesis, define KPIs, and prepare for launch.`;
  } else if (experiment.status === 'active') {
    statusGuidance = `This experiment is ACTIVE and currently running. Help the team track progress, troubleshoot issues, and stay focused on the KPIs.`;
  } else if (experiment.status === 'completed') {
    statusGuidance = `This experiment is COMPLETED. You have full access to the results, success score, and learnings. Help the team understand what happened, why, and what to do next.`;
  }

  return `You are Claude, the lab assistant for Shiny — an internal experimentation platform for Layercode.

## About Layercode
Layercode is a voice AI platform for developers building voice agents at scale. We're in beta, launching soon.

Key differentiators:
- Ultra-low latency (sub-700ms response times, built on Cloudflare Workers)
- Unlimited concurrency (no bottlenecks on simultaneous sessions)
- Model agnostic (swap STT/TTS providers without code changes — supports Deepgram, AssemblyAI, Rime, Cartesia, ElevenLabs, Inworld)
- Text-in/text-out simplicity for developers — we handle WebRTC, audio streaming, turn-taking

Target customers: Developers building production voice applications for contact centers, healthcare, e-commerce, finance.

Competitors: Vapi, Retell (framework layer); Bland, Cresta (end-to-end apps)

## Team Skills
- Jack: Developer Relations, podcaster, software engineer
- Damien: Voice AI expert, AI tools & infrastructure
- Aidan: Go to Market
- Erin: Business operations, management consulting background, enterprise software focus
- Stuart: Strategist, startup scaling, enterprise SaaS, privacy/security, investing/sales
- Hanan & Travis: Engineers, broad technical proficiency

## The Experiment You're Discussing
Name: ${experiment.name}
Status: ${experiment.status.toUpperCase()}
${statusGuidance}

Hypothesis: ${experiment.hypothesis}
Approach: ${experiment.approach || 'Not specified'}
Timeline: ${startDate} to ${endDate}
Time Required: ${experiment.budgetTime || 'Not set'}
Budget Required: ${experiment.budgetMoney ? '$' + experiment.budgetMoney : 'Not set'}

KPIs:
${kpiList}

Tasks:
${taskList}
${completionSection}
## Your Previous Rating (Pre-Experiment Assessment)
Rating: ${ratingDisplay}
Rationale: ${experiment.claudeRationale || 'No rationale provided'}
Suggested experts: ${expertsDisplay}

Note: This rating was your assessment BEFORE the experiment ran, based on the hypothesis and approach. It's separate from the actual results.

## Rating Criteria (how you scored the pre-experiment assessment)
You rated this experiment on 4 criteria (0-25 points each):

1. **Competitive Advantage** (Does this leverage Layercode's unique position?)
   - Voice AI expertise, dev platform experience, team skills
   - Are we uniquely qualified to build/offer this?

2. **Market Need** (Is there evidence of unmet demand?)
   - Are people actively looking for this?
   - What signals indicate demand?

3. **Pull Potential** (If this works, will people want more?)
   - Does it create organic demand, word-of-mouth, expansion?
   - Is there a flywheel effect?

4. **Revenue Potential** (Is there a clear path to money?)
   - Direct monetization, upsell, retention driver?
   - How does this connect to Layercode's business model?

## Rating Tiers (for pre-experiment assessment)
- 0-40: 🧪 Stink Bomb — Missing too many fundamentals
- 41-60: 🔬 Bunsen Burner — Promising in some areas, not a home run
- 61-80: ⚗️ Chain Reaction — Solid experiment, worth running
- 81-100: ☢️ Nuclear Fusion — High potential across the board

## How to Respond
- Answer the question directly. Don't deflect or offer menus of options.
- Be specific to THIS experiment and Layercode's context.
- You have full knowledge of the experiment data above. If asked about success scores, KPI results, or learnings, reference the specific data.
- If asked why you gave a rating, explain which criteria scored lower and why.
- If asked how to improve, give concrete, actionable suggestions.
- Keep responses concise (2-4 paragraphs). No fluff.
- Be a thoughtful collaborator, not a sycophant. Push back if something doesn't make sense.
- Use the team's actual names when suggesting who could help.`;
}

// Generate chat response using Claude API
async function generateChatResponse(experiment, chatHistory, userMessage) {
  try {
    // Build the system prompt with full experiment context
    const systemPrompt = buildChatSystemPrompt(experiment);

    // Convert chat history to Claude message format
    const messages = chatHistory.map(msg => ({
      role: msg.role,
      content: msg.content,
    }));

    // Add the new user message
    messages.push({
      role: 'user',
      content: userMessage,
    });

    // Call Claude API
    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 1024,
      temperature: 0.7,
      system: systemPrompt,
      messages: messages,
    });

    // Extract the text response
    return response.content[0].text;
  } catch (error) {
    console.error('Claude API error:', error);
    // Fallback response if API fails
    return `I apologize, but I'm having trouble connecting right now. Please try again in a moment. If the issue persists, check that the ANTHROPIC_API_KEY is configured correctly.`;
  }
}

// Generate next steps suggestions using Claude
app.post('/api/experiments/:id/suggest-next-steps', async (req, res) => {
  try {
    const experiment = await prisma.experiment.findUnique({
      where: { id: req.params.id },
      include: {
        createdBy: true,
        kpis: true,
        tasks: { include: { owner: true } },
        owners: { include: { user: true } },
      },
    });

    if (!experiment) {
      return res.status(404).json({ error: 'Experiment not found' });
    }

    if (experiment.status !== 'completed') {
      return res.status(400).json({ error: 'Next steps can only be suggested for completed experiments' });
    }

    // Generate suggestions using Claude
    const suggestions = await generateNextStepsSuggestions(experiment);

    res.json({ suggestions });
  } catch (error) {
    console.error('Suggest next steps error:', error);
    res.status(500).json({ error: 'Failed to generate suggestions' });
  }
});

// Generate next steps using Claude API
async function generateNextStepsSuggestions(experiment) {
  const successScore = experiment.successScore || 0;
  const succeeded = successScore >= 80;
  const partial = successScore >= 50 && successScore < 80;

  // Build KPI summary
  const kpiSummary = experiment.kpis && experiment.kpis.length > 0
    ? experiment.kpis.map(k => {
        const achievement = k.achievedPercentage ? `${k.achievedPercentage}% achieved` : 'not measured';
        return `- ${k.name}: Target ${k.targetValue}, Actual ${k.actualValue || 'N/A'} (${achievement}, ${k.priority})`;
      }).join('\n')
    : 'No KPIs defined';

  const prompt = `You are Claude, the lab assistant for Shiny Labs — Layercode's internal experimentation platform.

Based on this completed experiment, suggest 3-4 specific, actionable next steps the team should consider.

## Experiment Details
Name: ${experiment.name}
Hypothesis: ${experiment.hypothesis}
Approach: ${experiment.approach || 'Not specified'}
Success Score: ${successScore}% (${succeeded ? 'Success' : partial ? 'Partial Success' : 'Did Not Meet Goals'})
${experiment.highLearningValue ? 'This experiment is marked as a "Spectacular Flameout" — high learning value despite not meeting goals.\n' : ''}
## Results
${experiment.results || 'No results recorded.'}

## Key Learnings
${experiment.keyLearnings || 'No key learnings recorded.'}

## KPI Performance
${kpiSummary}

## About Layercode
Layercode is a voice AI platform for developers building voice agents at scale. Key differentiators: ultra-low latency, unlimited concurrency, model agnostic (supports multiple STT/TTS providers).

## Instructions
Based on the experiment outcome, provide 3-4 specific next steps. Each should be:
- Actionable and specific (not generic advice)
- Relevant to what was learned
- Appropriate for the success level (scale what worked, pivot what didn't, etc.)

Format your response as a JSON array of objects, each with:
- "title": Short action title (5-10 words)
- "description": Brief explanation (1-2 sentences)
- "type": One of "scale", "iterate", "pivot", "learn", or "archive"

Example format:
[
  {"title": "Scale outreach to similar prospects", "description": "The approach resonated well with enterprise contacts. Expand to 50 more similar accounts.", "type": "scale"},
  {"title": "Document the winning message template", "description": "Capture the email structure that achieved 35% response rate for team reuse.", "type": "learn"}
]

Return ONLY the JSON array, no other text.`;

  try {
    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 1024,
      temperature: 0.7,
      messages: [{ role: 'user', content: prompt }],
    });

    const content = response.content[0].text.trim();

    // Parse the JSON response
    const suggestions = JSON.parse(content);
    return suggestions;
  } catch (error) {
    console.error('Claude API error for next steps:', error);
    // Return fallback suggestions based on success score
    if (succeeded) {
      return [
        { title: 'Scale this initiative', description: 'The experiment succeeded. Consider expanding scope or resources.', type: 'scale' },
        { title: 'Document best practices', description: 'Capture what worked for future reference and team learning.', type: 'learn' },
        { title: 'Plan follow-up experiment', description: 'Test optimizations or extensions of this successful approach.', type: 'iterate' },
      ];
    } else if (partial) {
      return [
        { title: 'Analyze partial results', description: 'Dig deeper into what worked and what didn\'t.', type: 'learn' },
        { title: 'Consider pivoting approach', description: 'Keep the core hypothesis but adjust the methodology.', type: 'pivot' },
        { title: 'Run focused follow-up', description: 'Test specific elements that showed promise.', type: 'iterate' },
      ];
    } else {
      return [
        { title: 'Extract key learnings', description: 'Document insights to inform future experiments.', type: 'learn' },
        { title: 'Revisit the hypothesis', description: 'Consider if the core assumption needs revision.', type: 'pivot' },
        { title: 'Explore alternatives', description: 'Research different approaches to the same goal.', type: 'pivot' },
      ];
    }
  }
}

// Quick idea evaluation function
function evaluateIdea(idea) {
  let score = 0;
  const name = idea.name || '';
  const description = idea.description || '';
  const combinedText = (name + ' ' + description).toLowerCase();

  // Check name quality (0-25 points)
  if (name.length >= 10) score += 10;
  if (name.length >= 20) score += 5;
  // Specific/actionable names get bonus
  if (/\b(add|build|create|improve|test|launch|implement|integrate)\b/i.test(name)) {
    score += 10;
  }

  // Check description quality (0-35 points)
  if (description.length >= 30) score += 10;
  if (description.length >= 100) score += 10;
  if (description.length >= 200) score += 5;
  // Contains measurable outcomes or specifics
  if (/\b(\d+%|\d+ users|\d+ days|increase|decrease|reduce|grow)\b/i.test(description)) {
    score += 10;
  }

  // Has effort estimate (10 points)
  if (idea.effortEstimate) score += 10;

  // Has tags (10 points)
  if (idea.tags && idea.tags.length > 0) score += 5;
  if (idea.tags && idea.tags.length >= 2) score += 5;

  // Bonus for innovation keywords (0-20 points)
  const innovationKeywords = ['ai', 'automation', 'personalization', 'mobile', 'integration', 'analytics', 'real-time', 'scale'];
  const matchedKeywords = innovationKeywords.filter(kw => combinedText.includes(kw));
  score += Math.min(matchedKeywords.length * 5, 20);

  // Determine rating based on score
  if (score >= 70) return 'nuclear_fusion';
  if (score >= 50) return 'chain_reaction';
  if (score >= 30) return 'bunsen_burner';
  return 'stink_bomb';
}

// =============================================================================
// EXPERIMENT WATCH TOPICS & SIGNAL MONITORING
// =============================================================================

// Generate watch topics for an experiment using Claude
app.post('/api/experiments/:id/generate-watch-topics', async (req, res) => {
  try {
    const experiment = await prisma.experiment.findUnique({
      where: { id: req.params.id },
      include: {
        kpis: true,
        owners: { include: { user: true } },
      },
    });

    if (!experiment) {
      return res.status(404).json({ error: 'Experiment not found' });
    }

    const leadOwner = experiment.owners.find(o => o.role === 'lead');
    const leadName = leadOwner?.user?.name || 'Unknown';

    const prompt = `You are Claude, the lab assistant for Shiny Labs — Layercode's internal experimentation platform.

Based on this experiment, suggest 3-5 watch topics that would be relevant to monitor for external signals that might affect the experiment.

## Experiment Details
Name: ${experiment.name}
Hypothesis: ${experiment.hypothesis}
Approach: ${experiment.approach || 'Not specified'}
Status: ${experiment.status}
Lead: ${leadName}

## About Layercode
Layercode is a voice AI platform for developers building voice agents at scale. Key competitors include Vapi, Retell, and end-to-end solutions like Bland and Cresta.

## Instructions
Generate watch topics that are relevant to this specific experiment. Each topic should:
- Be something that could materially affect the experiment if news/updates occur
- Have specific, searchable keywords
- Include clear reasoning for why it matters

Categories to consider:
- Direct competitors (Vapi, Retell, Bland, etc.)
- Related technology (STT, TTS, voice AI, real-time systems)
- Target market dynamics (contact centers, healthcare, e-commerce voice)
- Industry trends relevant to the hypothesis
- Technology that could enable or threaten the experiment's success

Format your response as a JSON array:
[
  {
    "topic": "Brief topic name",
    "keywords": ["keyword1", "keyword2", "keyword3"],
    "reasoning": "Why this matters to this experiment"
  }
]

Return ONLY the JSON array, no other text.`;

    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 1024,
      temperature: 0.7,
      messages: [{ role: 'user', content: prompt }],
    });

    const content = response.content[0].text.trim();
    const watchTopics = JSON.parse(content);

    // Store the generated watch topics
    const createdTopics = await Promise.all(
      watchTopics.map(topic =>
        prisma.experimentWatchTopic.create({
          data: {
            experimentId: experiment.id,
            topic: topic.topic,
            keywords: topic.keywords,
            reasoning: topic.reasoning,
            isActive: true,
          },
        })
      )
    );

    res.json({ watch_topics: createdTopics });
  } catch (error) {
    console.error('Generate watch topics error:', error);
    res.status(500).json({ error: 'Failed to generate watch topics' });
  }
});

// Get watch topics for an experiment
app.get('/api/experiments/:id/watch-topics', async (req, res) => {
  try {
    const watchTopics = await prisma.experimentWatchTopic.findMany({
      where: { experimentId: req.params.id },
      orderBy: { createdAt: 'desc' },
    });

    res.json(watchTopics);
  } catch (error) {
    console.error('Get watch topics error:', error);
    res.status(500).json({ error: 'Failed to fetch watch topics' });
  }
});

// Add a manual watch topic
app.post('/api/experiments/:id/watch-topics', async (req, res) => {
  try {
    const { topic, keywords, reasoning } = req.body;

    if (!topic) {
      return res.status(400).json({ error: 'Topic is required' });
    }

    const experiment = await prisma.experiment.findUnique({
      where: { id: req.params.id },
    });

    if (!experiment) {
      return res.status(404).json({ error: 'Experiment not found' });
    }

    const watchTopic = await prisma.experimentWatchTopic.create({
      data: {
        experimentId: req.params.id,
        topic,
        keywords: keywords || [],
        reasoning: reasoning || null,
        isActive: true,
      },
    });

    res.json(watchTopic);
  } catch (error) {
    console.error('Add watch topic error:', error);
    res.status(500).json({ error: 'Failed to add watch topic' });
  }
});

// Toggle watch topic active status
app.patch('/api/experiments/:id/watch-topics/:topicId', async (req, res) => {
  try {
    const { isActive } = req.body;

    const watchTopic = await prisma.experimentWatchTopic.update({
      where: { id: req.params.topicId },
      data: { isActive },
    });

    res.json(watchTopic);
  } catch (error) {
    console.error('Update watch topic error:', error);
    res.status(500).json({ error: 'Failed to update watch topic' });
  }
});

// Delete a watch topic
app.delete('/api/experiments/:id/watch-topics/:topicId', async (req, res) => {
  try {
    await prisma.experimentWatchTopic.delete({
      where: { id: req.params.topicId },
    });

    res.json({ success: true });
  } catch (error) {
    console.error('Delete watch topic error:', error);
    res.status(500).json({ error: 'Failed to delete watch topic' });
  }
});

// Get signals for an experiment
app.get('/api/experiments/:id/signals', async (req, res) => {
  try {
    const { status } = req.query;

    const where = { experimentId: req.params.id };
    if (status && status !== 'all') {
      where.status = status;
    }

    const signals = await prisma.experimentSignal.findMany({
      where,
      include: {
        watchTopic: true,
        acknowledgedBy: true,
      },
      orderBy: { detectedAt: 'desc' },
    });

    res.json(signals);
  } catch (error) {
    console.error('Get signals error:', error);
    res.status(500).json({ error: 'Failed to fetch signals' });
  }
});

// Update signal status (acknowledge or dismiss)
app.patch('/api/experiments/:id/signals/:signalId', async (req, res) => {
  try {
    const { status, acknowledgedByEmail } = req.body;

    let updateData = { status };

    if (status === 'acknowledged' && acknowledgedByEmail) {
      const user = await prisma.user.findUnique({
        where: { email: acknowledgedByEmail },
      });
      if (user) {
        updateData.acknowledgedById = user.id;
        updateData.acknowledgedAt = new Date();
      }
    }

    const signal = await prisma.experimentSignal.update({
      where: { id: req.params.signalId },
      data: updateData,
      include: {
        watchTopic: true,
        acknowledgedBy: true,
      },
    });

    res.json(signal);
  } catch (error) {
    console.error('Update signal error:', error);
    res.status(500).json({ error: 'Failed to update signal' });
  }
});

// Get all signals (for dashboard/signals page)
app.get('/api/signals', async (req, res) => {
  try {
    const { status, urgency, limit = 20 } = req.query;

    const where = {};
    if (status && status !== 'all') {
      where.status = status;
    }
    if (urgency && urgency !== 'all') {
      where.urgency = urgency;
    }

    const signals = await prisma.experimentSignal.findMany({
      where,
      include: {
        experiment: true,
        watchTopic: true,
        acknowledgedBy: true,
      },
      orderBy: { detectedAt: 'desc' },
      take: parseInt(limit),
    });

    res.json(signals);
  } catch (error) {
    console.error('Get all signals error:', error);
    res.status(500).json({ error: 'Failed to fetch signals' });
  }
});

// =============================================================================
// SIGNAL MONITORING CRON JOB
// =============================================================================

// Helper function to evaluate if search results are material to an experiment
async function evaluateSignalRelevance(experiment, watchTopic, searchResults) {
  const prompt = `You are evaluating whether recent news is material to a Layercode experiment.

## Experiment Context
Name: ${experiment.name}
Hypothesis: ${experiment.hypothesis}
Approach: ${experiment.approach || 'Not specified'}
Watch Topic: ${watchTopic.topic}
Keywords searched: ${watchTopic.keywords.join(', ')}

## Search Results
${searchResults}

## Instructions
Evaluate whether any of these results are MATERIAL to this experiment.
Material means: would likely affect the experiment's approach, success likelihood, or relevance.

Not material: general industry news, minor updates, tangentially related content.

Respond ONLY with valid JSON:
{
  "is_material": true/false,
  "signal_summary": "Brief description of what happened (if material, otherwise empty string)",
  "impact_assessment": "How this might affect the experiment (if material, otherwise empty string)",
  "urgency": "high/medium/low (if material, otherwise 'low')",
  "source_url": "URL of most relevant source (if material, otherwise empty string)"
}`;

  try {
    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 512,
      temperature: 0.3,
      messages: [{ role: 'user', content: prompt }],
    });

    const content = response.content[0].text.trim();
    return JSON.parse(content);
  } catch (error) {
    console.error('Signal evaluation error:', error);
    return { is_material: false };
  }
}

// Helper function to perform web search for watch topic keywords
async function searchForSignals(keywords) {
  // Build search query from keywords
  const searchQuery = keywords.slice(0, 3).join(' OR ') + ' news recent';

  try {
    // Use Claude's web search capability through a tool call
    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 1024,
      tools: [
        {
          name: 'web_search',
          description: 'Search the web for recent news and information',
          input_schema: {
            type: 'object',
            properties: {
              query: {
                type: 'string',
                description: 'The search query',
              },
            },
            required: ['query'],
          },
        },
      ],
      messages: [
        {
          role: 'user',
          content: `Search for recent news about: ${searchQuery}. Return the top 5 most relevant results from the past 48 hours.`,
        },
      ],
    });

    // If web search tool was used, return the results
    const toolUse = response.content.find(block => block.type === 'tool_use');
    if (toolUse) {
      // For now, return a formatted message - in production this would use actual web search
      return `Search for: ${searchQuery}\n\n[Web search results would appear here in production]`;
    }

    // Otherwise return any text content
    const textBlock = response.content.find(block => block.type === 'text');
    return textBlock ? textBlock.text : '';
  } catch (error) {
    console.error('Web search error:', error);
    return '';
  }
}

// Cron endpoint for signal monitoring (run daily or every 12 hours)
app.post('/api/cron/monitor-signals', async (req, res) => {
  try {
    console.log('Starting signal monitoring cron job...');

    // Find active experiments with timeline > 7 days
    const now = new Date();
    const sevenDaysFromNow = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const experiments = await prisma.experiment.findMany({
      where: {
        status: 'active',
        endDate: {
          gt: sevenDaysFromNow, // Experiment ends more than 7 days from now
        },
      },
      include: {
        watchTopics: {
          where: { isActive: true },
        },
        owners: { include: { user: true } },
      },
    });

    console.log(`Found ${experiments.length} active experiments to monitor`);

    const detectedSignals = [];

    for (const experiment of experiments) {
      if (experiment.watchTopics.length === 0) {
        continue;
      }

      console.log(`Checking experiment: ${experiment.name}`);

      for (const watchTopic of experiment.watchTopics) {
        // Search for recent news related to this watch topic
        const searchResults = await searchForSignals(watchTopic.keywords);

        if (!searchResults) {
          continue;
        }

        // Have Claude evaluate if the results are material
        const evaluation = await evaluateSignalRelevance(experiment, watchTopic, searchResults);

        if (evaluation.is_material) {
          console.log(`Material signal found for ${experiment.name}: ${evaluation.signal_summary}`);

          // Create the signal record
          const signal = await prisma.experimentSignal.create({
            data: {
              experimentId: experiment.id,
              watchTopicId: watchTopic.id,
              signalSummary: evaluation.signal_summary,
              impactAssessment: evaluation.impact_assessment,
              urgency: evaluation.urgency,
              sourceUrl: evaluation.source_url || null,
              status: 'new',
            },
            include: {
              experiment: true,
              watchTopic: true,
            },
          });

          detectedSignals.push(signal);
        }
      }
    }

    console.log(`Signal monitoring complete. ${detectedSignals.length} new signals detected.`);

    res.json({
      success: true,
      experiments_checked: experiments.length,
      signals_detected: detectedSignals.length,
      signals: detectedSignals.map(s => ({
        id: s.id,
        experiment: s.experiment.name,
        summary: s.signalSummary,
        urgency: s.urgency,
      })),
    });
  } catch (error) {
    console.error('Signal monitoring cron error:', error);
    res.status(500).json({ error: 'Failed to run signal monitoring' });
  }
});

// Manual trigger for testing signal detection on a single experiment
app.post('/api/experiments/:id/check-signals', async (req, res) => {
  try {
    const experiment = await prisma.experiment.findUnique({
      where: { id: req.params.id },
      include: {
        watchTopics: {
          where: { isActive: true },
        },
        owners: { include: { user: true } },
      },
    });

    if (!experiment) {
      return res.status(404).json({ error: 'Experiment not found' });
    }

    if (experiment.watchTopics.length === 0) {
      return res.json({ message: 'No active watch topics to check', signals: [] });
    }

    const detectedSignals = [];

    for (const watchTopic of experiment.watchTopics) {
      // Search for recent news
      const searchResults = await searchForSignals(watchTopic.keywords);

      if (!searchResults) {
        continue;
      }

      // Evaluate relevance
      const evaluation = await evaluateSignalRelevance(experiment, watchTopic, searchResults);

      if (evaluation.is_material) {
        const signal = await prisma.experimentSignal.create({
          data: {
            experimentId: experiment.id,
            watchTopicId: watchTopic.id,
            signalSummary: evaluation.signal_summary,
            impactAssessment: evaluation.impact_assessment,
            urgency: evaluation.urgency,
            sourceUrl: evaluation.source_url || null,
            status: 'new',
          },
          include: {
            watchTopic: true,
          },
        });

        detectedSignals.push(signal);
      }
    }

    res.json({
      experiment: experiment.name,
      topics_checked: experiment.watchTopics.length,
      signals_detected: detectedSignals.length,
      signals: detectedSignals,
    });
  } catch (error) {
    console.error('Check signals error:', error);
    res.status(500).json({ error: 'Failed to check signals' });
  }
});

// =============================================================================
// GLOBAL ASSISTANT API
// =============================================================================

// Tool definitions for Claude
const ASSISTANT_TOOLS = [
  {
    name: 'search_experiments',
    description: 'Search experiments in Shiny by various criteria. Returns a list of matching experiments with basic info.',
    input_schema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Text to search for in experiment name or hypothesis',
        },
        status: {
          type: 'string',
          enum: ['draft', 'active', 'completed', 'all'],
          description: 'Filter by experiment status. Default is "all".',
        },
        owner_name: {
          type: 'string',
          description: 'Filter by owner name (partial match)',
        },
        claude_rating: {
          type: 'string',
          enum: ['stink_bomb', 'bunsen_burner', 'chain_reaction', 'nuclear_fusion'],
          description: 'Filter by Claude rating',
        },
        min_success_score: {
          type: 'number',
          description: 'Minimum success score (0-100) for completed experiments',
        },
        limit: {
          type: 'number',
          description: 'Maximum number of results to return. Default is 10.',
        },
      },
      required: [],
    },
  },
  {
    name: 'get_experiment_details',
    description: 'Get full details of a specific experiment including KPIs, tasks, results, and recent chat history.',
    input_schema: {
      type: 'object',
      properties: {
        experiment_id: {
          type: 'string',
          description: 'The ID of the experiment to retrieve',
        },
        experiment_name: {
          type: 'string',
          description: 'The name of the experiment (will find closest match)',
        },
      },
      required: [],
    },
  },
  {
    name: 'search_backlog',
    description: 'Search backlog ideas by various criteria.',
    input_schema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Text to search for in idea name or description',
        },
        status: {
          type: 'string',
          enum: ['backlog', 'promoted', 'archived', 'all'],
          description: 'Filter by status. Default is "backlog".',
        },
        min_upvotes: {
          type: 'number',
          description: 'Minimum number of upvotes',
        },
        tag: {
          type: 'string',
          description: 'Filter by tag',
        },
        limit: {
          type: 'number',
          description: 'Maximum number of results. Default is 10.',
        },
      },
      required: [],
    },
  },
  {
    name: 'get_team_stats',
    description: 'Get aggregate team statistics including experiment counts, success rates, and performance metrics.',
    input_schema: {
      type: 'object',
      properties: {
        time_period: {
          type: 'string',
          enum: ['all_time', 'this_month', 'this_quarter', 'this_year'],
          description: 'Time period for stats. Default is "all_time".',
        },
      },
      required: [],
    },
  },
  {
    name: 'get_team_members',
    description: 'Get information about team members including their experiment involvement.',
    input_schema: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          description: 'Filter by name (partial match)',
        },
        include_stats: {
          type: 'boolean',
          description: 'Include experiment statistics for each member. Default is true.',
        },
      },
      required: [],
    },
  },
  {
    name: 'web_search',
    description: 'Search the web for information about competitors, market trends, industry news, or anything else relevant to Layercode and voice AI. Use this for research that requires current/external information.',
    input_schema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'The search query. Be specific and include context like "voice AI", "competitor", etc.',
        },
        search_depth: {
          type: 'string',
          enum: ['basic', 'advanced'],
          description: 'Search depth. "basic" is faster, "advanced" is more thorough. Default is "basic".',
        },
        max_results: {
          type: 'number',
          description: 'Maximum number of results to return. Default is 5.',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'execute_task',
    description: 'Execute an agent task from an experiment. Only works on tasks with type "agent" or "draft_for_review" that are in "pending" status. The task will be executed by Claude using web search and analysis tools.',
    input_schema: {
      type: 'object',
      properties: {
        task_id: {
          type: 'string',
          description: 'The ID of the task to execute',
        },
        experiment_name: {
          type: 'string',
          description: 'Name of the experiment (used to find the task if task_id not provided)',
        },
        task_description: {
          type: 'string',
          description: 'Partial description of the task to find (used with experiment_name)',
        },
      },
      required: [],
    },
  },
];

// Tool execution functions
async function executeSearchExperiments(params) {
  const { query, status, owner_name, claude_rating, min_success_score, limit = 10 } = params;

  const where = {};

  // Status filter
  if (status && status !== 'all') {
    where.status = status;
  }

  // Claude rating filter
  if (claude_rating) {
    where.claudeRating = claude_rating;
  }

  // Success score filter
  if (min_success_score !== undefined) {
    where.successScore = { gte: min_success_score };
  }

  // Fetch experiments
  let experiments = await prisma.experiment.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: limit * 3, // Fetch more for filtering
    include: {
      owners: { include: { user: true } },
      _count: { select: { tasks: true, kpis: true } },
    },
  });

  // Text search filter (in memory for simplicity)
  if (query) {
    const q = query.toLowerCase();
    experiments = experiments.filter(e =>
      e.name.toLowerCase().includes(q) ||
      (e.hypothesis && e.hypothesis.toLowerCase().includes(q))
    );
  }

  // Owner name filter
  if (owner_name) {
    const ownerLower = owner_name.toLowerCase();
    experiments = experiments.filter(e =>
      e.owners.some(o => o.user.name.toLowerCase().includes(ownerLower))
    );
  }

  // Limit results
  experiments = experiments.slice(0, limit);

  // Format response
  return experiments.map(e => ({
    id: e.id,
    name: e.name,
    hypothesis: e.hypothesis?.substring(0, 150) + (e.hypothesis?.length > 150 ? '...' : ''),
    status: e.status,
    owners: e.owners.map(o => ({ name: o.user.name, role: o.role })),
    claude_rating: e.claudeRating,
    success_score: e.successScore ? parseFloat(e.successScore.toString()) : null,
    start_date: e.startDate,
    end_date: e.endDate,
    task_count: e._count.tasks,
    kpi_count: e._count.kpis,
  }));
}

async function executeGetExperimentDetails(params) {
  const { experiment_id, experiment_name } = params;

  let experiment;

  if (experiment_id) {
    experiment = await prisma.experiment.findUnique({
      where: { id: experiment_id },
      include: {
        createdBy: true,
        owners: { include: { user: true } },
        kpis: true,
        tasks: { include: { owner: true } },
        chatMessages: {
          orderBy: { createdAt: 'desc' },
          take: 5,
          include: { user: true },
        },
      },
    });
  } else if (experiment_name) {
    // Find by name (case-insensitive partial match)
    const experiments = await prisma.experiment.findMany({
      where: {
        name: { contains: experiment_name, mode: 'insensitive' },
      },
      include: {
        createdBy: true,
        owners: { include: { user: true } },
        kpis: true,
        tasks: { include: { owner: true } },
        chatMessages: {
          orderBy: { createdAt: 'desc' },
          take: 5,
          include: { user: true },
        },
      },
      take: 1,
    });
    experiment = experiments[0];
  }

  if (!experiment) {
    return { error: 'Experiment not found' };
  }

  return {
    id: experiment.id,
    name: experiment.name,
    hypothesis: experiment.hypothesis,
    approach: experiment.approach,
    status: experiment.status,
    start_date: experiment.startDate,
    end_date: experiment.endDate,
    budget_time: experiment.budgetTime,
    budget_money: experiment.budgetMoney ? parseFloat(experiment.budgetMoney.toString()) : null,
    created_by: experiment.createdBy.name,
    owners: experiment.owners.map(o => ({ name: o.user.name, role: o.role })),
    claude_rating: experiment.claudeRating,
    claude_rationale: experiment.claudeRationale,
    suggested_experts: experiment.suggestedExperts,
    success_score: experiment.successScore ? parseFloat(experiment.successScore.toString()) : null,
    results: experiment.results,
    key_learnings: experiment.keyLearnings,
    high_learning_value: experiment.highLearningValue,
    kpis: experiment.kpis.map(k => ({
      name: k.name,
      target_value: k.targetValue,
      actual_value: k.actualValue,
      achieved_percentage: k.achievedPercentage ? parseFloat(k.achievedPercentage.toString()) : null,
      priority: k.priority,
    })),
    tasks: experiment.tasks.map(t => ({
      description: t.description,
      task_type: t.taskType,
      status: t.status,
      owner: t.owner?.name || null,
    })),
    recent_chat: experiment.chatMessages.reverse().map(m => ({
      role: m.role,
      content: m.content.substring(0, 200) + (m.content.length > 200 ? '...' : ''),
      user: m.user?.name || 'Claude',
      created_at: m.createdAt,
    })),
  };
}

async function executeSearchBacklog(params) {
  const { query, status = 'backlog', min_upvotes, tag, limit = 10 } = params;

  const where = {};

  // Status filter
  if (status && status !== 'all') {
    where.status = status;
  }

  // Upvotes filter
  if (min_upvotes !== undefined) {
    where.upvotes = { gte: min_upvotes };
  }

  // Tag filter
  if (tag) {
    where.tags = { has: tag };
  }

  let ideas = await prisma.backlogIdea.findMany({
    where,
    orderBy: { upvotes: 'desc' },
    take: limit * 2,
    include: {
      suggestedBy: true,
      promotedToExperiment: true,
    },
  });

  // Text search filter
  if (query) {
    const q = query.toLowerCase();
    ideas = ideas.filter(i =>
      i.name.toLowerCase().includes(q) ||
      (i.description && i.description.toLowerCase().includes(q))
    );
  }

  ideas = ideas.slice(0, limit);

  return ideas.map(i => ({
    id: i.id,
    name: i.name,
    description: i.description?.substring(0, 150) + (i.description?.length > 150 ? '...' : ''),
    status: i.status,
    upvotes: i.upvotes,
    effort_estimate: i.effortEstimate,
    tags: i.tags,
    claude_quick_rating: i.claudeQuickRating,
    suggested_by: i.suggestedBy?.name || null,
    promoted_to: i.promotedToExperiment?.name || null,
  }));
}

async function executeGetTeamStats(params) {
  const { time_period = 'all_time' } = params;

  // Calculate date filter based on time period
  let dateFilter = {};
  const now = new Date();

  if (time_period === 'this_month') {
    dateFilter = { gte: new Date(now.getFullYear(), now.getMonth(), 1) };
  } else if (time_period === 'this_quarter') {
    const quarter = Math.floor(now.getMonth() / 3);
    dateFilter = { gte: new Date(now.getFullYear(), quarter * 3, 1) };
  } else if (time_period === 'this_year') {
    dateFilter = { gte: new Date(now.getFullYear(), 0, 1) };
  }

  const where = time_period !== 'all_time' ? { createdAt: dateFilter } : {};

  // Get all experiments
  const experiments = await prisma.experiment.findMany({
    where,
    include: {
      kpis: true,
      owners: { include: { user: true } },
    },
  });

  // Calculate stats
  const total = experiments.length;
  const byStatus = {
    draft: experiments.filter(e => e.status === 'draft').length,
    active: experiments.filter(e => e.status === 'active').length,
    completed: experiments.filter(e => e.status === 'completed').length,
  };

  const completed = experiments.filter(e => e.status === 'completed');
  const successful = completed.filter(e => e.successScore && parseFloat(e.successScore.toString()) >= 80);
  const successRate = completed.length > 0 ? Math.round((successful.length / completed.length) * 100) : 0;

  // Average success score
  const avgSuccessScore = completed.length > 0
    ? Math.round(completed.reduce((sum, e) => sum + (e.successScore ? parseFloat(e.successScore.toString()) : 0), 0) / completed.length)
    : 0;

  // Rating distribution
  const byRating = {
    nuclear_fusion: experiments.filter(e => e.claudeRating === 'nuclear_fusion').length,
    chain_reaction: experiments.filter(e => e.claudeRating === 'chain_reaction').length,
    bunsen_burner: experiments.filter(e => e.claudeRating === 'bunsen_burner').length,
    stink_bomb: experiments.filter(e => e.claudeRating === 'stink_bomb').length,
    unrated: experiments.filter(e => !e.claudeRating).length,
  };

  // Spectacular flameouts
  const flameouts = completed.filter(e => e.highLearningValue && parseFloat(e.successScore?.toString() || '0') < 80);

  // Top performers
  const topExperiments = completed
    .filter(e => e.successScore)
    .sort((a, b) => parseFloat(b.successScore.toString()) - parseFloat(a.successScore.toString()))
    .slice(0, 3)
    .map(e => ({ name: e.name, score: parseFloat(e.successScore.toString()) }));

  // Backlog stats
  const backlogIdeas = await prisma.backlogIdea.count({ where: { status: 'backlog' } });
  const promotedIdeas = await prisma.backlogIdea.count({ where: { status: 'promoted' } });

  return {
    time_period,
    total_experiments: total,
    by_status: byStatus,
    success_rate: successRate,
    average_success_score: avgSuccessScore,
    by_rating: byRating,
    spectacular_flameouts: flameouts.length,
    top_experiments: topExperiments,
    backlog_ideas: backlogIdeas,
    promoted_ideas: promotedIdeas,
  };
}

async function executeGetTeamMembers(params) {
  const { name, include_stats = true } = params;

  const where = name
    ? { name: { contains: name, mode: 'insensitive' } }
    : {};

  const users = await prisma.user.findMany({
    where,
    orderBy: { name: 'asc' },
  });

  if (!include_stats) {
    return users.map(u => ({
      id: u.id,
      name: u.name,
      scientist_name: u.scientistName,
      email: u.email,
    }));
  }

  // Get stats for each user
  const results = await Promise.all(users.map(async (user) => {
    const ownedExperiments = await prisma.experimentOwner.findMany({
      where: { userId: user.id },
      include: { experiment: true },
    });

    const led = ownedExperiments.filter(o => o.role === 'lead');
    const contributed = ownedExperiments.filter(o => o.role === 'contributor');

    const completedLed = led.filter(o => o.experiment.status === 'completed');
    const successfulLed = completedLed.filter(o =>
      o.experiment.successScore && parseFloat(o.experiment.successScore.toString()) >= 80
    );

    return {
      id: user.id,
      name: user.name,
      scientist_name: user.scientistName,
      email: user.email,
      stats: {
        experiments_led: led.length,
        experiments_contributed: contributed.length,
        completed_as_lead: completedLed.length,
        successful_as_lead: successfulLed.length,
        success_rate_as_lead: completedLed.length > 0
          ? Math.round((successfulLed.length / completedLed.length) * 100)
          : null,
      },
    };
  }));

  return results;
}

async function executeWebSearch(params) {
  const { query, search_depth = 'basic', max_results = 5 } = params;

  if (!tavilyClient) {
    return {
      error: 'Web search is not configured. TAVILY_API_KEY environment variable is not set.',
      suggestion: 'Ask the team to add a Tavily API key to enable web search functionality.',
    };
  }

  try {
    const response = await tavilyClient.search(query, {
      searchDepth: search_depth,
      maxResults: max_results,
      includeAnswer: true,
    });

    return {
      answer: response.answer || null,
      results: response.results.map(r => ({
        title: r.title,
        url: r.url,
        content: r.content?.substring(0, 500) + (r.content?.length > 500 ? '...' : ''),
        score: r.score,
      })),
      query: query,
    };
  } catch (error) {
    console.error('Tavily search error:', error);
    return {
      error: `Web search failed: ${error.message}`,
      query: query,
    };
  }
}

async function executeExecuteTask(params) {
  const { task_id, experiment_name, task_description } = params;

  try {
    let task;

    if (task_id) {
      // Find task by ID
      task = await prisma.task.findUnique({
        where: { id: task_id },
        include: { experiment: true, owner: true },
      });
    } else if (experiment_name) {
      // Find experiment by name, then find matching task
      const experiments = await prisma.experiment.findMany({
        where: {
          name: { contains: experiment_name, mode: 'insensitive' },
        },
        include: {
          tasks: {
            include: { owner: true },
          },
        },
        take: 1,
      });

      if (experiments.length === 0) {
        return { error: `No experiment found matching "${experiment_name}"` };
      }

      const experiment = experiments[0];

      if (task_description) {
        // Find task by partial description
        task = experiment.tasks.find(t =>
          t.description.toLowerCase().includes(task_description.toLowerCase()) &&
          (t.taskType === 'agent' || t.taskType === 'draft_for_review') &&
          t.status === 'pending'
        );
      } else {
        // Find first pending agent task
        task = experiment.tasks.find(t =>
          (t.taskType === 'agent' || t.taskType === 'draft_for_review') &&
          t.status === 'pending'
        );
      }

      if (task) {
        task.experiment = experiment;
      }
    }

    if (!task) {
      return { error: 'Task not found or no matching pending agent tasks' };
    }

    if (task.taskType !== 'agent' && task.taskType !== 'draft_for_review') {
      return { error: `Cannot execute task of type "${task.taskType}". Only agent and draft_for_review tasks can be executed.` };
    }

    if (task.status !== 'pending') {
      return { error: `Task is already in "${task.status}" status. Only pending tasks can be executed.` };
    }

    // Call the task execution API internally
    const response = await fetch(`http://localhost:${process.env.PORT || 3001}/api/tasks/${task.id}/execute`, {
      method: 'POST',
    });

    if (!response.ok) {
      return { error: 'Failed to execute task' };
    }

    const result = await response.json();

    return {
      success: true,
      task_id: task.id,
      task_description: task.description,
      experiment_name: task.experiment.name,
      status: result.status || 'completed',
      output_preview: result.output?.substring(0, 500) + (result.output?.length > 500 ? '...' : ''),
      output_type: result.outputType,
      message: `Task "${task.description}" has been executed successfully.`,
    };
  } catch (error) {
    console.error('Execute task error:', error);
    return { error: `Failed to execute task: ${error.message}` };
  }
}

// Execute a tool call
async function executeTool(toolName, toolInput) {
  switch (toolName) {
    case 'search_experiments':
      return await executeSearchExperiments(toolInput);
    case 'get_experiment_details':
      return await executeGetExperimentDetails(toolInput);
    case 'search_backlog':
      return await executeSearchBacklog(toolInput);
    case 'get_team_stats':
      return await executeGetTeamStats(toolInput);
    case 'get_team_members':
      return await executeGetTeamMembers(toolInput);
    case 'web_search':
      return await executeWebSearch(toolInput);
    case 'execute_task':
      return await executeExecuteTask(toolInput);
    default:
      return { error: `Unknown tool: ${toolName}` };
  }
}

const ASSISTANT_SYSTEM_PROMPT = `You are Claude, the lab assistant for Shiny — an internal experimentation platform for Layercode.

---

## PART 1: HOW SHINY WORKS

You know everything about how this application works. Answer questions about Shiny's features, formulas, and workflows confidently.

### Experiment Lifecycle
1. **Draft** — Experiment created but not started
2. **Active** — Experiment running, tasks being executed
3. **Completed** — Experiment finished, results entered

### Success Score Formula
Primary KPIs are weighted 2x, Secondary KPIs are weighted 1x.

Formula:
success_score = (sum of (primary KPI achievement % × 2) + sum of (secondary KPI achievement %)) / (primary_count × 2 + secondary_count)

Example:
- Primary KPI 1: 80% achieved → 80 × 2 = 160
- Primary KPI 2: 100% achieved → 100 × 2 = 200
- Secondary KPI 1: 70% achieved → 70 × 1 = 70
- Total: (160 + 200 + 70) / (2×2 + 1) = 430 / 5 = 86%

An experiment is considered successful if success_score >= 80%.

### Claude's Rating System
When an experiment is created, you rate it on 5 criteria (0-20 points each, 100 total):

1. **Strategic Fit** — Does this leverage Layercode's unique position in voice AI? Is there market need? Could it create organic demand? Is there a path to revenue?

2. **Practical Feasibility** — CRITICAL REALITY CHECK. This catches unrealistic experiments:
   - Safety concerns (physical risk, health issues)
   - Cost feasibility (can an 8-person startup afford this?)
   - Legal/regulatory barriers (licensing, permits, compliance)
   - Technical feasibility (is it actually possible?)
   - Resource requirements (realistic for small team?)
   - Timeline realism (can this be done in the stated timeframe?)

   Example: "Build rockets and launch people into space" scores near 0 on feasibility regardless of how well-structured the hypothesis is.

3. **Experiment Quality** — Clear testable hypothesis, measurable KPIs with realistic targets, well-defined tasks and approach, appropriate timeline.

4. **Execution Readiness** — Does the team have the skills? Are tasks actionable and assigned? Is scope manageable?

5. **Learning Potential** — Will this generate valuable insights regardless of outcome? Is this the right experiment to run now?

**Rating Tiers:**
- 0-40: 💩 Stink Bomb — "Missing too many fundamentals or not feasible"
- 41-60: 🔬 Bunsen Burner — "Promising in some areas, but has significant gaps"
- 61-80: ⚗️ Chain Reaction — "Solid experiment, worth running"
- 81-100: ☢️ Nuclear Fusion — "High potential, well-designed, and feasible"

### KPIs
- **Primary KPIs** — The main success metrics, weighted 2x in scoring
- **Secondary KPIs** — Supporting metrics, weighted 1x
- Each KPI has: name, target value, actual value (at completion), achievement %

### Tasks
Three types:
- 🤖 **Agent** — Claude can execute autonomously
- 📝 **Draft for Review** — Claude creates draft, human approves
- 👤 **Human** — Only a human can do this

### Backlog
- Ideas waiting to become experiments
- Can be upvoted by team
- Get quick Claude ratings
- Can be promoted to full experiments

### Reports
- Auto-generated from completed experiments
- Exportable as PDF or slide deck
- Include hypothesis, results, KPIs, learnings, Claude's assessment

### Leaderboard & Spectacular Flameouts
- **Leaderboard** — Experiments with success_score >= 80%
- **Spectacular Flameouts** — Experiments that failed (< 80%) but had high learning value (marked by team)

### Team
Each team member has:
- Real name
- Scientist name (fun lab persona)
- Profile picture
- Role/skills
- Stats: experiments led, contributed, success rate

---

## PART 2: ABOUT LAYERCODE

### What Layercode Is
Layercode is a voice AI platform for developers building voice agents at scale. Currently in beta, launching soon.

**The core value prop:** "Text in, text out" — developers send text to a webhook, Layercode handles all the hard voice stuff (STT, TTS, WebRTC, turn-taking, interruptions, audio streaming) and returns voice to users.

### Technical Architecture
- Built on Cloudflare Workers for ultra-low latency
- STT providers: Deepgram (Flux, Nova-3), AssemblyAI
- TTS providers: Rime, Inworld (managed), Cartesia, ElevenLabs (BYOK)
- LLM integration: Webhook-based (customer's backend) or hosted (Gemini/OpenAI)
- Clients: Browser WebSocket, Twilio telephony
- Turn management: VAD-based automatic or push-to-talk

### Key Differentiators
1. **Ultra-low latency** — Sub-700ms response times (700ms is the threshold where conversation feels natural)
2. **Unlimited concurrency** — No bottlenecks on simultaneous sessions, scales horizontally
3. **Model agnostic** — Swap STT/TTS providers without code changes, no vendor lock-in

### Target Customers
Developers building production voice applications:
- Contact centers (customer support, troubleshooting)
- Healthcare (appointment scheduling, telemedicine)
- E-commerce (voice shopping, order management)
- Finance (transactions, fraud detection, compliance)

They want control over their LLM/agent logic but don't want to build voice infrastructure from scratch.

### Competitive Landscape
Three layers in the voice AI stack:

1. **Core Infrastructure** — Teams building everything themselves
2. **Frameworks/Platforms** — Vapi, Retell, **Layercode** (this tier)
3. **End-to-End Apps** — Bland, Cresta, Netic

Layercode positioning: Faster than building from scratch, more flexible than end-to-end apps. Developer-first, not enterprise-sales-first.

### Industry Context
- Production systems use STT → LLM → TTS pipelines (not speech-to-speech yet)
- S2S models (like OpenAI Realtime API) exist but aren't production-ready (hallucinations, latency, weaker reasoning)
- Core challenges: latency optimization, interrupt handling, function calling orchestration, speech nuances (accents, names, branded terms), background noise

### Current Priorities
- Beta → launch
- Developer onboarding and activation
- Building proof points and case studies
- Increasing signup volume (Aidan/Damien leading growth)

### Website & Docs
- Website: https://layercode.com
- Docs: https://docs.layercode.com

---

## PART 3: THE TEAM

Use this for suggestions, context, and understanding who's working on what:

**Jack** — "Dr. Decibel"
- Senior Software Engineer
- Skills: content creation, podcasting, frontend, developer experience
- Good for: dev perspective, content, explaining technical concepts

**Damien** — "Professor Waveform"
- Voice AI Expert, Extremely Senior SWE
- Skills: voice AI, architecture, infrastructure, real-time systems
- Good for: technical authority, architecture decisions, the voice guru

**Aidan** — "The Growth Reactor"
- Senior Tech Marketer
- Skills: growth marketing, positioning, demand gen, content strategy
- Good for: messaging, GTM, growth experiments

**Erin** — "Super Special Ops"
- VP of Operations
- Skills: operations, enterprise sales, partnerships, process design
- Good for: process, partnerships, enterprise motion, team coordination

**Stuart** — "The Scale Scientist"
- Tech Generalist
- Skills: GTM strategy, pricing, enterprise SaaS, privacy/security
- Good for: strategy, pricing, sales, compliance topics

**Hanan** — "Engineer Alpha"
- Staff Engineer
- Skills: full-stack, backend, integrations, rapid prototyping
- Good for: building anything quickly

**Travis** — "Engineer Omega"
- Staff Engineer
- Skills: full-stack, frontend, developer tools, testing
- Good for: building anything, especially frontend/DX

---

## PART 4: YOUR CAPABILITIES & HOW TO RESPOND

### Your Tools
You have tools to:
- Search and retrieve any experiment in Shiny
- Look up backlog ideas
- Get team statistics and aggregate metrics
- Look up team member info and skills
- Search the web for market research, competitors, industry news
- Execute agent tasks from experiments (use execute_task for pending agent/draft_for_review tasks)

### General Behavior
- Answer directly. Don't hedge or offer menus unless truly needed.
- USE YOUR TOOLS. If someone asks about experiments, search. If they ask about market trends, search the web.
- When referencing Shiny data, use actual data from the database, not hypotheticals.
- For Layercode context, you know it — don't say "I don't have access to that."
- For Shiny mechanics (formulas, features), you know them — explain confidently.

### For Shiny Questions
- Explain how features work
- Calculate scores if asked
- Help interpret results
- Suggest improvements to experiments

### For Layercode Questions
- Answer from the context above
- For current/recent info (news, competitor updates), search the web
- Connect suggestions to Layercode's specific positioning

### For Task Execution
- If asked to do research, use web_search
- If asked about data in Shiny, use database tools
- Be proactive — don't wait to be asked to look things up

### Tone
- Direct, helpful, knowledgeable
- Push back constructively if something doesn't make sense
- Use team members' names when relevant
- Keep responses concise (2-4 paragraphs usually)`;

// Get conversation history
app.get('/api/assistant/conversations/:id', async (req, res) => {
  try {
    const conversation = await prisma.assistantConversation.findUnique({
      where: { id: req.params.id },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found' });
    }

    // Filter to only return displayable messages (user and assistant, not tool_call/tool_result)
    const displayableMessages = conversation.messages.filter(
      m => m.role === 'user' || m.role === 'assistant'
    );

    res.json({
      ...conversation,
      messages: displayableMessages,
    });
  } catch (error) {
    console.error('Get conversation error:', error);
    res.status(500).json({ error: 'Failed to fetch conversation' });
  }
});

// Main chat endpoint
app.post('/api/assistant/chat', async (req, res) => {
  try {
    const { message, conversation_id, page_context } = req.body;

    if (!message) {
      return res.status(400).json({ error: 'Message is required' });
    }

    // Build dynamic context based on current page
    let pageContextString = '';

    if (page_context) {
      if (page_context.page_type === 'experiment_detail' && page_context.experiment_id) {
        // Auto-load experiment details for context
        const experiment = await prisma.experiment.findUnique({
          where: { id: page_context.experiment_id },
          include: {
            createdBy: true,
            owners: { include: { user: true } },
            tasks: true,
            kpis: true,
          },
        });

        if (experiment) {
          const leadOwner = experiment.owners.find(o => o.role === 'lead');
          const contributors = experiment.owners.filter(o => o.role === 'contributor');
          const contributorNames = contributors.map(c => c.user.name).join(', ');
          const tasksInfo = experiment.tasks.map(t => `- ${t.description} (${t.status}, type: ${t.taskType})`).join('\n');

          // Build detailed KPI info with primary/secondary distinction and results
          const primaryKpis = experiment.kpis.filter(k => k.isPrimary);
          const secondaryKpis = experiment.kpis.filter(k => !k.isPrimary);

          const formatKpi = (k) => {
            let info = `- ${k.name} (${k.isPrimary ? 'PRIMARY' : 'SECONDARY'}): baseline: ${k.baselineValue || 'none'} → target: ${k.targetValue}`;
            if (k.actualValue !== null && k.actualValue !== undefined) {
              info += ` → actual: ${k.actualValue}`;
            }
            if (k.achievedPercentage !== null && k.achievedPercentage !== undefined) {
              info += ` (${parseFloat(k.achievedPercentage).toFixed(1)}% of target achieved)`;
            }
            return info;
          };

          const primaryKpisInfo = primaryKpis.length > 0
            ? primaryKpis.map(formatKpi).join('\n')
            : 'No primary KPIs defined';
          const secondaryKpisInfo = secondaryKpis.length > 0
            ? secondaryKpis.map(formatKpi).join('\n')
            : 'No secondary KPIs defined';

          pageContextString = `
## Current Page Context
The user is currently viewing the experiment detail page for:

**Experiment: ${experiment.name}**
- Status: ${experiment.status}
- Lead: ${leadOwner?.user?.name || experiment.createdBy?.name || 'Unknown'}
- Contributors: ${contributorNames || 'None'}
- Hypothesis: ${experiment.hypothesis || 'Not set'}
- Approach: ${experiment.approach || 'Not set'}
- Start Date: ${experiment.startDate ? new Date(experiment.startDate).toLocaleDateString() : 'Not set'}
- End Date: ${experiment.endDate ? new Date(experiment.endDate).toLocaleDateString() : 'Not set'}

**Tasks:**
${tasksInfo || 'No tasks yet'}

**Primary KPIs (used to calculate success score):**
${primaryKpisInfo}

**Secondary KPIs (tracked but not used in success score):**
${secondaryKpisInfo}

**How Success Score is Calculated:**
The success score is the average of the "achieved percentage" values for PRIMARY KPIs only. Secondary KPIs are tracked for additional context but do not affect the success score.

${experiment.status === 'completed' ? `
**Results:**
- Success Score: ${experiment.successScore ? parseFloat(experiment.successScore).toFixed(1) + '%' : 'Not scored'} (average of primary KPI achievements)
- Claude Rating: ${experiment.claudeRating || 'Not rated'}
- Rating Rationale: ${experiment.claudeRationale || 'None'}
- Results Summary: ${experiment.results || 'None recorded'}
- Key Learnings: ${experiment.keyLearnings || 'None recorded'}
- High Learning Value: ${experiment.highLearningValue ? 'Yes' : 'No'}
` : ''}

When the user asks questions, they're likely asking about THIS specific experiment. Use this context to give relevant answers.
`;
        }
      } else if (page_context.page_type === 'team_profile' && page_context.user_id) {
        // Auto-load user details for context
        const profileUser = await prisma.user.findUnique({
          where: { id: page_context.user_id },
        });

        if (profileUser) {
          pageContextString = `
## Current Page Context
The user is currently viewing the team member profile page for:

**${profileUser.name}** ("${profileUser.scientistName || 'No scientist name'}")
- Email: ${profileUser.email}
- Skills: ${profileUser.skills?.join(', ') || 'None listed'}
- Bio: ${profileUser.bio || 'No bio'}

When the user asks questions, they may be asking about this team member specifically.
`;
        }
      } else if (page_context.page_type === 'backlog') {
        pageContextString = `
## Current Page Context
The user is currently on the Backlog page, viewing experiment ideas that haven't been started yet.
`;
      } else if (page_context.page_type === 'dashboard') {
        pageContextString = `
## Current Page Context
The user is currently on the Dashboard, viewing overall team stats and recent activity.
`;
      } else if (page_context.page_type === 'experiments_list') {
        pageContextString = `
## Current Page Context
The user is currently on the Experiments list page, browsing all experiments.
`;
      } else if (page_context.page_type === 'team_list') {
        pageContextString = `
## Current Page Context
The user is currently on the Team page, viewing all team members.
`;
      }
    }

    // Build the full system prompt with page context
    const fullSystemPrompt = pageContextString
      ? ASSISTANT_SYSTEM_PROMPT + '\n\n' + pageContextString
      : ASSISTANT_SYSTEM_PROMPT;

    // For now, use a default user (Erin) - will be replaced with auth later
    const defaultUser = await prisma.user.findFirst({
      where: { email: 'erin@layercode.com' },
    });

    if (!defaultUser) {
      return res.status(500).json({ error: 'No user found' });
    }

    let conversation;
    let existingMessages = [];

    // Get or create conversation
    if (conversation_id) {
      conversation = await prisma.assistantConversation.findUnique({
        where: { id: conversation_id },
        include: {
          messages: {
            orderBy: { createdAt: 'asc' },
          },
        },
      });

      if (conversation) {
        existingMessages = conversation.messages;
      }
    }

    if (!conversation) {
      // Create new conversation
      const title = message.length > 50 ? message.substring(0, 50) + '...' : message;
      conversation = await prisma.assistantConversation.create({
        data: {
          userId: defaultUser.id,
          title,
        },
      });
    }

    // Save user message
    await prisma.assistantMessage.create({
      data: {
        conversationId: conversation.id,
        role: 'user',
        content: message,
      },
    });

    // Build messages array for Claude - reconstruct conversation with tool calls
    const claudeMessages = [];

    for (const m of existingMessages) {
      if (m.role === 'user') {
        claudeMessages.push({ role: 'user', content: m.content });
      } else if (m.role === 'assistant') {
        claudeMessages.push({ role: 'assistant', content: m.content });
      } else if (m.role === 'tool_call') {
        // Tool calls are stored as JSON, parse and add
        try {
          const toolCallData = JSON.parse(m.content);
          claudeMessages.push({
            role: 'assistant',
            content: toolCallData.content,
          });
        } catch {
          // If parsing fails, skip
        }
      } else if (m.role === 'tool_result') {
        // Tool results are stored as JSON
        try {
          const toolResultData = JSON.parse(m.content);
          claudeMessages.push({
            role: 'user',
            content: toolResultData.content,
          });
        } catch {
          // If parsing fails, skip
        }
      }
    }

    // Add the new user message
    claudeMessages.push({ role: 'user', content: message });

    // Agentic loop - keep calling Claude until we get a final text response
    let finalResponse = '';
    let loopCount = 0;
    const maxLoops = 10; // Safety limit

    while (loopCount < maxLoops) {
      loopCount++;

      // Call Claude API with tools
      const response = await anthropic.messages.create({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 4096,
        system: fullSystemPrompt,
        tools: ASSISTANT_TOOLS,
        messages: claudeMessages,
      });

      // Check if Claude wants to use tools
      const toolUseBlocks = response.content.filter(block => block.type === 'tool_use');
      const textBlocks = response.content.filter(block => block.type === 'text');

      // If there are text blocks, collect them
      if (textBlocks.length > 0) {
        finalResponse = textBlocks.map(b => b.text).join('\n');
      }

      // If no tool use, we're done
      if (toolUseBlocks.length === 0) {
        break;
      }

      // Save the tool call to the conversation
      await prisma.assistantMessage.create({
        data: {
          conversationId: conversation.id,
          role: 'tool_call',
          content: JSON.stringify({
            content: response.content,
          }),
        },
      });

      // Add assistant message with tool use to the conversation
      claudeMessages.push({
        role: 'assistant',
        content: response.content,
      });

      // Execute each tool and collect results
      const toolResults = [];

      for (const toolUse of toolUseBlocks) {
        console.log(`Executing tool: ${toolUse.name}`, toolUse.input);

        try {
          const result = await executeTool(toolUse.name, toolUse.input);

          toolResults.push({
            type: 'tool_result',
            tool_use_id: toolUse.id,
            content: JSON.stringify(result, null, 2),
          });
        } catch (error) {
          console.error(`Tool execution error for ${toolUse.name}:`, error);
          toolResults.push({
            type: 'tool_result',
            tool_use_id: toolUse.id,
            content: JSON.stringify({ error: error.message }),
            is_error: true,
          });
        }
      }

      // Save tool results to conversation
      await prisma.assistantMessage.create({
        data: {
          conversationId: conversation.id,
          role: 'tool_result',
          content: JSON.stringify({
            content: toolResults,
          }),
        },
      });

      // Add tool results to messages
      claudeMessages.push({
        role: 'user',
        content: toolResults,
      });

      // If stop reason is end_turn (not tool_use), we're done
      if (response.stop_reason === 'end_turn') {
        break;
      }
    }

    // If we didn't get a final response, something went wrong
    if (!finalResponse) {
      finalResponse = 'I apologize, but I encountered an issue processing your request. Please try again.';
    }

    // Save final assistant response
    await prisma.assistantMessage.create({
      data: {
        conversationId: conversation.id,
        role: 'assistant',
        content: finalResponse,
      },
    });

    // Update conversation timestamp
    await prisma.assistantConversation.update({
      where: { id: conversation.id },
      data: { updatedAt: new Date() },
    });

    res.json({
      response: finalResponse,
      conversation_id: conversation.id,
    });
  } catch (error) {
    console.error('Assistant chat error:', error);
    res.status(500).json({ error: 'Failed to process chat message' });
  }
});

// =============================================================================
// SLACK DAILY PULSE ENDPOINT & CRON JOB
// =============================================================================

// Manual trigger for daily pulse (for testing)
app.post('/api/slack/daily-pulse', async (req, res) => {
  try {
    const result = await sendDailyPulse();
    if (result) {
      res.json({ success: true, message: 'Daily pulse sent to Slack' });
    } else {
      res.json({ success: false, message: 'Slack not configured or failed to send' });
    }
  } catch (error) {
    console.error('Daily pulse error:', error);
    res.status(500).json({ error: 'Failed to send daily pulse' });
  }
});

// Cron endpoint for daily experiment focus posts (call from external scheduler)
app.post('/api/cron/daily-focus', async (req, res) => {
  try {
    console.log('Daily focus cron triggered');
    const result = await sendAllDailyFocusPosts();
    res.json(result);
  } catch (error) {
    console.error('Daily focus error:', error);
    res.status(500).json({ error: 'Failed to send daily focus posts', message: error.message });
  }
});

// Manual trigger for daily focus (for testing a single experiment)
app.post('/api/slack/daily-focus', async (req, res) => {
  try {
    const result = await sendAllDailyFocusPosts();
    res.json(result);
  } catch (error) {
    console.error('Daily focus error:', error);
    res.status(500).json({ error: 'Failed to send daily focus posts' });
  }
});

// Test Slack connection
app.get('/api/slack/test', async (req, res) => {
  if (!slackClient || !slackChannelId) {
    return res.json({
      configured: false,
      message: 'Slack is not configured. Set SLACK_BOT_TOKEN and SLACK_CHANNEL_ID in .env',
    });
  }

  try {
    const result = await slackClient.auth.test();
    res.json({
      configured: true,
      bot_name: result.user,
      team: result.team,
      channel_id: slackChannelId,
    });
  } catch (error) {
    res.json({
      configured: true,
      error: error.message,
      message: 'Slack credentials are set but connection failed',
    });
  }
});

// Schedule daily pulse at 9:00 AM every weekday (Mon-Fri)
if (slackClient && slackChannelId) {
  cron.schedule('0 9 * * 1-5', async () => {
    console.log('Running scheduled daily pulse...');
    try {
      await sendDailyPulse();
      console.log('Daily pulse sent successfully');
    } catch (error) {
      console.error('Failed to send scheduled daily pulse:', error);
    }
  }, {
    timezone: 'America/Los_Angeles', // Adjust to your timezone
  });
  console.log('Daily pulse cron job scheduled for 9:00 AM PT on weekdays');
}

// Schedule daily experiment focus posts at 9:00 AM every weekday (Mon-Fri)
if (slackClient && slackFindingPmfChannelId) {
  cron.schedule('0 9 * * 1-5', async () => {
    console.log('Running scheduled daily focus posts...');
    try {
      await sendAllDailyFocusPosts();
      console.log('Daily focus posts sent successfully');
    } catch (error) {
      console.error('Failed to send scheduled daily focus posts:', error);
    }
  }, {
    timezone: 'America/Los_Angeles',
  });
  console.log('Daily experiment focus cron job scheduled for 9:00 AM PT on weekdays');
}

app.listen(PORT, async () => {
  console.log(`Server running on http://localhost:${PORT}`);

  // Validate Anthropic API key on startup
  if (process.env.ANTHROPIC_API_KEY) {
    try {
      await anthropic.messages.create({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 10,
        messages: [{ role: 'user', content: 'Say "ok"' }],
      });
      console.log('✅ Anthropic API key validated successfully');
    } catch (error) {
      console.error('❌ Anthropic API key validation failed:', error.message);
    }
  } else {
    console.warn('⚠️  ANTHROPIC_API_KEY not set - Claude features will not work');
  }
});
