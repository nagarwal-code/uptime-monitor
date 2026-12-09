# One image for both the API and the worker: they share the same code and database client
# and differ only in the command they run (see docker-compose.yml).
#
# Build: docker build -t uptime-monitor-server ./server

# Node 24 is the current long-term-support release; alpine keeps the image small.
FROM node:24-alpine

WORKDIR /app

# Install packages first, in their own layer: Docker reuses this layer on later builds
# as long as package.json, package-lock.json and the Prisma schema haven't changed.
# The Prisma schema and config are needed here because `npm ci` runs `prisma generate`
# (the postinstall script), which writes the database client into node_modules.
# Dev dependencies are included because the Prisma CLI (a dev dependency) runs the migrations.
# prisma.config.js requires DATABASE_URL even though generating the client never connects, so
# this one command gets a placeholder. It is not stored in the image; the real address is
# passed in by docker-compose.yml when a container starts.
COPY package.json package-lock.json prisma.config.js ./
COPY prisma ./prisma
RUN DATABASE_URL="postgresql://build:build@localhost:5432/build" npm ci && npm cache clean --force

# The application code. Changing it rebuilds only this layer.
COPY src ./src

ENV NODE_ENV=production

# Run as the unprivileged "node" user that the base image provides, not as root.
USER node

EXPOSE 4000

# Default: the API. The worker and the migration step override this in docker-compose.yml.
CMD ["node", "src/server.js"]
