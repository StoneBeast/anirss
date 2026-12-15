# AniRSS Next 前端

本目录与 app/www 并行开发。旧版 FPK 和 Docker 仍使用原入口。当前支持密码登录、退出、只读总览和下载记录、追番搜索、启用/暂停、新增、编辑和 RSS 预览。新增可使用完整 RSS 地址或站点加相对路径。也可搜索 Mikan 番剧，选择字幕组后确认预填的名称和路径。表单支持正则过滤、检查间隔和每次下载上限，数据可手动刷新。

## 本地开发

使用 Node 24。在独立克隆中进入 web 后运行 npm ci。如果 node_modules 已链接到外部环境，请在该环境维护依赖，避免 npm ci 重建链接目录。

在两个终端分别运行 npm run server 和 npm run dev。后端仅监听 127.0.0.1:8778，使用工作区 tmp/next-data。首次打开 http://127.0.0.1:5173/ 即可设置管理员。开发代理将 /api/ 转到本地后端。两个终端均可用 Ctrl+C 结束。

请使用空数据或演示数据。后端仍会执行启用的任务，不要复制生产配置。与其他本地实例并行使用时建议使用独立浏览器配置文件，避免同主机的会话 Cookie 相互覆盖。

## Next 测试包

在 web 目录运行 `npm run build:next`。需要 Python 3.12、Node 24 和 Chrome。
输出为仓库 dist 目录下的 anirss-next-2.0.1.fpk。升级测试时使用
`mise exec -- npm run build:next -- --version 2.0.10` 递增测试包版本。该参数只控制 FPK 文件名与清单中的升级版本，应用内版本及更新比较使用 [build-next.py](../dev/build-next.py) 中的 `APP_VERSION`，本轮迁移目标为 `2.0.0`。正式版继续沿用独立的发布入口。

脚本在临时目录组装，检查包内容后启动解包服务，
用 Chrome 测试直连入口及 /app/anirss-next/ 路径。测试通过后才替换输出文件。
独立账号 anirss-next，端口 18183，首次安装只使用新数据。没有禁用下载引擎，请勿导入生产任务。

### 跨版本升级测试

在 web 目录指定本机可信的旧 Next 测试包，脚本会运行其中的后端代码。

```powershell
mise exec -- npm run build:next -- --version 2.0.11 --upgrade-from ../dist/anirss-next-2.0.10.fpk
```

新包清单版本必须高于旧包。脚本使用临时数据和回环 RSS，在旧服务创建管理员、目录预设和停用的追番，等待首次检查写入磁盘。随后启动新服务并重启，核对会话、原密码登录、预设引用、过滤条件和已见记录。测试结束后自动清理临时目录。此流程不覆盖飞牛安装、卸载或主版本迁移。

## 验证

npm test 会运行 vue-tsc、Vite 构建和 Playwright 测试。需要已安装的 Chrome，测试使用临时目录、随机管理员密码和独立端口 18778 与 4173。
