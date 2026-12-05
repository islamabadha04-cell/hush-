(function () {
  var ADS = 'ins.adsbygoogle,[id^="google_ads_iframe"],[id^="div-gpt-ad"],[data-google-query-id],[aria-label="Advertisement"],' +
    'iframe[src*="doubleclick.net"],iframe[src*="googlesyndication.com"],iframe[src*="adsystem.amazon"],.adsbox,.ad-slot,.ad-banner,#ad-banner,#ads-container,.taboola,.outbrain,[id^="taboola-"],[id^="outbrain_"]';
  var COOKIES = '#onetrust-banner-sdk,#onetrust-consent-sdk,#CybotCookiebotDialog,#CybotCookiebotDialogBodyUnderlay,#didomi-host,' +
    '.qc-cmp2-container,#cookie-law-info-bar,.cc-window.cc-banner,.fc-consent-root,#usercentrics-root,#cmpbox,#cmpbox2,.truste_overlay';
  var st = document.createElement('style');
  st.id = 'hush-style';
  function put() {
    var p = document.head || document.documentElement;
    if (p && st.parentNode !== p) p.appendChild(st);
  }
  function validSelector(s) {
    if (!s || typeof s !== 'string' || !s.trim()) return false;
    try { document.createDocumentFragment().querySelector(s); return true; } catch (e) { return false; }
  }
  hush.on(function (h) {
    if (!h.active) { st.remove(); return; }
    var css = '';
    if (h.s.cosmetic) css += ADS + '{display:none!important}';
    if (h.s.cookies) css += COOKIES + '{display:none!important}';
    (h.sel[h.host] || []).forEach(function (s) {
      if (validSelector(s)) css += s + '{display:none!important}';
    });
    st.textContent = css;
    if (css) put(); else st.remove();
  });
})();
