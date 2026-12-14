FROM node:20-alpine AS dependencies

WORKDIR /app

# Install dependencies
COPY package.json package-lock.json ./
RUN npm ci

FROM dependencies AS builder
# Copy source code
COPY . .

# Build application
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_MAPTILER_API_KEY
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_MAPTILER_API_KEY=$NEXT_PUBLIC_MAPTILER_API_KEY
RUN npm run build

# Production stage
FROM dependencies

COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public
COPY --from=builder /app/next.config.ts ./

EXPOSE 3000

CMD ["npm", "start"]
