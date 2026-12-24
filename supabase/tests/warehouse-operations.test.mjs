import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const { PGlite } = await import(process.env.PGLITE_MODULE ?? "@electric-sql/pglite");
const sqlFile = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("keeper can count signed stock, search the full directory, and return only source custody", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; grant usage on schema auth to authenticated;
      create function auth.uid() returns uuid language sql as $$select current_setting('test.uid',true)::uuid$$;
      create table user_roles(user_id uuid,role text);
      create function has_role(uuid,text) returns boolean language sql security definer set search_path=public as
        $$select exists(select from user_roles where user_id=$1 and role=$2)$$;
      create table sites(id uuid primary key);
      create table employees(id uuid primary key default gen_random_uuid(),full_name text,employee_no text,status text);
      grant select on employees to authenticated;
      insert into employees(full_name,employee_no,status) select 'موظف '||n,n::text,'active' from generate_series(1,1115)n;
    `);
    await db.exec(await sqlFile("../../drizzle/migrations/0005_warehouses.sql"));
    await db.exec("alter table stock_movements add column material_request_id uuid");
    const material = await sqlFile("../migrations/20261012100000_material_requests.sql");
    const trigger = material.indexOf(
      "CREATE OR REPLACE FUNCTION public.stock_movement_prevent_negative_balance()",
    );
    await db.exec(
      material.slice(trigger, material.indexOf("ALTER TABLE public.stock_movements", trigger)),
    );
    const [keeper, other, wh, dest, item] = Array.from({ length: 5 }, () => crypto.randomUUID());
    const scalar = async (sql, params = []) =>
      Object.values((await db.query(sql, params)).rows[0])[0];
    await db.query("insert into user_roles values ($1,'warehouse_keeper')", [keeper]);
    await db.query("insert into warehouses(id,name) values ($1,'أ'),($2,'ب')", [wh, dest]);
    await db.query(
      "insert into warehouse_items(id,name,kind,unit_cost) values ($1,'عدة','tool',15)",
      [item],
    );
    const old = await scalar(
      "insert into stock_movements(warehouse_id,item_id,movement_type,qty_delta,material_request_id) values ($1,$2,'in',1,gen_random_uuid()) returning id",
      [wh, item],
    );
    // More than the former client cap, with a non-zero net balance in a different warehouse.
    await db.query(
      "insert into stock_movements(warehouse_id,item_id,movement_type,qty_delta) select $1,$2,'in',1 from generate_series(1,5001)",
      [dest, item],
    );
    const preserved = await sqlFile("../../drizzle/migrations/0014_warehouse_operations.sql");
    await db.exec(preserved.split("\n").slice(1).map((line) => line.startsWith("-- ") ? line.slice(3) : line).join("\n"));
    await db.query("select set_config('test.uid',$1,false)", [keeper]);
    await db.exec("set role authenticated");
    const emp = await scalar("select id from warehouse_employee_search('1115')");
    assert.ok(emp);
    assert.equal(await scalar("select unit_cost from stock_movements where id=$1", [old]), null);
    const movement = (warehouse, type, qty) =>
      scalar(
        "insert into stock_movements(warehouse_id,item_id,employee_id,movement_type,qty_delta) values ($1,$2,$3,$4,$5) returning unit_cost",
        [warehouse, item, emp, type, qty],
      );
    assert.equal(Number(await movement(wh, "in", 10)), 15);
    assert.equal(Number(await movement(wh, "tool_out", -3)), 15);
    await db.query("update warehouse_items set unit_cost=20 where id=$1", [item]);
    assert.equal(
      Number(await scalar("select unit_cost from stock_movements where movement_type='tool_out'")),
      15,
    );
    await assert.rejects(movement(dest, "tool_back", 1), /العهدة/);
    await assert.rejects(movement(wh, "tool_back", 4), /العهدة/);
    assert.equal(Number(await movement(wh, "tool_back", 1)), 20);
    assert.equal(Number(await scalar("select qty from warehouse_tool_custody()")), 2);
    await assert.rejects(movement(wh, "issue", -99), /الرصيد/);
    const count = (lines) =>
      scalar("select post_stock_count($1,'test',$2::jsonb)", [wh, JSON.stringify(lines)]);
    await assert.rejects(
      count([
        { item_id: item, actual_qty: 2 },
        { item_id: crypto.randomUUID(), actual_qty: 1 },
      ]),
      /جرد/,
    );
    assert.equal(Number(await scalar("select count(*) from stock_counts")), 0);
    assert.equal(
      Number(
        await scalar("select qty from warehouse_stock_balances() where warehouse_id=$1", [wh]),
      ),
      9,
    );
    const countId = await count([{ item_id: item, actual_qty: 7 }]);
    assert.equal(await scalar("select status from stock_counts where id=$1", [countId]), "approved");
    assert.equal(
      Number(await scalar("select qty_delta from stock_movements where count_id=$1", [countId])),
      -2,
    );
    assert.equal(
      Number(await scalar("select qty from warehouse_balance_report($1,'عدة')", [dest])),
      5001,
    );
    assert.equal(
      Number(await scalar("select qty from warehouse_balance_report($1,'عدة')", [wh])),
      7,
    );
    assert.equal(
      Number(await scalar("select stock_value from warehouse_metrics()")),
      (5001 + 7) * 20,
    );
    const site = crypto.randomUUID();
    await db.exec("reset role");
    await db.query("insert into sites values($1)", [site]);
    await db.query(
      "insert into stock_movements(warehouse_id,item_id,site_id,movement_type,qty_delta) values ($1,$2,$3,'issue',-2)",
      [wh, item, site],
    );
    await db.query("update warehouse_items set unit_cost=45 where id=$1", [item]);
    assert.equal(
      Number(
        await scalar("select cost from site_material_issue_costs($1,null,current_date)", [site]),
      ),
      40,
    );
    await db.exec("set role authenticated");
    await db.query("select set_config('test.uid',$1,false)", [other]);
    await assert.rejects(count([{ item_id: item, actual_qty: 9 }]), /غير مصرح/);
    await assert.rejects(movement(wh, "in", 1), /row-level security/);
  } finally {
    await db.close();
  }
});
