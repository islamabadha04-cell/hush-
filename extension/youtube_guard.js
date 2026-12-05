(function () {
  if (window.__hushYtGuard) return;
  window.__hushYtGuard = true;

  var AD_KEYS = { adPlacements: true, playerAds: true, adSlots: true };
  var SKIP_KEYS = {
    streamingData: true, formats: true, adaptiveFormats: true,
    captions: true, storyboards: true, thumbnails: true, videoDetails: true
  };
  var lastNotify = 0;

  function enabled() {
    var root = document.documentElement;
    return !root || root.getAttribute('data-hush-youtube') !== 'off';
  }

  function notifyAd() {
    var now = Date.now();
    if (now - lastNotify < 800) return;
    lastNotify = now;
    try { window.postMessage({ __hush: 'ytad' }, '*'); } catch (e) {}
  }

  function hasContent(v) {
    if (Array.isArray(v)) return v.length > 0;
    return !!(v && typeof v === 'object' && Object.keys(v).length > 0);
  }

  function prune(node, depth, seen) {
    if (!node || typeof node !== 'object' || depth > 8) return false;
    if (seen.has(node)) return false;
    seen.add(node);
    var stripped = false;
    if (Array.isArray(node)) {
      for (var i = 0; i < node.length; i++) {
        if (prune(node[i], depth + 1, seen)) stripped = true;
      }
      return stripped;
    }
    var keys = Object.keys(node);
    for (var j = 0; j < keys.length; j++) {
      var k = keys[j];
      if (AD_KEYS[k]) {
        if (hasContent(node[k])) stripped = true;
        delete node[k];
      } else if (!SKIP_KEYS[k]) {
        if (prune(node[k], depth + 1, seen)) stripped = true;
      }
    }
    return stripped;
  }

  function clean(obj) {
    if (!enabled() || !obj || typeof obj !== 'object') return obj;
    if (prune(obj, 0, new WeakSet())) notifyAd();
    return obj;
  }

  // 1. Hook initial inline player response global variable
  var currentPlayerResp = window.ytInitialPlayerResponse;
  if (currentPlayerResp && typeof currentPlayerResp === 'object') clean(currentPlayerResp);
  try {
    Object.defineProperty(window, 'ytInitialPlayerResponse', {
      configurable: true,
      enumerable: true,
      get: function () { return currentPlayerResp; },
      set: function (val) {
        currentPlayerResp = clean(val);
      }
    });
  } catch (e) {}

  // 2. Hook JSON.parse for SPA payloads and XHR text JSON responses
  var origParse = window.JSON.parse;
  window.JSON.parse = function (text) {
    var res = origParse.apply(this, arguments);
    if (enabled() && typeof text === 'string' &&
      (text.indexOf('adPlacements') !== -1 || text.indexOf('playerAds') !== -1 || text.indexOf('adSlots') !== -1)) {
      clean(res);
    }
    return res;
  };

  // 3. Hook fetch Response.prototype.json for /youtubei/v1/player calls
  if (window.Response && window.Response.prototype && window.Response.prototype.json) {
    var origJson = window.Response.prototype.json;
    window.Response.prototype.json = function () {
      return origJson.apply(this, arguments).then(function (data) {
        return clean(data);
      });
    };
  }

  // 4. Hook XMLHttpRequest response when responseType === 'json'
  if (window.XMLHttpRequest && window.XMLHttpRequest.prototype) {
    var desc = Object.getOwnPropertyDescriptor(window.XMLHttpRequest.prototype, 'response');
    if (desc && desc.get && desc.configurable) {
      var cleanedXhr = new WeakSet();
      Object.defineProperty(window.XMLHttpRequest.prototype, 'response', {
        configurable: true,
        enumerable: desc.enumerable,
        get: function () {
          var val = desc.get.call(this);
          if (enabled() && this.responseType === 'json' && val && typeof val === 'object' && !cleanedXhr.has(val)) {
            cleanedXhr.add(val);
            clean(val);
          }
          return val;
        }
      });
    }
  }
})();
