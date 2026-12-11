# Ticket Bell worker: checks BookMyShow, sends the WhatsApp alerts and answers the website's
# BookMyShow lookups. The website runs on Vercel; this image is only the worker (railway.json).
FROM node:22-bookworm-slim

# tini reaps Firefox's child processes and passes SIGTERM on to the worker for a clean stop.
RUN apt-get update && apt-get install -y --no-install-recommends tini && rm -rf /var/lib/apt/lists/*

WORKDIR /app
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

# Dependencies (postinstall runs prisma generate, so the schema and its config come first).
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
RUN npm ci --no-audit --no-fund

# The Firefox build that matches the installed Playwright, plus its system libraries.
RUN npx playwright install --with-deps firefox

COPY tsconfig.json ./
COPY src ./src
COPY worker ./worker

ENV NODE_ENV=production
USER node
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "--import", "tsx", "worker/index.ts"]
