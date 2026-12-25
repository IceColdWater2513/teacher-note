-- =====================================================================
-- 중랑교회 중고등부 교사수첩 (2027) — Supabase Schema / RLS / GRANT / RPC
-- 주의: 기존 사이트 테이블(fixed_prayers, prayer_notes, user_profiles,
--       prayer_logs, bible_mem_user_data)은 일절 수정·삭제하지 않습니다.
-- =====================================================================

-- 1. updated_at 자동 갱신 전용 트리거 함수 (네이밍 충돌 방지)
create or replace function public.teacher_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 2. 내부 교사/임원 계정 역할 매핑 테이블 (auth.users 2개 계정 전용)
create table if not exists public.teacher_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('teacher', 'admin')),
  label text,
  created_at timestamptz not null default now()
);

-- 3. 개별 교사 명단 테이블 (로그인 시 이름 목록 선택용 + 작성자/담당자 식별)
create table if not exists public.teacher_members (
  id uuid primary key default gen_random_uuid(),
  display_name text not null,              -- 동명이인은 예: '김민수(중1)'처럼 구분 권장
  class_name text not null default '',     -- 담당 반 (예: '중1 믿음반', '임원')
  phone text not null default '',          -- 로그인 전 list_members 응답에서는 제외됨
  role_hint text not null default 'teacher' check (role_hint in ('teacher', 'admin')),
  sort_order integer not null default 100,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_teacher_members_updated_at on public.teacher_members;
create trigger trg_teacher_members_updated_at
  before update on public.teacher_members
  for each row execute function public.teacher_set_updated_at();

create index if not exists idx_teacher_members_active_sort
  on public.teacher_members (is_active, sort_order, display_name);

-- 4. 학생 명단 테이블
create table if not exists public.teacher_students (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  grade text not null default '',
  class_name text not null default '',
  assigned_member_id uuid references public.teacher_members(id) on delete set null,
  birth_date date,
  phone text not null default '',
  parent_phone text not null default '',
  memo text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_teacher_students_updated_at on public.teacher_students;
create trigger trg_teacher_students_updated_at
  before update on public.teacher_students
  for each row execute function public.teacher_set_updated_at();

create index if not exists idx_teacher_students_active_class
  on public.teacher_students (is_active, grade, class_name, name);

create index if not exists idx_teacher_students_assigned_member
  on public.teacher_students (assigned_member_id);

-- 5. 출석 기록 테이블
create table if not exists public.teacher_attendance (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.teacher_students(id) on delete cascade,
  attend_date date not null,
  status text not null check (status in ('present', 'late', 'absent', 'excused')),
  memo text not null default '',
  checked_by_member_id uuid references public.teacher_members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_teacher_attendance_student_date unique (student_id, attend_date)
);

drop trigger if exists trg_teacher_attendance_updated_at on public.teacher_attendance;
create trigger trg_teacher_attendance_updated_at
  before update on public.teacher_attendance
  for each row execute function public.teacher_set_updated_at();

create index if not exists idx_teacher_attendance_date
  on public.teacher_attendance (attend_date desc);

-- 6. 심방 / 기도제목 기록 테이블
create table if not exists public.teacher_notes (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.teacher_students(id) on delete cascade,
  author_member_id uuid references public.teacher_members(id) on delete set null,
  category text not null default 'prayer' check (category in ('visitation', 'prayer', 'memo')),
  note_date date not null default current_date,
  content text not null,
  is_resolved boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_teacher_notes_updated_at on public.teacher_notes;
create trigger trg_teacher_notes_updated_at
  before update on public.teacher_notes
  for each row execute function public.teacher_set_updated_at();

create index if not exists idx_teacher_notes_student_date
  on public.teacher_notes (student_id, note_date desc);

create index if not exists idx_teacher_notes_author
  on public.teacher_notes (author_member_id, note_date desc);

-- 7. 기기 단위 Web Push 구독 테이블 (endpoint UNIQUE, member_id는 선택적 연결)
create table if not exists public.teacher_push_subs (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique,           -- FCM/APNs 장문 URL 잘림 방지용 TEXT
  p256dh text not null,
  auth text not null,
  role text not null check (role in ('teacher', 'admin')),
  member_id uuid references public.teacher_members(id) on delete set null,
  user_agent text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_teacher_push_subs_updated_at on public.teacher_push_subs;
create trigger trg_teacher_push_subs_updated_at
  before update on public.teacher_push_subs
  for each row execute function public.teacher_set_updated_at();

create index if not exists idx_teacher_push_subs_member
  on public.teacher_push_subs (member_id);

-- =====================================================================
-- 8. SECURITY DEFINER 권한 헬퍼 함수 (RLS 무한 재귀 42P17 방지)
-- =====================================================================
create or replace function public.is_teacher()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.teacher_roles
    where user_id = auth.uid()
      and role in ('teacher', 'admin')
  );
$$;

create or replace function public.is_teacher_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.teacher_roles
    where user_id = auth.uid()
      and role = 'admin'
  );
$$;

revoke all on function public.is_teacher() from public, anon;
revoke all on function public.is_teacher_admin() from public, anon;
grant execute on function public.is_teacher() to authenticated;
grant execute on function public.is_teacher_admin() to authenticated;

-- =====================================================================
-- 9. 푸시 구독 등록/해제 RPC (role 서버 강제 + member_id 검증)
-- =====================================================================
create or replace function public.teacher_upsert_push_sub(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_member_id uuid default null,
  p_user_agent text default ''
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_member_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Unauthorized' using errcode = '42501';
  end if;

  select tr.role into v_role
  from public.teacher_roles tr
  where tr.user_id = auth.uid()
    and tr.role in ('teacher', 'admin');

  if v_role is null then
    raise exception 'Forbidden: teacher role required' using errcode = '42501';
  end if;

  if coalesce(trim(p_endpoint), '') = ''
     or coalesce(trim(p_p256dh), '') = ''
     or coalesce(trim(p_auth), '') = '' then
    raise exception 'Invalid push subscription payload' using errcode = '22023';
  end if;

  if p_member_id is not null then
    select tm.id into v_member_id
    from public.teacher_members tm
    where tm.id = p_member_id
      and tm.is_active = true;
  else
    v_member_id := null;
  end if;

  insert into public.teacher_push_subs (endpoint, p256dh, auth, role, member_id, user_agent)
  values (
    trim(p_endpoint),
    trim(p_p256dh),
    trim(p_auth),
    v_role,
    v_member_id,
    left(coalesce(p_user_agent, ''), 300)
  )
  on conflict (endpoint) do update set
    p256dh = excluded.p256dh,
    auth = excluded.auth,
    role = excluded.role,
    member_id = excluded.member_id,
    user_agent = excluded.user_agent,
    updated_at = now();
end;
$$;

create or replace function public.teacher_delete_push_sub(
  p_endpoint text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_teacher() then
    raise exception 'Forbidden: teacher role required' using errcode = '42501';
  end if;

  delete from public.teacher_push_subs
  where endpoint = trim(p_endpoint);
end;
$$;

revoke all on function public.teacher_upsert_push_sub(text, text, text, uuid, text) from public, anon;
revoke all on function public.teacher_delete_push_sub(text) from public, anon;
grant execute on function public.teacher_upsert_push_sub(text, text, text, uuid, text) to authenticated;
grant execute on function public.teacher_delete_push_sub(text) to authenticated;

-- =====================================================================
-- 10. RLS 활성화
-- =====================================================================
alter table public.teacher_roles enable row level security;
alter table public.teacher_members enable row level security;
alter table public.teacher_students enable row level security;
alter table public.teacher_attendance enable row level security;
alter table public.teacher_notes enable row level security;
alter table public.teacher_push_subs enable row level security;

-- =====================================================================
-- 11. RLS 정책 정의 (기존 사이트 학생 계정 접근 전면 차단)
-- =====================================================================

-- teacher_roles: 본인 행만 SELECT 허용 (쓰기는 Dashboard/service_role 전용)
drop policy if exists teacher_roles_select_own on public.teacher_roles;
create policy teacher_roles_select_own
  on public.teacher_roles
  for select
  to authenticated
  using (auth.uid() = user_id);

-- teacher_members: 조회(teacher+admin), 추가·수정·삭제(admin 전용)
drop policy if exists teacher_members_select on public.teacher_members;
create policy teacher_members_select
  on public.teacher_members
  for select
  to authenticated
  using (public.is_teacher());

drop policy if exists teacher_members_insert on public.teacher_members;
create policy teacher_members_insert
  on public.teacher_members
  for insert
  to authenticated
  with check (public.is_teacher_admin());

drop policy if exists teacher_members_update on public.teacher_members;
create policy teacher_members_update
  on public.teacher_members
  for update
  to authenticated
  using (public.is_teacher_admin())
  with check (public.is_teacher_admin());

drop policy if exists teacher_members_delete on public.teacher_members;
create policy teacher_members_delete
  on public.teacher_members
  for delete
  to authenticated
  using (public.is_teacher_admin());

-- teacher_students: 조회(teacher+admin), 추가·수정·삭제(admin 전용)
drop policy if exists teacher_students_select on public.teacher_students;
create policy teacher_students_select
  on public.teacher_students
  for select
  to authenticated
  using (public.is_teacher());

drop policy if exists teacher_students_insert on public.teacher_students;
create policy teacher_students_insert
  on public.teacher_students
  for insert
  to authenticated
  with check (public.is_teacher_admin());

drop policy if exists teacher_students_update on public.teacher_students;
create policy teacher_students_update
  on public.teacher_students
  for update
  to authenticated
  using (public.is_teacher_admin())
  with check (public.is_teacher_admin());

drop policy if exists teacher_students_delete on public.teacher_students;
create policy teacher_students_delete
  on public.teacher_students
  for delete
  to authenticated
  using (public.is_teacher_admin());

-- teacher_attendance: 조회·입력·수정(teacher+admin), 삭제(admin 전용)
drop policy if exists teacher_attendance_select on public.teacher_attendance;
create policy teacher_attendance_select
  on public.teacher_attendance
  for select
  to authenticated
  using (public.is_teacher());

drop policy if exists teacher_attendance_insert on public.teacher_attendance;
create policy teacher_attendance_insert
  on public.teacher_attendance
  for insert
  to authenticated
  with check (public.is_teacher());

drop policy if exists teacher_attendance_update on public.teacher_attendance;
create policy teacher_attendance_update
  on public.teacher_attendance
  for update
  to authenticated
  using (public.is_teacher())
  with check (public.is_teacher());

drop policy if exists teacher_attendance_delete on public.teacher_attendance;
create policy teacher_attendance_delete
  on public.teacher_attendance
  for delete
  to authenticated
  using (public.is_teacher_admin());

-- teacher_notes: 조회·입력·수정(teacher+admin), 삭제(admin 전용)
drop policy if exists teacher_notes_select on public.teacher_notes;
create policy teacher_notes_select
  on public.teacher_notes
  for select
  to authenticated
  using (public.is_teacher());

drop policy if exists teacher_notes_insert on public.teacher_notes;
create policy teacher_notes_insert
  on public.teacher_notes
  for insert
  to authenticated
  with check (public.is_teacher());

drop policy if exists teacher_notes_update on public.teacher_notes;
create policy teacher_notes_update
  on public.teacher_notes
  for update
  to authenticated
  using (public.is_teacher())
  with check (public.is_teacher());

drop policy if exists teacher_notes_delete on public.teacher_notes;
create policy teacher_notes_delete
  on public.teacher_notes
  for delete
  to authenticated
  using (public.is_teacher_admin());

-- teacher_push_subs: 직접 SELECT·DELETE는 admin 전용 (등록·해제는 위 RPC 사용)
drop policy if exists teacher_push_subs_admin_select on public.teacher_push_subs;
create policy teacher_push_subs_admin_select
  on public.teacher_push_subs
  for select
  to authenticated
  using (public.is_teacher_admin());

drop policy if exists teacher_push_subs_admin_delete on public.teacher_push_subs;
create policy teacher_push_subs_admin_delete
  on public.teacher_push_subs
  for delete
  to authenticated
  using (public.is_teacher_admin());

-- =====================================================================
-- 12. SCHEMA / TABLE GRANT & REVOKE (anon 차단 + 42501 오류 방지)
--     주의: 기존 사이트가 anon으로 public 스키마를 쓸 수 있으므로
--           schema public의 usage는 anon에서 revoke하지 않습니다.
-- =====================================================================
grant usage on schema public to authenticated;

revoke all on table
  public.teacher_roles,
  public.teacher_members,
  public.teacher_students,
  public.teacher_attendance,
  public.teacher_notes,
  public.teacher_push_subs
from public, anon;

grant select on table public.teacher_roles to authenticated;

grant select, insert, update, delete on table
  public.teacher_members,
  public.teacher_students,
  public.teacher_attendance,
  public.teacher_notes
to authenticated;

grant select, delete on table public.teacher_push_subs to authenticated;

grant all on table
  public.teacher_roles,
  public.teacher_members,
  public.teacher_students,
  public.teacher_attendance,
  public.teacher_notes,
  public.teacher_push_subs
to service_role;

-- =====================================================================
-- 13. 초기 계정 매핑 가이드 (아래 SQL은 Auth Users 2개 생성 후
--     Supabase Dashboard SQL Editor에서만 별도 실행하세요)
-- =====================================================================
/*
insert into public.teacher_roles (user_id, role, label)
select id, 'teacher', '공용 일반교사'
from auth.users
where email = 'teacher@teacher.jungnang.local'
on conflict (user_id) do update set role = excluded.role, label = excluded.label;

insert into public.teacher_roles (user_id, role, label)
select id, 'admin', '공용 임원교사'
from auth.users
where email = 'admin@teacher.jungnang.local'
on conflict (user_id) do update set role = excluded.role, label = excluded.label;

-- 교사 명단은 실제 저장소에 올리지 말고 Dashboard에서만 등록:
insert into public.teacher_members (display_name, class_name, role_hint, sort_order) values
  ('김교사', '임원', 'admin', 10),
  ('박교사', '중1', 'teacher', 20);
*/
