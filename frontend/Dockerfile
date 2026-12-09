# The frontend image, built in two stages:
#   1. "build": Node installs the packages and turns the React code into plain HTML, CSS and JS files.
#   2. nginx, a small web server, serves those files. Node and node_modules are left behind,
#      so the final image contains only nginx and the built files.
#
# Build: docker build -t uptime-monitor-frontend ./frontend

FROM node:24-alpine AS build
WORKDIR /app

# Packages first, in their own layer, so code-only changes don't reinstall them.
COPY package.json package-lock.json ./
RUN npm ci

COPY index.html vite.config.js ./
COPY src ./src
RUN npm run build

FROM nginx:stable-alpine

# Our site settings replace nginx's default site: serve the app, forward /api to the API.
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80
