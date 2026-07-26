# Build stage
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json tsconfig.json ./
COPY packages/shared/package*.json ./packages/shared/
COPY services/task/package*.json ./services/task/
RUN npm install --workspace=@taskflow/shared --workspace=@taskflow/task
COPY packages/shared/ ./packages/shared/
COPY services/task/ ./services/task/
RUN npm run build --workspace=@taskflow/shared && npm run build --workspace=@taskflow/task

# Production stage
FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
COPY packages/shared/package*.json ./packages/shared/
COPY services/task/package*.json ./services/task/
RUN npm install --workspace=@taskflow/shared --workspace=@taskflow/task --omit=dev
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/services/task/dist ./services/task/dist
WORKDIR /app/services/task
EXPOSE 3004
CMD ["node", "dist/index.js"]
