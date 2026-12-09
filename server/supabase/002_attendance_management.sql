-- Staged proposal only. Apply after 001_attendance_security.sql, after review.
-- Existing active institutional accounts are supplied by UUID. This migration
-- does not read, write, or otherwise manage auth.users or create campus grants.
begin;
create unique index attendance_department_normalized_name_unique
  on public.attendance_departments(campus_id, pg_catalog.lower(pg_catalog.btrim(department_name)));

-- Elevated writes are only behind narrowly checked, non-exposed code. Do not
-- expose attendance_private through PostgREST or grant table writes to clients.
create function attendance_private.manage_department(
  p_operation text, p_campus_id uuid, p_department_id uuid, p_target_user_id uuid,
  p_name text, p_roll_no text, p_attendance_date date
) returns void language plpgsql security definer set search_path=pg_catalog as $body$
declare
  actor uuid := auth.uid();
  actor_principal boolean;
  actor_hod boolean := false;
  target_principal boolean;
  dept_name text;
  member_role text;
begin
  if actor is null
     or coalesce(auth.jwt()->>'is_anonymous','false') <> 'false'
     or p_campus_id is null then
    raise exception 'Attendance action not permitted.' using errcode='42501';
  end if;
  if p_operation is null or p_operation not in
      ('create-department','appoint-hod','assign-teacher','enroll-student','open-day') then
    raise exception 'Unsupported attendance action.' using errcode='22023';
  end if;

  -- Lock the existing grant across this transaction and never trust a client
  -- role or mutable JWT role metadata. A revocation cannot race this write.
  select m.principal into actor_principal
    from public.attendance_campus_memberships m
   where m.campus_id=p_campus_id and m.user_id=actor and m.active
   for share;
  if not found then
    raise exception 'Attendance action not permitted.' using errcode='42501';
  end if;

  if p_operation='create-department' then
    if actor_principal is distinct from true then
      raise exception 'Attendance action not permitted.' using errcode='42501';
    end if;
    if p_department_id is not null or p_target_user_id is not null or p_roll_no is not null
       or p_attendance_date is not null or p_name is null or pg_catalog.char_length(p_name)>120
       or p_name ~ '[[:cntrl:]]' or pg_catalog.char_length(pg_catalog.btrim(p_name))=0 then
      raise exception 'Enter a department name up to 120 characters.' using errcode='22023';
    end if;
    dept_name:=pg_catalog.btrim(p_name);
    insert into public.attendance_departments(campus_id,department_name) values(p_campus_id,dept_name);
    return;
  end if;

  -- A department ID alone is never sufficient: all lookups use the campus key.
  if p_department_id is null then
    raise exception 'Attendance action not permitted.' using errcode='42501';
  end if;
  perform 1 from public.attendance_departments d
   where d.campus_id=p_campus_id and d.department_id=p_department_id for share;
  if not found then
    raise exception 'Attendance action not permitted.' using errcode='42501';
  end if;

  if p_operation in ('assign-teacher','enroll-student','open-day') then
    perform 1 from public.attendance_department_memberships m
     where m.campus_id=p_campus_id and m.department_id=p_department_id
       and m.user_id=actor and m.role='hod' and m.active
     for share;
    actor_hod:=found;
  end if;

  if p_operation='open-day' then
    if not (actor_principal or actor_hod) then
      raise exception 'Attendance action not permitted.' using errcode='42501';
    end if;
    if p_target_user_id is not null or p_name is not null or p_roll_no is not null
       or p_attendance_date is null or p_attendance_date not between date '1900-01-01' and date '2099-12-31' then
      raise exception 'Enter a valid attendance date.' using errcode='22023';
    end if;
    insert into public.attendance_days(campus_id,department_id,attendance_date)
      values(p_campus_id,p_department_id,p_attendance_date)
    on conflict(campus_id,department_id,attendance_date) do nothing;
    return;
  end if;

  if (p_operation='appoint-hod' and not actor_principal)
     or (p_operation in ('assign-teacher','enroll-student') and not actor_hod) then
    raise exception 'Attendance action not permitted.' using errcode='42501';
  end if;
  if p_target_user_id is null or p_target_user_id=actor or p_attendance_date is not null then
    raise exception 'Choose a different existing campus member.' using errcode='22023';
  end if;

  -- This lock also serializes role grants for the same target within a campus.
  select m.principal into target_principal
    from public.attendance_campus_memberships m
   where m.campus_id=p_campus_id and m.user_id=p_target_user_id and m.active
   for update;
  if not found or target_principal is distinct from false then
    raise exception 'The selected account is not eligible in this campus.' using errcode='42501';
  end if;
  if exists (select 1 from public.attendance_department_memberships m
               where m.campus_id=p_campus_id and m.department_id=p_department_id
                 and m.user_id=p_target_user_id) then
    raise exception 'That account already has a department assignment. Ask the campus administrator to review it.' using errcode='23505';
  end if;

  if p_operation='enroll-student' then
    if p_name is null or pg_catalog.char_length(p_name)>120 or p_name ~ '[[:cntrl:]]'
       or pg_catalog.char_length(pg_catalog.btrim(p_name))=0
       or p_roll_no is null or p_roll_no !~ '^[A-Z0-9][A-Z0-9./-]{0,39}$' then
      raise exception 'Enter a valid student name and roll number.' using errcode='22023';
    end if;
    member_role:='student';
  else
    if p_name is not null or p_roll_no is not null then
      raise exception 'This action does not allow a name or roll number.' using errcode='22023';
    end if;
    member_role:=case p_operation when 'appoint-hod' then 'hod' else 'teacher' end;
  end if;
  insert into public.attendance_department_memberships(campus_id,department_id,user_id,role)
    values(p_campus_id,p_department_id,p_target_user_id,member_role);
  if member_role='student' then
    insert into public.attendance_students(campus_id,department_id,user_id,display_name,roll_no)
      values(p_campus_id,p_department_id,p_target_user_id,pg_catalog.btrim(p_name),p_roll_no);
  end if;
end;
$body$;

create function public.attendance_manage_department(
  p_operation text, p_campus_id uuid, p_department_id uuid, p_target_user_id uuid,
  p_name text, p_roll_no text, p_attendance_date date
) returns void language sql security invoker set search_path=pg_catalog as $body$
  select attendance_private.manage_department(
   p_operation,p_campus_id,p_department_id,p_target_user_id,p_name,p_roll_no,p_attendance_date
  )
$body$;

revoke all on function attendance_private.manage_department(text,uuid,uuid,uuid,text,text,date),
 public.attendance_manage_department(text,uuid,uuid,uuid,text,text,date)
 from public,anon,authenticated,service_role;
grant execute on function attendance_private.manage_department(text,uuid,uuid,uuid,text,text,date),
 public.attendance_manage_department(text,uuid,uuid,uuid,text,text,date) to authenticated;
commit;
