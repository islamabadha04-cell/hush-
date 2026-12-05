(function () {
  var open = window.open;
  window.open = function () {
    var root = document.documentElement;
    var on = !root || root.getAttribute('data-hush-popups') !== 'off';
    var gesture = navigator.userActivation && navigator.userActivation.isActive;
    if (on && !gesture) { try { window.postMessage({ __hush: 'popup' }, '*'); } catch (e) {} return null; }
    return open.apply(this, arguments);
  };

  function baseDomain(host) {
    var parts = String(host || '').toLowerCase().split('.');
    if (parts.length >= 3 && /^(co|com|org|net|gov|edu|ac)$/.test(parts[parts.length - 2]) && parts[parts.length - 1].length === 2) {
      return parts.slice(-3).join('.');
    }
    return parts.slice(-2).join('.');
  }

  if (navigator.sendBeacon) {
    var origBeacon = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = function (url) {
      var root = document.documentElement;
      var beaconsOn = !root || root.getAttribute('data-hush-beacons') !== 'off';
      if (beaconsOn && url) {
        try {
          var target = new URL(String(url), location.href);
          if (/^https?:$/.test(target.protocol) && baseDomain(target.hostname) !== baseDomain(location.hostname)) {
            try { window.postMessage({ __hush: 'beacon' }, '*'); } catch (e) {}
            return true;
          }
        } catch (e) {}
      }
      return origBeacon.apply(navigator, arguments);
    };
  }
})();
