# Stage 1: Install production dependencies
FROM node:22-alpine3.21 AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev

# Stage 2: Minimal non-root runtime
FROM node:22-alpine3.21
RUN apk upgrade --no-cache && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /usr/local/bin/npm /usr/local/bin/npx /opt/yarn-*
WORKDIR /app

ENV NODE_ENV=production

COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json ./
COPY --chown=node:node src ./src

USER node

HEALTHCHECK --interval=20s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "const {createClient}=require('redis');const c=createClient({url:process.env.REDIS_URL||'redis://redis:6379'});c.connect().then(()=>c.ping()).then(()=>{c.quit();process.exit(0)}).catch(()=>process.exit(1))"

CMD ["node", "src/index.js"]
