#!/usr/bin/env node
// Publish one Korean release note and move the web and operator version markers together.
import { readFileSync, writeFileSync } from 'node:fs';
import { operatorUpdates } from '../functions/_shared/operator-updates.mjs';

const [title, ...changes] = process.argv.slice(2).map(value => value.trim());
if (!title || !changes.length || [title, ...changes].some(text => !text || /[\u0000-\u001f]/u.test(text))) {
  console.error('node scripts/record-release.mjs "업데이트 제목" "첫 번째 변경 내용" ["추가 변경 내용" ...]');
  process.exit(1);
}
const previous = operatorUpdates[0].version;
const [major, minor] = previous.split('.');
const version = major + '.' + (Number(minor) + 1);
const date = new Intl.DateTimeFormat('sv-SE', { timeZone:'Asia/Seoul' }).format(new Date());
const entry = { version, date, title, changes };
const file = path => new URL('../' + path, import.meta.url);
const main = file('index.html'), operator = file('operator.html'), log = file('functions/_shared/operator-updates.mjs');

function bump(html, prefix) {
  const old = prefix + previous + '"';
  if (html.split(old).length !== 2) throw new Error('기존 버전과 화면의 버전이 일치하지 않습니다. ' + old);
  return html.replace(old, prefix + version + '"');
}
const marker = 'data-snote-release="';
let home = bump(readFileSync(main, 'utf8'), marker);
home = bump(home, 'name="snote-deployment" content="');
home = bump(home, 'assets/release-info.js?v=');
const consolePage = bump(readFileSync(operator, 'utf8'), marker);
const source = readFileSync(log, 'utf8');
const start = 'export const operatorUpdates = [\n';
if (!source.startsWith(start)) throw new Error('업데이트 로그 형식을 확인해 주세요.');
const updated = start + '  ' + JSON.stringify(entry) + ',\n' + source.slice(start.length);

writeFileSync(log, updated);
writeFileSync(main, home);
writeFileSync(operator, consolePage);
console.log('v' + version + ' · ' + date + ' · ' + title);
