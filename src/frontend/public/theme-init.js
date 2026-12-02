// Applied before first paint so a dark-theme user never sees a white flash.
// Must stay in sync with readStoredTheme/applyTheme in pages/Settings.tsx.
// Kept as a classic external script (not a module, no bundler) for `script-src 'self'` CSP.
(function () {
  var stored = 'system';
  try {
    var v = localStorage.getItem('theme');
    if (v === 'light' || v === 'dark' || v === 'system') stored = v;
  } catch (e) {}
  var dark =
    stored === 'dark' ||
    (stored === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
})();
