-- The four biomarker_category_map policies, exactly as live has them on 28/12/2026,
-- and the lock back on. Run through run-preview-replay.sh only.
do $$
declare
  v_check constant text := $q$( SELECT has_role(( SELECT auth.uid() AS uid), 'admin'::app_role) AS has_role)$q$;
begin
  if exists (
    (select polname::text, polcmd::text, polroles::regrole[]::text,
            pg_get_expr(polqual, polrelid), pg_get_expr(polwithcheck, polrelid)
       from pg_policy where polrelid = 'public.biomarker_category_map'::regclass
     except
     select * from (values
       ('biomarker_category_map_admin_delete', 'd', '{authenticated}', v_check, null),
       ('biomarker_category_map_admin_insert', 'a', '{authenticated}', null, v_check),
       ('biomarker_category_map_admin_update', 'w', '{authenticated}', v_check, v_check),
       ('biomarker_category_map_public_read', 'r', '{-}', 'true', null)) x)
  ) or (select count(*) from pg_policy where polrelid = 'public.biomarker_category_map'::regclass) <> 4 then
    raise exception 'FAIL: biomarker_category_map policies differ from live';
  end if;
  if coalesce(current_setting('app.biomarker_unlock', true), '') <> '' then
    raise exception 'FAIL: the biomarker key is still set';
  end if;
  begin
    alter policy biomarker_category_map_public_read on public.biomarker_category_map to authenticated;
    raise exception 'FAIL: the biomarker lock is off';
  exception when insufficient_privilege then null;
  end;
end $$;
