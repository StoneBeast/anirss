# 开发与打包参考

> 面向开发者与打包维护者。日常使用请看 [README](../README.md)。

## 环境

- Node.js 18+（fnOS 包依赖 `nodejs_v24`）
- 正式版与共享后端运行时零第三方 npm 依赖：`node app/server/index.js` 直接启动，无构建步骤
- 测试数据与模拟 qBittorrent / 模拟 RSS 均位于 `dev/`，不会打入发布包

Next 前端使用 Node 24，构建测试包还需 Python 3.12 与 Chrome，详见 [Next 前端开发与打包](../web/README.md)。修改共享后端前请先阅读 [共享后端约定](SERVER-GUIDE.md)。

## 架构与扩展

`app/server/index.js` 负责 HTTP 路由分发，`engine.js` 管理调度周期与共享依赖并编排追番和站点搜索，`extras.js` 负责补番提交、状态同步、外挂字幕与入库（复用共享的 `store.js` 和 qBittorrent 客户端），`rss.js` 处理 RSS/Atom 解析，`hardlink.js` 先生成文件计划再执行落盘操作。

正式版前端采用浏览器原生 ES Modules：`app/www/app.js` 管理路由、状态与交互，`extras-view.mjs` 根据传入数据与表单快照渲染补番页面，`ui.mjs` 提供图标、HTML 转义与格式化能力，后台轮询按记录 ID 原地更新 DOM。

- 扩展入库规则时，优先修改 `hardlink.js` 中的计划函数，使上传字幕、自动巡检与手动入库共用同一套配对与命名逻辑。
- 新增正式版页面时，将渲染逻辑拆分至对应页面模块，复用全局主题变量、表单样式与请求入口。补番页的添加表单与记录列表独立渲染，确保输入期间仍可刷新任务状态。
- 页面、弹层与交互控件共用 `style.css` 的动效时长与缓动变量；抽屉刷新复用原有外层节点，弹层关闭逻辑即时生效，退场动画由独立容器承载；新增动效须尊重系统的「减少动态效果」偏好。
- 新增完整工作流时，按功能拆出独立服务或页面模块后再接入既有调度或路由，保持 API 与持久化格式向后兼容，并补齐对应的单元、烟测或浏览器回归用例。

## 测试

### 一条命令

```bash
npm test            # 单元 + 烟测 + 性能，约 20s；改完逻辑先跑这个
npm run verify      # 再加部署矩阵（真的打 FPK、真的按部署形态起服务），CI 同款
npm run verify:all  # 再加浏览器交互（自动起演示实例 + headless Chrome）
npm run lint        # 代码风格
```

`verify` / `verify:all` 只是把下面这些脚本串起来，每一步都能单独跑、单独看日志：

```bash
node dev/unit.js        # 单元测试：RSS 2.0 / Atom、实体解码、正则、URL 拼接、infohash、集数识别、硬链接规划、导入导出
node dev/smoke.js       # 端到端烟测：拉起真实服务 + 内置模拟 qBittorrent / 模拟 RSS 站点
node dev/perf-check.js  # 性能行为验证：静态资源与 /api/state 的 gzip、ETag/304、写盘合并
node dev/deploy-test.js # 部署矩阵：release / docker / FPK / 旧数据迁移（见下）
node dev/run-ui.js      # 浏览器交互：自动起演示数据、8777 实例与 headless Chrome，跑完自动回收
```

### 部署矩阵：`node dev/deploy-test.js`

部署方式变多后，最容易遗漏的往往不是业务逻辑，而是「打包产物在另一种形态下无法启动」。该脚本将同一份源码按各部署形态组装进临时目录，以各自真实的启动方式拉起服务，并验证同一套部署契约：

| 形态 | 目录怎么来 | 用什么启动 | 主要证明什么 |
| --- | --- | --- | --- |
| `release` | 拷 `app/` + `start.sh` / `start.cmd` | `start.sh` / `start.cmd` | 解压即用的裸 Node 部署能跑 |
| `docker` | 严格按 Dockerfile 的 COPY 清单（只有 `app/` + `package.json`） | `node app/server/index.js` + 镜像 ENV | 镜像里没有「少拷了文件」，`HOST=0.0.0.0` 与独立 `/data` 正常 |
| `fpk` | 真的执行 `python dev/build-fpk.py`，解开外层 tar 与 `app.tgz` | 先直接跑包内 `server/index.js`；POSIX 上再走 `cmd/main start|status|stop` | 安装包结构完整、生命周期脚本可用、pid/日志/退出正常 |
| `migration` | 旧版 `QBRSS_DATA` 目录 | `node` | 1.7.0 的旧数据能被首次启动自动搬过来 |

每种形态都会核验：`/api/health` 的应用名与版本、首页 `ETag` → `304`、`app.js` 的 gzip 压缩、`/api/state` 中的 `dataDir` 与配置一致、写入 qBittorrent 配置可正常落盘、退出（POSIX 走 `SIGTERM`）与重启后配置仍保留，以及**安装目录零写入**（运行时不向程序目录写入缓存或配置）。

```bash
node dev/deploy-test.js                    # 全部形态
node dev/deploy-test.js --modes release,docker
node dev/deploy-test.js --modes fpk --keep # 保留临时目录，翻 build 与运行日志
ANIRSS_PYTHON=python3 node dev/deploy-test.js
```

CI 中运行的是同一套脚本；Docker job 还会实际执行 `docker run`，验证容器健康检查与 `/data` 重启持久化。

**仍需真机确认的项目**（脚本无法完全替代，但范围已大幅收窄）：fnOS 应用中心授权（「应用设置 → 访问权限」）、真实 qBittorrent 5.x、跨硬盘硬链接、NAS 上的实际 uid/gid 与目录 ACL，以及网关 `/app/anirss` 反向代理。

### 浏览器交互：`node dev/run-ui.js`

以前运行 `dev/ui-*.js` 需要手工启动演示数据、启动 `8777` 实例并手动打开带 `--remote-debugging-port=9222` 的 Chrome。现在一条命令全包：自动拉起 `dev/demo.js`（模拟 qBittorrent `18080` / 模拟 RSS `18081`）、`8777` 实例与 headless Chrome，依次执行交互用例并在结束后回收全部进程。

```bash
node dev/run-ui.js                              # ui-auth / actions / subs / patch / modal / history
node dev/run-ui.js --only ui-modal-check,ui-history-check
node dev/run-ui.js --headed                     # 有桌面时看着它点
ANIRSS_CHROME=/path/to/chrome node dev/run-ui.js
```

注意：脚本会占用 `8777` / `9222` / `18080` / `18081` 端口，运行前请先停止本地已有的演示实例。`ui-shot.js`（会更新 `docs/` 截图）与 `ui-empty.js`（需要单独的空数据实例）不在默认列表中，仍按原方式手动运行。

### 性能要点

- **配置写盘合并**：下载循环 / 后台巡检这类连续变更走 `store.scheduleSave()`（200ms 合并一次），用户主动改配置仍走 `save()` 同步落盘；进程退出（含 SIGTERM 与 exit 兜底）时会 flush 排队的写入。
- **静态资源**：内存缓存 + ETag/304 + gzip，浏览器重复加载页面只走 304。
- **/api/state**：前端每 12 秒轮询，带 ETag；数据没变（`store.rev` + 检查队列指纹）返回 304，跳过全量重建与序列化；响应按需 gzip。
- **出站连接复用**：qBittorrent API 与 RSS 抓取使用 keep-alive 连接池（`app/server/agents.js`），省掉每次请求的 TCP/TLS 握手。
- **解析热点缓存**：RSS 标签正则按标签名编译一次复用；集数识别 `guessEpisode` 按标题缓存。

### 站点搜索为什么慢 / 怎么快的

搜索一次要打站点很多页面，实测（mikanime.tv，12 条搜索命中、1~3 部番剧）：

| 阶段 | 请求数 | 单条 p50 | 耗时 |
| --- | --- | --- | --- |
| 站点搜索 RSS | 1 | 0.9~1.8s | 0.9~1.8s |
| 单集页（拿番组/字幕组 id） | 12 | 0.9s | 4~7s |
| 番组主页（名称/封面/集数/大小列） | 1~3 | 0.5~2.4s | 与单集页重叠 |
| 字幕组 RSS（精确集数/种子体积） | 10~20 | 0.4~2s | 2~5s |

改造前是一次性等全部阶段（约 9~11s），所以点搜索要愣很久。现在的做法：

- **站点级并发闸门**（`app/server/limiter.js`）：一次搜索的单集页 / 主页 / RSS 共用每个 origin 6 条在飞的队列。实测单条 p90 ≈ 1.5~2s，12 个单集页 4 并发要 3 轮、6 并发只要 2 轮；再高（8/12 并发）站点会给出 20s 级慢响应。主页是「卡住整体进度」的请求，走 high 优先队列。
- **请求硬超时**：`http.js` 的 `deadline` 限制整个请求（含重定向与慢速回传）。原来的 `timeout` 只管连接空闲，站点慢速回传能拖到 20~30s。
- **阶段预算**：单集页总预算 8s、首屏 12s、整次搜索 14s，超预算就带着已有结果返回（`timings.episodesTruncated` / `timings.rssPartial`），不再空等。
- **两段式返回**：`/api/search?phase=core` 在「搜索 RSS + 单集页 + 主页」就绪时先返回（体积用主页大小列），`phase=full` 再用字幕组 RSS 校正精确集数与种子体积。前端先渲染 core，full 回来后原地替换，首屏从 ~9s 降到 4~7s。
- **抓取复用**：同一查询的 core / full 共用一个 job（`searchJobs`），搜索 RSS、单集页、主页、字幕组 RSS 都有 TTL 缓存 + in-flight 去重，第二次请求不会重复抓。

```bash
# 演示数据（假 qB、假 RSS、4 个追番、4 条补番、5 个预设）
node dev/demo.js
# 另开终端（ANIRSS_DEV_ALLOW_CUSTOM_BASES=1 保留演示配置里指向本机假 RSS 的自定义站点）：
ANIRSS_DEV_ALLOW_CUSTOM_BASES=1 ANIRSS_DATA=../work/anirss-demo-data ANIRSS_PORT=8777 node app/server/index.js
```

> 站点已内置（蜜柑计划 https://mikanime.tv / 蜜柑计划(境外) https://mikanani.me）。生产模式下，「站点与媒体库」只读展示内置站点，`/api/bases` 的增删改返回 403，旧配置里的追番按主机名迁移到对应站点。`ANIRSS_DEV_ALLOW_CUSTOM_BASES=1` 用于在 dev/smoke/demo 中保留配置文件里的自定义站点。
>
> `node dev/smoke.js` 会额外起一个**不带该开关**的实例（8789 端口，数据目录 `work/anirss-smoke-data-prod`），覆盖生产模式下的站点替换、403、导入后内存/磁盘一致和导出不含站点。

### 打包 fnOS FPK

用 fnOS 官方的 `fnpack` 打包，然后用 `dev/repack-fpk.py` 修正生命周期脚本权限（Windows 上 `fnpack` 会把 `cmd/*` 写成 `0666`）：

```powershell
# 1) 打包（fnpack.exe 换成你自己的路径）
fnpack.exe build -d <项目目录>

# 2) 修正 cmd/ 权限并改名输出
python dev/repack-fpk.py anirss.fpk anirss-1.13.2.fpk
```

`repack-fpk.py` 只重写外层 tar（把生命周期脚本改成 `0755`），不改动 `app.tgz`，因此 `manifest.checksum` 仍然有效。构建后用 `tar -tzf` 检查顶层结构：`app.tgz`、`manifest`、`cmd/`、`config/`、`wizard/`、两个图标。

2.0 正式发布使用 Node 24、Python 3.12 和 Chrome。在安装好根目录和 web 锁定依赖的独立工作区中执行以下命令，旧版入口必须来自可信的 1.16.2 代码。测试使用临时数据，不要指向生产配置。

```bash
cd web
npm run build:stable -- --version 2.0.0 --previous-server ../dist/baseline/app/server/index.js
```

发布工作流固定检出 1.16.2 到 `dist/baseline`，镜像复用通过测试的 FPK 中的 server 和 www。直接执行下面的打包脚本只会打入源码树中的旧界面，供兼容性测试使用。

不想装 `fnpack` 也可以直接构建：`dev/build-fpk.py` 会自己拼出 `app.tgz` 与完整外层结构（权限、checksum 都按同一套 fnOS 约定）。

```bash
python dev/build-fpk.py                          # 产物 dist/anirss-<manifest 版本>.fpk
python dev/build-fpk.py --expect-version 1.13.3  # manifest 版本不是 1.13.3 就失败
python dev/build-fpk.py -o /tmp/anirss.fpk       # 指定输出路径
SOURCE_DATE_EPOCH=1700000000 python dev/build-fpk.py   # 固定时间戳，产物可复现
```

构建完会自检结构、权限、`manifest.checksum` 与文件清单，任何一项不对就非零退出。

### 本地装机测试：别动仓库里的版本号

fnOS 只允许安装版本号高于已装版本的 FPK，所以反复真机测试时不能一直用 `manifest` 里的正式版本号，但也不该为了测试去改仓库（版本号改动会跟着 PR 进 `main`）。做法是：**dev 的差异只写进打包产物**。

#### 推荐：给 dev 包一个独立身份，与正式版共存

```bash
fnpack.exe build -d <项目目录>                      # 仓库版本号保持不动
python dev/pack-dev.py anirss.fpk anirss-dev.fpk --dev-identity
# 独立身份：appname=anirss-dev 端口=18182 入口=anirss-dev.main
```

`--dev-identity` 会把这些东西一起换掉，装完就是应用中心里的第二个条目：

| 位置 | 改什么 |
| --- | --- |
| `manifest` | `appname`、`display_name`（加 ` dev`）、`service_port`、`desktop_applaunchname` |
| `app/ui/config` | 桌面入口 key（`anirss.main` → `anirss-dev.main`）、端口、标题 |
| `config/privilege` | 运行用户/组（`anirss` → `anirss-dev`） |

好处是两边**互不覆盖**：正式版照常升级，dev 包想装多少次装多少次，数据目录由 fnOS 按 appname 隔离（`/var/apps/anirss-dev/var` vs `/var/apps/anirss/var`）。代价：

- dev 应用是另一个运行用户，需要在它的「应用设置 → 访问权限」里重新授权 qB 下载目录与硬链接目标目录；
- 各实例独立存储配置。开发测试使用模拟 RSS 和下载器，避免导入生产任务。

版本号仍按 `900 + 提交数` 递增，但只和它自己的上一版比较，所以不会把正式版挡在门外。

#### 次选：只换版本号，数字段递增

```bash
python dev/pack-dev.py anirss.fpk anirss-dev.fpk                      # 900 + git 提交数
python dev/pack-dev.py anirss.fpk anirss-dev.fpk --version 1.13.917
```

`pack-dev.py` 重写外层 tar 里的 `manifest`（版本、必要时的 checksum），`app.tgz` 没动时 checksum 保持不变，所以包仍然有效；它同时套用 `repack-fpk.py` 的权限修正，可以单独使用。装完 `git status` 仍是干净的。

代价是：dev 号高于正式版，之后装正式版会被判为降级，**得先卸载 dev 包**（卸载会带走 `/var/apps/anirss/var` 里的配置和下载记录，先导出配置）。

#### 不要用 `-dev` 后缀

**实测结论（2026-10，fnOS）：`-dev` 后缀不参与版本比较。** 装 `1.13.3-dev15` 之后再装 `1.13.3-dev16`，fnOS 判为同一版本、拒绝覆盖；而 `1.13.3-dev15` 本身能装上 `1.13.2`，说明后缀格式合法，只是不参与比较。

| 想写 | 实际参与比较的版本 | 能否覆盖上一版 dev |
| --- | --- | --- |
| `1.13.917`（900 + 提交数） | `1.13.917` | ✅ |
| `1.13.3-dev15` → `1.13.3-dev16` | 都是 `1.13.3` | ❌ |

四段号（`1.13.3.16`）仍未验证：测试机先装 `1.13.2`，再装 `1.13.2.1`，应用中心显示「升级」即四段可用。即便可用，之后装 `1.13.3` 正式版也会被判为降级，所以还是推荐独立身份。

> dev 包只用于本机测试，不要提交、不要发布。仓库 `manifest` 的版本号仍然只在 `release/x.y.z` 的 PR 里改。

## 发版流程

`main` 是受保护分支，只接受 PR；功能分支**一律不改版本号**。版本号跟着「发布」这个事件走，用一个短命的 `release/x.y.z` 分支承载：

```bash
# 1) 功能分支照常 PR 进 main（不带版本号）
git switch -c feat/xxx && ... && git push -u origin feat/xxx   # → PR → main

# 2) 发版：从最新的 main 切 release 分支
git switch main && git pull
git switch -c release/1.13.3
```

在 `release/1.13.3` 上做一个 `chore(release): 1.13.3` 提交，只有版本号和文案变化：

| 文件 | 改什么 |
| --- | --- |
| `manifest` | `version`，并在 `changelog` 前面插入这一版的说明 |
| `package.json` | `version` |
| `app/server/util.js`（1.x）或 `server/src/util.ts`（已迁移分支） | 更新 `APP_VERSION`。有 TS 源码时在根目录执行 `npm run build:server`，一并提交生成的 JS |
| `app/www/index.html` | 侧栏版本号 `v1.13.3` |
| `README.md` | badge 版本、`anirss-1.13.3.fpk` 文件名 |
| `docs/` 里的示例文件名与示例输出 | 同上 |

```bash
# 3) 发版 PR 回 main（内容就是一版版本号，几十行）
git commit -am "chore(release): 1.13.3" && git push -u origin release/1.13.3
```

PR 合并后打 tag 并构建安装包：

```bash
git switch main && git pull
git tag -a v1.13.3 -m "AniRSS 1.13.3" && git push origin v1.13.3
fnpack.exe build -d <项目目录>
python dev/repack-fpk.py anirss.fpk anirss-1.13.3.fpk
```

把 `anirss-1.13.3.fpk` 作为 Release 资产上传。**tag 指向 main 上那个已合并的发版提交**，这样「仓库里的版本号 = 某个 tag = 某个 fpk」三者一致，出问题能直接对回去。

两条纪律：

- 功能分支不要顺手改 `manifest`，否则发版 PR 会和功能 PR 冲突；
- 发版 PR 只放版本号与 changelog，功能改动该在它自己的 PR 里结束。

### 发布注意

> ⚠️ `manifest` 里**不要**再写 `disable_authorization_path = true`。这一行会隐藏 fnOS「应用设置 → 访问权限」，而补番硬链接需要用户在那里授权 qB 下载目录与目标目录（应用以独立用户 `anirss` 运行，未授权时读不到文件）。`config/resource` 的 `data-share` 保持为空即可，用户通过「访问权限 → 添加」自行授权任意目录。

## 代码风格（Lint）

风格用 ESLint（JS）+ Stylelint（CSS）固化成规则，改完代码跑一遍再提交：

```bash
npm install         # 安装 lint 工具链（devDependencies，不进发布包）
npm run lint        # 检查
npm run lint:fix    # 自动修复大部分问题
```

- 配置在 `eslint.config.js` / `stylelint.config.js`（平面配置），规则按仓库现状实测选定，不是预设模板
- JS 基线：2 空格缩进、单引号、始终分号、多行尾逗号、`const` 优先、模板字面量；CSS：属性选择器双引号、`rgb()` 逗号记法、keyframes kebab-case
- 环境分工：`app/server` 与 `dev/` 走 Node 全局，`app/www` 走浏览器全局
- CI 同样跑 `npm run lint`（Node 24），风格问题在合并前就被拦下
- 应用本体保持零运行时依赖，`node app/server/index.js` 直接跑；**Node 版本**：ESLint 10 要求 ≥ 20.19，别用 18.x 跑 `npm run lint`（应用运行不受影响）

## 目录结构

```text
anirss/
├── app/
│   ├── server/         # Node.js 后端（HTTP、RSS、qB、调度、存储）
│   ├── www/            # 原生 HTML/CSS/JS 前端 + 主题初始化
│   └── ui/             # fnOS 桌面入口配置与图标
├── web/                # Next 前端和浏览器回归测试
├── cmd/                # fnOS 生命周期脚本
├── config/             # fnOS privilege / resource
├── wizard/             # 卸载向导
├── docs/               # 截图与开发文档
├── dev/                # 单元测试、烟测、假 qB/RSS、截图脚本、打包脚本
├── manifest            # fnOS 应用元数据
├── ICON.PNG            # 64×64
├── ICON_256.PNG        # 256×256
├── start.cmd / start.sh
├── package.json
├── LICENSE
└── README.md
```

## 后端接口

以下为常用核心接口概览，完整路由以 [app/server/index.js](../app/server/index.js) 为准：

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 服务健康检查（应用名、版本） |
| GET / POST / PUT | `/api/auth/*` | 鉴权状态、首次初始化、登录、登出 / 全部注销、改密、恢复码与重置、免密白名单与可信反代配置 |
| GET | `/api/state` | 全量状态（追番、预设、统计、最近下载、日志），支持 ETag / 304 与 gzip |
| POST | `/api/updates/check` | 手动检查 GitHub 正式版更新 |
| POST | `/api/qb/test` | 测试 qBittorrent 连接；与已保存配置一致时写入验证时间 |
| PUT | `/api/qb/config` | 保存连接配置；同一进程内保存刚测试成功的相同草稿时保留验证结果 |
| GET | `/api/qb/status` | qBittorrent 版本、实时速度与活动任务 |
| PUT | `/api/proxy` | 保存网络代理配置 |
| POST | `/api/proxy/test` | 使用当前或表单代理配置测试连通性 |
| GET | `/api/cover/:id` | 同源代理追番封面图片 |
| POST | `/api/subs/:id/meta` | 刷新追番的封面与番组信息 |
| POST | `/api/resolve` | 从追番地址解析名称与番组信息，不落库 |
| POST | `/api/guess-episode` | 从文件名或种子名猜测集数（最多 50 行） |
| GET | `/api/search` | 在站点搜索番剧与发布组（`q`、`baseId`、`limit`、`phase=core\|full`）；`core` 先返回番剧、发布组与主页大小，`full` 再补字幕组 RSS 的精确体积 |
| GET | `/api/image` | 同源代理搜索结果封面（仅允许配置站点与 Mikan / bgm 域名） |
| GET / POST / PUT / DELETE | `/api/paths`、`/api/paths/default-download` | 媒体库预设增删改查与默认下载目录设置 |
| GET / POST | `/api/extras` | 补番记录列表 / 新增磁力链接 |
| POST | `/api/extras/upload` | 新增种子文件（Base64） |
| POST | `/api/extras/status` | 批量刷新补番任务状态（下载完成的会自动触发硬链接） |
| PUT / GET | `/api/hardlink`、`/api/hardlink/probe` | 保存全局硬链接设置 / 探测目录可用性与权限 |
| POST | `/api/extras/preview-paths` | 按提交规则计算补番的下载目录与入库目标；批量请求通过 `entries` 传入各条磁力或文件名及季号 |
| POST | `/api/extras/:id/hardlink` | 立即对指定补番执行硬链接（幂等，已有文件跳过） |
| PUT | `/api/extras/:id/hardlink` | 修改补番的系列目录名、目标、季号、开关、重命名与偏移；目标支持 `${series}`、`${season}` 及兼容变量 `${name}`，空串关闭入库 |
| POST | `/api/extras/:id/subs/upload` | 批量上传外挂字幕（`{files:[{name,data(base64)}]}`）；`zip` / `tar` 压缩包自动解压，非字幕文件跳过 |
| POST | `/api/extras/:id/subs/fetch` | 从 HTTP 直链抓取字幕或压缩包（≤ 96 MB） |
| DELETE | `/api/extras/:id/subs` | 删除字幕库文件；`?name=<相对路径>` 删单个，`?all=1` 清空 |
| DELETE | `/api/extras/:id` | 删除补番记录并清空其字幕库；`?deleteTorrent=1&deleteFiles=1` 同时删除 qBittorrent 任务与文件 |
| POST | `/api/media-library/*` | 本地媒体库整理：目录浏览（`directories`）、预设解析（`resolve`）、入库/字幕导入/批量重命名的预览与执行（`preview` / `apply`） |
| POST | `/api/preview` | 预览任意 RSS 与正则匹配结果，不落库 |
| GET / POST | `/api/subs` | 追番列表 / 新增追番 |
| PUT / DELETE | `/api/subs/:id` | 修改 / 删除追番 |
| POST | `/api/subs/:id/check` | 立即检查并提交新匹配 |
| POST | `/api/check-all` | 排队立即检查全部已启用的追番 |
| POST | `/api/subs/:id/preview` | 预览该追番的 RSS 匹配情况 |
| GET / PUT | `/api/subs/:id/items`、`/api/subs/:id/skip-item` | 查看缓存条目 / 标记或恢复单条跳过 |
| POST | `/api/subs/:id/download`、`/api/subs/:id/download-existing` | 手动下载单条 / 补下当前全部匹配 |
| POST | `/api/subs/:id/toggle` | 暂停 / 启用追番 |
| POST | `/api/subs/:id/reset` | 清空已见记录 |
| GET / DELETE | `/api/downloads` | 下载记录列表 / 清空记录 |
| POST | `/api/downloads/:id/retry`、`/api/downloads/:id/allow-redownload` | 重试失败记录 / 解除去重允许重下 |
| GET | `/api/logs` | 查看运行日志 |
| GET | `/api/export` | 导出预设、追番、补番、硬链接与连接设置，不含连接密码、鉴权配置或内置站点 |
| POST | `/api/import` | [导入配置](USAGE.md#配置备份与导入)；仅在实际补全配置时返回对应的 `imported.qb` 或 `imported.proxy` 标记 |

除 `/api/health` 与鉴权入口外，接口均受管理员会话鉴权与同源 CSRF 保护，目前不提供独立的 API Token。独立端口 `18181` 为明文 HTTP，切勿直接暴露到公网。

## 限制

- 追番筛选仅基于标题匹配，不解析简介、字幕组字段或集数范围。
- 仅支持单管理员账号，不做多用户隔离。
- 不将追番列表同步至 qBittorrent 自带 RSS 订阅。
- 应用停止运行期间不会检查 RSS，重新启动后由调度器恢复。
- 预设保存绝对根目录与相对存放布局：追番在提交时解析所选预设或使用任务自定义下载目录；补番独立指定下载目录，并在提交时固化入库布局与目标目录。启动与导入时会自动迁移旧版预设，旧关联下载目录会保留到对应追番的自定义目录中。
- 站点搜索仅支持蜜柑计划（Mikan）系站点，依赖其 RSS 搜索与页面结构；若站点改版导致搜索不可用，仍可手动填写追番路径订阅。
- 补番记录不保存 `.torrent` 文件本体（仅记录 infohash、文件名与路径），重新提交时需再次上传种子文件。
- 补番自动硬链接仅作用于「补番」任务（本地已有文件可通过「管理媒体库」手动整理）：默认「正片 + 字幕」模式依赖集数识别，未识别出集数的剧场版会退化为链接最浅层的视频；同集多版本仅保留路径最浅、体积最大的文件；硬链接要求目标目录与 qBittorrent 保存目录位于同一文件系统，跨分区会失败；Docker 环境下容器内路径须与 qBittorrent 看到的路径一致，否则会提示「下载目录在本机不存在或应用没有访问权限」。
- 运行依赖 Node.js 18+ 与 qBittorrent WebAPI v2（qBittorrent 4.x / 5.x）。
