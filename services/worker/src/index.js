const { createClient } = require('redis');
const { Pool } = require('pg');
const { nextStatus, estimateEta } = require('./process');

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 5432,
  user: process.env.DB_USER || 'beacon_admin',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'beacon',
});

const redis = createClient({ url: process.env.REDIS_URL || 'redis://localhost:6379' });
redis.on('error', (e) => console.error('redis error:', e.message));

let running = true;
let processedCount = 0;

async function handle(evt) {
  if (!evt || !evt.id) return;

  const currentRes = await pool.query('SELECT status FROM orders WHERE id = $1', [evt.id]);
  if (currentRes.rows.length === 0) {
    console.warn('order not found, skipping:', evt.id);
    return;
  }

  const currentStatus = currentRes.rows[0].status;
  const updatedStatus = nextStatus(currentStatus);
  const eta = estimateEta(evt.distanceKm || 2);

  await pool.query('UPDATE orders SET status = $1, eta_minutes = $2 WHERE id = $3', [
    updatedStatus,
    eta,
    evt.id,
  ]);

  processedCount += 1;
  console.log(`handled order #${evt.id}: ${currentStatus} -> ${updatedStatus} (total: ${processedCount})`);
}

async function main() {
  await redis.connect();
  console.log('worker started');

  const shutdown = () => {
    console.log('Shutting down worker gracefully...');
    running = false;
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);

  while (running) {
    try {
      const res = await redis.brPop('order_events', 2);
      if (res) {
        await handle(JSON.parse(res.element));
      }
    } catch (e) {
      if (running) {
        console.error('worker error:', e.message);
      }
    }
  }

  await redis.quit();
  await pool.end();
  console.log('worker stopped cleanly');
}

main().catch((e) => {
  console.error('Failed to start worker:', e.message);
  process.exit(1);
});