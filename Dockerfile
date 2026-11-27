FROM node:24-alpine

WORKDIR /app

# Install production dependencies with deterministic lockfile
COPY package*.json ./
RUN npm install --omit=dev && npm cache clean --force

# Copy application source
COPY server ./server
COPY public ./public

# Create non-root user and writable directories for data/backups/uploads
RUN mkdir -p /app/data/backups /app/public/uploads && chown -R node:node /app
USER node

ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000

# Automatic container healthcheck for Load Balancer & orchestrators
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/v1/health || exit 1

CMD ["node", "server/index.js"]
