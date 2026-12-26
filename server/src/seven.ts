import { Worker, isMainThread, parentPort, workerData, type MessagePort } from 'node:worker_threads';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import archive = require('./archive');

const { MAX_ENTRIES, MAX_FILE_BYTES, MAX_TOTAL_BYTES } = archive;

type Entry = { name: string; data: Int8Array<ArrayBuffer> };
type Reply = { entries: Entry[] } | { error: string };
type Request = { sevenZip: true; data: Uint8Array };
// libarchive-wasm 1.2.0 的声明引用了未导出的 LibarchiveModule。
// 只描述源码依赖和随包解码器共用的接口，readData 返回 HEAP8.slice 的独立副本。
interface ArchiveEntry {
  isEncrypted(): boolean;
  getPathname(): string;
  getFiletype(): string;
  getHardlinkTarget(): string;
  getSymlinkTarget(): string;
  getSize(): number;
  readData(): Int8Array<ArrayBuffer> | undefined;
}

interface Decoder {
  libarchiveWasm(): Promise<object>;
  ArchiveReader: new (wasm: object, data: Int8Array) => {
    entries(): Iterable<ArchiveEntry>;
    free(): void;
  };
}

let running = false;

// 仅在独立线程加载解码器。Next 打包时复制运行文件，源码开发使用锁定的构建依赖。
async function decode(data: Uint8Array, port: MessagePort) {
  const { ArchiveReader, libarchiveWasm }: Decoder = existsSync(join(__dirname, 'libarchive/index.js'))
    ? require('./libarchive/index.js') : require('libarchive-wasm');
  const reader = new ArchiveReader(await libarchiveWasm(), new Int8Array(data.buffer, data.byteOffset, data.byteLength));
  const entries: Entry[] = [];
  let count = 0;
  let total = 0;
  try {
    for (const entry of reader.entries()) {
      if (++count > MAX_ENTRIES) throw new Error('条目过多');
      if (entry.isEncrypted()) throw new Error('不支持加密包');
      const name = entry.getPathname().replace(/\\/g, '/');
      if (entry.getFiletype() !== 'File' || entry.getHardlinkTarget() || entry.getSymlinkTarget()) continue;
      if (!name || /^\/|:|(^|\/)\.\.(\/|$)/.test(name)) continue;
      const size = entry.getSize();
      if (!Number.isSafeInteger(size) || size < 0 || size > MAX_FILE_BYTES || (total += size) > MAX_TOTAL_BYTES) {
        throw new Error('文件大小超限');
      }
      if (!size) continue;
      const bytes = entry.readData();
      if (bytes?.length !== size) throw new Error('文件损坏');
      entries.push({ name, data: bytes });
    }
    if (!entries.length) throw new Error('文件为空、损坏或已加密');
    port.postMessage({ entries } satisfies Reply, entries.map((e) => e.data.buffer));
  } finally {
    reader.free();
  }
}

const request: Request | undefined = workerData;
if (!isMainThread && parentPort && request?.sevenZip) {
  const port = parentPort;
  decode(request.data, port).catch(() => port.postMessage({ error: '7z 解压失败，请检查文件是否损坏、加密或超过限额' } satisfies Reply));
}

async function extractSeven(data: Buffer) {
  if (running) throw new Error('正在解压其他 7z 文件，请稍后重试');
  if (data.length < 32 || !data.subarray(0, 6).equals(Buffer.from('377abcaf271c', 'hex'))) throw new Error('7z 文件损坏');
  running = true;
  try {
    const worker = new Worker(__filename, { workerData: { sevenZip: true, data } satisfies Request });
    let timer: NodeJS.Timeout | undefined;
    try {
      const result = await new Promise<Reply>((resolve, reject) => {
        timer = setTimeout(() => reject(new Error('7z 解压超时')), 30000);
        worker.once('message', resolve);
        worker.once('error', () => reject(new Error('7z 解码器加载失败')));
        worker.once('exit', () => reject(new Error('7z 解压中断')));
      });
      if ('error' in result) throw new Error(result.error);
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

export = { extractSeven };
