-- Apply the migration to a disposable Supabase database first.
-- psql -v ON_ERROR_STOP=1 -f attendance_rls_test.sql
begin;
create schema attendance_rls_check;
grant usage on schema attendance_rls_check to anon, authenticated;
create function attendance_rls_check.expect(ok boolean,label text) returns void language plpgsql security invoker as $$
begin if ok is distinct from true then raise exception 'assertion failed: %', label; end if; end;
$$;
create function attendance_rls_check.reject(q text,expected text) returns void language plpgsql security invoker as $$
begin
  execute q;
  raise exception 'unexpected success: %',q;
exception when others then
  if sqlstate<>expected then raise; end if;
end;
$$;
revoke all on function attendance_rls_check.expect(boolean,text), attendance_rls_check.reject(text,text) from public;
grant execute on function attendance_rls_check.expect(boolean,text), attendance_rls_check.reject(text,text) to anon, authenticated;
insert into auth.users(id,email,aud,role) values
('40000000-0000-0000-0000-000000000001','synthetic-1@example.invalid','authenticated','authenticated'),
('40000000-0000-0000-0000-000000000002','synthetic-2@example.invalid','authenticated','authenticated'),
('40000000-0000-0000-0000-000000000003','synthetic-3@example.invalid','authenticated','authenticated'),
('40000000-0000-0000-0000-000000000004','synthetic-4@example.invalid','authenticated','authenticated'),
('40000000-0000-0000-0000-000000000005','synthetic-5@example.invalid','authenticated','authenticated'),
('40000000-0000-0000-0000-000000000006','synthetic-6@example.invalid','authenticated','authenticated'),
('40000000-0000-0000-0000-000000000007','synthetic-7@example.invalid','authenticated','authenticated'),
('40000000-0000-0000-0000-000000000008','synthetic-8@example.invalid','authenticated','authenticated'),
('40000000-0000-0000-0000-000000000009','synthetic-9@example.invalid','authenticated','authenticated');
set local role service_role;
insert into public.attendance_campuses(campus_id,campus_name) values
('10000000-0000-0000-0000-000000000001','Campus A'),('10000000-0000-0000-0000-000000000002','Campus B');
insert into public.attendance_departments(campus_id,department_id,department_name) values
('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','A CS'),('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','A AI'),('10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','B CS');
insert into public.attendance_campus_memberships(campus_id,user_id,principal) values
('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001',true),
('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000002',false),
('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000003',false),
('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000004',false),
('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000005',false),
('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000006',false),
('10000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000007',false),
('10000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000008',false),
('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000009',false);
insert into public.attendance_department_memberships(campus_id,department_id,user_id,role) values
('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000002','hod'),
('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000003','teacher'),
('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000004','student'),
('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000005','student'),
('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000006','student'),
('10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000007','teacher'),
('10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000008','student'),
('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000009','student');
insert into public.attendance_students(campus_id,department_id,student_id,user_id,display_name,roll_no) values
('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000004','Synthetic 4','R01'),
('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000005','Synthetic 5','R02'),
('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000006','Synthetic 6','R01'),
('10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000008','Synthetic 8','R01');
insert into public.attendance_days values
('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','2024-02-29'),('10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','2024-02-29');
reset role;
set local role anon;
select attendance_rls_check.reject('select campus_id from public.attendance_campuses','42501');
select attendance_rls_check.reject($q$select public.attendance_set_mark('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','2024-02-29','30000000-0000-0000-0000-000000000001','present')$q$,'42501');
reset role;
set local role authenticated;
select pg_catalog.set_config('request.jwt.claims','{"sub":"40000000-0000-0000-0000-000000000001","role":"authenticated","is_anonymous":false}',true);
select attendance_rls_check.expect((select count(campus_id) from public.attendance_campuses)=1,'principal own campus only');
select attendance_rls_check.expect((select count(department_id) from public.attendance_departments)=2,'principal all own departments');
select attendance_rls_check.expect((select count(student_id) from public.attendance_students)=3,'principal own campus students');
select attendance_rls_check.reject($q$select public.attendance_set_mark('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','2024-02-29','30000000-0000-0000-0000-000000000001','present')$q$,'42501');
select pg_catalog.set_config('request.jwt.claims','{"sub":"40000000-0000-0000-0000-000000000002","role":"authenticated","is_anonymous":false}',true);
select attendance_rls_check.expect((select count(student_id) from public.attendance_students)=2,'HOD department-only');
select attendance_rls_check.reject($q$select public.attendance_set_mark('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','2024-02-29','30000000-0000-0000-0000-000000000001','present')$q$,'42501');
select pg_catalog.set_config('request.jwt.claims','{"sub":"40000000-0000-0000-0000-000000000003","role":"authenticated","is_anonymous":false}',true);
select attendance_rls_check.expect((select count(department_id) from public.attendance_departments)=1,'teacher department-only');
select public.attendance_set_mark('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','2024-02-29','30000000-0000-0000-0000-000000000001','present');
select public.attendance_set_mark('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','2024-02-29','30000000-0000-0000-0000-000000000001','absent');
select attendance_rls_check.expect((select count(mark) from public.attendance_marks)=1,'teacher write then update same mark');
select attendance_rls_check.expect((select min(mark) from public.attendance_marks)='absent','teacher update value');
select attendance_rls_check.reject($q$select public.attendance_set_mark('10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','2024-02-29','30000000-0000-0000-0000-000000000001','present')$q$,'42501');
select attendance_rls_check.reject($q$update public.attendance_marks set marked_by='40000000-0000-0000-0000-000000000004'$q$,'42501');
select attendance_rls_check.reject('select user_id from public.attendance_students','42501');
select pg_catalog.set_config('request.jwt.claims','{"sub":"40000000-0000-0000-0000-000000000007","role":"authenticated","is_anonymous":false}',true);
select public.attendance_set_mark('10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','2024-02-29','30000000-0000-0000-0000-000000000001','present');
select attendance_rls_check.expect((select min(mark) from public.attendance_marks)='present','overlapping tenant IDs remain isolated');
select pg_catalog.set_config('request.jwt.claims','{"sub":"40000000-0000-0000-0000-000000000004","role":"authenticated","is_anonymous":false,"user_metadata":{"role":"principal"}}',true);
select attendance_rls_check.expect((select count(student_id) from public.attendance_students)=1,'student self only despite editable metadata');
select attendance_rls_check.expect((select min(mark) from public.attendance_marks)='absent','student own mark only');
select attendance_rls_check.reject('update public.attendance_campus_memberships set principal=true','42501');
select attendance_rls_check.reject($q$select public.attendance_set_mark('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','2024-02-29','30000000-0000-0000-0000-000000000001','present')$q$,'42501');
select pg_catalog.set_config('request.jwt.claims','{"sub":"40000000-0000-0000-0000-000000000005","role":"authenticated","is_anonymous":false}',true);
select attendance_rls_check.expect((select count(mark) from public.attendance_marks)=0,'student cannot read another student mark');
select pg_catalog.set_config('request.jwt.claims','{"sub":"40000000-0000-0000-0000-000000000001","role":"authenticated","is_anonymous":true}',true);
select attendance_rls_check.expect((select count(student_id) from public.attendance_students)=0,'Supabase anonymous auth session denied');
reset role;
set local role service_role;
update public.attendance_department_memberships set active=false where user_id='40000000-0000-0000-0000-000000000003';
reset role;
set local role authenticated;
select pg_catalog.set_config('request.jwt.claims','{"sub":"40000000-0000-0000-0000-000000000003","role":"authenticated","is_anonymous":false}',true);
select attendance_rls_check.expect((select count(mark) from public.attendance_marks)=0,'department revocation immediate');
select attendance_rls_check.reject($q$select public.attendance_set_mark('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','2024-02-29','30000000-0000-0000-0000-000000000001','present')$q$,'42501');
reset role;
select attendance_rls_check.reject($q$insert into public.attendance_students(campus_id,department_id,user_id,display_name,roll_no)
values ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000009','Synthetic 9','R01')$q$,'23505');
select attendance_rls_check.reject($q$insert into public.attendance_marks(campus_id,department_id,attendance_date,student_id,mark,marked_by)
values ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','2024-02-29','30000000-0000-0000-0000-000000000002','absent','40000000-0000-0000-0000-000000000007')$q$,'23503');
rollback;
