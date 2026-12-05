(function () {
  var st = document.createElement('style');
  st.textContent = '#player-ads,#masthead-ad,.ytp-ad-overlay-container,.ytp-ad-text-overlay,ytd-ad-slot-renderer,ytd-in-feed-ad-layout-renderer,' +
    'ytd-banner-promo-renderer,ytd-promoted-sparkles-web-renderer,ytd-display-ad-renderer,ytd-companion-slot-renderer,ytd-statement-banner-renderer{display:none!important}';

  var shortsSt = document.createElement('style');
  shortsSt.textContent = 'ytd-rich-shelf-renderer[is-shorts],ytd-reel-shelf-renderer,ytd-mini-guide-entry-renderer:has(a[title="Shorts"]),' +
    'ytd-guide-entry-renderer:has(a[title="Shorts"]),yt-tab-shape[tab-title="Shorts"],.ytp-ce-element,.ytp-endscreen-content{display:none!important}';

  var SKIP_SEL = '.ytp-skip-ad-button,.ytp-ad-skip-button,.ytp-ad-skip-button-modern,.ytp-ad-skip-button-container button,.ytp-ad-skip-button-slot button,.ytp-ad-player-overlay-layout__skip-or-preview-container button,[class*="skip-ad-button"]';
  var inAd = false, saved = null;

  function on() { return hush.active && hush.s.youtube; }
  function shortsOn() { return hush.active && hush.s.youtubeShorts; }

  hush.on(function () {
    var p = document.head || document.documentElement;
    if (on() && p) p.appendChild(st); else st.remove();
    if (shortsOn() && p) p.appendChild(shortsSt); else shortsSt.remove();
  });

  function video(player) {
    return (player && (player.querySelector('video.html5-main-video') || player.querySelector('video'))) ||
      document.querySelector('video.html5-main-video') || document.querySelector('video');
  }

  function restore(player) {
    var v = video(player);
    if (v && saved) { v.muted = saved.m; v.playbackRate = saved.r; }
    inAd = false; saved = null;
  }

  function triggerSkip(btn) {
    if (!btn) return;
    if (typeof btn.getBoundingClientRect === 'function') {
      var r = btn.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
    }
    ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach(function (ev) {
      try { btn.dispatchEvent(new MouseEvent(ev, { bubbles: true, cancelable: true })); } catch (e) {}
    });
    try { btn.click(); } catch (e) {}
  }

  setInterval(function () {
    var p = document.querySelector('.html5-video-player');
    if (!on()) { if (inAd) restore(p); return; }
    var v = video(p);
    var ad = p && (p.classList.contains('ad-showing') || p.classList.contains('ad-interrupting'));
    if (ad && v) {
      if (!inAd) { inAd = true; saved = { m: v.muted, r: v.playbackRate }; hush.stat('ads'); }
      v.muted = true;
      try { v.playbackRate = 16; } catch (e) {}
      if (isFinite(v.duration) && v.duration > 0 && v.currentTime < v.duration - 0.05) {
        try { v.currentTime = v.duration; } catch (e) {}
      }
      p.querySelectorAll(SKIP_SEL).forEach(triggerSkip);
    } else if (inAd) {
      restore(p);
    }
  }, 200);
})();
