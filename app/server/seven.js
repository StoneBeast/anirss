// Generated from server/src/ by npm run build:server. Do not edit.
'use strict';
const node_worker_threads_1 = require('node:worker_threads');
const node_fs_1 = require('node:fs');
const node_path_1 = require('node:path');
const archive = require('./archive');
const { MAX_ENTRIES, MAX_FILE_BYTES, MAX_TOTAL_BYTES } = archive;
let running = false;
// 仅在独立线程加载解码器。Next 打包时复制运行文件，源码开发使用锁定的构建依赖。
async function decode(data, port) {
  const { ArchiveReader, libarchiveWasm } = (0, node_fs_1.existsSync)((0, node_path_1.join)(__dirname, 'libarchive/index.js'))
    ? require('./libarchive/index.js') : require('libarchive-wasm');
  const reader = new ArchiveReader(await libarchiveWasm(), new Int8Array(data.buffer, data.byteOffset, data.byteLength));
  const entries = [];
  let count = 0;
  let total = 0;
  try {
    for (const entry of reader.entries()) {
      if (++count > MAX_ENTRIES) {throw new Error('条目过多');}
      if (entry.isEncrypted()) {throw new Error('不支持加密包');}
      const name = entry.getPathname().replace(/\\/g, '/');
      if (entry.getFiletype() !== 'File' || entry.getHardlinkTarget() || entry.getSymlinkTarget()) {continue;}
      if (!name || /^\/|:|(^|\/)\.\.(\/|$)/.test(name)) {continue;}
      const size = entry.getSize();
      if (!Number.isSafeInteger(size) || size < 0 || size > MAX_FILE_BYTES || (total += size) > MAX_TOTAL_BYTES) {
        throw new Error('文件大小超限');
      }
      if (!size) {continue;}
      const bytes = entry.readData();
      if (bytes?.length !== size) {throw new Error('文件损坏');}
      entries.push({ name, data: bytes });
    }
    if (!entries.length) {throw new Error('文件为空、损坏或已加密');}
    port.postMessage({ entries }, entries.map((e) => e.data.buffer));
  } finally {
    reader.free();
  }
}
const request = node_worker_threads_1.workerData;
if (!node_worker_threads_1.isMainThread && node_worker_threads_1.parentPort && request?.sevenZip) {
  const port = node_worker_threads_1.parentPort;
  decode(request.data, port).catch(() => port.postMessage({ error: '7z 解压失败，请检查文件是否损坏、加密或超过限额' }));
}
async function extractSeven(data) {
  if (running) {throw new Error('正在解压其他 7z 文件，请稍后重试');}
  if (data.length < 32 || !data.subarray(0, 6).equals(Buffer.from('377abcaf271c', 'hex'))) {throw new Error('7z 文件损坏');}
  running = true;
  try {
    const worker = new node_worker_threads_1.Worker(__filename, { workerData: { sevenZip: true, data } });
    let timer;
    try {
      const result = await new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(new Error('7z 解压超时')), 30000);
        worker.once('message', resolve);
        worker.once('error', () => reject(new Error('7z 解码器加载失败')));
        worker.once('exit', () => reject(new Error('7z 解压中断')));
      });
      if ('error' in result) {throw new Error(result.error);}
      return result.entries.map(({ name, data: bytes }) => ({
        name,
        data: Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength),
      }));
    } finally {
      clearTimeout(timer);
      await worker.terminate();
    }
  } finally {
    running = false;
  }
}
module.exports = { extractSeven };
