# AniRSS Next 迁移清单

Next 在 `next` 分支开发，正式版继续使用 `main` 分支。每项独立提交，先完成验证再推送；安装测试始终使用独立数据目录，避免同一任务被多个实例重复执行。

## 第一阶段 · 正式版 2.0.0

- 用户已完成 Next 实际使用验证。正式包沿用 anirss 身份、会话和数据目录，保留 Next 独立测试入口。
- 以 1.16.2（dde2db7）创建隔离数据，验证旧会话、账号登录、目录预设、停用追番及已见记录，重启后复核。回滚使用原数据和原会话快照，不证明旧版能够读取升级后的数据。
- [x] 从 1.16.2 的 `dde2db7` 创建并推送 [maintenance/1.x](https://github.com/StoneBeast/anirss/tree/maintenance/1.x)，保留旧版维护入口。
- [x] 飞牛正式版从 1.16.2 覆盖升级至 2.0.0。运行账号为 `anirss`，18181 和 Unix Socket 的健康检查通过，网关首页正常。安装目录中 50 个前后端文件与候选包一致。账号已初始化，配置中可见追番、补番、预设和下载记录。未与升级前数据逐条比对。
- [x] [功能 PR #40](https://github.com/StoneBeast/anirss/pull/40) 与 [发布 PR #41](https://github.com/StoneBeast/anirss/pull/41) 均通过 9 项检查，依次合入 `main`。发布提交为 `82b16ff`。
- [x] 推送标签 `v2.0.0` 并将正式版同步至 `next`，同步提交 `af40cf9` 与发布提交的文件树一致。
- [x] [main CI](https://github.com/StoneBeast/anirss/actions/runs/52149704948) 与 [next 同步检查](https://github.com/StoneBeast/anirss/actions/runs/52149750982) 均为 9/9 通过。[发布工作流](https://github.com/StoneBeast/anirss/actions/runs/52149745036) 4/4 通过，含 Linux 升级、回滚至 1.16.2 和网关验证。
- [x] [v2.0.0 正式发布](https://github.com/StoneBeast/anirss/releases/tag/v2.0.0) 已上传 FPK 与 SHA256SUMS。发布包 SHA-256 为 `90a074c1446f23df90e95d9477024670921cedb3dc768e20a2d0690d5b64e7f6`。GHCR 与 Docker Hub 均已推送 amd64、arm64 镜像，标签为 `2.0.0` 和 `latest`。

## 第二阶段 · 发布后整理

- [ ] 统一源码启动、FPK 和 Docker 的前后端入口，保留 Next 独立安装身份。以三种启动方式加载同一新版界面和 API 为验收条件。
- [ ] 提取仍在使用的样式和资源，补齐新版回归覆盖后移除旧页面和原生 API 分发器。验证正式版、Next 均可独立构建并通过完整回归。
- [ ] 合并重复的测试和 CI 步骤，保留网关、会话隔离、升级和恢复备份测试。核对必需检查名称与上传产物。
- [ ] 归档迁移记录、修正失效链接，核对临时分支是否存在未合入改动后再清理。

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
  - 用户完成 2.0.99 → 2.0.100 实机升级。应用中心确认版本，50 个服务端和前端文件与 FPK 逐字节摘要一致。停用再启用 Next 后 18183 健康检查正常、Socket 重建、数据目录不变、账号状态正常，原浏览器会话可进入总览并显示 2 个自动检查任务。正式版 1.16.2 的 Socket 未变。此前未测三版共存。
  - 用户随后卸载并选择删除应用数据，再重新安装 2.0.100。重装后配置文件新建，追番、补番、目录预设数均为 0，账号已初始化，健康检查正常。正式版 Socket 与数据目录 inode 未变。未验证所有旧数据均已清除。
  - 实机仅保留父目录读写授权并重启 Next 后，源目录选择器能看到子目录，进入时报无访问权限。用户先授权子目录再授权父目录后，从父目录进入成功。以 Next 应用账号在两级目录分别创建临时文件、写入、读回比对、删除并确认无残留。再下一级 104 个目录中，102 个通过读写及遍历权限检查，2 个仅可遍历，均有独立的 system.trim_acl 记录。未单独验证授权顺序的影响。
  - 飞牛上可用 `/usr/trim/bin/trimacl "目录路径"` 只读检查权限。两个异常目录都显示 `exclude inheritance permissions`，且没有 Next 的授权条目。正常对照目录显示继承自父目录。硬链接文件也可能单独禁止继承，目录可写不能证明已有文件可读。
  - 两个目录恢复父目录继承后，Next 账号通过全部 104 个一级子目录的权限检查，两个修复目录均通过临时文件写入、读回及清理。两目录内 44 个单链接文件可读，30 个硬链接文件仍不可读，未改动文件权限。
- [x] 在隔离环境验证管理员恢复、凭据安全与下载目录授权，确认无生产任务被导入。
- [x] `2.0.10` 在 Ubuntu 隔离环境使用真实 qBittorrent 验证定时追番、种子上传、普通磁力传输、落盘校验、自动硬链接与允许重下。
- [x] fnOS `2.0.13` 隔离服务通过真实 Mikan API 联调：默认线路搜索 Odd Taxi，同一进程依次请求 `core` 与 `full`，均返回 1 部作品、1 个字幕组与 1 条 RSS，`pending` 从 `true` 变为 `false`。
- [x] SEARCH-002 弱网重试与结果提示：`2.0.15` 在 fnOS 隔离实例复测，重试前后均有可选字幕组，重试补全 RSS 统计，缺页标记仍保留，详见 [功能迁移对照表](MIGRATION.md#验收记录)。
- [x] SEARCH-002 本地模拟慢主页，首屏短等后显示已有结果，第二阶段复用请求补全名称和统计。
- [x] 飞牛 2.0.96 隔离解包真实搜索「久留美」，蜜柑番剧页 4059 的15个字幕组 ID/名称/可选 RSS 全一致；core→full 真实后台补全。
- [x] 飞牛2.0.96真实站点慢响应后，隔离实例经SSH中转的实际Chrome页面自动展示补全状态（未操作已安装实例）。
- [x] 站点本次稳定，飞牛2.0.96真实 Odd Taxi 电影2789 2组及TV2431 3组，均与官网ID/名称/可选RSS完整一致（2026-12-27）。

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

- 用户已完成 Next 实际使用验证。权限排查结束，硬链接保留原有授权，不再调整。Next 2.0.100 → 2.0.101 本地隔离升级与解包浏览器测试通过。
- 正式版在独立工作区准备，功能分支 `codex/stable-v2`，版本分支 `release/2.0.0`。沿用 anirss 身份、登录 Cookie 和数据目录。1.16.2 隔离升级、重启、恢复旧数据和旧会话、正式包浏览器回归通过。正式版实机结果见第一阶段。

- [x] Next 前端改动独立执行类型检查、构建、FPK 自检与 Chrome 解包测试，并上传 FPK 与 `SHA256SUMS`。
- [x] 纯文档改动仅检查分流规则；普通 CSS 与指定后端模块运行快速交互测试；鉴权、旧版公共入口、未分类变更及 `main` 非文档推送运行完整检查。
- [x] 完整浏览器回归与 Node 测试并行执行，正式发布流程在打包前等待两者通过。
- [x] `81c8af9`、`ca00ccc` 拆出外观测试，按加载事件和主题状态等待。根目录 `npm run lint`、`npm run test:ui` 通过。6 组耗时约为鉴权 23 秒、综合交互 129 秒、字幕 7 秒、局部更新 16 秒、弹层 6 秒、历史 4 秒。用临时失败脚本验证 `dist/ui-results/` 下保存 PNG 和逐脚本耗时、退出码日志，下一脚本继续运行。
- [x] 正式版 CI 分流本地补丁已基于 `origin/main`（`dde2db7`）重建在独立分支 `codex/main-ci-scope`，提交 `e6facad`，原记录 `eafdf24` 本机和远端均无法找到。保留正式版检查名称、原任务及发布流程，快速模式只选正式版现有脚本；6项单测及6项真实Git分流验证通过。按阶段5独立初审补正为 `d17c18d`，范围失败/异常输出显式失败、保留矩阵上下文，8项单测与6项CLI场景通过。GitHub 规则要求 PR、解决讨论、线性历史与 squash 合并，未指定必需检查名称。
- [x] Next 同步修正范围失败放行/矩阵上下文 `8827c81`；9项单测、160组本地逻辑组合检查、YAML原配置对比通过。
- [x] 阶段5正式版 `d17c18d` 与Next `8827c81` 联合定向独立 `gpt-6.2-astra` High 审查通过，无本地阻断问题。
- [x] 正式版检查分流随 #40 合入。[功能检查](https://github.com/StoneBeast/anirss/actions/runs/52148116953)和[发布检查](https://github.com/StoneBeast/anirss/actions/runs/52148960612)均包含 Node 20/24、部署矩阵、浏览器、FPK 和镜像任务。旧分流分支无需重复合并。
- [x] 增加 Next 测试包版本递增检查与 [隔离解包升级测试](../web/README.md#跨版本升级测试)。
- [x] `25c69f3` 用 1.16.2 服务生成临时数据，在副本上运行 Next、重启，再让 1.16.2 打开原目录。账号、下载预设、停用的追番与已见记录保留，重复检查未下载。另通过 2.0.21 到 2.0.22 的 Next 解包升级测试。
- [x] `78228ee` 从已构建的 `web/dist` 组装独立 Docker 构建目录，直接启动其中的服务两次，确认 `anirss-next`、18183 端口和首页内容。
- [x] Windows 本机无 Docker；飞牛独立 Docker 实跑 2.0.96 的 Alpine 构建、容器启动/重启、产物 manifest/哈希核验，通过并清理。2.0.97 本地另验 `--docker-context`，46 个服务端与 4 个前端文件均与 FPK 逐字节相同，本轮未重建 Docker 镜像。
- [x] `c98fb96` 补齐 7z 单元测试依赖。[Next CI](https://github.com/StoneBeast/anirss/actions/runs/52148096258) 9 项通过，已核对 `anirss-next-image` 和 `anirss-next-fpk` 上传记录。

## P3 · 后端 TypeScript 迁移

- [x] BE-090～096 子项 · 根目录 `npm run build:openapi` 从独立包的路由注册信息导出 `dist/openapi.json`，不启动监听。`node dev/test-openapi.js` 核对 66 条路径下的 76 个方法、动态 ID、图片、304 和特殊状态码。当时只描述响应；请求体、查询、鉴权及通用错误已在 2.0.95 离线扩展。
- [x] BE-090～096 子项 · 根目录 `npm run generate:api` 写入 `web/src/api.generated.d.ts`，`npm run check:api` 只读比对响应清单摘要和生成类型。已验证手动制造的漂移被拒绝且未被覆盖，恢复后检查通过，web 类型检查通过。
- [x] BE-090～096 扩展 · 842b63d 最后 12 项媒体、种子/字幕上传及导入契约。逐项核对实际注册 76 操作、权限、五档正文上限和忽略正文，生成声明与运行时原响应内容一致。完整包升级和 Chrome 验证通过。
- [x] BE-090～096 扩展 · fb5736d 离线契约扩展至站点、目录、追番、下载、连接配置、普通补番和硬链接等写入；标明忽略正文、可省略字段、真值转换、旧字段与查询参数。generate:api、check:api、web typecheck、lint 通过。
- [x] BE-090～096 扩展 · 598c26b 离线契约覆盖账号与全部读取接口、会话 Cookie/CSRF、通用错误及限流响应；不接入运行时请求校验。generate:api、check:api、web typecheck 和 lint 通过。普通写入及大型正文仍待建模。
- [x] BE-090～096 子项 · c807b6e 状态快照及剩余实际消费的响应接入生成类型。历史未声明的扩展字段保留兼容视图，原始日志不改写；Chrome 混合旧日志回归通过。
- [x] BE-090～096 子项 · 59a31aa 搜索、目录解析、媒体入库和整理预览/执行、补番路径预览及下载器实时状态接入生成响应类型。互斥分支保留只读视图缺失字段，不改变请求行为。web 类型检查和 2.0.94 解包升级、Chrome 集成回归通过。
- [x] BE-090～096 子项 · 13a8d3b 前端会话模块接入首批生成的成功响应类型。覆盖账号、追番、媒体库、连接测试、字幕、导入和更新，保留页面草稿、错误和加载状态。web 类型检查及打包 Chrome 回归通过。
- [x] BE-090～096 子项 · Next CI 增加 `npm run check:api`，根目录依赖安装后运行，不依赖 web 依赖。`python dev/test_ci_scope.py` 5 项通过，远端 Actions 未运行。
- [x] BE-090～096 子项 · 独立审查后复现旧补番 qb 数组触发 500，补齐 qb 和 lastTest 对象、数组或 null 的兼容模型。test:bundle 与 lint 通过。
- [x] BE-090～096 子项 · dev/test-bundle.js 遍历固定和动态路由，逐项核对 76 个方法和路径对应的 200、201 或 202 序列化器及匿名响应。npm run test:bundle 与 npm run lint 通过。
- [x] BE-090～096 子项 · 媒体库 8 项，核对目录浏览、路径解析、入库、字幕与重命名的预览令牌和执行结果。通过独立包测试和试点类型检查。
- [x] BE-090～096 子项 · 补番列表、磁力和种子新增、状态刷新、路径预览、单条入库设置共 6 项，覆盖混合路径结果和嵌套字幕。通过独立包测试和试点类型检查。
- [x] BE-090～096 子项 · 硬链接探测、配置、手动执行及两种字幕导入，验证空链接、复制、冲突和跳过原因。通过独立包测试和试点类型检查。
- [x] BE-090～096 子项 · qBittorrent 配置、测试、状态与代理配置、测试共 5 项，核对密码字段过滤、连接失败及活动任务。通过独立包测试和试点类型检查。
- [x] BE-090～096 子项 · 下载历史、重试、允许重下与追番单条下载共 4 项，验证 gzip、去重标志、重复与失败分支。通过独立包测试和试点类型检查。
- [x] BE-090～096 子项 · 两阶段搜索、更新检查与日志，覆盖首页等待状态、字幕组、耗时、更新失败及旧日志。通过独立包测试和试点类型检查。
- [x] BE-090～096 子项 · 配置导出与导入使用隔离引擎核对附件原文、模型序列化、导入计数和已见记录。通过独立包测试和试点类型检查。
- [x] BE-090～096 子项 · 状态快照复用各业务模型，核对真实快照序列化、gzip、304 和两个图片接口的原始字节。通过独立包测试和试点类型检查。
- [x] BE-090～096 子项 · 补齐 9 个账号响应模型，验证匿名、已登录、配置损坏及免密分支。 通过 npm run test:bundle 和 npm run lint。
- [x] BE-090～096 子项 · 名称解析、集号识别、RSS 预览、条目缓存和跳过共 5 项。验证空元数据、扩展字段、集号空值和缓存命中/未命中。 通过 npm run test:bundle 和 npm run lint。
- [x] BE-090～096 子项 · 手动检查与补下已有条目共用结果模型，核对完整计数、截断列表、请求参数及 409/502。 通过 npm run test:bundle 和 npm run lint。
- [x] BE-090～096 子项 · 追番列表、新增、编辑、启停、元数据刷新、重置和预览共 7 项。覆盖旧记录、首次检查结果及失败提示、编辑后回读与重置计数。 通过 npm run test:bundle 和 npm run lint。
- [x] BE-090～096 子项 · 站点列表、新增和更新声明响应模型。通过 npm run test:bundle 和 npm run lint，覆盖扩展字段回读、地址无效及同步追番数量从 1 到 0。自定义站点写入仅在测试中启用。
- [x] BE-090～096 子项 · 媒体库预设列表、新增、更新与默认下载目录声明响应模型。通过 npm run test:bundle 和 npm run lint，覆盖旧 path、缺失时间、重命名后回读及清空默认目录。
- [x] BE-090～096 子项 · 删除补番和字幕分别保留 deletedTorrent 与 removed。通过 npm run test:bundle 和 npm run lint，覆盖无哈希、空字幕库及记录不存在的 404 正文。
- [x] BE-090～096 子项 · 全部检查保留 202 和四项计数，清空下载记录保留 200 与 cleared。非零和零计数均通过 npm run test:bundle，npm run lint 通过。
- [x] BE-090～096 子项 · 站点、目录预设和追番删除共用 200 响应模型（56979ff）。账号恢复复用同一模型，退出保留 pauseBypass 布尔值。通过 npm run test:bundle 和 npm run lint。
- [x] BE-030～039 · 在独立包内用 Fastify inject 验证公开健康检查、匿名门禁、轮询与四种写方法的 CSRF 顺序（19bfe10），并验证状态缓存、gzip、304 和异常恢复（129c9ca）。阶段审查后补测缓存预热后的匿名条件请求返回 401 且无 ETag，写请求显式声明 JSON。通过 npm run test:bundle 和 npm run lint。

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
- [x] TS-010 · `67d6228` 迁移字幕压缩包解析，保留 CommonJS 接口及 ZIP、TAR、gzip 处理。TS-020 已移除硬链接临时声明。
- [x] TS-011 · `98fb973`、`d556f2d` 迁移出站地址校验。覆盖固定 DNS 回调、双栈地址、混合私网结果拒绝和解析错误传递。
- [x] TS-012 · `4acf279` 补充代理配置和请求分流基线，`0a5f59b` 将 `proxy.js` 迁移到 TypeScript 并保留生成 JS。与旧版对照 432 组配置，规范化、公开字段、绕过规则及适用的 HTTP 代理请求方案一致，保留 13 个导出名称。
- 在 `web` 执行 `npm run build:next -- --version 2.0.41 --upgrade-from ../dist/anirss-next-2.0.40.fpk`，升级、重启与 Chrome 模拟 HTTP、SOCKS5 代理回归通过。
- [x] TS-013 · `25c6503` 补测逐跳校验、重定向上限和流式响应字节边界。`c833b93` 修复全局代理开启时 `proxy: null` 引发的空对象错误，空值沿用全局代理和绕过规则。`49330ed` 迁移出站 HTTP，保留生成 JS 并移除临时声明。
- 在 `web` 执行 `npm run build:next -- --version 2.0.43 --upgrade-from ../dist/anirss-next-2.0.42.fpk`，升级、重启和 Chrome 回归通过。解包后对照 16 组本地 HTTP 请求，普通响应、gzip、Brotli、deflate、原始 deflate、损坏压缩数据、重定向和上游错误在两档大小限制下结果一致。

- [x] TS-014 · `b78bcc6` 补测会话过期后仅重登一次、Cookie 更新和 TCP 连接复用。`cb08a2a` 将 qBittorrent 客户端迁移到 TypeScript，保留生成 JS 和 CommonJS 导出。
- 在 `web` 执行 `npm run build:next -- --version 2.0.45 --upgrade-from ../dist/anirss-next-2.0.44.fpk`，升级、重启与 Chrome 回归通过。Ubuntu 22.04 临时 Docker 镜像通过模拟下载器、重启和双监听验证，原 Alpine 镜像仍待补验。

### 后端框架接入

截至 2.0.95，Fastify 已接管 76 个接口，38 个共享后端 JS 文件均由 TypeScript 生成。详见[接口清单](BACKEND-MIGRATION.md)。

- [x] Next 2.0.63 · `dc2901d`、`1701d7d` 接管磁力添加、种子上传和删除。web 下 `npm run build:next -- --version 2.0.63 --upgrade-from ../dist/anirss-next-2.0.62.fpk` 通过，覆盖 EX-001、EX-002、EX-005，验证超过 8 MiB 的种子被业务层拒绝。fnOS 隔离解包验证见[交接记录](BACKEND-MIGRATION.md#最近交付与验证)。
- 2.0.62、2.0.63 均在 Windows / Node 24.22.2 通过根目录 `npm run lint`、`npm test`、`npm run test:bundle`、`npm run test:ui`（6/6）及 web 下 `npm test`。TS-016 另通过 `npm run typecheck:server` 和 `npm run test:deploy`（4/4）。
- [x] Next 2.0.95 · c812d48：真实 TCP 测试隔离防护，只有已启动的子进程 stdout 精确公告该端口监听成功，才允许请求健康接口；校验健康 app/port/socket/ok 和子进程退出/信号。普通模拟数据的 qB 地址明确为空。新增抢占回环端口测试，两版均确认未请求假健康服务（foreignContacts: 0），重跑 191 组 HTTP 与 10 组会话边界均通过。 独立 GPT-6.2 Astra High 阶段3审查及 c812d48 定向复核通过，基线工作结项、性能门槛仍待处理。仅测试代码，先前性能与字节数据按当时同样禁用订阅/未触发 qB 的真实样本原样保留，不因探测防护修改而改写历史数值。
- [x] Next 2.0.95 · 5b4c966：新增 `--mode idle --idle-seconds 30 --idle-samples 3`，已初始化的数据重启后比较 1 秒及 30 秒无请求、无强制 GC 的 RSS 中位数；`--mode latency` 对实际双进程各预热 500 个 200 和 500 个 304 请求，等 10 秒后以四并发交替版本及 200/304 次序，四轮每类 500 个请求，保留全部轮次并比较 P95 中位数。另 `--mode rollback` 调用现有 web/test-upgrade.mjs 的真实 v1.16.2→Next→原始目录回滚演练，并先写合成空 config，防止老入口自动探测宿主旧 QBRSS。Windows 回滚、check:api、lint、test:bundle 通过；飞牛实机最终 TCP 191 组、Unix Socket 130 组、受控会话 10 组均通过并清理。
- [x] Next 2.0.95 · a09ac71：真实 TCP 业务对照扩至 191 组（增补导出、日志、qB 未配置状态、离线参数错误、下载记录/硬链接/下载器设置及重启写入；测试数据显式禁用真实 qB 地址，不测试外部网络探测）。新增 dev/compare-gateway.js，POSIX 真实 Unix Socket 130 组对照通过（保留/剥离网关前缀、转发 HTTPS 安全 Cookie、跨来源拒绝、网关 0660/重置 0600、SIGTERM 释放 Socket）。支持 compare-release.py --runner-output 将测试包和脚本移到隔离实机；--mode performance --soak-seconds N 测量 5 次冷启动、1000 个四并发请求、RSS/长期轮询，同时独立计数 100 次 304、20 次缓存 200 不重建，变更后仅重建一次。Windows 和飞牛的 300 秒/包测量已结束，最终数字和验收风险见后续记录。
- [x] Next 2.0.95 · a0d2915：真实旧版/Next 解包入口通过 10 个受控时钟对照断言：短会话 24 小时、记住会话空闲 7 天、活跃仍绝对 30 天边界（边界前 1 ms 200、边界 401），状态轮询和鉴权状态不续期，真实非轮询访问续空闲但不延长绝对期限，退出重启可保留未过期会话而非已过期会话。仅测试进程预加载固定 Date.now，不改运行时源码、会话记录或宿主时钟。没有等待真实 30 天。
- [x] 真实发行包对照 2fa11a4：v1.16.2 确定性旧包和 Next 2.0.95 解包真实 TCP 入口 176 组比对通过，76 个路由门禁、代表性读写、Cookie、304、重启及注销再登录；命令见后端迁移文档。
- [x] Next 2.0.95 · 598c26b、fb5736d、842b63d：离线契约覆盖全部 66 路径/76 操作（41 个 JSON 正文、18 个忽略正文、17 个读取），含五档原始字节上限、查询、Cookie/CSRF 及公开错误。元数据仅用于离线导出和类型生成，所有 Fastify 路由仍只注册响应 Schema。与 c807b6e 对比 78 个此前声明响应的正文模型逐项一致，运行时源码无改动。通过 generate:api、build:openapi、check:api、web typecheck、lint、test:bundle、2.0.94 解包升级/重启及完整 Chrome 回归。未做 fnOS 实机安装。GPT-6.2 Astra High 独立审查后 cbe89b0 修正搜索无结果 404 SEARCH_EMPTY、备份导入忽略 renamePattern 并回用默认、RSS 预览仅布尔 false 关闭忽略大小写；新增断言，重新生成声明并通过 check:api、web typecheck 和 lint。 独立 GPT-6.2 Astra High 定向复核通过，阶段2结项。
- [x] Next 2.0.94 · 59a31aa 接入搜索、媒体库、补番路径预览和下载器实时状态；c807b6e 将快照中的已建模字段、认证视图、连接配置、补番、下载、硬链接和日志响应接入生成声明。历史记录扩展字段及 qB 旧快照仍保留兼容显示类型；原始非标准日志不被改写，仅显示层筛出可渲染项，新增 Chrome 断言。通过 web 类型检查、check:api、lint，2.0.93 解包升级、重启及完整 Chrome 回归；最后纯类型调整已验证构建资源 SHA-256 不变。未做 fnOS 实机安装，GPT-6.2 Astra High 独立阶段审查通过（无阻断问题，独立 web 类型检查和差异检查通过）。
- [x] Next 2.0.93 · 56a20d7 离线导出 66 条路径、76 个方法的成功响应清单；8b8ae07 生成前端声明及漂移检查；13a8d3b 将会话、登录安全、追番、媒体库、连接测试、字幕、导入和更新等接入生成类型，保留页面错误、加载及草稿状态；eb69a3a 将漂移检查接入 Next CI。通过 check:api、test:bundle、lint、CI 分流 5 项及 2.0.92 解包升级、重启和 Chrome 回归。GPT-6.2 Astra High 独立审查未发现阻断问题，核对生成声明与清单摘要一致及已接入调用的类型；未做 fnOS 实机安装，远端 Actions 未运行。
- [x] Next 2.0.92 · 新增 36 个成功响应模型，累计 76/76。媒体库 8 项、补番与硬链接 11 项、连接设置与下载 9 项、搜索更新和日志 3 项、备份 2 项、状态与图片 3 项。3f083a4 逐条核对运行时注册。通过 test:bundle、lint 和 2.0.91 解包升级、重启及 Chrome 回归，未做实机安装。
- [x] Next 2.0.91 · 账号 9 项（c3e47a5）、RSS 与条目 5 项（7e7d362）、检查和补下 2 项（555e336）、追番读写与预览 7 项（4d63f36），新增 23 个成功响应模型，累计 40/76。通过 2.0.90 解包升级、重启和 Chrome 回归，未做实机安装。
- [x] Next 2.0.90 · 媒体库预设（c4c11a8）和站点（d68f2a5）新增 7 个成功响应模型，累计 17/76。通过 2.0.89 解包升级、重启和 Chrome 回归，未做实机安装。
- [x] Next 2.0.89 · 全部检查和清空下载记录（799dc6b）、删除补番与字幕（815ac3a）补齐成功响应模型，累计 10/76。通过 2.0.88 解包升级、重启和 Chrome 回归，未做实机安装。
- [x] Next 2.0.88 · 删除接口（56979ff）、账号恢复和退出（1c6c9e8）补齐成功响应模型。通过 2.0.87 解包升级、重启和 Chrome 回归，未做实机安装。
- [x] Next 2.0.87 · 共享产物按校验清单组装。通过 2.0.86 升级与浏览器回归，FPK 解包和 Docker 构建目录中的 46 个后端文件路径及内容一致。本机无 Docker CLI，未运行镜像。
- [x] BE-080 生成文件策略 · 保留 TS 与生成 JS 同步提交。新增只读清单 node dev/build-server.js --list，验证产物一致后才输出相对路径。
- [x] BE-072 启动清理 · Next 2.0.86 · `0721046` 等待全部 HTTP 监听就绪，启动失败时关闭已开服务；`2629a4c` 修正 fnOS 就绪判断与 PID 写入失败回收；`323fb1f` 验证监听回滚及静态资源。 2.0.85 端口冲突 8 秒未退出。入口等待全部监听就绪再启动调度，失败关闭已开监听器。fnOS 脚本不删除已有套接字，检查新监听及进程状态。独立审查后补充 PID 写入失败回收和指定监听地址探测。解包覆盖先绑定 TCP 后网关失败、静态资源 gzip 和缓存。
- [x] BE-071 关闭流程 · Next 2.0.85 `ea51730` 已通过实机回归。 fnOS 上复现 2.0.84 在收到 SIGTERM 后中断改密请求。关闭时等待 HTTP 和重置套接字的请求结束，再关闭 Fastify，限时 5 秒。POSIX 解包测试新增 dev/test-shutdown.js，等待权限生效。独立审查后补充取消启动后 5 秒和 8 秒的首次调度任务及重启测试。
- [x] Next 2.0.84 · `642330b` 按应用身份初始化唯一分发器，`b5c951d` 排除 native-api.js，解包时确认包内不含该文件。通过 2.0.83 升级和浏览器回归。fnOS 临时目录连续两次启动、验证网关和套接字权限、退出并清理。
- [x] BE-070 入口 · 共享启动入口按应用身份选择唯一分发器。Next 不加载或初始化原生 API，正式版继续使用原生 API。
- [x] BE-070 鉴权 · `26f52a4`、`b758728` 覆盖过期会话和跨来源请求。另用共享查找函数验证缺失站点及媒体库预设的错误码。Next 未匹配 API 由 Fastify 在正文解析前验证会话、来源和 CSRF。test:bundle 覆盖匿名、未初始化、认证损坏、错误方法和资源错误。
- [x] Next 2.0.82 · Fastify 按注册表分发固定路径及单个 ID 路径。通过 2.0.81 升级回归及 fnOS 隔离解包测试，临时目录已清理。
- [x] BE-070 分发核对 · `f95b8d8` · test:bundle 通过网关逐项检查 70 个受保护入口的匿名 401，结合健康检查与登录前 5 项覆盖 76 个接口。
- [x] Fastify 会话管理 · e13c0e9 接管安全设置读写、密码、退出、全部退出和恢复码。Next 2.0.81 · 认证与会话 11 个接口已接入 Fastify。通过 2.0.80 解包升级及浏览器认证回归，网关登录与退出验证 Cookie 路径。
- [x] Fastify 登录前认证 · `17addc9` 接管 status、setup、login、recover、bypass，npm run test:bundle 验证前缀 Cookie 和正文解析前的 CSRF 门禁。
- [x] TS-028 完成 · `7705533` 将启动入口迁至 TypeScript。通过 2.0.79 → 2.0.80 解包升级、浏览器回归和 fnOS 隔离启动、缺包退出、网关及停服检查，详见[交接记录](BACKEND-MIGRATION.md#最近交付与验证)。
- [x] TS-028 请求分发 · `0e52bfd` 通过后端、解包升级和 fnOS 双路径测试。
- [x] TS-028 共享操作 · `fda2f25` 提取站点、媒体库及追番列表操作，通过 npm run build:server 和 node dev/perf-check.js。
- [x] TS-028 原生 API · `8af044c` 保持匿名入口、会话和写请求校验顺序，通过 npm run build:server 和 node dev/perf-check.js。
- [x] TS-028 网关回归 · `6afc08c` 原入口通过 node dev/perf-check.js，覆盖自定义前缀、重定向、鉴权、方法限制和错误编码。
- [x] TS-028 静态资源和共享响应 · `f6dec88` 通过后端验证、2.0.77 解包升级和浏览器测试。
- [x] TS-028 静态响应回归 · `29615a0` 原入口通过 node dev/perf-check.js，覆盖首页安全头、HEAD、未压缩响应和多值 ETag。
- [x] TS-028 离线重置 · `0440f64` 通过升级和 fnOS 隔离解包测试。独立审查后 `0c3f222` 补充失败退出码，82 项单测通过。
- [x] TS-028 离线改密回归 · `4b393cb` 原 JS 通过 node dev/unit.js（82 项），覆盖错误路径、首行读取和重载登录。
- [x] Next 2.0.76 · `553c102` 审查后补充改密回调无错误对象时的通用失败响应和重试测试。后端、独立包、2.0.75 解包升级、浏览器和 fnOS 隔离命令验证通过，见[验证记录](BACKEND-MIGRATION.md#最近交付与验证)。
- [x] TS-027 命令入口 · `5d78890` 保留解释器首行，构建器保护手写文件并识别孤立产物。独立包和 fnOS 临时目录可执行链接验证通过。
- [x] TS-027 控制通信 · `05944d6` 迁移本地套接字服务端和客户端，拒绝缺少用户名的成功响应。node dev/unit.js 和 npm run test:bundle 通过。
- [x] TS-027 容器改密回归 · `5d94e34` 在原 JS 上通过 node dev/unit.js（81 项）和 npm run test:bundle，覆盖解释器首行、请求格式、4096 字节边界、并发拒绝和失败重试。
- [x] Next 2.0.75 · `11ee05c` 完成 TS-026。后端验证、正式版字幕交互、2.0.74 解包升级和 fnOS 随包解码通过。Next 浏览器首次失败后单独复跑通过，见[验证记录](BACKEND-MIGRATION.md#最近交付与验证)。
- [x] TS-026 7z 回归 · `e1ce329` 在原 JS 上通过 node dev/unit.js（80 项），验证短头、损坏包、并发拒绝及再次读取的字节内容。
- [x] Next 2.0.74 · `f19a355` 覆盖 TS-025 调度队列和失败落盘，79 项单测通过。2.0.73 解包升级、重启、Next 浏览器交互和 fnOS 隔离模拟下载去重通过，详见[交接记录](BACKEND-MIGRATION.md#最近交付与验证)。
- [x] TS-025 第一批 · 0138494 在原引擎通过 77 项单测，覆盖连接目标的默认端口、路径、账号和无效地址。eb7c413 提取连接目标和草稿指纹，64 组目标键与 f12998b 一致。Windows 通过 npm run build:server、npm run lint、npm test、npm run test:deploy（4/4，跳过 POSIX 生命周期）。
- [x] TS-025 引擎 · 6d38881 迁移追番、调度、下载、搜索、状态和配置导入导出。Windows 通过 npm run build:server、npm run lint、npm test、npm run test:deploy（4/4，跳过 POSIX 生命周期）和 npm run test:bundle。
- [x] TS-025 搜索归并 · 3d8753d 迁移字幕组合并、排序和 RSS 统计，npm run build:server 与 node dev/unit.js（78 项）通过。
- [x] TS-025 审查补测 · c24bf63 单独检查密码和 TLS 变化后指纹失效，npx eslint dev/unit.js 和 node dev/unit.js（78 项）通过。
- [x] 密码输入 · 52e0e1e 在原 JS 上通过 node dev/unit.js（76 项），模拟终端确认、取消、无回显及管道首行。f12998b 迁移至 TypeScript，Windows 通过 npm run build:server、npm run lint、npm test、npm run test:deploy（4/4，跳过 POSIX 生命周期）和本地伪终端双次输入及模式恢复检查。
- [x] Next 2.0.73 · `6d9e97e` 完成 TS-024，`8dcf0e3` 保护已入库字幕，`d3b3f99` 保存部分成功的上传记录并限制任务目录。Windows 通过根目录 `npm run typecheck:server`、`npm run lint`、`npm test`、`npm run test:deploy`（4/4，跳过 POSIX 生命周期）、`npm run test:bundle`、`npm run test:ui -- --only ui-actions`。
- web 下 `npm run build:next -- --version 2.0.73 --upgrade-from ../dist/anirss-next-2.0.72.fpk` 和 `npm test` 通过。审查修正后重跑类型检查、lint、后端测试（75 项单元测试）、独立包、升级构建、288 组对照和 fnOS 验证，详见[交接记录](BACKEND-MIGRATION.md#最近交付与验证)。
- [x] Next 2.0.72 · `9d46d9a` 补充会话写入失败测试，`520a9fd` 完成 TS-023。Windows 通过根目录 `npm run typecheck:server`、`npm run lint`、`npm test`、`npm run test:deploy`（4/4，跳过 POSIX 生命周期）、`npm run test:bundle`、`npm run test:ui -- --only ui-auth-check`。
- web 下 `npm run build:next -- --version 2.0.72 --upgrade-from ../dist/anirss-next-2.0.71.fpk` 和 `npm test` 通过。会话互读和 fnOS 验证见[交接记录](BACKEND-MIGRATION.md#最近交付与验证)。
- [x] Next 2.0.71 · `47b1084` 修复同集视频冲突时字幕误改名，`cbb1633` 完成 TS-022。Windows 通过根目录 `npm run typecheck:server`、`npm run lint`、`npm test`、`npm run test:deploy`（4/4，跳过 POSIX 生命周期）、`npm run test:bundle`、`npm run test:ui -- --only ui-actions`。
- web 下 `npm run build:next -- --version 2.0.71 --upgrade-from ../dist/anirss-next-2.0.70.fpk` 和 `npm test` 通过。审查修正后重跑类型检查、lint、后端测试（72 项单元测试）、独立包、升级构建及 fnOS 验证。媒体工具对照及 fnOS 验证见[交接记录](BACKEND-MIGRATION.md#最近交付与验证)。
- [x] Next 2.0.70 · `2ece7f7` 补充媒体库授权及预览失效测试，`b56c5de` 完成 TS-021。Windows 通过根目录 `npm run typecheck:server`、`npm run lint`、`npm test`、`npm run test:deploy`（4/4，跳过 POSIX 生命周期）、`npm run test:bundle`。冒烟测试释放 18080 后重跑 `npm run test:ui -- --only ui-actions` 通过。
- web 下 `npm run build:next -- --version 2.0.70 --upgrade-from ../dist/anirss-next-2.0.69.fpk` 和 `npm test` 通过。预览对照和 fnOS 隔离验证见[交接记录](BACKEND-MIGRATION.md#最近交付与验证)。
- [x] Next 2.0.69 · `e31c216` 修复跨分区复制冲突，`82389e9` 完成 TS-020。根目录 `npm run typecheck:server`、`npm run lint`、`npm test`、`npm run test:bundle`、`npm run test:ui -- --only ui-actions` 通过。
- web 下 `npm run build:next -- --version 2.0.69 --upgrade-from ../dist/anirss-next-2.0.68.fpk` 和 `npm test` 通过。规划对照及 fnOS 跨分区验证见[交接记录](BACKEND-MIGRATION.md#最近交付与验证)。
- [x] Next 2.0.68 · `466ba9c` 定义存储模型，`187c866` 迁移配置读写。Windows 通过根目录 `npm run typecheck:server`、`npm run lint`、`npm test`、`npm run test:deploy`（4/4，跳过 POSIX 生命周期）、`npm run test:bundle`。`74d4d38` 补齐 1.8.0 硬链接扩展名迁移，新增失败重试及扩展名回归测试，修复后重跑后端和升级验证通过。
- web 下 `npm run build:next -- --version 2.0.68 --upgrade-from ../dist/anirss-next-2.0.67.fpk` 通过，含升级、重启与解包浏览器测试。旧配置对照见[交接记录](BACKEND-MIGRATION.md#最近交付与验证)。
- [x] Next 2.0.67 · `dcb0fea` 接管 OPS-001 配置导出与导入，`36a9724` 完成 TS-017。Windows 通过根目录 `npm run typecheck:server`、`npm run lint`、`npm test`、`npm run test:bundle`、`npm run test:deploy`（4/4，跳过 POSIX 生命周期）、`npm run test:ui`（6/6）及 web 下 `npm test`。
- web 下 `npm run build:next -- --version 2.0.67 --upgrade-from ../dist/anirss-next-2.0.66.fpk` 通过。加强密码原值断言后用两版解包服务复跑升级测试通过。密钥兼容性和 fnOS 隔离验证见[交接记录](BACKEND-MIGRATION.md#最近交付与验证)。
- [x] Next 2.0.66 · `1cbffc4` 接入 MEDIA-001、002 目录浏览及预设解析。`1d8347c` 接入 MEDIA-003 入库预览与执行。`8cd3e1c` 接入 MEDIA-004、005 字幕导入和重命名。Windows / Node 24.22.2 通过根目录 `npm run lint`、`npm test`、`npm run test:bundle`、`npm run test:deploy`（4/4，跳过 POSIX 生命周期）、`npm run test:ui`（6/6）和 web 下 `npm test`。
- web 下 `npm run build:next -- --version 2.0.66 --upgrade-from ../dist/anirss-next-2.0.65.fpk` 首次在媒体库测试前的状态轮询断言收到 200（预期 304），原因未确认。未修改断言，完整复跑通过。实机隔离验证及正文边界对照见[交接记录](BACKEND-MIGRATION.md#最近交付与验证)。
- [x] Next 2.0.65 · `23dac94` 接管字幕上传、链接抓取、单项删除与清空。EX-008、EX-009 通过解包 Chrome 回归及 fnOS 隔离测试，验证中文名与特殊字符、任务隔离和非法链接。上传边界见[交接记录](BACKEND-MIGRATION.md#最近交付与验证)。
- 2.0.64、2.0.65 均通过根目录 `npm run lint`、`npm test`、`npm run test:bundle`、`npm run test:ui`（6/6）和 web 下 `npm test`。从 2.0.63 逐版执行 `npm run build:next` 并指定上一版 FPK，升级、重启、解包验证通过。实机仅使用隔离解包和模拟下载器，未安装应用。
- [x] Next 2.0.64 · `3134d89` 硬链接目录探测、设置、单条编辑和手动入库通过 EX-006、EX-007 解包 Chrome 回归。fnOS 临时目录验证 inode 相同且重复操作不覆盖文件。
- [x] TS-016 · `30b39c0` 正则重命名 Worker 已移入 TypeScript。`npm run test:bundle` 验证超时、并发、退出后名额复用、大小写、非法表达式和多字节文件名边界。
- [x] Next 2.0.62 · `5af31fc` 补番列表、状态刷新和路径预览接入 Fastify。以 `b2d72fb` 重建 2.0.61，在 web 执行 `npm run build:next -- --version 2.0.62 --upgrade-from ../dist/anirss-next-2.0.61.fpk` 通过升级、重启及 EX-003、EX-004 解包 Chrome 回归。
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
- 在 Docker 构建目录副本运行 Node，验证缺包时监听前失败、Windows 命名管道保留及剥离前缀、302 和无效编码 400。后续分别在 Ubuntu 临时容器（Next 2.0.45）和 fnOS 隔离解包服务（Next 2.0.53）验证了 Unix Socket。后续镜像构建与飞牛安装已验证，长时间性能指标不列入发布验收。

- 已确认 2.0 目标为 Node 24、Fastify 5、TypeBox、esbuild 自包含打包，过渡期保留生成 JS。当前仅在 [试点目录](../server/pilot/api.ts) 使用独立的 Node20 模块解析配置，运行目标为 Node 24。正式版保留 Node 18 兼容性，Next 组装包和对应 CI 使用 Node 24。
- [x] BE-001～007 · 从 `e0d9b4b` 开始。`3174fe3` 在[真实入口烟测](../dev/smoke.js)覆盖匿名健康检查、初始化前后及注销重启后的日志门禁、登录后的 HEAD 与尾斜杠。旧新实际发行包的 TCP 191/Unix 130、受控过期 10、旧→新/原目录回滚与性能实测均完成。2.0.97 飞牛 30 秒稳态 RSS +14.87 MiB，达到原拟议 +20 MiB 观察线。预热后 200 的 P95 下降 16.52%，304 的 P95 从 0.86 增至 0.98 ms（+13.95%），仍超 +10% 观察线，按用户决定暂停性能门槛，保留测量数据。详见后端迁移基线。
  - 2.0.97 · `31bd14f` 预编译并压缩打包空白，`9a8a617` 验证重复生成。飞牛 2.0.96 同日 90.11 MiB → 2.0.97 77.65 MiB，分别与各批旧版对照。FPK 相比 2.0.96 增加 6268 字节。
  - 阶段3性能可逆探索：原型的真实 Fastify 78/61 schema 预编译、完整包回归与确定性两次重建通过；飞牛3次30秒空闲中位旧61.18→候选81.80 MiB（+20.62，原Next91.00），压缩全FPK估算+96,413字节/+7.82%，仍未严格达+20，未入库或发布。保留原门限与实测，工程化取舍待决定，所有实验临时目录已清理。详见后端迁移基线。
- [x] BE-010～019 · `07c2a5c` 锁定构建依赖，`29e1625` 新增 `npm run test:bundle`。在仓库外临时目录启动独立 CommonJS 包，通过 TCP 验证身份、公共响应头、模拟认证与 230 条日志截取前 200 条。Next 最新组装包已通过飞牛独立解包、真实Alpine镜像构建/重启及测试产物验收；正式 fnOS 同 ID 升级与重启已验证，用户已执行卸载与重装，桌面读取和应用账号临时文件读写通过，远端 CI 已通过。剩余卸载隔离验证见 P0。
- `4c60ae1` 在独立包中加载真实 Store 与 AuthManager，通过调整测试会话时间戳验证空闲及绝对过期，确认轮询不续期。`29ae029` 让 TCP 和 Windows 命名管道共用分发器，验证并发匿名与登录访问、网关前缀、编码斜杠及来源隔离。该测试由宿主模拟路径预处理，尚未验证 POSIX Unix Socket。
- `5f8b43c`、`f047a64` 使用临时控制管道和独立 CLI 重置测试账号，验证重新登录前旧会话失效及新密码可登录。`5a8bdea` 验证独立正则 Worker 的替换、超时、并发限制及退出后名额复用。打包测试额外连续通过 3 次。CLI 和 Worker 仍单独配送。
- Windows / Node 24.24.0 通过根目录 `npm run typecheck:server`、`npm run lint`、`npm test`、`npm run test:bundle`、`npm run test:deploy`（现有部署矩阵 4/4）、`npm run test:ui`（6/6）和 `web` 下的 `npm test`。Windows 跳过 POSIX 生命周期，未启动真实 Docker 容器或在飞牛真机安装。

## 验证入口

- [Next 测试入口](../web/README.md#验证)已统一临时端口和启动检查。源码 Chrome 与 1.16.2 回滚测试并行通过，另用现有 2.0.98 → 2.0.99 验证升级重启。未生成新包。

- Next 测试使用 Playwright 与 Chrome，已移除无调用方的 Vitest 和 Vue Test Utils 开发依赖。

- 字幕管理与新增补番弹窗仅响应自身的取消事件。Chrome 回归模拟文件输入框冒泡的 cancel 事件，确认弹窗保持打开并继续上传。`web` 下 `npm test` 通过，未打包。

- 补番源码更新（未打包）：新增补番的表单正文独立滚动，底部操作保持可见。Next 在预览和提交时启用 `useTaskNameFolder`，子目录留空按各任务名称生成，显式名称优先，已有名称模板不重复追加，未指定根目录保留 qB 默认行为。旧客户端未传开关时保持原行为。根目录 lint、check:api、npm test 和 web npm test 通过。

- Next 2.0.99 统一补番种子、字幕批量上传及媒体工具文件选择框的垂直居中。Chrome 两套主题按钮上下各 5px，源码和解包回归、2.0.98 升级重启通过。

- Next 2.0.98 基于 c33f737 构建，2.0.97 解包升级、重启和 Chrome 验收通过，待用户实用验证。SHA-256 `24dd2fdf7406efe194108b0cdd25a96accfa626e1c65a70e2f8e76ba154992bc`。

- Next 开启未使用局部变量和参数检查。进入 `web` 执行 `npm run typecheck`，弹窗交互修改后执行 `npm test`。历次实机、镜像和 CI 审查证据见[后端迁移记录](BACKEND-MIGRATION.md)。

- BE-001～007 可用 `python -X utf8 dev/compare-release.py dist/anirss-next-2.0.97.fpk --mode burst` 独立测量首次 200/304，另用 `--mode latency` 测预热。飞牛首次 304 P95 增加 0.40 ms，Windows 增加 0.25 ms，暂不作为验收条件。

- `node web/test-mikan-browser.mjs <用户@主机> dist/anirss-next-2.0.97.fpk --login-only` 在非 root 飞牛上通过。随机密码只经 SSH 标准输入提供，校验独立目录、Socket 与空任务，跳过公网查询。离线注入损坏的中转 JSON 已验证受控失败、清理和密码不在参数中。`web npm test` 通过。

- 预编译后同进程两次打包一致性纳入 `npm run test:bundle`。最新 JS 与 2.0.97 逐字节相同。

- 2.0.97 响应预编译已通过 `test:bundle`、`check:api`、lint、共享服务构建 3 项、根 `npm test`、部署矩阵、2.0.96 升级/重启和 Chrome 回归。飞牛独立目录 TCP 191、会话 10、Unix 130 通过。

- 修正实站验收误报，Odd Taxi 需同时命中 2789、2431，单个无关结果不可替代。已覆盖离线回归。

- CI 分流回归使用独立 Git 环境，覆盖继承外部工作树、仓库和索引变量的情况。`python dev/test_ci_scope.py` 9 项通过。

- 在 `web` 目录执行 `npm test` 验证开发构建，执行 `npm run build:next` 验证实际安装包。
- 使用 mise 时可在 `web` 目录执行 `mise exec -- npm run build:next`；版本覆盖与依赖维护见 [前端开发说明](../web/README.md)。
- CI 工作流分流规则可在仓库根目录运行 `python dev/test_ci_scope.py` 检查。
- 先在 `web` 执行 `npm run build`，再回根目录执行 `python dev/build-next.py --docker-context dist/next-context`。目标须为新目录。使用 `docker build -t anirss-next:ci dist/next-context` 构建镜像。
- 若可信的 1.16.2 源码位于相邻的 `anirss-main-ci` 目录，可运行 `node web/test-upgrade.mjs ../anirss-main-ci/app/server/index.js dist/next-context/app/server/index.js 2.0.0 --rollback` 复跑模拟迁移与回滚。

b96f8de · 真实飞牛搜索 2.0.95 发现蜜柑4059组202仅有直属文字 HTML 实体（生肉/不明字幕）与空文字 RSS 图标，原 parseSubgroups 只读发布组/RSS 链接名称，错误回退“字幕组 202”。共享 meta.ts/generated meta.js 仅当原链接名为空时补取 subgroup-text 容器的直属名称并解码；有链接名的行为不变、仍无名时保留 ID 兜底。增补直属名称、空名称和旧 RSS 组单测；build:server、84 项单测、lint、diff 检查通过。2.0.96 FPK 升级/Chrome 与最新包飞牛隔离复验通过，见后续实测记录。

2.0.96 + b1ac9c7 阶段4本机离线核验：python dev/test_ci_scope.py 5/5，python dev/test_server_build.py 3/3（临时源码树/陈旧生成物拒绝），npm run check:api、lint、test:bundle、typecheck:server，web npm run typecheck 全部通过；84项单测、2.0.95→2.0.96 真包升级/Chrome、实际飞牛Socket及真实站点Chrome前述均通过。此次只提交本地next，未推送、未创建PR或release，因此不能将离线分流测试和实际隔离镜像测试（见后续记录）当作远端Actions已运行。

阶段4独立 `gpt-6.2-astra` High 审查（`c812d48..b1ac9c7`）通过，无阻断问题：独立 Node 解析断言确认组202直属名称“生肉/不明字幕”、组99无名称保留 ID 兜底、组100仍优先原发布者链接名称；4个新增测试脚本 `node --check`、提交差异检查及2.0.96 FPK长度/SHA-256均通过。核对真实POSIX隔离、凭据/目录、真实站点和SSH浏览器中转以及实际镜像/重启/产物清理证据，未发现阻断性的运行时或数据隔离风险。真实站点脚本退出0只说明观察流程完成，不能代替 `complete:true` 和页面断言；本次久留美15/15、Odd Taxi两作品完整匹配及真实Chrome自动补全断言通过。阶段4隔离验收结项；正式fnOS生命周期、远端CI和性能门限仍未验收。

阶段5正式版CI分流本地准备：历史 `eafdf24` 在本机与GitHub均未找到，基于 `origin/main`（`dde2db7`）重建独立本地分支 `codex/main-ci-scope`，提交 `e6facadcb3989340997352f145ce3f6a9454b52e`。仅变更 `.github/workflows/ci.yml`、`dev/ci_scope.py`、`dev/test_ci_scope.py`，保留正式版检查名称、原任务与发布流程、快速模式仅使用正式版已有脚本；6项分流单测及6项实际 Git 差异分流核验通过。阶段5独立初审发现范围选择失败会造成旧必需检查跳过及Node矩阵上下文丢失，正式版在同一分支补正 `d17c18d190d84a21e4160a729eace000b1cb4abb`：8项单测、6项CLI场景通过，保留六个原检查名称与矩阵，临时worktree清理。Next同类问题在后续 `8827c81` 同步修复。两分支本阶段联合定向独立 `gpt-6.2-astra` High 审查通过，无本地阻断问题；后续远端验收见 P2。

阶段5 Next CI 范围安全修正 `8827c815d8c5c191b2ba020ae7b4cce370049f64`：7个依赖 scope 的作业均 `if: always()` 保留原检查及 Node20/24 矩阵上下文；范围未成功或相应输出缺失/非布尔值时第一步失败，所有8个分流输出均显式 true/false，未选作业只执行无操作提示，选中且前序步骤成功才 checkout/install/build/test。UI失败诊断保留 always，但要求范围成功、ui/quick输出有效且选中；原Next镜像/FPK、旧版FPK和UI产物名称、路径、保留期均不变。仅接受 GitHub 完整 SHA-1 基准，缺失/异常/无法diff均保守全量，增加 Git `--` 分隔。`python -X utf8 dev/test_ci_scope.py` 9项通过（隔离真Git 8种CLI场景、结构保护及异常基准回退）；本机PyYAML解析核对7个作业38个原步骤除 if 完全一致、原matrix和产物字段保持，160组范围结果/输出值真值模拟验证通过。`git diff --check` 通过，`release.yml` 不变。本次与正式版 `d17c18d` 联合定向独立 `gpt-6.2-astra` High 审查已经通过，无本地阻断问题。后续 PR 和远端产物核验见 P2。
