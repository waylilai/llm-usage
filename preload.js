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
  openWall: focus => ipcRenderer.send('open-wall', focus),
  openWallWindow: focus => ipcRenderer.send('open-wall-window', focus),
  openAccounts: id => ipcRenderer.send('open-accounts', id),
  openMonitors: id => ipcRenderer.send('open-monitors', id),
  openSettings: () => ipcRenderer.send('open-settings'),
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
  onImported: cb => ipcRenderer.on('accounts-imported', () => cb()),
  retry: id => ipcRenderer.invoke('accounts:retry', id),
  save: acct => ipcRenderer.invoke('accounts:save', acct),
  remove: id => ipcRenderer.invoke('accounts:remove', id),
  move: (id, dir) => ipcRenderer.invoke('accounts:move', id, dir),
  logout: id => ipcRenderer.invoke('accounts:logout', id),
  diagnose: id => ipcRenderer.invoke('accounts:diagnose', id),
  openDiagFolder: () => ipcRenderer.invoke('accounts:openDiagFolder'),
  detect: () => ipcRenderer.invoke('accounts:detect'),
  addDetected: types => ipcRenderer.invoke('accounts:addDetected', types),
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
  importBatch: list => ipcRenderer.invoke('monitors:importBatch', list),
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
  importConfig: token => ipcRenderer.invoke('config:import', token),
  hooks: () => ipcRenderer.invoke('settings:hooks'),
  toggleHook: target => ipcRenderer.invoke('settings:toggleHook', target)
});
