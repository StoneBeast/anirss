# AniRSS · 追番台

AniRSS 是一个自托管的 RSS 追番与番剧媒体库整理工具。它内置蜜柑计划站点搜索与正则筛选，自动将新剧集提交给 qBittorrent 下载，并提供磁力/种子补番、外挂字幕库、硬链接自动入库与独立的本地媒体库整理。

![version](https://img.shields.io/badge/version-2.0.0-2f81f7)
![node](https://img.shields.io/badge/node-%E2%89%A518-3c873a)
![runtime](https://img.shields.io/badge/packaged%20Node.js-24-brightgreen)
![platform](https://img.shields.io/badge/platform-fnOS%20%7C%20Linux%20%7C%20Windows%20%7C%20macOS-6f42c1)
![license](https://img.shields.io/badge/license-MIT-blue)

[功能](#功能) · [界面预览](#界面预览) · [前置条件与限制](#前置条件与限制) · [安装](#安装) · [使用](#使用) · [数据与安全](#数据与安全) · [开发](#开发) · [问题反馈与贡献](#问题反馈与贡献)

![总览](docs/overview.png)

## 功能

- **自动追番与逐条控制**：定时抓取 RSS / Atom，按包含、排除正则筛选并自动提交新条目；预览抽屉内可逐条下载、跳过此条、恢复下载或重新下载，也支持补下现有匹配
- **站点搜索**：内置蜜柑计划（境内 / 境外）站点，两段式快速返回搜索结果，展示发布组真实集数、单集体积范围与合集合计大小，选中后自动填好追番地址
- **补番与硬链接入库**：支持磁力链接或 `.torrent` 批量/单次下载，独立设置下载目录与入库预设（可逐条指定季号）；下载完成后自动挑出正片和字幕按季平铺硬链接到媒体库，支持集数偏移与按集数重命名，源文件继续做种
- **外挂字幕库**：批量上传字幕/字体文件或 zip / tar / tar.gz 压缩包（兼容 GBK 中文文件名），也支持贴直链自动抓取，按集数配对并随剧集自动重命名
- **管理媒体库**：独立的本地整理页，支持无下载器直接扫描本地目录硬链接入库、导入外挂字幕，以及按集数或正则表达式（实时预览 + 捕获组）批量重命名
- **统一媒体库预设**：在「站点与媒体库」维护根目录与存放布局（如 `${series}/Season ${season}`），追番、补番与本地整理共用，支持设置默认下载目录与 fnOS 授权目录浏览
- **管理员访问控制**：支持持久化会话、可选的 IP / 网段免密白名单、一次性恢复码和 Docker 容器终端密码重置
- **界面与体验**：支持**漫画 / 经典**双界面风格与浅色 / 深色主题独立切换，追番支持列表与封面两种视图；支持 HTTP / SOCKS5 网络代理及[配置导入导出](docs/USAGE.md#配置备份与导入)（不含连接密码）

## 界面预览

| 追番（封面视图） | 预览抽屉与逐条控制 |
| --- | --- |
| ![追番封面视图](docs/sub-grid.png) | ![预览抽屉](docs/drawer.png) |
| **站点搜索** | **补番与自动入库** |
| ![站点搜索](docs/search.png) | ![补番](docs/extras.png) |
| **管理媒体库** | **漫画深色主题** |
| ![管理媒体库](docs/media-library.png) | ![漫画深色](docs/overview-dark.png) |

<details>
<summary>查看经典界面风格</summary>

![经典风格总览](docs/overview-classic.png)

</details>

## 前置条件与限制

- **运行前提**：需要已部署并开启 WebUI 的 **qBittorrent**；本机运行需 **Node.js ≥ 18**（fnOS 由应用中心自动安装 `nodejs_v24`，Docker 镜像已内置运行环境）。
- **下载器范围**：目前仅支持 qBittorrent（暂不支持 Transmission、Aria2 等其他下载器），已使用 5.1.4、5.2.3 和 5.3.1 验证 WebUI 登录、会话重连与种子提交。
- **站点搜索范围**：内置站点搜索仅支持蜜柑计划（`mikanime.tv` / `mikanani.me`）；其他 RSS / Atom 源可手动切换「完整 URL」直接订阅。
- **硬链接与安全边界**：硬链接要求下载目录与媒体库位于同一文件系统（不支持跨盘或 SMB/CIFS 挂载）；应用**强制开启访问鉴权**，初次部署需设定管理员密码，如需公网访问请配合反向代理启用 HTTPS。

## 安装

### fnOS

在应用中心开启「手动安装」，选 `anirss-X.Y.Z.fpk`（依赖 `nodejs_v24`，应用中心会处理）。装好后点桌面图标，浏览器会打开 `http://<NAS-IP>:18181/`。

发布包在 [Releases](https://github.com/StoneBeast/anirss/releases)，数据存放在 `$TRIM_PKGVAR`。

### 从 1.16.2 升级

正式版 2.0.0 的飞牛安装包沿用 `anirss`、原端口和应用数据目录。先停用应用并备份完整数据目录，再使用正式版 FPK 覆盖升级。不要卸载并删除数据。Docker 用户保留原来的 `/data` 挂载。回退时使用旧版本和升级前的完整备份。独立的 AniRSS Next 数据不会自动导入。

### 本机运行（旧界面源码入口）

以下命令运行仓库中的兼容入口。使用新版界面请选择正式版 FPK 或发布镜像。

需要 Node.js 18 或更新版本。可以克隆仓库并切到 `v2.0.0`，也可以从 [Releases](https://github.com/StoneBeast/anirss/releases) 下载该版本的 Source code 压缩包并解压。

```bash
git clone --branch v2.0.0 https://github.com/StoneBeast/anirss.git && cd anirss

# Windows：双击 start.cmd，或
node app/server/index.js

# Linux / macOS
bash start.sh
```

默认打开 <http://127.0.0.1:8777>。端口、监听地址和数据目录可以分别用 `ANIRSS_PORT`、`ANIRSS_HOST`、`ANIRSS_DATA` 改。

### Docker

镜像同时发布在 Docker Hub 与 GHCR，`linux/amd64`、`linux/arm64` 都有：

| 仓库 | 镜像 |
| --- | --- |
| Docker Hub | `stonebeast/anirss` |
| GHCR | `ghcr.io/stonebeast/anirss` |

`:latest` 跟随最新正式版，也可以固定版本（如 `2.0.0`）。

#### 1. 准备数据目录

```bash
# compose 用仓库根目录的 ./data；手动 run 也可以换成 /vol1/1000/docker/anirss/data
mkdir -p ./data
sudo chown -R 1000:1000 ./data   # 镜像内以 node（uid/gid 1000）运行
```

#### 2. 拉取镜像

```bash
docker pull stonebeast/anirss:latest
# 固定版本：
docker pull stonebeast/anirss:2.0.0
```

#### 3. 运行

只追番、不用硬链接和字幕入库时，挂一个数据卷就够：

```bash
docker run -d --name anirss \
  --restart unless-stopped \
  -p 8777:8777 \
  -e TZ=Asia/Shanghai \
  -v "$PWD/data:/data" \
  stonebeast/anirss:latest
```

打开 `http://<NAS-IP>:8777/`。

要用补番硬链接、字幕入库或管理媒体库，再把 qBittorrent 的下载目录和媒体库挂进来。**容器内路径必须和 qB 里看到的保存路径逐字符一致**（下面按 qB 用宿主机路径举例；qB 容器内是 `/downloads` 就把冒号右边换成 `/downloads`，详见第 5 节）：

```bash
docker run -d --name anirss \
  --restart unless-stopped \
  -p 8777:8777 \
  -e TZ=Asia/Shanghai \
  -v /vol1/1000/docker/anirss/data:/data \
  -v /vol1/1000/downloads:/vol1/1000/downloads:ro \
  -v /vol1/1000/media:/vol1/1000/media \
  --add-host=host.docker.internal:host-gateway \
  stonebeast/anirss:latest
```

- 下载目录挂 `:ro` 就够（硬链接只读源文件）；不确定或有权限报错时改成读写。
- `--add-host` 让容器里能用 `host.docker.internal` 访问宿主机上的 qB（Docker 20.10+）。
- 宿主机目录属主不是 1000 时，加 `--user "$(id -u):$(id -g)"`，或把这些目录 `chown` 给 1000。

#### 4. docker compose

仓库根目录的 [docker-compose.yml](docker-compose.yml) 默认只挂载 `./data:/data`（与上面的基础命令等价）；需要补番硬链接或连接宿主机 qB 时，取消文件内对应的卷挂载与 `extra_hosts` 注释即可（未克隆仓库可直接下载该文件）：

```bash
docker compose pull
docker compose up -d
docker compose logs -f anirss
docker compose down          # 停服务；./data 里的配置和历史保留
```

改完挂载 / 环境变量后重建，升级镜像也是同一条：

```bash
docker compose pull && docker compose up -d
```

<details>
<summary>展开 Docker 进阶配置：目录映射规则、连接 qBittorrent、权限备份与自行构建</summary>

#### 5. 目录映射：除了 `/data` 还要挂什么

| 容器内路径 | 宿主机路径（示例） | 权限 | 用途 |
| --- | --- | --- | --- |
| `/data` | `/vol1/1000/docker/anirss/data` | 读写 | `config.json`（连接、追番、媒体库预设、记录、日志）、`sessions.json`、`.secret.key`（未提供外部密钥时生成）和 `subtitles/<补番 id>/` 外挂字幕库 |
| qB 返回的 `savepath`（如 `/downloads`） | `/vol1/1000/downloads` | 只读即可 | 硬链接的源文件 |
| 你在 AniRSS 里填的硬链接目标（如 `/media`） | `/vol1/1000/media` | 读写 | 应用在这里建 `Season n`，创建硬链接 |

冒号右边到底写什么，取决于 qBittorrent 返回的路径：

- **qB 是宿主机进程 / fnOS 应用**：qB 返回的是宿主机路径，左右照抄，例如 `-v /vol1/1000/downloads:/vol1/1000/downloads:ro`。
- **qB 也是容器，内部路径是 `/downloads`**：AniRSS 也挂到 `/downloads`，例如 `-v /vol1/1000/downloads:/downloads:ro`；媒体库同理，挂到你在 AniRSS 里要填的那个路径。

一句话：`-v 宿主机路径:容器内路径`。下载目录的右边必须是 qB 返回的那个字符串；媒体库的右边则是你准备在 AniRSS 里填的路径。填错了应用就找不到文件。

三条硬性规则：

1. **下载目录和媒体库必须位于宿主机同一文件系统**（同一块盘 / 同一个 Docker 卷）。硬链接不能跨分区，跨了会报「跨文件系统无法硬链接」。
2. **AniRSS 容器里的下载路径，必须和 qBittorrent 看到的保存路径一致**。qB 把 savepath 原样交给应用，应用按这个字符串在自己容器里找文件。
3. 媒体库目录要对容器用户（默认 uid 1000）可写。宿主机目录请先自己 `mkdir`，否则 Docker 自动创建时属主是 root，容器里会写不进去。

权限上还有一个常见坑：Linux 默认开启 `fs.protected_hardlinks`，非文件属主想建硬链接，需要对源文件有写权限。最省事是让 qBittorrent 和 AniRSS 用同一个 PUID/PGID（常见 `1000:1000`）；两边用户不同时，把下载文件设成同组可写，或给 AniRSS 换成 qB 的 uid。媒体库也不要放在 SMB/CIFS 挂载上，这类文件系统通常不支持硬链接。

外挂字幕存在 `/data/subtitles`；它和媒体库不在同一分区时，字幕会退化成复制而不是硬链接（不报错，只是多占一份空间）。

#### 6. 连接 qBittorrent

容器里的 `127.0.0.1` 是容器自己，不是 NAS：

- qB 跑在宿主机：填 NAS 内网地址（如 `http://192.168.1.10:8080`），或加 `--add-host=host.docker.internal:host-gateway` 后填 `http://host.docker.internal:8080`。qB 的 WebUI 要监听 `0.0.0.0`，只听 `127.0.0.1` 时容器访问不到。
- qB 也是容器：两个容器放进同一个 Docker 网络，填容器名（如 `http://qbittorrent:8080`）。没有现成网络就先 `docker network create media`，然后给两个容器都加 `--network media`（compose 里用 `networks:`）。
- qB 的下载目录和 AniRSS 的媒体库预设都使用 **AniRSS 容器内可访问的目录**。下载目录还要和 qB 返回的 `savepath` 一致。

#### 7. 权限、备份与升级

- 镜像以 `node`（uid/gid 1000）运行；`/data`、媒体库等宿主机目录要给这个 uid 读写权限。
- 容器自带健康检查（`GET /api/health`），`docker ps` 里状态显示 `(healthy)` 即正常；`curl http://<NAS-IP>:8777/api/health` 也能直接看。
- 备份：停容器后备份 `data` 目录。使用本地 `.secret.key` 时，将它从数据归档中排除并单独备份。使用外部密钥时，单独备份对应的变量值或密钥文件。旧版备份可能仍含明文密码。
- 升级：`docker compose pull && docker compose up -d`（或 `docker rm -f anirss` 后重新 `docker run`）。`/data` 是 bind mount，删容器不丢数据。
- 卸载：`docker rm -f anirss` 只删容器，数据目录要自己删。

#### 8. 自己构建

```bash
git clone https://github.com/StoneBeast/anirss.git && cd anirss
docker build -t anirss:local .
docker run -d --name anirss -p 8777:8777 -v "$PWD/data:/data" anirss:local
```

镜像内的 `ANIRSS_HOST=0.0.0.0`、`ANIRSS_PORT=8777`、`ANIRSS_DATA=/data` 已经设好；只改宿主机端口时动 `-p` 左侧即可，右侧容器端口和 `ANIRSS_PORT` 要保持一致。

</details>

## 使用

1. 首次打开页面，设置管理员用户名和至少 8 位的密码，按提示生成并保存一次性恢复码。Docker 或自动化部署可在首次启动时通过 `ANIRSS_AUTH_USER` 和 `ANIRSS_AUTH_PASS` 预置账号。默认勾选「记住此设备」，会话最长保留 30 天，连续 7 天无操作则过期。
2. 在「设置」填写 qBittorrent 的 WebUI 地址和账号：正式版点击「保存并测试」，Next 的验证方式见[下载器连接验证](docs/USAGE.md#下载器连接验证)。「安全与访问控制」提供改密、免密白名单和可信反代设置；界面可在「漫画 / 经典」风格间切换，浅色与深色主题可在顶栏独立切换。
3. 在「站点与媒体库」查看内置站点（蜜柑计划 `https://mikanime.tv` 与蜜柑计划（境外） `https://mikanani.me`）并维护媒体库预设，可将常用预设设为默认下载目录。
4. 在「追番」点「搜索番剧」选定番剧与字幕组自动填表，或点「新增追番」选择内置站点并填写路径（也可切到「完整 URL」粘贴整条地址），按需配置包含 / 排除正则、媒体库预设和检查间隔。
5. 之后应用按间隔自动检查并提交。卡片上可暂停 / 启用、立即检查、编辑或「补下现有」；点开预览抽屉可查看每条 RSS 的匹配状态，并逐条「下载」「跳过此条」「恢复下载」或「重新下载」。

创建追番默认只记录现有条目、不补下历史；需要补下时可勾选「立即下载当前匹配的现有条目」，或在预览抽屉点「立即检查并下载」/ 卡片上点「补下现有」。在「补番」页点「新增补番」粘贴磁力链接或上传 `.torrent` 即可批量/单次下载并按需自动入库。

如需整理已有本地文件，可直接进入「管理媒体库」执行本地入库、导入字幕或批量重命名。媒体库预设、正则写法、硬链接与字幕整理、旧版升级和常见问题见 [docs/USAGE.md](docs/USAGE.md)。

## 数据与安全

- **数据存储与密码哈希**：配置与持久化会话存放在 `$TRIM_PKGVAR`（fnOS）、`$ANIRSS_DATA`（本机运行）或 `/data`（Docker），`config.json` 与 `sessions.json` 文件权限为 `0600`；管理员密码以带独立随机盐的 `scrypt` 哈希保存，不存明文。
- **强制访问鉴权**：首次部署或旧版升级后打开网页即可设定管理员密码（映射公网前建议先在内网完成初始化，或通过 `ANIRSS_AUTH_USER` / `ANIRSS_AUTH_PASS` 预置）。支持在「设置 → 安全与访问控制」修改密码、注销全部设备、配置指定 IP/CIDR 免密白名单与可信反代（`ANIRSS_TRUST_PROXIES`）。
- **一次性恢复码**：可在首次设密、改密后的提示中生成，也可在「设置 → 安全与访问控制」验证当前密码后生成。完整恢复码仅在生成时展示，设置页仅保留首尾各四位（例如 `1a2b************************9c0d`）。每个实例同时仅有一个生效恢复码，重新生成、修改密码或重置密码都会使旧码失效。
- **忘记密码**：在登录页点击「忘记密码？」并输入恢复码与新密码。手头没有恢复码时，可在 Docker 宿主机执行下方命令，于运行中的容器内按提示输入新密码；其他部署形态可停服后运行 `node app/server/index.js --reset-auth`。重置密码会吊销旧会话，同时保留全部追番、补番与媒体库数据。详见[使用说明](docs/USAGE.md#安全忘记密码与反向代理)。

  ```bash
  docker exec -it anirss anirss reset-password
  ```

- **公网反代与出站边界**：本机运行默认监听 `127.0.0.1`，fnOS 独立端口 `18181` 为 HTTP 入口；公网访问请经由反向代理启用 HTTPS，并建议对 `/api/cover/` 与 `/api/image` 禁用共享缓存。公网直连抓取会校验目标为公网地址。详情见 [docs/USAGE.md](docs/USAGE.md#安全忘记密码与反向代理)。
- **凭据静态加密与备份回滚**：落盘的 qBittorrent 与代理密码采用 AES-256-GCM 静态加密（旧版明文配置首次启动时自动原子迁移），加密密钥独立于管理员登录密码（`--reset-auth` 重置登录密码不影响凭据解密）。密钥按 `ANIRSS_SECRET_KEY` > `ANIRSS_SECRET_KEY_FILE` > 数据目录 `.secret.key` 的顺序读取；未配置外部密钥且现有配置不含密文时会自动创建 `.secret.key`（类 Unix 为 `0600`，Windows 为受限访问权限）。缺钥、错钥或密文损坏时服务会显式报错退出并保留原文件。整目录备份时请单独保管密钥；旧版备份可能仍含明文密码，如需回滚至不支持加密的旧版本，请保留升级前的明文备份，或使用「导出配置」/ 清空加密密码字段后重填。「导出配置」始终不会包含任何密码、鉴权配置或会话。

## 开发

开发 Next 请参阅[前端开发与测试包](web/README.md)、[迁移清单](docs/NEXT-TODO.md)和[功能对照表](docs/MIGRATION.md)。以下根目录命令用于共享后端与正式版：

```bash
npm run verify          # 单元 + 烟测 + 性能 + 部署矩阵（零 npm 依赖，真的打 FPK、解包、起服务）
npm run verify:all      # 再加浏览器交互（自动起演示实例与 headless Chrome）
npm install && npm run lint  # 代码风格检查（仅 lint 需要 devDependencies，Node ≥ 20.19）
node dev/demo.js        # 启动假 qB / 假 RSS 并生成演示配置（需按提示另起 app/server/index.js）
```

部署矩阵（覆盖 release / docker / FPK / 旧数据迁移）、打包流程、目录结构和后端接口清单见 [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)。

## 问题反馈与贡献

- 遇到问题或有功能建议，请在 [GitHub Issues](https://github.com/StoneBeast/anirss/issues) 提交，附带运行形态（fnOS / Docker / 本机）、版本号与相关日志。
- 欢迎提交 Pull Request：修改代码后请至少通过 `npm run verify`（涉及界面改动请额外运行 `npm run verify:all`），并确保符合 `npm run lint` 风格规范。

## License

[MIT](LICENSE)
