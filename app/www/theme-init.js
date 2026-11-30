(function () {
  try {
    const saved = localStorage.getItem('anirss-theme') || localStorage.getItem('qbrss-theme');
    const theme = saved === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'light' ? '#fff4e7' : '#18132b');
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'light');
  }
})();
