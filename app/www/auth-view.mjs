import { esc, icon } from './ui.mjs';

export function authGateHTML(auth) {
  const theme = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  const themeIcon = icon(theme === 'light' ? 'moon' : 'sun', 17);
  const themeLabel = theme === 'light' ? '切换到深色主题' : '切换到浅色主题';

  if (auth.corrupt) {
    return `
      <div class="auth-card card">
        <div class="auth-head">
          <div class="auth-brand">
            <img class="brand-mark" src="favicon.png" width="42" height="42" alt="">
            <div>
              <strong>AniRSS · 追番台</strong>
              <small>鉴权状态需要恢复</small>
            </div>
          </div>
          <button class="icon-btn theme-toggle" type="button" data-action="toggle-theme" title="${themeLabel}" aria-label="${themeLabel}">${themeIcon}</button>
        </div>
        <div class="card-body">
          <div class="notice red">${icon('alert')}<div>${esc(auth.error || '管理员鉴权状态损坏，已拒绝降级为匿名访问。')}</div></div>
          <p class="auth-hint">请停服后在宿主机或容器内执行以下命令重新设定管理员密码，所有追番、补番与媒体库数据都会完整保留：</p>
          <pre class="auth-cmd">node app/server/index.js --reset-auth</pre>
        </div>
      </div>`;
  }

  if (!auth.initialized) {
    return `
      <div class="auth-card card">
        <div class="auth-head">
          <div class="auth-brand">
            <img class="brand-mark" src="favicon.png" width="42" height="42" alt="">
            <div>
              <strong>AniRSS · 追番台</strong>
              <small>首次部署 · 设置管理员密码</small>
            </div>
          </div>
          <button class="icon-btn theme-toggle" type="button" data-action="toggle-theme" title="${themeLabel}" aria-label="${themeLabel}">${themeIcon}</button>
        </div>
        <div class="card-body">
          <p class="auth-hint">首次使用请先设置管理员账号与密码（至少 8 位）。如为旧版本升级，原有追番与配置会完整保留。</p>
          ${auth.error ? `<div class="notice red auth-error">${icon('alert')}<div>${esc(auth.error)}</div></div>` : ''}
          <form id="auth-setup-form" class="form" autocomplete="off">
            <div class="field">
              <label class="field-label" for="auth-setup-user">管理员用户名</label>
              <input class="input" id="auth-setup-user" value="${esc(auth.username || 'admin')}" maxlength="64" required autocomplete="username">
            </div>
            <div class="field">
              <label class="field-label" for="auth-setup-pass">管理员密码 <span class="tip">至少 8 位</span></label>
              <input class="input" id="auth-setup-pass" type="password" minlength="8" maxlength="256" required autocomplete="new-password" placeholder="请输入至少 8 位密码">
            </div>
            <div class="field">
              <label class="field-label" for="auth-setup-confirm">确认密码</label>
              <input class="input" id="auth-setup-confirm" type="password" minlength="8" maxlength="256" required autocomplete="new-password" placeholder="请再次输入密码">
            </div>
            <label class="check"><input type="checkbox" id="auth-setup-remember" checked><span><strong>记住此设备（30 天）</strong><span class="check-hint">重启容器或升级版本后保持登录</span></span></label>
            <button class="btn btn-primary auth-submit" type="submit">${icon('shield')}完成设置并进入</button>
          </form>
        </div>
      </div>`;
  }

  return `
    <div class="auth-card card">
      <div class="auth-head">
        <div class="auth-brand">
          <img class="brand-mark" src="favicon.png" width="42" height="42" alt="">
          <div>
            <strong>AniRSS · 追番台</strong>
            <small>${auth.recovering ? '使用恢复码重置密码' : '请登录以继续'}</small>
          </div>
        </div>
        <button class="icon-btn theme-toggle" type="button" data-action="toggle-theme" title="${themeLabel}" aria-label="${themeLabel}">${themeIcon}</button>
      </div>
      <div class="card-body">
        ${auth.error ? `<div class="notice red auth-error">${icon('alert')}<div>${esc(auth.error)}</div></div>` : ''}
        ${auth.recovering ? `
          <form id="auth-recover-form" class="form" autocomplete="off">
            <p class="auth-hint">使用之前保存的一次性恢复码设置新密码。成功后需要重新登录。</p>
            <div class="notice red auth-error hidden" id="auth-recover-error" role="alert"></div>
            <div class="field">
              <label class="field-label" for="auth-recover-code">恢复码</label>
              <input class="input mono" id="auth-recover-code" type="password" maxlength="64" required autocomplete="off" spellcheck="false">
            </div>
            <div class="field">
              <label class="field-label" for="auth-recover-pass">新密码 <span class="tip">至少 8 位</span></label>
              <input class="input" id="auth-recover-pass" type="password" minlength="8" maxlength="256" required autocomplete="new-password">
            </div>
            <div class="field">
              <label class="field-label" for="auth-recover-confirm">确认新密码</label>
              <input class="input" id="auth-recover-confirm" type="password" minlength="8" maxlength="256" required autocomplete="new-password">
            </div>
            <button class="btn btn-primary auth-submit" type="submit">${icon('shield')}重置密码</button>
          </form>
          <button class="btn btn-ghost btn-sm auth-recover-link" type="button" data-action="auth-back-to-login">返回登录</button>
          <p class="auth-footnote">没有恢复码时，可在 Docker 容器终端执行 <code>anirss reset-password</code>，或停服后运行 <code>node app/server/index.js --reset-auth</code>。</p>
        ` : `
          <form id="auth-login-form" class="form" autocomplete="on">
          <div class="field">
            <label class="field-label" for="auth-login-user">用户名</label>
            <input class="input" id="auth-login-user" value="${esc(auth.username || 'admin')}" maxlength="64" required autocomplete="username">
          </div>
          <div class="field">
            <label class="field-label" for="auth-login-pass">密码</label>
            <input class="input" id="auth-login-pass" type="password" maxlength="256" required autocomplete="current-password" placeholder="请输入管理员密码">
          </div>
          <label class="check"><input type="checkbox" id="auth-login-remember" checked><span><strong>记住此设备（30 天）</strong><span class="check-hint">重启服务或升级后自动保持登录</span></span></label>
          <button class="btn btn-primary auth-submit" type="submit">${icon('shield')}登录</button>
          ${auth.bypassEligible ? `<button class="btn auth-submit" type="button" data-action="auth-bypass">${icon('zap')}使用当前网络免密进入</button>` : ''}
        </form>
        <button class="btn btn-ghost btn-sm auth-recover-link" type="button" data-action="auth-start-recovery">忘记密码？</button>`}
      </div>
    </div>`;
}

export function recoveryCodeModalHTML({ hasRecoveryCode, recoveryCode, prompted, skipPassword, error } = {}) {
  const title = recoveryCode ? '保存一次性恢复码' : hasRecoveryCode ? '重新生成恢复码' : '生成恢复码';
  return `
    <div class="modal-backdrop" data-backdrop="modal">
      <div class="modal sm" role="dialog" aria-modal="true" aria-labelledby="recovery-modal-title">
        <div class="modal-head">
          <h2 class="modal-title" id="recovery-modal-title">${title}</h2>
          <button class="icon-btn modal-close" type="button" data-action="close-modal" aria-label="关闭">${icon('x')}</button>
        </div>
        ${recoveryCode ? `
          <div class="modal-body form">
            <p class="auth-hint">恢复码仅在此处显示。请保存到密码管理器或其他安全位置。</p>
            <div class="field">
              <label class="field-label" for="sec-recovery-code">一次性恢复码</label>
              <input class="input mono" id="sec-recovery-code" value="${esc(recoveryCode)}" readonly autocomplete="off" spellcheck="false">
            </div>
          </div>
          <div class="modal-foot">
            <button class="btn" type="button" data-action="copy" data-copy="${esc(recoveryCode)}">复制恢复码</button>
            <button class="btn btn-primary" type="button" data-action="close-modal">已保存</button>
          </div>
        ` : `
          <form id="auth-recovery-code-form" autocomplete="off">
            <div class="modal-body form">
              ${prompted ? '<p class="auth-hint">密码已设置。建议生成并保存一次性恢复码，以便忘记密码时重置。</p>' : ''}
              ${hasRecoveryCode ? '<p class="auth-hint">生成新的恢复码后，旧码立即失效。</p>' : ''}
              ${error ? `<p class="auth-hint" role="alert">${esc(error)}</p>` : ''}
              ${skipPassword ? '' : `<div class="field">
                <label class="field-label" for="sec-recovery-pass">当前密码</label>
                <input class="input" id="sec-recovery-pass" type="password" maxlength="256" required autocomplete="current-password">
              </div>`}
            </div>
            <div class="modal-foot">
              <button class="btn" type="button" data-action="close-modal">${prompted ? '稍后设置' : '取消'}</button>
              <button class="btn btn-primary" type="submit">${title}</button>
            </div>
          </form>
        `}
      </div>
    </div>`;
}

export function recoveryCodeSectionHTML(sec) {
  return `
    <section id="sec-recovery" aria-labelledby="sec-recovery-title">
      <h3 class="section-subhead" id="sec-recovery-title">一次性恢复码</h3>
      ${sec.recoveryCodeMask ? `<p class="auth-hint">当前生效的恢复码 <code class="mono" id="sec-recovery-mask">${esc(sec.recoveryCodeMask)}</code></p>` : ''}
      <p class="auth-hint">${sec.hasRecoveryCode
        ? '忘记密码时可在登录页使用一次。'
        : '尚未生成恢复码。生成后可在忘记密码时使用。'}</p>
      ${sec.hasRecoveryCode && !sec.recoveryCodeMask ? '<p class="auth-hint">重新生成后，这里会显示恢复码的首尾四位。</p>' : ''}
      <button class="btn" type="button" data-action="open-recovery-code">${icon('shield')}${sec.hasRecoveryCode ? '重新生成恢复码' : '生成恢复码'}</button>
    </section>`;
}

export function securityCardHTML(auth) {
  const sec = auth.security;
  if (!sec) {
    return `
      <div class="card conn-card">
        <div class="card-head"><h2 class="card-title">安全与访问控制</h2></div>
        <div class="card-body">
          ${auth.securityError
            ? `<p role="alert">${esc(auth.securityError)}</p><button class="btn" type="button" data-action="reload-auth-security">重新加载</button>`
            : '<p class="field-hint" role="status">正在读取安全设置…</p>'}
        </div>
      </div>`;
  }
  const allowText = (sec.bypass && sec.bypass.allowlist ? sec.bypass.allowlist : []).join('\n');
  const proxyText = (sec.trustedProxies || []).join('\n');
  const envProxies = (sec.envTrustedProxies || []).join(', ');
  const sessionLabel = auth.sessionType === 'bypass' ? '白名单免密会话' : '密码会话';

  return `
    <div class="card conn-card">
      <div class="card-head">
        <div>
          <div class="card-title">安全与访问控制</div>
          <div class="card-sub">管理密码、恢复码、设备会话及访问规则</div>
        </div>
        <span class="status-pill" style="height:28px;font-size:10.5px">
          <span class="dot green"></span>${esc(sec.username || 'admin')} · ${sessionLabel}
        </span>
      </div>
      <div class="card-body">
        <div class="kv" style="margin-bottom:16px">
          <div class="kv-row"><span>当前识别到的客户端 IP</span><span class="mono">${esc(sec.currentClientIp || '—')}${sec.viaTrustedProxy ? '（经可信反代）' : ''}</span></div>
          <div class="kv-row"><span>活跃设备会话数</span><span>${Number(sec.activeSessions) || 1}</span></div>
          ${envProxies ? `<div class="kv-row"><span>环境变量可信反代</span><span class="mono">${esc(envProxies)}</span></div>` : ''}
        </div>

        <form id="auth-password-form" class="form" autocomplete="off">
          <div class="section-subhead">修改管理员密码</div>
          <div class="form-grid">
            <div class="field">
              <label class="field-label" for="sec-user">用户名</label>
              <input class="input" id="sec-user" value="${esc(sec.username || 'admin')}" maxlength="64" autocomplete="username">
            </div>
            <div class="field">
              <label class="field-label" for="sec-cur-pass">当前密码</label>
              <input class="input" id="sec-cur-pass" type="password" maxlength="256" required autocomplete="current-password" placeholder="验证当前密码">
            </div>
            <div class="field">
              <label class="field-label" for="sec-new-pass">新密码 <span class="tip">至少 8 位</span></label>
              <input class="input" id="sec-new-pass" type="password" minlength="8" maxlength="256" required autocomplete="new-password" placeholder="输入新密码">
            </div>
            <div class="field">
              <label class="field-label" for="sec-new-pass2">确认新密码</label>
              <input class="input" id="sec-new-pass2" type="password" minlength="8" maxlength="256" required autocomplete="new-password" placeholder="再次输入新密码">
            </div>
          </div>
          <div class="btn-row" style="margin-top:2px">
            <button class="btn btn-primary" type="submit">${icon('check')}修改密码</button>
            <button class="btn" type="button" data-action="logout">${icon('power')}退出当前设备</button>
            <button class="btn btn-danger" type="button" data-action="logout-all">${icon('shield')}注销全部设备</button>
          </div>
        </form>

        <hr class="sec-divider">

        ${recoveryCodeSectionHTML(sec)}

        <hr class="sec-divider">

        <form id="auth-security-form" class="form" autocomplete="off">
          <div class="section-subhead">免密白名单与可信反向代理</div>
          <label class="check">
            <input type="checkbox" id="sec-bypass-enabled" ${sec.bypass && sec.bypass.enabled ? 'checked' : ''}>
            <span><strong>启用指定 IP / 网段免密登录</strong><span class="check-hint">默认关闭；命中白名单的来源可自动免密进入，但修改密码和安全设置仍需验证当前密码</span></span>
          </label>
          <div class="form-grid" style="margin-top:12px">
            <div class="field full">
              <label class="field-label" for="sec-bypass-list">
                免密白名单 <span class="tip">每行或逗号分隔，支持单 IP 与 CIDR</span>
              </label>
              <textarea class="textarea mono" id="sec-bypass-list" rows="3" placeholder="127.0.0.1&#10;192.168.1.0/24&#10;100.64.0.0/10" spellcheck="false">${esc(allowText)}</textarea>
              ${sec.currentClientIp && sec.currentClientIp !== 'unix' ? `<div style="margin-top:6px"><button class="btn btn-sm btn-ghost" type="button" data-action="append-current-ip" data-ip="${esc(sec.currentClientIp)}">${icon('plus')}填入当前 IP（${esc(sec.currentClientIp)}）</button></div>` : ''}
            </div>
            <div class="field full">
              <label class="field-label" for="sec-trusted-proxies">
                可信反向代理 IP / CIDR <span class="tip">仅信任这些来源传入的 X-Forwarded-* 头</span>
              </label>
              <textarea class="textarea mono" id="sec-trusted-proxies" rows="2" placeholder="127.0.0.1&#10;172.18.0.2" spellcheck="false">${esc(proxyText)}</textarea>
            </div>
            <div class="field full">
              <label class="field-label" for="sec-settings-pass">当前密码确认 <span class="tip">保存安全设置前必填</span></label>
              <input class="input" id="sec-settings-pass" type="password" maxlength="256" required autocomplete="current-password" placeholder="输入当前管理员密码以保存">
            </div>
          </div>
          <div class="notice amber" style="margin-top:4px">${icon('alert')}<div>切勿将反向代理服务器 IP 或整个 Docker 网桥（如 <code>172.17.0.0/16</code>）加入免密白名单，否则经反代转发的公网访问可能被误判为白名单放行。</div></div>
          <div class="btn-row" style="margin-top:6px">
            <button class="btn btn-primary" type="submit">${icon('check')}保存安全设置</button>
          </div>
        </form>
      </div>
    </div>`;
}
