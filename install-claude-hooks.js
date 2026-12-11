// 命令列安裝／移除 LLM 能量站的 Claude Code hooks（桌面程式系統匣也有同樣的選項）
//   node install-claude-hooks.js            安裝（先備份 ~/.claude/settings.json）
//   node install-claude-hooks.js --remove   移除
//   node install-claude-hooks.js --status   查看
// 裝好後要開「新的」Claude Code 對話才會生效。
const path = require('path'), os = require('os');
const hooks = require('./hooks-installer');
const appData = process.env.APPDATA || (process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Application Support') : path.join(os.homedir(), '.config'));
const hookDir = path.join(appData, 'LLM 能量站', 'hooks');
try {
  if (process.argv.includes('--status')) console.log(hooks.status());
  else if (process.argv.includes('--remove')) { const r = hooks.remove(); console.log(r.removed ? `已移除（${r.removed} 項），備份：${r.backup}` : '沒有找到能量站的 hooks，不用移除'); }
  else { const r = hooks.install({ hookDir }); console.log(`已安裝：${r.settingsFile}\n轉接器：${r.hookFile}${r.backup ? '\n備份：' + r.backup : ''}\n請開一個新的 Claude Code 對話，AI 員工就會出現在 3D 島上。`); }
} catch (e) { console.error('沒有完成：' + e.message); process.exitCode = 1; }
