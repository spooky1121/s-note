import test from 'node:test';
import assert from 'node:assert/strict';
import { createBook } from '../assets/monthly-workbook-model.js';
import { buildDealerActivity, normalizeDealerActivity, mergeDealerActivity, dealerMemberId } from '../assets/monthly-workbook-dealers.js';

const companyId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const foreignId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const first = '11111111-1111-4111-8111-111111111111';
const second = '22222222-2222-4222-8222-222222222222';
const former = '33333333-3333-4333-8333-333333333333';
const member = (id, name, role = 'dealer') => ({ user_id: id, company_id: companyId, active: true, role, display_name: name });
const dataset = (ownerId, payload) => ({ ownerId, dataset: 'cars', payload, revision: 1 });
const car = (id, purchaseAt = '2026-11-01', status = '판매중', soldAt = '') => ({ id, purchaseAt, status, soldAt });
function source(overrides = {}) {
  return { companyId, month: '2026-11', key: 'company:actor:frame:read', members: [member(first, '가상 딜러'), member(second, '가상 관리자', 'admin')],
    datasets: [dataset(first, [car('first')]), dataset(second, [])], owners: [{ id: first }, { id: second }], ...overrides };
}
const activity = overrides => buildDealerActivity(source(overrides));
const linked = (book, memberId) => book.dealers.find(row => dealerMemberId(row.id) === memberId);

test('exact purchase month and completed sold month count independently using authoritative dataset owner', () => {
  const rows = [car('purchase', '2026/11/3'), car('sold', '2026-10-01', '판매완료', '2026.11.4'), car('both', '2026-11-30', '판매완료', '2026-11-30'),
    { ...car('not-sold', '2026-12-01', '계약중', '2026-11-01'), ownerId: second, dealerId: second, customer: { name: 'must not leave parent' }, buy: 999 }];
  const value = activity({ datasets: [dataset(first, rows), dataset(second, []), dataset(former, [car('old')])], owners: [{ id: first }, { id: second }, { id: former }] });
  assert.deepEqual(value.dealers.map(row => [row.memberId, row.buyCount, row.sellCount]), [[first, 2, 2], [second, 0, 0]]);
  assert.equal(JSON.stringify(value).includes('must not leave parent'), false);
  assert.equal(JSON.stringify(value).includes('ownerId'), false);
});

test('missing or impossible source dates mark only the affected count unknown instead of assigning zero', () => {
  const value = activity({ datasets: [dataset(first, [car('blank', ''), car('bad', '2026-11-31', '판매완료', ''), car('leap', '2024-02-29', '판매완료', '2026-11-11')]), dataset(second, [])] });
  assert.equal(value.dealers[0].buyCount, null); assert.equal(value.dealers[0].sellCount, null);
  assert.equal(value.dealers[0].missingPurchaseDates, 2); assert.equal(value.dealers[0].missingSoldDates, 1);
  assert.equal(value.dealers[1].buyCount, 0); assert.equal(value.dealers[1].sellCount, 0);
});

test('empty complete company inventory assigns real zero counts to registered dealer and admin members', () => {
  const value = activity({ datasets: [], owners: [] });
  assert(value.ready); assert.deepEqual(value.dealers.map(row => [row.buyCount, row.sellCount]), [[0, 0], [0, 0]]);
});

test('invalid source envelopes, foreign members, duplicate datasets/cars and unsupported roles fail closed', () => {
  const edits = [
    input => { input.members[0].company_id = foreignId; }, input => { input.members[0].active = false; }, input => { input.members[0].role = 'accountant'; },
    input => { input.members.push(structuredClone(input.members[0])); }, input => { input.datasets.push(structuredClone(input.datasets[0])); },
    input => { input.datasets[0].payload.push(structuredClone(input.datasets[0].payload[0])); }, input => { input.datasets[0].ownerId = 'payload-alias'; },
    input => { input.datasets[0].revision = -1; }, input => { input.datasets[0].payload[0].status = null; }, input => { input.owners = []; },
    input => { input.owners.push({ id: foreignId }); }, input => { input.month = '0000-11'; }
  ];
  for (const edit of edits) { const input = source(); edit(input); assert.throws(() => buildDealerActivity(input), error => error.code === 'INVALID_DEALER_ACTIVITY'); }
});

test('stable IDs fit the existing book and only names/counts change across refreshed data', () => {
  const book = createBook('2026-11'); Object.assign(book.dealers[0], { name: '가상 딜러', buyCount: 98, sellCount: 97, buyFee: 300, sellFee: -20, yardFee: 10, memo: '유지 메모' });
  book.adjustments[0].amount = -23; book.note = '숨김 월 메모';
  const before = structuredClone(book), result = mergeDealerActivity(book, activity(), { companyId });
  assert(result.changed); assert(result.applied); assert.equal(result.status, 'ready');
  assert.deepEqual(linked(result.book, first), { ...before.dealers[0], id: 'dealer-member:' + first, buyCount: 1, sellCount: 0 });
  assert.equal(result.book.adjustments[0].amount, -23); assert.equal(result.book.note, '숨김 월 메모'); assert.deepEqual(book, before);
  const refreshed = activity({ members: [member(first, '바뀐 이름'), member(second, '가상 관리자', 'admin')] });
  const next = mergeDealerActivity(result.book, refreshed, { companyId });
  assert.equal(linked(next.book, first).name, '바뀐 이름'); assert.equal(linked(next.book, first).buyFee, 300); assert.equal(linked(next.book, first).memo, '유지 메모');
  assert.equal(mergeDealerActivity(next.book, refreshed, { companyId }).changed, false);
});

test('duplicate member names or duplicate historic name rows never attach fees to an arbitrary member', () => {
  for (const duplicateMembers of [true, false]) {
    const book = createBook('2026-11'); Object.assign(book.dealers[0], { name: '같은 이름', buyFee: 111, memo: '기존 첫 행' });
    if (!duplicateMembers) Object.assign(book.dealers[1], { name: '같은 이름', buyFee: 222, memo: '기존 둘째 행' });
    const value = activity({ members: [member(first, '같은 이름'), member(second, duplicateMembers ? '같은 이름' : '다른 이름')] });
    const result = mergeDealerActivity(book, value, { companyId });
    assert(result.applied); assert(result.ambiguousNames.includes('같은 이름')); assert.equal(result.book.dealers[0].id, 'dealer-1');
    assert.equal(result.book.dealers[0].buyFee, 111); assert.equal(linked(result.book, first).buyFee, null);
    if (!duplicateMembers) assert.equal(result.book.dealers[1].buyFee, 222);
  }
});

test('unknown-date counts preserve manual values and newly linked rows retain unknown blanks', () => {
  const book = createBook('2026-11'); Object.assign(book.dealers[0], { name: '가상 딜러', buyCount: 9, sellCount: 8, memo: '날짜 확인 전 값' });
  const result = mergeDealerActivity(book, activity({ datasets: [dataset(first, [car('undated', '', '판매완료', '')]), dataset(second, [car('also-undated', '')])] }), { companyId });
  assert.equal(result.status, 'unconfirmed'); assert.equal(result.unconfirmed.length, 2);
  assert.equal(linked(result.book, first).buyCount, 9); assert.equal(linked(result.book, first).sellCount, 8);
  assert.equal(linked(result.book, second).buyCount, null); assert.equal(linked(result.book, second).sellCount, 0);
});

test('unavailable, incomplete, wrong-company and wrong-month snapshots preserve every workbook row', () => {
  const book = createBook('2026-11'); book.dealers[0].buyCount = 77;
  const valid = activity(), cases = [{ ...valid, ready: false, dealers: undefined, state: 'unavailable' }, { ...valid, companyId: foreignId }, { ...valid, month: '2026-12' }, { ...valid, dealers: [{ ...valid.dealers[0], buyCount: null }] }];
  for (const value of cases) { const result = mergeDealerActivity(book, value, { companyId }); assert.equal(result.applied, false); assert.equal(result.changed, false); assert.deepEqual(result.book, book); }
});

test('inactive historical member rows survive and only wholly blank rows can be reused', () => {
  const book = createBook('2026-11'); Object.assign(book.dealers[0], { id: 'dealer-member:' + former, name: '이전 딜러', buyCount: 7, buyFee: 123, memo: '이력 보존' });
  book.dealers[1].memo = '이름 없는 수동 행'; book.dealers[2].buyCount = 0;
  const result = mergeDealerActivity(book, activity(), { companyId });
  assert.deepEqual(result.book.dealers[0], book.dealers[0]); assert.deepEqual(result.book.dealers[1], book.dealers[1]); assert.deepEqual(result.book.dealers[2], book.dealers[2]);
  assert.equal(result.book.dealers[3].id, 'dealer-member:' + first);
});

test('row capacity failure is atomic and never deletes an existing financial or historic row', () => {
  const book = createBook('2026-11'); book.dealers = Array.from({ length: 50 }, (_, i) => ({ ...book.dealers[0], id: 'manual-' + i, name: '기록 ' + i, buyFee: i }));
  const result = mergeDealerActivity(book, activity(), { companyId });
  assert.equal(result.status, 'limit'); assert.equal(result.applied, false); assert.deepEqual(result.book, book);
});

test('snapshot validation rejects inconsistent missing-date flags and stable member IDs are exact', () => {
  const value = activity(); assert(normalizeDealerActivity(value, { companyId, month: '2026-11' }));
  for (const changed of [{ ...value, key: '' }, { ...value, dealers: [{ ...value.dealers[0], missingPurchaseDates: 1 }] }, { ...value, dealers: [value.dealers[0], value.dealers[0]] }]) assert.equal(normalizeDealerActivity(changed, { companyId }), null);
  assert.equal(dealerMemberId('dealer-member:' + first), first); assert.equal(dealerMemberId('dealer-' + first), null); assert.equal(dealerMemberId('dealer-member:00000000-0000-0000-0000-000000000000'), null);
});
