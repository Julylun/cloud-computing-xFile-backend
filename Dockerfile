# Multi-stage Dockerfile for NestJS 12 + Prisma 7
FROM node:22-alpine AS builder

WORKDIR /app

# Install dependencies required for building native extensions & Prisma engines
RUN apk add --no-cache openssl libc6-compat

# Copy package manifests
COPY package*.json ./

# Install all dependencies (including devDependencies)
RUN npm ci

# Copy source code, build configs, and Prisma schema
COPY tsconfig*.json nest-cli.json ./
COPY prisma ./prisma/
COPY prisma7.config.ts ./
COPY src ./src/

# Generate Prisma client directly into src/generated/prisma
RUN npx prisma generate --config ./prisma7.config.ts

# Compile TypeScript application into dist/
RUN npm run build

# Remove development dependencies to keep production footprint minimal
# (prisma & dotenv stay in dependencies for startup prisma migrate deploy)
RUN npm prune --omit=dev

# -------------------------------------------------------------
# Production runner stage
# -------------------------------------------------------------
FROM node:22-alpine AS runner

WORKDIR /app

# Install curl for docker healthcheck and openssl for Prisma runtime
RUN apk add --no-cache curl openssl

ENV NODE_ENV=production
ENV PORT=3000

# Create uploads directory with non-root node ownership before switching user
RUN mkdir -p /app/uploads && chown -R node:node /app/uploads

# Set non-root user
USER node

# Copy built application and production dependencies
COPY --chown=node:node --from=builder /app/package*.json ./
COPY --chown=node:node --from=builder /app/node_modules ./node_modules
COPY --chown=node:node --from=builder /app/dist ./dist
COPY --chown=node:node --from=builder /app/prisma ./prisma
COPY --chown=node:node --from=builder /app/prisma7.config.ts ./
COPY --chown=node:node --from=builder /app/src/generated ./src/generated

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD curl -f http://localhost:3000/health || exit 1

CMD ["sh", "-c", "if [ \"${RUN_MIGRATIONS:-true}\" = \"true\" ]; then ./node_modules/.bin/prisma migrate deploy --config ./prisma7.config.ts; fi && exec node dist/main.js"]
