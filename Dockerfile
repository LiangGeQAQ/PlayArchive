FROM node:22-alpine

WORKDIR /app
ENV NODE_ENV=production \
    CV_PORT=8787 \
    CV_DATA_DIR=/data

COPY server.js ./
COPY lib ./lib
COPY public ./public

RUN mkdir -p /data/uploads /data/backups && chown -R node:node /app /data
USER node
VOLUME ["/data"]
EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD node -e "fetch('http://127.0.0.1:8787/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
