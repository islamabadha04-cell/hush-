var $ = function (id) { return document.getElementById(id); };
var ITEMS = [
  ['network', 'Block ad networks', 'Stops requests to about 48,000 known ad servers.'],
  ['privacy', 'Block trackers', 'Stops analytics and tracking servers (EasyPrivacy).'],
  ['params', 'Clean tracking links', 'Removes utm_*, fbclid, gclid, si, share_id and similar from addresses.'],
  ['cosmetic', 'Hide leftover ad boxes', 'Hides empty ad slots that remain on the page.'],
  ['cookies', 'Hide cookie banners', 'Hides common consent pop-ups and unlocks frozen page scrolling.'],
  ['popups', 'Stop pop-up windows', 'Blocks windows opened without a click from you.'],
  ['beacons', 'Block third-party tracking pings', 'Stops cross-site navigator.sendBeacon background tracking.'],
  ['youtube', 'YouTube video ads', 'Stops ad payloads before playback and skips residual ads.'],
  ['youtubeShorts', 'Hide YouTube Shorts & end cards', 'Removes Shorts shelves, Shorts nav links, and video end-screen overlays.'],
  ['spotify', 'Spotify Web Player ads', 'Mutes the tab while an ad plays. May break when Spotify changes.']
];
var D = {
  enabled: true, network: true, privacy: true, params: true,
  cosmetic: true, cookies: true, popups: true, beacons: true,
  youtube: true, youtubeShorts: true, spotify: true
};
var EMPTY_STATS = { ads: 0, popups: 0, beacons: 0, networkAds: 0, networkTrackers: 0 };

function el(t, txt, cls) {
  var e = document.createElement(t);
  if (txt) e.textContent = txt;
  if (cls) e.className = cls;
  return e;
}

function normalizeHost(raw) {
  return String(raw || '').trim().toLowerCase()
    .replace(/^https?:\/\//, '').replace(/^www\./, '')
    .replace(/\/.*$/, '').replace(/:\d+$/, '');
}

function validHost(d) {
  if (!d || d.length > 253) return false;
  if (d === 'localhost') return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(d)) {
    return d.split('.').every(function (n) { return Number(n) <= 255; });
  }
  return /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(d);
}

function validSelector(s) {
  if (!s || typeof s !== 'string' || !s.trim()) return false;
  try { document.createDocumentFragment().querySelector(s); return true; } catch (e) { return false; }
}

function showStatus(id, msg, isErr) {
  var m = $(id);
  if (!msg) { m.hidden = true; m.textContent = ''; return; }
  m.textContent = msg;
  m.className = 'mute ' + (isErr ? 'err' : 'ok');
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

function renderHostList(listId, storageKey, items) {
  var ul = $(listId);
  ul.textContent = '';
  (items || []).forEach(function (d) {
    var li = el('li'), b = el('button', 'Remove');
    b.addEventListener('click', function () {
      var def = {}; def[storageKey] = [];
      chrome.storage.local.get(def, function (cur) {
        var upd = {};
        upd[storageKey] = (cur[storageKey] || []).filter(function (x) { return x !== d; });
        chrome.storage.local.set(upd, render);
      });
    });
    li.append(el('span', d), b);
    ul.append(li);
  });
}

function bindHostForm(formId, inputId, msgId, storageKey, placeholderEx) {
  $(formId).addEventListener('submit', function (e) {
    e.preventDefault();
    var d = normalizeHost($(inputId).value);
    if (!validHost(d)) {
      showStatus(msgId, 'Enter a valid domain such as ' + placeholderEx, true);
      return;
    }
    showStatus(msgId, '', true);
    var def = {}; def[storageKey] = [];
    chrome.storage.local.get(def, function (r) {
      var list = r[storageKey] || [];
      if (list.indexOf(d) === -1) list.push(d);
      var upd = {}; upd[storageKey] = list;
      chrome.storage.local.set(upd, function () { $(inputId).value = ''; render(); });
    });
  });
  $(inputId).addEventListener('input', function () { showStatus(msgId, '', true); });
}

function sanitizeHostArray(arr) {
  var seen = Object.create(null), out = [];
  if (!Array.isArray(arr)) return out;
  arr.forEach(function (raw) {
    var d = normalizeHost(raw);
    if (validHost(d) && !seen[d]) { seen[d] = true; out.push(d); }
  });
  return out;
}

function render() {
  chrome.storage.local.get({
    settings: {}, whitelist: [], customBlocklist: [], userSelectors: {},
    stats: Object.assign({}, EMPTY_STATS)
  }, function (r) {
    buildToggles(Object.assign({}, D, r.settings || {}));
    renderHostList('wlList', 'whitelist', r.whitelist);
    renderHostList('blList', 'customBlocklist', r.customBlocklist);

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

    var st = Object.assign({}, EMPTY_STATS, r.stats || {});
    var total = (st.ads || 0) + (st.popups || 0) + (st.beacons || 0) + (st.networkAds || 0) + (st.networkTrackers || 0);
    $('stats').textContent = total + ' lifetime blocks (' + (st.ads || 0) + ' media ads, ' +
      (st.popups || 0) + ' pop-ups, ' + (st.beacons || 0) + ' beacons, ' +
      (st.networkAds || 0) + ' network ads & ' + (st.networkTrackers || 0) + ' trackers logged).';
  });
}

bindHostForm('wlForm', 'wl', 'wlMsg', 'whitelist', 'example.com');
bindHostForm('blForm', 'bl', 'blMsg', 'customBlocklist', 'ads.example.com');

$('reset').addEventListener('click', function () {
  chrome.storage.local.set({ stats: Object.assign({}, EMPTY_STATS) }, render);
});

$('exportBtn').addEventListener('click', function () {
  chrome.storage.local.get({ settings: {}, whitelist: [], customBlocklist: [], userSelectors: {} }, function (r) {
    var payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      settings: Object.assign({}, D, r.settings || {}),
      whitelist: r.whitelist || [],
      customBlocklist: r.customBlocklist || [],
      userSelectors: r.userSelectors || {}
    };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'hush-backup.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    showStatus('ioMsg', 'Backup exported as hush-backup.json.', false);
  });
});

$('importBtn').addEventListener('click', function () { $('importFile').click(); });

$('importFile').addEventListener('change', function () {
  var file = $('importFile').files && $('importFile').files[0];
  $('importFile').value = '';
  if (!file) return;
  var reader = new FileReader();
  reader.onload = function () {
    try {
      var data = JSON.parse(String(reader.result || ''));
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid backup object');
      var nextSettings = Object.assign({}, D);
      if (data.settings && typeof data.settings === 'object') {
        Object.keys(D).forEach(function (k) {
          if (typeof data.settings[k] === 'boolean') nextSettings[k] = data.settings[k];
        });
      }
      var nextWhitelist = sanitizeHostArray(data.whitelist);
      var nextBlocklist = sanitizeHostArray(data.customBlocklist);
      var nextSel = {};
      if (data.userSelectors && typeof data.userSelectors === 'object' && !Array.isArray(data.userSelectors)) {
        Object.keys(data.userSelectors).forEach(function (rawHost) {
          var host = normalizeHost(rawHost);
          if (!validHost(host) || !Array.isArray(data.userSelectors[rawHost])) return;
          var cleanSels = [];
          data.userSelectors[rawHost].forEach(function (s) {
            if (validSelector(s) && cleanSels.indexOf(s) === -1) cleanSels.push(s);
          });
          if (cleanSels.length) nextSel[host] = cleanSels;
        });
      }
      chrome.storage.local.set({
        settings: nextSettings,
        whitelist: nextWhitelist,
        customBlocklist: nextBlocklist,
        userSelectors: nextSel
      }, function () {
        render();
        showStatus('ioMsg', 'Backup imported cleanly.', false);
      });
    } catch (err) {
      showStatus('ioMsg', 'Could not read backup file. Make sure it is valid Hush JSON.', true);
    }
  };
  reader.readAsText(file);
});

chrome.storage.onChanged.addListener(function (changes, area) { if (area === 'local') render(); });
render();
