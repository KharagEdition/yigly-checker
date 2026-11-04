# ---- Stage 1: Build ----
FROM node:26-alpine AS builder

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
FROM node:26-alpine AS production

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
