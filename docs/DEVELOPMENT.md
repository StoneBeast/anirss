# 开发与打包参考

> 面向开发者与打包维护者。日常使用请看 [README](../README.md)。

## 环境

源码、FPK、Docker 的正式运行入口使用 Node.js 24（fnOS 依赖 `nodejs_v24`），构建需要 Python 3.12+（自动选择 `python3` / `python`，可指定 `ANIRSS_PYTHON`），浏览器验收另需 Chrome。保留根 `engines.node>=18`、Node18 类型及 Node20/24 共享单元声明，完整 Vue/Fastify 2.x 运行与构建仍使用 Node24。

下文命令默认在仓库根目录执行，Shell 示例使用 Bash。安装前按[开发约定](../AGENTS.md#环境与数据)检查根目录和 `web` 的依赖联接。独立克隆且未使用外部联接时执行：

```bash
npm ci
npm ci --prefix web
npm run build:runtime
```

启动入口与数据目录见[本机源码运行](../README.md#本机源码运行)。组装目录无需安装 npm 依赖。演示与模拟服务仅供开发使用，不随包配送。

## 架构与扩展

- 后端模块职责、TypeScript 生成规则与接口契约见[共享后端](SERVER-GUIDE.md)。上传字幕、巡检与手工入库共用 [hardlink.ts](../server/src/hardlink.ts) 的计划函数。
- 正式版与 Next 共用 [Vue 前端](../web/README.md)，`app/www` 是组装时生成的 Vite 产物。
- 新页面遵循[前端约定](../web/AGENTS.md)，复用主题与表单交互。新增工作流按业务模块分层，保持 API 和持久化兼容并补对应回归。

## 测试

### 一条命令

| 命令（根目录） | 覆盖 |
| --- | --- |
| `npm test` | 共享单元 + 正式运行目录构建 + 真实业务 smoke/perf |
| `npm run verify` | 上述 + 部署矩阵 |
| `npm run verify:all` | 上述 + 同一已构建运行目录的完整 Chrome（内部调用 `npm --prefix web run test:built`） |
| `npm run lint` | TS 生成一致性、ESLint、Stylelint |
| `npm run build:runtime && npm run test:runtime` | 真实运行目录 smoke/perf |
| `npm run test:ui` / `npm --prefix web test` | 单独构建正式运行目录并执行完整 Chrome |

可单跑 `node dev/unit.js`、`node dev/smoke.js`、`node dev/perf-check.js`（后两者先构建 runtime）和 `node dev/deploy-test.js`。正式/Next FPK 以 `--entry <解包目录/server/index.js>` 验证实际 Fastify，再运行同一 Chrome；随机回环端口、独占数据目录，`ANIRSS_SMOKE_DATA`/`ANIRSS_PERF_DATA` 仅作为测试父目录，不清空父目录。

CI 各自在 Node20/24 运行共享单元，仅 Node24 执行真实源码 smoke/perf；正式与 Next 各自完整验收。选择 package 的 UI context 仅复用同次实际 FPK 的完整 Chrome 报告与日志（当前 commit/身份/版本/SHA/manifest/成功标记缺一即失败），否则选中 UI/quick 时独立源码回归。Docker 要求选中且成功的 package。Release 只读 ui 完成正式候选全验收，fpk 仍同时依赖 test/ui 并独立核对同次候选及最终拷贝。重试仅覆盖同 run 独占工件；CI 正式包/报告留存 7 天，Release 候选/最终包 30 天。

### 部署矩阵：`node dev/deploy-test.js`

| 形态 | 实际入口与验证 |
| --- | --- |
| `release` | 真实运行目录 + `start.sh`/`start.cmd`，重启 `node .`；未构建不得回退 |
| `docker` | 模拟 Docker 运行层 app/server、app/www、package.json；节点入口与镜像 ENV，不等同真实容器 |
| `fpk` | 低层 FPK 真打包解包后 `server/index.js`；POSIX 还验 `cmd/main start\|status\|stop` |
| `migration` | 旧 `QBRSS_DATA` 目录，正式源码入口验证迁移及加密 |

前三种形态核验健康身份/端口、首页、静态 gzip/ETag/304、网关/鉴权、旧页不配送、数据目录及写盘、退出/重启后配置与会话、安装目录零写入。`migration` 单独验证旧配置生效、明文凭据转为密文和密钥生成。CI Docker 另做实际 `docker run`、健康与 /data 持久化、源码 Dockerfile 构建与验收 FPK 逐文件对照。

```bash
node dev/deploy-test.js
node dev/deploy-test.js --modes release,docker
node dev/deploy-test.js --modes fpk --keep
ANIRSS_PYTHON=python3 node dev/deploy-test.js
```

模拟矩阵无法覆盖飞牛授权、真实 qBittorrent、NAS 权限、磁盘硬链接限制和反向代理。

### 浏览器交互：`npm run test:ui`

`web/test.mjs` 自动启动模拟 qB/RSS/代理及真实 Vue/Fastify，随机回环端口和独占数据、固定管理员账号 `admin` 和随机密码，覆盖业务交互、鉴权、历史、弹层、轮询、主题、移动端；退出清理，不需要停既有实例。

```bash
npm run test:ui
# 或 npm --prefix web test；可选日志与失败截图：
ANIRSS_UI_RESULTS="$PWD/dist/ui-results" npm run test:ui
```

CI 将浏览器测试结果、耗时、日志及失败截图保存到 `ui-results`。

### 性能要点

- **配置写盘合并**：下载循环 / 后台巡检这类连续变更走 `store.scheduleSave()`（200ms 合并一次），用户主动改配置仍走 `save()` 同步落盘；进程退出（含 SIGTERM 与 exit 兜底）时会 flush 排队的写入。
- **静态资源**：内存缓存 + ETag/304 + gzip，浏览器重复加载页面只走 304。
- **/api/state**：前端每 12 秒轮询，带 ETag；数据没变（`store.rev` + 检查队列指纹）返回 304，跳过全量重建与序列化；响应按需 gzip。
- **出站连接复用**：qBittorrent API 与 RSS 抓取使用 [keep-alive 连接池](../server/src/agents.ts)，减少 TCP/TLS 握手。
- **解析缓存**：RSS 标签正则按标签名编译一次复用；集数识别 `guessEpisode` 按标题缓存。
- **站点搜索**：排查延迟时，分别检查站点并发限制、请求超时、阶段预算、两段式返回和抓取复用。

### 演示数据与自定义站点

```bash
# 演示数据（假 qB、假 RSS、4 个追番、4 条补番、5 个预设）
node dev/demo.js
# 另开终端（ANIRSS_DEV_ALLOW_CUSTOM_BASES=1 保留演示配置里指向本机假 RSS 的自定义站点）：
ANIRSS_DEV_ALLOW_CUSTOM_BASES=1 ANIRSS_DATA=../work/anirss-demo-data ANIRSS_PORT=8777 node app/server/index.js
```

> 站点已内置（蜜柑计划 https://mikanime.tv / 蜜柑计划(境外) https://mikanani.me）。生产模式下，「站点与媒体库」只读展示内置站点，`/api/bases` 的增删改返回 403，旧配置里的追番按主机名迁移到对应站点。`ANIRSS_DEV_ALLOW_CUSTOM_BASES=1` 用于在 dev/smoke/demo 中保留配置文件里的自定义站点。
>
> `node dev/smoke.js` 会额外起一个**不带该开关**的隔离实例（随机回环端口、独占烟测临时数据子目录），覆盖生产模式下的站点替换、403、导入后内存/磁盘一致和导出不含站点。

### 打包 fnOS FPK

2.x 正式 FPK 使用 Vue/Fastify 组装流程。先按[环境](#环境)安装依赖，并在 `dist/baseline` 准备可信的 1.16.2 源码树，供升级与回滚测试使用。以下命令从仓库根目录运行，使用隔离数据，禁止指向生产配置。

```bash
VERSION=$(node -p "require('./package.json').version")
npm --prefix web run build:stable -- --version "$VERSION" --previous-server ../dist/baseline/app/server/index.js
```

`--previous-server` 相对于 `web` 解析。发布工作流固定检出 1.16.2 到 `dist/baseline`，镜像复用验收通过的 FPK 中的 `server` 和 `www`。完整构建会组装业务代码、依赖、第三方许可与前端资源，解包验证业务、性能和浏览器交互后才输出 FPK。不要直接对源码树运行 `fnpack` 或低层打包器。

低层 `dev/build-fpk.py` 只用于对已通过组装的运行目录生成 `app.tgz` 与完整外层结构（权限、checksum 都按同一套 fnOS 约定），不替代完整发布验收。例如在已构建正式运行目录的条件下做结构检查：

```bash
VERSION=$(node -p "require('./package.json').version")
python dev/build-fpk.py --root dist/source-runtime --expect-version "$VERSION" -o "$PWD/dist/local-structure-test.fpk"
```

构建完会自检结构、权限、`manifest.checksum` 与文件清单，任何一项不对就非零退出。

### 本地装机测试：别动仓库里的版本号

fnOS 只允许安装版本号高于已装版本的 FPK，所以反复真机测试时不能一直用 `manifest` 里的正式版本号，但也不该为了测试去改仓库（版本号改动会跟着 PR 进 `main`）。做法是：**dev 的差异只写进打包产物**。

#### 2.x 推荐：构建独立 Next 测试包，与正式版共存

```bash
npm --prefix web run build:next -- --version 2.0.103
# 如已保留可信旧测试包，可同时执行隔离升级验证
npm --prefix web run build:next -- --version 2.0.103 --upgrade-from ../dist/anirss-next-2.0.102.fpk
# 独立身份：appname=anirss-next 端口=18183 入口=anirss-next.main
```

上面的版本号仅为示例，请选一个高于目标测试环境中已装 Next 版本、且未被现有 FPK 文件占用的版本。Next 高层构建器同时更换运行时身份、会话 Cookie 与迁移行为，而不只是改包外层文件：

| 位置 | 改什么 |
| --- | --- |
| `manifest` | `appname=anirss-next`、独立名称、端口 18183、桌面入口 |
| `app/ui/config`、`config/privilege` | 独立桌面配置及运行用户/组 |
| 后端/鉴权 | `anirss-next` 运行身份、`anirss_next_sid` Cookie、独立数据目录，不自动迁移正式版/旧 QBRSS 数据 |

好处是两边**互不覆盖**：正式版照常升级，Next 测试包只与它自己的版本比较，数据目录由 fnOS 按 appname 隔离（`/var/apps/anirss-next/var` 与 `/var/apps/anirss/var`）。注意：

- Next 应用是另一个运行用户，需要在它的「应用设置 → 访问权限」里重新授权 qB 下载目录与硬链接目标目录；
- 各实例独立存储配置。开发测试使用模拟 RSS 和下载器，避免导入生产任务。
- 装机、覆盖升级或卸载前确认目标确为独立测试实例。不要为了验证而卸载正式版或正在使用的同 ID Next；实际卸载/升级不是解包回归的替代，需单独授权及备份。

不要将正式包重新标记成 Next，也不要使用同一应用身份安装高版本测试包。`-dev` 后缀不能保证版本隔离，可能妨碍正式版升级或回退。测试包不提交、不发布。

## 发版流程

`main` 是受保护分支。功能变更先通过 PR 合入，功能 PR 不改版本号。另从最新 `main` 创建 `release/x.y.z` 分支，单独提交版本、更新说明及必要的同步文件。以下 Bash 变量仅作示例，请按实际目标版本替换。

```bash
VERSION=2.0.1
git switch main
git pull --ff-only
git switch -c "release/$VERSION"
```

| 核对位置 | 操作 |
| --- | --- |
| `manifest`、`package.json`、`package-lock.json` | 同步正式版本、锁文件顶层与根包版本，在 manifest 的 changelog 前插新说明。避免无关依赖变动。 |
| `server/src/util.ts` | 更新 `APP_VERSION`，运行 `npm run build:server`，检查对应的 `app/server/util.js`。 |
| `dev/build-next.py`、`web/test.mjs` | 核对 Next 内嵌 `APP_VERSION` 与浏览器断言是否一致，勿将独立包升级序号当成应用版本。 |
| `web/test-fastify.mjs`、`web/test.mjs` | 检查模拟新版本、发布链接及更新提醒断言，确保模拟版本仍高于被测版本。 |
| README、文档 | 核对版本徽章、包名和安装示例。 |

完成测试与差异检查后，按授权提交、推送并发起发版 PR。合并后核对 `main` 上的发版提交，只有获得发布授权后才能在该提交打标签并推送。请在当前终端设置发版版本号 `VERSION` 和已核对的完整提交号 `RELEASE_SHA`。

```bash
git switch main
git pull --ff-only
: "${VERSION:?请先设置正式版本号}" "${RELEASE_SHA:?请先设置发版提交号}"
git tag -a "v$VERSION" "$RELEASE_SHA" -m "AniRSS $VERSION" &&
  git push origin "refs/tags/v$VERSION"
```

[Release 工作流](../.github/workflows/release.yml) 使用[正式 FPK 构建流程](#打包-fnos-fpk)验收同次候选包。推送版本标签会发布 FPK、校验和及镜像。手动运行默认只保留构建工件，显式选择 `push_image` 才会推送镜像。

### 发布注意

> ⚠️ `manifest` 里**不要**再写 `disable_authorization_path = true`。这一行会隐藏 fnOS「应用设置 → 访问权限」，而补番硬链接需要用户在那里授权 qB 下载目录与目标目录（应用以独立用户 `anirss` 运行，未授权时读不到文件）。`config/resource` 的 `data-share` 保持为空即可，用户通过「访问权限 → 添加」自行授权任意目录。

## 代码风格（Lint）

风格用 ESLint（JS）+ Stylelint（CSS）固化成规则，改完代码跑一遍再提交：

```bash
npm run lint        # 检查
npm run lint:fix    # 自动修复大部分问题
```

- 配置在 `eslint.config.js` / `stylelint.config.js`（平面配置），规则按仓库现状实测选定，不是预设模板
- JS 基线：2 空格缩进、单引号、始终分号、多行尾逗号、`const` 优先、模板字面量；CSS：属性选择器双引号、`rgb()` 逗号记法、keyframes kebab-case
- 环境分工：`app/server` 与 `dev/` 走 Node 全局，`web/src/shared` 的 ES Modules 走浏览器全局
- CI 同样跑 `npm run lint`（Node 24），风格问题在合并前就被拦下
- 运行时环境与 CI 矩阵见本页「环境」和「测试」。

## 目录结构

```text
anirss/
├── app/
│   ├── server/         # 由 server/src 生成的 CommonJS 文件
│   └── ui/             # fnOS 桌面入口配置与图标
├── server/             # 共享 TypeScript 模块与 Fastify API
├── web/                # 正式版与 Next 共用 Vue 前端、共享资源、浏览器回归
├── cmd/                # fnOS 生命周期脚本
├── config/             # fnOS privilege / resource
├── wizard/             # 卸载向导
├── docs/               # 截图与开发文档
├── dev/                # 单元、烟测、性能、部署、旧版本对照、模拟服务及打包脚本
├── manifest            # fnOS 应用元数据
├── ICON.PNG            # 64×64
├── ICON_256.PNG        # 256×256
├── start.cmd / start.sh
├── package.json
├── LICENSE
└── README.md
```

## 后端接口

路由见 [Fastify 注册入口](../server/pilot/api.ts)。接口模型、OpenAPI 生成和前端类型同步步骤见[API 契约](SERVER-GUIDE.md#api-契约)。

除 `/api/health` 与鉴权入口外，管理员会话及同源 CSRF 保护仍保留，目前没有独立 API Token；独立端口 `18181` 为明文 HTTP，切勿直接暴露公网。

## 限制

- 仅支持单管理员账号，不做多用户隔离。
- 追番列表由 AniRSS 管理，不同步至 qBittorrent 自带的 RSS 订阅。停服期间不检查 RSS，重启后由调度器恢复。
- 追番按标题筛选，不解析简介、字幕组字段或集数范围。站点范围见[站点搜索](USAGE.md#站点搜索)。
- 预设保留绝对根目录与相对存放布局。追番提交时解析预设，补番提交时固化入库布局与目标目录。详见[媒体库目录模板](USAGE.md#媒体库目录模板)。
- 补番记录不保存 `.torrent` 文件本体，重新提交时需再次上传种子文件。自动入库、手工整理及路径限制见[补番硬链接](USAGE.md#补番硬链接)和[管理媒体库](USAGE.md#管理媒体库)。
- 正式组装运行依赖 Node.js 24 或更新版本与 qBittorrent WebAPI v2（qBittorrent 4.x / 5.x）。
