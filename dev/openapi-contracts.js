'use strict';

// 离线契约描述，不传给 Fastify/Ajv；运行时仍使用宿主读流、业务默认值及鉴权顺序。
// 字段描述的是建议的 JSON 输入，宽松转换和兼容扩展由原业务处理器决定。
const string = (description) => ({ type: 'string', ...(description ? { description } : {}) });
const boolean = (description) => ({ type: 'boolean', ...(description ? { description } : {}) });
const number = (description) => ({ type: 'number', ...(description ? { description } : {}) });
const array = (items, description) => ({ type: 'array', items, ...(description ? { description } : {}) });
const object = (properties = {}, required = []) => ({
  type: 'object', properties, ...(required.length ? { required } : {}), additionalProperties: true,
});
const oneOf = (...anyOf) => ({ anyOf });
const query = (name, schema, required = false) => ({ name, in: 'query', required, schema });
const header = (name, description) => ({ name, in: 'header', required: false, schema: string(description) });
const json = (properties, required = [], limit = 2 * 1024 * 1024, description = '') => ({
  body: object(properties, required), limit, description,
});
const ignored = { ignored: true };
const password = (description) => ({ ...string(description), format: 'password', writeOnly: true });
const ipList = oneOf(string('逗号、空白或换行分隔的 IP/CIDR'), array(string()));
const queryText = (description) => oneOf(string(description), array(string(), '重复查询参数按数组交给业务逻辑'));
const flag = string('只接受单值 1 或 true 开启，其他值（含重复参数）按关闭处理');
const nullable = { type: 'null' };
const numeric = (description) => ({ ...oneOf(number(), string(), nullable), description });
const truthy = (description) => ({ ...oneOf(boolean(), number(), string(), nullable), description });
const parsedBool = (description) => ({ ...oneOf(boolean(), number(), string(), nullable),
  description: `${description}，兼容 true/false、1/0 及对应字符串，其余值按默认规则` });
const baseFields = { name: string('名称，最多 60 字符'), url: string('站点基础地址'), note: string('备注') };
const presetFields = { name: string('媒体库预设名称，最多 60 字符'), root: string('绝对根目录'), layout: string('相对布局模板'),
  path: string('兼容旧目录字段；省略 root 时使用'), template: string('旧路径模板') };
const sourceFields = { baseId: string('站点 ID；使用站点时填写 path'), path: string('相对路径或完整 URL'), url: string('完整 RSS URL') };
const filterFields = { include: string('包含正则'), exclude: string('排除正则'), ignoreCase: truthy('默认忽略大小写') };
const subFields = { ...sourceFields, ...filterFields, name: string('追番名称；新增时可自动解析，最多 80 字符'),
  savePath: string('直接指定下载目录'), libraryId: string('媒体库预设 ID'), librarySeason: numeric('季号'),
  seriesName: string(), category: string(), tags: string(), intervalMin: numeric('1～1440 分钟，新增时默认 10'),
  maxPerCheck: numeric('1～50，新增时默认 5'), enabled: parsedBool('新增时默认开启') };
const qbFields = { baseUrl: string('WebUI 基础地址'), username: string(), password: password('留空按目标及操作规则继承'),
  skipTlsVerify: truthy('省略保留现有值') };
const proxyFields = { enabled: truthy('代理开关'), type: string('http、https 或 socks5，兼容 socks5h'),
  host: string(), port: numeric('代理端口'), username: string(), password: password('留空按目标及操作规则继承'),
  noProxy: string('直连规则'), skipTlsVerify: truthy('证书校验选项'),
  scopes: array(string(), 'Next 七类业务范围，省略沿用原值，空数组表示全部直连') };
const hardlinkFields = { mode: string('mirror 为镜像模式，否则 season'), videoExts: string(), subExts: string(),
  excludeDirs: string(), excludeTags: string(), includeFonts: truthy('是否包含字体'), stripRoot: truthy('是否剥离根目录'),
  renamePattern: string('必须包含 episode 或 episode2 模板变量'), defaultDest: string('默认绝对目录，空值解除') };
const extraOptions = {
  useTaskNameFolder: boolean('下载子目录留空时使用任务名称，已展开名称模板时不重复追加'),
  expandDownloadName: boolean('仅布尔 true 开启'), savePath: string(), downloadLibraryId: string(),
  libraryId: string(), seriesName: string(), downloadFolder: string(), qbDefaultPath: boolean('仅布尔 true 开启'),
  category: string(), tags: string(), paused: truthy('下载器任务暂停'), hardlinkDest: string(),
  season: numeric('季号，截断至 0～999'), hardlinkEnabled: boolean('仅布尔 false 关闭'), rename: truthy('重命名'),
  offset: numeric('集号偏移'), videoOffset: numeric('兼容旧整体偏移字段'),
  subOffset: numeric('字幕偏移，空字符串或 null 跟随整体偏移'),
};

const MiB = 1024 * 1024;
const token = string('执行时使用对应预览返回的令牌；计划或文件变化后须重新预览');
const mediaContext = { libraryId: string('选中的媒体库预设'), name: string('番剧名称'),
  seriesName: string('模板使用的系列名称'), season: numeric('模板季号') };
const intakeFields = { libraryId: mediaContext.libraryId, name: mediaContext.name, season: mediaContext.season, source: string('独立源目录'), library: string('媒体库根目录（也可选择 libraryId）'),
  offset: numeric('集数偏移，-999 到 999 的整数'), rename: boolean('仅布尔 true 开启重命名') };
const mediaTarget = { ...mediaContext, target: string('操作目录；提供 libraryId 时从预设展开') };
const renameFields = { ...mediaTarget, rule: string('episode、replace 或 regex'), offset: numeric('集数偏移，-999 到 999 的整数'),
  find: string('查找文字或正则，非空且最多 240 字符'), replacement: string('替换内容，最多 240 字符，可为空'),
  part: string('正则处理 full、extension 或默认文件名主干'), matchAll: boolean('正则全局匹配'), caseSensitive: boolean('区分大小写') };
const uploadFile = object({ name: string('文件名'), data: string('Base64 文件内容') }, ['name', 'data']);
const mediaSubtitleFields = { ...mediaTarget, source: string('字幕来源目录；省略时使用上传文件'),
  files: array(uploadFile, '1–100 个上传文件，解码后合计不超过 8 MiB，解压字幕另有 64 MiB 和数量上限'),
  subtitleOffset: numeric('字幕集数偏移，-999 到 999 的整数') };
const importFields = {
  bases: array(object(baseFields), '旧版站点，归一化后可能使用内置站点'),
  paths: array(object(presetFields), '兼容存储记录和旧路径格式'),
  subs: array(object({ ...subFields, id: string(), seen: object(), skippedItemKeys: array(string()) }), '持久化追番记录；保留扩展字段'),
  extras: array(object({ ...extraOptions, id: string(), name: string(), source: string(), magnet: string(), fileName: string(),
    hardlink: object(), hash: string(), createdAt: number() }), '持久化补番记录；导入后按便携记录清理运行状态'),
  qb: object({ baseUrl: qbFields.baseUrl, username: qbFields.username, skipTlsVerify: qbFields.skipTlsVerify }),
  proxy: object(Object.fromEntries(Object.entries(proxyFields).filter(([key]) => key !== 'password'))),
  hardlink: object({ ...hardlinkFields, renamePattern: {
    ...string('兼容接收旧备份中的此字段，但导入时忽略，归一化使用默认模板；修改请调用 PUT /api/hardlink。'), deprecated: true,
  } }),
};

const contracts = {
  'GET /api/health': {},
  'GET /api/auth/status': { cookies: true, description: '匿名可访问；可携带现有会话，始终按轮询方式验证且不续期。' },
  'POST /api/auth/setup': {
    ...json({ username: { ...string('省略或空字符串时使用 admin'), default: 'admin' }, password: password('管理员密码'),
      remember: { ...boolean('只有布尔 false 关闭记住会话'), default: true } }, ['password'], 4096),
    cookies: true, errors: [409, 429, 503],
  },
  'POST /api/auth/login': {
    ...json({ username: string(), password: password(), remember: { ...boolean('只有布尔 false 关闭记住会话'), default: true } },
      ['username', 'password'], 4096),
    cookies: true, errors: [401, 409, 429, 503],
  },
  'POST /api/auth/recover': {
    ...json({ recoveryCode: password('一次性恢复码'), newPassword: password() }, ['recoveryCode', 'newPassword'], 4096),
    cookies: true, errors: [401, 409, 429, 503],
  },
  'POST /api/auth/bypass': { ...ignored, cookies: true, errors: [401, 503] },
  'GET /api/auth/security': {},
  'PUT /api/auth/security': {
    ...json({ currentPassword: password(), bypassEnabled: boolean('省略保留原值，否则按真值转换'),
      bypassAllowlist: ipList, trustedProxies: ipList }, ['currentPassword'], 16384),
    errors: [409, 429],
  },
  'PUT /api/auth/password': {
    ...json({ currentPassword: password(), newPassword: password(), username: string('省略或空白保留用户名') },
      ['currentPassword', 'newPassword'], 4096),
    cookies: true, errors: [409, 429],
  },
  'POST /api/auth/logout-all': { ...json({ currentPassword: password() }, ['currentPassword'], 4096), cookies: true, errors: [409, 429] },
  'POST /api/auth/recovery-code': {
    ...json({ currentPassword: password('满足首次生成条件时可省略') }, [], 4096), errors: [409, 429],
  },
  'POST /api/auth/logout': { ...ignored, cookies: true },
  'GET /api/state': { headers: [header('If-None-Match', '已认证后比较 ETag'), header('Accept-Encoding', '支持 gzip')],
    responseHeaders: { ETag: '状态版本标识', Vary: 'Accept-Encoding', 'Content-Encoding': 'gzip 时返回' } },
  'GET /api/logs': {},
  'GET /api/bases': {},
  'GET /api/paths': {},
  'GET /api/subs': {},
  'GET /api/subs/{id}/items': { errors: [404] },
  'GET /api/extras': {},
  'GET /api/downloads': { query: [query('limit', { ...queryText('Number 转换，默认 200；范围限制为 1～1000'), default: '200' })],
    headers: [header('Accept-Encoding', '支持 gzip')], responseHeaders: { Vary: 'Accept-Encoding', 'Content-Encoding': 'gzip 时返回' } },
  'GET /api/qb/status': { query: [query('force', flag)] },
  'GET /api/search': { query: [query('q', queryText('关键词，去除首尾空格，最多 60 字符'), true),
    query('baseId', queryText('站点 ID，省略时选默认站点')), query('limit', { ...queryText('Number 转换，默认 12，范围 4～24'), default: '12' }),
    query('phase', { ...queryText('仅单值 core 使用首阶段，其余为 full'), default: 'full' })],
  errors: [400, 404, 502, 504], errorDescriptions: { 404: '站点搜索完成但没有匹配的番剧（SEARCH_EMPTY）' } },
  'GET /api/hardlink/probe': { query: [query('path', queryText('绝对目录路径'), true)], errors: [400, 403] },
  'GET /api/cover/{id}': { errors: [400, 403, 404, 502, 504],
    responseHeaders: { 'Cache-Control': 'private, no-store', 'Content-Security-Policy': 'sandbox' } },
  'GET /api/image': { query: [query('url', queryText('允许域名的 HTTP(S) 图片地址'), true)], errors: [400, 403, 502, 504],
    responseHeaders: { 'Cache-Control': 'private, no-store', 'Content-Security-Policy': 'sandbox' } },
  'GET /api/export': { responseHeaders: { 'Content-Disposition': 'JSON 附件，文件名包含导出日期', 'Cache-Control': 'no-store' } },
  'POST /api/bases': { ...json(baseFields, ['name', 'url']), errors: [403] },
  'PUT /api/bases/{id}': { ...json(baseFields, [], undefined, '未传字段保留；URL 更新关联追番地址'), errors: [403, 404] },
  'DELETE /api/bases/{id}': { ...ignored, errors: [403, 404, 409] },
  'POST /api/paths': { ...json(presetFields, ['name'], undefined, 'root 或兼容 path 指定目录，新增不改变默认目录') },
  'PUT /api/paths/{id}': { ...json(presetFields, [], undefined, '省略字段沿用；修改前验证关联追番目录'), errors: [404] },
  'DELETE /api/paths/{id}': { ...ignored, errors: [404, 409] },
  'PUT /api/paths/default-download': { ...json({ libraryId: string('空字符串清除默认目录') }, ['libraryId']) },
  'POST /api/subs': { ...json({ ...subFields, downloadExisting: parsedBool('默认只记录已有匹配'), fetchMeta: parsedBool('默认获取番组信息') },
    [], undefined, '站点加路径或完整 RSS URL；缺失名称会尝试自动解析。新增可能首次检查下载。') },
  'PUT /api/subs/{id}': { ...json({ ...subFields, resetSeen: truthy('清空本订阅已见与已有下载去重') },
    [], undefined, '省略字段沿用；地址变化后重新播种并更新元数据'), errors: [404] },
  'DELETE /api/subs/{id}': { ...ignored, errors: [404] },
  'POST /api/subs/{id}/check': { ...json({ download: truthy('省略时 true，传值按真值转换'),
    includeExisting: boolean('仅布尔 true 开启') }), errors: [404, 409, 502, 504] },
  'POST /api/subs/{id}/toggle': { ...json({ enabled: truthy('省略时反转启用状态，传值按真值转换') }), errors: [404] },
  'PUT /api/subs/{id}/skip-item': { ...json({ key: string('非空缓存条目键'), skipped: boolean('必须为布尔值') },
    ['key', 'skipped']), errors: [404, 409, 502, 504] },
  'POST /api/subs/{id}/download': { ...json({ key: string('条目键'), force: truthy('强制重新下载，仍不能下载已跳过条目') },
    ['key']), errors: [404, 409, 502, 504] },
  'POST /api/subs/{id}/download-existing': { ...ignored, errors: [404, 409, 502, 504] },
  'POST /api/subs/{id}/meta': { ...ignored, errors: [400, 404, 502, 504] },
  'POST /api/subs/{id}/preview': { ...ignored, errors: [404, 502, 504] },
  'POST /api/subs/{id}/reset': { ...ignored, errors: [404] },
  'POST /api/check-all': { ...ignored },
  'DELETE /api/downloads': { ...ignored },
  'POST /api/downloads/{id}/allow-redownload': { ...ignored, errors: [404] },
  'POST /api/downloads/{id}/retry': { ...ignored, errors: [404, 409] },
  'POST /api/resolve': { ...json(sourceFields, [], undefined, '完整 URL 或站点加路径'), errors: [502, 504] },
  'POST /api/preview': { ...json({ ...sourceFields, ...filterFields, ignoreCase: truthy('仅布尔 false 关闭忽略大小写，其他值均开启') }, [], undefined, '完整 RSS URL 或站点加路径'), errors: [502, 504] },
  'POST /api/guess-episode': { ...json({ text: string('文本最多 400 字符，处理最多 50 个非空行') }, ['text']) },
  'POST /api/updates/check': { ...ignored, errors: [502] },
  'POST /api/qb/test': { ...json({ ...qbFields, useSavedPassword: boolean('只有布尔 false 禁止同目标继承') },
    [], undefined, '可测试未保存配置；会记录测试状态，同目标且凭据、TLS 设置一致时更新验证时间'), errors: [502, 504] },
  'PUT /api/qb/config': { ...json({ ...qbFields, clearPassword: truthy('显式清除保存密码') }, [], undefined,
    '同目标且未显式输入密码时保留旧密码；跨目标清除，变更后可能失去验证状态') },
  'POST /api/proxy/test': { ...json({ ...proxyFields, useSavedPassword: boolean('仅布尔 false 禁止继承'),
    proxy: object({ ...proxyFields, useSavedPassword: boolean() }), url: string('测试 URL，默认蜜柑首页') },
  [], undefined, '兼容顶层代理字段或 proxy 对象；连接失败仍返回 200 和 ok:false') },
  'PUT /api/proxy': { ...json({ ...proxyFields, clearPassword: truthy('显式清除保存密码') }, [], undefined,
    '同目标且未显式输入密码时保留旧密码；跨目标清除旧密码') },
  'PUT /api/hardlink': { ...json(hardlinkFields, [], undefined, '省略字段保留，绝对目录与模板由业务处理器验证') },
  'PUT /api/extras/{id}/hardlink': { ...json({ dest: string('目录为空取消'), seriesName: string(), season: numeric('0～999'),
    enabled: truthy('省略保留现值'), rename: truthy('省略保留现值'), offset: numeric('整体偏移'),
    videoOffset: numeric('兼容原整体偏移字段'), subOffset: numeric('空字符串或 null 跟随整体偏移') }), errors: [404, 409] },
  'POST /api/extras/{id}/hardlink': { ...ignored, errors: [404, 409] },
  'POST /api/extras/status': { ...ignored },
  'POST /api/extras/preview-paths': { ...json({ ...extraOptions, name: string(), magnet: string(), fileName: string(),
    entries: array(object({ name: string(), magnet: string(), fileName: string(), season: numeric('条目季号，覆盖全局') }),
      '最多 300 条；省略或空数组时预览单条') }) },
  'POST /api/extras': { ...json({ ...extraOptions, magnet: string('磁力链接'), name: string('可自动推导名称') }, ['magnet']),
    errors: [409, 502, 504] },
  'DELETE /api/extras/{id}': { ...ignored, query: [query('deleteTorrent', flag), query('deleteFiles', flag)], errors: [404, 409, 502, 504] },
  'DELETE /api/extras/{id}/subs': { ...ignored, query: [query('name', queryText('字幕名称')), query('all', flag)], errors: [400, 404] },
  'POST /api/extras/upload': { ...json({ ...extraOptions, fileName: string('种子文件名'),
    fileBase64: string('Base64 或 data URL 形式的种子文件，解码后不超过 8 MiB'), name: string('可自动推导名称') },
  ['fileBase64'], 12 * MiB), errors: [409, 502, 504] },
  'POST /api/extras/{id}/subs/fetch': { ...json({ url: string('HTTP(S) 字幕文件或压缩包链接'),
    label: string('字幕标识，最多 64 字符；空字符串清除标识') }, ['url']), errors: [404, 502, 504] },
  'POST /api/extras/{id}/subs/upload': { ...json({ files: array(uploadFile, '一次 1–20 个文件或压缩包，逐项校验'),
    label: string('字幕标识，最多 64 字符；空字符串清除标识') }, ['files'], 64 * MiB), errors: [404] },
  'POST /api/import': { ...json({ ...importFields, data: object(importFields) }, [], 12 * MiB,
    '可直接导入或使用 data 包裹旧备份；至少包含一项可导入配置。已配置的本机连接及凭据保持不变；尚未配置时可导入非密码连接项，导入后清理缓存；忽略备份密码。') },
  'POST /api/media-library/directories': { ...json({ path: string('空字符串或省略列出可访问根目录') }), errors: [403, 404] },
  'POST /api/media-library/resolve': { ...json(mediaContext, ['libraryId'], undefined, '模板展开失败可能在 200 的 import.error 中返回') },
  'POST /api/media-library/preview': { ...json(intakeFields, ['source', 'name', 'season'], undefined,
    '仅预览计划，不修改媒体文件；使用 libraryId 或绝对 library 目录'), errors: [403, 404] },
  'POST /api/media-library/apply': { ...json({ ...intakeFields, token }, ['source', 'name', 'season', 'token'], undefined,
    '按对应预览执行；源和目标不能重叠，不覆盖现有文件'), errors: [403, 404, 409] },
  'POST /api/media-library/rename/preview': { ...json(renameFields, ['rule'], undefined,
    '指定 target 或展开 libraryId；episode 规则要求名称，replace/regex 规则要求查找与替换字段'), errors: [403, 404, 429] },
  'POST /api/media-library/rename/apply': { ...json({ ...renameFields, token }, ['rule', 'token'], undefined,
    '只执行经对应预览验证的计划，不覆盖已有文件'), errors: [403, 404, 409, 429] },
  'POST /api/media-library/subtitles/preview': { ...json(mediaSubtitleFields, [], 12 * MiB,
    '指定 target 或展开 libraryId，选择字幕来源目录或上传文件'), errors: [403, 404] },
  'POST /api/media-library/subtitles/apply': { ...json({ ...mediaSubtitleFields, token }, ['token'], 12 * MiB,
    '按预览执行，不覆盖已有文件'), errors: [403, 404, 409] },
};

const publicPaths = new Set(['GET /api/health', 'GET /api/auth/status']);
const preCsrfPaths = new Set(['POST /api/auth/setup', 'POST /api/auth/login', 'POST /api/auth/recover', 'POST /api/auth/bypass']);
const securitySchemes = {
  sessionCookie: { type: 'apiKey', in: 'cookie', name: 'anirss_next_sid', description: 'Next 登录会话 Cookie' },
  preCsrfCookie: { type: 'apiKey', in: 'cookie', name: 'anirss_next_csrf', description: '通过认证状态接口按需签发的预会话 Cookie' },
  csrfHeader: { type: 'apiKey', in: 'header', name: 'X-CSRF-Token', description: '会话或登录前 CSRF 令牌，写请求还需通过来源校验' },
};

const errorSchema = {
  type: 'object', required: ['error', 'code'], properties: {
    error: string('公开错误信息；非白名单服务器异常隐藏内部详情'),
    code: string('稳定业务错误码或通用 INTERNAL/ERROR'),
    retryAfter: number('限流时可能返回的等待秒数'),
  },
};
const statusDescriptions = {
  400: '请求或业务参数无效', 401: '未初始化、未登录、会话失效或认证失败', 403: '来源、CSRF 或业务权限校验失败',
  404: '资源不存在', 409: '业务状态冲突', 413: '原始正文超过字节限制，连接可能被主动关闭',
  429: '请求过于频繁，可能包含 Retry-After', 500: '服务器内部错误', 502: '上游服务或业务连接失败',
  503: '服务或认证数据不可用', 504: '上游请求超时',
};
function errorResponse(code, description) {
  return {
    description: description || statusDescriptions[code] || '其他兼容业务错误（保持 HTTP 状态与公开错误码）',
    ...(code === 429 ? { headers: { 'Retry-After': { schema: { type: 'string' }, description: '等待秒数' } } } : {}),
    content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
  };
}

function describeContract(method, path, operation) {
  const key = `${method} ${path}`;
  const contract = contracts[key];
  if (!contract) throw new Error(`缺少离线请求契约：${key}`);
  const write = method !== 'GET';
  const anonymous = publicPaths.has(key);
  const pre = preCsrfPaths.has(key);
  operation.security = key === 'GET /api/auth/status' ? [{}, { sessionCookie: [] }]
    : anonymous ? [] : pre ? [{ preCsrfCookie: [], csrfHeader: [] }]
      : [write ? { sessionCookie: [], csrfHeader: [] } : { sessionCookie: [] }];
  if (write) operation.description = '写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。';
  else if (contract?.description) operation.description = contract.description;
  const parameters = [...(operation.parameters || []), ...(contract?.query || []), ...(contract?.headers || [])];
  if (!anonymous && !pre) parameters.push(header('X-AniRSS-Poll', '值为 1 时不续期会话'));
  if (write) {
    parameters.push(header('Origin', '有值时必须符合实际或受信任反代来源'),
      header('Sec-Fetch-Site', '拒绝 cross-site 来源'));
  }
  if (parameters.length) operation.parameters = parameters;
  const codes = new Set([500, ...(anonymous ? [] : pre ? [403] : [401, 503, ...(write ? [403] : [])]),
    ...(contract?.body ? [400, 413] : []), ...(contract?.errors || [])]);
  for (const code of codes) operation.responses[code] ??= errorResponse(code, contract.errorDescriptions?.[code]);
  operation.responses.default = errorResponse();
  if (contract?.body) {
    operation.requestBody = {
      ...(contract.body.required?.length ? { required: true } : {}),
      description: ['推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。',
        `原始字节上限 ${contract.limit}；Content-Type 不决定解析规则。`, contract.description].filter(Boolean).join(' '),
      content: { 'application/json': { schema: contract.body } },
    };
    operation['x-max-body-bytes'] = contract.limit;
    operation['x-body-mode'] = 'json';
  } else if (contract?.ignored) operation['x-body-mode'] = 'ignored';
  else operation['x-body-mode'] = 'none';
  for (const [status, response] of Object.entries(operation.responses)) {
    if (!/^2\d\d$|^304$/.test(status)) continue;
    const headers = { ...(response.headers || {}) };
    for (const [name, description] of Object.entries(contract?.responseHeaders || {})) {
      if (status === '304' && name === 'Content-Encoding') continue;
      headers[name] = { description, schema: { type: 'string' } };
    }
    if (contract?.cookies) headers['Set-Cookie'] = { description: '按需签发、更新或清除 Cookie；可有多条独立响应头。', schema: { type: 'string' } };
    if (Object.keys(headers).length) response.headers = headers;
  }

}

module.exports = { contracts, describeContract, securitySchemes, errorSchema };
