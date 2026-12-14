'use strict';

/**
 * 仅页面切换产生历史记录，弹层不影响前进和后退。
 *
 * 前提：Chrome 以 --remote-debugging-port=9222 运行，anirss 演示实例在 8777（同 dev/ui-actions.js）。
 * 运行：node dev/ui-history-check.js
 */

const CDP = process.env.ANIRSS_CDP || 'http://127.0.0.1:9222';
const APP = process.env.ANIRSS_APP || 'http://127.0.0.1:8777';

let ws;
let nextId = 1;
const pending = new Map();
let failures = 0;
let checks = 0;

function send(method, params) {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`timeout ${method}`));
    }, 20000);
    pending.set(id, (r) => {
      clearTimeout(timer);
      resolve(r);
    });
    ws.send(JSON.stringify({ id, method, params: params || {} }));
  });
}

async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(`eval failed: ${JSON.stringify(r.exceptionDetails)}`);
  return r.result && r.result.value;
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

/** 轮询等待页面条件成立（站点搜索要真的出网，固定 sleep 容易偶发失败） */
async function waitFor(expression, timeoutMs) {
  const deadline = Date.now() + (timeoutMs || 10000);
  while (Date.now() < deadline) {
    if (await evaluate(expression)) return true;
    await sleep(300);
  }
  return false;
}

function check(label, actual, expected) {
  checks++;
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? '✓' : '✗'} ${label}${ok ? '' : `（实际 ${JSON.stringify(actual)}，应为 ${JSON.stringify(expected)}）`}`);
}

async function snapshot() {
  return evaluate(`(() => ({
    href: location.href,
    hash: location.hash,
    length: history.length,
    crumb: (document.querySelector('#crumb') || {}).textContent || '',
  }))()`);
}

async function navigate(url, waitMs) {
  await send('Page.navigate', { url });
  await sleep(waitMs || 2500);
}

async function main() {
  // 用独立的新标签页跑：历史记录从 1 开始，不受上一次运行残留的前进/后退记录影响
  const created = await (await fetch(`${CDP}/json/new?about:blank`, { method: 'PUT' })).json();
  if (!created || !created.webSocketDebuggerUrl) throw new Error(`新建标签页失败：${JSON.stringify(created)}`);
  ws = new WebSocket(created.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const fn = pending.get(msg.id);
      pending.delete(msg.id);
      fn(msg.result || msg.error || {});
    }
  };

  await send('Page.enable');
  await send('Runtime.enable');


  await navigate(`${APP}/`);
  const start = await snapshot();
  check('默认总览', start.hash, '#/overview');
  async function click(selector) {
    await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  }
  async function page(name, length) {
    const hash = `#/${name}`;
    const active = `#nav a[data-nav="${name}"].active`;
    check(`切换到 ${name}`, await waitFor(`location.hash === ${JSON.stringify(hash)} && !!document.querySelector('${active}')`), true);
    check('历史长度', (await snapshot()).length, length);
  }
  await click('#nav a[data-nav="subs"]');
  await page('subs', start.length + 1);
  await click('#nav a[data-nav="extras"]');
  await click('#nav a[data-nav="extras"]');
  const length = start.length + 2;
  await page('extras', length);
  await evaluate('history.back()');
  await page('subs', length);
  for (const [action, layer] of [['preview-sub', 'drawer'], ['open-sub', 'modal']]) {
    await click(`[data-action="${action}"]`);
    check(`${layer} 打开`, await evaluate(`!!document.querySelector("#${layer}-root > *")`), true);
    check('打开不增加历史', (await snapshot()).length, length);
    await click(`#${layer}-root [data-action="close-${layer}"]`);
    await sleep(350);
    await page('subs', length);
  }
  await evaluate('history.forward()');
  await page('extras', length);
  await evaluate('history.back()');
  await page('subs', length);
  await click('[data-action="open-sub"]');
  await evaluate(`(() => {
    const field = document.querySelector('#f-name');
    field.value = '测试草稿';
    field.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await evaluate('history.back()');
  await page('overview', length);
  await evaluate('history.forward()');
  await page('subs', length);
  check('前进不恢复弹层', await evaluate('document.querySelectorAll("#modal-root > *, #drawer-root > *").length'), 0);
  await click('[data-action="open-sub"]');
  check('手动重开恢复草稿', await evaluate('document.querySelector("#f-name").value'), '测试草稿');

  console.log(failures === 0 ? `\n全部通过（${checks} 项）` : `\n失败 ${failures} 项`);
  await fetch(`${CDP}/json/close/${created.id}`).catch(() => {});
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
