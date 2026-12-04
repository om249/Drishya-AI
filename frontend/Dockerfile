FROM node:24-bookworm-slim AS build
WORKDIR /frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
ENV VITE_API_URL=/api
RUN npm run build

FROM caddy:2-alpine
COPY deploy/Caddyfile deploy/Caddyfile.site deploy/Caddyfile.production /etc/caddy/
COPY --from=build /frontend/dist /srv
