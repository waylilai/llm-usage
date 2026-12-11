// 主程式與介面之間的安全橋接
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('usageAPI', {
  onUpdate: cb => ipcRenderer.on('usage-update', (_, data) => cb(data)),
  refresh: () => ipcRenderer.send('refresh'),
  health: () => ipcRenderer.invoke('app:health'),
  dockTrace: data => ipcRenderer.send('dock-trace', data),
  onConfig: cb => ipcRenderer.on('config-update', (_, data) => cb(data)),
  selectWorkspace: id => ipcRenderer.invoke('workspace:select', id),
  saveWorkspace: profile => ipcRenderer.invoke('workspace:save', profile),
  removeWorkspace: id => ipcRenderer.invoke('workspace:remove', id),
  dockState: () => ipcRenderer.invoke('dock:get'),
  dock: action => ipcRenderer.invoke('dock:action', action),
  onDock: cb => ipcRenderer.on('dock-update', (_, data) => cb(data)),
  login: id => ipcRenderer.send('login', id),
  hide: () => ipcRenderer.send('hide'),
  openWeb: () => ipcRenderer.send('open-web'),
  openAccounts: id => ipcRenderer.send('open-accounts', id),
  openMonitors: id => ipcRenderer.send('open-monitors', id),
  openSettings: () => ipcRenderer.send('open-settings'),
  openPM: () => ipcRenderer.send('open-pm'),
  onMonitors: cb => {
    ipcRenderer.on('monitors-update', (_, list) => cb(list));
    ipcRenderer.send('monitors-request');
  },
  openExternal: url => ipcRenderer.send('open-external', url),
  toggleTop: () => ipcRenderer.invoke('toggle-top')
});

// 帳號管理視窗用
contextBridge.exposeInMainWorld('accountsAPI', {
  get: () => ipcRenderer.invoke('accounts:get'),
  retry: id => ipcRenderer.invoke('accounts:retry', id),
  save: acct => ipcRenderer.invoke('accounts:save', acct),
  remove: id => ipcRenderer.invoke('accounts:remove', id),
  move: (id, dir) => ipcRenderer.invoke('accounts:move', id, dir),
  logout: id => ipcRenderer.invoke('accounts:logout', id),
  diagnose: id => ipcRenderer.invoke('accounts:diagnose', id),
  openDiagFolder: () => ipcRenderer.invoke('accounts:openDiagFolder'),
  onFocus: cb => ipcRenderer.on('focus-account', (_, id) => cb(id))
});

// API 監控設定視窗用
contextBridge.exposeInMainWorld('monitorsAPI', {
  get: () => ipcRenderer.invoke('monitors:get'),
  save: m => ipcRenderer.invoke('monitors:save', m),
  remove: id => ipcRenderer.invoke('monitors:remove', id),
  toggle: id => ipcRenderer.invoke('monitors:toggle', id),
  move: (id, dir) => ipcRenderer.invoke('monitors:move', id, dir),
  checkNow: id => ipcRenderer.invoke('monitors:checkNow', id),
  test: m => ipcRenderer.invoke('monitors:test', m),
  onFocus: cb => ipcRenderer.on('focus-monitor', (_, id) => cb(id))
});

// 告警與通知設定視窗用
contextBridge.exposeInMainWorld('settingsAPI', {
  get: () => ipcRenderer.invoke('settings:get'),
  save: s => ipcRenderer.invoke('settings:save', s),
  testTeams: () => ipcRenderer.invoke('settings:testTeams'),
  events: () => ipcRenderer.invoke('settings:events'),
  exportCsv: () => ipcRenderer.invoke('settings:exportCsv'),
  acknowledge: id => ipcRenderer.invoke('settings:ack', id),
  exportConfig: () => ipcRenderer.invoke('config:export'),
  previewImport: () => ipcRenderer.invoke('config:preview'),
  importConfig: token => ipcRenderer.invoke('config:import', token)
});

contextBridge.exposeInMainWorld('pmAPI', {
  get: () => ipcRenderer.invoke('pm:get'),
  action: (action, input) => ipcRenderer.invoke('pm:action', action, input),
  handoff: id => ipcRenderer.invoke('pm:handoff', id),
  exportIcs: () => ipcRenderer.invoke('pm:export'),
  exportBackup: () => ipcRenderer.invoke('pm:backup'),
  openResult: file => ipcRenderer.invoke('pm:open-result', file),
  pickSyncFolder: () => ipcRenderer.invoke('pm:pick-sync-folder'),
  quickCapture: text => ipcRenderer.invoke('pm:quick', text),
  quickClose: () => ipcRenderer.invoke('pm:quick-close'),
  onUpdate: cb => ipcRenderer.on('pm-update', (_, data) => cb(data))
});
