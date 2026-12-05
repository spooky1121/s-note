import test from 'node:test';
import assert from 'node:assert/strict';
import { scannerAnalysisForRequest } from '../functions/_shared/scanner-analysis-format.mjs';
import { scannerDocumentFilename } from '../functions/_shared/scanner-registration.mjs';
import { publicScannerAnalysis } from '../functions/api/scanner-analysis.js';

const createdAt = '2026-12-05T15:00:00.000000Z';
const analysis = Object.freeze({ documentType: 'performance-2', label: '자동차 성능지 2장', rotation: 0, orientation: 'portrait', needsReview: false, plate: '123가4567', plateNeedsReview: false, plateStatus: 'ready', filename: '성능기록부 2장123가4567(스캔2026-12-06).png' });
const request = format => new Request('https://scanner.invalid', { headers: format ? { 'X-Snote-Scanner-Format': format } : {} });

test('page-two modern metadata remains validated and old capabilities receive a plate-free copy', () => {
  const stored = publicScannerAnalysis(analysis);
  assert.deepEqual(scannerAnalysisForRequest(request('v2302'), stored, createdAt), analysis);
  for (const format of [null, 'v2280', 'v9999']) assert.deepEqual(scannerAnalysisForRequest(request(format), stored, createdAt), { ...analysis, plate: null, plateNeedsReview: false, plateStatus: 'not-applicable', filename: null });
  assert.deepEqual(stored, analysis);
  assert.equal(scannerDocumentFilename(createdAt, analysis.plate, 'performance-2', 'image/png'), analysis.filename);
});

test('page-two review metadata stays explicit for modern tabs and cannot retain an unconfirmed plate', () => {
  const review = { ...analysis, plate: null, plateNeedsReview: true, plateStatus: 'review', filename: null };
  assert.deepEqual(publicScannerAnalysis(review), review);
  assert.deepEqual(scannerAnalysisForRequest(request('v2302'), review, createdAt), review);
  for (const patch of [{ plate: analysis.plate }, { filename: analysis.filename }, { plateNeedsReview: false }]) assert.throws(() => publicScannerAnalysis({ ...review, ...patch }), error => error.code === 'NETWORK');
  assert.throws(() => publicScannerAnalysis({ ...analysis, plateNeedsReview: true }), error => error.code === 'NETWORK');
});

test('page-one v2280 capability and old registration filename remain compatible', () => {
  const first = { ...analysis, documentType: 'performance-1', label: '자동차 성능지 1장', filename: '성능기록부 1장123가4567(스캔2026-12-06).png' };
  assert.deepEqual(scannerAnalysisForRequest(request('v2280'), first, createdAt), first);
  assert.equal(scannerAnalysisForRequest(request(), first, createdAt).plateStatus, 'not-applicable');
  const registration = { ...analysis, documentType: 'registration', label: '자동차 등록증', filename: '자동차등록증123가4567(스캔2026-12-06).png' };
  assert.equal(scannerAnalysisForRequest(request(), registration, createdAt).filename, '스캔-20261206자동차등록증123가4567.jpg');
  assert.equal(scannerAnalysisForRequest(request('v2302'), null, createdAt), null);
});
