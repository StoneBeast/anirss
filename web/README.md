# AniRSS 前端开发

正式版与 Next 共用本目录的 Vue 3、TypeScript、Pinia 和 Vue Router。入口为 [src/main.ts](src/main.ts)，公共样式、图标与 UI 工具位于 [src/shared](src/shared)。

构建、打包和测试见[开发与打包参考](../docs/DEVELOPMENT.md)，界面维护与验收见[前端约定](AGENTS.md)。

## 本地开发

在仓库根目录按[开发环境](../docs/DEVELOPMENT.md#环境)安装依赖并执行 `npm run build:runtime`，无需另外启动 `npm start`。进入 `web` 后，在两个终端分别执行 `npm run server` 和 `npm run dev`。修改后端并同步生成文件后，重新构建运行目录并重启后端。

- 后端监听 `127.0.0.1:8778`，独立数据位于 `tmp/next-data`；Vite 在 `http://127.0.0.1:5173/` 将 `/api/` 代理至后端，首次打开可初始化账号。终端均可 Ctrl+C 停止。
- 只使用空/演示数据。后端仍执行启用任务，不导入生产配置；并行实例使用独立浏览器配置，避免同主机 Cookie 互相覆盖。

## Next 测试包

在 `web` 下执行 `npm run build:next`。包身份、Cookie、端口及数据隔离要求见[独立测试包](../docs/DEVELOPMENT.md#2x-推荐构建独立-next-测试包与正式版共存)。

- 默认输出 `dist/anirss-next-2.0.1.fpk`（仓库根目录）。`--version` 控制 FPK 文件名和清单升级版本；应用内版本由 [build-next.py](../dev/build-next.py) 的 `APP_VERSION` 决定。选高于已装 Next 且未占用的版本。
- 临时组装并校验包结构后实际解包运行，Chrome 验证直连及 `/app/anirss-next/` 前缀，业务/性能通过后才替换最终输出。API Bundle 与第三方许可随包配送。

### 跨版本升级测试

```powershell
mise exec -- npm run build:next -- --version 2.0.11 --upgrade-from ../dist/anirss-next-2.0.10.fpk
```

版本号只是示例，旧包必须可信且低于新版本，因为脚本会运行其后端代码。使用临时数据目录与回环 RSS，创建管理员、目录预设和停用追番，核对升级/重启后的会话、原密码、预设、过滤条件、已见记录，完成后清理；此流程不代替飞牛安装/卸载或跨主版本迁移。

## 验证

| 命令（`web` 下） | 用途 |
| --- | --- |
| `npm run typecheck` | Vue/TS 检查 |
| `npm test` | 真实稳定版 Vue/Fastify 组装与完整 Chrome 回归 |
| `npm run test:built` | 仅在当前源码已成功组装 `dist/source-runtime` 后复用；单独改动后仍执行 `npm test` |
| `npm run build:next -- --version <新版本> --upgrade-from <旧包路径>` | 真实 Next 解包、升级、重启与全页面验收 |
| `node test-mikan-browser.mjs <用户@主机> <包路径> --login-only` | 仅在获授权飞牛上隔离登录，省略最后参数会访问公网蜜柑 |

`test-fastify.mjs` 用于观察真实路由，`test-server.mjs` 提供隔离测试服务，二者无需独立执行。测试数据、报告及 CI 复用条件见[开发参考](../docs/DEVELOPMENT.md#测试)。
