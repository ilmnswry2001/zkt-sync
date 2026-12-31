-- Ticket visibility must follow the current account-access assignments.
ALTER POLICY department_tickets_read ON public.department_tickets USING (
 (SELECT public.is_admin((SELECT auth.uid())))
 OR target_department_id IN (SELECT department_id FROM public.user_departments WHERE user_id=(SELECT auth.uid()))
 OR ((created_by=(SELECT auth.uid()) OR assigned_to=(SELECT auth.uid())) AND source_department_id IS NOT NULL
 AND source_department_id IN (SELECT department_id FROM public.user_departments WHERE user_id=(SELECT auth.uid()))));