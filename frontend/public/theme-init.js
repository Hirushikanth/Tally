// Apply the saved/OS theme before first paint to avoid a theme flash.
// Kept as an external same-origin script so the CSP can forbid inline scripts.
(function () {
  var colors = { light: '#fcf6ee', dark: '#0a0f14' };
  function apply(theme) {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (!meta && document.head) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'theme-color');
      document.head.appendChild(meta);
    }
    if (meta) meta.setAttribute('content', colors[theme]);
  }
  try {
    var stored = window.localStorage.getItem('tally-theme');
    // "system", no stored choice, and invalid values all follow the OS.
    var theme =
      stored === 'light' || stored === 'dark'
        ? stored
        : window.matchMedia &&
            window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light';
    apply(theme);
  } catch {
    apply('light');
  }
})();
