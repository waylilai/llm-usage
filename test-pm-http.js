const assert = require('assert/strict'), { EventEmitter } = require('events');
const createRoute = require('./pm-http');
const route = createRoute({ getPM: () => ({ snapshot: () => ({ revision: 1 }), action: (action, input) => ({ action, input }), ics: () => 'BEGIN:VCALENDAR', handoffText: () => 'local handoff' }) });
async function request(endpoint, { method = 'GET', token, origin, extra = {}, body } = {}) {
  const req = new EventEmitter(); req.method = method; req.headers = { 'x-widget-action': 'pm', ...(token ? { 'x-pm-token': token } : {}), ...(origin ? { origin } : {}), ...extra };
  let status, result;
  const res = { writeHead: code => { status = code; }, end: text => { result = JSON.parse(text); } };
  const pending = route(req, res, new URL('http://127.0.0.1:3939/api/pm/' + endpoint));
  if (body !== undefined) queueMicrotask(() => { req.emit('data', Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))); req.emit('end'); });
  await pending; return { status, result };
}
(async () => {
  assert.equal((await request('session', { extra: { 'x-widget-action': '' } })).status, 403);
  assert.equal((await request('session', { origin: 'https://foreign.test' })).status, 403);
  assert.equal((await request('session', { extra: { 'sec-fetch-site': 'cross-site' } })).status, 403);
  console.log('✓ foreign pages cannot bootstrap the PM connection');
  const token = (await request('session')).result.token; assert.equal(token.length, 64);
  assert.equal((await request('state')).status, 403); assert.equal((await request('state', { token: 'x'.repeat(64) })).status, 403);
  assert.equal((await request('state', { token })).result.revision, 1);
  console.log('✓ personal records require a valid runtime token');
  assert.equal((await request('action', { method: 'POST', token, extra: { 'content-type': 'application/json' }, body: { action: 'chat' } })).status, 403);
  const valid = { method: 'POST', token, origin: 'http://127.0.0.1:3939', extra: { 'content-type': 'application/json' } };
  const result = await request('action', { ...valid, body: { action: 'chat', input: { text: 'local-only' } } }); assert.equal(result.status, 200); assert.equal(result.result.input.text, 'local-only');
  console.log('✓ writes require same-origin JSON requests');
  assert.equal((await request('action', { ...valid, body: '{bad' })).status, 400);
  assert.equal((await request('action', { ...valid, body: [] })).status, 400);
  assert.equal((await request('action', { ...valid, body: 'x'.repeat(32769) })).status, 413);
  assert.equal((await request('unknown', { token })).status, 405);
  console.log('✓ malformed, oversized and unsupported requests fail without mutations');
  assert((await request('export', { token })).result.text.includes('VCALENDAR'));
  assert.equal((await request('backup', { token })).result.data.revision, 1);
  assert.equal((await request('handoff?id=t-a', { token })).result.text, 'local handoff');
  console.log('✓ calendar and handoff exports stay within authenticated local transport');
})().catch(e => { console.error(e); process.exitCode = 1; });
