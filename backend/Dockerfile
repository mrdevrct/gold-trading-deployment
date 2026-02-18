# syntax=docker/dockerfile:1

FROM node:18-alpine AS base
WORKDIR /app

# Dependencies stage (installs build tools needed for native modules like bcrypt)
FROM base AS deps
RUN apk add --no-cache python3 make g++
COPY package*.json ./
RUN npm ci --omit=dev

# Production image
FROM base AS runner
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=8081
COPY --from=deps /app/node_modules ./node_modules
COPY package*.json ./
COPY migrations ./migrations
COPY src ./src
COPY nodemon.json ./nodemon.json

EXPOSE 8081
CMD ["node", "src/app.js"]
