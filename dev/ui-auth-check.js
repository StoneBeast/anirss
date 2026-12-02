'use strict';

/**
 * 浏览器鉴权与安全交互验收（CDP）：
 * 1. 未初始化直接展示首次设密页，兼容漫画/经典与浅/深色主题
 * 2. 首次设密后进入应用并拉取业务数据
 * 3. 退出登录：隐藏应用壳、清空业务 DOM、停止后台轮询，进入登录页
 * 4. 登录后在「设置 → 安全与访问控制」启用 127.0.0.1 免密白名单
 * 5. 免密进入后退出：刷新页面仍停留在登录页，可手动点击「使用当前网络免密进入」重新进入
 * 6. 恢复密码登录会话，供后续 UI 脚本共享同一 Chrome 会话继续验收
 */

const CDP = process.env.ANIRSS_CDP || 'http://127.0.0.1:9222';
const APP = process.env.ANIRSS_APP || 'http://127.0.0.1:8777';
const DEMO_PASS = process.env.ANIRSS_DEMO_PASS || 'demo-pass-1234';

let ws;
let nextId = 1;
const pending = new Map();
const errors = [];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  const targets = await (await fetch(`${CDP}/json/list`)).json();
  let page = targets.find((t) => t.type === 'page');
  if (!page) {
    const res = await fetch(`${CDP}/json/new?about:blank`, { method: 'PUT' });
    page = await res.json();
  }
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id) {
      const p = pending.get(msg.id);
      if (!p) return;
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message));
      else p.resolve(msg.result);
      return;
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      errors.push(`EXCEPTION: ${msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text}`);
    }
  };
}

function send(method, params) {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`CDP timeout: ${method}`));
    }, 30000);
    pending.set(id, {
      resolve: (v) => { clearTimeout(timer); resolve(v); },
      reject: (e) => { clearTimeout(timer); reject(e); },
    });
    ws.send(JSON.stringify({ id, method, params: params || {} }));
  });
}

async function ev(expression) {
  const res = await send('Runtime.evaluate', {
    expression, returnByValue: true, awaitPromise: true, userGesture: true,
  });
  if (res.exceptionDetails) {
    throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
  }
  return res.result ? res.result.value : undefined;
}

async function waitFor(selector, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const found = await ev(`!!document.querySelector(${JSON.stringify(selector)})`);
    if (found) return;
    await sleep(150);
  }
  throw new Error(`等待元素超时：${selector}`);
}

async function setVal(selector, value) {
  const ok = await ev(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return false;
    el.value = ${JSON.stringify(value)};
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  if (!ok) throw new Error(`找不到输入框：${selector}`);
}

async function click(selector, wait = 500) {
  const ok = await ev(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true; })()`);
  if (!ok) throw new Error(`找不到按钮：${selector}`);
  await sleep(wait);
}

function assertOk(name, cond, detail) {
  if (!cond) throw new Error(`断言失败：${name}${detail ? ` — ${detail}` : ''}`);
  console.log(`✓ ${name}`);
}

async function saveRecoveryCode(password) {
  await waitFor('#auth-recovery-code-form');
  if (password === undefined) {
    assertOk('刚设密的会话可以直接生成恢复码', await ev("!document.querySelector('#sec-recovery-pass')"));
  } else {
    await setVal('#sec-recovery-pass', password);
  }
  await click('#auth-recovery-code-form button[type="submit"]');
  await waitFor('#sec-recovery-code');
  const code = await ev("document.querySelector('#sec-recovery-code').value");
  assertOk('生成时显示完整的一次性恢复码', /^[a-f0-9]{8}(?:-[a-f0-9]{8}){3}$/.test(code));
  await click('#modal-root .modal-foot [data-action="close-modal"]');
  return code;
}

async function assertRecoveryMask(code) {
  const expected = `${code.slice(0, 4)}${'*'.repeat(24)}${code.slice(-4)}`;
  await waitFor('#sec-recovery-mask');
  assertOk('设置页显示当前恢复码的首尾四位', await ev("document.querySelector('#sec-recovery-mask').textContent") === expected);
}

async function main() {
  await connect();
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });

  await send('Page.navigate', { url: `${APP}/#/overview` });
  await waitFor('#auth-setup-form');

  // 1. 首次设密页切换浅/深色主题
  const shellHidden = await ev("document.querySelector('#app-shell').classList.contains('hidden')");
  assertOk('未初始化时隐藏主界面并显示首次设密页', shellHidden);
  await click('#auth-root [data-action="toggle-theme"]', 300);
  assertOk('首次设密页支持切换深色主题', await ev("document.documentElement.getAttribute('data-theme')") === 'dark');
  await click('#auth-root [data-action="toggle-theme"]', 300);

  // 2. 提交首次设密表单
  await setVal('#auth-setup-user', 'admin');
  await setVal('#auth-setup-pass', DEMO_PASS);
  await setVal('#auth-setup-confirm', DEMO_PASS);
  await click('#auth-setup-form button[type="submit"]', 1200);
  await waitFor('#app-shell:not(.hidden)');
  await waitFor('#view .page-head');
  assertOk('首次设密后自动登录并加载总览页', await ev("document.querySelector('#view').innerText.includes('总览')"));
  await waitFor('#auth-recovery-code-form');
  assertOk('首次设密成功后引导生成恢复码', await ev("document.querySelector('#auth-recovery-code-form').textContent.includes('建议生成')"));
  assertOk('首次设密提示可直接生成恢复码', await ev("!document.querySelector('#sec-recovery-pass')"));
  await ev(`(() => {
    const originalFetch = window.fetch;
    window.fetch = (input, options) => {
      if (new URL(String(input), location.href).pathname !== '/api/auth/recovery-code') return originalFetch(input, options);
      window.fetch = originalFetch;
      return Promise.resolve(Response.json({ error: '生成恢复码需要验证当前密码', code: 'EMPTY_CURRENT_PASSWORD' }, { status: 400 }));
    };
  })()`);
  await click('#auth-recovery-code-form button[type="submit"]');
  await waitFor('#sec-recovery-pass');
  assertOk('恢复码免重复验证资格失效时重新显示密码框', await ev("document.querySelector('#auth-recovery-code-form [role=alert]').textContent.includes('验证当前密码')"));
  const initialCode = await saveRecoveryCode(DEMO_PASS);

  // 3. 退出失败保留业务页。服务端确认退出后再清空视图。
  await send('Network.setBlockedURLs', { urls: [`${APP}/api/auth/logout`] });
  try {
    await click('#logout-btn', 800);
    assertOk('退出请求失败时保留应用并提示', await ev("!document.querySelector('#app-shell').classList.contains('hidden') && document.querySelector('#toast-root').textContent.includes('退出登录失败')"));
  } finally {
    await send('Network.setBlockedURLs', { urls: [] });
  }
  await ev(`(() => {
    const originalFetch = window.fetch;
    window.authTestSecurityCalls = 0;
    window.authTestRestoreFetch = () => { window.fetch = originalFetch; };
    window.fetch = (input, ...options) => {
      const url = new URL(String(input), location.href);
      if (url.pathname === '/api/auth/security') window.authTestSecurityCalls++;
      if (url.pathname === '/api/state' && !window.authTestRelease) {
        return new Promise((resolve) => {
          window.authTestRelease = () => resolve(new Response('{"code":"AUTH_REQUIRED"}', { status: 401 }));
        });
      }
      return originalFetch(input, ...options);
    };
    document.dispatchEvent(new Event('visibilitychange'));
  })()`);
  assertOk('旧会话状态请求已暂停在响应前', await ev("typeof window.authTestRelease === 'function'"));
  await click('#logout-btn', 800);
  await waitFor('#auth-login-form');
  assertOk('退出登录后清空业务 DOM 并隐藏应用壳', await ev("document.querySelector('#app-shell').classList.contains('hidden') && document.querySelector('#view').innerHTML.trim() === ''"));

  // 4. 密码登录并在设置页开启免密白名单（127.0.0.1）
  await setVal('#auth-login-user', 'admin');
  await setVal('#auth-login-pass', DEMO_PASS);
  await click('#auth-login-form button[type="submit"]', 1000);
  await waitFor('#app-shell:not(.hidden)');
  assertOk('总览登录不额外读取安全设置', await ev('window.authTestSecurityCalls === 0'));
  await ev('window.authTestRelease()');
  await sleep(350);
  assertOk('旧请求的迟到 401 不会打断新会话', await ev("!!document.querySelector('#app-shell:not(.hidden)') && !document.querySelector('#auth-login-form')"));
  await ev('window.authTestRestoreFetch()');

  await click('#nav a[data-nav="connection"]', 700);
  await waitFor('#auth-security-form');
  await assertRecoveryMask(initialCode);
  await ev(`(() => {
    const cb = document.querySelector('#sec-bypass-enabled');
    cb.checked = true;
    cb.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await setVal('#sec-bypass-list', '127.0.0.1');
  await setVal('#sec-settings-pass', DEMO_PASS);
  await click('#auth-security-form button[type="submit"]', 900);
  assertOk('设置页保存免密白名单成功', await ev("document.querySelector('#sec-bypass-enabled').checked === true"));

  // 5. 退出后以「免密进入」拿到 bypass 会话，再退出 -> 刷新仍停留在登录页 -> 主动点免密重进
  await click('#logout-btn', 800);
  await waitFor('#auth-login-form');
  await waitFor('[data-action="auth-bypass"]');
  await click('[data-action="auth-bypass"]', 1000);
  await waitFor('#app-shell:not(.hidden)');
  assertOk('点击「使用当前网络免密进入」可进入应用', true);

  await click('#logout-btn', 800);
  await waitFor('#auth-login-form');
  await send('Page.reload');
  await sleep(900);
  await waitFor('#auth-login-form');
  assertOk('免密会话退出后刷新页面仍停留在登录页', await ev("!!document.querySelector('#auth-login-form') && !!document.querySelector('[data-action=\"auth-bypass\"]')"));

  // 6. 关闭免密白名单并保留标准密码会话供后续 UI 测试共享
  await setVal('#auth-login-user', 'admin');
  await setVal('#auth-login-pass', DEMO_PASS);
  await click('#auth-login-form button[type="submit"]', 1000);
  await waitFor('#app-shell:not(.hidden)');
  await click('#nav a[data-nav="connection"]', 700);
  await waitFor('#auth-security-form');
  await ev(`(() => {
    const cb = document.querySelector('#sec-bypass-enabled');
    cb.checked = false;
    cb.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await setVal('#sec-settings-pass', DEMO_PASS);
  await click('#auth-security-form button[type="submit"]', 800);
  assertOk('恢复关闭免密白名单并保持登录态', errors.length === 0, errors.join(' | '));

  // 7. 生成恢复码，退出后从登录页重置，再用新密码进入应用
  await click('[data-action="open-recovery-code"]');
  const recoveryCode = await saveRecoveryCode(DEMO_PASS);
  await assertRecoveryMask(recoveryCode);
  assertOk('关闭后从界面清除恢复码', await ev("!document.querySelector('#sec-recovery-code')"));
  await click('#logout-btn', 800);
  await waitFor('#auth-login-form');
  await click('[data-action="auth-start-recovery"]');
  await waitFor('#auth-recover-form');
  await click('[data-action="auth-back-to-login"]');
  await waitFor('#auth-login-form');
  await click('[data-action="auth-start-recovery"]');

  const newPassword = 'demo-recovered-1234';
  await setVal('#auth-recover-code', recoveryCode);
  await setVal('#auth-recover-pass', newPassword);
  await setVal('#auth-recover-confirm', newPassword);
  await click('#auth-recover-form button[type="submit"]');
  await waitFor('#auth-login-form');
  assertOk('恢复完成后回到登录页', await ev("document.querySelector('#app-shell').classList.contains('hidden')"));

  await setVal('#auth-login-pass', newPassword);
  await click('#auth-login-form button[type="submit"]');
  await waitFor('#app-shell:not(.hidden)');
  await waitFor('#auth-password-form');
  assertOk('新密码可登录且恢复码已消费', await ev("document.querySelector('[data-action=\"open-recovery-code\"]').textContent.trim() === '生成恢复码'"));
  await waitFor('#auth-recovery-code-form');
  assertOk('使用恢复码改密后登录会引导生成新码', await ev("document.querySelector('#auth-recovery-code-form').textContent.includes('建议生成')"));
  const replacementCode = await saveRecoveryCode(newPassword);
  await assertRecoveryMask(replacementCode);
  await ev(`(() => {
    const originalFetch = window.fetch;
    window.fetch = (input, options) => {
      if (new URL(String(input), location.href).pathname !== '/api/updates/check') return originalFetch(input, options);
      window.fetch = originalFetch;
      return new Promise((resolve) => {
        window.authTestReleaseUpdate = () => resolve(Response.json({ error: '旧会话检查结果' }, { status: 502 }));
      });
    };
  })()`);
  await click('[data-action="check-updates"]');
  assertOk('改密前有一次尚未完成的更新检查', await ev("typeof window.authTestReleaseUpdate === 'function' && document.querySelector('[data-action=check-updates]').getAttribute('aria-disabled') === 'true'"));
  await setVal('#sec-cur-pass', newPassword);
  await setVal('#sec-new-pass', DEMO_PASS);
  await setVal('#sec-new-pass2', DEMO_PASS);
  await click('#auth-password-form button[type="submit"]', 700);
  await waitFor('#auth-recovery-code-form');
  assertOk('修改密码后清除旧码并重新引导', await ev("!document.querySelector('#sec-recovery-mask') && document.querySelector('#auth-recovery-code-form').textContent.includes('建议生成')"));
  await saveRecoveryCode();
  await ev('window.authTestReleaseUpdate()');
  assertOk('改密后释放检查按钮并忽略旧会话结果', await ev("document.querySelector('[data-action=check-updates]').getAttribute('aria-disabled') === 'false' && !document.querySelector('#update-result').textContent.includes('旧会话检查结果')"));
  assertOk('保留标准密码会话供后续 UI 测试', errors.length === 0, errors.join(' | '));

  ws.close();
}

main().catch((e) => {
  console.error(e && e.stack ? e.stack : e);
  try { ws.close(); } catch { /* ignore */ }
  process.exitCode = 1;
});
