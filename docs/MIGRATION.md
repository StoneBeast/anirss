# AniRSS Next 功能迁移对照表

本表以正式版 `1.16.2`（`dde2db7`）与 Next 首包 `2.0.1`（`445ce12`）为基线，追踪用户可操作的功能项。优先级、真机验收与发布安排见 [迁移清单](NEXT-TODO.md)。共享后端已提供接口，不代表 Next 前端已具备操作入口。

## 如何使用

- 每次按编号选取范围时，先核对旧版入口与 [接口实现](../app/server/index.js)，再对照 [Next 路由](../web/src/main.ts) 与 [请求实现](../web/src/session.ts)。旧版函数默认位于 [app.js](../app/www/app.js)，接口路径省略 `/api/` 前缀。
- 状态说明：**有断言** 表示 [Chrome 测试](../web/test.mjs) 已对核心行为做断言；**有界面** 表示源码已有入口但仍需补验；**部分** 表示缺失部分行为；**待迁移** 表示尚无对应入口；**待核对** 表示仍需确认旧版行为或适用范围。
- 初始状态来自源码盘点，后续验证记录见表末。仅在按 [开发约定](../AGENTS.md) 完成验证后方可改为 **已验收**，并在表后补充编号、命令、结果及提交或 PR。已有编号保持不变，拆项时追加后缀；若需取消某项旧版行为，须记录用户确认的取舍。
- 下表 Next 列使用 `web/src` 下的组件名（省略 `.vue` 后缀）。破坏性操作仅使用临时数据与模拟服务验证。

## 账号与安全

| 编号 | 状态 | 旧版入口或接口 | Next | 验收要点 |
| --- | --- | --- | --- | --- |
| AUTH-001 | 有断言 | auth/setup、login、logout | App | 两次密码不一致时阻止初始化，创建后能退出、登录，刷新保持会话 |
| AUTH-002 | 有断言 | handleSessionLost | session.ts、App | 登录过期时清除业务视图，重新登录后不显示上一会话的数据 |
| AUTH-003 | 有断言 | auth/password | SecuritySettings | 验证旧密码，修改后验证新旧密码和恢复码提示 |
| AUTH-004 | 有断言 | auth/recovery-code、recover | RecoveryCodeModal、App | 生成和更换恢复码，验证旧码失效及凭码重置流程 |
| AUTH-005 | 有断言 | auth/security、bypass | SecuritySettings、App | 保存免密范围，核对当前 IP、匹配与不匹配访问及退出后重新进入 |
| AUTH-006 | 有断言 | auth/logout-all | SecuritySettings | 两个独立会话中执行全部退出，核对两端访问结果 |

## 导航、总览与外观

| 编号 | 状态 | 旧版入口或接口 | Next | 验收要点 |
| --- | --- | --- | --- | --- |
| UI-001 | 有断言 | onRoute | main.ts | 从总览进入下载记录，浏览器后退和前进均回到正确页面 |
| UI-002 | 已验收 | toggle-theme | ThemeToggle | 切换深浅色后刷新，主题保持 |
| UI-003 | 已验收 | set-appearance | AppHeader、appearance.ts | 切换漫画与经典外观，核对与深浅色组合的保存行为 |
| UI-004 | 有断言 | viewOverview | Overview | 核对四项统计、最近下载、即将检查的排序、数量和空态 |
| UI-005 | 有断言 | qbCardHTML、overviewExtras | Overview | 无追番时显示快速开始，区分下载器未配置、未验证、离线和在线，展示补番进度 |
| UI-006 | 有断言 | refresh、startPolling | AppHeader、Overview、session.ts | 手动刷新后数据更新，补齐按需轮询，离开页面停止无关请求 |
| UI-007 | 有断言 | captureViewDraft、restoreViewDraft | SubForm、Subscriptions、ExtraForm、backdrop.ts | 刷新保留草稿和焦点，关闭弹层不增加历史，窄屏和键盘均能操作 |

## 追番与 RSS

| 编号 | 状态 | 旧版入口或接口 | Next | 验收要点 |
| --- | --- | --- | --- | --- |
| SUB-001 | 已验收 | viewSubs、toggle-sub | Subscriptions | 按名称和启停状态筛选，切换状态后刷新仍正确 |
| SUB-002 | 已验收 | sub-view、refresh-meta | Subscriptions、SubCard | 切换封面与列表，刷新元数据，封面缺失时仍能操作 |
| SUB-003 | 有断言 | setSubMode | SubForm | 分别用完整 URL 和站点相对路径保存，重新打开核对来源 |
| SUB-004 | 有断言 | saveSub | SubForm | 新增后编辑，重新打开核对站点、路径和包含正则 |
| SUB-005 | 有断言 | collectSubForm | SubForm | 回读排除正则、检查间隔、单次上限和启用状态，核对边界值 |
| SUB-006 | 有断言 | resolveSubName、fillSubExample | SubForm | 示例可填入，解析名称时不覆盖用户手填值 |
| SUB-007 | 有断言 | insert-regex、previewSubForm | SubForm | 插入正则片段，保存前预览匹配结果，非法表达式给出提示 |
| SUB-008 | 有断言 | subFormHTML、library-fields.mjs | SubForm | 选择默认或指定下载目录，预览系列目录和季号，回读媒体库设置 |
| SUB-009 | 有断言 | collectSubForm | SubForm | 保存分类和标签，仅改名称时保留原有下载与入库字段 |
| SUB-010 | 有断言 | delete-sub | Subscriptions、SubCard | 确认删除指定追番，取消时列表不变 |
| SUB-011 | 有断言 | check-sub、check-all | AppHeader、SubCard | 分别立即检查单条和全部，显示成功、失败及新增数量 |
| SUB-012 | 已验收 | preview-sub | SubPreview | 已保存 RSS 的两条样例中仅一条匹配，仍能查看未匹配标题 |
| SUB-013 | 已验收 | renderDrawer、skip-item | SubPreview | 刷新条目，逐集跳过和恢复，重新打开核对状态 |
| SUB-014 | 有断言 | download-item、download-existing | SubPreview、Subscriptions、SubCard | 区分单集提交和批量补下现有匹配，核对确认、去重及失败反馈 |
| SUB-015 | 有断言 | collectSubForm、resetSeen | SubForm | 编辑时清空当前追番已见并解除下载去重，保留历史和其他追番 |

## 蜜柑搜索

| 编号 | 状态 | 旧版入口或接口 | Next | 验收要点 |
| --- | --- | --- | --- | --- |
| SEARCH-001 | 有断言 | runSearch、pickSubgroup | BangumiSearch | 模拟站点选字幕组，预填名称、站点和带字幕组 ID 的 RSS 路径 |
| SEARCH-002 | 有断言 | searchResultsHTML、subgroupSizeText | BangumiSearch | 核对两阶段集数、体积区间、合集和超时降级，切站取消旧请求 |
| SEARCH-003 | 有断言 | rememberSearch、clearSearchHistory | BangumiSearch | 复用搜索历史并清空，重开后核对 |

## 下载记录

| 编号 | 状态 | 旧版入口或接口 | Next | 验收要点 |
| --- | --- | --- | --- | --- |
| DL-001 | 有断言 | viewDownloads | Downloads | 核对标题、状态、时间和空列表 |
| DL-002 | 有断言 | filter-download、downloadCardHTML | Downloads | 按状态筛选，查看失败详情并恢复全量列表 |
| DL-003 | 有断言 | retry-download | Downloads | 重试失败条目并核对模拟下载器接收次数 |
| DL-004 | 有断言 | allow-redownload | Downloads | 允许重新下载后在下次检查提交，其他记录仍去重 |
| DL-005 | 有断言 | clear-downloads | Downloads | 确认前提示去重影响，清空历史不删除下载器任务 |

## 连接、站点与预设

| 编号 | 状态 | 旧版入口或接口 | Next | 验收要点 |
| --- | --- | --- | --- | --- |
| CFG-001 | 已验收 | qb/test、qb/config、qb/status | Connection | 验证先测试再保存、先保存再测试、修改凭据后验证失效及断线恢复 |
| CFG-002 | 已验收 | proxy/test、proxy | ProxySettings | 测试 HTTP 与 SOCKS5，保存及关闭代理，失败不泄露凭据 |
| CFG-003 | 已验收 | bases、viewLibrary | Library | 核对内置站点与自定义站点限制，验证站点切换和既有引用 |
| CFG-004 | 有断言 | openPathModal、savePath | Library、PathForm | 创建、编辑、删除预设，检查重名及已被引用时的处理 |
| CFG-005 | 有断言 | add-default-path、set-default-download | Connection、Library | 从下载器默认路径创建预设，更换默认目录后核对新任务 |
| CFG-006 | 有断言 | insert-library-variable、probe-library | PathForm、Library | 插入布局变量并预览，检测目标路径可用性和权限 |

## 补番与字幕库

| 编号 | 状态 | 旧版入口或接口 | Next | 验收要点 |
| --- | --- | --- | --- | --- |
| EX-001 | 已验收 | extraFormHTML、submitExtras | Extras、ExtraForm | 提交单条和批量磁力链接，逐项显示结果 |
| EX-002 | 已验收 | extras/upload | ExtraForm | 上传种子，拒绝无效文件，失败后可重试 |
| EX-003 | 已验收 | extras/preview-paths | ExtraForm | 切换预设，核对批量任务的下载位置与入库目标 |
| EX-004 | 有断言 | openExtraRecords、extras/status | Extras | 区分进行中和历史任务，刷新进度、速度、预计时间与失败状态 |
| EX-005 | 有断言 | extra-copy、deleteExtra | Extras | 复制来源，分别验证仅删记录和同时删除下载器任务的确认范围 |
| EX-006 | 有断言 | hardlink、hardlink/probe | HardlinkSettingsModal | 保存全局入库设置，探测目标，跨文件系统时显示失败原因 |
| EX-007 | 已验收 | editExtraHardlink、linkExtraNow | ExtraHardlinkModal、Extras | 修改单任务入库规则并手动执行，重复执行不覆盖已有文件 |
| EX-008 | 有断言 | extraSubsUpload、extraSubsFetch | ExtraSubsModal | 分别上传和通过链接获取字幕、字体及压缩包，核对中文文件名 |
| EX-009 | 已验收 | renderExtraSubsModal | ExtraSubsModal | 查看字幕库，单项删除及清空只影响选中任务 |

## 本地媒体库整理

| 编号 | 状态 | 旧版入口或接口 | Next | 验收要点 |
| --- | --- | --- | --- | --- |
| MEDIA-001 | 已验收 | media-directory-picker.mjs | MediaDirectoryPicker | 浏览授权目录和返回上级，越界路径被拒绝 |
| MEDIA-002 | 已验收 | media-library/resolve | MediaLibrary | 解析本地来源，核对剧名、季号和目标布局 |
| MEDIA-003 | 有断言 | media-library.mjs | MediaLibrary | 预览文件树与冲突，确认后执行入库，取消不写文件 |
| MEDIA-004 | 已验收 | media-library/subtitles | MediaToolsPanel | 预览字幕配对，核对多版本、未匹配项和实际导入结果 |
| MEDIA-005 | 有断言 | media-library/rename | MediaToolsPanel | 分别预览集号和正则重命名，测试捕获组、重名冲突及取消 |

## 维护与诊断

| 编号 | 状态 | 旧版入口或接口 | Next | 验收要点 |
| --- | --- | --- | --- | --- |
| OPS-001 | 有断言 | export、importConfigFile | DataLogsCard | 验证导出不含密码、导入保留本机连接与验证状态、初装补全配置及无效文件错误 |
| OPS-002 | 有断言 | logs | DataLogsCard | 查看运行日志，验证空态、刷新和敏感信息遮蔽 |
| OPS-003 | 有断言 | checkForUpdates、showUpdateReminder | Connection、AppHeader | 核对手动检查、定期提醒、版本链接和检查失败反馈 |

## 验收记录

- Next 2.0.95 · 598c26b、fb5736d、842b63d：离线契约覆盖全部 66 路径/76 操作（41 个 JSON 正文、18 个忽略正文、17 个读取），含五档原始字节上限、查询、Cookie/CSRF 及公开错误。元数据仅用于离线导出和类型生成，所有 Fastify 路由仍只注册响应 Schema。与 c807b6e 对比 78 个此前声明响应的正文模型逐项一致，运行时源码无改动。通过 generate:api、build:openapi、check:api、web typecheck、lint、test:bundle、2.0.94 解包升级/重启及完整 Chrome 回归。未做 fnOS 实机安装。GPT-6.2 Astra High 独立审查后 cbe89b0 修正搜索无结果 404 SEARCH_EMPTY、备份导入忽略 renamePattern 并回用默认、RSS 预览仅布尔 false 关闭忽略大小写；新增断言，重新生成声明并通过 check:api、web typecheck 和 lint。 独立 GPT-6.2 Astra High 定向复核通过，阶段2结项。
- Next 2.0.94 · 59a31aa 接入搜索、媒体库、补番路径预览和下载器实时状态；c807b6e 将快照中的已建模字段、认证视图、连接配置、补番、下载、硬链接和日志响应接入生成声明。历史记录扩展字段及 qB 旧快照仍保留兼容显示类型；原始非标准日志不被改写，仅显示层筛出可渲染项，新增 Chrome 断言。通过 web 类型检查、check:api、lint，2.0.93 解包升级、重启及完整 Chrome 回归；最后纯类型调整已验证构建资源 SHA-256 不变。未做 fnOS 实机安装，GPT-6.2 Astra High 独立阶段审查通过（无阻断问题，独立 web 类型检查和差异检查通过）。
- Next 2.0.93 · 56a20d7 离线导出 66 条路径、76 个方法的成功响应清单；8b8ae07 生成前端声明及漂移检查；13a8d3b 将会话、登录安全、追番、媒体库、连接测试、字幕、导入和更新等接入生成类型，保留页面错误、加载及草稿状态；eb69a3a 将漂移检查接入 Next CI。通过 check:api、test:bundle、lint、CI 分流 5 项及 2.0.92 解包升级、重启和 Chrome 回归。GPT-6.2 Astra High 独立审查未发现阻断问题，核对生成声明与清单摘要一致及已接入调用的类型；未做 fnOS 实机安装，远端 Actions 未运行。
- Next 2.0.92 · 新增 36 个成功响应模型，累计 76/76。媒体库 8 项、补番与硬链接 11 项、连接设置与下载 9 项、搜索更新和日志 3 项、备份 2 项、状态与图片 3 项。3f083a4 逐条核对运行时注册，2538ccb 兼容历史 qB 快照数组。通过 test:bundle、lint 和 2.0.91 解包升级、重启及 Chrome 回归，未做实机安装。
- Next 2.0.91 · 账号 9 项（c3e47a5）、RSS 与条目 5 项（7e7d362）、检查和补下 2 项（555e336）、追番读写与预览 7 项（4d63f36），新增 23 个成功响应模型，累计 40/76。通过 2.0.90 解包升级、重启和 Chrome 回归，未做实机安装。
- Next 2.0.90 · 媒体库预设（c4c11a8）和站点（d68f2a5）新增 7 个成功响应模型，累计 17/76。通过 2.0.89 解包升级、重启和 Chrome 回归，未做实机安装。
- Next 2.0.89 · 全部检查和清空下载记录（799dc6b）、删除补番与字幕（815ac3a）补齐成功响应模型，累计 10/76。通过 2.0.88 解包升级、重启和 Chrome 回归，未做实机安装。
- Next 2.0.88 · 删除接口（56979ff）、账号恢复和退出（1c6c9e8）补齐成功响应模型。通过 2.0.87 解包升级、重启和 Chrome 回归，未做实机安装。
- Next 2.0.87 · 共享产物按校验清单组装。通过 2.0.86 升级与浏览器回归，FPK 解包和 Docker 构建目录中的 46 个后端文件路径及内容一致。本机无 Docker CLI，未运行镜像。

- EX-007 · 2.0.86 打包回归两次在首次手动入库时收到「1 个已存在」。模拟任务在首次手动 POST 发出时才变更为完成，避免保存后自动入库与手动请求竞态。保留首次新建、实际文件名、重复执行及接口次数断言。修复后 web 下 npm test 和 2.0.85 至 2.0.86 解包升级回归均通过。

- Next 2.0.85 · `ea51730` 修复退出时中断改密请求。2.0.84 在 fnOS 复现 ECONNRESET，升级包通过浏览器回归。实机验证 CLI 改密、SIGTERM 后延迟 600 毫秒发完正文返回 200、正常退出及套接字清理。SIGINT 遇到阻塞请求约 5 秒后退出码 1。临时目录已清理。

- Next 2.0.84 · `642330b` 按应用身份初始化唯一分发器，`b5c951d` 排除 native-api.js，解包时确认包内不含该文件。通过 2.0.83 升级和浏览器回归。fnOS 临时目录连续两次启动、验证网关和套接字权限、退出并清理。

- Next 2.0.83 · 未匹配 API 在读取正文前完成鉴权。覆盖过期会话、错误方法、跨来源、CSRF、内置站点限制和资源查找。2.0.82 升级及浏览器回归通过，fnOS 测试目录已清理。

- Next 2.0.82 · Fastify 按注册表分发固定路径及单个 ID 路径。通过 2.0.81 升级回归及 fnOS 隔离解包测试，临时目录已清理。

- Next 2.0.81 · 认证与会话 11 个接口已接入 Fastify。通过 2.0.80 解包升级及浏览器认证回归，网关登录与退出验证 Cookie 路径。

- Next 2.0.80 · 共享入口及原生 API 完成 TS 迁移，Fastify 接管数量保持 65。解包升级与浏览器测试通过，fnOS 临时实例确认未导入模拟旧配置、缺包拒绝启动及退出清理套接字。

- Next 2.0.79 · 网关分发迁移后通过解包升级和浏览器测试。飞牛隔离 Unix Socket 分别验证保留和剥离前缀的入口、健康检查、鉴权和无效编码。

- Next 2.0.78 · 共享响应迁移后验证首页安全头、静态脚本 HEAD、gzip 和 ETag 协商，解包升级和浏览器回归通过。

- Next 2.0.77 · 离线改密已提取至 TypeScript，保留 --reset-auth 入口。密码文件权限和重载登录通过 fnOS 隔离解包验证。

- Next 2.0.76 · 管理员改密 · 容器命令使用独立套接字，解包升级保留会话。独立包验证 stdin 密码不回显、改密后旧会话失效及新密码登录。fnOS 临时目录直接执行命令链接并重新读取配置登录，未安装应用。离线重置仍由 index.js 处理。

- Next 2.0.75 · EX-008 · `11ee05c` 迁移 7z 解码线程，解包浏览器复跑通过正常上传和损坏包提示。fnOS 隔离解包验证并发拒绝、失败后重试及解压内容。正式版字幕弹窗 ZIP 上传、计数和清空通过。

- Next 2.0.74 · SUB-011、SEARCH-002、CFG-001～002 · 引擎迁移后通过解包升级和浏览器回归。144 组搜索归并及 RSS 统计与旧引擎一致。调度专项验证到期顺序、检查期间重复触发、失败后继续处理及回读，fnOS 隔离解包使用模拟下载器确认重载后未重复提交。未复测真实站点。

- Next 2.0.73 · EX-001～009 · `d3b3f99` 补充批量上传部分失败后的持久化和任务目录边界验证。`6d9e97e` 补番模块迁移后解包升级和浏览器测试通过。`8dcf0e3` 临时目录验证更新同名字幕只替换字幕库文件，不改写此前入库的硬链接。

- Next 2.0.72 · AUTH-001～006 · `520a9fd` 迁移共享认证模块，正式版认证 UI、Next 解包浏览器及 2.0.71 升级测试通过。认证接口归属不变。`9d46d9a` 补充创建、退出和全部吊销时的会话持久化失败回归。

- Next 2.0.71 · MEDIA-004、005 · `cbb1633` 迁移媒体工具，fnOS 验证跨分区导入及正则替换时视频与字幕同步改名。`47b1084` 补充同长度字幕内容变化拒绝旧预览、同集多版本冲突保留字幕原名、删除失败撤销新增链接的单元测试。

- Next 2.0.70 · MEDIA-001、003 · `b56c5de` 迁移媒体库模块，fnOS 验证授权目录外的符号链接无法浏览，目标目录被符号链接占用后旧预览失效。`2ece7f7` 在临时目录验证授权浏览、失效预览拒绝写入、冲突跳过和幂等硬链接。

- Next 2.0.69 · EX-006、007 · `82389e9` 在 fnOS 隔离目录验证跨分区字幕复制、视频失败、同名目标保留与同分区重复执行。未验证安装用户 ACL。`e31c216` 单元测试模拟跨分区错误，验证并发创建的目标不被覆盖、未授权复制的视频不回退复制。

- Next 2.0.68 · `466ba9c`、`187c866` 迁移共享配置存储。`74d4d38` 修复旧版自定义视频扩展名被默认值覆盖，覆盖新字段缺失、null、显式值及空字符串。2.0.67 升级至 2.0.68 后，通过会话、登录、媒体库、订阅、已读记录与凭据保留检查。接口归属不变。

- Next 2.0.67 · OPS-001 · `dcb0fea`、`36a9724`。配置导出和导入已接入 Fastify。`npm run test:bundle` 和 web 下 `npm test` 通过。[升级测试](../web/test-upgrade.mjs) 使用 2.0.66 和 2.0.67 解包服务验证备份脱敏、忽略外来密码及重启后本机密码原值保留。

- **MEDIA-001～005** · `1cbffc4`、`1d8347c`、`8cd3e1c` 在 web 执行 `npm test` 与 `npm run build:next -- --version 2.0.66 --upgrade-from ../dist/anirss-next-2.0.65.fpk` 通过。解包 Chrome 确认 8 条路由均由 Fastify 处理。入库、字幕导入、重命名使用不匹配的令牌均返回 409，未执行写入，正常确认后执行成功。fnOS 使用临时授权根另验越界拒绝及源文件变化后重新预览。

- **EX-006～009** · `3134d89`、`23dac94` 在 web 执行 `npm test`、`npm run build:next -- --version 2.0.64 --upgrade-from ../dist/anirss-next-2.0.63.fpk` 和 `npm run build:next -- --version 2.0.65 --upgrade-from ../dist/anirss-next-2.0.64.fpk` 通过。验证配置重载、手动入库及重复执行、中文字幕与 7z 上传、模拟链接抓取和清空隔离。未覆盖跨文件系统失败及安装用户的 ACL。

- **EX-001～005** · `5af31fc`、`dc2901d`、`1701d7d` 在 web 执行 `npm test` 和 `npm run build:next -- --version 2.0.63 --upgrade-from ../dist/anirss-next-2.0.62.fpk` 通过。覆盖批量磁力重试、无效和超限种子、路径预览、状态刷新及两种删除确认。fnOS 隔离解包使用模拟下载器验证重复提交和删除范围，未连接真实下载器。本轮未核验系统剪贴板内容和所有下载失败状态。

> 以下记录按当时版本倒序保留，当前待办以 [迁移清单](NEXT-TODO.md) 为准。新增记录格式：`编号 · 验证环境 · 命令或手工步骤 · 实际结果 · 提交或 PR`；真实站点、飞牛真机与升级回滚另在迁移清单中追踪。

- **UI-007** · `99197ae`、`73863d7` · Windows / Node 24，`web` 目录 `npm test` 通过。Chrome 在 1280 和 390 像素视口验证 80 条长标题预览无横向溢出，窄屏触摸滑动后滚动位置改变。模拟请求超时后保留列表，重试重新读取。预设、追番删除、清空记录、补番删除、全局和单任务入库、字幕管理、目录选择、恢复码及注销全部设备用 Esc 关闭，导入配置用取消关闭，均验证焦点和导航历史。未测实体触屏或真实网络延迟。
- **SEARCH-002** · `1838928` · Windows / Node 24。根目录 `npm run lint`、`npm test`、`npm run test:ui` 和 `web` 目录 `npm test` 通过。用本地 HTTP 服务分段发送详情页及延迟首字节，模拟其他数据源。两次首屏的主页等待约 1 秒，约 27.25 秒后返回 Nix-Raws，每次仅请求一次详情页。单测覆盖数字编号替换、匹配数保留及独立缺页标记，Next 浏览器测试覆盖补全失败提示与重试。待飞牛真实站点复测。
- **OPS-001、UI-005** · `2ca9daa`：导入优先保留本机下载器与代理，分别仅在未配置时补全非密码字段。根目录 `npm run lint`、`npm test`、`npm run test:ui` 与 `web` 目录 `npm test` 通过。覆盖跨目标保留验证、初装忽略文件密码、导入弹窗与完成消息不显示连接提示。未进行真机测试。
- **CFG-001** · `9c9e5f6`：共享后端支持先测试再保存相同配置。根目录 `npm run lint`、`npm test`、`npm run test:ui` 与 `web` 目录 `npm test` 通过。模拟 qBittorrent 验证两种操作顺序、刷新回读、改密码或 TLS 设置后不沿用验证。未保存的测试指纹仅在当前进程有效。
- **UI-005** · `85defa1`、`6cfd4e6`：Next 总览仅在追番数为零时显示「快速开始」。在 `web` 运行 `mise exec -- npm test` 通过；Chrome 验证空数据引导与已有追番时隐藏引导，`2.0.19` 解包验证直连与子路径的标签页图标。未逐主题对照截图。
- **UI-001、UI-005～007** · `e159881`、`97808a3`、`9a9b884`、`2d6fffa`：Chrome 在同一隔离空数据服务上加载原版与 Vue 构建，逐页测量 7 个路由 × 漫画和经典 × 深浅色 × 320、390、1280 像素（高 800）；84 组导航链接位置一致，页面无横向溢出，窄屏刷新与退出使用图标并保留可访问名称（仅抽查部分截图，未做全页像素比对）。模拟下载器覆盖连接异常、恢复、手动刷新与长版本号；离开总览后不持续轮询下载器，实时数据 60 秒后失效。
- **UI-007** · `55bdb34`、`d58fb9b`：上述 12 组主题与视口下打开新增追番、搜索番剧、新增补番，36 次均在视口内，无表单横向溢出，Esc 返回触发按钮。`web` 目录 `npm test` 及 `2.0.16` → `2.0.17` 解包升级与 Chrome 回归通过；fnOS 临时 Socket 验证两次启动、登录与目录保留，未改动安装实例。
- **SEARCH-002** · `2.0.15` 隔离解包测试：旧版 UI 6/6（RSS 超时降级前），最终版 `npm run lint`、`npm test`（49 项单测、烟测、性能）、`2.0.14` → `2.0.15` 升级及解包 Chrome 通过。覆盖缺页提示、统计失败、重试保留已有结果、切站清理、同站去重与跨站缓存隔离。
- **SEARCH-002** · fnOS 临时实例通过 Unix Socket 搜索 Odd Taxi：`2.0.14` 两次 `core` 超时；`2.0.15` 两轮各返回 1 部作品、1 个字幕组与 1 条 RSS，`full.enriched` 从 `false` 变为 `true`，`partial` 两次均为 `true`。实际网络存在波动，不能据此判断完整数量；未升级设备已安装实例。
- **UI-006、UI-007、EX-001～004** · 基于 `fdaad4b`：`web` 目录 `npm test` 使用 Chrome 触发可见性事件并检查 `state` 与 `qb/status` 请求，验证补番草稿切页、Esc 关闭、手动清空、详情展开、空白遮罩关闭与已编辑表单防误关。草稿与详情仅在当前会话内保存；尚未逐个弹窗核验触屏拖动与滚动条操作。
- **EX-001～003** · 本地对照 `aa33f80`：Next 自定义下载目录按单条任务最终名称展开。Chrome 解包测试覆盖批量磁力自动取名预览、非法种子重试及有效种子提交后路径回读。以 `2.0.1` 作为升级来源，本地临时包 `2.0.10001` 通过升级与重启测试，核对 `seen` 键并重查同一 RSS，无新增、提交或失败。未进行 fnOS 真机升级。
- **2.0.11** · `web` 运行 `mise exec -- npm run build:next -- --version 2.0.11 --upgrade-from ../dist/anirss-next-2.0.10.fpk` 通过：旧包在临时目录建立数据并等待首次检查落盘后升级，验证旧会话、原密码重新登录、目录预设、追番来源、过滤条件、暂停与已见记录在新包启动及再次重启后完整保留；应用内版本 `2.0.0`，Chrome 解包测试通过，同版本升级被拒且原包 SHA-256 不变。未验证飞牛真机安装卸载、异常断电或正式版数据迁移。
- **UI-004** · `web` 运行 `mise exec -- npm test` 通过：隔离后端建立 7 条不同间隔订阅，模拟下载器拒绝其中 1 条；Chrome 验证四项统计、最近 6 条下载顺序与状态、排除暂停任务后最早 5 条检查及空态。
- **SUB-003、SUB-005** · `web` 运行 `mise exec -- npm test` 通过：Chrome 以完整 URL 与站点路径往返保存并重载回读，验证多行排除正则、暂停状态、间隔 `1～1440`、单次 `1～50`、越界阻止提交及清空后恢复默认 `10/5`。
- **2026-12-15 · 2.0.10**：在 `web` 运行 `mise exec -- npm run build:next -- --version 2.0.10` 通过，验证 FPK 清单 `2.0.10`、解包服务应用版本 `2.0.0`；测试包仍使用 `anirss-next`，未发布正式版。
  - **CFG-001、SUB-011～014、DL-004、EX-001～006**：在 Ubuntu 22 隔离 Docker 网络中使用解包后的 Next、两个 qBittorrent 5.2.3 实例与 FFmpeg 自制视频通过网关 API 验证。仅测试容器启用本地 RSS 抓取并在私有网络内指定做种端：首次检查仅记录历史，发布新 1080p 条目后定时检查提交 1 条，再次检查提交 0 条；移除测试任务并保留原文件，允许重下后重新传输成功且 SHA-256 一致。
  - 实际落盘校验中，RSS 追番（3,039,816 字节）、上传种子（2,885,253 字节）与普通磁力（2,542,716 字节）均与源文件逐字节一致；补番进度由约 75% 推进至 100%，自动入库文件与源文件 inode 相同。另一私有种子的磁力链接停留在 `metaDL`，未验证成功；未使用公网种群。
  - Ubuntu 直连蜜柑 TLS 握手失败，改为从开发机获取真实 RSS 快照并在测试网络内回放，停用订阅记录 15 条、预览匹配 15 条。未验证 Ubuntu 实时搜索、字幕组或飞牛真机；临时容器、网络与测试目录已清理。
- **2026-12-15 · 2.0.9 回归验证**：在 `web` 运行 `mise exec -- npm test` 与 `mise exec -- npm run build:next -- --version 2.0.9` 通过。UI-006、CFG-005 覆盖手动刷新保留未保存目录、延迟真实轮询响应后新增追番仍选择刚保存的默认目录；OPS 导入后核对下载器与代理用户名；SEARCH-002 切站清除旧结果与提示。
  - **EX-001～003、EX-009**：模拟批量提交单项失败，确认重试仅保留失败项、季号 7 及对应目录；补番与追番共用名称替换，验证旧模板 `{{ name }}`；清空字幕前验证取消与确认；无效种子返回 HTTP `400` 与 `BAD_TORRENT`。
  - **共享后端**：本机 `npm run lint`、`npm test`、`npm run test:ui`（6/6）与 `npm run test:deploy`（4/4）通过。Ubuntu 22 上使用无外网临时容器及 Node 20.20.2 运行单元测试与烟测，并解包 `2.0.9` 验证直连与网关入口、首次设置、Next 会话 Cookie 与无效种子响应。Windows 跳过 POSIX 生命周期，容器内 `cmd/main` 验证受执行策略限制；未验证飞牛真机、真实订阅或实际下载。
- **2026-12-15 · 2.0.8**：`web` 目录使用 Node 24.24.0，`mise exec -- npm run build:next -- --version 2.0.8` 通过打包自检与解包测试（含直连、`/app/anirss-next/` 子路径与 `anirss_next_sid` Cookie 隔离）。`2.0.8` 覆盖 SEARCH-002～003、AUTH-002～006、OPS-001～003、EX-001～009、MEDIA-001～005 及 UI-005～007；Chrome 使用临时数据、回环 RSS 与模拟 qBittorrent。未逐图核验漫画及经典的深浅色组合，未测试飞牛真机、真实下载器及真实站点。
- **UI-006、UI-007** · `mise exec -- npm test` 通过：接入 ETag 后台按需轮询（页面不可见暂停，离开总览停止 qBittorrent 轮询）、追番表单切页暂存与重开恢复（显式取消清空）、站点与媒体库原版卡片布局还原（移除全部 `.next-content` 临时样式），并验证补番 / 管理媒体库 / 站点与媒体库在 390px 窄屏无横向溢出且弹层不占历史。弱网慢请求场景待专项补充。
- **MEDIA-001～005** · `mise exec -- npm test` 通过：临时目录验证目录选择器（无效起始目录降级、进入子目录、返回上级与选中）、预设布局解析、本地入库预览未确认不写盘与确认硬链接、多版本与未匹配字幕配对导入，以及集号预览不写盘与正则语法校验 / 捕获组实时预览重命名。未验证 fnOS 授权目录边界。
- **EX-006～009** · `mise exec -- npm test` 通过：验证全局入库设置保存回读与目标目录权限探测、单任务入库规则编辑、手动硬链接创建实际目标文件及重复执行跳过已有文件，以及外挂字幕中文名上传、链接抓取、单项删除与清空仅影响选中任务。
- **EX-001～005、UI-005** · `mise exec -- npm test` 通过：模拟 qBittorrent 验证批量磁力与种子上传（含非法种子拒绝与重试）、媒体库预设批量路径预览、进行中与历史筛选、状态刷新（进度 / 速度 / ETA）、复制磁力、仅删记录与删任务和文件确认，以及总览实时 qBittorrent 卡片（未配置 / 在线速度与活动任务 / 连接异常）与最近补番。
- **OPS-001～003** · `mise exec -- npm test` 通过：还原设置页原版卡片布局（外观、更新、qBittorrent、代理、安全、帮助、数据与日志），验证 390px 无横向溢出、配置导出不含密码、无效 JSON 拒绝、确认覆盖导入、运行日志刷新与敏感信息不泄露，以及手动更新检查失败 / 新版本链接 / 跨页提醒关闭。
- **AUTH-002～006** · `mise exec -- npm test` 通过：验证修改密码校验旧密码与新旧密码切换、一次性恢复码提示 / 生成 / 更换 / 旧码失效 / 凭码重置、免密白名单匹配与不匹配及退出后免密重进、双会话注销全部设备与另一端会话失效清理。
- **SEARCH-002、SEARCH-003** · `mise exec -- npm test` 通过：本地模拟站点验证二阶段集数 / 单集体积区间 / 合集大小、二阶段超时降级保留首页结果，以及搜索历史复用、重开保留与清空。未验证真实 Mikan 站点。
- **2026-12-15 · 2.0.6 / 2.0.7**：`web` 目录使用 Node 24.24.0，`mise exec -- npm run build:next -- --version 2.0.6` 与 `2.0.7` 均通过解包测试。`2.0.6` 覆盖 CFG-004～006、SUB-006～015，`2.0.7` 增加 DL-001～005；Chrome 使用临时数据、回环 RSS 与模拟 qBittorrent。未逐图核验漫画及经典的深浅色组合，未测试飞牛真机、真实下载器及真实站点。
- **DL-005** · `mise exec -- npm test` 通过：验证取消、清空后刷新及模拟下载器保留任务。
- **DL-003、DL-004** · `mise exec -- npm test` 通过：模拟 `415` 失败详情、重试、解除去重及下次检查提交，核对模拟下载器接收次数。
- **DL-001、DL-002** · `mise exec -- npm test` 通过：核对空列表、条目时间、重复跳过、提交中空结果与恢复全部。
- **SUB-015** · `mise exec -- npm test` 通过：验证取消、保存后已见归零、其他追番不变、历史条数保留及条目恢复下载入口。
- **SUB-014** · `mise exec -- npm test` 通过：模拟 qBittorrent 验证单集提交、重下去重、批量取消与确认，合计仅收到一次添加请求。未验证真实下载器。
- **SUB-012** · `8c0deb5`、`ca4d3ed` 在 `web` 执行 `npm test` 和 `npm run build:next -- --version 2.0.52 --upgrade-from ../dist/anirss-next-2.0.51.fpk` 通过。已保存追番按正则匹配两条中的一条，未匹配标题仍可查看。缓存截断后与预览的前 150 条一致。
- **SUB-013** · `fa903b4` 在 `web` 执行 `npm test` 和 `npm run build:next -- --version 2.0.53 --upgrade-from ../dist/anirss-next-2.0.52.fpk` 通过。Chrome 验证跳过、重开和恢复后缓存同步。fnOS 隔离解包服务另验证重启后状态保留，未安装应用。
- **SUB-013** · `mise exec -- npm test` 通过：本地 RSS 验证跳过、重开、恢复与重新预览，保留无种子样例。
- **SUB-011** · `mise exec -- npm test` 通过：验证无启用追番、单条零匹配及窄屏顶栏。未验证真实下载器与队列并发。
- **SUB-010** · `mise exec -- npm test` 通过：验证取消、确认删除及刷新后其他追番保留。
- **SUB-009** · `mise exec -- npm test` 通过：保存分类与标签后仅修改名称，刷新核对分类、标签、系列与季号。
- **SUB-008、CFG-004～006** · `mise exec -- npm test` 通过：新增默认预设选择、自定义目录变量替换、系列与季号展开、编辑回读及引用删除保护已验证。
- **CFG-006** · `mise exec -- npm test` 通过：测试布局光标插入、可写临时目录及不存在的目录；追番展开预览见 SUB-008，未验证飞牛权限。
- **CFG-005** · `mise exec -- npm test` 通过：验证模拟下载器默认路径预填、重复入口隐藏、设为默认、切换、重载与取消；待验证新追番。
- **CFG-004** · `mise exec -- npm test` 通过：覆盖新增、重名、编辑回读及删除取消与确认；待验证引用保护。
- **SUB-007** · `mise exec -- npm test` 通过：Chrome 验证非法正则提示、插入 `1080p`、两条中匹配一条及修改条件清空预览。未核对四种主题截图。
- **SUB-006** · `mise exec -- npm test` 通过：本地 RSS 自动填入 Demo，手填后切换地址模式再保存仍保留自定义名称。未验证真实站点。
- **CFG-001** · 本机 Chrome、隔离数据及模拟 qBittorrent · 在 `web` 运行 `npm test` 与 `npm run build:next` 均通过：覆盖保存回读、保留与清除密码、连接测试、断线重试与解包网关。未连接真实下载器。提交 `c6b99c8`、`0c50782`、`76c57c1`。
- **CFG-002 · Next 扩展** · 2.0.47 新增 RSS 订阅、番剧搜索、番剧信息、图片资源、种子下载、字幕下载和软件更新七类代理范围。Chrome 已核对桌面和 375px 窄屏，模拟代理验证了空选、只选图片、只选 RSS 和直连地址优先。qBittorrent WebAPI 始终直连。
- **CFG-002** · 本机 Chrome 与回环模拟服务 · `npm test` 与 `npm run build:next -- --version 2.0.2` 通过：覆盖 HTTP 认证、密码清除、SOCKS5、关闭代理及配置回读。测试将目标替换为本地模拟响应，未验证真实蜜柑或 HTTPS 代理。提交 `499035e`、`3fb1e2c`。
- **CFG-003** · 同上两组测试通过：核对生产接口禁止站点增删改，验证内置站点、切换取消与模拟站点引用计数。提交 `eb25a6d`。
- **UI-002、UI-003** · Chrome 开发服务、`npm test` 与 `npm run build:next -- --version 2.0.3` 通过：验证漫画与经典、深浅切换和刷新保持，390px 设置页无横向溢出。提交 `48d8987`。
- **UI-004、UI-005** · 对照原版与 Next 漫画浅色空数据总览（1280×720、390×844），核对标题、引导、四项统计与导航；其余主题未逐图比对。提交 `0e7eec4`、`4ed23d8`。
- **SUB-001、SUB-002** · `npm test` 及 `npm run build:next -- --version 2.0.4` 通过：Chrome 模拟 RSS 验证状态筛选、启停、封面与列表记忆、元数据刷新、无效封面回退与键盘预览。提交 `2baef6f`、`5eeb434`、`54fd1bd`。
- **SUB-003、SUB-006、SEARCH-001** · 同上测试验证示例、地址切换保留草稿、搜索预填与编辑回读；漫画深色下对照桌面与窄屏截图，保留 Next 名称搜索框。未逐图核对其他主题或真实站点封面。提交 `e8af72c`、`6e582b6`、`7754333`。

### Next 维护记录

- 字幕管理与新增补番弹窗仅响应自身的取消事件。Chrome 回归模拟文件输入框冒泡的 cancel 事件，确认弹窗保持打开并继续上传。`web` 下 `npm test` 通过，未打包。

- 补番源码更新（未打包）：新增补番的表单正文独立滚动，底部操作保持可见。Next 在预览和提交时启用 `useTaskNameFolder`，子目录留空按各任务名称生成，显式名称优先，已有名称模板不重复追加，未指定根目录保留 qB 默认行为。旧客户端未传开关时保持原行为。根目录 lint、check:api、npm test 和 web npm test 通过。

- Next 2.0.99 统一补番种子、字幕批量上传及媒体工具文件选择框的垂直居中。Chrome 两套主题按钮上下各 5px，源码和解包回归、2.0.98 升级重启通过。

- 清理未使用的会话类型和字幕上传引用。弹窗统一使用 `useModalDialog()` 绑定模板中的 `ref="dialog"`，仅需主动访问元素时接收返回值。`web` 下的 `npm test` 已通过类型检查、构建和 Chrome 回归。
- 接口、实机和性能历史见[后端迁移记录](BACKEND-MIGRATION.md)。安装、升级、卸载及远端 CI 状态见[迁移清单](NEXT-TODO.md)。

Next 2.0.97 · `31bd14f`、`9a8a617` 响应预编译，保留 76 个接口的原响应契约。`web npm run build:next -- --version 2.0.97 --upgrade-from ../dist/anirss-next-2.0.96.fpk` 升级、重启和 Chrome 验收通过。1238898 字节，SHA-256 `5E2D72D8DEEF58C01DC63EF9AFC4974563457DAB8E9F63857BC0C03C0FC2F323`。

2.0.97 · `6ebf46b` 实机隔离浏览器通过 `--login-only` 登录，确认独立数据目录和空任务，退出清理成功，未重复访问公网蜜柑。`dev/test-shutdown.js` 和 `dev/test-fnos-isolated.js` 通过。飞牛 30 秒空闲 RSS 中位数比旧版高 14.87 MiB，达到拟议内存观察线，P95 仍有波动，详见[性能记录](BACKEND-MIGRATION.md)。
