import crypto = require('crypto');
import fs = require('fs');

type Snapshot = () => { contents: string; commit?: () => void };

export class AtomicFile {
  private revision = 0;
  private timer: NodeJS.Timeout | null = null;
  private scheduled: Snapshot | null = null;
  private background: { snapshot: Snapshot; revision: number } | null = null;

  constructor(
    private readonly file: string,
    private readonly onError: (error: unknown) => void,
  ) {}

  private temporaryPath() {
    return `${this.file}.tmp.${process.pid}.${crypto.randomBytes(6).toString('hex')}`;
  }

  write(contents: string) {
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
      try { fs.unlinkSync(temporary); } catch { /* ignore */ }
      throw err;
    }
    this.revision++;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.scheduled = null;
  }

  schedule(snapshot: Snapshot) {
    this.scheduled = snapshot;
    if (this.timer || this.background) return;
    this.timer = setTimeout(() => this.writeScheduled(), 200);
    this.timer.unref();
  }

  private async writeScheduled() {
    this.timer = null;
    const snapshot = this.scheduled;
    if (!snapshot) return;
    this.scheduled = null;
    const revision = this.revision;
    this.background = { snapshot, revision };
    let temporary: string | null = null;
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
        try { await fs.promises.unlink(temporary); } catch { /* ignore */ }
      }
      this.background = null;
      if (this.scheduled) this.schedule(this.scheduled);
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
