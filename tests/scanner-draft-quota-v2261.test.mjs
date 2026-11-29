import test from 'node:test';
import assert from 'node:assert/strict';
import { API_POLICIES, createBurstLimiter, inspectAPIRequest } from '../functions/_shared/api-security.js';

const origin = 'https://s-note.test', path = '/api/scanner-draft';
function request(phase, headers = {}) {
  const body = new FormData(); body.append('phase', phase);
  body.append('file', new Blob([new Uint8Array([255, 216, 255])], { type: 'image/jpeg' }), 'synthetic.jpg');
  return new Request(origin + path, { method: 'POST', headers: { Origin: origin, Authorization: 'Bearer synthetic.header.signature', 'CF-Connecting-IP': '192.0.2.44', ...headers }, body });
}
test('two consecutive ten-page batches admit both original and crop phases before the minute quota', () => {
  const limit = createBurstLimiter({ now: () => 0 });
  for (let page = 0; page < 20; page++) for (const phase of ['analyze', 'registration']) {
    const req = request(phase), inspected = inspectAPIRequest(req);
    assert.equal(inspected.response, undefined);
    assert.equal(limit(req, path, API_POLICIES[path]), null);
  }
});
test('the combined draft endpoint still stops the 61st request and resets after the minute', () => {
  let now = 0; const limit = createBurstLimiter({ now: () => now });
  for (let index = 0; index < 60; index++) assert.equal(limit(request(index % 2 ? 'registration' : 'analyze'), path, API_POLICIES[path]), null);
  const blocked = limit(request('analyze'), path, API_POLICIES[path]);
  assert.equal(blocked.status, 429); assert.equal(blocked.headers.get('Retry-After'), '60');
  now = 60001; assert.equal(limit(request('analyze'), path, API_POLICIES[path]), null);
});
test('combined OCR quota does not relax origin, authentication or image body limits', () => {
  assert.equal(inspectAPIRequest(request('analyze', { Origin: 'https://other.test' })).response.status, 403);
  assert.equal(inspectAPIRequest(request('analyze', { Authorization: '' })).response.status, 401);
  assert.equal(inspectAPIRequest(request('analyze', { 'Content-Length': String(6 * 1024 * 1024) })).response.status, 413);
});
