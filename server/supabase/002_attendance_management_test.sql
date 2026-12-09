-- Disposable test project only. Apply migrations 001 and 002 first.
-- Provision six synthetic @example.invalid test accounts through official Auth
-- admin create-user (confirm immediately, no email). Do not use real IDs.
-- Run with psql -v ON_ERROR_STOP=1 and supply qa_principal, qa_hod, qa_teacher,
-- qa_student, qa_outside, qa_inactive; this file creates no Auth accounts.
begin;
select pg_catalog.set_config('attendance.qa.principal', :'qa_principal', true),
 pg_catalog.set_config('attendance.qa.hod', :'qa_hod', true),
 pg_catalog.set_config('attendance.qa.teacher', :'qa_teacher', true),
 pg_catalog.set_config('attendance.qa.student', :'qa_student', true),
 pg_catalog.set_config('attendance.qa.outside', :'qa_outside', true),
 pg_catalog.set_config('attendance.qa.inactive', :'qa_inactive', true);
create schema attendance_management_check;
grant usage on schema attendance_management_check to authenticated;
create function attendance_management_check.expect(ok boolean,label text)
 returns void language plpgsql security invoker set search_path=pg_catalog as $body$
begin
 if ok is distinct from true then raise exception 'assertion failed: %',label; end if;
end;
$body$;
create function attendance_management_check.reject(p_query text,expected text)
 returns void language plpgsql security invoker set search_path=pg_catalog as $body$
begin
 execute p_query;
 raise exception 'unexpected success';
exception when others then
 if sqlstate<>expected then raise; end if;
end;
$body$;
create function attendance_management_check.assume(p_identity text)
 returns text language sql security invoker set search_path=pg_catalog as $body$
 select pg_catalog.set_config('request.jwt.claims',pg_catalog.jsonb_build_object(
  'sub',pg_catalog.current_setting('attendance.qa.'||p_identity),'role','authenticated','is_anonymous',false)::text,true)::text
$body$;
revoke all on function attendance_management_check.expect(boolean,text),
 attendance_management_check.reject(text,text),attendance_management_check.assume(text) from public;
grant execute on function attendance_management_check.expect(boolean,text),
 attendance_management_check.reject(text,text),attendance_management_check.assume(text) to authenticated;

select attendance_management_check.expect(
 (select count(distinct pg_catalog.current_setting('attendance.qa.'||key)::uuid)=6
  from unnest(array['principal','hod','teacher','student','outside','inactive']) key),
 'six distinct designated synthetic accounts');
select attendance_management_check.expect(
 not pg_catalog.has_function_privilege('anon',
  'public.attendance_manage_department(text,uuid,uuid,uuid,text,text,date)','EXECUTE'),
 'no anonymous function access');
select attendance_management_check.expect(
 not pg_catalog.has_table_privilege('authenticated','public.attendance_departments','INSERT')
 and not pg_catalog.has_table_privilege('authenticated','public.attendance_department_memberships','INSERT'),
 'no direct client management writes');

insert into public.attendance_campuses(campus_id,campus_name) values
 ('11000000-0000-4000-8000-000000000001','Fictional QA Campus A'),
 ('11000000-0000-4000-8000-000000000002','Fictional QA Campus B');
insert into public.attendance_departments(campus_id,department_id,department_name) values
 ('11000000-0000-4000-8000-000000000001','22000000-0000-4000-8000-000000000001','Computing QA'),
 ('11000000-0000-4000-8000-000000000002','22000000-0000-4000-8000-000000000001','Computing QA'),
 ('11000000-0000-4000-8000-000000000001','22000000-0000-4000-8000-000000000002','Science QA');
insert into public.attendance_campus_memberships(campus_id,user_id,active,principal)
 select case when name='outside' then '11000000-0000-4000-8000-000000000002'::uuid
             else '11000000-0000-4000-8000-000000000001'::uuid end,
        pg_catalog.current_setting('attendance.qa.'||name)::uuid,name<>'inactive',name='principal'
  from unnest(array['principal','hod','teacher','student','outside','inactive']) name;

set local role authenticated;
select attendance_management_check.assume('principal');
select public.attendance_manage_department('create-department',
 '11000000-0000-4000-8000-000000000001',null,null,' Design QA ',null,null);
select attendance_management_check.expect((select count(*) from public.attendance_departments
  where department_name='Design QA')=1,'principal created a trimmed department');
select attendance_management_check.reject($q$select public.attendance_manage_department(
 'create-department','11000000-0000-4000-8000-000000000001',null,null,'design QA',null,null)$q$,'23505');
select attendance_management_check.reject($q$select public.attendance_manage_department(
 'create-department','11000000-0000-4000-8000-000000000002',null,null,'Outside QA',null,null)$q$,'42501');
select attendance_management_check.reject($q$select public.attendance_manage_department(
 'appoint-hod','11000000-0000-4000-8000-000000000001','22000000-0000-4000-8000-000000000001',
 current_setting('attendance.qa.outside')::uuid,null,null,null)$q$,'42501');
select attendance_management_check.reject($q$select public.attendance_manage_department(
 'assign-teacher','11000000-0000-4000-8000-000000000001','22000000-0000-4000-8000-000000000001',
 current_setting('attendance.qa.teacher')::uuid,null,null,null)$q$,'42501');
select public.attendance_manage_department('appoint-hod',
 '11000000-0000-4000-8000-000000000001','22000000-0000-4000-8000-000000000001',
 current_setting('attendance.qa.hod')::uuid,null,null,null);

select attendance_management_check.assume('hod');
select attendance_management_check.reject($q$select public.attendance_manage_department(
 'appoint-hod','11000000-0000-4000-8000-000000000001','22000000-0000-4000-8000-000000000001',
 current_setting('attendance.qa.teacher')::uuid,null,null,null)$q$,'42501');
select attendance_management_check.reject($q$select public.attendance_manage_department(
 'assign-teacher','11000000-0000-4000-8000-000000000001','22000000-0000-4000-8000-000000000002',
 current_setting('attendance.qa.teacher')::uuid,null,null,null)$q$,'42501');
select attendance_management_check.reject($q$select public.attendance_manage_department(
 'assign-teacher','11000000-0000-4000-8000-000000000001','22000000-0000-4000-8000-000000000001',
 current_setting('attendance.qa.inactive')::uuid,null,null,null)$q$,'42501');
select public.attendance_manage_department('assign-teacher',
 '11000000-0000-4000-8000-000000000001','22000000-0000-4000-8000-000000000001',
 current_setting('attendance.qa.teacher')::uuid,null,null,null);
select attendance_management_check.reject($q$select public.attendance_manage_department(
 'enroll-student','11000000-0000-4000-8000-000000000001','22000000-0000-4000-8000-000000000001',
 current_setting('attendance.qa.student')::uuid,'Synthetic QA Student','bad roll',null)$q$,'22023');
select public.attendance_manage_department('enroll-student',
 '11000000-0000-4000-8000-000000000001','22000000-0000-4000-8000-000000000001',
 current_setting('attendance.qa.student')::uuid,'Synthetic QA Student','QA-001',null);
select attendance_management_check.expect((select count(student_id) from public.attendance_students
 where roll_no='QA-001')=1,'HOD student enrollment is visible in the assigned department');
select attendance_management_check.reject($q$select public.attendance_manage_department(
 'assign-teacher','11000000-0000-4000-8000-000000000001','22000000-0000-4000-8000-000000000001',
 current_setting('attendance.qa.student')::uuid,null,null,null)$q$,'23505');
select public.attendance_manage_department('open-day',
 '11000000-0000-4000-8000-000000000001','22000000-0000-4000-8000-000000000001',null,null,null,'2028-02-29');
select public.attendance_manage_department('open-day',
 '11000000-0000-4000-8000-000000000001','22000000-0000-4000-8000-000000000001',null,null,null,'2028-02-29');
select attendance_management_check.expect((select count(*) from public.attendance_days
 where attendance_date='2028-02-29')=1,'opening the same day twice is idempotent');

select attendance_management_check.assume('teacher');
select attendance_management_check.reject($q$select public.attendance_manage_department(
 'open-day','11000000-0000-4000-8000-000000000001','22000000-0000-4000-8000-000000000001',
 null,null,null,'2028-03-01')$q$,'42501');
select public.attendance_set_mark(
 '11000000-0000-4000-8000-000000000001','22000000-0000-4000-8000-000000000001','2028-02-29',
 (select student_id from public.attendance_students where roll_no='QA-001'),'present');
select attendance_management_check.assume('student');
select attendance_management_check.expect((select count(mark) from public.attendance_marks
 where attendance_date='2028-02-29' and mark='present')=1,'student sees own marked row');
select attendance_management_check.reject($q$select public.attendance_manage_department(
 'assign-teacher','11000000-0000-4000-8000-000000000001','22000000-0000-4000-8000-000000000001',
 current_setting('attendance.qa.hod')::uuid,null,null,null)$q$,'42501');
reset role;
rollback;
