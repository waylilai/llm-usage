// Redact diagnostic exports before they leave the renderer or reach disk.
function redact(value) {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, /token|authorization|cookie|secret|password|api.?key|webhook/i.test(key) ? '[redacted]' : redact(item)]));
  if (typeof value !== 'string') return value;
  if (/^\s*[\[{]/.test(value)) { try { return JSON.stringify(redact(JSON.parse(value))); } catch {} }
  return value.replace(/[\w.+-]+@[\w.-]+\.[\w-]+/g, '<email>')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '<uuid>')
    .replace(/Bearer\s+[^\s"',;]+/gi, 'Bearer [redacted]')
    .replace(/(https?:\/\/[^\s?"']+)\?[^\s"']*/gi, '$1?<redacted>')
    .replace(/[A-Za-z0-9_-]{24,}/g, '<redacted>');
}
module.exports = redact;
