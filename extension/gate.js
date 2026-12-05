if (!window.hush) {
  window.hush = {
    active: true,
    s: {},
    sel: {},
    host: location.hostname.replace(/^www\./, ''),
    cbs: [],
    stat: function (k) { try { chrome.runtime.sendMessage({ type: 'stat', key: k }); } catch (e) {} },
    on: function (f) { this.cbs.push(f); f(this); }
  };
  (function () {
    var D = { enabled: true, cosmetic: true, cookies: true, popups: true, beacons: true, youtube: true, youtubeShorts: true, spotify: true };
    function topHost() {
      try {
        if (location.ancestorOrigins && location.ancestorOrigins.length) {
          return new URL(location.ancestorOrigins[location.ancestorOrigins.length - 1]).hostname.replace(/^www\./, '');
        }
      } catch (e) {}
      return location.hostname.replace(/^www\./, '');
    }
    function matchHost(list, host) {
      return !!host && (list || []).some(function (d) { return host === d || host.endsWith('.' + d); });
    }
    function paused(list) {
      var frameHost = location.hostname.replace(/^www\./, '');
      var pageHost = topHost();
      return matchHost(list, frameHost) || matchHost(list, pageHost);
    }
    function apply(r) {
      var h = window.hush;
      h.s = Object.assign({}, D, r.settings || {});
      h.sel = r.userSelectors || {};
      h.active = h.s.enabled && !paused(r.whitelist);
      if (document.documentElement) {
        document.documentElement.setAttribute('data-hush-popups', h.active && h.s.popups ? 'on' : 'off');
        document.documentElement.setAttribute('data-hush-beacons', h.active && h.s.beacons ? 'on' : 'off');
        document.documentElement.setAttribute('data-hush-youtube', h.active && h.s.youtube ? 'on' : 'off');
      }
      h.cbs.forEach(function (f) { f(h); });
    }
    function read() { try { chrome.storage.local.get(['settings', 'whitelist', 'userSelectors'], apply); } catch (e) {} }
    read();
    try {
      chrome.storage.onChanged.addListener(function (changes, area) {
        if (area === 'local' && (changes.settings || changes.whitelist || changes.userSelectors)) read();
      });
    } catch (e) {}
    window.addEventListener('message', function (e) {
      if (e.source !== window || !e.data) return;
      if (e.data.__hush === 'popup') window.hush.stat('popups');
      if (e.data.__hush === 'beacon' && window.hush.active && window.hush.s.beacons) window.hush.stat('beacons');
      if (e.data.__hush === 'ytad' && window.hush.active && window.hush.s.youtube) window.hush.stat('ads');
    });
  })();
}
