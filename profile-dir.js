// 改名後沿用原有設定、登入分區和 hooks。新安裝才用現在的產品名稱。
const fs = require('fs');
const path = require('path');
const { productName } = require('./package.json');

function profileDir(appData) {
  const legacy = path.join(appData, 'LLM 能量站');
  return fs.existsSync(legacy) ? legacy : path.join(appData, productName);
}

function useExistingProfile(app) {
  const root = app.getPath('appData');
  // 保留明確指定的獨立使用者目錄。
  if (app.getPath('userData') !== path.join(root, productName)) return;
  const dir = profileDir(root);
  if (dir !== app.getPath('userData')) {
    app.setPath('userData', dir);
    app.setPath('sessionData', dir);
  }
}

module.exports = { profileDir, useExistingProfile };
