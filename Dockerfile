FROM node:26-bookworm-slim AS snapshot
WORKDIR /app
COPY data ./data
COPY scripts/site-context.js ./site-context.mjs
RUN node site-context.mjs && rm data/nearby.json.gz data/nearby-extra.json.gz

FROM node:26-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html ./
COPY src ./src
COPY shared ./shared
COPY public ./public
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:26-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=7860
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
COPY server ./server
COPY shared ./shared
COPY public/data ./public/data
COPY --from=snapshot /app/data ./data
COPY gis ./gis
USER node
EXPOSE 7860
CMD ["node", "server/app.js"]
