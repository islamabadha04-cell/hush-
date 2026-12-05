var $ = function (id) { return document.getElementById(id); };
var domain = null, tabId = null, canRun = false;

function isPaused(list, host) {
  return !!host && (list || []).some(function (d) { return host === d || host.endsWith('.' + d); });
}

function showMsg(txt) {
  var m = $('msg');
  if (!txt) { m.hidden = true; m.textContent = ''; return; }
  m.textContent = txt;
  m.hidden = false;
}

function load() {
  chrome.storage.local.get({ settings: {}, whitelist: [], stats: { ads: 0, popups: 0 } }, function (r) {
    var on = r.settings.enabled !== false;
    $('enabled').checked = on;
    $('state').textContent = on ? 'Protection on' : 'Protection off';
    $('ads').textContent = r.stats.ads || 0;
    $('pops').textContent = r.stats.popups || 0;
    if (domain) $('pause').checked = isPaused(r.whitelist, domain);
  });
}

function updatePageCount() {
  if (tabId == null) return;
  chrome.action.getBadgeText({ tabId: tabId }, function (txt) {
    if (!chrome.runtime.lastError && /^\d+$/.test(txt || '')) {
      $('page').textContent = txt;
      return;
    }
    if (!canRun || !chrome.declarativeNetRequest || !chrome.declarativeNetRequest.getMatchedRules) {
      $('page').textContent = '0';
      return;
    }
    function queryRules(minTs) {
      var filter = { tabId: tabId };
      if (minTs != null) filter.minTimeStamp = minTs;
      try {
        chrome.declarativeNetRequest.getMatchedRules(filter, function (res) {
          if (chrome.runtime.lastError || !res || !res.rulesMatchedInfo) {
            $('page').textContent = '0';
            return;
          }
          var count = res.rulesMatchedInfo.filter(function (item) {
            return !item.rule || item.rule.rulesetId !== '_dynamic';
          }).length;
          $('page').textContent = String(count);
        });
      } catch (e) {
        $('page').textContent = '0';
      }
    }
    try {
      chrome.scripting.executeScript({
        target: { tabId: tabId },
        func: function () { return Math.floor(performance.timeOrigin); }
      }, function (results) {
        if (chrome.runtime.lastError || !results || !results[0] || typeof results[0].result !== 'number') {
          queryRules(null);
          return;
        }
        queryRules(Math.max(0, results[0].result - 500));
      });
    } catch (e) {
      queryRules(null);
    }
  });
}

chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
  var t = tabs && tabs[0];
  tabId = t && t.id;
  try { domain = t && t.url ? new URL(t.url).hostname.replace(/^www\./, '').toLowerCase() : null; } catch (e) {}
  canRun = !!(domain && (/\./.test(domain) || domain === 'localhost') && /^https?:/.test(t.url));
  if (!canRun) {
    domain = null;
    $('pause').disabled = true;
    $('pick').disabled = true;
  } else {
    $('host').textContent = domain;
  }
  updatePageCount();
  load();
});

chrome.storage.onChanged.addListener(function (changes, area) {
  if (area === 'local') load();
});

$('enabled').addEventListener('change', function () {
  var checked = $('enabled').checked;
  chrome.storage.local.get({ settings: {} }, function (r) {
    var s = r.settings || {};
    s.enabled = checked;
    chrome.storage.local.set({ settings: s }, load);
  });
});

$('pause').addEventListener('change', function () {
  if (!domain) return;
  var checked = $('pause').checked;
  chrome.storage.local.get({ whitelist: [] }, function (r) {
    var l = (r.whitelist || []).filter(function (d) {
      return d !== domain && !domain.endsWith('.' + d);
    });
    if (checked) l.push(domain);
    chrome.storage.local.set({ whitelist: l }, load);
  });
});

$('pick').addEventListener('click', function () {
  if (tabId == null || !canRun) return;
  showMsg('');
  chrome.scripting.executeScript({ target: { tabId: tabId }, files: ['picker.js'] }, function () {
    if (chrome.runtime.lastError) {
      showMsg('Cannot pick elements on this page.');
      return;
    }
    window.close();
  });
});

$('opts').addEventListener('click', function () { chrome.runtime.openOptionsPage(); });
