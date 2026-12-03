import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const { PGlite } = await import(process.env.PGLITE_MODULE ?? "@electric-sql/pglite");

test("vehicle tracking enforces posts, access, direction and retry identity", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role authenticated; create role anon; create schema auth;
      create type app_role as enum ('hr','admin','site_admin');
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;
      create table user_roles(user_id uuid,role app_role);
      create function has_role(uuid,app_role) returns boolean language sql security definer as
        $$select exists(select from public.user_roles where user_id=$1 and role=$2)$$;
      create function is_admin(uuid) returns boolean language sql as $$select public.has_role($1,'admin')$$;
      create table vehicles(id uuid primary key,name text,vehicle_no text,is_active boolean default true);
      create table profiles(id uuid primary key,full_name text);
      create table sites(id uuid primary key,name text,ctr_code text);
      create table daily_workshops(id uuid primary key,name text);
      grant usage on schema auth to authenticated;
    `);
    for (const file of ["20261203120000_vehicle_guard_role","20261203121000_vehicle_tracking"]) {
      await db.exec(await readFile(new URL("../migrations/"+file+".sql",import.meta.url),"utf8"));
    }
    const [guard, other, admin, hr, site, workshop, vehicle, first, second, third] =
      Array.from({length:10}, () => crypto.randomUUID());
    for (const [id,role] of [[guard,"security_guard"],[other,"site_admin"],[hr,"hr"],[admin,"admin"]]) {
      await db.query("insert into auth.users values ($1)",[id]);
      await db.query("insert into user_roles values ($1,$2)",[id,role]);
    }
    await db.query("insert into sites values ($1,'موقع','CTR')",[site]);
    await db.query("insert into daily_workshops values ($1,'ورشة')",[workshop]);
    await db.query("insert into vehicles(id,name,vehicle_no) values ($1,'سيارة','V1')",[vehicle]);
    const login = id => db.query("select set_config('test.uid',$1,false)",[id]);
    await db.exec("set role authenticated");
    await login(admin);
    await db.query("insert into vehicle_tracking_posts(user_id,site_id) values ($1,$2)",[guard,site]);
    await db.query("insert into vehicle_tracking_posts(user_id,workshop_id) values ($1,$2)",[other,workshop]);
    await login(hr);
    const token=(await db.query("insert into vehicle_tracking_codes(vehicle_id) values ($1) returning token",[vehicle])).rows[0].token;
    const scan=(dir,id)=>db.query("select * from scan_vehicle($1,$2,$3)",[token,dir,id]);
    const history=async()=>(await db.query("select id from vehicle_movements")).rows;
    await assert.rejects(scan("in",first),{code:"42501"});
    await login(guard);
    assert.equal((await db.query("select * from vehicle_tracking_codes")).rows.length,0);
    assert.equal((await scan("in",first)).rows[0].location_name,"موقع");
    await scan("in",first);
    await assert.rejects(scan("in",second),/سبق/);
    const exit=(await scan("out",second)).rows[0];
    assert.ok(exit.arrived_at);
    await assert.rejects(scan("out",third),/لا يوجد/);
    await assert.rejects(db.exec("delete from vehicle_movements"),{code:"42501"});
    await login(other);
    assert.equal((await history()).length,0);
    await scan("in",third);
    assert.equal((await history()).length,1);
    await login(hr);
    assert.equal((await history()).length,3);
  } finally { await db.close(); }
});
