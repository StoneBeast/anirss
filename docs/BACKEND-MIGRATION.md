# AniRSS 后端迁移交接方案

> **实施中 · Next 2.0.99**。已核对 76 个业务接口。每批迁移后与[迁移清单](NEXT-TODO.md)同步更新。执行约定见[仓库约定](../AGENTS.md)及[共享后端指南](SERVER-GUIDE.md)。

## 1. 接手先看这里

**已交付**：TS-001～028 完成，另从 index.js 提取了共享状态缓存和 [JSON 解析器](../server/src/json-body.ts)。Next 组装包中，Fastify 已接管 76 个接口，包括 17 个 GET、42 个 POST、11 个 PUT 和 6 个 DELETE，详见第 4 节。正式版和本地源码启动仍使用原分发。应用内版本为 `2.0.0`，`2.0.99` 是当前 FPK 升级序号。

**下一批**：76 个接口的成功响应、输入、查询、鉴权和公开错误已生成离线 OpenAPI，前端已接入响应声明并具备 CI 漂移检查。旧版/Next 真实入口契约对照、受控会话到期、回滚、性能基线已完成；2.0.97 飞牛稳态 RSS +14.87 MiB 已满足拟议 +20 MiB，预热 304 的 P95 仍高出旧版 13.95%（0.12 ms），用户已暂停性能门槛，数据留作参考。2.0.96 真实飞牛隔离凭据/目录、POSIX生命周期、蜜柑站点和真实Chrome自动补全、隔离Alpine构建/重启/镜像自产物均通过，阶段4独立审查结项。正式版CI分流本地补丁已重建并按初审修正（`codex/main-ci-scope`，`d17c18d`），Next同步修正 `8827c81`，联合定向独立审查通过；余项为已有同ID实例阻塞的正式fnOS安装/卸载/用户ACL、正式版分流PR与Next远端CI/发布，不能以解包、镜像测试代替正式安装或远端Actions。历史任意扩展字段仍按原值输出，不能将页面草稿、兼容转换或可选业务分支当成严格运行时输入校验。维持小步提交和独立阶段审查。

1. 在仓库根目录运行 `git status -sb` 和 `git rev-parse --short HEAD`。核对分支、未提交改动和基线差异，先读最新的 TS 迁移记录。
2. 检查当前版本的[请求与启动入口](../app/server/index.js)、[编译脚本](../dev/build-server.js)和 [Next 组装脚本](../dev/build-next.py)。若已有新迁移，先修正本页模块归属。
3. 按第 5 节建立接口对照表，按第 8 节记录基线。仅用独立临时目录、模拟 RSS 和模拟下载器。Next 也会执行已启用任务，禁止载入生产配置或连接真实下载任务。
4. 下表记录已确认的决定。新增范围外生产依赖、架构变更或兼容性调整仍需另行确认。

| 已确认事项 | 采用方案 | 对用户和维护者的影响 |
|---|---|---|
| 最低运行版本 | Next 2.0 采用 Node.js 24，Next CI、Docker 构建目录和飞牛依赖使用 24 | 正式版仍支持 Node 18+。共享模块仍使用 Node 18 类型，尚未统一到 24 |
| 第三方运行时依赖 | 引入 Fastify 与 TypeBox，由 esbuild 组装自包含产物 | FPK、镜像和独立运行包仍可离线启动。源码开发需要根目录依赖，维护者需跟踪版本、安全更新和许可证 |
| 构建产物 | 过渡期继续提交 TS 和对应生成 JS，最终是否停止提交另议 | 删除生成 JS 会影响源码直启、单测、前端启动脚本和发布流程，需要单独切换 |
| 发布范围 | 在 `next` 验证，共享后端同时回归两个前端 | 正式版按[开发与打包参考](DEVELOPMENT.md)走 PR，不为测试包改正式版版本号或入口 |

本次范围包括 HTTP 层、接口类型、启动与打包。保留 JSON 存储、凭据格式、会话机制、追番调度和现有 REST API。数据库、JWT、队列、依赖注入框架、ESM 全量切换均不在本次范围内。

## 2. TS 迁移如何接续

[app/server](../app/server) 顶层 38 个 JS 文件均由 [server/src](../server/src) 生成。已移除 auth 和 hardlink 的临时声明，保留存储模型类型。已迁移模块只改 TS，执行 `npm run build:server` 后检查并同步提交生成 JS。[Fastify 模块](../server/pilot) 单独打包，不计入这 38 个文件。

| 已完成编号 | 源码 | 接续方式 |
|---|---|---|
| TS-001～005 | `atomic-file.ts`、`limiter.ts`、`bencode.ts`、`ip.ts`、`library-paths.ts` | 原位保留实现、导出和回归测试。升级 Node 类型后重新检查 |
| TS-006 | [公共工具](../server/src/util.ts) | 工具函数保留。待身份配置切换时调整 `APP_NAME`、`APP_VERSION` 来源，兼容现有导出及 User-Agent |
| TS-007～008 | [RSS 解析](../server/src/rss.ts)、[番组元数据](../server/src/meta.ts) | 继续调用 `fetchBuffer`。Fastify 接收入站请求，现有 `http.js` 负责出站访问，两者独立 |
| TS-009 | [连接池](../server/src/agents.ts) · `3f797a7` | 保留协议、TLS 策略、公网访问和已验证地址集合的隔离 |
| TS-010 | [字幕解压](../server/src/archive.ts) · `67d6228` | 保留 ZIP、TAR 和 gzip 行为。TS-020 已移除路径临时声明 |
| TS-011 | [出站校验](../server/src/outbound.ts) · `98fb973`、`d556f2d` | 保留固定 DNS 回调、双栈地址校验、混合私网地址拒绝及错误原因 |
| TS-012 | [出站代理](../server/src/proxy.ts) · `0a5f59b` | 保留 CommonJS 导出、配置合并、绕过规则、连接隧道及取消信号 |
| 状态轮询 | [状态缓存](../server/src/state-cache.ts) · `7515395` | 从共享入口拆出，按每个 Engine 的 ETag 复用原文和压缩结果，不占用后续整文件迁移编号 |
| TS-013 | [出站 HTTP](../server/src/http.ts) · `49330ed` | 实现导出 `FetchOptions` 和 `FetchResult`，移除临时声明，RSS 和元数据模块使用实际类型 |
| TS-014 | [下载器客户端](../server/src/qb.ts) · `cb08a2a` | 保留登录、连接复用、状态查询和种子提交协议 |
| TS-015 | [更新检查](../server/src/updates.ts) · `3678b36` | 保留代理范围、稳定版校验、缓存、并发复用和失败重试 |
| TS-016 | [正则重命名](../server/src/media-rename-regex.ts) · `30b39c0` | 保留独立 Worker、并发上限 2、1500 毫秒超时及 255 字节文件名限制 |
| TS-017 | [凭据管理](../server/src/secret.ts) · `36a9724` | 保留本地、环境变量及外部文件密钥兼容性，升级导入后核对密码原值 |
| TS-018 | [内存存储模型](../server/src/store-model.d.ts) · `466ba9c` | 只描述解密后的内存数据，类型检查通过 |
| TS-019 | [配置读写](../server/src/store.ts) · `187c866` | 保留旧配置迁移、加密落盘、合并写入与重启恢复 |
| TS-020 | [硬链接](../server/src/hardlink.ts) · `82389e9` | 季目录和镜像规划、权限探测、硬链接及复制回退，移除临时声明 |
| TS-021 | [媒体库](../server/src/media-library.ts) · `b56c5de` | 保留目录浏览、扫描、预览校验、硬链接执行和媒体工具共享接口 |
| TS-022 | [媒体工具](../server/src/media-tools.ts) · `cbb1633` | 字幕导入、集号与文字及正则重命名，区分上传文件和本地文件 |
| TS-023 | [认证与会话](../server/src/auth.ts) · `520a9fd` | 会话持久化、恢复码、限流、代理和来源校验，移除临时声明并保留 Cookie 打包替换点 |
| TS-024 | [补番](../server/src/extras.ts) · `6d9e97e` | 提交、状态刷新、外挂字幕、自动硬链接和删除，保留动态 7z 解码 |
| TS-025 | [追番引擎](../server/src/engine.ts) · `6d38881` | [连接目标](../server/src/connection-targets.ts)、[字幕组归并](../server/src/search-groups.ts)、调度、下载、搜索及导入导出，保留原有 CommonJS 导出 |
| TS-026 | [7z 解码线程](../server/src/seven.ts) · `11ee05c` | 字幕上传按需加载，保留独立线程、文件限额、30 秒超时和随包解码器 |
| TS-027 | [本地控制通信](../server/src/control.ts) · `05944d6`、[容器命令](../server/src/cli.ts) · `5d78890` | 保留改密命令与参数、请求限额、互斥及目录权限检查，构建器将生成标记放在解释器声明之后 |
| TS-028 | [启动入口](../server/src/index.ts) · `7705533` | [原生 API](../server/src/native-api.ts)、[共享操作](../server/src/api-operations.ts)、[离线重置](../server/src/offline-reset.ts)、[共享响应](../server/src/http-response.ts)及[网关分发](../server/src/http-dispatch.ts) |

独立任务 · f12998b 将 [密码输入](../server/src/password-input.ts) 迁至 TS，沿用 CLI 调用方式。52e0e1e 补充终端和管道回归。

共享后端 TS 迁移完成。Fastify 接管范围独立跟踪。业务函数接收业务参数，避免引入 `FastifyRequest`、`FastifyReply`。目录搬迁与行为变更分开提交。

## 3. 目标架构与依赖

Next 使用 Fastify 复用原生请求与响应、按插件作用域执行认证。现有业务实例由宿主注入。以下版本以[根目录锁文件](../package-lock.json)为准。

| 组件 | 当前版本或候选 | 使用范围 |
|---|---|---|
| Node.js、TypeScript | Node 24、TypeScript 5.9.3、`@types/node` 18.19.130 | [共享 TS 配置](../server/tsconfig.json) 和 [Fastify 配置](../server/pilot/tsconfig.json) 分开，后者使用 Node20 模块解析 |
| HTTP | Fastify 5.12.10 | [应用与分发器](../server/pilot/api.ts)、[认证插件](../server/pilot/access.ts)、[错误处理](../server/pilot/errors.ts) |
| 接口模型 | `typebox` 1.4.12、`@fastify/type-provider-typebox` 6.3.1 | 已声明 76/76 个接口的成功响应模型。分组验证记录见 NEXT-TODO.md |
| 打包 | esbuild 0.28.2 | 构建器独立执行类型检查，输出 Node 24 CommonJS，依赖随包配送 |
| 前端类型 | `openapi-typescript` 7.13.0 | 仅根目录开发依赖，直接读取内存中的 OpenAPI 3.1 清单，二进制响应映射为 Blob |
| 后续可选 | `@fastify/swagger` | 暂未引入。通过 Fastify 初始化事件离线采集路由，生产环境不开放文档 |

后端依赖先沿用[根目录清单](../package.json)及锁文件，前端继续由 [web](../web/package.json) 独立管理。安装前检查目录联接与符号链接，避免在外部依赖联接上执行会清空目录的安装命令。

### 目标目录职责（尚未整体搬迁）

| 建议位置（均在 server/src 下） | 职责 |
|---|---|
| `index.ts`、`bootstrap.ts` | 读取环境，处理离线命令，初始化业务实例，管理监听、后台任务和关闭 |
| `app.ts`、`context.ts` | `createApp(context)` 只组装应用。上下文共享 Store、Engine、AuthManager 和配置，接口测试不启动调度 |
| `config/` | 应用身份、端口和环境变量，兼容 `ANIRSS_*`、旧 `QBRSS_*` 和飞牛环境 |
| `http/` | TCP、Unix Socket、网关前缀、静态资源、状态缓存及二进制响应 |
| `plugins/` | 请求上下文、认证、CSRF、错误转换和安全响应头 |
| `routes/`、`schemas/` | 按业务分组注册路由、定义请求及响应模型。业务函数继续由现有模块提供 |

后续可将稳定模块归入 `services/`、`infrastructure/`、`parsers/`、`shared/`、`workers/` 和 `cli/`。先保留已有相对路径，减少生成文件、测试和打包脚本的连锁调整。

## 4. 新旧路由如何共存

[共享入口](../app/server/index.js)在环境管理员初始化后、监听前，仅为 `anirss-next` 加载 `api.bundle.js` 并等待分发器就绪。缺包时启动失败。`handleRequest` 先处理网关和路径解码，再将 Next 所有 /api/ 请求交给 [Fastify](../server/pilot/api.ts)。受保护路由共用宿主的 AuthManager。注册时分别记录固定路径和 /api/资源/:id[/操作] 路径。先匹配固定路径，再按方法、资源和完整后缀匹配动态路径，重新编码宿主已解码的 ID。以下为 2.0.92 实际归属。

| Next 的方法与路径 | 权限 | 行为 |
|---|---|---|
| `GET /api/health` | 匿名 | 返回身份、版本、端口、Socket 标记和运行时间 |
| `GET /api/state` | 登录 | 先认证，再校验 ETag。命中直接返回 304，未命中按 Accept-Encoding 选择快照，保留 Vary |
| `POST /api/extras` | 登录、来源和 CSRF | 磁力提交，默认 2 MiB JSON 上限，成功返回 201 和公开记录，重复任务保留 409 |
| `POST /api/extras/upload` | 登录、来源和 CSRF | 独立解析 12 MiB JSON，解码后种子上限 8 MiB，成功返回 201 |
| `DELETE /api/extras/:id` | 登录、来源和 CSRF | 忽略正文，deleteTorrent、deleteFiles 只接受单值 1 或 true，未开启 deleteTorrent 时不调用下载器 |
| `POST /api/media-library/directories` | 登录、来源和 CSRF | [媒体库路由](../server/pilot/media.ts)复用宿主目录浏览，fnOS 仅列出授权根及其子目录 |
| `POST /api/media-library/resolve` | 登录、来源和 CSRF | 按预设 ID 解析，预设不存在返回 400，模板错误保留在 import.error |
| `POST /api/media-library/preview`、`POST /api/media-library/apply` | 登录、来源和 CSRF | 根据路由决定是否执行，沿用引擎预览令牌和冲突校验 |
| `POST /api/media-library/subtitles/preview`、`POST /api/media-library/subtitles/apply` | 登录、来源和 CSRF | 字幕专用 12 MiB 正文上限，文件变化返回 409 MEDIA_PREVIEW_CHANGED |
| `POST /api/media-library/rename/preview`、`POST /api/media-library/rename/apply` | 登录、来源和 CSRF | 默认 2 MiB，沿用集号规则和独立正则 Worker，按路由区分预览和执行 |
| `GET /api/export` | 登录 | 下载 UTF-8 JSON 附件，排除密码和认证数据，禁止缓存 |
| `POST /api/import` | 登录及 CSRF | 单独使用 12 MiB 正文上限，沿用宿主导入逻辑 |
| `GET /api/hardlink/probe` | 登录 | 传递 path，沿用宿主绝对路径校验和最近上级目录探测，返回 { ok, probe } |
| `PUT /api/hardlink` | 登录、来源和 CSRF | 保存全局设置，保留省略字段，返回 { ok, hardlink } |
| `PUT /api/extras/:id/hardlink` | 登录、来源和 CSRF | 先解析 JSON 再更新，返回 { ok, extra }，执行中返回 409 |
| `POST /api/extras/:id/hardlink` | 登录、来源和 CSRF | 忽略正文并手动入库，保留结果、冲突和未就绪提示 |
| `POST /api/extras/:id/subs/upload` | 登录、来源和 CSRF | 隔离 64 MiB JSON 解析器，单次最多 20 个文件，保留逐项跳过原因及入库结果 |
| `POST /api/extras/:id/subs/fetch` | 登录、来源和 CSRF | 使用默认 2 MiB JSON 上限，沿用字幕代理、出站限制和文件校验 |
| `DELETE /api/extras/:id/subs` | 登录、来源和 CSRF | 忽略正文，按 name 删除，只有单值 all=1 或 all=true 才清空该任务字幕 |
| `GET /api/extras` | 登录 | [补番列表](../server/pilot/extras.ts)返回全部公开记录，忽略 limit |
| `POST /api/extras/status` | 登录、来源和 CSRF | 忽略正文，复用状态刷新和自动硬链接。下载器连接失败仍以 200 返回 ok 为 false 的结果 |
| `POST /api/extras/preview-paths` | 登录、来源和 CSRF | 共用 JSON 解析器，最多 300 条，保留逐项路径错误 |
| `GET /api/subs` | 登录 | 无请求体，不分页，忽略查询参数。只读，按存储顺序逐项调用 `engine.publicSub`，返回 200 JSON `{ subs }`，空列表为 `[]`，Cache-Control 为 no-store |
| `POST /api/subs` | 登录、来源和 CSRF | 读取 JSON，调用 createSub，201 原样返回 sub、check 和 warning |
| `POST /api/check-all` | 登录、来源和 CSRF | 忽略正文，调用 engine.checkAll，立即返回 202 和 { ok, started, total, queued, checking }。total 只计启用项，started 包含本次新增的排队项，已运行或排队的任务不会重复加入 |
| `POST /api/subs/:id/meta` | 登录、来源和 CSRF | 忽略正文，查找追番后刷新并保存番组信息，200 返回 { ok, sub }。无法推导主页时返回 400 NO_HOME_URL。Next 刷新遇到上游 5xx 时，公开元数据与日志改用固定提示，接口保留业务错误码 |
| `POST /api/subs/:id/download` | 登录、来源和 CSRF | 先查找追番再读 JSON，透传 key，force 按真值转换。引擎更新已见、缓存和下载记录。200 返回 { ok, record }，duplicate 仍为成功，failed 为失败。已跳过的条目即使强制下载也返回 409 ITEM_SKIPPED |
| `POST /api/subs/:id/download-existing` | 登录、来源和 CSRF | 忽略正文。检查中先返回 409 ALREADY_CHECKING，否则重置已见和历史去重，再检查下载。200 直接返回检查结果，下载器已有任务计入 downloaded 和 duplicates，不重复添加 |
| `POST /api/subs/:id/check` | 登录、来源和 CSRF | 先查找追番再读 JSON。download 缺省为 true，传值按真值转换，includeExisting 仅接受布尔 true 开启。复用引擎检查及持久化，成功返回 200 和完整统计，最多 150 条明细。并发返回 409 ALREADY_CHECKING，5xx 隐藏详情并保留业务错误码 |
| `PUT /api/subs/:id/skip-item` | 登录、来源和 CSRF | 先查找追番再解析 JSON，原样传递 key 和 skipped。引擎校验布尔值并更新缓存，返回 200 和 { item }，检查中返回 409 ALREADY_CHECKING |
| `GET /api/subs/:id/items` | 登录 | 只读，引擎先查找追番。无缓存时返回 { cached: false, at: 0, feedTitle: "", items: [] }。命中时保留完整总数和截断标记，最多返回 150 条，忽略查询参数 |
| `POST /api/subs/:id/preview` | 登录、来源和 CSRF | 忽略正文，按保存的过滤条件预览并更新缓存。全量统计，最多返回 150 条。保留 NOT_A_FEED 固定提示，其余 5xx 隐藏详情 |
| `POST /api/subs/:id/reset` | 登录、来源和 CSRF | 忽略正文，清空当前追番已见记录并解除历史下载去重。返回 200 和 { ok, sub }，sub.clearedRecords 为本次解除去重的记录数 |
| `POST /api/subs/:id/toggle` | 登录、来源和 CSRF | 解析正文前查找订阅。省略 enabled 时反转当前状态，否则沿用布尔转换，保存后返回 200 和 { ok, sub } |
| `PUT /api/subs/:id` | 登录、来源和 CSRF | 读取 JSON 前查找订阅，成功返回 200 和 { ok, sub } |
| `DELETE /api/subs/:id` | 登录、来源和 CSRF | 忽略正文，查找后删除，成功返回 200 和 { ok: true } |
| `GET /api/logs` | 登录 | 返回最近最多 200 条日志，轮询不延长空闲期 |
| `GET /api/bases` | 登录 | 返回 `{ bases }`，沿用 Engine 的站点列表 |
| `PUT /api/bases/:id` | 登录、来源、CSRF 和自定义站点开关 | [站点修改](../server/pilot/bases.ts)在读取正文前查找站点。地址变化时同步关联的相对路径追番，返回 200 `{ ok, base, affected }` |
| `DELETE /api/bases/:id` | 登录、来源、CSRF 和自定义站点开关 | [站点删除](../server/pilot/bases.ts)忽略正文，不存在返回 404，仍有追番引用返回 409 |
| `POST /api/bases` | 登录、来源、CSRF 和自定义站点开关 | [新增站点](../server/pilot/bases.ts)默认在解析正文前返回 403 `BASES_BUILTIN`。开发模式复用宿主校验、保存和日志，成功返回 201 `{ ok, base }` |
| `GET /api/search` | 登录 | [搜索](../server/pilot/search.ts)透传 q、baseId、limit、phase，复用引擎两阶段缓存和部分结果 |
| `POST /api/resolve` | 登录、来源和 CSRF | 解析番剧地址，返回名称、RSS 标题和元数据 |
| `POST /api/guess-episode` | 登录、来源和 CSRF | 识别最多 50 行，保留空输入和超长错误码 |
| `GET /api/image`、`GET /api/cover/:id` | 登录 | 复用引擎校验与缓存，返回图片字节、原类型、private, no-store 和 CSP sandbox |
| `POST /api/downloads/:id/allow-redownload` | 登录、来源和 CSRF | 忽略正文，解除记录去重并更新已见状态 |
| `POST /api/preview` | 登录、来源和 CSRF | [RSS 预览](../server/pilot/preview.ts)沿用引擎过滤，按全部条目统计，最多返回 150 条 |
| `GET /api/paths` | 登录 | 返回 `{ paths }`，沿用媒体库预设 |
| `PUT /api/paths/default-download` | 登录、来源和 CSRF | [默认下载目录](../server/pilot/paths.ts)返回 `{ libraryId }`，空字符串清除选择，无效目录不修改已有设置 |
| `POST /api/paths` | 登录、来源和 CSRF | [新增预设](../server/pilot/paths.ts)兼容旧版 `path` 和新版 `root`、`layout`，返回 201 `{ ok, path }`，不改变默认目录 |
| `PUT /api/paths/:id` | 登录、来源和 CSRF | [修改预设](../server/pilot/paths.ts)先查找再解析正文，目录变化时校验关联追番，固定路由 default-download 优先 |
| `DELETE /api/paths/:id` | 登录、来源和 CSRF | 删除忽略正文，仍被引用且有根目录时返回 409，不存在时返回 404 |
| `POST /api/downloads/:id/retry` | 登录、来源和 CSRF | 忽略正文，沿用原下载记录。不存在返回 404，提交中、条目已跳过或有其他参与去重的成功记录返回 409。下载器处理结果返回 200 和 { ok, record }，仅 status 为 ok 时成功，duplicate 和 failed 均为 false |
| `DELETE /api/downloads` | 登录、来源和 CSRF | 忽略正文及查询参数，清空并保存全部应用下载历史，200 返回 { ok, cleared }。已清除的记录不再参与本地去重，保留追番已见状态和下载器任务 |
| `GET /api/downloads` | 登录 | [下载查询](../server/pilot/downloads.ts)保留 limit 默认值 200、范围 1～1000、gzip 和 Vary |
| `GET /api/qb/status` | 登录 | 仅单个 `force=1` 或 `force=true` 强制刷新，沿用下载器状态缓存 |
| `POST /api/updates/check` | 登录、来源和 CSRF | [更新检查](../server/pilot/updates.ts)不解析请求体，缓存命中仍须校验会话和 CSRF |
| `POST /api/qb/test` | 登录、来源和 CSRF | [连接测试](../server/pilot/qb.ts)复用宿主解析器和 `engine.testQb`，保留已知下载器 502、504 提示 |
| `POST /api/proxy/test` | 登录、来源和 CSRF | [代理测试](../server/pilot/proxy.ts)复用 `engine.testProxy`，代理连接失败仍返回 HTTP 200 和 `ok: false` |
| `PUT /api/proxy` | 登录、来源和 CSRF | [代理配置](../server/pilot/proxy.ts)复用 `engine.saveProxy`，返回公开配置与 `passwordCleared`。Next 的 `scopes` 省略时沿用现值，旧配置默认全选，空数组表示所有业务直连 |
| `PUT /api/qb/config` | 登录、来源和 CSRF | [配置保存](../server/pilot/qb.ts)复用 `engine.saveQb`，返回公开配置与 `passwordCleared` |
| GET /api/auth/status | 匿名 | [认证状态](../server/pilot/account.ts)按需签发登录前 Cookie |
| POST /api/auth/{setup,login,recover,bypass} | 来源及登录前 CSRF | 先鉴权再解析，正文上限 4096 字节，bypass 忽略正文 |
| GET /api/auth/security | 登录 | 返回公开安全设置 |
| PUT /api/auth/{security,password} | 登录、来源和 CSRF | 安全设置上限 16384 字节，密码 4096 字节 |
| POST /api/auth/{logout,logout-all,recovery-code} | 登录、来源和 CSRF | logout 忽略正文，其余上限 4096 字节，退出按网关路径清除会话 |

Next 未匹配的 /api/ 请求由 Fastify 在 onRequest 验证会话及写入权限，不读取正文。鉴权通过后保留站点限制和资源查找顺序，再返回 API_NOT_FOUND。正式版继续使用 `handleApi`。更新检查的 502 返回固定提示和 `UPDATE_CHECK_FAILED`，不返回上游异常。认证失败保留原有错误码，429 保留重试信息，其他 5xx 隐藏内部详情。后续迁移遵循以下约束。

1. 保留 TCP 和 Unix Socket 两个原生监听入口，在开始接收请求前完成 Fastify 的 `ready()`。从实际监听入口确定来源，保留原始 URL 和网关信息。
2. 统一处理网关前缀。覆盖保留前缀、已剥离前缀和缺少末尾斜杠时的 302。只解码一次，单测无效编码、编码斜杠、重复查询参数和尾斜杠。
3. 按 HTTP 方法和路径明确路由归属。已迁移请求通过 [fastify.routing(req, res)](https://fastify.dev/docs/latest/Reference/Server/) 分发，未匹配的 API 同样由 Fastify 鉴权。单个请求只读取一次请求体，只执行一次业务动作。新处理器出错时不得再走旧实现。
4. Fastify 侧在 [onRequest](https://fastify.dev/docs/latest/Reference/Hooks/) 接入同一 AuthManager，先验证访问策略，再解析请求体、校验 Schema 和调用业务。避免外层与插件各认证一次。验证受保护子路由实际继承了门禁。
5. 对照未初始化、未登录、已登录及会话过期的响应。登录后仍返回 `{ logs: [...] }`，确认字段、顺序和数量。错误方法、未知 API、自动 HEAD 路由也需保持原行为。
6. Next 只初始化 Fastify，原生分发仅在正式版及源码启动时加载。监听层仍须区分两种来源。全进程只创建一套业务实例，后台任务仅启动一次。

启动顺序保留离线 `--reset-auth` 提前退出、监听前完成环境管理员初始化、密码重置 Socket 和飞牛端口占用处理。关闭时停止接收新请求并处理在途写入，停止调度，刷新配置和会话，释放连接池，关闭监听并清理 Socket。覆盖重复信号、启动中途失败及退出兜底。

## 5. 接口兼容清单

第 4 节仅列已迁移接口。继续从 `handleApi` 提取每个方法和路径，核对[正式版调用方](../app/www)及 [Next 调用方](../web/src)。每条记录包含访问策略、请求体限制、可选字段、默认值、响应体、状态码、关键响应头、持久化副作用、对应测试及当前处理器。

| 检查点 | 需要保留的行为 |
|---|---|
| 认证 | 仅显式放行健康检查和认证入口。初始化、登录、恢复、免登录仍验证预认证 CSRF。保留 `AUTH_CORRUPT`、`AUTH_SETUP_REQUIRED`、`AUTH_REQUIRED` 的顺序及状态码 |
| 会话 | 保留多条 `Set-Cookie`、Cookie 属性、代理信任和 `x-anirss-poll` 语义。已登录的 POST、PUT、DELETE、PATCH 先执行写请求检查 |
| JSON | 空体和纯空白按 `{}` 处理。数组、原始值、无效 JSON 返回兼容错误。比较缺失或不同 Content-Type、超限和中断连接的实际结果 |
| 错误 | 统一保留 `error`、`code`、必要的 `retryAfter` 与 `Retry-After`。覆盖 `BAD_BODY`、`BODY_TOO_LARGE`、`API_NOT_FOUND`。响应与日志不泄露凭据、令牌或完整配置 |
| 类型 | 区分输入、内部业务对象、脱敏输出。保留字段缺失、空值和默认值差异，核查 [Ajv 默认转换行为](https://fastify.dev/docs/latest/Reference/Validation-and-Serialization/)。请求体先禁用自动转换、静默删除和自动填值，查询串单独验证 |
| 配置 | 测试下载器同目标与跨目标密码继承、未配置实例、含密码的备份导入。生产环境仍禁止内置站点增删改，保留 `BASES_BUILTIN` |
| 缓存 | `/api/state` 保留 ETag、Vary、gzip 和 304 快速返回，命中时不调用完整状态重建。已声明 200 快照和 304 无正文，预编码 Buffer 不重复序列化 |
| 文件与网络 | 图片、封面、导出保留二进制和下载响应头。保留出站访问限制、路径授权、冲突检查及[硬链接计划](../app/server/hardlink.js)。验证失败时不覆盖原文件 |

按路由设置请求体上限，不能用单个全局值覆盖所有接口。

| 当前上限 | 适用范围 |
|---|---|
| 4 KiB | 初始化、登录、恢复、修改密码等显式限制为 4096 字节的认证操作 |
| 16 KiB | `PUT /api/auth/security` |
| 2 MiB | 普通 `readJson` 默认值，含媒体重命名 |
| 12 MiB | 补番种子上传、媒体库字幕预览与执行、配置导入 |
| 64 MiB | `POST /api/extras/:id/subs/upload` |

共享解析器已覆盖各档临界值、超出 1 字节、分块 UTF-8 和流中断。超限时内部报 413 并销毁请求。实测 2.0.30 和 2.0.31 的下载器连接测试在 2 MiB 时进入业务处理，多 1 字节时 Node 客户端收到 `UND_ERR_SOCKET`。其他接口迁移时仍需实测。

## 6. 发布产物与版本隔离

### 当前构建链和待验证项

[Next 组装脚本](../dev/build-next.py)的 `stage()` 同时服务 FPK 和 Docker 构建目录。正式版的 [FPK 构建](../dev/build-fpk.py) 和 [Dockerfile](../Dockerfile) 保持原有入口。

1. [后端构建器](../dev/bundle-server.js)在临时目录输出 `api.bundle.js` 和 `THIRD-PARTY.txt`，检查输入范围与外部依赖。正式版仍使用原有 `build:server` 和 `check:server`。
2. `npm run test:bundle` 在仓库外临时目录运行，禁用全局模块搜索。已验证 TCP、Windows 命名管道、真实会话、轮询与模拟过期、认证拒绝和错误响应。
3. CLI 和正则 Worker 独立配送。已验证重置密码、旧会话吊销、新密码登录，以及 Worker 的成功替换、超时、并发限制和退出后名额复用。Worker 依赖 `new Worker(__filename)`，不得合入主入口。
4. 组装时只复制校验通过的编译产物，排除原生分发器。逐文件核对解包后整个 server 目录的路径和内容，包括 API 包、许可文件、CLI 和 Worker。通过[测试专用监听器](../web/test-fastify.mjs)观察 Fastify 实际命中的路由，避免只凭 HTTP 结果判断是否迁移。
5. [Next CI](../.github/workflows/ci.yml) 已安装根目录和 web 依赖，包含独立包检查与 Next 镜像构建。Docker 构建目录已在临时 Linux 容器验证，原 Alpine 镜像和飞牛仍待补验。[正式发布](../.github/workflows/release.yml)未切换。
6. 全量 TS 化后再评估直接从 TS 多入口构建至 `dist/server`。移除已提交 JS 前，逐一切换[本地 Next 启动](../web/server.mjs)、源码启动、测试、打包、CLI 和发布脚本。保留 `tsc --noEmit` 与产物可重建检查。

### 避免打包破坏 Next 身份

[Next 组装脚本](../dev/build-next.py)目前在临时目录删除 `index.js` 的旧数据迁移调用，替换 `util.js` 中的应用名和版本，替换 `auth.js` 中三个 Cookie 名。局部打包初期保留这些文件及替换点。移动或打包其中任一文件前，同步切换身份配置和解包测试，禁止继续对压缩后的 JS 做正则替换。

建议各发布临时目录生成独立身份配置，由同一入口读取。身份配置缺失或不合法时，Next 包应拒绝启动，避免误用正式版设置。

| 检查项 | 正式版 | Next |
|---|---|---|
| 应用标识 | `anirss` | `anirss-next` |
| 飞牛端口 | 18181 | 18183 |
| Cookie 前缀 | `anirss_` | `anirss_next_` |
| 旧 QBRSS 数据迁移 | 保留原判断 | 禁止 |
| 前端来源 | `app/www` | 只使用 `web/dist` |
| 版本 | 跟随正式发布 | 应用内部版本与 FPK 升级序号分别管理 |

两套实例使用独立数据目录、端口、Socket 和 Cookie。飞牛端口不覆盖源码、开发或 Docker 的默认值。检查网关路径、Socket 权限、桌面入口、环境变量优先级和同机并行运行。Next 安装与升级期间用模拟旧目录验证不会导入正式数据。

## 7. 分阶段交付

BE 编号表示任务范围，部分阶段并行推进。下表按实际完成情况标注，详细提交见[迁移清单](NEXT-TODO.md)。每批补充测试，保留上一版可运行包。共享入口仍服务正式版和源码启动，暂时保留其旧处理分支。

| 阶段与编号 | 工作范围 | 当前进度或验收条件 |
|---|---|---|
| 0 · BE-001～007 | 接口和鉴权清单、对照测试、性能基线、发布入口、兼容性决策 | 接口/鉴权清单已补、旧新 TCP/Unix 对照和受控过期通过；2.0.97 飞牛稳态 RSS 增量 14.87 MiB，预热 304 P95 增幅超拟议线，暂不作为验收条件 |
| 1 · BE-010～019 | Node 24、依赖组合、局部打包、CLI、Worker、FPK、Docker、CI | Next 已组装验证解包及飞牛独立真实Alpine镜像构建/重启，正式fnOS安装及远端CI待验收 |
| 2 · BE-020～028 | 环境、身份、Cookie、旧数据开关、上下文、启动和关闭 | 已隔离身份并接入共享上下文。已验证关闭流程，待核对配置拆分范围 |
| 3 · BE-030～039 | 工厂、类型提供器、错误处理、认证、CSRF、解析器、双路由、inject 测试 | 已接入认证插件、写请求 CSRF、错误处理和双路由。下载器连接测试和配置保存已使用共享 JSON 解析器，已补充认证与状态缓存的 inject 测试 |
| 4 · BE-040～047 | 健康、日志、更新、站点查询、路径查询、下载记录查询、下载器状态、状态缓存 | Next 已接管 7 个 GET 和更新检查 POST，正式版仍保留原入口 |
| 5 · BE-050～058 | 下载器、代理、站点写操作、路径、搜索预览、订阅及动作、下载记录、图片 | 已接入下载器与代理的连接测试、配置保存、站点增删改、默认下载目录设置、媒体库预设增删改、搜索、RSS 预览及订阅列表、增删改、启停、重置、已保存追番预览、缓存读取和逐条跳过与恢复、检查、下载、元数据刷新、下载记录操作、图片与封面、地址解析及集数识别 |
| 6 · BE-060～069 | 补番、种子、字幕、硬链接、媒体库、重命名、备份、认证及会话管理接口 | 已接管补番查询、添加、种子上传、删除、硬链接、字幕库、本地媒体库及配置导出和导入。已覆盖密码恢复和会话 |
| 7 · BE-070～077 | 移除旧分发，收尾双监听、网关、静态资源、CLI、重置 Socket 和关闭 | 已核对 76 项分发及未匹配请求鉴权。Next 已移除旧分发，双入口、重启和升级通过，已验证 CLI、重置套接字、关闭流程、启动回滚和静态资源 |
| 8 · BE-080～087 | 完成剩余 TS、移除临时声明、整理目录、验证多入口构建、评审生成文件策略 | 已完成 TS-001～028，38 个共享模块均由 TS 生成，保留 TS 和生成 JS 同步提交。store-model.d.ts 是共享数据定义，继续保留 |
| 9 · BE-090～096 | 补齐响应模型，离线生成 OpenAPI 和前端类型，检查类型漂移，更新文档 | 76 项成功响应均有模型和运行时注册测试，已导出离线 OpenAPI 3.1 响应清单，`npm run generate:api` 生成前端声明，Next CI 在安装 web 依赖前执行 `npm run check:api` 只读检查漂移。前端会话模块已接入实际消费的已声明响应字段；兼容历史扩展视图，编译检查已接入字段；所有请求、查询、鉴权及错误离线元数据由 dev/openapi-contracts.js 补齐，运行时 Schema 仍仅响应，生产环境不暴露文档 |

阶段 8 的独立业务模块可并行推进。阶段 9 可单独发布。后续排期按剩余接口复杂度、打包和测试缺口重新估算。

## 8. 验证、回滚和交接记录

- 2.0.97 新增独立首次突发模式。每种状态各用新进程，登录后仅请求一次状态建立缓存，4 并发 500 次，四轮交替版本取 P95 中位数。与旧 performance 的 80 次预热、先 200 后 304 分开记录。Windows 200 从 2.50 到 2.16 ms，304 从 0.83 到 1.08 ms。飞牛 200 从 6.57 到 6.12 ms，304 从 1.14 到 1.54 ms（+35.09%），同次预热复测分别 7.28 到 7.89、0.85 到 0.94 ms。两地首次 304 均超拟议 +10%，保留待优化。飞牛临时目录已清理。

- 2.0.97 追加飞牛预热对照，按现行、候选、候选、现行顺序，各组独立与旧版跑四轮。候选仅在临时副本减少 Fastify onRequest 和状态响应的异步调用。304 P95 现行 0.92/0.90 ms，候选 0.92/1.09 ms，收益不稳定，未纳入代码。保留首次突发和预热波动风险。飞牛复查无本轮临时目录和测试进程。

- 2.0.97 飞牛 5 次启动中位数 93.74 → 222.83 ms（+129.09 ms），初次 500 请求突发 P95 为 200 5.11 → 8.16 ms、304 0.85 → 1.55 ms。两版 100 次 304 和 20 次缓存 200 均无额外重建，变更后各重建一次。各 120 秒轮询 480 次，P95 6.20 → 5.79 ms，旧版 RSS 79.47 → 80.38、Next 96.00 → 97.96 MiB，短测不能推断长期泄漏。实机核对 SHA256 后 `test-shutdown.js` 与 `test-fnos-isolated.js` 通过。

- 2.0.97 · `31bd14f`、`9a8a617`。同机飞牛 Node 24.15、i3-4160，按旧新、新旧、旧新交替，每次初始化后重启空闲 30 秒。旧版 [62.78, 62.82, 62.68]、Next [77.66, 77.58, 77.65] MiB，中位数 62.78 → 77.65（+14.87 MiB），1 秒 +14.88 MiB。对照 2.0.96 同日独立批次 +27.38 MiB。FPK 1238898 字节（较 2.0.96 增 6268 字节），JS 仅压缩空白，保留标识符。四轮次序平衡预热 P95，200 为 6.96 → 5.81 ms（−16.52%），304 为 0.86 → 0.98 ms（+13.95%）。304 仍超原 +10% 观察线。

- 阶段审查发现同一进程连续生成时，序列化器的内部 schema 编号未重置，已复现并改为临时入口独立加载生成器。`npm run test:bundle` 逐字节对比两次构建的 JS 和许可证。修正后 JS 与 2.0.97 包内 2412120 字节逐字节相同，Windows TCP 191、会话 10、旧→新和原目录回滚验证通过。

- 2.0.97 改用已锁定的 `fast-json-stringify@7.4.2` 在构建期生成独立响应序列化器，列为直接开发依赖，运行包仍自包含。按 Fastify 提供的 78 个响应分支去重为 61 个工厂，联合校验内联，缺失 schema 启动失败。保留接口契约和响应过滤。2.0.96 同机重新测量，30 秒冷重启空闲中位数旧版 62.73、Next 90.11 MiB。

- 蜜柑实站验收固定比较久留美 4059、Odd Taxi 电影 2789 和 TV 2431。漏项或无关单条结果会标记未完成，名称顺序覆盖发布组、RSS 链接和直属文字。`node dev/unit.js` 85 项及 `npm run lint` 通过，本次为离线回归。

- Windows / Node 24.22.2 · dev/test-bundle.js 在无监听的独立应用中验证公开、受保护及未匹配路由，模拟认证并检查 CSRF 先于查找、解析与删除（19bfe10）。使用真实状态缓存比对 gzip 解压与普通响应字节、ETag 和 304 空正文，验证构建失败返回脱敏 500，下一版本可恢复（129c9ca）。阶段审查后补测缓存预热后的匿名条件请求返回 401 且无 ETag，写请求显式声明 JSON。通过 npm run test:bundle 和 npm run lint。

### 现有命令

先核对根目录和 `web` 各自的 Node 版本和依赖目录。下表列出仓库已有命令，按变更范围组合执行。打包测试使用独立测试版本及可信旧包，避免覆盖留作回滚的产物。

| 目录 | 命令 | 用途 |
|---|---|---|
| 根目录 | `npm run typecheck:server`、`npm run check:server` | 严格类型和生成一致性。改动 TS 后先运行 `npm run build:server` |
| 根目录 | `npm run lint`、`npm test` | 代码检查、单测、烟测及性能行为 |
| 根目录 | `npm run test:ui` | 正式版前端回归 |
| 根目录 | `npm run test:deploy` | 独立运行包、Docker 文件布局、FPK 解包及旧数据迁移 |
| 根目录 | `python dev/test_ci_scope.py` | 修改 CI 分流时核对触发条件 |
| `web` | `npm test`、`npm run build:next` | Next 前端及实际打包。升级时追加 `-- --version <新版本> --upgrade-from <可信旧包路径>`，占位符需替换 |
| 根目录 | `npm run test:bundle` | 独立类型检查、打包、鉴权、查询、CLI 与 Worker 验证 |
| 根目录 | `npm run build:openapi`、`npm run generate:api`、`npm run check:api` | 离线输出响应清单、生成前端声明和只读漂移检查 |

`bundle:server`、`test:api`、`test:contract`、`verify:server` 仍为建议命令。实际构建器由 Next 组装脚本调用。

### 最近交付与验证

- Next 2.0.95 · c812d48：真实 TCP 测试隔离防护，只有已启动的子进程 stdout 精确公告该端口监听成功，才允许请求健康接口；校验健康 app/port/socket/ok 和子进程退出/信号。普通模拟数据的 qB 地址明确为空。新增抢占回环端口测试，两版均确认未请求假健康服务（foreignContacts: 0），重跑 191 组 HTTP 与 10 组会话边界均通过。 独立 GPT-6.2 Astra High 阶段3审查及 c812d48 定向复核通过，基线工作结项、性能门槛仍待处理。仅测试代码，先前性能与字节数据按当时同样禁用订阅/未触发 qB 的真实样本原样保留，不因探测防护修改而改写历史数值。
- Next 2.0.95 · 5b4c966：新增 `--mode idle --idle-seconds 30 --idle-samples 3`，已初始化的数据重启后比较 1 秒及 30 秒无请求、无强制 GC 的 RSS 中位数；`--mode latency` 对实际双进程各预热 500 个 200 和 500 个 304 请求，等 10 秒后以四并发交替版本及 200/304 次序，四轮每类 500 个请求，保留全部轮次并比较 P95 中位数。另 `--mode rollback` 调用现有 web/test-upgrade.mjs 的真实 v1.16.2→Next→原始目录回滚演练，并先写合成空 config，防止老入口自动探测宿主旧 QBRSS。Windows 回滚、check:api、lint、test:bundle 通过；飞牛实机最终 TCP 191 组、Unix Socket 130 组、受控会话 10 组均通过并清理。
- Next 2.0.95 · a09ac71：真实 TCP 业务对照扩至 191 组（增补导出、日志、qB 未配置状态、离线参数错误、下载记录/硬链接/下载器设置及重启写入；测试数据显式禁用真实 qB 地址，不测试外部网络探测）。新增 dev/compare-gateway.js，POSIX 真实 Unix Socket 130 组对照通过（保留/剥离网关前缀、转发 HTTPS 安全 Cookie、跨来源拒绝、网关 0660/重置 0600、SIGTERM 释放 Socket）。支持 compare-release.py --runner-output 将测试包和脚本移到隔离实机；--mode performance --soak-seconds N 测量 5 次冷启动、1000 个四并发请求、RSS/长期轮询，同时独立计数 100 次 304、20 次缓存 200 不重建，变更后仅重建一次。Windows 和飞牛的 300 秒/包测量已结束，最终数字和验收风险见后续记录。
- Next 2.0.95 · a0d2915：真实旧版/Next 解包入口通过 10 个受控时钟对照断言：短会话 24 小时、记住会话空闲 7 天、活跃仍绝对 30 天边界（边界前 1 ms 200、边界 401），状态轮询和鉴权状态不续期，真实非轮询访问续空闲但不延长绝对期限，退出重启可保留未过期会话而非已过期会话。仅测试进程预加载固定 Date.now，不改运行时源码、会话记录或宿主时钟。没有等待真实 30 天。
- Next 2.0.95 · 2fa11a4：新增 `python -X utf8 dev/compare-release.py dist/anirss-next-2.0.95.fpk`，从本地 v1.16.2 (dde2db7) 的 Git 对象重建确定性旧包，不切换工作区；以两个实际解包入口、自动临时数据目录/本地端口对照 176 组响应，涉及 76 条注册路由、匿名及登录后 CSRF 门禁、错误与读、ETag 304、订阅修改和媒体库路径写入/重启/删除、注销及再登录。比较状态、公开响应头、Cookie 名称身份及有效属性、JSON 和关键写入副作用；仅归一化断言后的运行动态值、测试路径/生成 ID、随机 token、独立身份及已文档化的 Next 代理新增默认七类 scopes。旧包 472215 字节，Next 1232231 字节；均为测试构建，不安装。受控过期、300 秒/包耐久与 POSIX 真 Socket 已在后续记录验证。
- Next 2.0.95 · 598c26b、fb5736d、842b63d：离线契约覆盖全部 66 路径/76 操作（41 个 JSON 正文、18 个忽略正文、17 个读取），含五档原始字节上限、查询、Cookie/CSRF 及公开错误。元数据仅用于离线导出和类型生成，所有 Fastify 路由仍只注册响应 Schema。与 c807b6e 对比 78 个此前声明响应的正文模型逐项一致，运行时源码无改动。通过 generate:api、build:openapi、check:api、web typecheck、lint、test:bundle、2.0.94 解包升级/重启及完整 Chrome 回归。未做 fnOS 实机安装。GPT-6.2 Astra High 独立审查后 cbe89b0 修正搜索无结果 404 SEARCH_EMPTY、备份导入忽略 renamePattern 并回用默认、RSS 预览仅布尔 false 关闭忽略大小写；新增断言，重新生成声明并通过 check:api、web typecheck 和 lint。 独立 GPT-6.2 Astra High 定向复核通过，阶段2结项。
- fb5736d · 普通写入及无正文动作已描述，保留来源校验、旧字段及业务转换。通过生成声明、漂移检查、web typecheck 和 lint。
- 598c26b · 账号、17 个读取接口及共享鉴权和错误的离线元数据。生成声明、漂移检查、web typecheck、lint 通过；仍需补齐其余写入接口。

- Next 2.0.94 · 59a31aa 接入搜索、媒体库、补番路径预览和下载器实时状态；c807b6e 将快照中的已建模字段、认证视图、连接配置、补番、下载、硬链接和日志响应接入生成声明。历史记录扩展字段及 qB 旧快照仍保留兼容显示类型；原始非标准日志不被改写，仅显示层筛出可渲染项，新增 Chrome 断言。通过 web 类型检查、check:api、lint，2.0.93 解包升级、重启及完整 Chrome 回归；最后纯类型调整已验证构建资源 SHA-256 不变。未做 fnOS 实机安装，GPT-6.2 Astra High 独立阶段审查通过（无阻断问题，独立 web 类型检查和差异检查通过）。

- Next 2.0.93 · 56a20d7 离线导出 66 条路径、76 个方法的成功响应清单；8b8ae07 生成前端声明及漂移检查；13a8d3b 将会话、登录安全、追番、媒体库、连接测试、字幕、导入和更新等接入生成类型，保留页面错误、加载及草稿状态；eb69a3a 将漂移检查接入 Next CI。通过 check:api、test:bundle、lint、CI 分流 5 项及 2.0.92 解包升级、重启和 Chrome 回归。GPT-6.2 Astra High 独立审查未发现阻断问题，核对生成声明与清单摘要一致及已接入调用的类型；未做 fnOS 实机安装，远端 Actions 未运行。
- Next 2.0.92 · 新增 36 个成功响应模型，累计 76/76。媒体库 8 项、补番与硬链接 11 项、连接设置与下载 9 项、搜索更新和日志 3 项、备份 2 项、状态与图片 3 项。3f083a4 逐条核对运行时注册。独立审查发现旧配置中的 qb 和 lastTest 可能为数组，已复现补番列表 500，2538ccb 修正模型并补测，重新打包后通过升级、重启和 Chrome 回归。注册检查不覆盖每个真实业务分支。受保护接口在清单测试中走匿名门禁，成功正文另由分组测试与 Chrome 回归验证。状态和备份通过真实隔离引擎生成样本，对照预编码内容和已注册的序列化器。通过 test:bundle、lint 和 2.0.91 解包升级、重启及 Chrome 回归，未做实机安装。
- Next 2.0.91 · 账号 9 项（c3e47a5）、RSS 与条目 5 项（7e7d362）、检查和补下 2 项（555e336）、追番读写与预览 7 项（4d63f36），新增 23 个成功响应模型，累计 40/76。独立审查未发现明确回归。test:bundle 的追番编辑与名称解析使用模拟返回，打包回归另由 web/test.mjs 调用实际接口，验证本地 RSS 名称解析和保存后刷新重读。通过 2.0.90 解包升级、重启和 Chrome 回归，未做实机安装。
- Next 2.0.90 · 媒体库预设（c4c11a8）和站点（d68f2a5）新增 7 个成功响应模型，累计 17/76。通过 2.0.89 解包升级、重启和 Chrome 回归，未做实机安装。
- Next 2.0.89 · 全部检查和清空下载记录（799dc6b）、删除补番与字幕（815ac3a）补齐成功响应模型，累计 10/76。通过 2.0.88 解包升级、重启和 Chrome 回归，未做实机安装。
- Next 2.0.88 · 删除接口（56979ff）、账号恢复和退出（1c6c9e8）补齐成功响应模型。通过 2.0.87 解包升级、重启和 Chrome 回归，未做实机安装。
- Next 2.0.87 · 共享产物按校验清单组装。通过 2.0.86 升级与浏览器回归，FPK 解包和 Docker 构建目录中的 46 个后端文件路径及内容一致。本机无 Docker CLI，未运行镜像。 通过 lint、test:bundle 和 dev/test_server_build.py（3 项）。独立审查后补测 stage_server 排除原生入口和本地文件。保留现有目录，避免影响源码直启、正式版发布、CLI 和 Worker 相对路径。

- Next 2.0.86 · `0721046` 等待全部 HTTP 监听就绪，启动失败时关闭已开服务；`2629a4c` 修正 fnOS 就绪判断与 PID 写入失败回收；`323fb1f` 验证监听回滚及静态资源。通过 typecheck:server、lint、verify、test:bundle、正式版 UI 6/6 和 2.0.85 升级。EX-007 两次失败及修复见 MIGRATION.md。fnOS 解包验证端口占用、网关父目录缺失、普通文件、活跃 Socket、CLI 和在途改密。cmd/main 验证 PID 写入失败、残留 Socket、指定回环地址和两轮启停。静态文件验证两种前缀、首页 CSP、gzip、ETag 304、HEAD、405、404。临时目录已清理。

- Next 2.0.85 · `ea51730` 修复退出时中断改密请求。2.0.84 在 fnOS 复现 ECONNRESET，升级包通过浏览器回归。实机验证 CLI 改密、SIGTERM 后延迟 600 毫秒发完正文返回 200、正常退出及套接字清理。SIGINT 遇到阻塞请求约 5 秒后退出码 1。临时目录已清理。 [POSIX 解包用例](../dev/test-shutdown.js)使用独立数据目录及套接字，Windows 构建跳过该用例。独立审查后，`e00a9ee` 等待权限生效，`13a1921` 取消首次调度定时器。通过 typecheck:server、lint、verify、test:bundle、正式版 UI 6/6（定时器修复前），最终包重跑 Next 升级和 fnOS 改密退出测试。

- Next 2.0.84 · `642330b` 按应用身份初始化唯一分发器，`b5c951d` 排除 native-api.js，解包时确认包内不含该文件。通过 2.0.83 升级和浏览器回归。fnOS 临时目录连续两次启动、验证网关和套接字权限、退出并清理。 test:bundle 使用共享 createHttpServer 覆盖 TCP 和本地套接字。通过 typecheck:server、lint、npm test、test:deploy、test:bundle 和正式版 test:ui（6/6）。独立审查未发现明确回归。

- Next 2.0.83 · 未匹配 API 在读取正文前完成鉴权。覆盖过期会话、错误方法、跨来源、CSRF、内置站点限制和资源查找。独立审查未发现鉴权顺序回归，已补测禁用自定义站点、站点及路径缺失。通过 test:bundle、lint、npm test、test:deploy（4/4，Windows 跳过 POSIX 生命周期）和 web 下 build:next 从 2.0.82 升级。fnOS 临时实例验证网关前缀保留及剥离、未知路径、错误登录方法、套接字权限及退出清理。

- Next 2.0.82 · Fastify 按注册表分发固定路径及单个 ID 路径。通过 2.0.81 升级回归及 fnOS 隔离解包测试，临时目录已清理。 `f95b8d8` 补齐网关匿名鉴权清单。Windows 通过 test:bundle、lint、npm test、test:deploy（4/4，跳过 POSIX 生命周期）及 web 下 build:next。fnOS 验证套接字权限、带前缀和剥离前缀的封面与订阅条目请求、认证状态、非法编码和退出清理。

- Next 2.0.81 · 认证与会话 11 个接口已接入 Fastify。通过 2.0.80 解包升级及浏览器认证回归，网关登录与退出验证 Cookie 路径。 登录前接口 17addc9，会话管理 e13c0e9。Windows 通过 npm run test:bundle、npm run lint、npm test 和 web 下 build:next。独立审查未发现明确兼容性缺陷，已补充 Cookie 断言。本轮未上机。

- 2.0.80 · TS-028 收尾。共享操作 `fda2f25`、原生 API `8af044c` 和启动入口 `7705533`。对照 `0e52bfd`，137 处路径及方法判断的顺序、Fastify 上下文的 80 个字段名一致。独立 GPT-6.3 Astra Low 静态审查未发现具体回归。
- Windows 通过 npm run typecheck:server、npm run lint、npm run verify（82 项单测、烟测、性能及部署 4/4，跳过 POSIX 生命周期）、npm run test:bundle、npm run test:ui（正式版 6/6）和 web 下 `npm run build:next -- --version 2.0.80 --upgrade-from ../dist/anirss-next-2.0.79.fpk`。FPK 1230489 字节，SHA-256 为 `5CFBBD032B2C2C9F59DBE73BBDB5D53E3446297E95EE69CA17444D7DB9DC15D2`。
- fnOS Node 24.15.0 临时解包，确认生成入口已移除旧目录迁移调用，模拟旧配置未导入。临时移走 api.bundle.js 时进程在监听前退出，恢复后仅监听 0660 Unix Socket。保留和剥离前缀两种请求通过首页、健康、鉴权与错误编码检查，SIGTERM 后套接字消失。已删除临时目录，未安装应用。

- 2.0.79 · TS-028 第三批 `6afc08c`、`0e52bfd`。Windows 通过 npm run lint、npm run verify（82 项单测，部署 4/4，跳过 POSIX 生命周期）、npm run test:bundle 和 web 下 npm run build:next -- --version 2.0.79 --upgrade-from ../dist/anirss-next-2.0.78.fpk。独立静态审查未发现兼容回归。fnOS Node 24.15.0 隔离解包仅监听临时 Unix Socket，核验 0660、尾斜杠跳转、保留及剥离前缀时首页和健康检查 200、未登录状态 401、错误编码 400。已停服并删除临时目录。

- 2.0.78 · TS-028 第二批 `29615a0`、`f6dec88`。Windows 通过 npm run lint、npm run verify（82 项单测、部署 4/4，跳过 POSIX 生命周期）、npm run test:bundle 和 web 下 npm run build:next -- --version 2.0.78 --upgrade-from ../dist/anirss-next-2.0.77.fpk。临时目录验证 CSS 更新后 gzip 与 ETag 更新，删除后返回 404。独立静态审查未发现兼容性或打包问题。

- 2.0.77 · TS-028 第一批 `4b393cb`、`0440f64`。Windows 通过 npm run lint、npm run verify（82 项单测，部署 4/4，跳过 POSIX 生命周期）、npm run test:bundle 和 web 下的 `npm run build:next -- --version 2.0.77 --upgrade-from ../dist/anirss-next-2.0.76.fpk`。fnOS Node 24.15.0 隔离解包验证离线重置拒绝 0644、接受 0600、只读首行及重新加载登录，已清理。

- 2.0.76 · `5d94e34`、`05944d6`、`5d78890`。容器改密控制通信和 CLI 完成迁移，缺少字符串用户名的成功响应按无效响应处理。构建器临时目录验证带解释器声明和普通手写文件均受保护、首行保留、重复构建一致及移除源码后检测孤立产物。首轮 Windows 部署测试随机选择 5061，Node fetch 返回 bad port，换端口复跑 4/4 通过。失败目录已删除。
- `553c102` 根据独立 GPT-6.3 Astra Low 审查修正回调无错误对象时的异常处理，验证返回通用 500 后可重试。最终通过 `npm run lint`、`npm run verify`（81 项单测、烟测、性能、部署 4/4，Windows 跳过 POSIX 生命周期）、`npm run test:bundle` 和 web 下的 `npm run build:next -- --version 2.0.76 --upgrade-from ../dist/anirss-next-2.0.75.fpk`。FPK 1229237 字节，SHA-256 为 `91BAE559775B3E86DB55B4B7532F3445F3581A27828ED0B6763506687B79174A`。
- fnOS Node 24.15.0 隔离解包，按容器方式创建可执行链接，验证参数错误、无法连接、拒绝开放目录、保留占用路径、套接字 0600、改密后会话吊销和重载登录。两轮均已清理，未安装应用或启动 Docker。

- 2.0.75 · `e1ce329`、`11ee05c`。Windows 通过 `npm run build:server`、`npm run typecheck:server`、`npm run lint`、`npm run verify`（80 项单测，部署 4/4，跳过 POSIX 生命周期）、`npm run test:bundle` 和 `npm run test:ui -- --only ui-subs-check`。bsdtar 多文件样例验证非零偏移、完整字节范围和空文件过滤。独立 GPT-6.3 Astra Low 静态审查未发现实质问题，未直接模拟 30 秒超时和 Worker 异常退出。
- web 执行 `npm run build:next -- --version 2.0.75 --upgrade-from ../dist/anirss-next-2.0.74.fpk`。首次解包浏览器测试在追番页退出，原因未确认，未改代码和断言，单独复跑升级、重启及解包交互均通过。FPK 1228988 字节，SHA-256 为 `402A109685A8E4DB9EC62193F28D84407234BC714D6D03E5DDAAFA96639D2D2E`。
- fnOS Node 24.15.0 在独立临时目录解包，验证随包 7z 解码器处理损坏文件、并发拒绝、再次解压及内容逐字节一致，主线程未加载解码器。未安装应用，已确认清理。

- 2.0.74 · `3d8753d`、`6d38881`、`f19a355`。对照 `c24bf63`，5 个导出名称、81 个原型属性名称及 144 组搜索归并和 RSS 统计结果一致。调度专项覆盖无下载器、到期顺序、并发上限、禁用项、去重、失败后继续出队及重新读取检查记录。
- Windows Node 24.22.2 通过 `npm run lint`、`npm run test:ui`（6/6）。并行运行时烟测与正式版 UI 共用 18080、18081，出现 EADDRINUSE。UI 结束后串行执行 `npm run typecheck:server && npm run verify && npm run test:bundle` 通过，含 79 项单测、烟测、性能及部署矩阵 4/4（Windows 跳过 POSIX 生命周期）。独立 GPT-6.3 Astra Low 阶段静态审查未发现迁移回归。
- web 执行 `npm run build:next -- --version 2.0.74 --upgrade-from ../dist/anirss-next-2.0.73.fpk`，升级、重启及解包浏览器测试通过。FPK 1228741 字节，SHA-256 为 `85A233B3BEBAD115673C16DFDA5335837B578B8D5FA2AE15E19295BDA576CE38`。
- fnOS Node 24.15.0 临时目录解包 2.0.74，用回环模拟 RSS 和 qB 执行 tick，检查期间再次触发未重复排队。首次提交 1 条磁力，落盘重建引擎后已有 1 条成功记录和 1 条已见记录，再次检查未提交。目录已删除，未安装应用。

- 2.0.73 · `d3b3f99` 与升级打包并行时后端联跑一次非零退出，具体原因未确认。未改断言，单跑独立包及串行复跑 `npm test && npm run test:bundle` 均通过。根据阶段审查补充批量字幕写入失败后的成功项保存与重启测试，限制任务标识为单个目录名。fnOS / Node 24.15.0 在隔离目录使用模拟下载器验证提交、自动入库、同名字幕替换、冲突计数及删除任务后媒体文件保留。临时目录已清理，未安装应用。
- `6d9e97e` 迁移补番模块。对照 `8dcf0e3` 的 288 组预设、季号、下载位置、入库开关和删除选项，路径预览、模拟提交、状态刷新和删除结果一致。

- `8dcf0e3` 同名字幕使用同目录临时文件替换，保留媒体库硬链接内容。模拟替换失败确认原字幕与记录不变，临时文件已清理。

- 2.0.72 · `520a9fd` 对照 `cbb1633` 的 360 组来源、代理、网关上下文结果及导出名称一致。根据独立审查补充 64 个会话满额时写入失败恢复最旧会话的断言，复跑 lint 和 73 项单元测试通过。新旧模块双向读取会话、吊销后重新加载通过。fnOS / Node 24.15.0 隔离加载解包认证模块，使用模拟网关请求和内存配置验证三种 Next Cookie 名称、子路径、Secure、会话文件 0600、重新加载及吊销。未安装应用，临时目录已清理。
- `9d46d9a` 模拟会话文件写入失败，创建与退出回滚，全部吊销已保存新版本时旧会话在重启后仍然失效。

- 2.0.71 · `cbb1633` 对照 `47b1084` 的 88 组字幕上传和重命名预览及校验错误，令牌仅比较格式。根据独立审查补充短标题与集号共存用例，限制后缀剥离范围，防止跨集误配。fnOS / Node 24.15.0 在 /tmp 与 /dev/shm 验证跨分区字幕复制、源文件变化与目标冲突后拒绝旧预览、正则替换及字幕跟随。两个临时目录已清理，未安装应用。
- `47b1084` 修复文字与正则替换时同集多版本字幕分组。覆盖字幕上传内容变化、同名冲突及删除原名失败时清理新增链接。

- 2.0.70 · `b56c5de` 以 `82389e9` 为对照，组合布局、重命名、偏移、季号和视频扩展名，108 组预览及校验错误一致。令牌使用进程随机密钥，仅比较格式。fnOS / Node 24.15.0 在 /tmp 与 /dev/shm 验证越界符号链接、目标目录被符号链接占用、跨分区阻止入库、源文件变化和重复入库。两个临时目录均已清理，未安装应用。
- `2ece7f7` 验证空授权列表、授权根去重和越界拒绝，源文件变化或目标被占用后旧预览返回 409，重新预览保留冲突文件，重复执行识别同一 inode。

- 2.0.69 · `82389e9` 对照 `e31c216` 的 384 组季目录和镜像规划结果一致，导出名称和 5000 文件截断边界一致。fnOS / Node 24.15.0 在 /tmp 与 /dev/shm 隔离验证跨分区字幕复制、视频拒绝复制、已有同名文件保留，同分区 inode 一致且重复执行幂等。两个临时目录清理后已检查不存在。未验证安装用户 ACL。
- `e31c216` 模拟 EXDEV 与目标并发创建，确认仅允许复制的文件回退复制，保留已存在目标，并在冲突和错误同时出现时报告实际失败原因。

- 2.0.68 · `466ba9c`、`187c866` 完成 TS-018～019。以 `36a9724` 为对照，组合 4 种认证状态、4 种字幕偏移和 3 种旧媒体库绑定，共 48 组配置。固定时间后落盘内容和重启数据一致。[单元测试](../dev/unit.js) 新增同步写入失败及重试，核对内存引用、修订号、更新时间和磁盘内容。
- `74d4d38` 修复本轮独立审查发现的旧版兼容问题。原配置缺少 videoExts 或值为 null 时沿用 1.8.0 的 extensions，显式空字符串仍优先。验证保存时清除旧字段并重启复读。已被旧版覆盖且无备份的值无法自动恢复。

- 2.0.67 · `dcb0fea` 接管[配置导出与导入](../server/pilot/backup.ts)，`36a9724` 完成 TS-017。2.0.66 与新模块在本地密钥、环境变量和外部密钥文件三种方式下双向互读通过。独立审查一次后加强升级断言，重新解包两版 FPK 验证重启后本机密码原值保持不变。
- fnOS / Node 24.15.0 隔离运行解包服务，通过带前缀的 Unix socket 请求验证导出脱敏、缺少 CSRF 凭据时拒绝导入、忽略跨目标密码及重启持久化。socket 权限 0660，密钥文件 0600。未安装应用，临时目录已清除。

- 2.0.66 · `1cbffc4`、`1d8347c`、`8cd3e1c` 接管媒体库 8 条 POST。对照 2.0.65 与 2.0.66 的解包服务，字幕导入两条接口 12 MiB，其余六条 2 MiB。上限处均进入业务校验，超出 1 字节时均关闭连接，随后服务仍可访问。
- fnOS x86_64 / Node 24.15.0 隔离解包，临时 Unix Socket 与模拟授权根验证目录上界、越界拒绝和 CSRF 拒绝。预览后修改源文件，执行返回 409，文件名不变；重新预览后正则重命名成功，内容保留。临时目录已清理，未测试正式安装 ACL。
- 2.0.65 · `23dac94` EX-008、EX-009 验证字幕上传、模拟链接抓取、文件名编码、清空范围和损坏压缩包提示。fnOS 隔离解包复测通过，临时目录已清理。另在 Windows 对照 2.0.64 与 2.0.65，12 MiB 种子和 64 MiB 字幕 JSON 在上限处均进入业务校验。超出 1 字节时两版均关闭连接，未观察到完整 HTTP 413 响应，随后仍能读取列表。
- 2.0.64 · `3134d89` EX-006、EX-007 验证全局与单任务硬链接设置、目录探测、重复执行。fnOS x86_64 隔离解包使用模拟下载器和临时文件，确认源文件与目标 inode 相同，第二次执行报告已存在。未验证跨文件系统及安装用户的 ACL。
- 2.0.63 · `dc2901d` 接管磁力和种子提交，`1701d7d` 接管删除。通过 2.0.62 升级和重启验证。fnOS x86_64 / Node 24.15.0 仅解包后端，以 Unix Socket、临时数据和回环模拟下载器验证新增、去重、读取、重启、删除及正则 Worker。单传 deleteFiles=true 未调用下载器。临时目录已清理。
- 2.0.62 · `5af31fc` 补番查询与 TS-016 已通过独立包和部署矩阵。以干净的 `b2d72fb` 重建 2.0.61 对照包，升级、重启和解包 Chrome 测试通过。Windows 部署矩阵未运行 POSIX 生命周期脚本。

- 2.0.61 · `2aa958e` 接管 DL-004 允许重下，`1a8e1c9` 接管图片和封面，`a935576` 接管地址解析和集数识别，`3678b36` 完成 TS-015 更新检查。从 2.0.60 升级、重启及解包 Chrome 回归通过。
- 在 Ubuntu 22.04 上分别解包两版，用断网的 qBittorrent 5.2.3 容器验证允许重下后已见数减少 1，重启后保持不变。再次提交返回 `duplicate`，下载器仍只有一个任务。通过回环服务核对番剧名称优先取元数据、缺失时回退到 RSS 标题，以及集数、图片和封面的字节与响应头。
- 类型检查、Lint、后端和打包测试通过，部署矩阵 4/4、UI 回归 6/6 通过。独立审查未发现接口兼容性问题。
- 本地包 1224972 字节，SHA-256 为 `2F364EDEE9FC1541B15E54B62284ABB3E9866869E28896B75A70C0ABE0960D53`。

- 2.0.60 · `6f311d2` 接管 DL-003 下载重试，`98b2bcc` 验证下载器拒绝后再次重试成功、记录 ID 不变且错误清空。web 下执行 `npm run build:next -- --version 2.0.60 --upgrade-from ../dist/anirss-next-2.0.59.fpk`，升级、重启及解包 Chrome 回归通过。
- Ubuntu 22.04.5 / Node 24.15.0 校验两包摘要后分别解包，经 Unix Socket 网关验证 401、403、404、忽略非法正文、已跳过和并发提交保护。使用回环模拟失败服务和独立断网的 qBittorrent 5.2.3 容器，确认失败后沿用原记录重试成功、重启后本地重复返回 409 DUPLICATE、下载器重复返回 200 且 ok=false，唯一任务哈希与测试磁力链接一致。未进行种子传输。
- 本地包 1224787 字节，SHA-256 为 `0ED285E917E0BEF5DDBA65288E6333EC0CB4112D80385B97DE0BDC73E75C823F`。

- 2.0.59 · `81dde46` 接管 DL-005 清空下载记录，`b6adcc0` 用 Chrome 核对取消、确认、清空数量和追番已见计数。在 web 执行 `npm run build:next -- --version 2.0.59 --upgrade-from ../dist/anirss-next-2.0.58.fpk`，升级、重启与解包 Chrome 回归通过。
- Ubuntu 22.04.5 / Node 24.15.0 校验两个 FPK 摘要并分别解包。各使用独立数据、回环 RSS 和禁用外网的临时 qBittorrent 5.2.3 容器，经 Unix Socket 网关验证 401、403、忽略非法正文、连续清空返回 1 和 0。重启后历史为空，已见计数及下载器任务哈希保持。再次手动下载时本地历史已不再拦截，下载器识别重复任务。未进行种子传输。
- 本地包 1224891 字节，SHA-256 为 `20103BEF04F21A828D5D835AC1CAD58F48CA333B9E48A74FF59CD8A29AE45FD2`。

- 2.0.58 · `8e2be58` 接管 SUB-011 全部检查，`caf2baa` 验证全部暂停时 Fastify 返回 202 且四项计数均为零。web 下执行 `npm run build:next -- --version 2.0.58 --upgrade-from ../dist/anirss-next-2.0.57.fpk`，升级、重启和解包 Chrome 回归通过。
- Ubuntu 22.04.5 / Node 24.15.0 核对两包摘要，隔离解包后经 Unix Socket 网关验证 401、403、空列表和忽略非法正文。回环 RSS 阻塞时 4 条启用、1 条暂停，首次 started=4、checking=2、queued=2，重复请求 started=0，放行后仅启用项各抓取一次。重启后启用状态保留。
- 2.0.58 另用禁用外网的临时 qBittorrent 5.2.3 容器验证。模拟 RSS 新增一条测试磁力链接，连续两批完成后仅一条下载记录，WebAPI 返回的唯一任务哈希匹配。未进行种子传输。
- 本地包 1224722 字节，SHA-256 为 `6339A22FDD3A4A6A3328D1EC605DB5186954C0F5CDB7CA8BDC958F3AE5F5AEEE`。

- 2.0.57 · `d2d0010` 接管 SUB-002 番组信息刷新，`c1de40e` 避免 Next 刷新失败时把上游正文写入元数据和日志。已有历史记录不做批量改写。Chrome 验证无主页、上游失败、重新刷新成功和 Fastify 实际分发。
- 在 web 执行 `npm run build:next -- --version 2.0.57 --upgrade-from ../dist/anirss-next-2.0.56.fpk`，升级、重启与解包 Chrome 回归通过。
- Ubuntu 22.04.5 x86_64 / Node 24.15.0 校验两包 SHA-256 并隔离解包。经 Unix Socket 网关验证 401、403、404、忽略非法正文、只选图片时直连、选择番剧信息时走模拟代理、直连地址优先、502 和恢复。2.0.56 会回显并保存模拟上游正文，2.0.57 的响应、元数据及日志均无该片段，重启后再次核对。
- 本地包 1224653 字节，SHA-256 为 `A0D140F5820C491B63BAEE0EBB3BF0B290437D905ADCA628A25FC90424121757`。

- 2.0.56 · `c881ff3` 接管 SUB-014 单集下载，`941c953` 在 Chrome 核对缺少 key、条目不存在、已跳过、成功、重复及失败响应，确认解包服务实际走 Fastify。
- 在 web 执行 `npm run build:next -- --version 2.0.56 --upgrade-from ../dist/anirss-next-2.0.55.fpk`，升级、重启与解包 Chrome 回归通过。
- Ubuntu 22.04.5 x86_64 / Node 24.15.0 上核对两包 SHA-256，分别解包并用独立数据、模拟 RSS 和 qBittorrent 经 Unix Socket 网关验证。两版均通过 401、403、404、非法 JSON、缺少 key、跳过与恢复、首次提交和重启去重。强制下载仍识别下载器已有任务，模拟下载器拒绝添加（415）时接口返回 200、ok=false、record.status=failed。
- 本地包 1224251 字节，SHA-256 为 `A9BA1005507EBDC36079AD2CF3EE8FE626D22E6D46D4ABA54D41BD337F6402BD`。

- 2.0.55 · `4b4427c` 接管 SUB-014 补下现有匹配，`f8fb8c6` 验证检查期间返回 409、用户取消和确认后的实际分发、重复统计及模拟下载器提交次数。
- 在 web 执行 `npm run build:next -- --version 2.0.55 --upgrade-from ../dist/anirss-next-2.0.54.fpk`，升级、重启与解包 Chrome 回归通过。
- Ubuntu 22.04.5 x86_64 / Node 24.24.0 实机校验两个 FPK 的 SHA-256 后分别解包。独立数据、回环模拟 RSS 和 qBittorrent，通过 Unix Socket 与网关前缀核对 401、403、404、409，非法 JSON 正文被忽略。首次补下添加 1 次，重启后会话及已见保留，再补下返回 downloaded=1、duplicates=1，两版各自累计只添加 1 次。
- 本地包 1224144 字节，SHA-256 为 `2A7990E2C690E036DE95AA2784EE06CAFE8F9A6D6425105B1510ED5806FE0045`。

- 2.0.54 · `8790939` 接管 SUB-011 单条追番检查。`adbda1f` 用回环 RSS 暂停首次检查，验证第二次返回 409，首次随后返回 200、总计 151 条、明细 150 条且未下载。解包 Chrome 确认手动检查也经过 Fastify。
- 在 web 执行 `npm run build:next -- --version 2.0.54 --upgrade-from ../dist/anirss-next-2.0.53.fpk`，升级、重启及 Chrome 回归通过。对照包从 `c60ca45` 重建，首次状态轮询预期 304 实得 200，隔离工作树原样重跑通过。
- 本地包 1224585 字节，SHA-256 为 `8A6E684741D063C0EB83D5441E78704820BFC1D2FF030976C17A5E6BF9D770D7`。

- 2.0.53 · `fa903b4` 接管逐条跳过与恢复。在 `web` 执行 `npm run build:next -- --version 2.0.53 --upgrade-from ../dist/anirss-next-2.0.52.fpk`，升级、重启和解包 Chrome 回归通过。测试包共 1224017 字节，SHA-256 为 `321D2DD923B1B95B4131A6E45FC20FAC596669032541F517C780F8A50A9FD47D`。
- fnOS x86_64 / Node 24.15.0 隔离解包验证了带前缀的 Unix Socket 请求、跳过后缓存更新、两次重启后的会话和条目状态。使用模拟 RSS，未安装或替换应用。详见[迁移清单](NEXT-TODO.md)。
- 2.0.52 · `ca4d3ed` 接管缓存读取。空缓存保持原响应结构，151 条模拟数据返回前 150 条，仍报告总数 151 和截断标记。
- 2.0.51 · `8c0deb5` 接管已保存追番预览，验证过滤结果和缓存一致，保留已见状态。2.0.50 · `0684fc0` 接管重置，验证清空已见和解除去重后仍保留下载历史。
- 2.0.49 · `e3474b3` 接管启停，2.0.48 · `8c0ffba` 接管订阅增删改。这两批升级演练分别以 `5e3ba68` 和 `b657869` 源码组装旧服务。2.0.50 至 2.0.53 均使用前一版 FPK 验证升级。

- 2.0.47 · `baf26f6` 在 TS 代理模块统一处理范围，`f1c5703` 在手写 JS 引擎、字幕和更新检查中标明业务类别。`b1b06d0` 增加 Next 选项，`0369643` 验证保存回读、还原、RSS 直连与代理及地址绕过。
- 在 `web` 执行 `npm run build:next -- --version 2.0.47 --upgrade-from ../dist/anirss-next-2.0.46.fpk`，旧配置默认全选，部分选择重启后保留。使用本地模拟代理，未连接外部站点。
- 仅组装包身份 `anirss-next` 或 Next 开发入口设置的 `ANIRSS_NEXT_DEV=1` 启用。搜索列表和字幕组查询用 search，详情页用 metadata。代理测试不受范围限制。后续迁移 updates.js 时保留 `proxyFor('updates')`。
- 本地包 `dist/anirss-next-2.0.47.fpk` 为 856801 字节，SHA-256 为 `61D215C6F199774EAD1B6778F41389D8A2334C350DD9F9D7195892007E1EF323`。保留 2.0.46 用于回滚。

- 2.0.46 · `f44ab9a`、`a214882` 核对升级前后的订阅 ID 和公开字段，仅排除动态时间 now。`2cafdfd` 将 `GET /api/subs` 接入 Fastify，覆盖鉴权失败时不读取、空列表、多条顺序、忽略 limit、隐藏 seen 和精确分发。
- 在 `web` 执行 `npm run build:next -- --version 2.0.46 --upgrade-from ../dist/anirss-next-2.0.45.fpk`，升级、重启与解包 Chrome 回归通过。补充 ID 断言后重新解包验证升级通过。
- 本地包 `dist/anirss-next-2.0.46.fpk` 为 855953 字节，SHA-256 为 `1AC3429FB1F6490455238B3406C1E1CBF6DB85ABDB44E07ECE8554088B5E6DCA`。保留 2.0.45 用于回滚。

- 2.0.45 · `b78bcc6` 补测会话过期后仅重登一次、Cookie 更新和 TCP 连接复用。`cb08a2a` 将 qBittorrent 客户端迁移到 TypeScript，保留生成 JS 和 CommonJS 导出。
- 在 `web` 执行 `npm run build:next -- --version 2.0.45 --upgrade-from ../dist/anirss-next-2.0.44.fpk`，升级、重启与 Chrome 回归通过。
- Ubuntu 22.04、Docker 27.3.1 上验证 Next Docker 构建目录。Docker Hub 连接中断，改用临时 scratch 镜像，包含经 SHA-256 校验的官方 Node 24.24.0 和 Ubuntu 运行库。关闭外网，根文件系统只读，独立数据卷归 UID 1000。通过健康检查、模拟下载器认证和状态查询、磁力及文件提交、配置加密、SIGTERM 正常退出和重启回读。TCP 与 Unix Socket 均通过带前缀和无前缀的健康检查及匿名访问拦截。原 Dockerfile 的 Alpine 构建仍待验证。
- 本地包 `dist/anirss-next-2.0.45.fpk` 为 855959 字节，SHA-256 为 `665DF36C0D5CDB9159DFAA43CB1F10BE161F96F9C93017DC18236BFA33CE1588`。保留 2.0.44 用于回滚。

- 2.0.44 · `c1cf57b` 接管 `POST /api/preview`，复用共享 JSON 解析器和 `engine.previewInput`。`9afdf64` 验证保留 NOT_A_FEED 固定提示，其他 5xx 隐藏详情并仅记录失败状态。`5163069` 验证 Fastify 实际分发、错误输入和 151 条数据的匹配统计及截断。
- 在 `web` 执行 `npm run build:next -- --version 2.0.44 --upgrade-from ../dist/anirss-next-2.0.43.fpk`，升级、重启和 Chrome 回归通过。模拟 RSS 对照 13 组请求，覆盖 CSRF、非法 JSON、地址、正则、非 RSS 内容和重定向。归一化模拟地址并排除抓取时间后，状态码、Content-Type、Cache-Control 及 JSON 一致。
- 本地包 `dist/anirss-next-2.0.44.fpk` 为 855856 字节，SHA-256 为 `B2BF7EC2FC64B5EC3834B1A59B60EBC64DE3F7DC2A29D776B388069E91E53FF7`。保留 2.0.43 用于回滚。

- 2.0.43 · `25c6503` 补测逐跳校验、重定向上限和流式响应字节边界。`c833b93` 修复全局代理开启时 `proxy: null` 引发的空对象错误，空值沿用全局代理和绕过规则。`49330ed` 迁移出站 HTTP，保留生成 JS 并移除临时声明。
- 在 `web` 执行 `npm run build:next -- --version 2.0.43 --upgrade-from ../dist/anirss-next-2.0.42.fpk`，升级、重启和 Chrome 回归通过。解包后对照 16 组本地 HTTP 请求，普通响应、gzip、Brotli、deflate、原始 deflate、损坏压缩数据、重定向和上游错误在两档大小限制下结果一致。
- 本地包 `dist/anirss-next-2.0.43.fpk` 为 855754 字节，SHA-256 为 `9CC31C40FFEEDDE4D478F2CEDCF73E781E05715FA840A7F376D77D83741AB07F`。保留 2.0.42 用于回滚。

- 2.0.42 · `83b89dd` 接管 `GET /api/search`，保留重复参数、两阶段缓存和部分结果。`294eb0f` 在解包进程验证鉴权、关键词边界、共享抓取、RSS 中断与上游错误脱敏。`f866861` 统一日志与响应状态判断。保留 SEARCH_TIMEOUT、SEARCH_FAILED 和 NOT_A_FEED 提示，其他 5xx 保留错误码并隐藏详情，HTTP_STATUS 不再回显上游响应片段。
- 在 `web` 执行 `npm run build:next -- --version 2.0.42 --upgrade-from ../dist/anirss-next-2.0.41.fpk`，升级、重启和 Chrome 回归通过。模拟站点对照 10 组查询，覆盖无效输入、无结果、core、full 和重复参数。归一化站点 ID、地址并排除时间戳和耗时后，状态码、Content-Type、Cache-Control 及 JSON 一致。
- 本地包 `dist/anirss-next-2.0.42.fpk` 为 855714 字节，SHA-256 为 `949D4A7CD0A5DDEC199FC500024CF946E4FA49EB51E2453BD93C7F5C804F233F`。保留 2.0.41 用于回滚。

- 2.0.41 · `4acf279` 补充代理配置和请求分流基线，`0a5f59b` 将 `proxy.js` 迁移到 TypeScript 并保留生成 JS。与旧版对照 432 组配置，规范化、公开字段、绕过规则及适用的 HTTP 代理请求方案一致，保留 13 个导出名称。
- 在 `web` 执行 `npm run build:next -- --version 2.0.41 --upgrade-from ../dist/anirss-next-2.0.40.fpk`，升级、重启与 Chrome 模拟 HTTP、SOCKS5 代理回归通过。
- 本地包 `dist/anirss-next-2.0.41.fpk` 为 855419 字节，SHA-256 为 `BD6D08DEC1B013582555697436737E3FF18150EB090488EED31233FA05737144`。保留 2.0.40 用于回滚。

- 2.0.40 · `bc9feee` 接管 `PUT /api/paths/:id` 和 `DELETE /api/paths/:id`，沿用原有预设校验与删除保护。`a826a29` 验证 Fastify 实际分发、查找先于解析、关联追番、重复删除和重启持久化。
- 在 `web` 执行 `npm run build:next -- --version 2.0.40 --upgrade-from ../dist/anirss-next-2.0.39.fpk`，升级、重启和 Chrome 回归通过。新旧包对照 13 组请求，覆盖 CSRF、编码路径、长 ID、默认目录、非法输入、修改及删除。归一化生成的 ID 和时间戳后，状态码、Content-Type、Cache-Control、JSON 及每次操作后的预设状态一致。
- 本地包 `dist/anirss-next-2.0.40.fpk` 为 855370 字节，SHA-256 为 `A5C4EE053F51D3F23E213E86C39515325A9EED5EB146620780AB018E1CC8D523`。保留 2.0.39 用于回滚。

- 2.0.39 · `9acd8f1` 接管 `POST /api/paths`，沿用共享入口的校验和保存逻辑。`f0d76d7` 验证 Fastify 返回 201、无效输入不写入、新预设不改变默认目录及重启持久化。
- 在 `web` 执行 `npm run build:next -- --version 2.0.39 --upgrade-from ../dist/anirss-next-2.0.38.fpk`，升级、重启和 Chrome 回归通过。新旧包对照 12 组请求，覆盖 CSRF、名称长度、根目录、布局及旧版模板。分别验证生成的 ID、时间戳和回读内容后，排除 ID 和时间戳，状态码、Content-Type、Cache-Control 及 JSON 一致。
- 本地包 `dist/anirss-next-2.0.39.fpk` 为 855320 字节，SHA-256 为 `D71C36D57C9DF363609AE4E009D8603C2E7F111BBDEE21587B26822C72F4C8AA`。保留 2.0.38 用于回滚。

- 2.0.38 · `5aaa149` 接管 `PUT /api/paths/default-download`，与原入口共用校验和保存逻辑。`8540a1e` 验证选择、切换、清除、无效输入不改变原值，以及设置和清除后的重启持久化。
- 在 `web` 执行 `npm run build:next -- --version 2.0.38 --upgrade-from ../dist/anirss-next-2.0.37.fpk`，升级、重启和 Chrome 回归通过。新旧包对照 12 组请求，归一化模拟媒体库 ID 后，状态码、Content-Type、Cache-Control、JSON 及每次请求后的默认目录一致。
- 本地包 `dist/anirss-next-2.0.38.fpk` 为 855276 字节，SHA-256 为 `78AA7BB242CF88EB55CC31C24EE18E97AC45DFB82BB5C89ABE0F6A6E60B399BC`。保留 2.0.37 用于回滚。

- 2.0.37 · `b80be11` 接管 `DELETE /api/bases/:id`，沿用原有删除逻辑和单段 ID 解码规则。`982b193` 验证 Fastify 实际分发、默认禁写、引用冲突、忽略无效正文、重复删除与重启持久化。
- 在 `web` 执行 `npm run build:next -- --version 2.0.37 --upgrade-from ../dist/anirss-next-2.0.36.fpk`，升级、重启和 Chrome 回归通过。对照包从 `cc24338` 重建。9 组请求覆盖 CSRF、编码路径、长 ID、删除及重复删除，状态码、Content-Type、Cache-Control 和 JSON 一致。
- 本地包 `dist/anirss-next-2.0.37.fpk` 为 855209 字节，SHA-256 为 `777AD10F8050B5F63CEDC203E45E716F7F905ED472A5A5A50FB9034B946FA46F`。本次重建的 2.0.36 对照包 SHA-256 为 `1E2ABB672550FB80360FADA30F47A0BB72D32B719C332F885851720A30C56111`，与下方历史包不同。

- 2.0.36 · `7aaf793` 接管 `PUT /api/bases/:id`，宿主只转发单段 ID 并重新编码参数，避免二次解码。`4e69a84` 验证禁写和站点查找先于正文解析、改名不影响追番、改地址后相对路径同步与重启持久化。
- 在 `web` 执行 `npm run build:next -- --version 2.0.36 --upgrade-from ../dist/anirss-next-2.0.35.fpk`，升级、重启和 Chrome 回归通过。新旧包对照 11 组开发模式请求，覆盖编码斜杠、长 ID、非法输入和更新，状态码、Content-Type、Cache-Control 及 JSON 一致。
- 本地包 `dist/anirss-next-2.0.36.fpk` 为 855137 字节，SHA-256 为 `872F828FE77A2B1E60C9F39FB6CB3392CDADD87FCBA1BDC2ADC7CFF287B4D4FA`。

- 2.0.35 · `00f0f98` 接管 `POST /api/bases`，`95ca246` 验证默认禁写先于 JSON 解析、开发模式地址校验、201 响应、重启持久化和 Fastify 分发。
- 在 `web` 执行 `npm run build:next -- --version 2.0.35 --upgrade-from ../dist/anirss-next-2.0.34.fpk`，升级、重启和 Chrome 回归通过。两包另对照 9 组开发模式请求，覆盖空正文、非法 JSON、名称和地址校验、备注截断与创建。核对动态 ID 和时间戳后，其余响应字段、状态码及关键响应头一致。
- 本地包 `dist/anirss-next-2.0.35.fpk` 为 854793 字节，SHA-256 为 `952B68B6AEA4413CF5C3103D5B2F770475D5ECEF85AC9574551D078ADD039D40`。

- 2.0.34 · `3608b50` 接管 `POST /api/proxy/test`，`5d70773` 在浏览器中验证 HTTP、SOCKS5、认证失败、响应脱敏和 Fastify 分发。
- 在 `web` 执行 `npm run build:next -- --version 2.0.34 --upgrade-from ../dist/anirss-next-2.0.33.fpk`，升级、重启和 Chrome 回归通过。另用本地模拟代理对照两包，成功和 20 秒超时响应去除 `at`、`durationMs` 后一致。
- 本地包 `dist/anirss-next-2.0.34.fpk` 为 854636 字节，SHA-256 为 `84D29F319AB908F6471B6D570C16211223F6C27D3B1716208DE44741CBFA3446`。

- 2.0.33 · `8fd0673` 接管 `PUT /api/proxy`，`70fd86b` 验证解包后请求由 Fastify 处理。旧包保存的密码在同目标下保留，端口越界时归零并清除密码，另覆盖主动清除、禁用、重启重载和配置文件无明文密码。
- 从 `32a2257` 重建 2.0.32 对照包。在 `web` 执行 `npm run build:next -- --version 2.0.33 --upgrade-from ../dist/anirss-next-2.0.32.fpk`，升级、重启和 Chrome 模拟 HTTP/SOCKS5 代理回归通过。
- 本地包 `dist/anirss-next-2.0.33.fpk` 为 854612 字节，SHA-256 为 `8AC4C192C0B997EFA796CA04079A5C6B01A3747D0AC3EBAA63D619379254EC3F`。

- 2.0.32 · `3ec3b8e` 接管 `PUT /api/qb/config`，复用原有鉴权、JSON 解析和配置保存逻辑。`f143790` 核对解包后保存请求由 Fastify 处理，验证同目标保留密码、切换用户清除密码、重启后配置保持及配置文件无明文密码。
- 在 `web` 执行 `npm run build:next -- --version 2.0.32 --upgrade-from ../dist/anirss-next-2.0.31.fpk` 通过升级、重启与 Chrome 回归。新旧包对照 15 组保存请求，覆盖 CSRF、错误输入、密码保留与清除、切换地址和 2 MiB 边界。归一化模拟端口后响应一致，超限 1 字节均断开连接。另用同一临时数据目录验证旧包保存的已验证配置在新包可复用密码连接，切换用户名后密码和验证记录均清除。
- 本地包 `dist/anirss-next-2.0.32.fpk` 为 854475 字节，SHA-256 为 `77E481D1EBE5D74DC031586EB80428360135114FA563BA33C5BFCADD0662036B`。保留 2.0.31 用于回滚。

- 2.0.31 · `f8ae784` 提取共享 JSON 解析器并保留生成 JS，`3042d0e` 将 `POST /api/qb/test` 接入 Fastify。`fa96aaa` 从解包进程确认 403、400、200、502 均由新路由处理，`167ae3f` 补测登录失败、超时和未知异常脱敏。
- 在 `web` 执行 `npm run build:next -- --version 2.0.31 --upgrade-from ../dist/anirss-next-2.0.30.fpk` 通过升级、重启与 Chrome 回归。使用随机端口模拟下载器，新旧包 12 组请求结果一致，覆盖空正文、不同内容类型、非法 JSON、CSRF 和默认 2 MiB 边界。
- 本地包 `dist/anirss-next-2.0.31.fpk` 为 854425 字节，SHA-256 为 `41202C2DED40AAFA96DB209AEF663E06B6A9FA0F2842427ED6B77B07ACFBF520`。保留 2.0.30 用于回滚。
- 既有风险：`QB_NETWORK` 的提示可能包含完整地址，地址中的用户信息或查询串可能进入日志及响应。本次未更改地址格式，仍需单独处理日志和响应脱敏。测试必须显式指定模拟地址，避免空配置连接默认端口。

- 2.0.30 · `9f0359e` 按方法与路径分发，复用会话、来源和 CSRF 校验。`cf66842` 接管 `POST /api/updates/check`，仅该接口忽略请求体，沿用原有检查器的并发合并、5 分钟成功缓存与失败重试。`3b394f6` 在解包进程模拟发布源，确认 Fastify 实际处理 403 和 200。
- 在 `web` 执行 `npm run build:next -- --version 2.0.30 --upgrade-from ../dist/anirss-next-2.0.29.fpk` 通过升级、重启与 Chrome 测试。新旧包对照 12 组请求，涵盖初始化前、匿名、CSRF、来源、错误方法、上游失败、重试和缓存，状态码、关键响应头与 JSON 一致。
- 本地包 `dist/anirss-next-2.0.30.fpk` 为 853961 字节，SHA-256 为 `E4A25106E5926CEB27C5568542C038470E28737EF538B331CA115683A4F7E419`。保留 2.0.29 用于回滚。

- 2.0.29 · `7515395` 提取[共享状态缓存](../server/src/state-cache.ts)，`9d1ee69` 将 `GET /api/state` 接入 Fastify，`0dc1b59` 验证解包后的鉴权、gzip、304 空响应及修改订阅后旧 ETag 失效。条件命中时不调用 `engine.state()`，同一版本的原文与压缩响应只构建一次状态。
- 在 `web` 执行 `npm run build:next -- --version 2.0.29 --upgrade-from ../dist/anirss-next-2.0.28.fpk`，升级、重启与 Chrome 回归通过。两个包各载入 1010 条模拟下载记录，对照匿名与登录、identity 与 gzip、无条件与 ETag 命中或失配共 12 组请求。状态码、关键响应头与响应体一致，已归一化时间、临时目录和监听端口，并分别核对各实例的 ETag。
- 本地测试包 `dist/anirss-next-2.0.29.fpk` 为 853604 字节，SHA-256 为 `ACF81C0ABE9425A8FAFE3E991541C4E3821469E9BE464308749A291A6C888DB2`。保留 2.0.28 用于回滚。

- 2.0.27 · `ab671bb`、`bc8c0f2`、`21df0bb`、`a78066a`。FPK 和 Docker 共用组装流程，健康和日志首先接入。2.0.26 → 2.0.27 升级和 Chrome 回归通过。Docker 构建目录副本验证缺包拒绝启动、网关前缀保留与剥离、302 及无效编码 400。
- 2.0.28 · `aff7329`、`a06858f`、`5f8add9`、`66e47ba`。认证插件、公共错误处理和另外四条 GET 已接入。Windows / Node 24.24.0 下在 `web` 执行 `npm run build:next -- --version 2.0.28 --upgrade-from ../dist/anirss-next-2.0.27.fpk`，解包升级、重启与 Chrome 回归通过。两份独立数据目录各载入 1010 条模拟下载记录，对比 60 组匿名及登录响应，动态时间戳只核对类型，状态码、关键响应头和 JSON 一致。
- 本地测试包 `dist/anirss-next-2.0.28.fpk` 为 853234 字节，SHA-256 为 `DCBCC0651B228F878E2FBBB952062A63AB91A881267C20CF244B8C33B56A9129`。保留 2.0.27 作为上一版，未进行真机回滚。
- 最近一批通过根目录类型检查、lint、单测、烟测、性能检查、独立包测试、部署矩阵 4/4、正式版 UI 6/6 和 `web` 下的 `npm test`。未验证 POSIX 生命周期脚本、原 Alpine 镜像、飞牛真机和长时间内存变化。

### 如何判断结果

- **对照测试**：旧版和新版分别从同一份模拟数据副本启动。比较状态码、字段及类型、响应头、Cookie 属性、写入次数和重启结果。时间与随机令牌只比较语义，不把令牌原值写进快照。禁止将真实请求复制给两套服务。
- **真实入口**：`inject()` 用于路由层。仍须用真实 TCP 和 Unix Socket 检查路径、连接中断、超时和会话。Windows 跳过的 POSIX 生命周期、真实 Docker 容器、飞牛真机安装分别记录，不能用文件布局测试代替。
- **性能**：在同一机器、相同数据量和并发下记录空闲进程常驻内存、冷启动、状态轮询 P95、304 重建次数、FPK 大小及长时间内存变化。初拟观察线为空闲内存增量 20 MiB、冷启动增量 500 ms、P95 增幅 10%。已建立实测基线；超拟议线项需优化或明确验收取舍，不更改原观察线。304 命中不得重建状态。
- **差异检查**：交付前运行 `git status -sb`、`git diff`、`git diff --cached`、`git diff --check`，单独核对未跟踪文件。测试跳过项写清原因和补验环境。

### 1.16.2 → Next 2.0.95 实际发行包兼容和性能基线（2026-12-27）

- 固定旧基线：Git `v1.16.2` = `dde2db7`，从本地 Git 对象/提交时间确定性重建 FPK，472215 字节，SHA-256 `9FF4AD900C407BBBBEE86D240D2C98E2A6380761F52B619BB8E4B723EF1F8BB9`；Next 2.0.95 来源为已验证 FPK，1232231 字节（+760016 字节，+160.95%），SHA-256 `0D4596C60AE7006F9CFFB5D12FA3999E75485D3F6533444A4E17C394683EAD1A`。本轮仅测试代码改动，没有重构或替换运行时 FPK。
- Windows（Node v24.22.2，AMD Ryzen 5 7500F，12 逻辑 CPU）和飞牛（Node v24.15.0，Linux 6.18.18.c1274-trim，Intel i3-4160，4 逻辑 CPU）均对同机实际解包入口验证 TCP 191 组、会话有效期 10 组；飞牛额外 Unix Socket 130 组。新旧全部 76 操作覆盖匿名/CSRF 门禁和代表性实际业务请求，对运行动态值、实例身份和已明确新增的代理 scopes 做限定语义归一化，不等同于每个外部业务成功分支重跑。Windows 真实旧→新隔离数据副本/原始目录回滚通过。无真实订阅下载、生产数据或 fnOS 安装操作。
- 性能：相同 1 条禁用订阅、1010 条模拟下载记录、1 条模拟日志，自动临时数据和回环端口。同一 Node 版本，进程冷启动 5 次交替（非机器断电冷缓存），前置 80 次全量预热后 500 次 200、500 次 304 各四并发；随后两包分别 300 秒，每秒四并发、每 30 秒改一条订阅。RSS 为 Windows Working Set 或 Linux VmRSS。

| 实测项 | Windows 旧 → Next | 飞牛旧 → Next |
| --- | --- | --- |
| 冷启动至健康中位 ms | 118.34 → 251.75（+133.41） | 95.40 → 308.53（+213.13） |
| 1 秒未初始化空闲 RSS MiB | 57.48 → 83.59（+26.11） | 62.36 → 89.40（+27.04） |
| 突发全量 200 P95 ms（首次） | 2.37 → 1.91（-19.41%） | 3.98 → 8.54（+4.56ms/+114.57%） |
| 突发 304 P95 ms（首次） | 0.75 → 0.71（-5.33%） | 0.98 → 1.52（+0.54ms/+55.10%） |
| 状态 identity/gzip 字节 | 38306/4569 → 38382/4615 | 38270/4532 → 38345/4578 |
| 耐久期间 P95 ms | 1.39 → 1.51（+8.63%） | 5.35 → 5.72（+6.92%） |
| 耐久 warm→结束 RSS MiB | 65.07→60.73 / 87.70→76.27 | 79.93→81.25 / 108.46→97.95 |
| 300 秒期间 RSS 峰值 MiB | 65.07 → 87.70 | 81.34 → 110.65 |

- Windows 双方 1204 请求（1168 个 304、36 个写后 200，9 次写），飞牛双方 1200（1164/36，9 次写），未发现错误或持续单调增长。Next 飞牛前 90 秒约 109–111 MiB，120 秒后约 97–99 MiB；末期相对旧包 +16.70 MiB。5 分钟仅为有限时长耐久证据，不能证明数天无泄漏。独立构建计数：每包首次 state() 1 次，100 次 304 与 20 次交替 gzip/plain 的缓存 200 新增 0 次，真实订阅写后旧 ETag 失效并仅再构建 1 次。
- 因首次内存及飞牛突发 P95 超拟议门限，补交替、等量预热复测；双服务各 500 次 200、500 次 304 预热、等 10 秒，同机四轮四并发（每轮每类各 500），交替版本及请求类别次序。

| 复测项 | Windows 旧 → Next | 飞牛旧 → Next |
| --- | --- | --- |
| 3 次已初始化重启，1 秒 RSS 中位 MiB | 53.53 → 78.27（+24.74） | 62.75 → 91.00（+28.25） |
| 3 次已初始化重启，30 秒无访问 RSS 中位 MiB | 51.42 → 66.93（+15.51） | 62.79 → 91.00（+28.21） |
| 四轮预热全量 200 P95 中位 ms | 2.22 → 2.34（+0.12ms/+5.41%） | 6.34 → 5.06（-1.28ms/-20.19%） |
| 四轮预热 304 P95 中位 ms | 0.66 → 0.84（+0.18ms/+27.27%） | 0.88 → 0.87（-0.01ms/-1.14%） |

- 四轮原始 P95，Windows 200 旧 [3.32, 2.42, 2.01, 1.60] / Next [2.95, 2.64, 2.04, 1.87]，304 旧 [0.85,0.67,0.65,0.62] / Next [0.92,0.91,0.73,0.77]；飞牛 200 旧 [6.71,6.30,6.38,6.05] / Next [5.46,6.75,4.67,3.83]，304 旧 [1.00,0.94,0.73,0.82] / Next [1.03,0.84,0.89,0.62]。30 秒 RSS 实际样本，Windows 旧 [50.81,51.45,51.42] / Next [66.68,67.92,66.93]，飞牛旧 [62.73,62.79,62.81] / Next [91.05,90.54,91.00]。
- **判定**：拟议冷启动 +500ms 满足；目标飞牛预热状态 P95 未恶化且符合拟议门限，但首次突发 P95 明显超拟议 +10%，Windows 预热 304 相对超标（绝对仅 +0.18ms）；飞牛 30 秒真空闲 +28.21MiB 一致超拟议 +20MiB，不能因为耐久过程中 GC 后差值下降便认定通过。保留验收风险，不修改/降低拟议门限。是否接受架构本身的额外 RSS 或继续优化需基于实测权衡决定。远程所有测试仅临时目录；原始包、现存服务、实际业务数据均未改动。


#### 可逆预编译序列化器探索（未提交、未发布）

因目标飞牛 30 秒空闲 RSS +28.21 MiB 超拟议 +20，尝试仅替换隔离解包的 API bundle，不改仓库和原 FPK。用 Fastify 实际编译输入采集 78 次（含显式 502，而不是只看离线成功响应），61 个独立 JSON schema，以当前 fast-json-stringify 7.4.2 的 standalone/inlineValidators 预生成，按精确 schema SHA-256 选择编译函数；未知 schema 启动前失败（第一版漏 502 已验证 fail-closed）。没有放宽输入、鉴权或响应字段。三次生成的原型 bundle SHA-256 均为 `480B3520CDDB4B49CAFC5BC8F58D183B7916C7AF7D6FC116F864F4E877FF37E2`，无非 Node 内建外部依赖。现有完整 test-bundle 的 76 路由、实际业务序列化、注入、会话与 Worker 测试在原型通过；两台实际解包入口的 TCP 191/会话 10 与飞牛 Unix 130 通过。

- 体积：bundle 2,401,615 → 3,606,824 bytes；同元数据/GNU tar/gzip9 在内存复原原 FPK 逐字节一致后，仅替换 bundle 与 manifest checksum，完整估算 1,232,231 → 1,328,644 bytes（+96,413 bytes/+7.82%，**未生成正式新 FPK**）。
- 初次飞牛 30 秒旧 61.19 → 原型 80.51 MiB（+19.32）；追加同机交替三次，旧 [61.13,61.18,61.29] / 候选 [81.80,80.52,81.86] MiB，中位 61.18→81.80（+20.62 MiB，仍超拟议线 0.62）。相对原始 Next 91.00MiB 的绝对值降约 9.20 MiB，但不能跨批替换旧基线宣称通过。1 秒中位 61.14→81.78 MiB（+20.64）。Windows 单次已初始化 30 秒旧 53.56→原型65.49（+11.93），1秒 +16.59。此为试验，而非交付验收。
- 飞牛四轮等量预热 P95 中位旧→候选：200 6.62→6.94ms（+0.32/+4.83%），304 0.92→0.93（+0.01/+1.09%）；短时启动五次中位 96.69→222.07ms（+125.38，相较此前原始 Next 308.53ms 低）；首次突发 200 8.15→8.49（+4.17%）、304 1.14→1.30（+14.04%），10 秒轮询无错误。状态缓存构建计数保持首次 1、100 次 304/20 次缓存200新增 0、修改后新增 1。候选没有执行 5 分钟耐久，不能以原始包结果代替。
- 工程化取舍：需要构建期两次打包（采集真实 Fastify compiler 输入、最终 bundle 注入静态序列化器）、明确锁定现有 compiler 包为直接开发依赖，签名核对所有 78 个真实响应模型及外部 Schema/选项变化，未知输入显式失败、保留运行时无请求 Schema 的当前约定；维护虚拟模块的依赖版权清单和漂移测试，并重新走升级/回滚/Chrome/真实飞牛性能与独立审查。不能用原型源码文本注入、离线 OpenAPI 近似或运行时放宽响应序列化代替正式实现。由于额外 FPK 体积和构建复杂度，且三次中位仍未满足 20 MiB，原型暂不工程化、不提交、不修改原包；是否继续优化或采用原始 Next 的实测内存取舍需确认。所有本地及飞牛试验残留已删除。

### 回滚

1. 路由行为有差异时暂停该组切换，保留失败样本，回退该组独立变更并复跑契约测试。不能在一次失败写请求中重试旧处理器。
2. 若发现串用身份、重复下载、凭据泄露、写入异常或包无法启动，立即停止候选实例，保留脱敏诊断信息。确认调度已停止后再恢复同身份上一版产物。
3. 迁移期间保持配置格式兼容。先在独立副本验证旧版本可读取候选版本写出的配置。若不兼容，停止回滚并核对备份及新增数据，禁止直接覆盖用户目录。
4. 恢复后复核身份、会话、网关、配置、下载记录和后台任务数量。记录失败原因、受影响版本及重新开放条件。

### 每批交接模板

将以下内容填写到对应 PR 或迁移清单。只有验证通过的行为可以标记完成。

~~~text
任务编号与负责人：
基线提交、候选提交、构建版本：
已确认的兼容性决定：
已迁移接口和仍由旧入口处理的接口：
源码、生成文件和发布产物变化：
验证环境、命令、实际结果与证据位置：
未验证项、原因与补验条件：
回滚产物及恢复验证：
下一项任务、阻塞点和接手入口：
~~~

### 实机与持续集成历史记录

Next 2.0.95 · 4009ce3 · 飞牛 Node v24.15.0、非 root UID1000，仅独立解包、临时数据/Unix Socket，以原 FPK SHA256 校验。现有 dev/test-shutdown.js 通过：网关静态资源、gzip/ETag/HEAD/方法限制，真实占用 TCP 端口/普通文件/活跃 Socket 冲突的启动清理，CLI 和在途改密、SIGTERM 及套接字释放。新增 dev/test-fnos-isolated.js（从解包 app 目录执行），整个流程通过：TRIM_DATA_ACCESSIBLE_PATHS 仅隔离授权目录，阻断未授权同级目录/越界符号链接/无权限目录；可写/只读 hardlink probe，独立媒体库预设保存、默认路径和重启回读；合成 qB/代理凭据加密落盘及 0600 密钥、响应/导出无明文、能恢复原凭据；一次性恢复码无效/重复拒绝、账号恢复吊销旧会话、旧密码拒绝/新密码及重启会话成功、退出；无真实任务导入、模拟下载器/代理实际访问 0 次。退出后已核实临时目录清理。不能替代正式 fnOS 安装账户/ACL/桌面生命周期；本机已有同 ID anirss-next，禁止直接安装/升级/卸载覆盖。

b96f8de · 真实飞牛搜索 2.0.95 发现蜜柑4059组202仅有直属文字 HTML 实体（生肉/不明字幕）与空文字 RSS 图标，原 parseSubgroups 只读发布组/RSS 链接名称，错误回退“字幕组 202”。共享 meta.ts/generated meta.js 仅当原链接名为空时补取 subgroup-text 容器的直属名称并解码；有链接名的行为不变、仍无名时保留 ID 兜底。增补直属名称、空名称和旧 RSS 组单测；build:server、84 项单测、lint、diff 检查通过。2.0.96 FPK 升级/Chrome 与最新包飞牛隔离复验通过，见后续实测记录。

Next 2.0.96 · b96f8de 与 b49b10a：`web npm run build:next -- --version 2.0.96 --upgrade-from ../dist/anirss-next-2.0.95.fpk` 真实解包升级、重启和完整 Chrome 回归通过。FPK 1232630 字节，SHA-256 `595ADA5456AD74F25D9A7FFB3AFA030D3249BA60B074E4818C77527D3C7C2A0C`，2.0.95 原包校验值不变。飞牛独立解包最新包 SHA 校验、test-shutdown.js 与 test-fnos-isolated.js 全部复验通过。手动 dev/test-mikan-live.js 仅真实站点元数据：2026-12-27 查询久留美 4059 官网 HTTP200，15/15 字幕组 ID/名称和可选 RSS 完全一致，202 正确显示“生肉/不明字幕”；core 4517ms pending=true、full 1340ms enriched=true/pending=false/partial=false，多个字幕组 RSS 统计补全。Odd Taxi 电影2789 2组（喵萌奶茶屋、NC-Raws）、TV2431 3组（幻樱字幕组、Lilith-Raws、NC-Raws），均与各自官网 HTTP200 的 ID/名称匹配，RSS 可选、full partial=false/enriched=true，core 3473ms→full 968ms。在先前2.0.95实机 TV2431 core homePending=true 且无字幕组，full 回补3组；实际后端慢主页补全已观察到。浏览器自动请求 full 行为已有 Chrome 模拟测试；本轮随后通过同一真实飞牛Socket中转的本机Chrome验证实际页面自动补全。未下载种子/内容、未提交真实下载器、无真实任务导入。所有飞牛临时目录已清理。

Next 2.0.96 · b1ac9c7：`node web/test-mikan-browser.mjs user@nas.example.com dist/anirss-next-2.0.96.fpk` 真实飞牛隔离 Unix Socket 与本机 headless Chrome 浏览器验收通过。直接 SSH socket/TCP 转发在健康请求前 ECONNRESET（实例均清理），改用 SSH 标准输入输出的受限 HTTP relay，仅本机随机回环监听、远端唯一 Unix Socket，不改 SSH 配置/不暴露远端 TCP；健康 app/端口/socket 和预置随机账号身份核验后登录、再校验独立 DATA 路径与空任务。真实蜜柑久留美只点击一次搜索，实际页面出现 pending，自动请求 core/full，15 个可选字幕组在页面完整匹配并含组202“生肉/不明字幕”、爱恋字幕社集数；pending 结束，visibleComplete/autoFull 为 true，订阅0，无实际下载或用户数据。Chrome、SSH relay 和测试实例已关闭，远端临时目录确认删除。

2.0.96 + b1ac9c7 阶段4本机离线核验：python dev/test_ci_scope.py 5/5，python dev/test_server_build.py 3/3（临时源码树/陈旧生成物拒绝），npm run check:api、lint、test:bundle、typecheck:server，web npm run typecheck 全部通过；84项单测、2.0.95→2.0.96 真包升级/Chrome、实际飞牛Socket及真实站点Chrome前述均通过。此次只提交本地next，未推送、未创建PR或release，因此不能将离线分流测试和实际隔离镜像测试（见后续记录）当作远端Actions已运行。

Next 2.0.96 · 飞牛 Docker 28.5.2 / buildx 0.29.1 实机隔离镜像验证完成。以当前仓库正式 `npm run build` 与 `python dev/build-next.py --version 2.0.96 --docker-context <临时目录>` 生成上下文，仅运行镜像需要的 app/server、app/www、Dockerfile、package.json（传输 tar.gz SHA-256 `96A241FC9DEA082FB41F8CEADB1ECC67199F6A76C4D7A2F9E307AD448DECD33B`）。Windows 本机无 Docker；飞牛本来无 node:24-alpine/BuildKit 缓存。唯一 docker-container builder（1GiB/1.5CPU，独立 DOCKER_CONFIG、无 --use/共享 build cache/全局 prune）。直连超时、既有 fnNAS mirror 401、仅 builder 代理时 buildx 匿名 token 超时，均完整清理；用户授权7890后，在临时 buildx 客户端仅设宿主 127.0.0.1:7890 HTTP(S)_PROXY，在唯一builder和构建参数仅设实际Docker bridge网关172.17.0.1:7890，匿名token200、官方Docker Hub拉取成功，未改daemon或全局用户配置。官方 `node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f`，Alpine tzdata 2026f-r0 安装成功，7步真实 Dockerfile 构建并导出/加载独占tag通过，运行镜像确认没有代理环境变量。实际容器 Node v24.24.0 / Alpine 3.25.1、UID1000、容器管理Socket0600；仅独占volume与随机回环映射，健康 app=anirss-next/version=2.0.0/port18183、页面与本地编译index.html一致；隔离账号首次设置和媒体路径保存，重启后真实回环端口从32770变32771（不能断言随机端口不变），同镜像、登录Cookie、路径和空任务回读成功。2.0.0 为 dev/build-next.py 固定正式发布目标的应用内版本，2.0.96 仅fnOS测试FPK manifest升级序号，非Docker stamping错误。验证 `docker save | gzip` 生成的独立 anirss-next-image 测试产物 manifest RepoTags，62154575字节、SHA-256 `5C40CEFF7E5AB247EB5B77241BC719AA4B838660B7FBF006C931199E68C96E61`；未上传或保留测试产物。BuildKit/缓存volume、测试container/volume/image、临时追加BuildKit镜像标签以及本地/远程临时路径均删除，五次运行逐一核实，原有image/container/volume ID 缺失计数0/0/0、node:24-alpine和moby/buildkit标签仍不存在。Docker runtime/build真实通过；CI远端Actions上传仍未执行（未授权push/PR/release）。

阶段4独立 `gpt-6.2-astra` High 审查（`c812d48..b1ac9c7`）通过，无阻断问题：独立 Node 解析断言确认组202直属名称“生肉/不明字幕”、组99无名称保留 ID 兜底、组100仍优先原发布者链接名称；4个新增测试脚本 `node --check`、提交差异检查及2.0.96 FPK长度/SHA-256均通过。核对真实POSIX隔离、凭据/目录、真实站点和SSH浏览器中转以及实际镜像/重启/产物清理证据，未发现阻断性的运行时或数据隔离风险。真实站点脚本退出0只说明观察流程完成，不能代替 `complete:true` 和页面断言；本次久留美15/15、Odd Taxi两作品完整匹配及真实Chrome自动补全断言通过。阶段4隔离验收结项；正式fnOS生命周期、远端CI和性能门限仍未验收。

阶段5正式版CI分流本地准备：历史 `eafdf24` 在本机与GitHub均未找到，基于 `origin/main`（`dde2db7`）重建独立本地分支 `codex/main-ci-scope`，提交 `e6facadcb3989340997352f145ce3f6a9454b52e`。仅变更 `.github/workflows/ci.yml`、`dev/ci_scope.py`、`dev/test_ci_scope.py`，保留正式版检查名称、原任务与发布流程、快速模式仅使用正式版已有脚本；6项分流单测及6项实际 Git 差异分流核验通过。阶段5独立初审发现范围选择失败会造成旧必需检查跳过及Node矩阵上下文丢失，正式版在同一分支补正 `d17c18d190d84a21e4160a729eace000b1cb4abb`：8项单测、6项CLI场景通过，保留六个原检查名称与矩阵，临时worktree清理。Next同类问题在后续 `8827c81` 同步修复。两分支本阶段联合定向独立 `gpt-6.2-astra` High 审查通过，无本地阻断问题；尚待用户授权推送/创建PR及正式远端Actions验收。未合并到 `main`，未推送或发布。

阶段5 Next CI 范围安全修正 `8827c815d8c5c191b2ba020ae7b4cce370049f64`：7个依赖 scope 的作业均 `if: always()` 保留原检查及 Node20/24 矩阵上下文；范围未成功或相应输出缺失/非布尔值时第一步失败，所有8个分流输出均显式 true/false，未选作业只执行无操作提示，选中且前序步骤成功才 checkout/install/build/test。UI失败诊断保留 always，但要求范围成功、ui/quick输出有效且选中；原Next镜像/FPK、旧版FPK和UI产物名称、路径、保留期均不变。仅接受 GitHub 完整 SHA-1 基准，缺失/异常/无法diff均保守全量，增加 Git `--` 分隔。`python -X utf8 dev/test_ci_scope.py` 9项通过（隔离真Git 8种CLI场景、结构保护及异常基准回退）；本机PyYAML解析核对7个作业38个原步骤除 if 完全一致、原matrix和产物字段保持，160组范围结果/输出值真值模拟验证通过。`git diff --check` 通过，`release.yml` 不变。本次与正式版 `d17c18d` 联合定向独立 `gpt-6.2-astra` High 审查已经通过，无本地阻断问题。仅本地提交，未执行远端Actions、未验收GitHub实际必需检查上下文和Next远端产物上传，正式版PR尚未创建，仍待用户授权远端验收。
