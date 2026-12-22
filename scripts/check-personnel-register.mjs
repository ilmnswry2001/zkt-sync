// Isolated, disposable PostgreSQL. No connection to a project or live database.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
const db = new PGlite();
const sql = readFileSync("supabase/migrations/20261223120000_personnel_register.sql", "utf8");
const types = readFileSync("src/integrations/supabase/types.ts", "utf8")
  .split("      employees: {")[1]
  .split("ComputedFields")[0];
const fields = [...types.matchAll(/^          (\w+):/gm)].map(
  ([, k]) =>
    k +
    " " +
    (k === "created_at"
      ? "timestamptz default now()"
      : k === "employee_import_data"
        ? "jsonb"
        : k === "id" || k === "department_id"
          ? "uuid"
          : k.endsWith("_expiry") ||
              ["hire_date", "last_working_day", "contract_end_date"].includes(k)
            ? "date"
            : "text"),
);
await db.exec(`create role authenticated;create role anon;create schema auth;create schema storage;
create function auth.uid() returns uuid language sql as $$select '00000000-0000-0000-0000-000000000001'::uuid$$;
create function public.is_admin(uuid) returns boolean language sql as $$select false$$;
create function public.can_manage_employee_documents() returns boolean language sql as $$select current_setting('test.hr')='yes'$$;
create table profiles(id uuid,allowed_sections text[]);
insert into profiles values(auth.uid(),array['/employees']);
create table employees(${fields.join(",")},primary key(id));
create table departments(id uuid,name text);
create table employee_documents(employee_id uuid,file_path text);
create table training_requests(employee_id uuid,course_type_id uuid,status text);
create table training_course_types(id uuid,name_ar text);
insert into training_course_types values(auth.uid(),'Safety');
insert into training_requests values(auth.uid(),auth.uid(),'completed');
create table employee_certifications(id uuid,employee_id uuid,certificate_no text,expiry_date date,renewed_from_id uuid);
create table storage.buckets(id text,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(name text,bucket_id text,owner_id text);
create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;
insert into employees(id,status,full_name,appointment_decision,safety_passport_expiry,employment_form) values(auth.uid(),'active','Test','123',current_date-2,'نعم'), (gen_random_uuid(),'inactive','Inactive',null,current_date-1,null);
grant usage on schema auth to authenticated;
grant select on all tables in schema public to authenticated;`);
const verify = readFileSync("scripts/verify-personnel-register.sql", "utf8");
await db.exec(verify);
await db.exec(sql);
await db.exec(verify);
const count = async (name) => (await db.query("select * from " + name)).rows.length;
await db.exec("set role authenticated;set test.hr='no'");
assert.equal(await count("personnel_register"), 0);
await assert.rejects(db.exec("insert into personnel_archive(kind,title) values ('folder','x')"));
await db.exec("set test.hr='yes'");
assert.equal(await count("personnel_register"), 2);
await db.exec(
  "insert into personnel_file_events(employee_id,medium,confirmed) values (auth.uid(),'digital',true),(auth.uid(),'paper',true),(auth.uid(),'paper',false)",
);
assert.deepEqual(
  (
    await db.query(
      "select digital,paper,rumaila_courses from personnel_register where status='active'",
    )
  ).rows[0],
  { digital: true, paper: false, rumaila_courses: "Safety" },
);
await assert.rejects(db.exec("delete from personnel_file_events"));
assert.equal(
  (await db.query("select personnel_week(now()-interval '1 day') as stats")).rows[0].stats.pending,
  1,
);
assert.equal(await count("personnel_expiries"), 1);
assert.equal(await count("personnel_books"), 1);
assert.equal(
  (await db.query("select paper_count from personnel_register where status='active'")).rows[0]
    .paper_count,
  1,
);
await db.exec(
  "insert into personnel_archive(kind,title,employee_id,number) values ('book','Test',auth.uid(),'456')",
);
assert.equal(await count("personnel_books"), 2);
await db.exec(
  "reset role; update profiles set allowed_sections=array['/other'];set role authenticated;",
);
assert.equal(await count("personnel_register"), 0);
assert.equal(await count("personnel_archive"), 0);
console.log("Personnel SQL fixture passed");
await db.close();
