// Apply the saved/OS theme before first paint to avoid a theme flash.
// Kept as an external same-origin script so the CSP can forbid inline scripts.
(function () {
  try {
    var stored = window.localStorage.getItem('tally-theme');
    var theme =
      stored === 'light' || stored === 'dark'
        ? stored
        : window.matchMedia &&
            window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light';
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
  } catch {
    document.documentElement.dataset.theme = 'light';
    document.documentElement.style.colorScheme = 'light';
  }
})();
