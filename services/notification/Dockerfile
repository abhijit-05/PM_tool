# Build stage
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json tsconfig.json ./
COPY packages/shared/package*.json ./packages/shared/
COPY services/notification/package*.json ./services/notification/
RUN npm install --workspace=@taskflow/shared --workspace=@taskflow/notification
COPY packages/shared/ ./packages/shared/
COPY services/notification/ ./services/notification/
RUN npm run build --workspace=@taskflow/shared && npm run build --workspace=@taskflow/notification

# Production stage
FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
COPY packages/shared/package*.json ./packages/shared/
COPY services/notification/package*.json ./services/notification/
RUN npm install --workspace=@taskflow/shared --workspace=@taskflow/notification --omit=dev
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/services/notification/dist ./services/notification/dist
WORKDIR /app/services/notification
EXPOSE 3005
CMD ["node", "dist/index.js"]
