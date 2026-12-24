// 命令列安裝／移除 AI監控中心的 AI 員工 hooks（桌面程式系統匣也有同樣的選項）
//   node install-claude-hooks.js                 安裝 Claude Code hooks（預設，向後相容）
//   node install-claude-hooks.js --codex         安裝 Codex hooks（~/.codex/hooks.json）
//   node install-claude-hooks.js --agy           安裝 AGY hooks（~/.gemini/config/hooks.json）
//   node install-claude-hooks.js --all           一次安裝 Claude Code + Codex + AGY hooks
//   加上 --remove 移除，或 --status 查看目前安裝狀態。
const path = require('path'), os = require('os');
const hooks = require('./hooks-installer');
const appData = process.env.APPDATA || (process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Application Support') : path.join(os.homedir(), '.config'));
const hookDir = path.join(require('./profile-dir').profileDir(appData), 'hooks');
const args = new Set(process.argv.slice(2));
const targets = args.has('--all')
  ? ['claude', 'codex', 'agy']
  : [args.has('--codex') && 'codex', args.has('--agy') && 'agy', args.has('--claude') && 'claude'].filter(Boolean);
if (!targets.length) targets.push('claude');

try {
  if (args.has('--status')) {
    console.log(targets.length === 1 && targets[0] === 'claude' ? hooks.status() : hooks.statusAll());
  } else if (args.has('--remove')) {
    for (const t of targets) {
      const r = hooks.removeTarget(t);
      console.log(`[${t}]`, r.removed ? `已移除（${r.removed} 項），備份：${r.backup}` : '沒有找到 AI監控中心的 hooks，不用移除');
    }
  } else {
    for (const t of targets) {
      const r = hooks.installTarget(t, { hookDir, interactive: t === 'claude' });
      console.log(`[${t}] 已安裝：${r.settingsFile}\n  轉接器：${r.hookFile}${r.backup ? '\n  備份：' + r.backup : ''}`);
    }
    console.log('裝好後請開啟新的對話（Codex 需在終端機執行 /hooks 信任）即可生效。');
  }
} catch (e) { console.error('沒有完成：' + e.message); process.exitCode = 1; }
