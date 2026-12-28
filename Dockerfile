FROM --platform=$BUILDPLATFORM node:26-bookworm-slim AS web
WORKDIR /src/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --ignore-scripts
COPY web ./
COPY games /src/games
RUN npm run build

FROM python:3.13-slim-bookworm AS server
WORKDIR /app/server
COPY server/requirements.lock ./
RUN pip install --no-cache-dir --require-hashes -r requirements.lock
COPY server/trailnet ./trailnet
COPY games /app/games
COPY CHANGELOG.md THIRD_PARTY_NOTICES.md /app/
COPY --from=web /src/web/dist /app/web/dist
ARG VERSION=0.0.0-dev
ENV TRAILNET_VERSION=$VERSION TRAILNET_STATE=/state PYTHONPATH=/app/server PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
RUN python -m trailnet.cli check \
  && useradd --uid 10001 --no-create-home trailnet \
  && mkdir -p /state/db /state/data /state/control /state/status /state/overrides && chown -R 10001 /state
USER 10001
EXPOSE 8420
ENTRYPOINT ["python", "-m", "trailnet.cli"]
CMD ["serve", "--host", "0.0.0.0"]
