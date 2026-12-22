import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const db = new PGlite();
const id = (i) => "00000000-0000-4000-8000-" + String(i).padStart(12, "0");
const [a, b, c, d] = [1, 2, 3, 4].map(id);
await db.exec(`create role authenticated;create role anon;create schema auth;create schema storage;
create table public.profiles(id uuid primary key,full_name text,allowed_sections text[]);
create table public.departments(id uuid primary key,name text);
create table public.user_roles(user_id uuid,role text);
create table public.user_departments(user_id uuid,department_id uuid);
create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;
create function public.is_admin(uuid) returns boolean language sql as $$select false$$;
create table storage.buckets(id text,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(bucket_id text,name text,owner_id text);
alter table storage.objects enable row level security;
grant usage on schema storage,auth to authenticated;
grant select,insert on storage.objects to authenticated;
insert into profiles values('${a}','A',null),('${b}','B',array['/quick-chat']),('${c}','C',null);
insert into user_roles values ('${a}','hr'),('${c}','supervisor');
insert into departments values('${d}','Ops');
insert into user_departments values ('${a}','${d}'),('${b}','${d}');`);
const verify = readFileSync("scripts/verify-quick-chat.sql", "utf8");
await db.exec(verify);
await db.exec(readFileSync("supabase/migrations/20261223130000_quick_chat.sql", "utf8"));
await db.exec(verify);
const login = (uid) => db.exec(`set role authenticated; set test.uid='${uid}'`);
const call = async (action, args = {}) =>
  (
    await db.query("select public.quick_chat_api($1,$2::jsonb) as res", [
      action,
      JSON.stringify(args),
    ])
  ).rows[0].res;
await login(a);
const room = await call("create", { kind: "direct", ids: [b] });
const group = await call("create", { kind: "group", ids: [b, c], title: "Team" });
const department = await call("create", { kind: "department", department: d });
const msg = { room, body: "hello", nonce: id(9), kind: "text" };
await call("send", msg);
await call("send", msg);
const path = room + "/" + a + "/" + id(10);
await db.exec(`insert into storage.objects values('quick-chat','${path}','${a}')`);
await call("send", { room, kind: "file", path, nonce: id(10), filename: "test.pdf" });
await login(b);
assert.equal(await call("create", { kind: "direct", ids: [a] }), room);
assert.equal((await call("inbox")).unread, 2);
await call("mute", { room, value: true });
assert.equal((await call("summary")).alert, null);
await call("pin", { room, value: true });
assert.equal((await call("info", { room })).pinned, true);
assert.equal((await call("history", { room, q: "hello" })).length, 1);
const page = await call("create", { kind: "page", page: "/tasks", title: "Tasks", ids: [a] });
assert.equal((await call("info", { room: page })).page_path, "/tasks");
assert.equal((await call("history", { room })).length, 2);
assert.equal((await db.query("select * from storage.objects")).rows.length, 1);
await call("read", { room, message: 2 });
assert.equal((await call("summary")).unread, 0);
await call("star", { room, message: 1, value: true });
assert.equal((await call("history", { room, kind: "stars" })).length, 1);
await call("like", { room, message: 1, value: true });
assert.equal((await call("likes", { room, message: 1 }))[0].id, b);
await call("send", { ...msg, message: 1, nonce: id(30) });
const reply = (await call("history", { room })).at(-1);
assert.equal(reply.quote, "hello");
for (const message of [1, 2]) await call("highlight", { room, message, value: true });
await assert.rejects(call("highlight", { room, message: reply.id, value: true }));
assert.equal((await call("history", { room, kind: "pinned" })).length, 2);
await call("send", { room: department, kind: "buzz", nonce: id(22) });
await assert.rejects(call("send", { room: department, kind: "buzz", nonce: id(23) }));
await assert.rejects(call("send", { ...msg, room: group, message: 1, nonce: id(20) }));
await login(c);
await assert.rejects(call("likes", { room, message: 1 }));
assert.equal((await db.query("select * from storage.objects")).rows.length, 0);
await assert.rejects(call("history", { room }));
await assert.rejects(call("send", { ...msg, nonce: id(12) }));
await assert.rejects(call("members", { room: department }));
assert.equal((await call("members", { room: group })).length, 3);
await db.exec(
  `reset role;delete from user_departments where user_id='${b}';update public.profiles set allowed_sections=array['/tasks'] where id='${c}'`,
);
await login(b);
await assert.rejects(call("history", { room: department }));
await login(c);
await assert.rejects(call("inbox"));
await db.close();
console.log(
  "Chat access, files, duplicate send, group, department removal, mute scope, buzz, unread and saved messages passed",
);
