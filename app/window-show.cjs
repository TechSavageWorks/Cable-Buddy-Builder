'use strict';
// Shows the main window only once Chromium has drawn it. On a busy PC the process that draws windows can take half a
// minute to start, and a window shown before then is an empty gray box. If the window has still not drawn fallbackMs
// after the page loaded, it is shown anyway, so the app never stays invisible. A window that was maximized last time is
// maximized as it appears, because Electron's maximize() shows a hidden window at once.
const SHOW_FALLBACK_MS = 10000;

function revealWhenDrawn(win, { maximized = false, fallbackMs = SHOW_FALLBACK_MS, onDrawn = () => {} } = {}) {
  let timer = null;
  const reveal = () => {
    clearTimeout(timer);
    timer = null;
    if (win.isDestroyed() || win.isVisible()) return;
    if (maximized) win.maximize(); else win.show();
    win.focus();
  };
  win.once('ready-to-show', () => { onDrawn(); reveal(); });
  win.webContents.on('did-finish-load', () => {
    if (win.isDestroyed() || win.isVisible() || timer) return;
    timer = setTimeout(reveal, fallbackMs);
  });
  win.once('closed', () => clearTimeout(timer));
  return reveal;
}

module.exports = { revealWhenDrawn, SHOW_FALLBACK_MS };
