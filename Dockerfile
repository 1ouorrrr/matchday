FROM node:24-alpine
WORKDIR /app
COPY package.json ./
COPY public ./public
COPY server ./server
COPY data/datasets ./data/datasets
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DB_PATH=/data/lck.sqlite COOKIE_SECURE=true
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 3000
CMD ["node", "server/index.js"]
