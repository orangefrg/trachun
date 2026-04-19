FROM node:20-bookworm-slim AS build
WORKDIR /repo
COPY package.json ./
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY packages/shared/tsconfig.json packages/shared/tsconfig.json
COPY packages/shared/src packages/shared/src
COPY apps/web apps/web
RUN npm install --workspaces --include-workspace-root
RUN npm run build -w @trachun/web

FROM node:20-bookworm-slim AS runner
WORKDIR /repo
ENV NODE_ENV=production
COPY --from=build /repo/package.json ./
COPY --from=build /repo/node_modules ./node_modules
COPY --from=build /repo/apps/web ./apps/web
COPY --from=build /repo/packages/shared ./packages/shared
EXPOSE 3000
CMD ["npm", "run", "start", "-w", "@trachun/web"]
