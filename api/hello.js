import { neon } from '@neondatabase/serverless';

export default async function handler(req, res) {
  const sql = neon(process.env.DATABASE_URL);
  const result = await sql`SELECT NOW() as current_time`;
  res.json({
    message: 'Database connected!',
    time: result[0].current_time
  });
}
