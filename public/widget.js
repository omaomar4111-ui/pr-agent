// Floating button that opens the store's chat page. Usage: <script src=".../widget.js" data-store="STORE_SLUG" async></script>
(function () {
  var script = document.currentScript;
  var store = script && script.getAttribute('data-store');
  if (!store || !/^[A-Za-z0-9_-]{1,80}$/.test(store)) return;
  var link = document.createElement('a');
  link.href = new URL('/c/' + store, script.src).href;
  link.target = '_blank';
  link.rel = 'noopener';
  link.textContent = 'كلمنا';
  link.style.cssText = 'position:fixed;bottom:24px;left:24px;padding:14px 22px;border-radius:6px;background:#1d3fb8;color:#fff;font:600 16px/1.2 system-ui,sans-serif;text-decoration:none;z-index:999999;';
  document.body.appendChild(link);
})();
