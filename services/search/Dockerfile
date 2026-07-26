# Build stage
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json tsconfig.json ./
COPY packages/shared/package*.json ./packages/shared/
COPY services/search/package*.json ./services/search/
RUN npm install --workspace=@taskflow/shared --workspace=@taskflow/search
COPY packages/shared/ ./packages/shared/
COPY services/search/ ./services/search/
RUN npm run build --workspace=@taskflow/shared && npm run build --workspace=@taskflow/search

# Production stage
FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
COPY packages/shared/package*.json ./packages/shared/
COPY services/search/package*.json ./services/search/
RUN npm install --workspace=@taskflow/shared --workspace=@taskflow/search --omit=dev
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/services/search/dist ./services/search/dist
WORKDIR /app/services/search
EXPOSE 3006
CMD ["node", "dist/index.js"]
