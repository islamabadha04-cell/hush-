var $ = function (id) { return document.getElementById(id); };
var ITEMS = [
  ['network', 'Block ad networks', 'Stops requests to about 48,000 known ad servers.'],
  ['privacy', 'Block trackers', 'Stops analytics and tracking servers (EasyPrivacy).'],
  ['params', 'Clean tracking links', 'Removes utm_*, fbclid, gclid and similar from addresses.'],
  ['cosmetic', 'Hide leftover ad boxes', 'Hides empty ad slots that remain on the page.'],
  ['cookies', 'Hide cookie banners', 'Hides common consent pop-ups. Some sites may need them to work.'],
  ['popups', 'Stop pop-up windows', 'Blocks windows opened without a click from you.'],
  ['youtube', 'YouTube video ads', 'Mutes, speeds through and skips ads. May break when YouTube changes.'],
  ['spotify', 'Spotify Web Player ads', 'Mutes the tab while an ad plays. May break when Spotify changes.']
];
var D = { enabled: true, network: true, privacy: true, params: true, cosmetic: true, cookies: true, popups: true, youtube: true, spotify: true };

function el(t, txt, cls) {
  var e = document.createElement(t);
  if (txt) e.textContent = txt;
  if (cls) e.className = cls;
  return e;
}

function validHost(d) {
  if (!d || d.length > 253) return false;
  if (d === 'localhost') return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(d)) {
    return d.split('.').every(function (n) { return Number(n) <= 255; });
  }
  return /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(d);
}

function showWlError(msg) {
  var m = $('wlMsg');
  if (!msg) { m.hidden = true; m.textContent = ''; return; }
  m.textContent = msg;
  m.hidden = false;
}

function buildToggles(s) {
  var box = $('toggles');
  if (box.children.length === ITEMS.length) {
    ITEMS.forEach(function (it, idx) {
      var inp = box.children[idx].querySelector('input');
      if (inp) inp.checked = !!s[it[0]];
    });
    return;
  }
  box.textContent = '';
  ITEMS.forEach(function (it) {
    var row = el('label', '', 'row');
    var t = el('span');
    t.append(el('b', it[1]), el('small', it[2]));
    var sw = el('span', '', 'sw');
    var inp = el('input');
    inp.type = 'checkbox';
    inp.checked = !!s[it[0]];
    inp.addEventListener('change', function () {
      var key = it[0], checked = inp.checked;
      chrome.storage.local.get({ settings: {} }, function (cur) {
        var next = Object.assign({}, D, cur.settings || {});
        next[key] = checked;
        chrome.storage.local.set({ settings: next });
      });
    });
    sw.append(inp, el('i'));
    row.append(t, sw);
    box.append(row);
  });
}

function render() {
  chrome.storage.local.get({ settings: {}, whitelist: [], userSelectors: {}, stats: { ads: 0, popups: 0 } }, function (r) {
    var s = Object.assign({}, D, r.settings || {});
    buildToggles(s);

    var wl = $('wlList');
    wl.textContent = '';
    (r.whitelist || []).forEach(function (d) {
      var li = el('li'), b = el('button', 'Remove');
      b.addEventListener('click', function () {
        chrome.storage.local.get({ whitelist: [] }, function (cur) {
          chrome.storage.local.set({ whitelist: (cur.whitelist || []).filter(function (x) { return x !== d; }) }, render);
        });
      });
      li.append(el('span', d), b);
      wl.append(li);
    });

    var sl = $('selList');
    sl.textContent = '';
    var us = r.userSelectors || {};
    Object.keys(us).forEach(function (h) {
      (us[h] || []).forEach(function (sel) {
        var li = el('li'), b = el('button', 'Remove');
        b.addEventListener('click', function () {
          chrome.storage.local.get({ userSelectors: {} }, function (cur) {
            var next = cur.userSelectors || {};
            if (Array.isArray(next[h])) {
              next[h] = next[h].filter(function (x) { return x !== sel; });
              if (!next[h].length) delete next[h];
            }
            chrome.storage.local.set({ userSelectors: next }, render);
          });
        });
        li.append(el('span', h + '  ' + sel), b);
        sl.append(li);
      });
    });

    var st = r.stats || { ads: 0, popups: 0 };
    $('stats').textContent = (st.ads || 0) + ' video and audio ads skipped, ' + (st.popups || 0) + ' pop-ups stopped. Network blocks are counted per page on the toolbar badge.';
  });
}

$('wlForm').addEventListener('submit', function (e) {
  e.preventDefault();
  var d = $('wl').value.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '').replace(/:\d+$/, '');
  if (!validHost(d)) {
    showWlError('Enter a valid domain such as example.com');
    return;
  }
  showWlError('');
  chrome.storage.local.get({ whitelist: [] }, function (r) {
    var list = r.whitelist || [];
    if (list.indexOf(d) === -1) list.push(d);
    chrome.storage.local.set({ whitelist: list }, function () { $('wl').value = ''; render(); });
  });
});

$('wl').addEventListener('input', function () { showWlError(''); });
$('reset').addEventListener('click', function () { chrome.storage.local.set({ stats: { ads: 0, popups: 0 } }, render); });
chrome.storage.onChanged.addListener(function (changes, area) { if (area === 'local') render(); });
render();
