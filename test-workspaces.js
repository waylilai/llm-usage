const assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const W = require('./web/workspaces'), createDock = require('./widget-dock'), createInsights = require('./insights');
let count = 0;
function check(name, fn) { fn(); count++; console.log('✓', name); }
const originalNow = Date.now; let now = 1000000;
Date.now = () => now;
const pending = new Map(); let nextTimer = 0;
const timers = { setTimeout(fn, delay) { const id = ++nextTimer; pending.set(id, { at: now + delay, fn }); return id; }, clearTimeout(id) { pending.delete(id); } };
function tick(ms) { now += ms; for (const [id, job] of [...pending]) if (job.at <= now) { pending.delete(id); job.fn(); } }
function fixture(initial = {}) {
  const handlers = {}, saved = [], published = [];
  let bounds = { x: 1428, y: 100, width: 360, height: 650, ...initial }, visible = true, area = { x: 0, y: 0, width: 1800, height: 1000 };
  const win = { on(name, fn) { (handlers[name] ||= []).push(fn); }, isDestroyed: () => false, isVisible: () => visible, isAlwaysOnTop: () => true,
    getBounds: () => ({ ...bounds }), setBounds(b) { bounds = { ...b }; for (const fn of handlers.moved || []) fn(); },
    setMinimumSize() {}, setMaximumSize() {}, setResizable() {} };
  const dock = createDock({ window: win, screen: { getDisplayMatching: () => ({ workArea: area }) }, bounds, timers, persist: b => saved.push(b), publish: s => published.push(s) });
  return { dock, saved, published, bounds: () => bounds, hide: () => { visible = false; }, setArea: a => { area = a; }, move: b => { win.setBounds(b); } };
}
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-workspaces-'));
(async () => {
try {
  check('existing settings normalize to manual without applying a preset', () => { assert.equal(W.normalize().active, 'manual'); assert.equal(W.resolve({}), null); });
  check('four presets have distinct workflows and notification policies', () => { assert.equal(W.presets.length, 4); assert.equal(W.resolve({ active: 'work' }).notifications, 'critical'); assert.equal(W.resolve({ active: 'rest' }).notifications, 'none'); assert.equal(W.resolve({ active: 'duty' }).filter, 'bad'); });
  check('custom profiles sanitize IDs, bounded fields and unsupported options', () => { const state = W.normalize({ active: 'custom-a', custom: [{ id: 'custom-a', name: 'x'.repeat(80), notifications: 'unsupported', system: 'y'.repeat(100) }, { id: 'work' }] }); assert.equal(state.custom.length, 1); assert.equal(state.custom[0].name.length, 24); assert.equal(state.custom[0].system.length, 60); assert.equal(state.custom[0].notifications, 'all'); });
  let f = fixture();
  check('docking uses a narrow strip on the nearest screen edge', () => { f.dock.action('dock'); assert.equal(f.bounds().width, 48); assert.equal(f.bounds().x, 1752); assert(f.dock.state().collapsed); });
  check('hover expands without changing the saved docking preference', () => { f.dock.action('peek'); assert.equal(f.bounds().width, 360); assert.equal(f.bounds().x, 1440); assert(f.dock.state().edge); assert(!f.dock.state().collapsed); assert(f.saved.at(-1).collapsed); });
  check('pointer leave has a grace period and then collapses', () => { f.dock.action('leave'); tick(699); assert(!f.dock.state().collapsed); tick(1); assert(f.dock.state().collapsed); });
  check('re-enter cancels a pending collapse', () => { f.dock.action('peek'); f.dock.action('leave'); tick(200); f.dock.action('peek'); tick(800); assert(!f.dock.state().collapsed); });
  check('persisted geometry is the expanded size, never the tiny strip', () => { f.dock.action('dock'); f.dock.save(); assert.equal(f.saved.at(-1).width, 360); assert.equal(f.saved.at(-1).height, 650); });
  check('explicit expand disables automatic collapse', () => { f.dock.action('expand'); f.dock.action('leave'); tick(1000); assert(!f.dock.state().edge); assert(!f.dock.state().collapsed); });
  check('profile docking is reversible to the previous manual preference', () => { f.dock.setProfile(W.presets[0]); assert(f.dock.state().collapsed); f.dock.setProfile(null); assert(!f.dock.state().collapsed); });
  check('important alert temporarily reveals and then restores the strip', () => { f.dock.action('dock'); f.dock.reveal('Important'); assert(!f.dock.state().collapsed); assert.equal(f.dock.state().alertTitle, 'Important'); f.dock.action('leave'); tick(700); assert(!f.dock.state().collapsed); tick(11300); assert(f.dock.state().collapsed); assert.equal(f.dock.state().alertTitle, ''); });
  check('hidden widgets are not forced open by alerts', () => { f.hide(); f.dock.reveal('Hidden alert'); assert(f.dock.state().collapsed); assert.equal(f.dock.state().alertTitle, ''); });
  f.dock.dispose(); f = fixture({ x: -900, y: 1800 });
  check('display changes clamp expanded and collapsed geometry to an available screen', () => { const beforeSaved = f.saved.length; f.setArea({ x: -1280, y: 0, width: 1280, height: 720 }); f.dock.displayChanged(); assert(f.bounds().y + f.bounds().height <= 720); assert.equal(f.saved.length, beforeSaved); f.dock.action('dock'); assert(f.bounds().x >= -1280); assert(f.bounds().x + f.bounds().width <= 0); });
  check('dragging collapsed strip snaps to new edge and updates side', () => { f.dock.action('dock'); tick(500); f.move({ x: -1200, y: 120, width: 48, height: 176 }); assert.equal(f.dock.state().side, 'left'); assert.equal(f.bounds().x, -1280); });
  check('closing/disposal cancels pending window timers', () => { f.dock.action('peek'); f.dock.action('leave'); f.dock.dispose(); assert.equal(pending.size, 0); f.dock.save(); f.dock.reveal('after dispose'); f.dock.displayChanged(); });
  check('mixed DPI setBounds drift triggers automatic correction', () => {
    const handlers = {}; let calls = 0, b = { x: 0, y: 0, width: 360, height: 650 };
    const win = { on(n, fn) { (handlers[n] ||= []).push(fn); }, isDestroyed: () => false, isVisible: () => true, isAlwaysOnTop: () => true,
      getBounds: () => ({ ...b }), setBounds(next) { calls++; b = calls === 1 ? { ...next, width: next.width + 24 } : { ...next }; },
      setMinimumSize() {}, setMaximumSize() {}, setResizable() {} };
    const d = createDock({ window: win, screen: { getDisplayMatching: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 }, scaleFactor: 1.5 }) }, bounds: { x: 100.4, y: 50.6, width: 360, height: 650 }, timers });
    assert.equal(b.width, 360); assert.equal(b.x, 100); assert.equal(b.y, 51); assert(calls >= 2);
    d.dispose();
  });
  const sent = [], observed = [];
  const options = { dir: () => temp, encrypt: v => v, decrypt: v => v, fetchImpl: async () => ({ status: 200 }), desktopNotify: title => sent.push(title), onAlert: e => observed.push(e), now: () => now };
  const ins = createInsights(options); await ins.load();
  await ins.saveSettings({ workspaces: { active: 'work', custom: [] } });
  ins.alert({ title: 'Minor', body: '', level: 'warn' }); ins.alert({ title: 'Important', body: '', level: 'bad' });
  check('work mode suppresses minor notifications but preserves important alerts and all events', () => { assert.deepEqual(sent, ['Important']); assert.equal(ins.listEvents().length, 2); assert(observed[0].muted); assert(!observed[1].muted); });
  await ins.saveSettings({ workspaces: { active: 'rest', custom: [] } }); ins.alert({ title: 'Rest', body: '', level: 'bad' });
  check('rest mode records critical events without interrupting', () => { assert.equal(sent.length, 1); assert(ins.listEvents()[0].muted); assert.equal(ins.listEvents()[0].mutedReason, '情境設定'); });
  await ins.saveSettings({ workspaces: { active: 'duty', custom: [] }, snoozeUntil: now + 60000 }); ins.alert({ title: 'Snoozed', level: 'bad' });
  check('scenarios respect existing snooze and maintenance overrides', () => assert.equal(sent.length, 1));
  const copy = createInsights(options); await copy.load();
  assert.equal(copy.publicSettings().workspaces.active, 'duty');
  await copy.saveSettings({ thresholds: [30, 10] });
  check('active scene persists after restarting and ordinary settings saves', () => assert.equal(copy.publicSettings().workspaces.active, 'duty'));
  console.log(`Workspace and docking: ${count} checks passed`);
} finally {
  Date.now = originalNow;
  assert.equal(path.dirname(path.resolve(temp)), path.resolve(os.tmpdir())); fs.rmSync(temp, { recursive: true, force: true });
}
})().catch(e => { console.error(e); process.exitCode = 1; });
