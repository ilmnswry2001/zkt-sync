-- Read only. Missing dependencies must be reviewed before applying the corresponding file.
WITH required(batch,dependency) AS (VALUES
 ('1600','payroll_runs'),('1600','payroll_run_lines'),
 ('1610','maintenance_records'),('1610','maintenance_record_parts'),('1610','maintenance_record_attachments'),
 ('1620','material_requests'),('1620','stock_movements'),('1620','material_request_items'),
 ('1630','wage_rates'),('1640','daily_inventory_decisions'),('1640','erp_quality_changes'),
 ('1640','project_ctr_quantities'),('1650','site_work_plans'),('1650','published_plan_shifts'),
 ('1650','employee_certifications'),('1650','training_course_types'),('1650','report_catalog_items')),
 functions(batch,sig) AS (VALUES
 ('1600','save_payroll_draft(date,uuid,timestamptz,boolean,jsonb)'),
 ('1610','save_maintenance_bundle(uuid,timestamptz,jsonb,jsonb,jsonb)'),
 ('1620','material_delivery_lines(uuid)'),('1620','record_material_delivery(uuid,uuid,boolean,numeric,numeric,uuid)'),
 ('1630','approve_wage_rate(uuid,timestamptz,date,jsonb)'),('1640','inventory_cost_context(uuid,date)'),
 ('1650','check_plan_staff_scope()')),
 deps AS (SELECT batch,dependency FROM required WHERE to_regclass('public.'||dependency) IS NULL
 UNION ALL SELECT batch,sig FROM (VALUES ('1610','replace_maintenance_record_parts(uuid,jsonb)'),
 ('1620','material_request_can_read(uuid)'),('1640','daily_inventory_source(date,uuid)'),
 ('1640','daily_inventory_access(boolean)'),('1650','daily_inventory_access(boolean)')) x(batch,sig)
 WHERE to_regprocedure('public.'||sig) IS NULL)
SELECT f.batch,f.sig,ARRAY(SELECT dependency FROM deps d WHERE d.batch=f.batch) missing,
 p.oid IS NOT NULL installed,has_function_privilege('anon',p.oid,'EXECUTE') anonymous_access,
 has_function_privilege('authenticated',p.oid,'EXECUTE') signed_in_access
FROM functions f LEFT JOIN pg_proc p ON p.oid=to_regprocedure('public.'||f.sig) ORDER BY 1,2;
