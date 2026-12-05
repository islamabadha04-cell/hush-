(function () {
  if (window.__hushPicker) return;
  window.__hushPicker = true;
  var box = document.createElement('div');
  box.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;border:2px solid #2ec4ae;background:rgba(46,196,174,.2);display:none';
  var tip = document.createElement('div');
  tip.textContent = 'Hush: click the element to hide it. Press Esc to cancel.';
  tip.style.cssText = 'position:fixed;z-index:2147483647;left:50%;top:12px;transform:translateX(-50%);background:#14202e;color:#fff;padding:8px 14px;border-radius:8px;font:14px system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.35)';
  document.documentElement.append(box, tip);
  var cur = null;

  function ignore(el) {
    return !el || el.nodeType !== 1 || el === box || el === tip || el === document.documentElement || el === document.body;
  }

  function selector(el) {
    if (ignore(el)) return '';
    if (el.id) {
      var idSel = '#' + CSS.escape(el.id);
      try { if (document.querySelectorAll(idSel).length === 1) return idSel; } catch (e) {}
    }
    var parts = [];
    while (el && el.nodeType === 1 && el !== document.body && el !== document.documentElement && parts.length < 5) {
      var p = el.tagName.toLowerCase();
      var c = Array.prototype.filter.call(el.classList, function (x) { return x && !/^\d/.test(x); }).slice(0, 2);
      if (c.length) p += '.' + c.map(CSS.escape).join('.');
      else if (el.parentNode) {
        var sib = Array.prototype.filter.call(el.parentNode.children, function (x) { return x.tagName === el.tagName; });
        p += ':nth-of-type(' + (sib.indexOf(el) + 1) + ')';
      }
      parts.unshift(p);
      var s = parts.join(' > ');
      try { if (document.querySelectorAll(s).length === 1) return s; } catch (e) {}
      el = el.parentElement;
    }
    return parts.join(' > ');
  }

  function move(e) {
    if (ignore(e.target)) { cur = null; box.style.display = 'none'; return; }
    cur = e.target;
    var r = cur.getBoundingClientRect();
    box.style.display = 'block';
    box.style.left = r.left + 'px';
    box.style.top = r.top + 'px';
    box.style.width = r.width + 'px';
    box.style.height = r.height + 'px';
  }

  function done() {
    document.removeEventListener('mousemove', move, true);
    document.removeEventListener('click', click, true);
    document.removeEventListener('keydown', key, true);
    box.remove();
    tip.remove();
    window.__hushPicker = false;
  }

  function click(e) {
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    try {
      var target = !ignore(cur) ? cur : (!ignore(e.target) ? e.target : null);
      var s = selector(target);
      if (s) {
        try {
          if (document.querySelectorAll(s).length > 0) {
            var host = location.hostname.replace(/^www\./, '');
            chrome.storage.local.get({ userSelectors: {} }, function (r) {
              var u = r.userSelectors || {};
              var list = u[host] = u[host] || [];
              if (list.indexOf(s) === -1) list.push(s);
              chrome.storage.local.set({ userSelectors: u });
            });
          }
        } catch (err) {}
      }
    } finally {
      done();
    }
  }

  function key(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      done();
    }
  }

  document.addEventListener('mousemove', move, true);
  document.addEventListener('click', click, true);
  document.addEventListener('keydown', key, true);
})();
