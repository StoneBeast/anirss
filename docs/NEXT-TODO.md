# AniRSS Next 迁移清单

Next 在 `next` 分支开发，正式版继续使用 `main` 分支。每项独立提交，先完成验证再推送；安装测试始终使用独立数据目录，避免同一任务被多个实例重复执行。

## 正式版 2.0.0 发布准备

- 用户已完成 Next 实际使用验证。正式包沿用 anirss 身份、会话和数据目录，保留 Next 独立测试入口。
- 以 1.16.2（dde2db7）创建隔离数据，验证旧会话、账号登录、目录预设、停用追番及已见记录，重启后复核。回滚使用原数据和原会话快照，不证明旧版能够读取升级后的数据。
- 本地正式包完成结构自检、直连和网关 Chrome 回归，校验镜像上下文来自相同安装包。远端 Actions、Linux 生命周期、双架构镜像和正式版实机升级仍待验证。

## 任务完成标准

按 [开发约定](../AGENTS.md) 选择对应验证命令。新增任务须写明可观察的验收结果；包含多个独立行为时拆分为子项，部分完成时仅勾选已通过验收的子项。

- 功能迁移须对照旧版入口、接口、默认值与异常处理；编辑类任务须验证保存并重载后，未编辑的配置项保持不变。
- 在对应任务或关联提交、PR 中记录验证命令与结果；未验证或验证失败时保持未勾选，并注明剩余步骤。
- 模拟站点、解包测试与真机安装须分别记录，模拟测试通过不能替代真实站点或真机验收。

## P0 · 首包验收

- [x] 在独立目录构建 Vue 资源，保留旧版 `app/www` 与正式版打包入口。
- [x] 生成 `anirss-next` `2.0.1`，独立用户、端口 `18183`、会话 Cookie 与数据目录，不自动导入 QBRSS 数据。
- [x] 运行解包后的服务，通过直连入口加载页面，并在 `/app/anirss-next/` 下验证首次设密、登录、路由、追番与退出。
- [x] fnOS 真机隔离解包测试 `2.0.13`（`31a86db`）。正式版 `1.16.2` 与 Next `2.0.9` 同时运行，独立用户、端口与 Socket 均可观察到。新包在临时目录以设备 Node 24 运行，仅监听临时 Unix Socket，验证权限 `0660`、带前缀入口、首次设密、重启保留会话与目录预设；未替换已安装实例。
- [ ] 飞牛真机安装，与 `anirss` 和 `anirss-dev` 同时运行，验证桌面图标、端口、Unix Socket 网关、运行用户及目录权限。
- [ ] 飞牛真机验证重启保留设置、升级测试包保留追番与账号，以及卸载时仅影响 Next 自身数据。
- [ ] 在隔离环境验证管理员恢复、凭据安全与下载目录授权，确认无生产任务被导入。
- [x] `2.0.10` 在 Ubuntu 隔离环境使用真实 qBittorrent 验证定时追番、种子上传、普通磁力传输、落盘校验、自动硬链接与允许重下。
- [x] fnOS `2.0.13` 隔离服务通过真实 Mikan API 联调：默认线路搜索 Odd Taxi，同一进程依次请求 `core` 与 `full`，均返回 1 部作品、1 个字幕组与 1 条 RSS，`pending` 从 `true` 变为 `false`。
- [x] SEARCH-002 弱网重试与结果提示：`2.0.15` 在 fnOS 隔离实例复测，重试前后均有可选字幕组，重试补全 RSS 统计，缺页标记仍保留，详见 [功能迁移对照表](MIGRATION.md#验收记录)。
- [x] SEARCH-002 本地模拟慢主页，首屏短等后显示已有结果，第二阶段复用请求补全名称和统计。
- [ ] 在飞牛新版搜索「久留美」，对照蜜柑番剧页 4059 核验字幕组名称、可选数量及慢响应后的自动更新。
- [ ] 在站点稳定时对照搜索页核验字幕组完整性（Odd Taxi 曾返回 1 或 2 个字幕组，站点缺页时无法确认完整数量）。

## P1 · 补齐核心功能

优先迁移原版外观、导航与已实现页面，后续功能同步还原对应界面，按 [前端约定](../web/AGENTS.md) 对照验收。

按 [功能迁移对照表](MIGRATION.md) 的编号选取与验收具体操作，下列勾选仅覆盖明确列出的行为。

- [x] 管理员初始化、登录、退出、主题切换、页面前进后退。
- [x] DL-001、DL-002 还原下载记录表格、窄屏卡片与状态筛选。
- [x] DL-003、DL-004 支持失败记录重试与允许重下。
- [x] DL-005 支持确认清空下载记录并提示去重影响。
- [x] UI-004 总览统计、最近下载与下次检查的排序和数量、空态及手动刷新。
- [x] 追番列表、筛选、启停、新增、编辑、RSS 预览、搜索与字幕组预填。
- [x] SUB-003、SUB-005 两种追番来源和过滤、调度字段的保存回读与边界验证。
- [x] SUB-006 示例与追番名称自动解析，手填名称优先。
- [x] SUB-007 正则辅助及保存前匹配预览。
- [x] SUB-008 追番下载目录、媒体库及季号预览和回读。
- [x] SUB-009 分类与标签，编辑保存时保留已有设置。
- [x] SUB-010 支持追番删除确认。
- [x] SUB-011 支持单条追番立即检查与全部排队检查。
- [x] SUB-013 恢复追番条目抽屉及单集跳过与恢复。
- [x] SUB-014 支持单集下载、重新下载与批量补下确认。
- [x] SUB-015 支持编辑时清空指定追番已见记录并提示重下风险。
- [x] 补全追番草稿恢复及按需刷新。
- [x] CFG-004 支持媒体库预设增删改与重名区分。
- [x] CFG-005 支持从下载器创建预设与切换默认目录。
- [x] CFG-006 支持插入布局变量与检测媒体库目录。
- [x] CFG-001～006 使用模拟站点、代理与 qBittorrent 验证隔离下载链路。
- [x] 迁移补番提交、进度、历史任务、字幕处理与入库。
- [x] 补齐安全设置、恢复码、免密访问、配置导入导出及运行日志。
- [x] EX-001～003 补番切页或关闭后重新打开可恢复本次会话的表单与下载选项；手动清空后不再恢复旧内容，提交成功后清除草稿。
- [x] EX-004 按任务 ID 保留补番详情展开状态，切页后恢复。
- [x] UI-007 未编辑弹窗与抽屉可点击遮罩关闭；校验按下与释放位置，保护已编辑表单、已恢复草稿以及刚打开的弹层。
- [x] UI-006 页面恢复可见时刷新业务数据并同步请求下载器状态，手动刷新适用于全部页面。
- [x] UI-001、UI-005～007 对照 7 个空数据页面的导航布局，核验窄屏顶栏、下载器状态与三种弹窗的 Esc 焦点恢复，详见 [功能迁移对照表](MIGRATION.md#验收记录)。
- [x] UI-007 在 Chrome 验证非空 RSS 预览的长列表布局、触摸滚动、请求失败保留与重试，并补验 11 个弹层的焦点与历史记录。范围见[验收记录](MIGRATION.md#验收记录)。
- [x] `2.0.9` 审查回归覆盖目录刷新、配置导入、搜索切站、补番重试、路径变量、非法种子与清空字幕确认，详见 [验收记录](MIGRATION.md#验收记录)。

## P2 · CI 与发布

- [x] Next 前端改动独立执行类型检查、构建、FPK 自检与 Chrome 解包测试，并上传 FPK 与 `SHA256SUMS`。
- [x] 纯文档改动仅检查分流规则；普通 CSS 与指定后端模块运行快速交互测试；鉴权、旧版公共入口、未分类变更及 `main` 非文档推送运行完整检查。
- [x] 完整浏览器回归与 Node 测试并行执行，正式发布流程在打包前等待两者通过。
- [x] `81c8af9`、`ca00ccc` 拆出外观测试，按加载事件和主题状态等待。根目录 `npm run lint`、`npm run test:ui` 通过。6 组耗时约为鉴权 23 秒、综合交互 129 秒、字幕 7 秒、局部更新 16 秒、弹层 6 秒、历史 4 秒。用临时失败脚本验证 `dist/ui-results/` 下保存 PNG 和逐脚本耗时、退出码日志，下一脚本继续运行。
- [x] 基于 `main` 的独立分支 `codex/main-ci-scope` 提交 `eafdf24`，保留正式版检查名称，快速模式只选正式版现有脚本。两分支 `python dev/test_ci_scope.py` 通过。GitHub 规则要求 PR、解决讨论、线性历史与 squash 合并，未指定必需检查名称。
- [ ] 通过 PR 合入正式版分流并核验远端 Actions，当前只在本地提交。
- [x] 增加 Next 测试包版本递增检查与 [隔离解包升级测试](../web/README.md#跨版本升级测试)。
- [x] `25c69f3` 用 1.16.2 服务生成临时数据，在副本上运行 Next、重启，再让 1.16.2 打开原目录。账号、下载预设、停用的追番与已见记录保留，重复检查未下载。另通过 2.0.21 到 2.0.22 的 Next 解包升级测试。
- [x] `78228ee` 从已构建的 `web/dist` 组装独立 Docker 构建目录，直接启动其中的服务两次，确认 `anirss-next`、18183 端口和首页内容。
- [ ] 本机无 Docker。待有 Docker 的 CI 实跑镜像构建、容器启动和重启检查，核验 `anirss-next-image` 产物。

## P3 · 后端 TypeScript 迁移

按[后端约定](SERVER-GUIDE.md#typescript-渐进迁移)逐模块迁移，保留 Node 18+ 和零第三方运行时依赖。以下记录只覆盖已迁移部分。

- [x] TS-001 · `2ede41f` 引入严格类型检查、生成文件一致性校验及原子文件写入模块。根目录 `npm run typecheck:server`、`npm run lint`、`npm test`、`npm run test:deploy` 通过。Windows 部署矩阵通过 4 组，跳过 POSIX 生命周期脚本，未启动真实 Docker 容器。
- [x] TS-002 · `0214ccf` 迁移搜索限流器，验证高优先级、同级顺序、异常释放名额及队列统计。Node 18.20.8 和 24.24.0 均通过 51 项单测。Node 24 根目录 `npm test` 和 `npm run test:ui`（6/6）通过。两模块随 Next 2.0.23 从 2.0.22 解包升级，Chrome 交互通过。
- [x] TS-003 · `7d0800a` 迁移种子解析，覆盖二进制 info 原始字节哈希与偏移、截断输入和磁力链接。另用 432 个单字节变体与旧版比对，结果一致。
- [x] TS-004 · `64d6161` 迁移 IP/CIDR 解析，覆盖地址族隔离、前缀边界、映射地址去重和严格模式错误码。786 个前缀样例与旧版结果一致，`npm run test:ui -- --only ui-auth-check` 通过。
- [x] TS-005 · `9b3bea5` 迁移媒体库路径，覆盖空布局、非法相对路径、模板变量和跨平台下载目录。234 个迁移与预览样例和旧版结果一致。
- TS-003～005 在 Windows / Node 24.24.0 验证。根目录 `npm run typecheck:server`、`npm run lint`、`npm test`（54 项单测及烟测、性能检查）和 `npm run test:deploy`（4/4）通过。未实跑 Docker 或 POSIX 生命周期脚本。在 `web` 运行 `npm run build:next -- --version 2.0.24 --upgrade-from ../dist/anirss-next-2.0.23.fpk`，解包升级和 Chrome 测试通过。
- [x] TS-006 · `2b70287` 迁移公共工具，验证正则错误详情、缓存淘汰与应用身份。Next 2.0.24 到 2.0.25 的解包升级与 Chrome 测试通过。直接读取正式版及 Next 2.0.25 解包后的模块，分别得到 `anirss` 1.16.2 和 `anirss-next` 2.0.0。根目录 `npm run test:deploy` 通过 4 组，未启动真实 Docker 容器，Windows 跳过 POSIX 生命周期脚本。
- [x] TS-007 · `ef4ebea` 迁移 RSS/Atom 解析，补测 GB2312、未知编码回退、磁力链接优先级、空源和网页错误。出站 HTTP 的临时声明已在 TS-013 移除。
- [x] TS-008 · `31563f4` 迁移番组元数据解析，验证同集多版本去重、特别篇计数和无标题时按行数回退。
- TS-006～008 在 Windows / Node 24.24.0 验证。各模块分别通过根目录 `npm run lint` 和 `npm test`，最终 57 项单测、烟测和性能检查通过，另通过 `npm run typecheck:server`。与 `5ca72c8` 比对 180 组输入，忽略抓取时间后结果一致。在 `web` 运行 `npm run build:next -- --version 2.0.26 --upgrade-from ../dist/anirss-next-2.0.25.fpk`，解包升级与 Chrome 测试通过。
- [x] TS-009 · `3f797a7` 迁移出站连接池，保留协议、TLS 策略、公网访问与已验证地址集合的隔离。源码与生成 JS 同步提交。
- [x] TS-010 · `67d6228` 迁移字幕压缩包解析，保留 CommonJS 接口及 ZIP、TAR、gzip 处理。临时声明 `hardlink.d.ts` 在迁移 hardlink 时移除。
- [x] TS-011 · `98fb973`、`d556f2d` 迁移出站地址校验。覆盖固定 DNS 回调、双栈地址、混合私网结果拒绝和解析错误传递。
- [x] TS-012 · `4acf279` 补充代理配置和请求分流基线，`0a5f59b` 将 `proxy.js` 迁移到 TypeScript 并保留生成 JS。与旧版对照 432 组配置，规范化、公开字段、绕过规则及适用的 HTTP 代理请求方案一致，保留 13 个导出名称。
- 在 `web` 执行 `npm run build:next -- --version 2.0.41 --upgrade-from ../dist/anirss-next-2.0.40.fpk`，升级、重启与 Chrome 模拟 HTTP、SOCKS5 代理回归通过。
- [x] TS-013 · `25c6503` 补测逐跳校验、重定向上限和流式响应字节边界。`c833b93` 修复全局代理开启时 `proxy: null` 引发的空对象错误，空值沿用全局代理和绕过规则。`49330ed` 迁移出站 HTTP，保留生成 JS 并移除临时声明。
- 在 `web` 执行 `npm run build:next -- --version 2.0.43 --upgrade-from ../dist/anirss-next-2.0.42.fpk`，升级、重启和 Chrome 回归通过。解包后对照 16 组本地 HTTP 请求，普通响应、gzip、Brotli、deflate、原始 deflate、损坏压缩数据、重定向和上游错误在两档大小限制下结果一致。

- [x] TS-014 · `b78bcc6` 补测会话过期后仅重登一次、Cookie 更新和 TCP 连接复用。`cb08a2a` 将 qBittorrent 客户端迁移到 TypeScript，保留生成 JS 和 CommonJS 导出。
- 在 `web` 执行 `npm run build:next -- --version 2.0.45 --upgrade-from ../dist/anirss-next-2.0.44.fpk`，升级、重启与 Chrome 回归通过。Ubuntu 22.04 临时 Docker 镜像通过模拟下载器、重启和双监听验证，原 Alpine 镜像仍待补验。

### 后端框架接入

截至 2.0.61，Fastify 已接管 42 个接口，31 个共享后端 JS 文件中有 17 个由 TypeScript 生成。详见[接口清单](BACKEND-MIGRATION.md)。

- [x] Next 2.0.61 · `2aa958e` 接管 DL-004 允许重下，`1a8e1c9` 接管图片和封面，`a935576` 接管地址解析和集数识别，`3678b36` 完成 TS-015 更新检查。从 2.0.60 升级、重启及解包 Chrome 回归通过。
- 在 Ubuntu 22.04 上分别解包两版，用断网的 qBittorrent 5.2.3 容器验证允许重下后已见数减少 1，重启后保持不变。再次提交返回 `duplicate`，下载器仍只有一个任务。通过回环服务核对番剧名称优先取元数据、缺失时回退到 RSS 标题，以及集数、图片和封面的字节与响应头。

- [x] Next 下载重试 2.0.60 · `6f311d2` 接管 DL-003 下载重试，`98b2bcc` 验证下载器拒绝后再次重试成功、记录 ID 不变且错误清空。web 下执行 `npm run build:next -- --version 2.0.60 --upgrade-from ../dist/anirss-next-2.0.59.fpk`，升级、重启及解包 Chrome 回归通过。
- Ubuntu 22.04.5 / Node 24.15.0 校验两包摘要后分别解包，经 Unix Socket 网关验证 401、403、404、忽略非法正文、已跳过和并发提交保护。使用回环模拟失败服务和独立断网的 qBittorrent 5.2.3 容器，确认失败后沿用原记录重试成功、重启后本地重复返回 409 DUPLICATE、下载器重复返回 200 且 ok=false，唯一任务哈希与测试磁力链接一致。未进行种子传输。

- [x] Next 清空下载记录 2.0.59 · `81dde46` 接管 DL-005 清空下载记录，`b6adcc0` 用 Chrome 核对取消、确认、清空数量和追番已见计数。在 web 执行 `npm run build:next -- --version 2.0.59 --upgrade-from ../dist/anirss-next-2.0.58.fpk`，升级、重启与解包 Chrome 回归通过。
- Ubuntu 22.04.5 / Node 24.15.0 校验两个 FPK 摘要并分别解包。各使用独立数据、回环 RSS 和禁用外网的临时 qBittorrent 5.2.3 容器，经 Unix Socket 网关验证 401、403、忽略非法正文、连续清空返回 1 和 0。重启后历史为空，已见计数及下载器任务哈希保持。再次手动下载时本地历史已不再拦截，下载器识别重复任务。未进行种子传输。

- [x] Next 全部检查 2.0.58 · `8e2be58` 接管 SUB-011 全部检查，`caf2baa` 验证全部暂停时 Fastify 返回 202 且四项计数均为零。web 下执行 `npm run build:next -- --version 2.0.58 --upgrade-from ../dist/anirss-next-2.0.57.fpk`，升级、重启和解包 Chrome 回归通过。
- Ubuntu 22.04.5 / Node 24.15.0 核对两包摘要，隔离解包后经 Unix Socket 网关验证 401、403、空列表和忽略非法正文。回环 RSS 阻塞时 4 条启用、1 条暂停，首次 started=4、checking=2、queued=2，重复请求 started=0，放行后仅启用项各抓取一次。重启后启用状态保留。
- 2.0.58 另用禁用外网的临时 qBittorrent 5.2.3 容器验证。模拟 RSS 新增一条测试磁力链接，连续两批完成后仅一条下载记录，WebAPI 返回的唯一任务哈希匹配。未进行种子传输。

- [x] Next 番组信息刷新 2.0.57 · `d2d0010` 接管 SUB-002 番组信息刷新，`c1de40e` 避免 Next 刷新失败时把上游正文写入元数据和日志。已有历史记录不做批量改写。Chrome 验证无主页、上游失败、重新刷新成功和 Fastify 实际分发。
- 在 web 执行 `npm run build:next -- --version 2.0.57 --upgrade-from ../dist/anirss-next-2.0.56.fpk`，升级、重启与解包 Chrome 回归通过。
- Ubuntu 22.04.5 x86_64 / Node 24.15.0 校验两包 SHA-256 并隔离解包。经 Unix Socket 网关验证 401、403、404、忽略非法正文、只选图片时直连、选择番剧信息时走模拟代理、直连地址优先、502 和恢复。2.0.56 会回显并保存模拟上游正文，2.0.57 的响应、元数据及日志均无该片段，重启后再次核对。

- [x] Next 单集下载 2.0.56 · `c881ff3` 接管 SUB-014 单集下载，`941c953` 在 Chrome 核对缺少 key、条目不存在、已跳过、成功、重复及失败响应，确认解包服务实际走 Fastify。
- 在 web 执行 `npm run build:next -- --version 2.0.56 --upgrade-from ../dist/anirss-next-2.0.55.fpk`，升级、重启与解包 Chrome 回归通过。
- Ubuntu 22.04.5 x86_64 / Node 24.15.0 上核对两包 SHA-256，分别解包并用独立数据、模拟 RSS 和 qBittorrent 经 Unix Socket 网关验证。两版均通过 401、403、404、非法 JSON、缺少 key、跳过与恢复、首次提交和重启去重。强制下载仍识别下载器已有任务，模拟下载器拒绝添加（415）时接口返回 200、ok=false、record.status=failed。

- [x] Next 补下现有匹配 2.0.55 · `4b4427c` 接管 SUB-014 补下现有匹配，`f8fb8c6` 验证检查期间返回 409、用户取消和确认后的实际分发、重复统计及模拟下载器提交次数。
- 在 web 执行 `npm run build:next -- --version 2.0.55 --upgrade-from ../dist/anirss-next-2.0.54.fpk`，升级、重启与解包 Chrome 回归通过。
- Ubuntu 22.04.5 x86_64 / Node 24.24.0 实机校验两个 FPK 的 SHA-256 后分别解包。独立数据、回环模拟 RSS 和 qBittorrent，通过 Unix Socket 与网关前缀核对 401、403、404、409，非法 JSON 正文被忽略。首次补下添加 1 次，重启后会话及已见保留，再补下返回 downloaded=1、duplicates=1，两版各自累计只添加 1 次。

- [x] Next 单条追番检查 2.0.54 · `8790939` 接管 SUB-011 单条追番检查。`adbda1f` 用回环 RSS 暂停首次检查，验证第二次返回 409，首次随后返回 200、总计 151 条、明细 150 条且未下载。解包 Chrome 确认手动检查也经过 Fastify。
- 在 web 执行 `npm run build:next -- --version 2.0.54 --upgrade-from ../dist/anirss-next-2.0.53.fpk`，升级、重启及 Chrome 回归通过。对照包从 `c60ca45` 重建，首次状态轮询预期 304 实得 200，隔离工作树原样重跑通过。

- [x] Next 逐条跳过与恢复 2.0.53 · `fa903b4` · SUB-013 的 `PUT /api/subs/:id/skip-item` 由 Fastify 处理。独立包覆盖 CSRF、缺失订阅优先于非法正文、网关 ID 和检查中 409。解包 Chrome 核对字符串布尔值被拒绝，跳过和恢复后缓存同步更新。
- Windows / Node 24.22.2 通过根目录 `npm run lint`、`npm test`、`npm run test:bundle`、`npm run test:ui`（6/6）和 web 下 `npm test`、`npm run build:next -- --version 2.0.53 --upgrade-from ../dist/anirss-next-2.0.52.fpk`，含升级及重启演练。
- fnOS x86_64 / Node 24.15.0 隔离解包 2.0.53，校验包摘要后使用独立数据、禁用的测试追番和回环模拟 RSS。通过临时 Unix Socket（0660）及网关前缀验证 401、403、非法 skipped、无种子链接、跳过与恢复。两次重启后会话和状态保留，未下载条目恢复后已见标记清除。测试目录已清理，未安装应用或接入真实下载器。
- [x] Next 追番缓存读取 2.0.52 · `ca4d3ed` · Fastify 接管 `GET /api/subs/:id/items`。独立包覆盖匿名拒绝且不读缓存、路径与方法匹配、网关 ID、缺失订阅和空缓存。源码及解包 Chrome 直接请求接口，确认 151 条模拟 RSS 保留完整总数、标记截断，前 150 条与预览一致。
- Windows / Node 24.22.2 通过根目录 `npm run lint`、`npm test`、`npm run test:bundle`、`npm run test:ui`（6/6）和 web 下 `npm test`、`npm run build:next -- --version 2.0.52 --upgrade-from ../dist/anirss-next-2.0.51.fpk`。升级及重启演练覆盖首次预览前的空缓存和预览后未截断的缓存。未做真机安装。
- [x] Next 已保存追番预览 2.0.51 · SUB-012 的 `POST /api/subs/:id/preview` 由 Fastify 处理。独立包覆盖 CSRF、网关 ID、忽略正文、缺失订阅和 502 脱敏。解包 Chrome 确认两条中仅一条匹配，仍可查看未匹配条目。
- Windows / Node 24.22.2 通过根目录 `npm run lint`、`npm test`、`npm run test:bundle`、`npm run test:ui`（6/6）和 web 下 `npm test`、`npm run build:next -- --version 2.0.51 --upgrade-from ../dist/anirss-next-2.0.50.fpk`。两版 FPK 解包复跑 `web/test-upgrade.mjs`，确认升级后首次预览填充缓存、已见记录保留、重启验证通过。使用模拟 RSS，未做真机安装。
- [x] Next 追番重置 2.0.50 · Fastify 接管 `POST /api/subs/:id/reset`。独立包验证 CSRF、订阅不存在、忽略非法正文和网关 ID。SUB-015 编辑表单仍使用 resetSeen，另对独立接口验证清空已见、解除去重、保留下载历史和其他追番的已见数量。
- Windows / Node 24.22.2 通过根目录 `npm run lint`、`npm test`、`npm run test:bundle`、`npm run test:ui`（6/6）和 web 下 `npm test`、`npm run build:next -- --version 2.0.50 --upgrade-from ../dist/anirss-next-2.0.49.fpk`。解包 Chrome 确认新路由命中。两版 FPK 解包后复跑 `web/test-upgrade.mjs`，确认升级保留已见记录，重置后落盘且重启仍为空。未做真机安装。
- [x] Next 追番启停 2.0.49 · SUB-001 的 `POST /api/subs/:id/toggle` 由 Fastify 处理。独立包覆盖 CSRF、查找优先于解析、非法 JSON、显式启停、默认反转和网关 ID。解包 Chrome 确认两次启停均经过新路由，刷新后状态保留。
- Windows / Node 24.22.2 通过根目录 `npm run lint`、`npm test`、`npm run test:ui`（6/6）、`npm run test:bundle` 和 web 下 `npm test`、`npm run build:next -- --version 2.0.49`。以 `5e3ba68` 源码组装的后端和新包解包服务运行 `web/test-upgrade.mjs`，升级、重启后会话、媒体库、追番和已读记录保留。未使用历史 2.0.48 FPK，未做真机安装。
- [x] Next 订阅增删改 2.0.48 · [订阅路由](../server/pilot/subs.ts) 复用引擎和 JSON 解析器。独立包测试覆盖 CSRF、网关 ID、模拟首次检查警告和不存在的订阅优先于非法正文报错。
- 根目录 `npm run lint`、`npm test`、`npm run test:bundle` 和 web 下 `npm run build:next -- --version 2.0.48` 通过。解包 Chrome 测试确认三条写路由由 Fastify 处理，编辑与删除后重载核对。用 `b657869` 和当前源码分别组装服务，`web/test-upgrade.mjs` 验证升级和重启后会话、媒体库、追番及已读记录保留。未使用历史 2.0.47 FPK，未做真机安装。

- [x] Next 代理作用范围 2.0.47 · `baf26f6` 在 TS 代理模块统一处理范围，`f1c5703` 在手写 JS 引擎、字幕和更新检查中标明业务类别。`b1b06d0` 增加 Next 选项，`0369643` 验证保存回读、还原、RSS 直连与代理及地址绕过。
- 在 `web` 执行 `npm run build:next -- --version 2.0.47 --upgrade-from ../dist/anirss-next-2.0.46.fpk`，旧配置默认全选，部分选择重启后保留。使用本地模拟代理，未连接外部站点。

- [x] Next 订阅列表 2.0.46 · `f44ab9a`、`a214882` 核对升级前后的订阅 ID 和公开字段，仅排除动态时间 now。`2cafdfd` 将 `GET /api/subs` 接入 Fastify，覆盖鉴权失败时不读取、空列表、多条顺序、忽略 limit、隐藏 seen 和精确分发。
- 在 `web` 执行 `npm run build:next -- --version 2.0.46 --upgrade-from ../dist/anirss-next-2.0.45.fpk`，升级、重启与解包 Chrome 回归通过。补充 ID 断言后重新解包验证升级通过。

- [x] Next RSS 预览 · `c1cf57b` 接管 `POST /api/preview`，复用共享 JSON 解析器和 `engine.previewInput`。`9afdf64` 验证保留 NOT_A_FEED 固定提示，其他 5xx 隐藏详情并仅记录失败状态。`5163069` 验证 Fastify 实际分发、错误输入和 151 条数据的匹配统计及截断。
- 在 `web` 执行 `npm run build:next -- --version 2.0.44 --upgrade-from ../dist/anirss-next-2.0.43.fpk`，升级、重启和 Chrome 回归通过。模拟 RSS 对照 13 组请求，覆盖 CSRF、非法 JSON、地址、正则、非 RSS 内容和重定向。归一化模拟地址并排除抓取时间后，状态码、Content-Type、Cache-Control 及 JSON 一致。

- [x] Next 番剧搜索 · `83b89dd` 接管 `GET /api/search`，保留重复参数、两阶段缓存和部分结果。`294eb0f` 在解包进程验证鉴权、关键词边界、共享抓取、RSS 中断与上游错误脱敏。`f866861` 统一日志与响应状态判断。保留 SEARCH_TIMEOUT、SEARCH_FAILED 和 NOT_A_FEED 提示，其他 5xx 保留错误码并隐藏详情，HTTP_STATUS 不再回显上游响应片段。
- 在 `web` 执行 `npm run build:next -- --version 2.0.42 --upgrade-from ../dist/anirss-next-2.0.41.fpk`，升级、重启和 Chrome 回归通过。模拟站点对照 10 组查询，覆盖无效输入、无结果、core、full 和重复参数。归一化站点 ID、地址并排除时间戳和耗时后，状态码、Content-Type、Cache-Control 及 JSON 一致。

- [x] Next 修改和删除媒体库预设 · `bc9feee` 接管 `PUT /api/paths/:id` 和 `DELETE /api/paths/:id`，沿用原有预设校验与删除保护。`a826a29` 验证 Fastify 实际分发、查找先于解析、关联追番、重复删除和重启持久化。
- 在 `web` 执行 `npm run build:next -- --version 2.0.40 --upgrade-from ../dist/anirss-next-2.0.39.fpk`，升级、重启和 Chrome 回归通过。新旧包对照 13 组请求，覆盖 CSRF、编码路径、长 ID、默认目录、非法输入、修改及删除。归一化生成的 ID 和时间戳后，状态码、Content-Type、Cache-Control、JSON 及每次操作后的预设状态一致。

- [x] Next 新增媒体库预设 · `9acd8f1` 接管 `POST /api/paths`，沿用共享入口的校验和保存逻辑。`f0d76d7` 验证 Fastify 返回 201、无效输入不写入、新预设不改变默认目录及重启持久化。
- 在 `web` 执行 `npm run build:next -- --version 2.0.39 --upgrade-from ../dist/anirss-next-2.0.38.fpk`，升级、重启和 Chrome 回归通过。新旧包对照 12 组请求，覆盖 CSRF、名称长度、根目录、布局及旧版模板。分别验证生成的 ID、时间戳和回读内容后，排除 ID 和时间戳，状态码、Content-Type、Cache-Control 及 JSON 一致。

- [x] Next 默认下载目录 · `5aaa149` 接管 `PUT /api/paths/default-download`，与原入口共用校验和保存逻辑。`8540a1e` 验证选择、切换、清除、无效输入不改变原值，以及设置和清除后的重启持久化。
- 在 `web` 执行 `npm run build:next -- --version 2.0.38 --upgrade-from ../dist/anirss-next-2.0.37.fpk`，升级、重启和 Chrome 回归通过。新旧包对照 12 组请求，归一化模拟媒体库 ID 后，状态码、Content-Type、Cache-Control、JSON 及每次请求后的默认目录一致。

- [x] Next 站点删除 · `b80be11` 接管 `DELETE /api/bases/:id`，沿用原有删除逻辑和单段 ID 解码规则。`982b193` 验证 Fastify 实际分发、默认禁写、引用冲突、忽略无效正文、重复删除与重启持久化。
- 在 `web` 执行 `npm run build:next -- --version 2.0.37 --upgrade-from ../dist/anirss-next-2.0.36.fpk`，升级、重启和 Chrome 回归通过。对照包从 `cc24338` 重建。9 组请求覆盖 CSRF、编码路径、长 ID、删除及重复删除，状态码、Content-Type、Cache-Control 和 JSON 一致。

- [x] Next 站点修改 · `7aaf793` 接管 `PUT /api/bases/:id`，宿主只转发单段 ID 并重新编码参数，避免二次解码。`4e69a84` 验证禁写和站点查找先于正文解析、改名不影响追番、改地址后相对路径同步与重启持久化。
- 在 `web` 执行 `npm run build:next -- --version 2.0.36 --upgrade-from ../dist/anirss-next-2.0.35.fpk`，升级、重启和 Chrome 回归通过。新旧包对照 11 组开发模式请求，覆盖编码斜杠、长 ID、非法输入和更新，状态码、Content-Type、Cache-Control 及 JSON 一致。

- [x] Next 站点新增 · `00f0f98` 接管 `POST /api/bases`，`95ca246` 验证默认禁写先于 JSON 解析、开发模式地址校验、201 响应、重启持久化和 Fastify 分发。
- 在 `web` 执行 `npm run build:next -- --version 2.0.35 --upgrade-from ../dist/anirss-next-2.0.34.fpk`，升级、重启和 Chrome 回归通过。两包另对照 9 组开发模式请求，覆盖空正文、非法 JSON、名称和地址校验、备注截断与创建。核对动态 ID 和时间戳后，其余响应字段、状态码及关键响应头一致。

- [x] Next 代理连接测试 · `3608b50` 接管 `POST /api/proxy/test`，`5d70773` 在浏览器中验证 HTTP、SOCKS5、认证失败、响应脱敏和 Fastify 分发。
- 在 `web` 执行 `npm run build:next -- --version 2.0.34 --upgrade-from ../dist/anirss-next-2.0.33.fpk`，升级、重启和 Chrome 回归通过。另用本地模拟代理对照两包，成功和 20 秒超时响应去除 `at`、`durationMs` 后一致。

- [x] Next 代理配置保存 · `8fd0673` 接管 `PUT /api/proxy`，`70fd86b` 验证解包后请求由 Fastify 处理。旧包保存的密码在同目标下保留，端口越界时归零并清除密码，另覆盖主动清除、禁用、重启重载和配置文件无明文密码。
- 从 `32a2257` 重建 2.0.32 对照包。在 `web` 执行 `npm run build:next -- --version 2.0.33 --upgrade-from ../dist/anirss-next-2.0.32.fpk`，升级、重启和 Chrome 模拟 HTTP/SOCKS5 代理回归通过。

- [x] Next 下载器配置保存 · `3ec3b8e` 接管 `PUT /api/qb/config`，复用原有鉴权、JSON 解析和配置保存逻辑。`f143790` 核对解包后保存请求由 Fastify 处理，验证同目标保留密码、切换用户清除密码、重启后配置保持及配置文件无明文密码。
- 在 `web` 执行 `npm run build:next -- --version 2.0.32 --upgrade-from ../dist/anirss-next-2.0.31.fpk` 通过升级、重启与 Chrome 回归。新旧包对照 15 组保存请求，覆盖 CSRF、错误输入、密码保留与清除、切换地址和 2 MiB 边界。归一化模拟端口后响应一致，超限 1 字节均断开连接。另用同一临时数据目录验证旧包保存的已验证配置在新包可复用密码连接，切换用户名后密码和验证记录均清除。

- [x] Next 下载器连接测试 · `f8ae784` 提取共享 JSON 解析器并保留生成 JS，`3042d0e` 将 `POST /api/qb/test` 接入 Fastify。`fa96aaa` 从解包进程确认 403、400、200、502 均由新路由处理，`167ae3f` 补测登录失败、超时和未知异常脱敏。
- 在 `web` 执行 `npm run build:next -- --version 2.0.31 --upgrade-from ../dist/anirss-next-2.0.30.fpk` 通过升级、重启与 Chrome 回归。使用随机端口模拟下载器，新旧包 12 组请求结果一致，覆盖空正文、不同内容类型、非法 JSON、CSRF 和默认 2 MiB 边界。

- [x] Next 更新检查 · `9f0359e` 按方法与路径分发，复用会话、来源和 CSRF 校验。`cf66842` 接管 `POST /api/updates/check`，仅该接口忽略请求体，沿用原有检查器的并发合并、5 分钟成功缓存与失败重试。`3b394f6` 在解包进程模拟发布源，确认 Fastify 实际处理 403 和 200。
- 在 `web` 执行 `npm run build:next -- --version 2.0.30 --upgrade-from ../dist/anirss-next-2.0.29.fpk` 通过升级、重启与 Chrome 测试。新旧包对照 12 组请求，涵盖初始化前、匿名、CSRF、来源、错误方法、上游失败、重试和缓存，状态码、关键响应头与 JSON 一致。

- [x] Next 首批路由 · `ab671bb`、`bc8c0f2` 让 FPK 和 Docker 构建目录共用独立 API 包及第三方许可。`21df0bb` 在监听前初始化 Fastify，接管 `GET /api/health` 和 `GET /api/logs`，复用原有认证和日志。正式版和本地源码启动仍走原分发。
- [x] Next 第二批路由 · `aff7329` 抽出认证插件与公共错误处理，保留 429 重试信息，隐藏 5xx 内部详情。`a06858f`、`5f8add9` 接管 `GET /api/bases`、`GET /api/paths`、`GET /api/downloads`、`GET /api/qb/status`，保留原有写请求分发。
- [x] Next 状态轮询 · `7515395` 提取[共享状态缓存](../server/src/state-cache.ts)，`9d1ee69` 将 `GET /api/state` 接入 Fastify，`0dc1b59` 验证解包后的鉴权、gzip、304 空响应及修改订阅后旧 ETag 失效。条件命中时不调用 `engine.state()`，同一版本的原文与压缩响应只构建一次状态。
- 在 `web` 执行 `npm run build:next -- --version 2.0.29 --upgrade-from ../dist/anirss-next-2.0.28.fpk`，升级、重启与 Chrome 回归通过。两个包各载入 1010 条模拟下载记录，对照匿名与登录、identity 与 gzip、无条件与 ETag 命中或失配共 12 组请求。状态码、关键响应头与响应体一致，已归一化时间、临时目录和监听端口，并分别核对各实例的 ETag。
- `66e47ba` 在解包服务核对四条路由的认证拒绝、成功响应和 Fastify 匹配事件。Windows / Node 24.24.0 在 `web` 执行 `npm run build:next -- --version 2.0.28 --upgrade-from ../dist/anirss-next-2.0.27.fpk` 通过升级、重启和 Chrome 测试。另在两个包的独立临时目录各载入相同的 1010 条模拟下载记录，比较 60 组匿名及登录请求的状态码、关键响应头和 JSON，动态时间戳只核对类型，结果一致。
- `a78066a` 在解包测试中通过 Fastify 事件确认直连健康检查 200、网关日志未初始化 401、创建账号后日志 200。Windows / Node 24.24.0 在 `web` 执行 `npm run build:next -- --version 2.0.27 --upgrade-from ../dist/anirss-next-2.0.26.fpk` 通过升级及 Chrome 回归。FPK 从 439898 增至 852241 字节，保留 2.0.26 供回滚。
- 在 Docker 构建目录副本运行 Node，验证缺包时监听前失败、Windows 命名管道保留及剥离前缀、302 和无效编码 400。后续分别在 Ubuntu 临时容器（Next 2.0.45）和 fnOS 隔离解包服务（Next 2.0.53）验证了 Unix Socket。原 Dockerfile 构建、飞牛真机安装和长时间运行指标仍待验证。

- 已确认 2.0 目标为 Node 24、Fastify 5、TypeBox、esbuild 自包含打包，过渡期保留生成 JS。当前仅在 [试点目录](../server/pilot/api.ts) 使用独立的 Node20 模块解析配置，运行目标为 Node 24。正式版保留 Node 18 兼容性，Next 组装包和对应 CI 使用 Node 24。
- [ ] BE-001～007 · 从 `e0d9b4b` 开始。`3174fe3` 在[真实入口烟测](../dev/smoke.js)覆盖匿名健康检查、初始化前后及注销重启后的日志门禁、登录后的 HEAD 与尾斜杠。仍需补齐自然过期、完整接口清单及性能基线。
- [ ] BE-010～019 · `07c2a5c` 锁定构建依赖，`29e1625` 新增 `npm run test:bundle`。在仓库外临时目录启动独立 CommonJS 包，通过 TCP 验证身份、公共响应头、模拟认证与 230 条日志截取前 200 条。Next 组装包接入情况见下文，仍需验证真实容器与飞牛环境。
- `4c60ae1` 在独立包中加载真实 Store 与 AuthManager，通过调整测试会话时间戳验证空闲及绝对过期，确认轮询不续期。`29ae029` 让 TCP 和 Windows 命名管道共用分发器，验证并发匿名与登录访问、网关前缀、编码斜杠及来源隔离。该测试由宿主模拟路径预处理，尚未验证 POSIX Unix Socket。
- `5f8b43c`、`f047a64` 使用临时控制管道和独立 CLI 重置测试账号，验证重新登录前旧会话失效及新密码可登录。`5a8bdea` 验证独立正则 Worker 的替换、超时、并发限制及退出后名额复用。打包测试额外连续通过 3 次。CLI 和 Worker 仍单独配送。
- Windows / Node 24.24.0 通过根目录 `npm run typecheck:server`、`npm run lint`、`npm test`、`npm run test:bundle`、`npm run test:deploy`（现有部署矩阵 4/4）、`npm run test:ui`（6/6）和 `web` 下的 `npm test`。Windows 跳过 POSIX 生命周期，未启动真实 Docker 容器或在飞牛真机安装。

## 验证入口

- 在 `web` 目录执行 `npm test` 验证开发构建，执行 `npm run build:next` 验证实际安装包。
- 使用 mise 时可在 `web` 目录执行 `mise exec -- npm run build:next`；版本覆盖与依赖维护见 [前端开发说明](../web/README.md)。
- CI 工作流分流规则可在仓库根目录运行 `python dev/test_ci_scope.py` 检查。
- 先在 `web` 执行 `npm run build`，再回根目录执行 `python dev/build-next.py --docker-context dist/next-context`。目标须为新目录。使用 `docker build -t anirss-next:ci dist/next-context` 构建镜像。
- 若可信的 1.16.2 源码位于相邻的 `anirss-main-ci` 目录，可运行 `node web/test-upgrade.mjs ../anirss-main-ci/app/server/index.js dist/next-context/app/server/index.js 2.0.0 --rollback` 复跑模拟迁移与回滚。
