var DEFAULTS = { enabled: true, network: true, privacy: true, params: true, cosmetic: true, cookies: true, popups: true, youtube: true, spotify: true };
var applyQueue = Promise.resolve();
var statQueue = Promise.resolve();
var muteQueue = Promise.resolve();

function validDomains(list) {
  var seen = Object.create(null);
  var out = [];
  (list || []).forEach(function (item) {
    var d = String(item || '').trim().toLowerCase().replace(/^www\./, '');
    if (!d || d.length > 253 || /[^a-z0-9.-]/.test(d) || d.indexOf('..') !== -1 || d[0] === '.' || d[d.length - 1] === '.') return;
    if (!seen[d]) { seen[d] = true; out.push(d); }
  });
  return out;
}

async function applyRules() {
  var r = await chrome.storage.local.get(['settings', 'whitelist']);
  var s = Object.assign({}, DEFAULTS, r.settings || {});
  var wl = validDomains(r.whitelist);
  var en = [], dis = [];
  (s.enabled && s.network ? en : dis).push('ads');
  (s.enabled && s.privacy ? en : dis).push('privacy');
  (s.enabled && s.params ? en : dis).push('params');
  await chrome.declarativeNetRequest.updateEnabledRulesets({ enableRulesetIds: en, disableRulesetIds: dis });
  var old = await chrome.declarativeNetRequest.getDynamicRules();
  var addRules = wl.length ? [{
    id: 1,
    priority: 2,
    action: { type: 'allowAllRequests' },
    condition: { requestDomains: wl, resourceTypes: ['main_frame', 'sub_frame'] }
  }] : [];
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: old.map(function (x) { return x.id; }),
    addRules: addRules
  });
}

function scheduleApply() {
  applyQueue = applyQueue.then(applyRules, applyRules);
  return applyQueue;
}

function boot() {
  chrome.declarativeNetRequest.setExtensionActionOptions({ displayActionCountAsBadgeText: true });
  scheduleApply();
}

async function handleMute(tab, value) {
  var tabId = tab && tab.id;
  if (tabId == null) return;
  var key = String(tabId);
  var store = chrome.storage.session;
  var r = await store.get({ adMutedTabs: {} });
  var map = r.adMutedTabs || {};
  if (value) {
    if (tab.mutedInfo && tab.mutedInfo.muted && !map[key]) return;
    map[key] = true;
    await store.set({ adMutedTabs: map });
    try { await chrome.tabs.update(tabId, { muted: true }); } catch (e) {}
  } else if (map[key]) {
    delete map[key];
    await store.set({ adMutedTabs: map });
    try { await chrome.tabs.update(tabId, { muted: false }); } catch (e) {}
  }
}

chrome.runtime.onInstalled.addListener(async function () {
  var r = await chrome.storage.local.get('settings');
  if (!r.settings) {
    await chrome.storage.local.set({ settings: DEFAULTS, whitelist: [], userSelectors: {}, stats: { ads: 0, popups: 0 } });
  }
  boot();
});

chrome.runtime.onStartup.addListener(boot);

chrome.storage.onChanged.addListener(function (c, area) {
  if (area === 'local' && (c.settings || c.whitelist)) scheduleApply();
});

chrome.tabs.onRemoved.addListener(function (tabId) {
  muteQueue = muteQueue.then(async function () {
    var r = await chrome.storage.session.get({ adMutedTabs: {} });
    var map = r.adMutedTabs || {};
    if (map[String(tabId)]) {
      delete map[String(tabId)];
      await chrome.storage.session.set({ adMutedTabs: map });
    }
  }, function () {});
});

chrome.tabs.onUpdated.addListener(function (tabId, changeInfo) {
  if (!changeInfo.url || changeInfo.url.indexOf('https://open.spotify.com/') === 0) return;
  muteQueue = muteQueue.then(function () { return handleMute({ id: tabId }, false); }, function () {});
});

chrome.runtime.onMessage.addListener(function (m, sender) {
  if (!m || !sender) return;
  if (m.type === 'mute' && sender.tab) {
    muteQueue = muteQueue.then(function () { return handleMute(sender.tab, !!m.value); }, function () {});
  }
  if (m.type === 'stat' && (m.key === 'ads' || m.key === 'popups')) {
    statQueue = statQueue.then(async function () {
      var r = await chrome.storage.local.get({ stats: { ads: 0, popups: 0 } });
      var st = r.stats || { ads: 0, popups: 0 };
      st[m.key] = (st[m.key] || 0) + 1;
      await chrome.storage.local.set({ stats: st });
    }, function () {});
  }
});
