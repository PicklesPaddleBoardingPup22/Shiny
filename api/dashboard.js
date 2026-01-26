import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    // Get all experiments for stats
    const experiments = await prisma.experiment.findMany({
      include: {
        createdBy: true,
      },
    });

    // Calculate stats
    const totalExperiments = experiments.length;
    const activeExperiments = experiments.filter(e => e.status === 'active');
    const completedExperiments = experiments.filter(e => e.status === 'completed');

    // Success rate: experiments with score >= 80
    const successfulExperiments = completedExperiments.filter(
      e => e.successScore && parseFloat(e.successScore) >= 80
    );
    const successRate = completedExperiments.length > 0
      ? Math.round((successfulExperiments.length / completedExperiments.length) * 100)
      : 0;

    // Get recent completed (last 5)
    const recentCompleted = await prisma.experiment.findMany({
      where: { status: 'completed' },
      orderBy: { updatedAt: 'desc' },
      take: 5,
      include: {
        createdBy: true,
      },
    });

    // Get active experiments
    const activeList = await prisma.experiment.findMany({
      where: { status: 'active' },
      orderBy: { startDate: 'asc' },
      include: {
        createdBy: true,
        tasks: true,
      },
    });

    // Get leaderboard (completed with score >= 80)
    const leaderboard = await prisma.experiment.findMany({
      where: {
        status: 'completed',
        successScore: { gte: 80 },
      },
      orderBy: { successScore: 'desc' },
      take: 3,
      include: {
        createdBy: true,
      },
    });

    // Get spectacular flameouts (score < 80 but high learning value)
    const flameouts = await prisma.experiment.findMany({
      where: {
        status: 'completed',
        highLearningValue: true,
        OR: [
          { successScore: { lt: 80 } },
          { successScore: null },
        ],
      },
      orderBy: { updatedAt: 'desc' },
      take: 5,
      include: {
        createdBy: true,
      },
    });

    res.json({
      stats: {
        totalExperiments,
        activeCount: activeExperiments.length,
        successRate,
      },
      activeExperiments: activeList,
      recentCompleted,
      leaderboard,
      flameouts,
    });
  } catch (error) {
    console.error('Dashboard API error:', error);
    res.status(500).json({ error: 'Failed to fetch dashboard data' });
  }
}
