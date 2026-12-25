# AniRSS 后端迁移交接方案

> **实施中 · Next 2.0.61**。已验证的后端提交为 `3678b36`。每批迁移后与[迁移清单](NEXT-TODO.md)同步更新。执行约定见[仓库约定](../AGENTS.md)及[共享后端指南](SERVER-GUIDE.md)。

## 1. 接手先看这里

**已交付**：TS-001～015 完成，另从 index.js 提取了共享状态缓存和 [JSON 解析器](../server/src/json-body.ts)。Next 组装包中，Fastify 已接管 42 个接口，包括 12 个 GET、19 个 POST、7 个 PUT 和 4 个 DELETE，详见第 4 节。正式版和本地源码启动仍使用原分发。应用内版本为 `2.0.0`，`2.0.61` 是 FPK 升级序号。

**下一批**：建议以 2.0.61 为对照包迁移补番查询，独立 TS 任务从 media-rename-regex 开始。按功能小步提交，整轮完成后统一使用独立的 GPT-6.3 Astra Low 审查一次。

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

[app/server](../app/server) 有 31 个 JS 文件，其中 17 个由 [server/src](../server/src) 生成，14 个仍为手写 JS。仅 `hardlink.d.ts` 仍为临时声明。已迁移模块只改 TS，执行 `npm run build:server` 后检查并同步提交生成 JS。[Fastify 模块](../server/pilot) 单独打包，不计入这 31 个文件。

| 已完成编号 | 源码 | 接续方式 |
|---|---|---|
| TS-001～005 | `atomic-file.ts`、`limiter.ts`、`bencode.ts`、`ip.ts`、`library-paths.ts` | 原位保留实现、导出和回归测试。升级 Node 类型后重新检查 |
| TS-006 | [公共工具](../server/src/util.ts) | 工具函数保留。待身份配置切换时调整 `APP_NAME`、`APP_VERSION` 来源，兼容现有导出及 User-Agent |
| TS-007～008 | [RSS 解析](../server/src/rss.ts)、[番组元数据](../server/src/meta.ts) | 继续调用 `fetchBuffer`。Fastify 接收入站请求，现有 `http.js` 负责出站访问，两者独立 |
| TS-009 | [连接池](../server/src/agents.ts) · `3f797a7` | 保留协议、TLS 策略、公网访问和已验证地址集合的隔离 |
| TS-010 | [字幕解压](../server/src/archive.ts) · `67d6228` | 保留 ZIP、TAR 和 gzip 行为。迁移 hardlink 时移除[路径临时声明](../server/src/hardlink.d.ts) |
| TS-011 | [出站校验](../server/src/outbound.ts) · `98fb973`、`d556f2d` | 保留固定 DNS 回调、双栈地址校验、混合私网地址拒绝及错误原因 |
| TS-012 | [出站代理](../server/src/proxy.ts) · `0a5f59b` | 保留 CommonJS 导出、配置合并、绕过规则、连接隧道及取消信号 |
| 状态轮询 | [状态缓存](../server/src/state-cache.ts) · `7515395` | 从共享入口拆出，按每个 Engine 的 ETag 复用原文和压缩结果，不占用后续整文件迁移编号 |
| TS-013 | [出站 HTTP](../server/src/http.ts) · `49330ed` | 实现导出 `FetchOptions` 和 `FetchResult`，移除临时声明，RSS 和元数据模块使用实际类型 |
| TS-014 | [下载器客户端](../server/src/qb.ts) · `cb08a2a` | 保留登录、连接复用、状态查询和种子提交协议 |
| TS-015 | [更新检查](../server/src/updates.ts) · `3678b36` | 保留代理范围、稳定版校验、缓存、并发复用和失败重试 |

以下顺序覆盖剩余 14 个手写模块。编号只作排期参考，接手时按最新清单分配，避免与后续 TS 工作冲突。

| 建议顺序 | 模块名（省略 .js） | 迁移与验收重点 |
|---|---|---|
| TS-016～019 | `media-rename-regex`、`secret`、`store` | Worker 单独测试。先定义存储模型，再迁移读写。验证旧配置、密钥兼容和重启持久化 |
| TS-020～025 | `hardlink`、`media-library`、`media-tools`、`auth`、`extras`、`engine` | 按业务行为分批，小步迁移。路径授权、冲突检查、会话和调度保留专项测试 |
| 独立小任务 | `seven` | 保留随包解码和解压隔离 |
| 独立小任务 | `password-input` | 可提前迁移，验证终端交互及取消，不记录密码 |
| 随框架入口迁移 | `index`、`cli`、`control` | 分拆启动、HTTP、离线重置和控制通信。保留原命令入口及参数 |

TS 迁移与框架接入可并行。仍为 JS 的服务只声明路由需要的方法和返回类型，在实现迁移后删除临时声明。业务函数接收业务参数，避免引入 `FastifyRequest`、`FastifyReply`。目录搬迁与行为变更分开提交。

## 3. 目标架构与依赖

Next 使用 Fastify 复用原生请求与响应、按插件作用域执行认证。现有业务实例由宿主注入。以下版本以[根目录锁文件](../package-lock.json)为准。

| 组件 | 当前版本或候选 | 使用范围 |
|---|---|---|
| Node.js、TypeScript | Node 24、TypeScript 5.9.3、`@types/node` 18.19.130 | [共享 TS 配置](../server/tsconfig.json) 和 [Fastify 配置](../server/pilot/tsconfig.json) 分开，后者使用 Node20 模块解析 |
| HTTP | Fastify 5.12.10 | [应用与分发器](../server/pilot/api.ts)、[认证插件](../server/pilot/access.ts)、[错误处理](../server/pilot/errors.ts) |
| 接口模型 | `typebox` 1.4.12、`@fastify/type-provider-typebox` 6.3.1 | 健康检查已使用响应 Schema，其余响应模型待补齐 |
| 打包 | esbuild 0.28.2 | 构建器独立执行类型检查，输出 Node 24 CommonJS，依赖随包配送 |
| 后续可选 | `@fastify/swagger`、`openapi-typescript` | 稳定响应模型后离线生成前端类型。生产环境默认不开放文档 |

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

[共享入口](../app/server/index.js)在环境管理员初始化后、监听前，仅为 `anirss-next` 加载 `api.bundle.js` 并等待分发器就绪。缺包时启动失败。`handleRequest` 先处理网关和路径解码，再将方法和路径精确匹配的请求交给 [Fastify](../server/pilot/api.ts)。受保护路由共用宿主的 AuthManager。以下为 2.0.61 实际归属。

| Next 的方法与路径 | 权限 | 行为 |
|---|---|---|
| `GET /api/health` | 匿名 | 返回身份、版本、端口、Socket 标记和运行时间 |
| `GET /api/state` | 登录 | 先认证，再校验 ETag。命中直接返回 304，未命中按 Accept-Encoding 选择快照，保留 Vary |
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

其余接口仍由 `handleApi` 处理。更新检查的 502 返回固定提示和 `UPDATE_CHECK_FAILED`，不返回上游异常。认证失败保留原有错误码，429 保留重试信息，其他 5xx 隐藏内部详情。后续迁移遵循以下约束。

1. 保留 TCP 和 Unix Socket 两个原生监听入口，在开始接收请求前完成 Fastify 的 `ready()`。从实际监听入口确定来源，保留原始 URL 和网关信息。
2. 统一处理网关前缀。覆盖保留前缀、已剥离前缀和缺少末尾斜杠时的 302。只解码一次，单测无效编码、编码斜杠、重复查询参数和尾斜杠。
3. 按 HTTP 方法和路径明确路由归属。已迁移请求通过 [fastify.routing(req, res)](https://fastify.dev/docs/latest/Reference/Server/) 分发，其余仍进 `handleApi`。单个请求只读取一次请求体，只执行一次业务动作。新处理器出错时不得再走旧实现。
4. Fastify 侧在 [onRequest](https://fastify.dev/docs/latest/Reference/Hooks/) 接入同一 AuthManager，先验证访问策略，再解析请求体、校验 Schema 和调用业务。避免外层与插件各认证一次。验证受保护子路由实际继承了门禁。
5. 对照未初始化、未登录、已登录及会话过期的响应。登录后仍返回 `{ logs: [...] }`，确认字段、顺序和数量。错误方法、未知 API、自动 HEAD 路由也需保持原行为。
6. 所有 API 迁完后移除旧分发。监听层仍须区分两种来源。全进程只创建一套业务实例，后台任务仅启动一次。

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
| 缓存 | `/api/state` 保留 ETag、Vary、gzip 和 304 快速返回，命中时不调用完整状态重建。响应字段对齐后再启用响应 Schema |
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
4. 组装后逐一核对解包的 API 包、许可文件、CLI 和 Worker。通过[测试专用监听器](../web/test-fastify.mjs)观察 Fastify 实际命中的路由，避免只凭 HTTP 结果判断是否迁移。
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
| 0 · BE-001～007 | 接口和鉴权清单、对照测试、性能基线、发布入口、兼容性决策 | 已确认兼容性并完成部分对照。待补全接口清单、自然过期与性能基线 |
| 1 · BE-010～019 | Node 24、依赖组合、局部打包、CLI、Worker、FPK、Docker、CI | Next 已组装并验证解包。临时 Docker 容器已验证，待补 Alpine 镜像和飞牛验证 |
| 2 · BE-020～028 | 环境、身份、Cookie、旧数据开关、上下文、启动和关闭 | 已隔离身份并接入共享上下文。待拆分配置和验证完整关闭流程 |
| 3 · BE-030～039 | 工厂、类型提供器、错误处理、认证、CSRF、解析器、双路由、inject 测试 | 已接入认证插件、写请求 CSRF、错误处理和双路由。下载器连接测试和配置保存已使用共享 JSON 解析器，inject 测试待补 |
| 4 · BE-040～047 | 健康、日志、更新、站点查询、路径查询、下载记录查询、下载器状态、状态缓存 | Next 已接管 7 个 GET 和更新检查 POST，正式版仍保留原入口 |
| 5 · BE-050～058 | 下载器、代理、站点写操作、路径、搜索预览、订阅及动作、下载记录、图片 | 已接入下载器与代理的连接测试、配置保存、站点增删改、默认下载目录设置、媒体库预设增删改、搜索、RSS 预览及订阅列表、增删改、启停、重置、已保存追番预览、缓存读取和逐条跳过与恢复、检查、下载、元数据刷新、下载记录操作、图片与封面、地址解析及集数识别 |
| 6 · BE-060～069 | 补番、种子、字幕、硬链接、媒体库、重命名、备份、认证及会话管理接口 | 待迁移。覆盖上传边界、文件冲突、密码恢复和会话 |
| 7 · BE-070～077 | 移除旧分发，收尾双监听、网关、静态资源、CLI、重置 Socket 和关闭 | 待收尾。双入口、重启及升级通过后再移除旧分发 |
| 8 · BE-080～087 | 完成剩余 TS、移除临时声明、整理目录、验证多入口构建、评审生成文件策略 | 已完成 TS-001～015，剩余 14 个手写模块 |
| 9 · BE-090～096 | 补齐响应模型，离线生成 OpenAPI 和前端类型，检查类型漂移，更新文档 | 待开展。前端编译可发现不兼容变化，生产环境不暴露文档 |

阶段 8 的独立业务模块可并行推进。阶段 9 可单独发布。后续排期按剩余接口复杂度、打包和测试缺口重新估算。

## 8. 验证、回滚和交接记录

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

`bundle:server`、`test:api`、`test:contract`、`verify:server` 仍为建议命令。实际构建器由 Next 组装脚本调用。

### 最近交付与验证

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
- **性能**：在同一机器、相同数据量和并发下记录空闲进程常驻内存、冷启动、状态轮询 P95、304 重建次数、FPK 大小及长时间内存变化。初拟观察线为空闲内存增量 20 MiB、冷启动增量 500 ms、P95 增幅 10%。这些数值未经实测，需基线确认。304 命中不得重建状态。
- **差异检查**：交付前运行 `git status -sb`、`git diff`、`git diff --cached`、`git diff --check`，单独核对未跟踪文件。测试跳过项写清原因和补验环境。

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
