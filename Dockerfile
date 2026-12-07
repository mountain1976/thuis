# syntax=docker/dockerfile:1

# ---------- build: alles installeren en bouwen ----------
FROM node:24-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --ignore-scripts

COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/api apps/api
COPY apps/web apps/web
RUN npm run build

# ---------- runtime: alleen productie-afhankelijkheden van de API ----------
FROM node:24-alpine AS runtime
# Commit-hash van de deploy; leeg = versie uit apps/api/package.json.
ARG APP_VERSION=""
LABEL org.opencontainers.image.title="thuis-app"
ENV NODE_ENV=production \
    APP_VERSION=${APP_VERSION} \
    HOST=0.0.0.0 \
    PORT=3000 \
    WEB_DIST_DIR=/app/apps/web/dist \
    DATA_DIR=/data
WORKDIR /app
# Eigen opslag (SQLite); docker-compose koppelt hier het volume thuis-data aan.
RUN mkdir -p /data && chown node:node /data

COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --omit=dev --ignore-scripts --workspace @thuis/api \
  && npm cache clean --force

COPY --from=build /app/packages/shared/dist packages/shared/dist
COPY --from=build /app/apps/api/dist apps/api/dist
# Koppeling gebieden → verdiepingen en airco per kamer (huisillustratie).
COPY apps/api/huis.json apps/api/huis.json
COPY --from=build /app/apps/web/dist apps/web/dist

USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "apps/api/dist/server.js"]
