FROM node:22-bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates ffmpeg \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /opt/eat-live-studio
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY public/ public/
COPY server/ server/

LABEL org.opencontainers.image.source="https://github.com/ApostleSteve/EAT-Specialists" \
      org.opencontainers.image.title="EAT Live Studio"

ENV NODE_ENV=production STUDIO_HOST=0.0.0.0 STUDIO_PORT=8787
EXPOSE 8787
USER node
CMD ["node", "server/index.mjs"]
