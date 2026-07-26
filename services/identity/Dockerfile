# Build stage
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json tsconfig.json ./
COPY packages/shared/package*.json ./packages/shared/
COPY services/identity/package*.json ./services/identity/
RUN npm install --workspace=@taskflow/shared --workspace=@taskflow/identity
COPY packages/shared/ ./packages/shared/
COPY services/identity/ ./services/identity/
RUN npm run build --workspace=@taskflow/shared && npm run build --workspace=@taskflow/identity

# Production stage
FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
COPY packages/shared/package*.json ./packages/shared/
COPY services/identity/package*.json ./services/identity/
RUN npm install --workspace=@taskflow/shared --workspace=@taskflow/identity --omit=dev
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/services/identity/dist ./services/identity/dist
WORKDIR /app/services/identity
EXPOSE 3001
CMD ["node", "dist/index.js"]
