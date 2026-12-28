# AniRSS · 追番台 —— 从源码构建与正式 FPK 相同的 Vue + Fastify 运行目录。
FROM node:24-alpine AS build

RUN apk add --no-cache python3
WORKDIR /build
COPY package.json package-lock.json ./
COPY web/package.json web/package-lock.json ./web/
RUN npm ci && npm ci --prefix web
COPY . .
RUN npm --prefix web run build:stable:web \
    && python3 -X utf8 dev/build-next.py --source-runtime dist/source-runtime

# BEGIN ANIRSS RUNTIME
FROM node:24-alpine

LABEL org.opencontainers.image.title="AniRSS" \
      org.opencontainers.image.description="Self-hosted RSS anime tracker that filters releases and pushes them to qBittorrent" \
      org.opencontainers.image.source="https://github.com/StoneBeast/anirss" \
      org.opencontainers.image.licenses="MIT"

# tzdata：让 TZ 生效（页面与日志时间）。node:24-alpine 已带 uid/gid 1000 的 node 用户，直接复用。
RUN apk add --no-cache tzdata

WORKDIR /app

# 只复制与 FPK 相同的服务端和前端资源，不保留构建依赖或源文件。
COPY --from=build --chown=node:node /build/dist/source-runtime/app/server ./app/server
COPY --from=build --chown=node:node /build/dist/source-runtime/app/www ./app/www
COPY --from=build --chown=node:node /build/package.json ./
RUN test -f app/server/api.bundle.js && test ! -e app/server/native-api.js

# 默认数据目录（config.json 等），可用 ANIRSS_DATA 覆盖
RUN mkdir -p /data && chown node:node /data
RUN chmod 0755 /app/app/server/cli.js && ln -s /app/app/server/cli.js /usr/local/bin/anirss

# 应用在非 fnOS 环境下默认监听 127.0.0.1，容器内必须显式改成 0.0.0.0
ENV NODE_ENV=production \
    ANIRSS_HOST=0.0.0.0 \
    ANIRSS_PORT=8777 \
    ANIRSS_DATA=/data \
    ANIRSS_PASSWORD_SOCKET=/tmp/anirss-admin/control.sock \
    TZ=Asia/Shanghai

VOLUME ["/data"]
EXPOSE 8777

USER node

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${ANIRSS_PORT}/api/health" >/dev/null 2>&1 || exit 1

# 应用自身处理 SIGTERM/SIGINT 并 flush 配置，可直接作为 PID 1
CMD ["node", "app/server/index.js"]
