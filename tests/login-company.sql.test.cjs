'use strict';
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const {PGlite} = require('@electric-sql/pglite');

const file = '20261229052918_login_company.sql';
const sql = dir => fs.readFileSync(path.join(__dirname, '../supabase', dir, file), 'utf8');

test('Login company uses caller RLS, exact columns and active staff only', async () => {
  const db = new PGlite();
  const one = async statement => (await db.query(statement)).rows[0].result;
  const login = () => one('select public.snote_login_company() as result');
  async function signIn(id) {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id || '']);
    await db.exec('set role authenticated');
  }
  try {
    await db.exec(`
      create role authenticated;
      create role anon;
      create role service_role bypassrls;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as
        $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to authenticated;
      create table public.zc_companies(
        id uuid primary key, name text, rrn_enabled boolean, business_number text default 'private');
      create table public.zc_members(
        user_id uuid primary key, company_id uuid references public.zc_companies(id),
        role text, display_name text, active boolean, phone text, private_field text default 'private');
      alter table public.zc_companies enable row level security;
      alter table public.zc_members enable row level security;
      create function public.zc_is_member(c uuid) returns boolean language sql stable
        security definer set search_path='' as
        $$select exists(select 1 from public.zc_members where user_id=auth.uid() and company_id=c and active)$$;
      create policy company_read on public.zc_companies for select to authenticated
        using (public.zc_is_member(id));
      create policy member_read on public.zc_members for select to authenticated
        using (user_id=auth.uid() or public.zc_is_member(company_id));
      grant select(id,name,rrn_enabled) on public.zc_companies to authenticated;
      grant select(user_id,company_id,role,display_name,active,phone) on public.zc_members to authenticated;
    `);
    await db.exec(sql('migrations'));
    const a = {id:randomUUID(), name:'Company A', rrn_enabled:true};
    const b = {id:randomUUID(), name:'Company B', rrn_enabled:false};
    for (const company of [a,b]) {
      await db.query('insert into public.zc_companies(id,name,rrn_enabled) values($1,$2,$3)',Object.values(company));
    }
    const member = (company, role, active=true) => ({
      user_id:randomUUID(), company_id:company.id, role, display_name:role, active,
      phone:role==='admin' ? '01000000000' : null
    });
    const dealer = member(a,'dealer'), admin = member(a,'admin'), inactive = member(a,'dealer',false);
    const outsider = member(b,'accountant');
    for (const row of [dealer,admin,inactive,outsider]) {
      await db.query('insert into public.zc_members(user_id,company_id,role,display_name,active,phone) values($1,$2,$3,$4,$5,$6)',Object.values(row));
    }
    assert.equal(await one(`select not prosecdef and provolatile='s' and proconfig @> array['search_path=""'] as result
      from pg_proc where oid='public.snote_login_company()'::regprocedure`),true);
    for (const role of ['anon','service_role']) {
      await db.exec('set role '+role);
      await assert.rejects(login,{code:'42501'});
      await db.exec('reset role');
    }
    await signIn(null);
    assert.equal(await login(),null);
    await signIn(randomUUID());
    assert.equal(await login(),null);
    await signIn(inactive.user_id);
    assert.deepEqual(await login(),{userId:inactive.user_id,active:false});
    await signIn(outsider.user_id);
    assert.deepEqual(await login(),{userId:outsider.user_id,active:true,company:b,members:[outsider]});
    await signIn(dealer.user_id);
    const result = await login();
    result.members.sort((x,y) => x.role.localeCompare(y.role));
    assert.deepEqual(result,{userId:dealer.user_id,active:true,company:a,members:[admin,dealer]});

    // Tightening either underlying policy must affect the RPC immediately.
    await db.exec(`reset role;
      create policy own_only on public.zc_members as restrictive for select to authenticated using(user_id=auth.uid());
      set role authenticated;`);
    assert.deepEqual((await login()).members,[dealer]);
    await db.exec(`reset role;
      create policy no_company on public.zc_companies as restrictive for select to authenticated using(false);
      set role authenticated;`);
    await assert.rejects(login,{code:'P0002'});
    await db.exec('reset role');
    await db.exec(sql('rollbacks'));
    assert.equal(await one("select to_regprocedure('public.snote_login_company()') as result"),null);
    assert.equal(await one('select count(*)::int as result from public.zc_members'),4);
    await db.exec(sql('migrations'));
    await signIn(inactive.user_id);
    assert.deepEqual(await login(),{userId:inactive.user_id,active:false});
  } finally {
    await db.close();
  }
});
