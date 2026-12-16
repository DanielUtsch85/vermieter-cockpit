# DE backend image. Build context: repository root
#   docker build -f services/de-backend/Dockerfile .
# Yarn is the release pinned in the repository (.yarn/releases), as in MRE.

FROM node:24-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS build
WORKDIR /app
COPY package.json yarn.lock .yarnrc.yml tsconfig.base.json ./
COPY .yarn/releases .yarn/releases
COPY .yarn/plugins .yarn/plugins
# Every workspace manifest of the root's `workspaces`: without one, yarn would want to change yarn.lock and --immutable
# fails. The cockpit's manifest only; its sources are not part of this image.
COPY services/de-backend/package.json services/de-backend/
COPY webapps/cockpit/package.json webapps/cockpit/
RUN node .yarn/releases/yarn-3.3.0.cjs install --immutable
COPY services/de-backend services/de-backend
RUN node .yarn/releases/yarn-3.3.0.cjs workspace @vermieter-cockpit/de-backend build

FROM node:24-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package.json yarn.lock .yarnrc.yml ./
COPY .yarn/releases .yarn/releases
COPY .yarn/plugins .yarn/plugins
COPY services/de-backend/package.json services/de-backend/
COPY webapps/cockpit/package.json webapps/cockpit/
RUN node .yarn/releases/yarn-3.3.0.cjs workspaces focus @vermieter-cockpit/de-backend --production \
  && node .yarn/releases/yarn-3.3.0.cjs cache clean --all
# The runtime needs node and the repository's own Yarn release only. The package managers the base image ships (npm with
# its bundled dependencies, corepack, Yarn 1) are never used at runtime; removed so the image carries no code it does not run.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn-v* \
  /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg
COPY --from=build /app/services/de-backend/dist services/de-backend/dist
WORKDIR /app/services/de-backend
USER node
EXPOSE 8090
HEALTHCHECK --interval=5s --timeout=3s --retries=20 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 8090) + '/health/ready').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "dist/main.js"]
