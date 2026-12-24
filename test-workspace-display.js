// Run the actual dashboard controller against a small DOM fixture; no browser/network needed.
const vm = require('vm'), fs = require('fs'), assert = require('assert/strict');
const Workspaces = require('./web/workspaces');
function browser(storage = new Map()) {
  const nodes = new Map(), created = [], listeners = {};
  class Element {
    constructor() {
      this.value = ''; this.dataset = {}; this.textContent = ''; this.style = {};
      const classes = new Set(); this.classList = { contains: k => classes.has(k), toggle: (k, on) => { if (on) classes.add(k); else classes.delete(k); } };
    }
    set innerHTML(value) { this.html = value; for (const [, id] of value.matchAll(/id="([^"]+)"/g)) if (!nodes.has(id)) { const n = new Element(); n.value = id === 'dashboardFilter' ? 'all' : ''; nodes.set(id, n); } }
    get innerHTML() { return this.html || ''; }
    querySelector(s) { return nodes.get(s.replace(/^#/, '')) || null; }
    querySelectorAll() { return []; }
    setAttribute() {} after() {} append() {}
  }
  for (const id of ['topbar', 'islandWrap', 'motionMode']) nodes.set(id, new Element());
  const document = { body: new Element(), getElementById: id => nodes.get(id), createElement: () => { const n = new Element(); created.push(n); return n; }, querySelector: s => nodes.get(s === '.topbar' ? 'topbar' : s.slice(1)), querySelectorAll: () => [] };
  let hash = '#miner'; const location = { search: '' }; Object.defineProperty(location, 'hash', { get: () => hash, set: value => { hash = value.startsWith('#') ? value : '#' + value; } });
  const window = { Workspaces, addEventListener: (type, fn) => (listeners[type] ||= []).push(fn), dispatchEvent: e => { for (const fn of listeners[e.type] || []) fn(e); } };
  window.WIDGET_CONFIG = { warnAt: 20, dangerAt: 5 };
  const context = { document, window, location, localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, v) => storage.set(key, v) },
    Event: class { constructor(type) { this.type = type; } }, CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init.detail; } },
    MutationObserver: class { observe() {} }, URLSearchParams, matchMedia: () => ({ matches: false }), setTimeout: fn => fn(), setInterval: () => 1, console };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(require.resolve('./web/common.js'), 'utf8'), context);
  window.UsageCommon.getMode = () => 'server';
  vm.runInContext(fs.readFileSync(require.resolve('./web/dashboard.js'), 'utf8'), context);
  return { nodes, created, document, context, storage, scene: active => window.dispatchEvent({ type: 'settings-data', detail: { workspaces: { active, custom: [] } } }) };
}
let b = browser();
b.nodes.get('dashboardSearch').value = 'my search'; b.nodes.get('dashboardFilter').value = 'favorite';
b.context.location.hash = '#canal'; b.created.find(n => n.className === 'dashboard-tools').oninput();
b.scene('work');
assert(b.document.body.classList.contains('dashboard-simple')); assert(b.document.body.classList.contains('no-animation'));
assert.equal(b.nodes.get('dashboardFilter').value, 'all'); assert.equal(b.nodes.get('dashboardSearch').value, '');
console.log('✓ work scene changes layout, animation and filters together');
b.scene('manual');
assert(!b.document.body.classList.contains('dashboard-simple')); assert.equal(b.nodes.get('dashboardFilter').value, 'favorite');
assert.equal(b.nodes.get('dashboardSearch').value, 'my search'); assert.equal(b.context.location.hash, '#canal');
console.log('✓ returning to manual restores search, filter, theme and display preferences');
b.scene('duty'); assert.equal(b.nodes.get('dashboardFilter').value, 'bad');
console.log('✓ duty scene focuses on abnormal items');
const persisted = b.storage;
b = browser(persisted); b.scene('work'); b.scene('manual');
assert.equal(b.nodes.get('dashboardSearch').value, 'my search'); assert.equal(b.nodes.get('dashboardFilter').value, 'favorite');
console.log('✓ asynchronous startup does not overwrite manual preferences with last scene values');
b.context.window.dispatchEvent({type:'monitors-data',detail:{list:[{id:'one',system:'OneCMS',name:'Primary API',current:'green',level:'green',checks:1,uptime:100},{id:'other',system:'Other',name:'Other API',current:'green',level:'green',checks:1,uptime:100}]}});
b.context.window.dispatchEvent({type:'settings-data',detail:{workspaces:{active:'custom-focus',custom:[{id:'custom-focus',name:'Focused',system:'onecms',simple:true,noMotion:true,filter:'all'}]}}});
const table=b.created.find(n=>n.className==='simple-view').innerHTML;
assert(table.includes('Primary API'));assert(!table.includes('Other API'));
console.log('✓ custom system scope filters API tables without case-sensitive surprises');
console.log('Workspace display checks passed');
