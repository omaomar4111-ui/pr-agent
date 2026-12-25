// Floating button that opens the store's chat page. Usage: <script src=".../widget.js" data-store="STORE_SLUG" async></script>
(function () {
  var script = document.currentScript;
  var store = script && script.getAttribute('data-store');
  if (!store || !/^[A-Za-z0-9_-]{1,80}$/.test(store)) return;
  var link = document.createElement('a');
  link.href = new URL('/c/' + store, script.src).href;
  link.target = '_blank';
  link.rel = 'noopener';
  link.setAttribute('aria-label', 'كلمنا');
  link.textContent = '💬';
  link.style.cssText = 'position:fixed;bottom:24px;left:24px;width:56px;height:56px;border-radius:50%;background:#7c3aed;color:#fff;display:flex;align-items:center;justify-content:center;font-size:24px;text-decoration:none;box-shadow:0 8px 24px rgba(139,92,246,0.5);z-index:999999;';
  document.body.appendChild(link);
})();
