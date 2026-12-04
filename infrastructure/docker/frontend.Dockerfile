FROM node:24-bookworm-slim
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
ARG PEOPLECORE_API_URL=http://api:4317
ENV PEOPLECORE_API_URL=$PEOPLECORE_API_URL
COPY --chown=node:node frontend/package*.json ./
RUN npm ci
COPY --chown=node:node frontend/ ./
RUN npm run build
RUN chown -R node:node /app/.next
USER node
EXPOSE 4318
CMD ["node","node_modules/next/dist/bin/next","start","--hostname","0.0.0.0","--port","4318"]

