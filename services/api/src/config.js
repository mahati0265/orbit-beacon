module.exports = {
  port: Number(process.env.PORT) || 3000,
  corsOrigin: process.env.CORS_ORIGIN || '*',
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 5432,
    user: process.env.DB_USER || 'beacon_admin',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'beacon',
  },
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
  jwtSecret: process.env.JWT_SECRET || '',
  version: {
    commit: process.env.GIT_SHA || 'dev',
    buildTime: process.env.BUILD_TIME || new Date().toISOString(),
    githubUser: process.env.GITHUB_USER || 'Lavanyaa-1204',
  },
};