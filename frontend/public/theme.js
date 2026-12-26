// Runs before the first paint so the page never flashes in the wrong theme. A file, because the security policy forbids inline scripts.
(function () {
  var saved = localStorage.getItem('teamflow-theme');
  var dark = saved === 'dark' || (saved !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
})();
