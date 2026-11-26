# Node 22 LTS, pinned by digest so a rebuild gets exactly the image that was tested (security audit
# 2026-11-04, finding CI-9). Dependabot (docker, /backend) bumps the digest; both stages must match.
# node:22-alpine = Node 22.23.4 at this digest.

# ---- Stage 1: Build ----
FROM node:22-alpine@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a AS builder

WORKDIR /app

# Install dependencies for caching
COPY package.json package-lock.json ./
RUN npm ci

# Copy source and build
COPY tsconfig.json ./
COPY src ./src
COPY newrelic.js ./
RUN npm run build

# ---- Stage 2: IP location databases (DB-IP Lite, CC BY 4.0; never committed) ----
# Read by src/safety/geo.ts from /app/geoip. GEOIP_EDITION=country trades region/city for ~120 MB
# less memory. The dist copy below is only a cache key: the download re-runs whenever the code
# changes, so each deploy picks up the month's databases instead of a cached old layer.
FROM node:22-alpine@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a AS geoip
ARG GEOIP_EDITION=city
ARG GEOIP_REQUIRED=0
RUN apk add --no-cache curl
COPY scripts/fetch-geoip.sh /fetch-geoip.sh
COPY --from=builder /app/dist /tmp/cache-key
RUN GEOIP_REQUIRED=$GEOIP_REQUIRED sh /fetch-geoip.sh /geoip "$GEOIP_EDITION"

# ---- Stage 3: Production ----
FROM node:22-alpine@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a AS production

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
COPY --from=geoip /geoip ./geoip

# Change ownership to non-root user (with explicit permissions)
RUN chown -R nodejs:nodejs /app && \
    chmod -R 755 /app/dist

USER nodejs

EXPOSE 3000

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=40s --retries=3 \
    CMD wget --no-verbose --tries=1 --spider http://localhost:3000/health || exit 1

CMD ["node", "dist/server.js"]
