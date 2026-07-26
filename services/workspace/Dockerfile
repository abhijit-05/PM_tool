# Build stage
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json tsconfig.json ./
COPY packages/shared/package*.json ./packages/shared/
COPY services/workspace/package*.json ./services/workspace/
RUN npm install --workspace=@taskflow/shared --workspace=@taskflow/workspace
COPY packages/shared/ ./packages/shared/
COPY services/workspace/ ./services/workspace/
RUN npm run build --workspace=@taskflow/shared && npm run build --workspace=@taskflow/workspace

# Production stage
FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
COPY packages/shared/package*.json ./packages/shared/
COPY services/workspace/package*.json ./services/workspace/
RUN npm install --workspace=@taskflow/shared --workspace=@taskflow/workspace --omit=dev
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/services/workspace/dist ./services/workspace/dist
WORKDIR /app/services/workspace
EXPOSE 3002
CMD ["node", "dist/index.js"]
