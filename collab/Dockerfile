FROM node:22-bookworm-slim
WORKDIR /collab
COPY package.json pnpm-lock.yaml ./
RUN npm install --global pnpm@12.23.0 && pnpm install --prod --frozen-lockfile
COPY server.mjs .
EXPOSE 3101
CMD ["node", "server.mjs"]
