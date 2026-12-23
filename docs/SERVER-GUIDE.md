# 共享后端

修改 `app/server` 时须遵循 [根目录约定](../AGENTS.md) 与本指南。正式版和 Next 共用业务模块。正式版保持 Node.js 18+ 兼容，运行时不依赖第三方包。

Next 组装包使用 Node.js 24。[打包脚本](../dev/build-next.py) 调用 [后端构建器](../dev/bundle-server.js) 将 [Fastify 路由](../server/pilot/api.ts) 和运行依赖打入临时目录，部署无需安装 npm 依赖。修改路由后运行根目录 `npm run test:bundle` 和 `web` 下的 `npm run build:next`。仅 `anirss-next` 加载该包，缺包时在监听前退出。原生入口负责网关解码和来源识别，已接管的请求不得重试旧处理器。

## TypeScript 渐进迁移

`next` 分支中，已迁移模块以 [server/src](../server/src) 下的同名 TypeScript 文件为准。未迁移模块仍在 `app/server` 编辑。发布包、源码启动和测试都加载 `app/server` 的 CommonJS 文件，运行时无需安装 TypeScript。

- 在仓库根目录用 Node 24 开发。按根目录约定确认依赖目录没有外部联接后，缺少依赖时使用 `npm ci`。
- 修改 TS 后执行 `npm run build:server`，将源码和对应的生成 JS 一起提交。禁止手改带有 `Generated from server/src/` 标记的文件。启动、测试和打包不会自动重编译。
- `npm run typecheck:server` 严格检查 TS 源码。`npm run check:server` 在内存中编译并按 ESLint 规则格式化，检查生成文件是否缺失、过期或失去对应源码。根目录 `npm run lint` 已包含这项检查。
- 迁移已有模块时，从干净的工作区将原 JS 移至 `server/src` 并改为 `.ts`，保留相对路径、导出名称及调用契约。构建会拒绝覆盖手写 JS。重命名或移除 TS 时须同步移除旧产物。
- 构建使用 [server/tsconfig.json](../server/tsconfig.json) 和 Node 18 类型定义。仍为 JS 的调用方不在严格类型检查范围内，跨模块行为继续用现有测试验证。

## 修改边界

- `index.js` 负责 HTTP 路由，`engine.js` 协调调度与追番，`extras.js` 管理补番，`store.js` 管理持久化；扩展功能时沿用既有模块职责，避免在路由层复制业务逻辑。
- 调整接口前同时排查 `app/www` 与 `web/src` 中的调用方，保持字段语义、默认值、错误码及旧配置兼容性；新增可选字段时须验证旧客户端省略该字段的行为。
- 始终保留鉴权、CSRF、出站请求限制与路径授权校验，不得通过关闭校验绕过测试失败；日志与错误响应严禁泄露密码、令牌或 Cookie。
- 文件操作前须先校验授权范围与目标冲突；入库逻辑复用 `hardlink.js` 的计划函数，并使用临时目录验证失败分支，避免覆盖已有媒体文件。
- 修改启动流程、认证或数据目录逻辑时，须同步检查 [build-next.py](../dev/build-next.py) 中的源码替换点，确认正式版与 Next 仍能隔离运行。

## 安全相关维护

- 账号初始化、恢复码、会话管理与反向代理信任说明见 [安全、忘记密码与反向代理](USAGE.md#安全忘记密码与反向代理)；鉴权逻辑位于 [auth.js](../app/server/auth.js)，凭据加密与密钥管理位于 [secret.js](../app/server/secret.js)。
- 修改连接设置相关代码时，须分别验证 [下载器连接验证](USAGE.md#下载器连接验证) 与 [配置备份与导入](USAGE.md#配置备份与导入)，覆盖同目标、跨目标、未配置实例以及备份文件包含密码的场景。
- 后续候选演进包括按外部脚本需求评估 API Key、外部认证与审计日志覆盖范围。若引入 API Key，须验证权限范围、单独吊销与日志脱敏；日志不得记录密码、令牌、Cookie 或完整配置。

## 验收

在仓库根目录执行 `npm run lint` 与 `npm test`；涉及启动流程、路径处理或部署形态时补跑 `npm run test:deploy`。接口行为变化时按 [根目录约定](../AGENTS.md) 表格验证受影响的前端界面；涉及 Next 打包替换点时须执行解包测试。
