-- Attendance schema for a new Supabase project. No fixtures, photos, or buckets.
-- Provision Auth users through the admin API; a privileged database/admin process
-- then adds campus/department membership rows. The first Principal is simply an
-- active campus_membership with principal=true, inserted by service_role/postgres.
-- Restrict Data API exposed schemas to public; attendance_private is not exposed.
create schema attendance_private;
revoke all on schema attendance_private from public, anon, authenticated, service_role;
grant usage on schema attendance_private to authenticated;

create table public.attendance_campuses (
  campus_id uuid primary key default pg_catalog.gen_random_uuid(),
  campus_name text not null check (char_length(trim(campus_name)) between 1 and 200)
);
create table public.attendance_departments (
  campus_id uuid not null references public.attendance_campuses(campus_id),
  department_id uuid not null default pg_catalog.gen_random_uuid(),
  department_name text not null check (char_length(trim(department_name)) between 1 and 200),
  primary key(campus_id, department_id)
);
create table public.attendance_campus_memberships (
  campus_id uuid not null references public.attendance_campuses(campus_id),
  user_id uuid not null references auth.users(id),
  active boolean not null default true,
  principal boolean not null default false,
  primary key(campus_id,user_id)
);
create table public.attendance_department_memberships (
  campus_id uuid not null,
  department_id uuid not null,
  user_id uuid not null,
  role text not null check (role in ('hod','teacher','student')),
  active boolean not null default true,
  primary key(campus_id,department_id,user_id,role),
  foreign key(campus_id,department_id) references public.attendance_departments(campus_id,department_id),
  foreign key(campus_id,user_id) references public.attendance_campus_memberships(campus_id,user_id)
);
create table public.attendance_students (
  campus_id uuid not null,
  department_id uuid not null,
  student_id uuid not null default pg_catalog.gen_random_uuid(),
  user_id uuid not null,
  enrollment_role text not null default 'student' check (enrollment_role='student'),
  display_name text not null check (char_length(trim(display_name)) between 1 and 200),
  roll_no text not null check (roll_no ~ '^[A-Z0-9][A-Z0-9./-]{0,39}$'),
  active boolean not null default true,
  primary key(campus_id,department_id,student_id),
  unique(campus_id,department_id,user_id),
  unique(campus_id,department_id,roll_no),
  foreign key(campus_id,department_id,user_id,enrollment_role)
    references public.attendance_department_memberships(campus_id,department_id,user_id,role)
);
create table public.attendance_days (
  campus_id uuid not null,
  department_id uuid not null,
  attendance_date date not null check (isfinite(attendance_date)),
  primary key(campus_id,department_id,attendance_date),
  foreign key(campus_id,department_id)
    references public.attendance_departments(campus_id,department_id)
);
create table public.attendance_marks (
  campus_id uuid not null,
  department_id uuid not null,
  attendance_date date not null,
  student_id uuid not null,
  mark text not null check (mark in ('present','absent')),
  marked_by uuid not null,
  marker_role text not null default 'teacher' check (marker_role='teacher'),
  marked_at timestamptz not null default statement_timestamp(),
  primary key(campus_id,department_id,attendance_date,student_id),
  foreign key(campus_id,department_id,attendance_date)
    references public.attendance_days(campus_id,department_id,attendance_date),
  foreign key(campus_id,department_id,student_id)
    references public.attendance_students(campus_id,department_id,student_id),
  foreign key(campus_id,department_id,marked_by,marker_role)
    references public.attendance_department_memberships(campus_id,department_id,user_id,role)
);
create index attendance_campus_by_user on public.attendance_campus_memberships(user_id,campus_id) where active;
create index attendance_department_by_user on public.attendance_department_memberships(user_id,campus_id,department_id,role) where active;
create index attendance_marks_student_date on public.attendance_marks(campus_id,department_id,student_id,attendance_date);

alter table public.attendance_campuses enable row level security;
alter table public.attendance_departments enable row level security;
alter table public.attendance_campus_memberships enable row level security;
alter table public.attendance_department_memberships enable row level security;
alter table public.attendance_students enable row level security;
alter table public.attendance_days enable row level security;
alter table public.attendance_marks enable row level security;

revoke all on table public.attendance_campuses, public.attendance_departments,
  public.attendance_campus_memberships, public.attendance_department_memberships,
  public.attendance_students, public.attendance_days, public.attendance_marks
  from public, anon, authenticated;
grant all on table public.attendance_campuses, public.attendance_departments,
  public.attendance_campus_memberships, public.attendance_department_memberships,
  public.attendance_students, public.attendance_days, public.attendance_marks
  to service_role;
grant select on public.attendance_campuses, public.attendance_departments, public.attendance_campus_memberships,
  public.attendance_department_memberships, public.attendance_days to authenticated;
-- Use explicit columns client-side: auth user mapping and marker ID are not in JSON.
grant select(campus_id,department_id,student_id,display_name,roll_no,active)
  on public.attendance_students to authenticated;
grant select(campus_id,department_id,attendance_date,student_id,mark,marked_at)
  on public.attendance_marks to authenticated;
grant insert(campus_id,department_id,attendance_date,student_id,mark), update(mark)
  on public.attendance_marks to authenticated;

create policy attendance_own_campus_grant on public.attendance_campus_memberships
  for select to authenticated using (
    user_id=(select auth.uid()) and active
    and coalesce((select auth.jwt())->>'is_anonymous','false')='false'
  );
create policy attendance_own_department_grant on public.attendance_department_memberships
  for select to authenticated using (
    user_id=(select auth.uid()) and active and exists(
      select 1 from public.attendance_campus_memberships c
      where c.campus_id=attendance_department_memberships.campus_id and c.user_id=(select auth.uid())
    )
  );

-- Each invoker helper can inspect only grants visible under caller RLS.
create function attendance_private.campus_ok(c uuid, principal_only boolean)
returns boolean language sql stable security invoker set search_path=pg_catalog
as $$ select exists(select 1 from public.attendance_campus_memberships m
                    where m.campus_id=c and m.user_id=(select auth.uid())
                      and (not principal_only or m.principal)) $$;
create function attendance_private.department_ok(c uuid,d uuid,allowed text[])
returns boolean language sql stable security invoker set search_path=pg_catalog
as $$ select exists(select 1 from public.attendance_department_memberships m
                    where m.campus_id=c and m.department_id=d and m.user_id=(select auth.uid())
                      and m.role=any(allowed)) $$;
revoke all on function attendance_private.campus_ok(uuid,boolean), attendance_private.department_ok(uuid,uuid,text[])
  from public, anon, authenticated, service_role;
grant execute on function attendance_private.campus_ok(uuid,boolean), attendance_private.department_ok(uuid,uuid,text[])
  to authenticated;

create policy attendance_campus_read on public.attendance_campuses
  for select to authenticated using (attendance_private.campus_ok(campus_id,false));
create policy attendance_department_read on public.attendance_departments
  for select to authenticated using (
    attendance_private.campus_ok(campus_id,true)
    or attendance_private.department_ok(campus_id,department_id,array['hod','teacher','student']));
create policy attendance_student_read on public.attendance_students
  for select to authenticated using (
    attendance_private.campus_ok(campus_id,true)
    or attendance_private.department_ok(campus_id,department_id,array['hod','teacher'])
    or (user_id=(select auth.uid()) and attendance_private.department_ok(campus_id,department_id,array['student'])));
create policy attendance_day_read on public.attendance_days
  for select to authenticated using (
    attendance_private.campus_ok(campus_id,true)
    or attendance_private.department_ok(campus_id,department_id,array['hod','teacher','student']));
create policy attendance_mark_read on public.attendance_marks
  for select to authenticated using (exists (
    select 1 from public.attendance_students s
    where s.campus_id=attendance_marks.campus_id and s.department_id=attendance_marks.department_id
      and s.student_id=attendance_marks.student_id));

-- Admin toggles active enrollment independently of identity or membership revocation.
-- App writes cannot set any of these three flags. Disabled grants disappear immediately.
create policy attendance_teacher_mark_insert on public.attendance_marks
  for insert to authenticated with check (
    marked_by=(select auth.uid())
    and attendance_private.department_ok(campus_id,department_id,array['teacher'])
    and exists(select 1 from public.attendance_students s where s.campus_id=attendance_marks.campus_id
               and s.department_id=attendance_marks.department_id and s.student_id=attendance_marks.student_id and s.active));
create policy attendance_teacher_mark_update on public.attendance_marks
  for update to authenticated using (
    attendance_private.department_ok(campus_id,department_id,array['teacher']))
  with check (
    marked_by=(select auth.uid())
    and attendance_private.department_ok(campus_id,department_id,array['teacher'])
    and exists(select 1 from public.attendance_students s where s.campus_id=attendance_marks.campus_id
               and s.department_id=attendance_marks.department_id and s.student_id=attendance_marks.student_id and s.active));

create function attendance_private.mark_actor()
returns trigger language plpgsql security invoker set search_path=pg_catalog as $$
begin
  if current_user='authenticated' then
    new.marked_by := auth.uid();
    new.marked_at := statement_timestamp();
  end if;
  return new;
end;
$$;
revoke all on function attendance_private.mark_actor() from public, anon, authenticated, service_role;
create trigger attendance_mark_actor before insert or update on public.attendance_marks
  for each row execute function attendance_private.mark_actor();

create function public.attendance_set_mark(
  p_campus_id uuid, p_department_id uuid, p_attendance_date date, p_student_id uuid, p_mark text
) returns void language plpgsql security invoker set search_path=pg_catalog as $$
begin
  insert into public.attendance_marks(campus_id,department_id,attendance_date,student_id,mark)
  values (p_campus_id,p_department_id,p_attendance_date,p_student_id,p_mark)
  on conflict(campus_id,department_id,attendance_date,student_id) do update set mark=excluded.mark;
end;
$$;
revoke all on function public.attendance_set_mark(uuid,uuid,date,uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.attendance_set_mark(uuid,uuid,date,uuid,text) to authenticated;
