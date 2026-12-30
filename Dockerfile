# syntax=docker/dockerfile:1

# Revo, as one container. See docs/DEPLOYMENT.md.
#
# Debian rather than Alpine: @napi-rs/canvas, which rasterises scanned PDF
# pages for text recognition, ships a glibc binary.

FROM node:24-bookworm-slim AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build


FROM node:24-bookworm-slim AS runtime
WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

RUN groupadd --system revo && useradd --system --gid revo --home /app revo

# The standalone build carries only the files the server needs, including the
# subset of node_modules it traced. Static assets and public files sit beside
# it. The schema and migration script ride along so the entrypoint can bring
# the database up to date before the server starts.
COPY --from=build --chown=revo:revo /app/.next/standalone ./
COPY --from=build --chown=revo:revo /app/.next/static ./.next/static
COPY --from=build --chown=revo:revo /app/public ./public
COPY --from=build --chown=revo:revo /app/db ./db
COPY --from=build --chown=revo:revo /app/scripts/migrate.mjs ./scripts/migrate.mjs
COPY --chown=revo:revo docker-entrypoint.sh ./

USER revo
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"

# Via sh, so the file mode the build context arrived with does not matter.
ENTRYPOINT ["sh", "docker-entrypoint.sh"]
