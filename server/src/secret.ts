/**
 * 凭据静态加密与密钥管理（AES-256-GCM）。
 *
 * 设计要点：
 * - 落盘的 qb.password 与 proxy.password 使用带版本的 JSON 信封对象存储，
 *   与旧版明文字符串天然无歧义区分；AAD 绑定字段身份，防跨字段挪用或篡改。
 * - 加密密钥完全独立于管理员登录密码（--reset-auth 不影响已有凭据解密）。
 * - 密钥来源优先级：ANIRSS_SECRET_KEY > ANIRSS_SECRET_KEY_FILE > <DATA_DIR>/.secret.key。
 * - 仅在无外部密钥、本地密钥不存在且配置不含密文时才自动生成 .secret.key；
 *   存在密文但缺钥、密钥无效/错误或密文损坏时一律显式失败并保留原文件。
 */

import crypto = require('node:crypto');
import fs = require('node:fs');
import path = require('node:path');
import { spawnSync } from 'node:child_process';

type Config = Record<string, unknown>;
type Credential = { kind: 'empty' | 'plaintext'; value: string } | { kind: 'encrypted'; value: Config };
interface KeyOptions {
  hasCiphertext: boolean;
  needsKey?: boolean;
  encryptedFields?: string[];
}

const SECRET_VERSION = 1;
const SECRET_ALG = 'aes-256-gcm';
const SECRET_MARKER = '$anirssSecret';
const SECRET_KEY_FILENAME = '.secret.key';
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;

let cachedWindowsSid: string | undefined;

function secretError(code: string, message: string, cause?: unknown) {
  const err = cause ? new Error(message, { cause }) : new Error(message);
  return Object.assign(err, { code });
}

function isPlainObject(value: unknown): value is Config {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function decodeStrictBase64(text: unknown, expectedBytes?: number) {
  if (typeof text !== 'string') return null;
  if (text === '') {
    if (expectedBytes !== undefined && expectedBytes !== 0) return null;
    return Buffer.alloc(0);
  }
  if (text.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(text)) return null;
  const buf = Buffer.from(text, 'base64');
  if (buf.toString('base64') !== text) return null;
  if (expectedBytes !== undefined && buf.length !== expectedBytes) return null;
  return buf;
}

function isAllZero(buf: Buffer) {
  return buf.every((b) => b === 0);
}

/**
 * 解析文本形式的 32 字节密钥：支持 64 位十六进制或 43/44 位标准/URL-safe Base64。
 */
function parseSecretKeyText(text: unknown) {
  const trimmed = String(text == null ? '' : text).trim();
  if (!trimmed) return null;
  let buf = null;
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    buf = Buffer.from(trimmed, 'hex');
  } else {
    const normalized = trimmed.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.length === 43 ? `${normalized}=` : normalized;
    if (/^[A-Za-z0-9+/]{43}=$/.test(padded)) {
      buf = decodeStrictBase64(padded, KEY_BYTES);
    }
  }
  if (!buf || buf.length !== KEY_BYTES || isAllZero(buf)) return null;
  return buf;
}

/**
 * 解析密钥文件内容：支持 64 位十六进制、43/44 位 Base64 或 32 字节原始二进制。
 */
function parseSecretKeyBuffer(rawBuf: unknown) {
  if (!Buffer.isBuffer(rawBuf) || rawBuf.length === 0) return null;
  if (rawBuf.length === KEY_BYTES) {
    const copy = Buffer.from(rawBuf);
    return isAllZero(copy) ? null : copy;
  }
  return parseSecretKeyText(rawBuf.toString('utf8'));
}

function aadForField(field: string) {
  return Buffer.from(`anirss:secret:v${SECRET_VERSION}:${field}`, 'utf8');
}

function isEncryptedRecord(value: unknown) {
  return isPlainObject(value) && Object.hasOwn(value, SECRET_MARKER);
}

/**
 * 区分配置中单个凭据字段的落盘形态：
 * - empty: 未配置（'' / null / undefined）
 * - plaintext: 旧版明文字符串
 * - encrypted: 加密记录对象（含损坏或未知版本对象，后续走严格解密校验）
 */
function classifyCredentialValue(value: unknown, field: string): Credential {
  if (value === undefined || value === null || value === '') {
    return { kind: 'empty', value: '' };
  }
  if (typeof value === 'string') {
    return { kind: 'plaintext', value };
  }
  if (isPlainObject(value)) {
    return { kind: 'encrypted', value };
  }
  throw secretError(
    'SECRET_CORRUPT',
    `配置字段 ${field} 格式损坏，已拒绝启动并保留原配置文件。请恢复有效备份或清除损坏的凭据字段后重试。`,
  );
}

function encryptCredential(plaintext: string, field: string, key: Buffer | null) {
  if (typeof plaintext !== 'string') {
    throw secretError('SECRET_ENCRYPT_FAILED', `待加密字段 ${field} 必须是字符串`);
  }
  if (!field || typeof field !== 'string') {
    throw secretError('SECRET_ENCRYPT_FAILED', '缺少加密字段身份标识');
  }
  if (!Buffer.isBuffer(key) || key.length !== KEY_BYTES) {
    throw secretError('SECRET_KEY_INVALID', '加密密钥必须是 32 字节有效缓冲区');
  }
  if (plaintext === '') return '';

  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(SECRET_ALG, key, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(aadForField(field));
  const ct = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    [SECRET_MARKER]: SECRET_VERSION,
    alg: SECRET_ALG,
    field,
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ct: ct.toString('base64'),
  };
}

function decryptCredential(record: unknown, expectedField: string, key: Buffer | null) {
  if (!Buffer.isBuffer(key) || key.length !== KEY_BYTES) {
    throw secretError('SECRET_KEY_INVALID', '解密密钥必须是 32 字节有效缓冲区');
  }
  if (!isPlainObject(record) || record[SECRET_MARKER] !== SECRET_VERSION) {
    throw secretError(
      'SECRET_CORRUPT',
      `凭据字段 ${expectedField} 的加密格式损坏或版本不受支持，已保留原配置文件。请检查是否需要使用对应版本或从备份恢复。`,
    );
  }
  if (record.alg !== SECRET_ALG) {
    throw secretError(
      'SECRET_CORRUPT',
      `凭据字段 ${expectedField} 使用了不受支持的加密算法，已保留原配置文件。`,
    );
  }
  if (record.field !== expectedField) {
    throw secretError(
      'SECRET_CORRUPT',
      `凭据字段 ${expectedField} 的密文绑定标识不匹配，可能已被篡改或错位，已保留原配置文件。`,
    );
  }
  const iv = decodeStrictBase64(record.iv, IV_BYTES);
  const tag = decodeStrictBase64(record.tag, TAG_BYTES);
  const ct = decodeStrictBase64(record.ct);
  if (!iv || !tag || !ct) {
    throw secretError(
      'SECRET_CORRUPT',
      `凭据字段 ${expectedField} 的密文数据损坏，已保留原配置文件。请恢复有效备份，或停服后将该字段清空为 "" 并在启动后重新填写。`,
    );
  }

  try {
    const decipher = crypto.createDecipheriv(SECRET_ALG, key, iv, { authTagLength: TAG_BYTES });
    decipher.setAAD(aadForField(expectedField));
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(ct), decipher.final()]);
    return plain.toString('utf8');
  } catch (err) {
    throw secretError(
      'SECRET_DECRYPT_FAILED',
      `无法解密凭据字段 ${expectedField}：加密密钥不匹配或密文已损坏。已保留原配置文件且未改动密钥；请确认 ANIRSS_SECRET_KEY / ANIRSS_SECRET_KEY_FILE 或数据目录中的 ${SECRET_KEY_FILENAME} 与加密时一致，或从备份恢复。`,
      err,
    );
  }
}

function currentWindowsSid() {
  if (cachedWindowsSid !== undefined) return cachedWindowsSid;
  cachedWindowsSid = '';
  if (process.platform !== 'win32') return '';
  try {
    const res = spawnSync('whoami', ['/user', '/fo', 'csv', '/nh'], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 5000,
    });
    if (res.status === 0 && res.stdout) {
      const m = res.stdout.match(/S-\d+(?:-\d+)+/);
      if (m) cachedWindowsSid = m[0];
    }
  } catch {
    /* ignore */
  }
  return cachedWindowsSid;
}

function restrictNewKeyFile(filePath: string, fd: number) {
  if (process.platform !== 'win32') {
    fs.fchmodSync(fd, 0o600);
    return;
  }
  const sid = currentWindowsSid();
  if (!sid) throw new Error('无法读取当前 Windows 用户 SID');
  const grants = [...new Set([`*${sid}:F`, '*S-1-5-18:F'])];
  const res = spawnSync(
    'icacls',
    [filePath, '/inheritance:r', '/grant:r', ...grants],
    { encoding: 'utf8', windowsHide: true, timeout: 10000 },
  );
  if (res.status !== 0) throw new Error('无法限制密钥文件的 Windows 访问权限', { cause: res.error });
}

function syncKeyDirectory(keyFile: string) {
  if (process.platform === 'win32') return;
  try {
    const fd = fs.openSync(path.dirname(keyFile), 'r');
    try {
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    if (!['EINVAL', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS'].includes(err.code ?? '')) {
      throw secretError('SECRET_KEY_WRITE_FAILED', `无法同步密钥所在目录 ${path.dirname(keyFile)}（${err.code || err.message}）`, err);
    }
  }
}

function readKeyFile(filePath: string, label: string) {
  let st;
  try {
    st = fs.statSync(filePath);
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    throw secretError(
      'SECRET_KEY_UNREADABLE',
      `无法读取${label}（${filePath}）：${err.code === 'ENOENT' ? '文件不存在' : (err.code || err.message)}。请检查路径与访问权限，已保留原配置文件。`,
      err,
    );
  }
  if (!st.isFile()) {
    throw secretError(
      'SECRET_KEY_UNREADABLE',
      `${label}（${filePath}）不是普通文件，请检查挂载或路径配置。`,
    );
  }
  let raw;
  try {
    raw = fs.readFileSync(filePath);
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    throw secretError(
      'SECRET_KEY_UNREADABLE',
      `无法读取${label}（${filePath}）：${err.code || err.message}。请检查文件权限，已保留原配置文件。`,
      err,
    );
  }
  const parsed = parseSecretKeyBuffer(raw);
  if (!parsed) {
    throw secretError(
      'SECRET_KEY_INVALID',
      `${label}（${filePath}）内容无效：密钥必须为 32 字节（64 位十六进制、43/44 位 Base64 或 32 字节原始二进制，且不能全为 0）。已保留原文件且未生成替代密钥。`,
    );
  }
  return parsed;
}

function createLocalKeyFile(keyFile: string) {
  const key = crypto.randomBytes(KEY_BYTES);
  const tmp = `${keyFile}.tmp.${process.pid}.${crypto.randomBytes(6).toString('hex')}`;
  let temporaryCreated = false;
  try {
    const fd = fs.openSync(tmp, 'wx', 0o600);
    temporaryCreated = true;
    try {
      restrictNewKeyFile(tmp, fd);
      fs.writeFileSync(fd, `${key.toString('hex')}\n`, 'utf8');
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    try {
      // 密钥只能用不覆盖现有文件的方式发布。
      fs.linkSync(tmp, keyFile);
    } catch (error) {
      const err = error as NodeJS.ErrnoException;
      if (err.code !== 'EEXIST') throw err;
      return readKeyFile(keyFile, `本地密钥文件 ${SECRET_KEY_FILENAME}`);
    }
    return key;
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    throw secretError(
      'SECRET_KEY_WRITE_FAILED',
      `无法安全创建凭据加密密钥 ${keyFile}：${err.message}。请检查目录权限和硬链接支持，或配置 ANIRSS_SECRET_KEY / ANIRSS_SECRET_KEY_FILE。`,
      err,
    );
  } finally {
    if (temporaryCreated) {
      try { fs.unlinkSync(tmp); } catch { /* ignore */ }
    }
  }
}

class SecretManager {
  readonly dir: string;
  readonly env: NodeJS.ProcessEnv;
  readonly keyFile: string;
  key: Buffer | null;
  keySource: '' | 'env' | 'env-file' | 'file' | 'deferred';

  constructor(dataDir: string, options?: { env?: NodeJS.ProcessEnv; keyFile?: string }) {
    const opts = options || {};
    this.dir = path.resolve(dataDir);
    this.env = opts.env || process.env;
    this.keyFile = opts.keyFile ? path.resolve(opts.keyFile) : path.join(this.dir, SECRET_KEY_FILENAME);
    this.key = null;
    this.keySource = '';
  }

  resolveKey({ hasCiphertext, needsKey = true, encryptedFields = [] }: KeyOptions) {
    const envKey = String(this.env.ANIRSS_SECRET_KEY || '').trim();
    const envKeyFile = String(this.env.ANIRSS_SECRET_KEY_FILE || '').trim();

    if (envKey) {
      const parsed = parseSecretKeyText(envKey);
      if (!parsed) {
        throw secretError(
          'SECRET_KEY_INVALID',
          '环境变量 ANIRSS_SECRET_KEY 无效：密钥必须为 32 字节（64 位十六进制或 43/44 位 Base64，且不能全为 0）。已拒绝启动并保留原配置文件。',
        );
      }
      this.key = parsed;
      this.keySource = 'env';
      return this.key;
    }

    if (envKeyFile) {
      const resolvedFile = path.resolve(envKeyFile);
      const parsed = readKeyFile(resolvedFile, '外部密钥文件（ANIRSS_SECRET_KEY_FILE）');
      this.key = parsed;
      this.keySource = 'env-file';
      return this.key;
    }

    let keyFilePresent = false;
    try {
      fs.lstatSync(this.keyFile);
      keyFilePresent = true;
    } catch (error) {
      const err = error as NodeJS.ErrnoException;
      if (err.code !== 'ENOENT') {
        throw secretError(
          'SECRET_KEY_UNREADABLE',
          `无法访问本地密钥文件（${this.keyFile}）：${err.code || err.message}。已拒绝启动并保留原配置文件。`,
          err,
        );
      }
    }

    if (keyFilePresent) {
      const parsed = readKeyFile(this.keyFile, `本地密钥文件 ${SECRET_KEY_FILENAME}`);
      syncKeyDirectory(this.keyFile);
      this.key = parsed;
      this.keySource = 'file';
      return this.key;
    }

    if (hasCiphertext) {
      const fieldText = encryptedFields.length ? `（${encryptedFields.join('、')}）` : '';
      throw secretError(
        'SECRET_KEY_MISSING',
        `配置文件包含已加密凭据${fieldText}，但未找到解密密钥（未设置 ANIRSS_SECRET_KEY / ANIRSS_SECRET_KEY_FILE，且缺少 ${this.keyFile}）。已拒绝启动并保留原配置文件，未生成替代密钥；请从备份恢复 ${SECRET_KEY_FILENAME} 或提供原加密密钥后重启。若原密钥已永久遗失，请恢复未加密备份，或停服后手动将 config.json 中的加密密码字段清空为 "" 再启动重填。`,
      );
    }

    if (!needsKey) {
      this.key = null;
      this.keySource = 'deferred';
      return null;
    }

    const key = createLocalKeyFile(this.keyFile);
    syncKeyDirectory(this.keyFile);
    this.key = key;
    this.keySource = 'file';
    return this.key;
  }

  /**
   * 检查并解密原始配置中的凭据字段，返回解密后的明文（仅供内存态使用）及迁移元数据。
   * 任何缺钥、错钥或密文损坏都会在落盘前抛出明确异常。
   */
  loadFromConfig(rawConfig: unknown) {
    const raw = isPlainObject(rawConfig) ? rawConfig : {};
    const qbRaw = isPlainObject(raw.qb) ? raw.qb.password : undefined;
    const proxyRaw = isPlainObject(raw.proxy) ? raw.proxy.password : undefined;

    const qbClass = classifyCredentialValue(qbRaw, 'qb.password');
    const proxyClass = classifyCredentialValue(proxyRaw, 'proxy.password');

    const encryptedFields = [];
    const migratedFields = [];
    if (qbClass.kind === 'encrypted') encryptedFields.push('qb.password');
    if (proxyClass.kind === 'encrypted') encryptedFields.push('proxy.password');
    if (qbClass.kind === 'plaintext') migratedFields.push('qb.password');
    if (proxyClass.kind === 'plaintext') migratedFields.push('proxy.password');

    const hasCiphertext = encryptedFields.length > 0;
    const needsKey = hasCiphertext || migratedFields.length > 0;
    const key = this.resolveKey({ hasCiphertext, needsKey, encryptedFields });

    const qbPassword = qbClass.kind === 'encrypted'
      ? decryptCredential(qbClass.value, 'qb.password', key)
      : qbClass.value;
    const proxyPassword = proxyClass.kind === 'encrypted'
      ? decryptCredential(proxyClass.value, 'proxy.password', key)
      : proxyClass.value;

    return {
      qbPassword,
      proxyPassword,
      migratedFields,
      keySource: this.keySource,
    };
  }

  /**
   * 为落盘构建加密副本，不修改调用方的内存态对象。
   */
  prepareForDisk(data: Config): Config {
    const qbPlain = isPlainObject(data.qb) && typeof data.qb.password === 'string' ? data.qb.password : '';
    const proxyPlain = isPlainObject(data.proxy) && typeof data.proxy.password === 'string' ? data.proxy.password : '';
    const needsEncrypt = qbPlain !== '' || proxyPlain !== '';
    if (needsEncrypt && (!Buffer.isBuffer(this.key) || this.key.length !== KEY_BYTES)) {
      this.resolveKey({ hasCiphertext: false, needsKey: true });
    }
    const out = { ...data };
    if (isPlainObject(data.qb)) {
      out.qb = {
        ...data.qb,
        password: qbPlain ? encryptCredential(qbPlain, 'qb.password', this.key) : '',
      };
    }
    if (isPlainObject(data.proxy)) {
      out.proxy = {
        ...data.proxy,
        password: proxyPlain ? encryptCredential(proxyPlain, 'proxy.password', this.key) : '',
      };
    }
    return out;
  }
}

export = {
  SECRET_VERSION,
  SECRET_ALG,
  SECRET_MARKER,
  SECRET_KEY_FILENAME,
  KEY_BYTES,
  IV_BYTES,
  TAG_BYTES,
  SecretManager,
  parseSecretKeyText,
  parseSecretKeyBuffer,
  isEncryptedRecord,
  classifyCredentialValue,
  encryptCredential,
  decryptCredential,
};
