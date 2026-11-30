FROM node:20-slim AS dev

WORKDIR /app

# Install openssl and curl (needed for Prisma engine and health checks)
RUN apt-get update && apt-get install -y openssl curl && rm -rf /var/lib/apt/lists/*

# Copy package manifests, configuration, and prisma schema first for layer caching
COPY package*.json ./
COPY prisma ./prisma/
COPY prisma.config.ts ./
COPY tsconfig.json ./

# Install dependencies
RUN npm install

# Provide build-time dummy DATABASE_URL so prisma generate succeeds without DB connection
ENV DATABASE_URL="postgresql://build:build@localhost:5432/build"

# Generate Prisma Client
RUN npx prisma generate

# Copy source and remaining files
COPY . .

EXPOSE 4000

CMD ["sh", "-c", "npx prisma migrate deploy && npx prisma generate && npm run dev"]

# Production image: compiled output, no file watcher, non-root.
# Build with: docker build --target prod .
FROM dev AS prod
ENV NODE_ENV=production
RUN npm run build \
    && mkdir -p uploads && chown -R node:node /app
USER node
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/server.js"]
