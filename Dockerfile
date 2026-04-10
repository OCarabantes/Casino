# ============================================================
# Dockerfile SEGURO - ZK Dashboard (Node.js)
# ============================================================

FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install --omit=dev --ignore-scripts

FROM node:20-alpine
WORKDIR /app

LABEL maintainer="zk-casino" \
      description="ZK Casino Dashboard - Control de Asistencia"

ENV NODE_ENV=production \
    PORT=3000 \
    DB_HOST=postgres \
    DB_USER=zk_admin \
    DB_NAME=zk_casino \
    DB_PORT=5432 \
    ZK_IP=192.168.10.24 \
    ZK_PORT=4370

RUN apk update && apk upgrade --no-cache && \
    apk add --no-cache wget && \
    rm -rf /var/cache/apk/*

RUN mkdir -p public/audio

COPY --from=deps /app/node_modules ./node_modules
COPY . .

RUN chown -R node:node /app
USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD wget -qO- http://localhost:3000/api/config || exit 1

CMD ["node", "server.js"]
