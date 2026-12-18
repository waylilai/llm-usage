// Shared profile schema, used by both the main process and renderers.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Workspaces = api;
})(typeof window === 'object' ? window : globalThis, () => {
  const presets = [
    { id: 'work', name: '專心工作', simple: true, noMotion: true, filter: 'all', system: '', notifications: 'critical', widget: 'edge', theme: 'miner' },
    { id: 'duty', name: '監控值班', simple: true, noMotion: true, filter: 'bad', system: '', notifications: 'all', widget: 'expanded', theme: 'miner' },
    { id: 'rest', name: '休息', simple: false, noMotion: false, filter: 'all', system: '', notifications: 'none', widget: 'edge', theme: 'canal' },
    { id: 'show', name: '展示', simple: false, noMotion: false, filter: 'all', system: '', notifications: 'none', widget: 'expanded', theme: 'rocket' }
  ];
  const choice = (value, values, fallback) => values.includes(value) ? value : fallback;
  function profile(input = {}) {
    return { id: String(input.id || '').slice(0, 60), name: String(input.name || '我的情境').trim().slice(0, 24) || '我的情境',
      simple: input.simple === true, noMotion: input.noMotion === true,
      filter: choice(input.filter, ['all', 'bad', 'favorite'], 'all'), system: String(input.system || '').trim().slice(0, 60),
      notifications: choice(input.notifications, ['all', 'critical', 'none'], 'all'),
      widget: choice(input.widget, ['edge', 'expanded'], 'expanded'), theme: choice(input.theme, ['overview', 'miner', 'canal', 'rocket'], 'miner') };
  }
  function normalize(input = {}) {
    const custom = Array.isArray(input?.custom) ? input.custom.filter(x => x && /^custom-[a-z0-9-]+$/.test(x.id)).slice(0, 8).map(profile) : [];
    const unique = custom.filter((x, i) => custom.findIndex(y => y.id === x.id) === i);
    const active = [...presets, ...unique].some(x => x.id === input?.active) ? input.active : 'manual';
    return { active, custom: unique, revision: Math.max(0, Math.min(1e12, Math.floor(Number(input?.revision) || 0))) };
  }
  const resolve = input => { const s = normalize(input); return [...presets, ...s.custom].find(x => x.id === s.active) || null; };
  return { presets, profile, normalize, resolve };
});
