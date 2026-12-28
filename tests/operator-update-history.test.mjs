import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFileSync, copyFileSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { operatorUpdates } from '../functions/_shared/operator-updates.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const exec=promisify(execFile);
const historyFile = 'functions/_shared/operator-updates.mjs';
const script = 'scripts/record-release.mjs';
const read = (dir, file) => readFileSync(join(dir,file),'utf8');
const help = '버전과 변경 내용을 함께 기록하려면 node scripts/record-release.mjs "제목" "변경 내용"을 실행하세요.';

function checkVersions(dir, version) {
  const home = read(dir,'index.html');
  const operator = read(dir,'operator.html');
  for (const html of [home,operator]) assert.equal(html.match(/data-snote-release="([^"]+)"/)?.[1],version,help);
  assert.equal(home.match(/name="snote-deployment" content="([^"]+)"/)?.[1],version,help);
  assert.equal(home.match(/assets\/release-info\.js\?v=([^"]+)"/)?.[1],version,help);
}

test('release notes match the deployed version and form a newest-first history',()=>{
  checkVersions(root,operatorUpdates[0].version);
  let previous;
  for(const entry of operatorUpdates){
    assert.deepEqual(Object.keys(entry).sort(),['changes','date','title','version']);
    assert.match(entry.version,/^\d+\.\d+$/);
    assert.match(entry.date,/^\d{4}-\d\d-\d\d$/);
    assert.equal(new Date(entry.date).toISOString().slice(0,10),entry.date);
    assert(entry.title.trim() && entry.changes.length && entry.changes.every(change=>change.trim()));
    if(previous){
      const [major, minor]=entry.version.split('.').map(Number);
      const [nextMajor, nextMinor]=previous.version.split('.').map(Number);
      assert(nextMajor>major || nextMajor===major && nextMinor===minor+1,help);
      assert(entry.date<=previous.date);
    }
    previous=entry;
  }
});

test('one release command advances both pages and adds one dated note without losing history',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'snote-release-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  for(const folder of ['functions/_shared','scripts'])mkdirSync(join(dir,folder),{recursive:true});
  for(const file of ['index.html','operator.html',historyFile,script])copyFileSync(join(root,file),join(dir,file));
  const run=(...args)=>exec(process.execPath,[script,...args],{cwd:dir});
  await assert.rejects(run('제목만'),{code:1});
  checkVersions(dir,operatorUpdates[0].version);
  await run('테스트 배포','목록 검색을 개선했습니다.','이전 기록을 유지합니다.');
  const {operatorUpdates:next}=await import(pathToFileURL(join(dir,historyFile)));
  assert.deepEqual(next.slice(1),operatorUpdates);
  assert.equal(next[0].title,'테스트 배포');
  assert.deepEqual(next[0].changes,['목록 검색을 개선했습니다.','이전 기록을 유지합니다.']);
  assert.notEqual(next[0].version,operatorUpdates[0].version);
  assert.match(next[0].date,/^\d{4}-\d\d-\d\d$/);
  checkVersions(dir,next[0].version);
});

// The PR workflow fetches its base into FETCH_HEAD before running this suite.
// A new release must preserve older entries even if the version was bumped by hand.
test('release PRs keep the existing history and include the changes being shipped',{
  skip:process.env.GITHUB_EVENT_NAME!=='pull_request'
},async()=>{
  const git=async(...args)=>(await exec('git',args,{cwd:root,encoding:'utf8'})).stdout;
  const files=(await git('diff','--name-only','FETCH_HEAD','HEAD')).trim().split('\n');
  if(!files.some(file=>/^(assets\/|functions\/|supabase\/migrations\/|services\/|[^/]+\.(html|js|webmanifest)$|_headers$)/.test(file)))return;
  assert(files.includes(historyFile),help);
  if(!(await git('ls-tree','--name-only','FETCH_HEAD','--',historyFile)).trim())return;
  const old=await git('show','FETCH_HEAD:'+historyFile);
  const entries=JSON.parse(old.slice(old.indexOf('['),old.lastIndexOf(']')+1));
  assert(operatorUpdates.length>entries.length,help);
  assert.deepEqual(operatorUpdates.slice(-entries.length),entries,'이전 업데이트 로그가 변경되거나 삭제되었습니다.');
});
