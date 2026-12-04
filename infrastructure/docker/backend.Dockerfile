FROM node:24-bookworm-slim
WORKDIR /app/backend
COPY --chown=node:node backend/package*.json ./
RUN npm ci
COPY --chown=node:node backend/src ./src
COPY --chown=node:node database/migrations /app/database/migrations
COPY --chown=node:node docs/api/openapi.json /app/docs/api/openapi.json
USER node
EXPOSE 4317
CMD ["node","--import","tsx","src/server.ts"]

