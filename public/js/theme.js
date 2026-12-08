// Runs before first paint (classic script, CSP-safe) so a saved theme doesn't flash.
(function () {
  try {
    var t = localStorage.getItem('ppc:theme');
    if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t === 'light' ? 'paper' : 'dark';
  } catch (e) { /* storage blocked: follow the system */ }
})();
