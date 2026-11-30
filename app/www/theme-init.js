(function () {
  const root = document.documentElement;
  const meta = document.querySelector('meta[name="theme-color"]');
  const appearanceKey = 'anirss-appearance';
  const appearances = {
    manga: { file: 'style.css', light: '#fff4e7', dark: '#18132b' },
    classic: { file: 'style-classic.css', light: '#f4f7fb', dark: '#070b11' },
  };

  try {
    const saved = localStorage.getItem('anirss-theme') || localStorage.getItem('qbrss-theme');
    root.dataset.theme = saved === 'dark' ? 'dark' : 'light';
    root.dataset.appearance = localStorage.getItem(appearanceKey) === 'classic' ? 'classic' : 'manga';
  } catch { /* 浏览器禁用本地存储时使用页面的默认设置 */ }

  function syncThemeColor() {
    const { appearance, theme } = root.dataset;
    if (meta) meta.content = appearances[appearance][theme];
  }

  document.getElementById('app-stylesheet').href = appearances[root.dataset.appearance].file;
  syncThemeColor();

  let switching;
  function setAppearance(appearance) {
    if (!Object.hasOwn(appearances, appearance) || appearance === root.dataset.appearance) return;
    if (switching) return switching;
    const current = document.getElementById('app-stylesheet');
    const next = document.createElement('link');
    next.rel = 'stylesheet';
    next.media = 'not all';
    next.href = appearances[appearance].file;
    switching = new Promise((resolve, reject) => {
      next.onload = () => {
        next.onload = next.onerror = null;
        current.remove();
        next.id = 'app-stylesheet';
        next.removeAttribute('media');
        root.dataset.appearance = appearance;
        syncThemeColor();
        try { localStorage.setItem(appearanceKey, appearance); } catch { /* 当前页面仍然可以切换 */ }
        resolve();
      };
      next.onerror = () => {
        next.onload = next.onerror = null;
        next.remove();
        reject(new Error('界面样式加载失败，请重试。'));
      };
      current.after(next);
    }).finally(() => { switching = null; });
    return switching;
  }

  window.anirssAppearance = { setAppearance, syncThemeColor };
})();
