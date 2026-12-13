import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const { PGlite } = await import(process.env.PGLITE_MODULE ?? "@electric-sql/pglite");
const readSql = (path) => readFile(new URL(path, import.meta.url), "utf8");
const baseline = "../migrations/20261012100000_material_requests.sql";
const migration = "../migrations/20261213130000_stock_batch_workflow_fix.sql";
const preflight = "./stock-batch-workflow-readonly.sql";
const id = (value) => `00000000-0000-4000-8000-${String(value).padStart(12, "0")}`;

test("warehouse receipts proceed by sent batch, with unchanged workflow roles and atomic updates",
  () => verifyBatchWorkflow(false));
test("batch workflow preserves the authenticated exclusion approver from Drizzle 0012",
  () => verifyBatchWorkflow(true));

async function verifyBatchWorkflow(hardened) {
  const db = new PGlite();
  const [admin, procurement, keeper, outsider] = [1, 2, 3, 4].map(id);
  const [department, site, warehouse, stockItem] = [5, 6, 7, 8].map(id);
  const checkSql = await readSql(preflight);
  const migrationSql = await readSql(migration);
  const one = async (sql, values = []) => (await db.query(sql, values)).rows[0];
  const value = async (sql, values = []) => Object.values(await one(sql, values))[0];
  const as = (actor) => db.query("select set_config('test.uid',$1,false)", [actor]);
  const workflow = () => value(checkSql);
  const state = (requestId) => value("select status from material_requests where id=$1", [requestId]);
  const stock = (requestId) => value(
    "select coalesce(sum(qty_delta),0)::int from stock_movements where material_request_id=$1",
    [requestId],
  );
  const receiptCount = (requestId) => value(
    "select count(*)::int from material_request_receipts where request_id=$1", [requestId],
  );

  try {
    assert.equal(await workflow(), "REVIEW");
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('test.uid', true), '')::uuid
      $$;
      create table public.departments(id uuid primary key,name text);
      create table public.sites(id uuid primary key,name text);
      create table public.profiles(id uuid primary key,email text,full_name text);
      create table public.user_roles(user_id uuid,role text);
      create table public.form_role_assignments(user_id uuid,role text);
      create table public.user_departments(user_id uuid,department_id uuid);
      create table public.department_managers(user_id uuid,department_id uuid);
      create table public.employees(id uuid primary key,email text,status text,department_id uuid);
      create table public.warehouses(id uuid primary key,name text,is_main boolean,is_active boolean);
      create table public.warehouse_items(id uuid primary key default gen_random_uuid(),
        name text,kind text,unit text,is_active boolean default true);
      create table public.stock_movements(id uuid primary key default gen_random_uuid(),
        warehouse_id uuid,item_id uuid,movement_type text,qty_delta numeric,movement_date date,
        site_id uuid,notes text,created_by uuid);
      create function public.has_role(uuid,text) returns boolean language sql stable as $$
        select exists(select from user_roles where user_id=$1 and role=$2)
      $$;
      create function public.is_admin(uuid) returns boolean language sql stable as $$
        select public.has_role($1,'admin')
      $$;
      create function public.has_form_role(uuid,text) returns boolean language sql stable as 'select false';
      create function public.can_access_department(uuid,uuid) returns boolean language sql stable as 'select false';
      insert into auth.users values ('${admin}'),('${procurement}'),('${keeper}'),('${outsider}');
      insert into public.profiles select id,'fixture@example.test','حساب تجريبي' from auth.users;
      insert into public.user_roles values ('${admin}','admin'),('${procurement}','procurement_officer'),
        ('${keeper}','warehouse_keeper');
      insert into public.departments values ('${department}','قسم تجريبي');
      insert into public.sites values ('${site}','موقع تجريبي');
      insert into public.warehouses values ('${warehouse}','مخزن تجريبي',true,true);
      insert into public.warehouse_items(id,name,kind,unit) values ('${stockItem}','صنف تجريبي','material','قطعة');
    `);
    await db.exec(await readSql(baseline));
    if (hardened) {
      // Exercise the actual receipt change without requiring the unrelated ERP modules.
      const security = await readSql("../../drizzle/migrations/0012_security_self_dealing_identity_hardening.sql");
      const block = security.match(/d := pg_get_functiondef\('public\.material_request_receive_batch\([\s\S]*?EXECUTE d;/)?.[0];
      assert.ok(block, "Expected the receipt approval change in Drizzle 0012");
      await db.exec(`DO $fixture$ DECLARE d text; o text; BEGIN ${block} END $fixture$;`);
    }
    const originalSend = await value("select pg_get_functiondef('public.material_request_send_purchase_batch(uuid)'::regprocedure)");
    const before = await one(checkSql);
    assert.equal(before.stock_batch_workflow, "READY");
    assert.equal(before.send_rpc, "BASELINE");
    assert.equal(before.receive_rpc, hardened ? "BASELINE_HARDENED" : "BASELINE");
    if (hardened) assert.equal(before.receive_hash, "8430270ecd56098f2d932d01544465b6");

    async function makeRequest(quantity = 10) {
      await as(admin);
      const request = await value(
        "select material_request_create('material',$1,$2,'طلب تجريبي',null,$3,true)",
        [site, department, JSON.stringify([{ item_name: "صنف تجريبي", unit: "قطعة", quantity }])],
      );
      const item = await value("select id from material_request_items where request_id=$1", [request.id]);
      await value("select material_request_planning_review($1,'approve',null,$2)", [
        request.id, JSON.stringify([{ id: item, approved_qty: quantity }]),
      ]);
      await as(keeper);
      await value("select material_request_warehouse_review($1,$2)", [
        request.id,
        JSON.stringify([{ id: item, warehouse_id: warehouse, warehouse_item_id: stockItem, issue_qty: 0, purchase_qty: quantity }]),
      ]);
      return { requestId: request.id, item };
    }
    async function addBatch({ requestId, item }, quantity) {
      await as(procurement);
      const batch = await value(
        "select material_request_add_purchase_batch($1,'مجهز تجريبي',null,current_date,null,$2)",
        [requestId, JSON.stringify([{ id: item, quantity }])],
      );
      return { batchId: batch.id, lineId: await value(
        "select id from material_procurement_batch_items where batch_id=$1", [batch.id],
      ) };
    }
    const send = ({ batchId }) => value("select material_request_send_purchase_batch($1)", [batchId]);
    const receive = ({ batchId, lineId }, quantity, identity, extra = {}) => value(
      "select material_request_receive_batch($1,$2,$3,null,$4)",
      [batchId, warehouse, id(identity),
        JSON.stringify([{ batch_item_id: lineId, received_qty: quantity, warehouse_item_id: stockItem, ...extra }])],
    );

    // A clean fixture demonstrates the two ordinary workflow failures without modifying guards.
    const staged = await makeRequest();
    const first = await addBatch(staged, 4);
    assert.equal((await send(first)).request_status, "purchasing");
    await as(keeper);
    await assert.rejects(receive(first, 4, 20), /ليس في مرحلة الاستلام/);
    assert.equal(await stock(staged.requestId), 0);

    const noEarlyReceipt = await makeRequest(6);
    const finalOnlyBatch = await addBatch(noEarlyReceipt, 6);
    await assert.rejects(send(finalOnlyBatch), /تغيير حالة الطلب متاح عبر إجراءات دورة العمل فقط/);
    assert.equal(await state(noEarlyReceipt.requestId), "purchasing");
    assert.equal(await value("select status from material_procurement_batches where id=$1", [finalOnlyBatch.batchId]), "draft");

    // A failed post-check must roll back both replacements.
    const incorrectResult = migrationSql.replace("  -- Status updates still", "  -- Changed statement still");
    assert.notEqual(incorrectResult, migrationSql);
    await assert.rejects(db.exec(incorrectResult), /workflow verification failed/);
    await db.exec("ROLLBACK");
    assert.deepEqual(await one(checkSql), before);

    await db.exec(migrationSql);
    const after = await one(checkSql);
    assert.equal(after.stock_batch_workflow, "APPLIED");
    assert.equal(after.send_rpc, "FIXED");
    assert.equal(after.receive_rpc, hardened ? "FIXED_HARDENED" : "FIXED");
    assert.equal(await value("select has_function_privilege('authenticated','public.material_request_receive_batch(uuid,uuid,uuid,text,jsonb)','EXECUTE')"), true);
    assert.equal(await value("select has_function_privilege('anon','public.material_request_receive_batch(uuid,uuid,uuid,text,jsonb)','EXECUTE')"), false);

    // Receipt and purchasing proceed independently even against the same request item.
    const unreceivedSent = (requestId) => value(`
      select coalesce(sum(i.purchased_qty - coalesce((
        select sum(ri.received_qty) from material_request_receipt_items ri where ri.batch_item_id=i.id
      ),0)),0)::int
      from material_procurement_batch_items i join material_procurement_batches b on b.id=i.batch_id
      where b.request_id=$1 and b.status='sent_to_warehouse'
    `, [requestId]);
    await as(outsider);
    await assert.rejects(receive(first, 2, 20), /لمسؤول المخازن/);
    await as(keeper);
    const receivedTwo = await receive(first, 2, 20, { shortage_reason: "وصلت قطعتان فقط" });
    assert.equal(receivedTwo.duplicate, false);
    assert.equal(await stock(staged.requestId), 2);
    assert.equal(await state(staged.requestId), "partially_received");
    assert.equal(await unreceivedSent(staged.requestId), 2);
    assert.deepEqual(await receive(first, 2, 20), { id: receivedTwo.id, duplicate: true });
    assert.equal(await receiptCount(staged.requestId), 1);
    await assert.rejects(receive(first, 3, 25), /الكمية المستلمة تتجاوز/);
    assert.equal(await stock(staged.requestId), 2);

    const last = await addBatch(staged, 6);
    assert.equal(await stock(staged.requestId), 2);
    assert.equal(await unreceivedSent(staged.requestId), 2);
    await as(keeper);
    await assert.rejects(receive(last, 6, 21), /غير جاهزة للاستلام/);
    await assert.rejects(send(last), /لمسؤول المشتريات/);
    await as(procurement);
    assert.equal((await send(last)).request_status, "partially_received");
    assert.equal(await stock(staged.requestId), 2);
    assert.equal(await unreceivedSent(staged.requestId), 8);
    await as(keeper);
    assert.equal((await receive(last, 6, 21)).duplicate, false);
    assert.equal(await stock(staged.requestId), 8);
    assert.equal(await unreceivedSent(staged.requestId), 2);
    assert.equal((await receive(first, 2, 27)).duplicate, false);
    assert.equal(await stock(staged.requestId), 10);
    assert.equal(await unreceivedSent(staged.requestId), 0);
    assert.equal(await receiptCount(staged.requestId), 3);
    assert.equal(await state(staged.requestId), "received");

    // The final-batch transition also works from purchasing without early receipt.
    await as(procurement);
    assert.equal((await send(finalOnlyBatch)).request_status, "pending_receipt");
    assert.equal(await state(noEarlyReceipt.requestId), "pending_receipt");
    await as(keeper);
    assert.equal((await receive(finalOnlyBatch, 6, 22)).duplicate, false);
    assert.equal(await state(noEarlyReceipt.requestId), "received");

    const closed = await makeRequest();
    const sentBeforeClose = await addBatch(closed, 4);
    assert.equal((await send(sentBeforeClose)).request_status, "purchasing");
    const draftBeforeClose = await addBatch(closed, 6);
    await as(admin);
    await value("select material_request_close($1,'أغلق الطلب التجريبي')", [closed.requestId]);
    await as(procurement);
    await assert.rejects(send(draftBeforeClose), /الطلب مغلق/);
    await as(keeper);
    await assert.rejects(receive(sentBeforeClose, 4, 23), /الطلب مغلق/);
    assert.equal(await state(closed.requestId), "closed");
    assert.equal(await stock(closed.requestId), 0);
    assert.equal(await receiptCount(closed.requestId), 0);

    // An early "did not arrive" entry is not stock and does not finish procurement.
    const delayed = await makeRequest();
    const delayedFirst = await addBatch(delayed, 4);
    assert.equal((await send(delayedFirst)).request_status, "purchasing");
    await as(keeper);
    await receive(delayedFirst, 0, 24, { did_not_arrive: true, shortage_reason: "دفعة متأخرة" });
    assert.equal(await stock(delayed.requestId), 0);
    assert.equal(await state(delayed.requestId), "purchasing");
    await receive(delayedFirst, 4, 26);
    assert.equal(await stock(delayed.requestId), 4);
    assert.equal(await state(delayed.requestId), "partially_received");

    // An ordinary cancellation at Planning never enables procurement or creates stock.
    await as(admin);
    const cancelled = await value(
      "select material_request_create('material',$1,$2,'طلب يلغى',null,$3,true)",
      [site, department, JSON.stringify([{ item_name: "صنف تجريبي", unit: "قطعة", quantity: 3 }])],
    );
    const cancelledItem = await value("select id from material_request_items where request_id=$1", [cancelled.id]);
    await value("select material_request_cancel($1)", [cancelled.id]);
    await assert.rejects(addBatch({ requestId: cancelled.id, item: cancelledItem }, 3), /ليس في مرحلة المشتريات/);
    assert.equal(await state(cancelled.id), "cancelled");
    assert.equal(await stock(cancelled.id), 0);

    if (hardened) {
      const exclusion = await makeRequest(2);
      const batch = await addBatch(exclusion, 2);
      await send(batch);
      await as(keeper);
      await assert.rejects(receive(batch, 0, 80, {
        exclusion_reason: "استبعاد تجريبي", approved_by: admin,
      }), /الاستبعاد يحتاج/);
      assert.equal(await receiptCount(exclusion.requestId), 0);
      await as(admin);
      const accepted = await receive(batch, 0, 81, { exclusion_reason: "استبعاد تجريبي" });
      assert.equal(await value(
        "select exclusion_approved_by from material_request_receipt_items where receipt_id=$1",
        [accepted.id],
      ), admin);
      assert.equal(await stock(exclusion.requestId), 0);
    }

    // An already-applied migration leaves the functions and purchase records untouched.
    const revisions = () => value(`select string_agg(xmin::text, ',' order by oid) from pg_proc
      where oid in ('public.material_request_send_purchase_batch(uuid)'::regprocedure,
                    'public.material_request_receive_batch(uuid,uuid,uuid,text,jsonb)'::regprocedure)`);
    const installed = await revisions();
    await db.exec(migrationSql);
    assert.deepEqual(await one(checkSql), after);
    assert.equal(await revisions(), installed);
    assert.equal(await stock(staged.requestId), 10);
    assert.equal(await receiptCount(staged.requestId), 3);

    // Neither a mixed deployment nor a locally modified receipt is safe to replace.
    const expectReview = async () => {
      const result = await one(checkSql);
      assert.equal(result.stock_batch_workflow, "REVIEW");
      await assert.rejects(db.exec(migrationSql), /Stock batch RPC definitions differ/);
      await db.exec("ROLLBACK");
      assert.deepEqual(await one(checkSql), result);
    };
    await db.exec(originalSend);
    await expectReview();
    const receipt = await value(
      "select pg_get_functiondef('public.material_request_receive_batch(uuid,uuid,uuid,text,jsonb)'::regprocedure)",
    );
    await db.exec(receipt.replace("DECLARE", "DECLARE -- custom receipt"));
    assert.equal((await one(checkSql)).receive_rpc, "DIFFERENT");
    await expectReview();
  } finally {
    await db.close();
  }
}
