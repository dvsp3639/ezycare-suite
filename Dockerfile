# ---- Build stage ----
FROM node:24-alpine AS build
WORKDIR /app

# Backend connection settings are baked into the static files at build time.
# Pass them with --build-arg (see README section below); they are publishable
# keys, not secrets.
ARG VITE_SUPABASE_PROJECT_ID
ARG VITE_SUPABASE_PUBLISHABLE_KEY
ARG VITE_SUPABASE_URL
ENV VITE_SUPABASE_PROJECT_ID=$VITE_SUPABASE_PROJECT_ID \
    VITE_SUPABASE_PUBLISHABLE_KEY=$VITE_SUPABASE_PUBLISHABLE_KEY \
    VITE_SUPABASE_URL=$VITE_SUPABASE_URL

# Use the same pinned package manager and current lockfile as development.
# Legacy npm/binary lockfiles must not override bun.lock.
RUN npm install --global bun@1.4.4
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY . .
RUN npm run build

# ---- Serve stage ----
FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
CMD ["nginx", "-g", "daemon off;"]
