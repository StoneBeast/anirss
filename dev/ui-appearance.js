'use strict';

module.exports = async function checkAppearance({ APP, click, send, ev, ok, setValue, appearanceState, sleep, waitEvent }) {
  async function waitForAppearance(appearance, theme) {
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      if (await ev("document.readyState === 'complete' && !!document.querySelector('#qb-user')")) {
        const state = await appearanceState();
        if (state.appearance === appearance && state.theme === theme
          && state.active.includes(appearance === 'classic' ? 'style-classic.css' : 'style.css')) return;
      }
      await sleep(50);
    }
    throw new Error(`等待外观切换超时 ${appearance}/${theme}`);
  }

  await click('#nav a[data-nav="connection"]', 350);
  const classicButton = '[data-action="set-appearance"][data-appearance="classic"]';
  const mangaButton = '[data-action="set-appearance"][data-appearance="manga"]';
  await send('Network.setBlockedURLs', { urls: [`${APP}/style-classic.css`] });
  await click(classicButton, 400);
  const failedAppearance = await appearanceState();
  ok('加载失败会保留当前样式', failedAppearance.appearance === 'manga' && failedAppearance.active.join() === 'auth.css,style.css'
    && await ev("document.querySelector('.toast.error')?.innerText.includes('界面样式加载失败')"));
  await send('Network.setBlockedURLs', { urls: [] });
  await setValue('#qb-user', '未保存的编辑');
  await click(classicButton, 0);
  await waitForAppearance('classic', 'light');
  const classicAppearance = await appearanceState();
  ok('可在设置切换到经典浅色且表单草稿保留', classicAppearance.appearance === 'classic' && classicAppearance.background === '#f4f7fb'
    && classicAppearance.active.join() === 'auth.css,style-classic.css' && await ev("document.querySelector('#qb-user').value === '未保存的编辑'"), JSON.stringify(classicAppearance));
  ok('经典侧栏继续使用原来的图标', await ev("document.querySelectorAll('#nav .nav-icon svg').length === 7 && !document.querySelector('#nav .nav-pigment')"));
  ok('共用鉴权样式使用当前主题的边框颜色', await ev("getComputedStyle(document.querySelector('.sec-divider')).borderTopWidth === '1px'"));
  await click('#theme-toggle', 0);
  await waitForAppearance('classic', 'dark');
  const classicDark = await appearanceState();
  ok('经典版可独立切换深色', classicDark.appearance === 'classic' && classicDark.theme === 'dark' && classicDark.background === '#070b11', JSON.stringify(classicDark));
  await Promise.all([waitEvent('Page.loadEventFired'), send('Page.reload')]);
  await waitForAppearance('classic', 'dark');
  const savedAppearance = await appearanceState();
  ok('刷新后恢复经典深色并加载共用鉴权样式', savedAppearance.appearance === 'classic' && savedAppearance.theme === 'dark'
    && savedAppearance.active.join() === 'auth.css,style-classic.css' && savedAppearance.loaded.join() === 'style-classic.css', JSON.stringify(savedAppearance));
  await click(mangaButton, 0);
  await waitForAppearance('manga', 'dark');
  const mangaDark = await appearanceState();
  ok('可切回漫画且保留深色', mangaDark.appearance === 'manga' && mangaDark.theme === 'dark' && mangaDark.background === '#18132b'
    && mangaDark.active.join() === 'auth.css,style.css', JSON.stringify(mangaDark));
  ok('切回漫画时重新显示套色图标', await ev("document.querySelectorAll('#nav .nav-icon svg .nav-pigment').length >= 7"));
  await click('#theme-toggle', 0);
  await waitForAppearance('manga', 'light');
};
