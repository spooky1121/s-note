'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const company = {id:'a', name:'Synthetic', rrn_enabled:false};
const actor = {user_id:'me', company_id:'a', role:'dealer', active:true, display_name:'Dealer', phone:null};
const peer = {...actor, user_id:'peer', role:'admin', phone:'01000000000'};
const bundle = {userId:'me', active:true, company, members:[actor,peer]};
const ok = data => ({data,error:null});
const fail = code => ({data:null,error:{code}});

const roots = [path.resolve(__dirname,'..')];
if(process.env.CNOTE_ROOT) roots.push(path.resolve(process.env.CNOTE_ROOT));
for(const root of roots){
  const source = fs.readFileSync(path.join(root,'snote-app-cloud.js'),'utf8');
  const start = source.indexOf('async function readCompany(){');
  const end = source.indexOf('\n// Idle recovery ',start);
  assert(start>=0 && end>start);
  const create = new Function('S','ownerAlias',
    'let snote2184ProfileEpoch=0,snote2184ProfileState=null;\n'+source.slice(start,end)+'\nreturn readCompany;');
  const app = path.basename(root);
  function mock(reply){
    const calls = [];
    const client = {
      rpc(...args){
        assert.deepEqual(args,['snote_login_company']);
        calls.push('rpc');
        return typeof reply==='function' ? reply() : reply;
      },
      from(table){
        let fields;
        return {
          select(columns){ fields=columns;return this; },
          eq(){ return this; },
          single(){ return this; },
          maybeSingle(){ calls.push('self');return ok(actor); },
          then(resolve){
            if(table==='zc_companies'){ calls.push('company');resolve(ok(company)); }
            else if(fields.endsWith(',phone')){ calls.push('phone');resolve(fail('42501')); }
            else { calls.push('members');resolve(ok([actor])); }
          }
        };
      }
    };
    const S = {client,user:{id:'me'},companyOwners:new Map(),company:null,members:[],alias:null};
    return {S,calls,read:create(S,id=>'alias:'+id)};
  }
  test(app+' signs in with one scoped RPC and no follow-up table read',async()=>{
    const f = mock(ok(bundle));
    assert.equal(await f.read(),true);
    assert.deepEqual(f.calls,['rpc']);
    assert.deepEqual(f.S.company,company);
    assert.deepEqual(f.S.members,[actor,peer]);
    assert.equal(f.S.alias,'alias:me');
  });
  test(app+' preserves signup and inactive account handling',async()=>{
    const fresh = mock(ok(null)), inactive = mock(ok({userId:'me',active:false}));
    assert.equal(await fresh.read(),false);
    await assert.rejects(inactive.read(),/비활성화/);
    for(const f of [fresh,inactive]){
      assert.deepEqual(f.calls,['rpc']);
      assert.equal(f.S.company,null);
    }
  });
  test(app+' rejects foreign, inactive, duplicate or missing users and invalid roles before updating state',async()=>{
    for(const patch of [
      {userId:'peer'}, {company:{id:'foreign'}}, {members:[peer]}, {members:null}, {members:[actor,actor]},
      {members:[actor,{...peer,company_id:'foreign'}]}, {members:[actor,{...peer,active:false}]},
      {members:[{...actor,role:'unknown'}]}
    ]){
      const f = mock(ok({...bundle,...patch}));
      await assert.rejects(f.read(),/CONTEXT_CHANGED|INVALID_LOGIN_COMPANY/);
      assert.deepEqual(f.calls,['rpc']);
      assert.equal(f.S.company,null);
      assert.deepEqual(f.S.members,[]);
      assert.equal(f.S.alias,null);
    }
  });
  test(app+' only missing functions or schema use the old reads and optional phone retry',async()=>{
    for(const code of ['PGRST202','42883','PGRST204','42703']){
      const f = mock(fail(code));
      assert.equal(await f.read(),true);
      assert.deepEqual(f.calls,['rpc','self','company','phone','members']);
    }
    for(const code of ['42501','401','403','P0002','NETWORK']){
      const f = mock(fail(code));
      await assert.rejects(f.read(),{code});
      assert.deepEqual(f.calls,['rpc']);
    }
  });
  test(app+' drops late RPCs before adoption or fallback, even on a same-user retry',async()=>{
    for(const response of [ok(bundle),fail('PGRST202')]){
      const f = mock(response);
      const task = f.read();
      f.S.user={id:'new-user'};
      await assert.rejects(task,/CONTEXT_CHANGED/);
      assert.deepEqual(f.calls,['rpc']);
      assert.equal(f.S.company,null);
    }
    let finish;
    const first = new Promise(resolve=>{finish=resolve;});
    const f = mock(()=>f.calls.length===1 ? first : ok(null));
    const pending = f.read();
    assert.equal(await f.read(),false);
    finish(ok(bundle));
    await assert.rejects(pending,/CONTEXT_CHANGED/);
    assert.equal(f.S.company,null);
  });
}
