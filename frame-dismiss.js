// Only relay trusted user interactions from supported Salesforce subframes.
(() => {
  if (window === window.top) return;
  let last = -Infinity;
  function relay(event) {
    if (!event.isTrusted || (event.type === 'pointerdown' && event.button !== 0)) return;
    const now = performance.now();
    if (now - last < 150) return;
    last = now;
    chrome.runtime.sendMessage({type:'SFSH_FRAME_OUTSIDE_CLICK'}).catch(() => {});
  }
  window.addEventListener('pointerdown', relay, true);
  window.addEventListener('click', relay, true);
})();
