# TTL editor container image: the built app plus a small static server that
# writes config.js from the environment at start-up, so one image serves every
# organisation. linux/amd64 only. Built by .github/workflows/images.yml.

# ---- build ------------------------------------------------------------------
FROM node:24.23.0-slim@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f AS build
WORKDIR /src

COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts

COPY . .

# Placeholders only: the real values arrive at start-up through config.js. The
# .invalid TLD never resolves, so a leaked placeholder fails loudly.
ENV VITE_BACKEND_URL=https://backend.invalid \
    VITE_KEYCLOAK_URL=https://keycloak.invalid \
    VITE_OPERATON_URL=https://operaton.invalid
ARG VITE_BUILD_SHA=unknown
ARG VITE_BUILD_RUN=0
ENV VITE_BUILD_SHA=$VITE_BUILD_SHA \
    VITE_BUILD_RUN=$VITE_BUILD_RUN

RUN npm run build

# The build must carry the placeholders and none of our own hostnames.
RUN node scripts/runtime-config.mjs --check-dist dist --app runtime-config.json \
    --expect backendUrl=https://backend.invalid \
    --expect keycloakUrl=https://keycloak.invalid \
    --forbid acc.backend.linkeddata.open-regels.nl,backend.linkeddata.open-regels.nl,acc.keycloak.open-regels.nl,keycloak.open-regels.nl,acc.operaton.open-regels.nl,operaton.open-regels.nl

# ---- run --------------------------------------------------------------------
FROM node:24.23.0-slim@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f
ARG VERSION_LABEL=unknown
ARG REVISION=unknown

LABEL org.opencontainers.image.title="ttl-editor" \
      org.opencontainers.image.version="${VERSION_LABEL}" \
      org.opencontainers.image.revision="${REVISION}" \
      org.opencontainers.image.source="https://github.com/open-regels/ttl-editor" \
      org.opencontainers.image.licenses="EUPL-1.2"

WORKDIR /app
# config.js is rewritten at start-up, so dist must belong to the node user.
COPY --from=build --chown=node:node /src/dist ./dist
# The server and its settings file stay root-owned: read-only to the runtime user.
COPY --from=build /src/scripts/serve.mjs /src/scripts/runtime-config.mjs /src/runtime-config.json ./

USER node
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node","-e","fetch('http://127.0.0.1:8080/config.js').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
ENV NODE_ENV=production
EXPOSE 8080
CMD ["node", "serve.mjs", "--root", "dist", "--app", "runtime-config.json"]
