(function () {
  var open = window.open;
  window.open = function () {
    var root = document.documentElement;
    var on = !root || root.getAttribute('data-hush-popups') !== 'off';
    var gesture = navigator.userActivation && navigator.userActivation.isActive;
    if (on && !gesture) { try { window.postMessage({ __hush: 'popup' }, '*'); } catch (e) {} return null; }
    return open.apply(this, arguments);
  };
})();
