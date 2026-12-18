type Priority = 'high' | 'normal';
type Task = () => Promise<void>;

/**
 * 按站点（origin）的并发闸门。
 *
 * 实测 Mikan 对同时打开的连接数很敏感：单集页 4 并发时稳定，8/12 并发会出现
 * 20s 级慢响应；单集页和字幕组 RSS 混在一起打过去时，整体并发一高每条都变慢。
 * 所以一次搜索的所有出站请求排进同一个队列，固定最多 N 条在飞：
 * 既不会一次打爆站点，也能让「单集页 → 主页 → 字幕组 RSS」自然流水起来。
 */
export function createLimiter(max?: number) {
  const limit = Math.max(1, Number(max) || 4);
  // 两条队列：high 给「卡住整体进度」的请求（站点搜索、番组主页），normal 给其余抓取
  const queue: Record<Priority, Task[]> = { high: [], normal: [] };
  let active = 0;

  const takeNext = () => (queue.high.length ? queue.high.shift() : queue.normal.shift());

  const pump = (): void => {
    while (active < limit) {
      const start = takeNext();
      if (!start) return;
      active++;
      start().finally(() => {
        active--;
        pump();
      });
    }
  };

  return {
    /** 排队执行；resolve / reject 跟随 fn。priority='high' 时插到普通队列前面 */
    run<T>(fn: () => T | PromiseLike<T>, opts?: { priority?: Priority }): Promise<T> {
      const priority = opts && opts.priority === 'high' ? 'high' : 'normal';
      return new Promise<T>((resolve, reject) => {
        queue[priority].push(() => Promise.resolve().then(fn).then(resolve, reject));
        pump();
      });
    },
    stats() {
      return {
        active,
        queued: queue.high.length + queue.normal.length,
        highQueued: queue.high.length,
        limit,
      };
    },
  };
}
