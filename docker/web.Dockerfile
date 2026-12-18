# ---------------------------------------------------------------------------
# Unified Next.js full-stack image (UI + API + Inngest workflows).
# ---------------------------------------------------------------------------
FROM node:24-alpine AS base
RUN npm install --global pnpm@9.15.9 && apk add --no-cache libc6-compat
WORKDIR /app
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH

FROM base AS deps
COPY package.json pnpm-lock.yaml .npmrc* ./
RUN pnpm install --frozen-lockfile

FROM deps AS builder
COPY . .
RUN pnpm build

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=builder /app ./
RUN addgroup -S void && adduser -S void -G void && chown -R void:void /app/.next
USER void
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
  CMD node /app/scripts/check-web-health.mjs
CMD ["pnpm", "start"]
