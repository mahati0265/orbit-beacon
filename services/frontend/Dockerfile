# Stage 1: Build static frontend assets
FROM node:22-alpine3.21 AS builder
WORKDIR /app
COPY services/frontend/package*.json ./
COPY services/frontend/build.js ./
COPY services/frontend/src ./src
RUN node build.js

# Stage 2: Non-root Nginx serving static assets & reverse proxying API
FROM nginx:1.27.3-alpine
RUN apk upgrade --no-cache
COPY nginx/nginx.conf /etc/nginx/nginx.conf
COPY --from=builder --chown=nginx:nginx /app/dist /usr/share/nginx/html

RUN chown -R nginx:nginx /var/cache/nginx /var/log/nginx /etc/nginx/conf.d

USER nginx
EXPOSE 8080

HEALTHCHECK --interval=15s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1

CMD ["nginx", "-g", "daemon off;"]
