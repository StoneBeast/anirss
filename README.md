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
- **外挂字幕库**：上传字幕、字体或 zip、7z、tar、tar.gz 压缩包，也可从直链抓取。支持字幕后缀、集数配对和自动重命名，详见[外挂字幕](docs/USAGE.md#外挂字幕)。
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

- **运行前提**：需要已部署并开启 WebUI 的 **qBittorrent**；当前 2.x 本机源码运行使用 **Node.js 24**、构建需要 **Python 3.12+**（fnOS 由应用中心自动安装 `nodejs_v24`，Docker 镜像已内置运行环境）。1.x 历史版本的运行要求见其对应版本说明。
- **下载器范围**：目前仅支持 qBittorrent（暂不支持 Transmission、Aria2 等其他下载器），已使用 5.1.4、5.2.3 和 5.3.1 验证 WebUI 登录、会话重连与种子提交。
- **站点搜索范围**：内置站点搜索仅支持蜜柑计划（`mikanime.tv` / `mikanani.me`）；其他 RSS / Atom 源可手动切换「完整 URL」直接订阅。
- **硬链接与安全边界**：硬链接要求下载目录与媒体库位于同一文件系统（不支持跨盘或 SMB/CIFS 挂载）；应用**强制开启访问鉴权**，初次部署需设定管理员密码，如需公网访问请配合反向代理启用 HTTPS。

## 安装

### fnOS

在应用中心开启「手动安装」，选 `anirss-X.Y.Z.fpk`（依赖 `nodejs_v24`，应用中心会处理）。装好后点桌面图标，浏览器会打开 `http://<NAS-IP>:18181/`。

发布包在 [Releases](https://github.com/StoneBeast/anirss/releases)，数据存放在 `$TRIM_PKGVAR`。

### 从 1.16.2 升级

正式版 2.0.0 的飞牛安装包沿用 `anirss`、原端口和应用数据目录。先停用应用并备份完整数据目录，再使用正式版 FPK 覆盖升级。不要卸载并删除数据。Docker 用户保留原来的 `/data` 挂载。回退时使用旧版本和升级前的完整备份。独立的 AniRSS Next 数据不会自动导入。

### 本机源码运行

在独立目录中克隆 `next` 分支，按[环境要求](docs/DEVELOPMENT.md#环境)准备 Node.js 24 和 Python 3.12+。已发布的 v2.0.0 源码压缩包使用旧入口，部署该版本请使用正式 FPK 或发布镜像。

```bash
git clone --branch next https://github.com/StoneBeast/anirss.git && cd anirss
npm ci
npm ci --prefix web
npm run build:runtime

# Windows：双击 start.cmd，或
npm start

# Linux / macOS
bash start.sh
```

默认仅监听 `127.0.0.1:8777`，打开 <http://127.0.0.1:8777>。端口、监听地址和数据目录可以分别用 `ANIRSS_PORT`、`ANIRSS_HOST`、`ANIRSS_DATA` 改。
默认数据仍位于仓库根目录下的 `data/`。更新代码后先停止已有源码实例，再重新执行 `npm run build:runtime`。`dist/source-runtime` 是可替换的构建输出，请将 `ANIRSS_DATA` 或任何其他自定义业务数据目录放在它之外，不要在其中保存个人数据。
`node app/server/index.js` 和 `node .` 也启动同一构建结果。缺少运行文件时，启动器会提示先构建。

### Docker

镜像同时发布在 Docker Hub 与 GHCR，`linux/amd64`、`linux/arm64` 都有：

| 仓库 | 镜像 |
| --- | --- |
| Docker Hub | `stonebeast/anirss` |
| GHCR | `ghcr.io/stonebeast/anirss` |

`:latest` 跟随最新正式版，也可以固定版本（如 `2.0.0`）。

源码多阶段镜像与正式 FPK 共用 Vue/Fastify 运行目录。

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

使用补番硬链接、字幕入库或本地媒体整理前，先核对[目录映射和权限](docs/USAGE.md#5-目录映射除了-data-还要挂什么)。另见[连接 qBittorrent](docs/USAGE.md#6-连接-qbittorrent)、[备份与升级](docs/USAGE.md#7-权限备份与升级)和[自建镜像](docs/USAGE.md#8-自己构建)。

## 使用

1. 首次部署时设置管理员用户名和至少 8 位密码，生成并妥善保存一次性恢复码。已有账号的实例升级后继续使用原账号。
2. 在「设置」填写 qBittorrent WebUI 地址和账号，点击「保存设置」，再点击「测试连接」。详见[下载器连接验证](docs/USAGE.md#下载器连接验证)。
3. 在「站点与媒体库」设置预设；通过 [站点搜索](docs/USAGE.md#站点搜索) 或 [新增追番](docs/USAGE.md#新增追番) 配置 RSS、正则和检查间隔。
4. 启用后自动检查。首次成功检查只记录已有条目；如需下载历史匹配项，点击追番卡片的「补下现有」。也可在预览抽屉逐条下载、跳过或恢复。

磁力/种子补番、自动入库、字幕库、媒体整理及详细故障处理见 [使用说明](docs/USAGE.md)。

## 数据与安全

- 配置与持久化会话存放在 `$TRIM_PKGVAR`（fnOS）、`$ANIRSS_DATA`（本机）或 `/data`（Docker）；`config.json` 与 `sessions.json` 权限为 `0600`，管理员密码使用带独立随机盐的 scrypt 哈希。
- 公网访问前完成管理员初始化并配置 HTTPS 反向代理。忘记密码时优先使用一次性恢复码，其他重置方式及会话规则见[安全与账号恢复](docs/USAGE.md#安全忘记密码与反向代理)。
- qBittorrent 与代理密码使用 AES-256-GCM 加密。备份数据目录时单独保管密钥，导出的 JSON 不包含连接密码、鉴权配置或会话。详见[配置备份与导入](docs/USAGE.md#配置备份与导入)。

## 开发

按[本机源码运行](#本机源码运行)准备环境，浏览器回归另需 Chrome。

- [开发、测试与打包](docs/DEVELOPMENT.md)
- [前端本地开发](web/README.md)
- [仓库开发约定](AGENTS.md)

## 问题反馈与贡献

- 遇到问题或有功能建议，请在 [GitHub Issues](https://github.com/StoneBeast/anirss/issues) 提交，附带运行形态（fnOS / Docker / 本机）、版本号与相关日志。
- 提交代码变更前运行 `npm run lint` 和 `npm run verify`。涉及界面时用 `npm run verify:all` 代替 `npm run verify`，其中已包含部署矩阵和完整浏览器回归。

## License

[MIT](LICENSE)
