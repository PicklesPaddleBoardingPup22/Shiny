import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export default async function handler(req, res) {
  if (req.method === 'GET') {
    try {
      const { status } = req.query;

      const where = status && status !== 'all' ? { status } : {};

      const experiments = await prisma.experiment.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        include: {
          createdBy: true,
          _count: {
            select: {
              tasks: true,
              kpis: true,
            },
          },
        },
      });

      res.json(experiments);
    } catch (error) {
      console.error('Experiments list error:', error);
      res.status(500).json({ error: 'Failed to fetch experiments' });
    }
  } else if (req.method === 'POST') {
    try {
      const {
        name,
        hypothesis,
        approach,
        startDate,
        endDate,
        budgetTime,
        budgetMoney,
        createdById,
        kpis,
        tasks,
      } = req.body;

      // Create experiment with KPIs and tasks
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
        },
        include: {
          createdBy: true,
          kpis: true,
          tasks: {
            include: {
              owner: true,
            },
          },
        },
      });

      res.status(201).json(experiment);
    } catch (error) {
      console.error('Create experiment error:', error);
      res.status(500).json({ error: 'Failed to create experiment' });
    }
  } else {
    res.status(405).json({ error: 'Method not allowed' });
  }
}
