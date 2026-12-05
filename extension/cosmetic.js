(function () {
  var ADS = 'ins.adsbygoogle,[id^="google_ads_iframe"],[id^="div-gpt-ad"],[data-google-query-id],[aria-label="Advertisement"],' +
    'iframe[src*="doubleclick.net"],iframe[src*="googlesyndication.com"],iframe[src*="adsystem.amazon"],.adsbox,.ad-slot,.ad-banner,#ad-banner,#ads-container,.taboola,.outbrain,[id^="taboola-"],[id^="outbrain_"]';
  var COOKIES = '#onetrust-banner-sdk,#onetrust-consent-sdk,#CybotCookiebotDialog,#CybotCookiebotDialogBodyUnderlay,#didomi-host,' +
    '.qc-cmp2-container,#cookie-law-info-bar,.cc-window.cc-banner,.fc-consent-root,#usercentrics-root,#cmpbox,#cmpbox2,.truste_overlay';
  var st = document.createElement('style');
  st.id = 'hush-style';
  var unlockSt = document.createElement('style');
  unlockSt.id = 'hush-scroll-unlock';
  unlockSt.textContent = 'html,body{overflow:auto!important;overflow-y:auto!important;position:static!important}';

  var cookieUnlockActive = false;
  var observer = null;
  var checkTimer = null;

  function put(el) {
    var p = document.head || document.documentElement;
    if (p && el.parentNode !== p) p.appendChild(el);
  }

  function validSelector(s) {
    if (!s || typeof s !== 'string' || !s.trim()) return false;
    try { document.createDocumentFragment().querySelector(s); return true; } catch (e) { return false; }
  }

  function isScrollLocked(el) {
    if (!el || typeof getComputedStyle !== 'function') return false;
    var cs = getComputedStyle(el);
    return cs.overflow === 'hidden' || cs.overflowY === 'hidden' || cs.position === 'fixed';
  }

  function checkScrollUnlock() {
    if (!cookieUnlockActive) { unlockSt.remove(); return; }
    try {
      if (!document.querySelector(COOKIES)) return;
      if (isScrollLocked(document.documentElement) || isScrollLocked(document.body)) {
        put(unlockSt);
      }
    } catch (e) {}
  }

  function scheduleUnlockCheck() {
    if (!cookieUnlockActive || checkTimer) return;
    checkTimer = setTimeout(function () {
      checkTimer = null;
      checkScrollUnlock();
    }, 250);
  }

  function startObserver() {
    if (observer || typeof MutationObserver !== 'function' || !document.documentElement) return;
    observer = new MutationObserver(scheduleUnlockCheck);
    observer.observe(document.documentElement, { childList: true, subtree: true });
    setTimeout(function () {
      if (observer) { observer.disconnect(); observer = null; }
    }, 12000);
  }

  hush.on(function (h) {
    if (!h.active) {
      cookieUnlockActive = false;
      st.remove();
      unlockSt.remove();
      if (observer) { observer.disconnect(); observer = null; }
      return;
    }
    var css = '';
    if (h.s.cosmetic) css += ADS + '{display:none!important}';
    if (h.s.cookies) css += COOKIES + '{display:none!important}';
    (h.sel[h.host] || []).forEach(function (s) {
      if (validSelector(s)) css += s + '{display:none!important}';
    });
    st.textContent = css;
    if (css) put(st); else st.remove();

    cookieUnlockActive = !!h.s.cookies;
    if (cookieUnlockActive) {
      checkScrollUnlock();
      startObserver();
    } else {
      unlockSt.remove();
    }
  });
})();
