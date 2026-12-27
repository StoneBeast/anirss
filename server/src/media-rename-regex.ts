import path = require('node:path');
import { Worker, parentPort, workerData } from 'node:worker_threads';
import util = require('./util');

const { badRequest, httpError } = util;

interface RenameOptions {
  find: string;
  replacement: string;
  part?: string;
  matchAll?: boolean;
  caseSensitive?: boolean;
}

type Job = RenameOptions & { names: readonly string[] };
type Result = (string | null)[];
type Reply = { names: Result } | { error: string };

const MAX_ACTIVE = 2;
const TIMEOUT_MS = 1500;
let active = 0;

function replaceNames({ names, find, replacement, part, matchAll, caseSensitive }: Job): Result {
  const re = new RegExp(find, `u${matchAll ? 'g' : ''}${caseSensitive ? '' : 'i'}`);
  return names.map((name) => {
    const ext = path.extname(name);
    const stem = name.slice(0, name.length - ext.length);
    let result;
    if (part === 'full') {
      result = name.replace(re, replacement);
    } else if (part === 'extension') {
      const suffix = ext.slice(1).replace(re, replacement);
      result = suffix ? `${stem}.${suffix}` : stem;
    } else {
      const changed = stem.replace(re, replacement);
      result = changed ? `${changed}${ext}` : '';
    }
    // 避免把大量无法使用的长文件名送回服务进程。
    return Buffer.byteLength(result) <= 255 ? result : null;
  });
}

if (parentPort && require.main === module) {
  try {
    parentPort.postMessage({ names: replaceNames(workerData) });
  } catch (error) {
    parentPort.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
}

function renameWithRegex(names: readonly string[], options: RenameOptions): Promise<Result> {
  const { find, replacement, part = 'name', matchAll, caseSensitive } = options;
  if (!['name', 'extension', 'full'].includes(part)) throw badRequest('请选择正则的应用范围');
  if (active >= MAX_ACTIVE) throw httpError(429, '正在处理其他正则预览，请稍后重试', 'MEDIA_REGEX_BUSY');
  const worker = new Worker(__filename, {
    workerData: { names, find, replacement, part, matchAll: matchAll === true, caseSensitive: caseSensitive === true },
    resourceLimits: { maxOldGenerationSizeMb: 32 },
  });
  active++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      worker.terminate().catch(() => {});
      reject(badRequest('正则匹配超时，请简化表达式后重新预览', 'MEDIA_REGEX_TIMEOUT'));
    }, TIMEOUT_MS);
    worker.once('message', (message: Reply) => {
      clearTimeout(timer);
      if ('error' in message) reject(badRequest(`正则表达式无效：${message.error}`, 'MEDIA_REGEX_INVALID'));
      else resolve(message.names);
    });
    worker.once('error', () => {
      clearTimeout(timer);
      reject(badRequest('无法完成正则匹配，请简化表达式后重新预览', 'MEDIA_REGEX_FAILED'));
    });
    worker.once('exit', () => {
      active--;
      clearTimeout(timer);
      reject(badRequest('正则匹配未完成，请重新预览', 'MEDIA_REGEX_FAILED'));
    });
  });
}

export = { renameWithRegex };
