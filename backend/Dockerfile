# Node 22 LTS, pinned by digest so a rebuild gets exactly the image that was tested (security audit
# 2026-11-04, finding CI-9). Dependabot (docker, /backend) bumps the digest; both stages must match.
# node:22-alpine = Node 22.23.4 at this digest.

# ---- Stage 1: Build ----
FROM node:22-alpine@sha256:0e1754758c2df4cfa3e68d59e2e1b7374bb7fd9ea6328eaaacf15cc934af8202 AS builder

WORKDIR /app

# Install dependencies for caching
COPY package.json package-lock.json ./
RUN npm ci

# Copy source and build
COPY tsconfig.json ./
COPY src ./src
COPY newrelic.js ./
RUN npm run build

# ---- Stage 2: Production ----
FROM node:22-alpine@sha256:0e1754758c2df4cfa3e68d59e2e1b7374bb7fd9ea6328eaaacf15cc934af8202 AS production

WORKDIR /app

ENV NODE_ENV=production

# Create non-root user for security
RUN addgroup -g 1001 -S nodejs && \
    adduser -S nodejs -u 1001

# Install production dependencies only
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Copy built artifacts and config
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/newrelic.js ./

# Change ownership to non-root user (with explicit permissions)
RUN chown -R nodejs:nodejs /app && \
    chmod -R 755 /app/dist

USER nodejs

EXPOSE 3000

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=40s --retries=3 \
    CMD wget --no-verbose --tries=1 --spider http://localhost:3000/health || exit 1

CMD ["node", "dist/server.js"]
