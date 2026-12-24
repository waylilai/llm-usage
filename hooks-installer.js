// =============================================================
//  把 AI監控中心的 Claude Code hooks 加進使用者設定（~/.claude/settings.json），或移除。
//    - 安裝前一定先備份 settings.json（settings.json.bak-llm-energy）
//    - 只新增／移除指向 llm-energy-claude-hook.js 的項目，其他設定與 hooks 一律不動
//    - hooks 以 async（背景）方式執行，不會拖慢 Claude
//    - 轉接器會複製到資料夾（預設 使用者資料目錄的 hooks 子資料夾）再執行：打包後程式在 asar 裡，Node 讀不到
//  不依賴 Electron：桌面程式的系統匣選單與命令列（install-claude-hooks.js）都用這支。
// =============================================================
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');

const MARK = 'llm-energy-claude-hook.js';
const EVENTS = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'PermissionRequest',
  'Notification', 'Stop', 'StopFailure', 'SubagentStart', 'SubagentStop', 'SessionEnd'];

const CODEX_MARK = 'llm-energy-codex-hook.js';
const CODEX_EVENTS = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PermissionRequest', 'Stop'];
const CODEX_MATCHER_EVENTS = new Set(['PreToolUse', 'PostToolUse', 'PermissionRequest']);

const AGY_MARK = 'llm-energy-agy-hook.js';
const AGY_HOOK_KEY = 'llm-energy';
const AGY_FLAT_EVENTS = ['SessionStart', 'PreInvocation', 'PostInvocation', 'Stop'];
const AGY_GROUPED_EVENTS = ['PreToolUse', 'PostToolUse'];
const AGY_EVENTS = [...AGY_FLAT_EVENTS, ...AGY_GROUPED_EVENTS];

const settingsPathOf = (env = process.env) => path.join(env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'settings.json');
const codexSettingsPathOf = (env = process.env) => path.join(env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'hooks.json');
const agySettingsPathOf = (env = process.env) => path.join(env.AGY_CONFIG_DIR || env.GEMINI_CONFIG_DIR || path.join(os.homedir(), '.gemini', 'config'), 'hooks.json');
const isOursWith = (group, mark) => (group && Array.isArray(group.hooks) ? group.hooks : []).some(h => String(h && h.command || '').includes(mark));
const isOurs = group => isOursWith(group, MARK);

function findNode(env = process.env) {
  try {
    const cmd = process.platform === 'win32' ? 'where' : 'which';
    const out = cp.execFileSync(cmd, ['node'], { encoding: 'utf8', env, windowsHide: true, timeout: 5000 });
    return out.split(/\r?\n/).map(s => s.trim()).find(Boolean) || null;
  } catch { return null; }
}

// Windows 上的 8.3 短路徑（C:\PROGRA~1\nodejs\node.exe），沒有空白就不必加引號
function shortPath(p) {
  if (process.platform !== 'win32') return null;
  try {
    const out = cp.execFileSync('cmd.exe', ['/d', '/c', `for %I in ("${p}") do @echo %~sI`], { encoding: 'utf8', windowsHide: true, timeout: 5000 }).trim();
    return out && !/\s/.test(out) && fs.existsSync(out) ? out : null;
  } catch { return null; }
}
// hook 指令要在 bash、cmd、PowerShell 都能跑：Windows 沒裝 Git Bash 時 Claude Code 用 PowerShell 執行 hooks，
// 而 PowerShell 不接受「用引號包起來的程式路徑」當指令（"C:/Program Files/nodejs/node.exe" ... 會是語法錯誤）。
// 所以程式本身不加引號：路徑沒空白就直接用，有空白改用 8.3 短路徑，都不行才用 PATH 上的 node。轉接器檔案是參數，加引號沒問題。
function commandFor(node, hookFile, short = shortPath) {
  let exe = String(node);
  if (/\s/.test(exe)) exe = short(exe) || 'node';
  return `${exe.replace(/\\/g, '/')} "${String(hookFile).replace(/\\/g, '/')}"`;
}

function readSettings(file) {
  if (!fs.existsSync(file)) return {};
  const text = fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
  if (!text.trim()) return {};
  const data = JSON.parse(text);   // 壞掉的設定檔不覆蓋，直接丟出錯誤讓使用者處理
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('settings.json 格式不是物件，為了安全沒有修改');
  return data;
}
function writeSettings(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.tmp', JSON.stringify(data, null, 2) + '\n', 'utf8');
  fs.renameSync(file + '.tmp', file);
}

function status({ settingsFile = settingsPathOf() } = {}) {
  try {
    const hooks = readSettings(settingsFile).hooks || {};
    const installed = EVENTS.filter(ev => Array.isArray(hooks[ev]) && hooks[ev].some(isOurs));
    const interactive = Array.isArray(hooks.PreToolUse) && hooks.PreToolUse.some(g => isOurs(g) && Array.isArray(g.hooks) && g.hooks.some(h => h.command?.endsWith(' --answer')));
    return { ok: true, settingsFile, interactive, installed: installed.length === EVENTS.length, partial: installed.length > 0 && installed.length < EVENTS.length, claudeFound: fs.existsSync(path.dirname(settingsFile)) };
  } catch (e) { return { ok: false, settingsFile, error: e.message }; }
}

// hookDir：轉接器要複製到哪裡；node：node.exe 的完整路徑（找不到就不安裝）
function install({ interactive=false, settingsFile = settingsPathOf(), hookDir, node = findNode(), source = path.join(__dirname, 'hooks', 'claude-hook.js') } = {}) {
  if (!hookDir) throw new Error('缺少轉接器資料夾');
  if (!node) throw new Error('找不到 node。Claude Code hooks 需要 Node.js，請先到 nodejs.org 安裝 LTS 版再試一次。');
  const data = readSettings(settingsFile);
  fs.mkdirSync(hookDir, { recursive: true });
  const hookFile = path.join(hookDir, MARK);
  fs.writeFileSync(hookFile, fs.readFileSync(source));
  // 備份「還沒裝過能量站 hooks」的版本；重裝（更新轉接器）時不覆蓋，原始設定才不會被蓋掉
  let backup = null;
  const already = Object.values(data.hooks && typeof data.hooks === 'object' ? data.hooks : {}).some(list => Array.isArray(list) && list.some(isOurs));
  if (fs.existsSync(settingsFile)) {
    backup = settingsFile + '.bak-llm-energy';
    if (!already || !fs.existsSync(backup)) fs.copyFileSync(settingsFile, backup);
  }
  const cmd = commandFor(node, hookFile);
  const hooks = data.hooks && typeof data.hooks === 'object' && !Array.isArray(data.hooks) ? data.hooks : (data.hooks = {});
  for (const ev of EVENTS) hooks[ev] = [...(Array.isArray(hooks[ev]) ? hooks[ev] : []).filter(g => !isOurs(g)), { hooks: [{ type: 'command', command: cmd, async: true, timeout: 5 }] }];
  if (interactive) {
    hooks.PreToolUse.push({ matcher: '^AskUserQuestion$', hooks: [{ type: 'command', command: cmd + ' --answer', timeout: 100 }] });
    hooks.PermissionRequest.push({ matcher: '.*', hooks: [{ type: 'command', command: cmd + ' --answer', timeout: 100 }] });
  }
  writeSettings(settingsFile, data);
  return { ok: true, settingsFile, backup, hookFile, command: cmd };
}

function remove({ settingsFile = settingsPathOf() } = {}) {
  if (!fs.existsSync(settingsFile)) return { ok: true, settingsFile, backup: null, removed: 0 };
  const data = readSettings(settingsFile);
  const hooks = data.hooks && typeof data.hooks === 'object' ? data.hooks : {};
  let removed = 0;
  for (const ev of Object.keys(hooks)) {
    if (!Array.isArray(hooks[ev])) continue;
    const keep = hooks[ev].filter(g => !isOurs(g));
    removed += hooks[ev].length - keep.length;
    if (keep.length) hooks[ev] = keep; else delete hooks[ev];
  }
  if (!removed) return { ok: true, settingsFile, backup: null, removed: 0 };
  const backup = settingsFile + '.bak-llm-energy';
  if (!fs.existsSync(backup)) fs.copyFileSync(settingsFile, backup);
  if (data.hooks && !Object.keys(data.hooks).length) delete data.hooks;
  writeSettings(settingsFile, data);
  return { ok: true, settingsFile, backup, removed };
}

function codexStatus({ settingsFile = codexSettingsPathOf() } = {}) {
  try {
    const hooks = readSettings(settingsFile).hooks || {};
    const installed = CODEX_EVENTS.filter(ev => Array.isArray(hooks[ev]) && hooks[ev].some(g => isOursWith(g, CODEX_MARK)));
    const interactive = Array.isArray(hooks.PermissionRequest) && hooks.PermissionRequest.some(g => isOursWith(g, CODEX_MARK) && Array.isArray(g.hooks) && g.hooks.some(h => h.command?.endsWith(' --answer')));
    return {
      ok: true, settingsFile, interactive,
      installed: installed.length === CODEX_EVENTS.length,
      partial: installed.length > 0 && installed.length < CODEX_EVENTS.length,
      found: fs.existsSync(path.dirname(settingsFile))
    };
  } catch (e) { return { ok: false, settingsFile, error: e.message }; }
}

function installCodex({ interactive = false, settingsFile = codexSettingsPathOf(), hookDir, node = findNode(), source = path.join(__dirname, 'hooks', 'codex-hook.js') } = {}) {
  if (!hookDir) throw new Error('缺少轉接器資料夾');
  if (!node) throw new Error('找不到 node。Codex hooks 需要 Node.js，請先到 nodejs.org 安裝 LTS 版再試一次。');
  const data = readSettings(settingsFile);
  fs.mkdirSync(hookDir, { recursive: true });
  const hookFile = path.join(hookDir, CODEX_MARK);
  fs.writeFileSync(hookFile, fs.readFileSync(source));
  let backup = null;
  const already = Object.values(data.hooks && typeof data.hooks === 'object' ? data.hooks : {})
    .some(list => Array.isArray(list) && list.some(g => isOursWith(g, CODEX_MARK)));
  if (fs.existsSync(settingsFile)) {
    backup = settingsFile + '.bak-llm-energy';
    if (!already || !fs.existsSync(backup)) fs.copyFileSync(settingsFile, backup);
  }
  const cmd = commandFor(node, hookFile);
  const hooks = data.hooks && typeof data.hooks === 'object' && !Array.isArray(data.hooks) ? data.hooks : (data.hooks = {});
  for (const ev of CODEX_EVENTS) {
    const isPermAns = interactive && ev === 'PermissionRequest';
    const entry = {
      ...(CODEX_MATCHER_EVENTS.has(ev) ? { matcher: '.*' } : {}),
      hooks: [{ type: 'command', command: isPermAns ? cmd + ' --answer' : cmd, timeout: isPermAns ? 100 : 5 }]
    };
    hooks[ev] = [...(Array.isArray(hooks[ev]) ? hooks[ev] : []).filter(g => !isOursWith(g, CODEX_MARK)), entry];
  }
  if (interactive) {
    hooks.PreToolUse.push({ matcher: '^request_user_input$', hooks: [{ type: 'command', command: cmd + ' --answer', timeout: 100 }] });
  }
  writeSettings(settingsFile, data);
  return { ok: true, settingsFile, backup, hookFile, command: cmd };
}

function removeCodex({ settingsFile = codexSettingsPathOf() } = {}) {
  if (!fs.existsSync(settingsFile)) return { ok: true, settingsFile, backup: null, removed: 0 };
  const data = readSettings(settingsFile);
  const hooks = data.hooks && typeof data.hooks === 'object' ? data.hooks : {};
  let removed = 0;
  for (const ev of Object.keys(hooks)) {
    if (!Array.isArray(hooks[ev])) continue;
    const keep = hooks[ev].filter(g => !isOursWith(g, CODEX_MARK));
    removed += hooks[ev].length - keep.length;
    if (keep.length) hooks[ev] = keep; else delete hooks[ev];
  }
  if (!removed) return { ok: true, settingsFile, backup: null, removed: 0 };
  const backup = settingsFile + '.bak-llm-energy';
  if (!fs.existsSync(backup)) fs.copyFileSync(settingsFile, backup);
  if (data.hooks && !Object.keys(data.hooks).length) delete data.hooks;
  writeSettings(settingsFile, data);
  return { ok: true, settingsFile, backup, removed };
}

function agyHasEvent(spec, ev) {
  if (!spec || typeof spec !== 'object' || !Array.isArray(spec[ev])) return false;
  if (AGY_GROUPED_EVENTS.includes(ev)) return spec[ev].some(g => isOursWith(g, AGY_MARK));
  return spec[ev].some(h => String(h && h.command || '').includes(AGY_MARK));
}

function agyStatus({ settingsFile = agySettingsPathOf() } = {}) {
  try {
    const data = readSettings(settingsFile);
    const spec = data && typeof data[AGY_HOOK_KEY] === 'object' ? data[AGY_HOOK_KEY] : null;
    const installed = spec && spec.enabled !== false ? AGY_EVENTS.filter(ev => agyHasEvent(spec, ev)) : [];
    const interactive = !!(spec && Array.isArray(spec.PreToolUse) && spec.PreToolUse.some(g => isOursWith(g, AGY_MARK) && Array.isArray(g.hooks) && g.hooks.some(h => h.command?.endsWith(' --answer'))));
    return {
      ok: true, settingsFile, interactive,
      installed: installed.length === AGY_EVENTS.length,
      partial: installed.length > 0 && installed.length < AGY_EVENTS.length,
      found: fs.existsSync(path.dirname(settingsFile))
    };
  } catch (e) { return { ok: false, settingsFile, error: e.message }; }
}

function installAgy({ interactive = false, settingsFile = agySettingsPathOf(), hookDir, node = findNode(), source = path.join(__dirname, 'hooks', 'agy-hook.js') } = {}) {
  if (!hookDir) throw new Error('缺少轉接器資料夾');
  if (!node) throw new Error('找不到 node。AGY hooks 需要 Node.js，請先到 nodejs.org 安裝 LTS 版再試一次。');
  const data = readSettings(settingsFile);
  fs.mkdirSync(hookDir, { recursive: true });
  const hookFile = path.join(hookDir, AGY_MARK);
  fs.writeFileSync(hookFile, fs.readFileSync(source));
  let backup = null;
  const already = !!(data && data[AGY_HOOK_KEY]);
  if (fs.existsSync(settingsFile)) {
    backup = settingsFile + '.bak-llm-energy';
    if (!already || !fs.existsSync(backup)) fs.copyFileSync(settingsFile, backup);
  }
  const cmd = commandFor(node, hookFile);
  const handler = { type: 'command', command: cmd, timeout: 5 };
  const spec = { enabled: true };
  for (const ev of AGY_FLAT_EVENTS) spec[ev] = [handler];
  for (const ev of AGY_GROUPED_EVENTS) spec[ev] = [{ matcher: '*', hooks: [handler] }];
  if (interactive) {
    spec.PreToolUse.push({ matcher: 'ask_question|run_command|write_file|edit_file', hooks: [{ type: 'command', command: cmd + ' --answer', timeout: 100 }] });
  }
  data[AGY_HOOK_KEY] = spec;
  writeSettings(settingsFile, data);
  return { ok: true, settingsFile, backup, hookFile, command: cmd };
}

function removeAgy({ settingsFile = agySettingsPathOf() } = {}) {
  if (!fs.existsSync(settingsFile)) return { ok: true, settingsFile, backup: null, removed: 0 };
  const data = readSettings(settingsFile);
  if (!data[AGY_HOOK_KEY]) return { ok: true, settingsFile, backup: null, removed: 0 };
  const backup = settingsFile + '.bak-llm-energy';
  if (!fs.existsSync(backup)) fs.copyFileSync(settingsFile, backup);
  delete data[AGY_HOOK_KEY];
  writeSettings(settingsFile, data);
  return { ok: true, settingsFile, backup, removed: 1 };
}

function statusTarget(target, opts) {
  if (target === 'codex') return codexStatus(opts);
  if (target === 'agy') return agyStatus(opts);
  return status(opts);
}
function installTarget(target, opts) {
  if (target === 'codex') return installCodex(opts);
  if (target === 'agy') return installAgy(opts);
  return install(opts);
}
function removeTarget(target, opts) {
  if (target === 'codex') return removeCodex(opts);
  if (target === 'agy') return removeAgy(opts);
  return remove(opts);
}
// 已安裝的轉接器是不是舊版：和這版附帶的檔案內容不同就提示更新
function outdated(hookDir, mark, name) {
  try { return !fs.readFileSync(path.join(hookDir, mark)).equals(fs.readFileSync(path.join(__dirname, 'hooks', name))); } catch { return false; }
}
function statusAll(opts = {}) {
  const claude = status(opts.claude);
  const codex = codexStatus(opts.codex);
  const agy = agyStatus(opts.agy);
  if (opts.hookDir) {
    for (const [st, mark, name] of [[claude, MARK, 'claude-hook.js'], [codex, CODEX_MARK, 'codex-hook.js'], [agy, AGY_MARK, 'agy-hook.js']]) {
      if (st.installed || st.partial) st.outdated = outdated(opts.hookDir, mark, name);
    }
  }
  return {
    ...claude,
    claude, codex, agy
  };
}

module.exports = {
  install, remove, status, findNode, settingsPathOf, commandFor, EVENTS, MARK,
  installCodex, removeCodex, codexStatus, codexSettingsPathOf, CODEX_EVENTS, CODEX_MARK,
  installAgy, removeAgy, agyStatus, agySettingsPathOf, AGY_EVENTS, AGY_HOOK_KEY, AGY_MARK,
  installTarget, removeTarget, statusTarget, statusAll
};
