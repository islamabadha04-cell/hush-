import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const EXT = path.join(ROOT, 'extension');
const WEB = path.join(ROOT, 'website');

function readExt(name) {
  return fs.readFileSync(path.join(EXT, name), 'utf8');
}

function makeStorage(initial = {}) {
  const data = JSON.parse(JSON.stringify(initial));
  const listeners = [];
  return {
    data,
    listeners,
    api: {
      get(keys, cb) {
        const out = {};
        if (typeof keys === 'string') {
          if (keys in data) out[keys] = JSON.parse(JSON.stringify(data[keys]));
        } else if (Array.isArray(keys)) {
          keys.forEach((k) => { if (k in data) out[k] = JSON.parse(JSON.stringify(data[k])); });
        } else if (keys && typeof keys === 'object') {
          Object.keys(keys).forEach((k) => {
            out[k] = k in data ? JSON.parse(JSON.stringify(data[k])) : JSON.parse(JSON.stringify(keys[k]));
          });
        }
        if (cb) { queueMicrotask(() => cb(out)); return; }
        return Promise.resolve(out);
      },
      set(items, cb) {
        const changes = {};
        Object.keys(items).forEach((k) => {
          changes[k] = { oldValue: data[k], newValue: JSON.parse(JSON.stringify(items[k])) };
          data[k] = JSON.parse(JSON.stringify(items[k]));
        });
        listeners.forEach((fn) => fn(changes, 'local'));
        if (cb) { queueMicrotask(cb); return; }
        return Promise.resolve();
      }
    }
  };
}

test('extension JS files pass Node syntax check', () => {
  const files = fs.readdirSync(EXT).filter((f) => f.endsWith('.js'));
  assert.ok(files.length >= 10);
  for (const f of files) {
    execFileSync(process.execPath, ['--check', path.join(EXT, f)]);
  }
});

test('manifest.json and referenced assets are valid', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.ok(manifest.version);
  assert.ok(manifest.background?.service_worker);
  assert.ok(fs.existsSync(path.join(EXT, manifest.background.service_worker)));
  assert.ok(fs.existsSync(path.join(EXT, manifest.action.default_popup)));
  assert.ok(fs.existsSync(path.join(EXT, manifest.options_ui.page)));

  for (const iconPath of Object.values(manifest.icons)) {
    const full = path.join(EXT, iconPath);
    assert.ok(fs.existsSync(full), `Missing icon ${iconPath}`);
    const header = fs.readFileSync(full).subarray(0, 8);
    assert.deepEqual(header, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  for (const cs of manifest.content_scripts) {
    for (const js of cs.js) {
      assert.ok(fs.existsSync(path.join(EXT, js)), `Missing content script ${js}`);
    }
  }
  for (const rs of manifest.declarative_net_request.rule_resources) {
    assert.ok(fs.existsSync(path.join(EXT, rs.path)), `Missing ruleset ${rs.path}`);
  }
});

test('DNR rule files are valid, deduplicated, and clean', () => {
  for (const name of ['ads.json', 'privacy.json', 'params.json']) {
    const rules = JSON.parse(fs.readFileSync(path.join(EXT, 'rules', name), 'utf8'));
    assert.ok(Array.isArray(rules) && rules.length > 0);
    const ids = rules.map((r) => r.id);
    assert.equal(new Set(ids).size, ids.length, `Duplicate IDs in ${name}`);
    assert.ok(ids.every((id) => Number.isInteger(id) && id >= 1));

    const seenDomains = new Set();
    for (const r of rules) {
      const doms = r.condition?.requestDomains || [];
      assert.ok(doms.length <= 500, `${name} rule ${r.id} exceeds 500 requestDomains`);
      for (const d of doms) {
        assert.ok(d && !d.includes('*') && !d.includes('/') && !d.includes(' '), `Invalid domain "${d}" in ${name}`);
        assert.ok(!seenDomains.has(d), `Duplicate domain "${d}" in ${name}`);
        seenDomains.add(d);
      }
      if (r.condition?.regexFilter) {
        assert.doesNotThrow(() => new RegExp(r.condition.regexFilter));
      }
    }
  }

  const privRules = JSON.parse(fs.readFileSync(path.join(EXT, 'rules', 'privacy.json'), 'utf8'));
  const privDomains = new Set(privRules.flatMap((r) => r.condition?.requestDomains || []));
  assert.equal(privDomains.has('lambda-url.eu-west-1.on.aws'), false);
  assert.equal(privDomains.has('0.0.0.1'), false);
  assert.equal(privDomains.has('google-analytics.com'), true);
  assert.equal(privDomains.has('www.clarity.ms'), true);

  const paramRules = JSON.parse(fs.readFileSync(path.join(EXT, 'rules', 'params.json'), 'utf8'));
  assert.equal(paramRules.length, 7);
  const allRemoved = paramRules.flatMap((r) => r.action?.redirect?.transform?.queryTransform?.removeParams || []);
  assert.equal(allRemoved.includes('utm_source'), true);
  assert.equal(allRemoved.includes('si'), true);
  assert.equal(allRemoved.includes('ref'), false);
});

test('website HTML links, vercel.json, and zip package parity', () => {
  JSON.parse(fs.readFileSync(path.join(WEB, 'vercel.json'), 'utf8'));
  for (const [base, pages] of [[EXT, ['popup.html', 'options.html']], [WEB, ['index.html', 'privacy.html']]]) {
    for (const page of pages) {
      const html = fs.readFileSync(path.join(base, page), 'utf8');
      for (const m of html.matchAll(/(href|src)="([^"]+)"/g)) {
        const val = m[2];
        if (/^(https?:|data:|#|mailto:)/.test(val)) continue;
        assert.ok(fs.existsSync(path.join(base, val)), `Broken ref ${val} in ${page}`);
      }
    }
  }

  const zipPath = path.join(WEB, 'downloads', 'hush-extension.zip');
  assert.ok(fs.existsSync(zipPath));

  // Cross-platform zip entry + SHA256 verification via Python zipfile
  const pyCheck = `
import os, zipfile, hashlib
zp = ${JSON.stringify(zipPath)}
ext_dir = ${JSON.stringify(EXT)}
zh = {}
with zipfile.ZipFile(zp, 'r') as zf:
    for info in zf.infolist():
        if not info.is_dir():
            assert '_metadata' not in info.filename
            zh[info.filename] = hashlib.sha256(zf.read(info.filename)).hexdigest()
eh = {}
for root, dirs, files in os.walk(ext_dir):
    dirs[:] = [d for d in dirs if d != '_metadata' and not d.startswith('.')]
    for fn in files:
        if fn.startswith('.'): continue
        full = os.path.join(root, fn)
        arc = 'hush/' + os.path.relpath(full, ext_dir).replace('\\\\', '/')
        eh[arc] = hashlib.sha256(open(full, 'rb').read()).hexdigest()
assert zh == eh, f'ZIP mismatch: diff={set(zh) ^ set(eh)}'
`;
  execFileSync('python', ['-c', pyCheck]);
});

test('background.js handles queues, customBlocklist, mute ownership, and stats', async () => {
  const local = makeStorage();
  const session = makeStorage();
  let dynamicRules = [];
  const enabledRulesets = new Set(['ads', 'privacy', 'params']);
  const tabMuted = { 10: false, 20: true };
  const listeners = { onInstalled: [], onStartup: [], onChanged: [], onRemoved: [], onUpdated: [], onMessage: [] };
  local.listeners.push((c, a) => listeners.onChanged.forEach((fn) => fn(c, a)));

  const chrome = {
    storage: { local: local.api, session: session.api, onChanged: { addListener: (fn) => listeners.onChanged.push(fn) } },
    declarativeNetRequest: {
      setExtensionActionOptions: () => {},
      updateEnabledRulesets: async ({ enableRulesetIds = [], disableRulesetIds = [] }) => {
        enableRulesetIds.forEach((id) => enabledRulesets.add(id));
        disableRulesetIds.forEach((id) => enabledRulesets.delete(id));
      },
      getDynamicRules: async () => JSON.parse(JSON.stringify(dynamicRules)),
      updateDynamicRules: async ({ removeRuleIds = [], addRules = [] }) => {
        dynamicRules = dynamicRules.filter((r) => !removeRuleIds.includes(r.id));
        const ids = new Set(dynamicRules.map((r) => r.id));
        for (const r of addRules) {
          if (ids.has(r.id)) throw new Error(`Duplicate dynamic rule ID ${r.id}`);
          ids.add(r.id);
          dynamicRules.push(r);
        }
      }
    },
    tabs: {
      update: async (id, props) => { if ('muted' in props) tabMuted[id] = props.muted; },
      onRemoved: { addListener: (fn) => listeners.onRemoved.push(fn) },
      onUpdated: { addListener: (fn) => listeners.onUpdated.push(fn) }
    },
    runtime: {
      onInstalled: { addListener: (fn) => listeners.onInstalled.push(fn) },
      onStartup: { addListener: (fn) => listeners.onStartup.push(fn) },
      onMessage: { addListener: (fn) => listeners.onMessage.push(fn) }
    }
  };

  const ctx = vm.createContext({ chrome, Promise, Object, String, Array, Number, Math, setTimeout, clearTimeout });
  vm.runInContext(readExt('background.js'), ctx);

  await listeners.onInstalled[0]();
  await Promise.all([
    local.api.set({ whitelist: ['example.com', 'BAD!', 'sub.test.org'] }),
    local.api.set({ customBlocklist: ['evil.ads', 'tracker.xyz'] }),
    local.api.set({ settings: { enabled: true, network: true, privacy: false, params: true } })
  ]);
  await ctx.applyQueue;

  assert.equal(enabledRulesets.has('ads'), true);
  assert.equal(enabledRulesets.has('privacy'), false);
  assert.equal(dynamicRules.length, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(dynamicRules[0].condition.requestDomains)), ['example.com', 'sub.test.org']);
  assert.deepEqual(JSON.parse(JSON.stringify(dynamicRules[1].condition.requestDomains)), ['evil.ads', 'tracker.xyz']);

  listeners.onMessage[0]({ type: 'mute', value: true }, { tab: { id: 20, mutedInfo: { muted: true } } });
  await ctx.muteQueue;
  listeners.onMessage[0]({ type: 'mute', value: false }, { tab: { id: 20, mutedInfo: { muted: true } } });
  await ctx.muteQueue;
  assert.equal(tabMuted[20], true);

  listeners.onMessage[0]({ type: 'stat', key: 'beacons' }, { tab: { id: 10 } });
  listeners.onMessage[0]({ type: 'netstat', ads: 4, trackers: 3 }, { tab: { id: 10 } });
  await ctx.statQueue;
  const st = (await local.api.get('stats')).stats;
  assert.equal(st.beacons, 1);
  assert.equal(st.networkAds, 4);
  assert.equal(st.networkTrackers, 3);
});

test('gate, popup_guard, cosmetic, picker, and youtube_guard work cleanly', async () => {
  const local = makeStorage({
    settings: { enabled: true, cosmetic: true, cookies: true, popups: true, beacons: true, youtube: true },
    whitelist: ['news.com'],
    userSelectors: { 'adiframe.test': ['', 'bad[[[selector', '.good-ad'] }
  });
  const attrs = {};
  const headChildren = [];
  function makeEl(tag, id = '', classes = []) {
    return {
      nodeType: 1, tagName: tag.toUpperCase(), id, classList: classes, style: { cssText: '' },
      children: [], parentNode: null, parentElement: null,
      getBoundingClientRect: () => ({ left: 10, top: 20, width: 100, height: 50 }),
      remove() { const i = headChildren.indexOf(this); if (i !== -1) headChildren.splice(i, 1); }
    };
  }
  const docEl = { nodeType: 1, setAttribute: (k, v) => { attrs[k] = v; }, getAttribute: (k) => attrs[k] ?? null, append: () => {}, appendChild: () => {} };
  const head = { appendChild: (n) => { n.parentNode = head; if (!headChildren.includes(n)) headChildren.push(n); } };
  const bodyEl = makeEl('BODY');
  const validTarget = makeEl('DIV', 'banner-ad', ['ad']);
  bodyEl.children.push(validTarget);
  validTarget.parentNode = bodyEl;
  validTarget.parentElement = bodyEl;
  const listeners = { doc: {}, win: {} };
  const document = {
    documentElement: docEl, body: bodyEl, head,
    createElement: (tag) => makeEl(tag),
    createDocumentFragment: () => ({ querySelector: (s) => { if (!s || s.includes('[[[')) throw new Error('bad'); return null; } }),
    querySelector: (s) => (s.includes('onetrust') ? makeEl('DIV', 'onetrust-banner-sdk') : null),
    querySelectorAll: (s) => (s.includes('[[[') ? (() => { throw new Error('bad'); })() : (s === '#banner-ad' ? [validTarget] : [])),
    addEventListener: (ev, fn) => { listeners.doc[ev] = fn; },
    removeEventListener: (ev) => { delete listeners.doc[ev]; }
  };

  let rawBeacons = [];
  const windowObj = {
    document,
    location: { href: 'https://adiframe.test/page', hostname: 'adiframe.test', ancestorOrigins: ['https://www.news.com'] },
    navigator: { userActivation: { isActive: false }, sendBeacon: (u) => { rawBeacons.push(u); return true; } },
    CSS: { escape: (x) => x.replace(/[^a-zA-Z0-9_-]/g, '\\$&') },
    URL, setTimeout, clearTimeout,
    getComputedStyle: (el) => ({ overflow: el === bodyEl ? 'hidden' : 'visible', overflowY: 'visible', position: 'static' }),
    addEventListener: (ev, fn) => { listeners.win[ev] = fn; },
    postMessage: (d) => { if (listeners.win.message) listeners.win.message({ source: vm.runInContext('window', ctx), data: d }); },
    open: () => ({})
  };
  const statMessages = [];
  const chrome = {
    storage: { local: local.api, onChanged: { addListener: (fn) => local.listeners.push(fn) } },
    runtime: { sendMessage: (m) => statMessages.push(m) }
  };
  const ctxObj = Object.assign(windowObj, { document, chrome, Object, Array, String, RegExp });
  const ctx = vm.createContext(ctxObj);
  ctxObj.window = ctx;

  vm.runInContext(readExt('gate.js'), ctx);
  vm.runInContext(readExt('popup_guard.js'), ctx);
  vm.runInContext(readExt('cosmetic.js'), ctx);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(windowObj.hush.active, false);

  await local.api.set({ whitelist: [] });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(windowObj.hush.active, true);
  assert.equal(headChildren.some((n) => n.id === 'hush-scroll-unlock'), true);

  assert.equal(windowObj.open('https://ads.test'), null);
  windowObj.navigator.sendBeacon('https://tracker.other.com/collect', '1');
  windowObj.navigator.sendBeacon('https://api.adiframe.test/save', '1');
  assert.deepEqual(rawBeacons, ['https://api.adiframe.test/save']);
  assert.equal(statMessages.some((m) => m.key === 'popups'), true);
  assert.equal(statMessages.some((m) => m.key === 'beacons'), true);

  // youtube_guard.js
  function MockResp() {}
  MockResp.prototype.json = async () => ({ adPlacements: [{ a: 1 }], playerAds: [{ b: 2 }], adSlots: [{ c: 3 }], videoDetails: { ok: true } });
  const gCtx = vm.createContext({
    document: { documentElement: { getAttribute: () => 'on' } },
    Response: MockResp,
    JSON: { parse: JSON.parse },
    Date: { now: () => 2000 },
    Object, Array, WeakSet, postMessage: () => {}
  });
  gCtx.window = gCtx;
  vm.runInContext(readExt('youtube_guard.js'), gCtx);
  const res = await new gCtx.Response().json();
  assert.equal('adPlacements' in res, false);
  assert.equal('playerAds' in res, false);
  assert.equal('adSlots' in res, false);
  assert.equal(res.videoDetails.ok, true);
});
