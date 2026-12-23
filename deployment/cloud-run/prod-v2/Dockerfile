FROM node:22-bookworm-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app/apps/backend
COPY apps/backend/package.json apps/backend/package-lock.json ./
COPY apps/backend/prisma ./prisma
RUN npm ci && npx prisma generate
COPY apps/backend/tsconfig.json apps/backend/tsconfig.build.json ./
COPY apps/backend/src ./src
RUN npx tsc -p tsconfig.json --incremental false && test -f dist/cloud-run-bootstrap.js
FROM build AS migrator
COPY apps/backend/scripts/cloud-run-migrate.cjs ./scripts/cloud-run-migrate.cjs
COPY deployment/prod-v2/validate-migration-url.cjs /app/deployment/prod-v2/validate-migration-url.cjs
USER node
CMD ["node", "scripts/cloud-run-migrate.cjs"]

FROM build AS pruned
RUN npm prune --omit=dev && test -f node_modules/.prisma/client/index.js

FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app/apps/backend
ENV NODE_ENV=production PORT=3000
COPY --from=pruned /app/apps/backend/node_modules ./node_modules
COPY --from=build /app/apps/backend/dist ./dist
COPY apps/backend/package.json ./
COPY apps/backend/data ./data
COPY instances /app/instances
USER node
EXPOSE 3000
CMD ["node", "dist/cloud-run-bootstrap.js"]
