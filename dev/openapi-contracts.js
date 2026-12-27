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
const flag = string('只接受单值 1 或 true 开启，其他值按关闭处理');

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
    cookies: true, errors: [401, 429, 503],
  },
  'POST /api/auth/recover': {
    ...json({ recoveryCode: password('一次性恢复码'), newPassword: password() }, ['recoveryCode', 'newPassword'], 4096),
    cookies: true, errors: [401, 429, 503],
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
  errors: [400, 502, 504] },
  'GET /api/hardlink/probe': { query: [query('path', queryText('绝对目录路径'))], errors: [400, 403] },
  'GET /api/cover/{id}': { errors: [400, 403, 404, 502, 504],
    responseHeaders: { 'Cache-Control': 'private, no-store', 'Content-Security-Policy': 'sandbox' } },
  'GET /api/image': { query: [query('url', queryText('允许域名的 HTTP(S) 图片地址'), true)], errors: [400, 403, 502, 504],
    responseHeaders: { 'Cache-Control': 'private, no-store', 'Content-Security-Policy': 'sandbox' } },
  'GET /api/export': { responseHeaders: { 'Content-Disposition': 'JSON 附件，文件名包含导出日期', 'Cache-Control': 'no-store' } },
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
function errorResponse(code) {
  return {
    description: statusDescriptions[code] || '其他兼容业务错误（保持 HTTP 状态与公开错误码）',
    ...(code === 429 ? { headers: { 'Retry-After': { schema: { type: 'string' }, description: '等待秒数' } } } : {}),
    content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
  };
}

function describeContract(method, path, operation) {
  const key = `${method} ${path}`;
  const contract = contracts[key];
  const write = method !== 'GET';
  const anonymous = publicPaths.has(key);
  const pre = preCsrfPaths.has(key);
  operation.security = anonymous ? [] : pre ? [{ preCsrfCookie: [], csrfHeader: [] }]
    : [write ? { sessionCookie: [], csrfHeader: [] } : { sessionCookie: [] }];
  if (write) operation.description = '写请求先通过来源与 CSRF 校验，再按原业务处理器读取或忽略正文。';
  else if (contract?.description) operation.description = contract.description;
  const parameters = [...(operation.parameters || []), ...(contract?.query || []), ...(contract?.headers || [])];
  if (!anonymous && !pre) parameters.push(header('X-AniRSS-Poll', '值为 1 时不续期会话'));
  if (parameters.length) operation.parameters = parameters;
  const codes = new Set([500, ...(anonymous ? [] : pre ? [403] : [401, 503, ...(write ? [403] : [])]),
    ...(contract?.body ? [400, 413] : []), ...(contract?.errors || [])]);
  for (const code of codes) operation.responses[code] ??= errorResponse(code);
  operation.responses.default = errorResponse();
  if (contract?.body) {
    operation.requestBody = {
      description: ['推荐 JSON 对象；空体与空白按 {} 处理，兼容额外字段；业务校验及转换保持原行为。',
        `原始字节上限 ${contract.limit}；Content-Type 不决定解析规则。`, contract.description].filter(Boolean).join(' '),
      content: { 'application/json': { schema: contract.body } },
    };
    operation['x-max-body-bytes'] = contract.limit;
    operation['x-body-mode'] = 'json';
  } else if (contract?.ignored) operation['x-body-mode'] = 'ignored';
  else operation['x-body-mode'] = contract ? 'none' : 'pending';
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
  return Boolean(contract);
}

module.exports = { contracts, describeContract, securitySchemes, errorSchema };
