-- Let active journalists update their own assignment progress only.
create or replace function public.bbk_update_assigned_assignment(
  p_assignment_id text,
  p_status text
) returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null or not public.is_bbk_journalist() then
    raise exception 'Active journalist required' using errcode = '42501';
  end if;
  if p_assignment_id is null or length(p_assignment_id) not between 1 and 120
     or p_status is null or p_status not in ('in_coverage','submitted') then
    raise exception 'Invalid assignment update' using errcode = '22023';
  end if;
  update public.editorial_assignments
     set payload = pg_catalog.jsonb_set(payload, '{status}', pg_catalog.to_jsonb(p_status), true)
             || pg_catalog.jsonb_build_object('updatedAt', pg_catalog.clock_timestamp()),
         updated_at = pg_catalog.clock_timestamp()
   where id = p_assignment_id and assigned_to = v_user_id;
  return found;
end;
$function$;
alter function public.bbk_update_assigned_assignment(text,text) owner to postgres;
revoke all on function public.bbk_update_assigned_assignment(text,text) from public, anon, authenticated, service_role;
grant execute on function public.bbk_update_assigned_assignment(text,text) to authenticated;
