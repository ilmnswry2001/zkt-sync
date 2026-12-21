BEGIN;
CREATE FUNCTION public.save_maintenance_bundle(p_id uuid,p_version timestamptz,p_header jsonb,p_parts jsonb,p_files jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE h public.maintenance_records; saved uuid;
BEGIN
  IF auth.uid() IS NULL OR public.is_maintenance_staff(auth.uid()) IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  IF jsonb_typeof(p_parts) IS DISTINCT FROM 'array' OR jsonb_typeof(p_files) IS DISTINCT FROM 'array'
    THEN RAISE EXCEPTION 'تحقق من القطع والمرفقات'; END IF;
  h:=jsonb_populate_record(NULL::public.maintenance_records,p_header);
  IF p_version IS NULL THEN
    INSERT INTO public.maintenance_records(id,record_no,created_by,record_type,machinery_id,vehicle_id,equipment_id,
      entity_name,maintenance_type_id,maintenance_type_name,workshop_id,workshop_name,technician,maintenance_date,
      odometer_reading,hours_reading,labor_cost,status,next_maintenance_date,notes)
    VALUES(p_id,h.record_no,auth.uid(),h.record_type,h.machinery_id,h.vehicle_id,h.equipment_id,
      h.entity_name,h.maintenance_type_id,h.maintenance_type_name,h.workshop_id,h.workshop_name,h.technician,h.maintenance_date,
      h.odometer_reading,h.hours_reading,h.labor_cost,h.status,h.next_maintenance_date,h.notes)
    ON CONFLICT DO NOTHING RETURNING id INTO saved;
  ELSE
    UPDATE public.maintenance_records SET machinery_id=h.machinery_id,vehicle_id=h.vehicle_id,equipment_id=h.equipment_id,
      entity_name=h.entity_name,maintenance_type_id=h.maintenance_type_id,maintenance_type_name=h.maintenance_type_name,
      workshop_id=h.workshop_id,workshop_name=h.workshop_name,technician=h.technician,maintenance_date=h.maintenance_date,
      odometer_reading=h.odometer_reading,hours_reading=h.hours_reading,labor_cost=h.labor_cost,status=h.status,
      next_maintenance_date=h.next_maintenance_date,notes=h.notes
    WHERE id=p_id AND updated_at=p_version AND record_type=h.record_type AND record_no=h.record_no RETURNING id INTO saved;
  END IF;
  IF saved IS NULL THEN RAISE EXCEPTION 'السجل موجود أو تغيّر. راجع آخر نسخة قبل إعادة الحفظ' USING ERRCODE='40001'; END IF;
  PERFORM public.replace_maintenance_record_parts(saved,p_parts);
  INSERT INTO public.maintenance_record_attachments(record_id,file_url,file_path,file_type)
    SELECT saved,f.url,f.path,f.mime FROM jsonb_to_recordset(p_files) AS f(url text,path text,mime text);
  RETURN saved;
END $$;
REVOKE ALL ON FUNCTION public.save_maintenance_bundle(uuid,timestamptz,jsonb,jsonb,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_maintenance_bundle(uuid,timestamptz,jsonb,jsonb,jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
