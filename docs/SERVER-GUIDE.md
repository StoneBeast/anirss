# 共享后端

修改 `app/server` 时须遵循 [根目录约定](../AGENTS.md) 与本指南。正式版和 Next 共用业务模块。正式版保持 Node.js 18+ 兼容，运行时不依赖第三方包。

Next 构建时先以空上下文离线注册路由，使用与 Fastify 相同的 fast-json-stringify 生成独立序列化器，再由 esbuild 注入最终模块。不要引入用户控制的 schema，修改响应要跑 `npm run test:bundle` 和 `npm run check:api`，缺失预编译项必须报错。

Next 组装包使用 Node.js 24。[打包脚本](../dev/build-next.py) 调用 [后端构建器](../dev/bundle-server.js) 将 [Fastify 路由](../server/pilot/api.ts) 和运行依赖打入临时目录，部署无需安装 npm 依赖。修改路由后运行根目录 `npm run test:bundle` 和 `web` 下的 `npm run build:next`。仅 `anirss-next` 加载该包，缺包时在监听前退出。原生入口负责网关解码和来源识别，Next 将所有 /api/ 请求交给 Fastify，分发器拒绝接收时返回 500。仅正式版和源码启动加载 native-api.js，Next 组装及解包验证均排除此文件。

## TypeScript 渐进迁移

`next` 分支中，共享后端全部以 [server/src](../server/src) 下的同名 TypeScript 文件为准。发布包、源码启动和测试都加载 `app/server` 的 CommonJS 文件，运行时无需安装 TypeScript。

- 在仓库根目录用 Node 24 开发。按根目录约定确认依赖目录没有外部联接后，缺少依赖时使用 `npm ci`。
- 修改 TS 后执行 `npm run build:server`，将源码和对应的生成 JS 一起提交。禁止手改带有 `Generated from server/src/` 标记的文件。启动、测试和打包不会自动重编译。
- `npm run typecheck:server` 严格检查 TS 源码。`npm run check:server` 在内存中编译并按 ESLint 规则格式化，检查生成文件是否缺失、过期或失去对应源码。根目录 `npm run lint` 已包含这项检查。
- 迁移已有模块时，从干净的工作区将原 JS 移至 `server/src` 并改为 `.ts`，保留相对路径、导出名称及调用契约。构建会拒绝覆盖手写 JS。重命名或移除 TS 时须同步移除旧产物。
- 构建使用 [server/tsconfig.json](../server/tsconfig.json) 和 Node 18 类型定义。仍为 JS 的调用方不在严格类型检查范围内，跨模块行为继续用现有测试验证。

Next 的 FPK 和 Docker 构建目录使用 `node dev/build-server.js --list` 获取校验通过的共享文件清单，排除 native-api.js 后再组装 Fastify、解码器和许可证。新增非编译资源需要在 dev/build-next.py 中显式配送。构建回归运行 `python -X utf8 dev/test_server_build.py`。

Next 的响应模型由 `npm run build:openapi` 离线导出，不监听端口、不读取应用数据。`npm run generate:api` 更新 `web/src/api.generated.d.ts`（勿手改），`npm run check:api` 只读检查模型摘要和生成声明，已加入 Next CI。修改响应模型时同步生成并检查前端类型；接入范围内的调用须通过 web 类型检查。前端对历史原样返回的数据保留兼容显示视图；不得为了生成类型擅自收窄后端序列化字段或改写旧记录。离线请求契约由 [dev/openapi-contracts.js](../dev/openapi-contracts.js) 维护，覆盖实际注册的全部 76 操作。维护每个接口的正文模式、原始字节上限、查询、鉴权、公开错误与响应头；新增或删改路由须同步更新契约和生成声明。元数据不参与 Fastify/Ajv 输入校验，保留现有宽松转换、额外字段、空体、鉴权顺序及业务校验。

## 修改边界

- `index.ts` 负责启动和监听，`http-dispatch.ts` 负责网关分发，`native-api.ts` 处理原生路由，`api-operations.ts` 提供两套路由共用的业务操作，`engine.ts` 协调调度与追番，`extras.ts` 管理补番，`store.ts` 管理持久化；扩展功能时沿用既有模块职责，避免在路由层复制业务逻辑。
- 调整接口前同时排查 `app/www` 与 `web/src` 中的调用方，保持字段语义、默认值、错误码及旧配置兼容性；新增可选字段时须验证旧客户端省略该字段的行为。
- 始终保留鉴权、CSRF、出站请求限制与路径授权校验，不得通过关闭校验绕过测试失败；日志与错误响应严禁泄露密码、令牌或 Cookie。
- 文件操作前须先校验授权范围与目标冲突；入库逻辑复用 `hardlink.js` 的计划函数，并使用临时目录验证失败分支，避免覆盖已有媒体文件。
- 修改启动流程、认证或数据目录逻辑时，须同步检查 [build-next.py](../dev/build-next.py) 中的源码替换点，确认正式版与 Next 仍能隔离运行。

## 安全相关维护

- 账号初始化、恢复码、会话管理与反向代理信任说明见 [安全、忘记密码与反向代理](USAGE.md#安全忘记密码与反向代理)；鉴权逻辑位于 [auth.js](../app/server/auth.js)，凭据加密与密钥管理位于 [secret.js](../app/server/secret.js)。
- 修改连接设置相关代码时，须分别验证 [下载器连接验证](USAGE.md#下载器连接验证) 与 [配置备份与导入](USAGE.md#配置备份与导入)，覆盖同目标、跨目标、未配置实例以及备份文件包含密码的场景。
- 后续候选演进包括按外部脚本需求评估 API Key、外部认证与审计日志覆盖范围。若引入 API Key，须验证权限范围、单独吊销与日志脱敏；日志不得记录密码、令牌、Cookie 或完整配置。

## 验收

修改启动或关闭流程时，在 POSIX 上用 Next 解包目录作为工作目录运行仓库中的 `dev/test-shutdown.js`。POSIX 环境的 build:next 已自动执行该用例。TCP 和网关监听全部就绪后才启动调度。监听失败时释放已打开的服务，保留同名普通文件和活跃套接字。服务收到 SIGTERM 或 SIGINT 后停止调度和监听，等待请求结束，再关闭 Fastify 并落盘。超过 5 秒以状态码 1 退出。

在仓库根目录执行 `npm run lint` 与 `npm test`；涉及启动流程、路径处理或部署形态时补跑 `npm run test:deploy`。接口行为变化时按 [根目录约定](../AGENTS.md) 表格验证受影响的前端界面；涉及 Next 打包替换点时须执行解包测试。

### 发行包对照

在仓库根目录用 `python -X utf8 dev/compare-release.py dist/anirss-next-2.0.97.fpk --mode contract` 对照旧版和 Next。按需替换包路径与模式。

| 模式 | 验证范围 |
| --- | --- |
| `contract` | HTTP 契约、会话到期以及 POSIX 网关 |
| `rollback` | 使用 web 测试环境验证升级与回滚 |
| `idle` | 初始化后重启，默认交替采样三次，每次空闲 30 秒 |
| `burst` | 200 和 304 分进程测首次突发 |
| `latency` | 等量预热后交替测四轮 P95 |
| `performance` | 启动、缓存重建与持续轮询，可用 `--soak-seconds` 设置时长 |

跨机时用 `--runner-output <新文件.tar.gz>` 导出，在独立临时目录解包，用 Node 24 执行 `node compare-release.js "$PWD" contract 120` 和 `node compare-gateway.js "$PWD"`。回滚测试保留在有 web 依赖的本机执行。完成后清理临时目录。

详细数据见[后端迁移记录](BACKEND-MIGRATION.md)，发布条件见[迁移清单](NEXT-TODO.md)。
