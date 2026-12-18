// v2.377 · 판매 진행 팝업 정리와 '이미지 보기'. 화면 동작은 sales-intake-dealer.browser.cjs가 실제 브라우저로 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = path => fs.readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const index = read('index.html'), intake = read('assets/snote-customer-intake.js'), viewer = read('assets/vehicle-image-viewer.js'), css = read('assets/sale-progress.css');

test('the request row offers 이미지 보기 and the sheet is not a top-layer dialog', () => {
  assert.match(intake, /button\('이미지 보기','snote-intake-button sale-doc-open'/);
  assert.doesNotMatch(intake, /첨부 서류 보기|신분증 확인/);
  assert.doesNotMatch(intake, /node\('dialog','snote-id-panel'\)/, 'a modal <dialog> would sit above the shared image viewer');
  assert.match(intake, /node\('div','snote-id-panel sale-doc-sheet'\)/);
});

test('images explicitly opt into shared viewer printing without download, and the 90-second limit is not extended', () => {
  assert.match(intake, /viewer\(\)\.open\(\{src,origin:open,isCurrent:\(\)=>viewing&&active\(\),printable:true,printKind:'intake',alt:label\}\)/);
  assert.doesNotMatch(intake, /viewer\(\)\.open\([^)]*download/);
  assert.equal((intake.match(/setTimeout\(closePanel,90000\)/g) || []).length, 1);
  assert.match(viewer, /downloadButton\.hidden=typeof download!=='function';/);
  assert.match(viewer, /downloadButton\.disabled=true;downloadButton\.hidden=false;/, 'other callers get the download button back');
});

test('Escape closes the viewer, then the sheet, then the sale popup — never two at once', () => {
  assert.match(intake, /window\.addEventListener\('keydown',onKey,true\)/);
  assert.match(intake, /if \(event\.key==='Escape'\) \{ event\.preventDefault\(\); event\.stopImmediatePropagation\(\); closePanel\(\); return; \}/);
  assert.match(intake, /if \(s\.photoPanel!==closePanel \|\| viewer\(\)\?\.active\(\)\) return;/);
  assert.match(index, /!document\.querySelector\('\.snote-id-panel'\)\)\{e\.stopImmediatePropagation\(\);closeSaleProgress\(\);\}/);
});

test('focus returns to this request’s button even after the 10-second refresh redraws the rows', () => {
  assert.match(intake, /view\.dataset\.requestId=String\(item\.id\)/);
  assert.match(intake, /b\.dataset\.requestId===String\(item\.id\)\)\)\|\|byId\('snote214-save-customer'\)/);
});

test('header actions carry visible labels and the new stylesheet loads last with matching cache keys', () => {
  for (const label of ['저장', '계약서', '인수증']) assert.match(index, new RegExp('<span class="snote-sale-action-label">' + label + '</span></button>'));
  const links = [...index.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map(m => m[1]);
  assert.equal(links.at(-1), 'assets/sale-progress.css?v=2.378');
  const release = index.match(/data-snote-release="([0-9.]+)"/)[1];
  assert(index.includes('<meta name="snote-deployment" content="' + release + '" />') && index.includes('assets/release-info.js?v=' + release), 'release markers agree');
  for (const key of ['assets/snote-customer-intake.js?v=2.384', 'assets/vehicle-image-viewer.js?v=2.384']) assert(index.includes(key), key);
  assert.match(css, /body:has\(#zc72-sale-modal:not\(\[hidden\]\)\) #zoom-overlay\[data-snote-image-viewer\]\.open\{z-index:2147483000!important\}/);
});

test('v2.378 · keyboard focus survives the background refresh, and small header controls get bigger touch areas', () => {
  assert.match(intake, /function rememberFocus\(s\)/);
  assert.match(intake, /rememberFocus\(s\);\n    for \(const item of s\.list\.querySelectorAll\('button'\)\) item\.disabled = s\.busy \|\| s\.reading;\n    restoreFocus\(s\);/);
  assert.match(intake, /row\.dataset\.requestId = String\(item\.id\)/);
  assert.match(css, /\.zc72-close::before\{content:'';position:absolute;inset:-7px/);
  assert.match(css, /#snote196-reset-btn::before\{content:'';position:absolute;inset:-8px -4px\}/);
});
