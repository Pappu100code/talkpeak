// loaded in <head> so the wrong theme never flashes
(function () {
  var saved = null;
  try { saved = localStorage.getItem('tp-theme'); } catch (e) {}
  var theme = saved === 'light' || saved === 'dark'
    ? saved
    : (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.setAttribute('data-theme', theme);
})();
