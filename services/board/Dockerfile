# Build stage
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json tsconfig.json ./
COPY packages/shared/package*.json ./packages/shared/
COPY services/board/package*.json ./services/board/
RUN npm install --workspace=@taskflow/shared --workspace=@taskflow/board
COPY packages/shared/ ./packages/shared/
COPY services/board/ ./services/board/
RUN npm run build --workspace=@taskflow/shared && npm run build --workspace=@taskflow/board

# Production stage
FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
COPY packages/shared/package*.json ./packages/shared/
COPY services/board/package*.json ./services/board/
RUN npm install --workspace=@taskflow/shared --workspace=@taskflow/board --omit=dev
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/services/board/dist ./services/board/dist
WORKDIR /app/services/board
EXPOSE 3003
CMD ["node", "dist/index.js"]
