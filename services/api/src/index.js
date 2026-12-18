const express = require('express');
const cors = require('cors');

const config = require('./config');
const pool = require('./db');
const redis = require('./redis');
const { validateOrder, formatOrder } = require('./utils');

const ALLOWED_STATUSES = ['placed', 'preparing', 'out_for_delivery', 'delivered'];

const app = express();
app.use(cors({ origin: config.corsOrigin }));
app.use(express.json({ limit: '16kb' }));

console.log(`Starting Beacon API (env=${process.env.NODE_ENV || 'development'}, dbHost=${config.db.host})`);

// L1.2: Real health check verifying Postgres and Redis connectivity
app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    const pong = await redis.ping();
    if (pong !== 'PONG') {
      return res.status(503).json({ status: 'degraded', redis: 'unexpected response' });
    }
    res.json({ status: 'ok', db: 'up', redis: 'up' });
  } catch (e) {
    console.error('Health check failed:', e.message);
    res.status(503).json({ status: 'unhealthy' });
  }
});

// L1.8: Version endpoint with commit SHA, build time, and GitHub username
app.get('/version', (req, res) => {
  res.json({
    service: 'beacon-api',
    commit: config.version.commit,
    buildTime: config.version.buildTime,
    github: config.version.githubUser,
  });
});

app.get('/api/orders', async (req, res) => {
  try {
    const params = [];
    let sql = 'SELECT * FROM orders';

    if (req.query.status) {
      if (!ALLOWED_STATUSES.includes(req.query.status)) {
        return res.status(400).json({ error: 'invalid status filter' });
      }
      params.push(req.query.status);
      sql += ' WHERE status = $1';
    }

    sql += ' ORDER BY id DESC LIMIT 100';
    const result = await pool.query(sql, params);
    res.json(result.rows.map(formatOrder));
  } catch (e) {
    console.error('GET /api/orders error:', e.message);
    res.status(500).json({ error: 'internal server error' });
  }
});

app.get('/api/orders/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'invalid order id' });
  }
  try {
    const result = await pool.query('SELECT * FROM orders WHERE id = $1', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'not found' });
    }
    res.json(formatOrder(result.rows[0]));
  } catch (e) {
    console.error('GET /api/orders/:id error:', e.message);
    res.status(500).json({ error: 'internal server error' });
  }
});

app.post('/api/orders', async (req, res) => {
  const check = validateOrder(req.body);
  if (!check.ok) {
    return res.status(400).json({ error: check.error });
  }
  try {
    const customer = req.body.customer.trim();
    const item = req.body.item.trim();
    const result = await pool.query(
      'INSERT INTO orders (customer, item) VALUES ($1, $2) RETURNING *',
      [customer, item]
    );
    const order = result.rows[0];
    await redis.lPush(
      'order_events',
      JSON.stringify({ id: order.id, item: order.item, distanceKm: 2 })
    );
    res.status(201).json(formatOrder(order));
  } catch (e) {
    console.error('POST /api/orders error:', e.message);
    res.status(500).json({ error: 'internal server error' });
  }
});

async function main() {
  await redis.connect();
  const server = app.listen(config.port, () => {
    console.log('Beacon API listening on', config.port);
  });

  const shutdown = async () => {
    console.log('Shutting down API gracefully...');
    server.close(async () => {
      await redis.quit();
      await pool.end();
      process.exit(0);
    });
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((e) => {
  console.error('Failed to start API:', e.message);
  process.exit(1);
});