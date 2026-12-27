// Generated from server/src/ by npm run build:server. Do not edit.
'use strict';
Object.defineProperty(exports, '__esModule', { value: true });
exports.AtomicFile = void 0;
const crypto = require('crypto');
const fs = require('fs');
class AtomicFile {
  file;
  onError;
  revision = 0;
  timer = null;
  scheduled = null;
  background = null;
  constructor(file, onError) {
    this.file = file;
    this.onError = onError;
  }
  temporaryPath() {
    return `${this.file}.tmp.${process.pid}.${crypto.randomBytes(6).toString('hex')}`;
  }
  write(contents) {
    const temporary = this.temporaryPath();
    const fd = fs.openSync(temporary, 'wx', 0o600);
    try {
      try {
        fs.writeFileSync(fd, contents, 'utf8');
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
      fs.renameSync(temporary, this.file);
    } catch (err) {
      try {
        fs.unlinkSync(temporary);
      } catch { /* ignore */ }
      throw err;
    }
    this.revision++;
    if (this.timer) {clearTimeout(this.timer);}
    this.timer = null;
    this.scheduled = null;
  }
  schedule(snapshot) {
    this.scheduled = snapshot;
    if (this.timer || this.background) {return;}
    this.timer = setTimeout(() => this.writeScheduled(), 200);
    this.timer.unref();
  }
  async writeScheduled() {
    this.timer = null;
    const snapshot = this.scheduled;
    if (!snapshot) {return;}
    this.scheduled = null;
    const revision = this.revision;
    this.background = { snapshot, revision };
    let temporary = null;
    try {
      const { contents, commit } = snapshot();
      const target = this.temporaryPath();
      const file = await fs.promises.open(target, 'wx', 0o600);
      temporary = target;
      try {
        await file.writeFile(contents, 'utf8');
        await file.sync();
      } finally {
        await file.close();
      }
      // 检查和替换在同一轮执行，较早的后台写入不能覆盖已确认的同步写入。
      if (revision === this.revision) {
        fs.renameSync(temporary, this.file);
        temporary = null;
        commit?.();
      }
    } catch (err) {
      this.onError(err);
    } finally {
      if (temporary) {
        try {
          await fs.promises.unlink(temporary);
        } catch { /* ignore */ }
      }
      this.background = null;
      if (this.scheduled) {this.schedule(this.scheduled);}
    }
  }
  flush() {
    const current = this.background?.revision === this.revision ? this.background.snapshot : null;
    const snapshot = this.scheduled || current;
    if (snapshot) {
      const { contents, commit } = snapshot();
      this.write(contents);
      commit?.();
    }
  }
}
exports.AtomicFile = AtomicFile;
