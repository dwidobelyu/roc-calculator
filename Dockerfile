# Build the Angular app, then serve the static files with nginx.
FROM node:26.15.1-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:1.31.11-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/roc-calculator/browser /usr/share/nginx/html
EXPOSE 80
