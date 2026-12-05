(function () {
  var muted = false;
  function isAd() {
    if (/advertisement/i.test(document.title)) return true;
    return !!document.querySelector('[data-testid="context-item-info-ad-title"],[data-testid="ad-type-ad-label"]');
  }
  function send(v) { try { chrome.runtime.sendMessage({ type: 'mute', value: v }); } catch (e) {} }
  setInterval(function () {
    var ad = hush.active && hush.s.spotify && isAd();
    if (ad && !muted) { muted = true; send(true); hush.stat('ads'); }
    else if (!ad && muted) { muted = false; send(false); }
  }, 300);
  window.addEventListener('pagehide', function () {
    if (muted) { muted = false; send(false); }
  });
})();
