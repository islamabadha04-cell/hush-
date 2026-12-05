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
  chrome.storage.local.get({
    settings: {},
    whitelist: [],
    stats: { ads: 0, popups: 0, beacons: 0, networkAds: 0, networkTrackers: 0 }
  }, function (r) {
    var on = r.settings.enabled !== false;
    var st = r.stats || {};
    var ads = st.ads || 0;
    var pops = st.popups || 0;
    var beacons = st.beacons || 0;
    var total = ads + pops + beacons + (st.networkAds || 0) + (st.networkTrackers || 0);
    $('enabled').checked = on;
    $('state').textContent = on ? 'Protection on' : 'Protection off';
    $('ads').textContent = String(ads);
    $('pops').textContent = String(pops);
    $('beacons').textContent = String(beacons);
    $('total').textContent = String(total);
    if (domain) $('pause').checked = isPaused(r.whitelist, domain);
  });
}

function recordObservedNetwork(originKey, adsCount, trackerCount) {
  if (!chrome.storage.session) return;
  var key = 'seenNet_' + tabId;
  chrome.storage.session.get(key, function (res) {
    var prev = (res && res[key]) || {};
    var sameNav = prev.origin === originKey;
    var prevAds = sameNav ? (prev.ads || 0) : 0;
    var prevTrackers = sameNav ? (prev.trackers || 0) : 0;
    var deltaAds = Math.max(0, adsCount - prevAds);
    var deltaTrackers = Math.max(0, trackerCount - prevTrackers);
    var next = {};
    next[key] = { origin: originKey, ads: Math.max(prevAds, adsCount), trackers: Math.max(prevTrackers, trackerCount) };
    chrome.storage.session.set(next);
    if (deltaAds || deltaTrackers) {
      try { chrome.runtime.sendMessage({ type: 'netstat', ads: deltaAds, trackers: deltaTrackers }); } catch (e) {}
    }
  });
}

function setBreakdown(ads, trackers, links, badgeTxt) {
  var total = ads + trackers + links;
  var num = /^\d+$/.test(badgeTxt || '') ? Number(badgeTxt) : total;
  if (total > num) num = total;
  $('page').textContent = String(num);
  $('pageBreak').textContent = 'Ads ' + ads + ' · Trackers ' + trackers + ' · Links ' + links;
}

function updatePageCount() {
  if (tabId == null) return;
  chrome.action.getBadgeText({ tabId: tabId }, function (txt) {
    var badgeTxt = !chrome.runtime.lastError ? (txt || '') : '';
    if (!canRun || !chrome.declarativeNetRequest || !chrome.declarativeNetRequest.getMatchedRules) {
      setBreakdown(0, 0, 0, badgeTxt);
      return;
    }
    function queryRules(originTs) {
      var filter = { tabId: tabId };
      if (originTs != null) filter.minTimeStamp = Math.max(0, originTs - 500);
      try {
        chrome.declarativeNetRequest.getMatchedRules(filter, function (res) {
          if (chrome.runtime.lastError || !res || !res.rulesMatchedInfo) {
            setBreakdown(0, 0, 0, badgeTxt);
            return;
          }
          var ads = 0, trackers = 0, links = 0;
          res.rulesMatchedInfo.forEach(function (item) {
            var rule = item && item.rule;
            if (!rule) return;
            if (rule.rulesetId === 'ads' || (rule.rulesetId === '_dynamic' && rule.ruleId === 2)) ads++;
            else if (rule.rulesetId === 'privacy') trackers++;
            else if (rule.rulesetId === 'params') links++;
          });
          setBreakdown(ads, trackers, links, badgeTxt);
          recordObservedNetwork(originTs != null ? String(originTs) : domain, ads, trackers + links);
        });
      } catch (e) {
        setBreakdown(0, 0, 0, badgeTxt);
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
        queryRules(results[0].result);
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
