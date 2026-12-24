// =============================================================
//  決策風險：從核准題目裡的工具與指令，粗略判斷高／中／低，只用來排序與提醒
//  不會自動核准或拒絕任何事。判斷不出來一律當「中」；指令被截斷也不會判成「低」。
// =============================================================
const HIGH = [
  ['會刪除檔案或資料', /\brm\s+(-\w*\s+)*-?\w*|\bremove-item\b|\brmdir\b|\brd\s+\/s|\bdel\s+|\bunlink\b|\bfind\b.*-delete|\bshred\b|\bdrop\s+(table|database|schema|index|view)\b|\btruncate\b|\bdelete\s+from\b/i],
  ['會丟棄或改寫 Git 內容', /\bgit\b.*\b(reset\s+--hard|clean\s+-\w*f|checkout\s+(--|\.)|restore\b|branch\s+-D|stash\s+(drop|clear)|rebase|filter-branch|push\s.*(--force|-f\b))/i],
  ['會推送、發布或部署', /\bgit\b.*\bpush\b|\b(npm|pnpm|yarn|cargo|twine)\s+(publish|upload)\b|\bdeploy\b|\bdocker\s+push\b|\bkubectl\s+(apply|delete|scale|rollout|patch)|\bhelm\s+(install|upgrade|uninstall|rollback)|\bterraform\s+(apply|destroy)|\bgh\s+(pr|release|repo|issue|workflow)\s+(create|merge|delete|close|edit|comment|run)/i],
  ['會把資料送到外部', /\b(curl|wget)\b.*(\s-d\b|--data|--form|\s-F\b|--upload-file|\s-T\b|-X\s*(POST|PUT|PATCH|DELETE))|\b(invoke-restmethod|invoke-webrequest|irm|iwr)\b.*-method\s+(post|put|patch|delete)|\b(scp|sftp|rsync|ssh)\b/i],
  ['會執行下載來的程式', /\|\s*(sudo\s+)?(ba|z)?sh\b|\biex\b|\binvoke-expression\b|\|\s*(node|python3?)\b/i],
  ['會變更系統或權限', /\bsudo\b|\brunas\b|\bshutdown\b|\bformat\s+[a-z]:|\breg\s+(add|delete)|\b(taskkill|stop-process|pkill|killall)\b|\bkill\s+-?\w|\bchmod\s+-R|\bicacls\b|\bset-executionpolicy\b|\b(sc|net)\s+(stop|delete)\b|\bstop-service\b/i],
  ['會動到憑證或系統檔案', /(^|[\\/\s"'])\.env(\.\w+)?\b|\.ssh[\\/]|\bid_(rsa|ed25519)\b|\bcredentials?\b|\.(pem|pfx|p12|key)\b|\.claude[\\/]settings|[\\/]system32[\\/]|(^|\s)\/etc\//i]
];
const READ_TOOLS = /^(Read|Glob|Grep|LS|read_file|view_file|list_dir)$/;
// 整行只有一個唯讀指令才算低風險：有串接、重新導向或代換就不算
const READ_CMD = /^\s*(ls|dir|pwd|cat|type|head|tail|wc|rg|grep|echo|get-content|get-childitem|git\s+(status|log|diff|show))\b[^;&|<>`$\n]*$/i;
const LIMIT = 260;   // hooks 送來的指令最多這麼長

module.exports = function riskOf({ kind, questions } = {}) {
  if (kind !== 'approve') return { level: 'ask', why: '' };
  const [head, ...rest] = String(questions?.[0]?.question || '').split('\n');
  const detail = rest.join('\n'), tool = (/「([^」]+)」/.exec(head) || [])[1] || '';
  const hit = HIGH.find(([, re]) => re.test(detail));
  if (hit) return { level: 'high', why: hit[0] };
  if (detail.length >= LIMIT) return { level: 'mid', why: '指令太長，只顯示前段' };
  if (READ_TOOLS.test(tool) || (/^(Bash|PowerShell|shell)$/i.test(tool) && READ_CMD.test(detail) && !/--output|\s-o\b/.test(detail))) return { level: 'low', why: '只讀取內容' };
  return { level: 'mid', why: '' };
};
