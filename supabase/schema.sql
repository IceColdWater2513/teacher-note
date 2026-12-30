-- =====================================================================
-- 중랑교회 중고등부 교사수첩 (2027) — 전체 Supabase Schema / RLS / GRANT
-- 주의: 기존 사이트 테이블(fixed_prayers, prayer_notes, user_profiles,
--       prayer_logs, bible_mem_user_data)은 일절 수정·삭제하지 않습니다.
-- =====================================================================

-- 1. 공통 updated_at 트리거 함수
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

-- =====================================================================
-- 2. 인증/권한 및 조직도 테이블 (teacher_roles, teacher_members, teacher_students)
-- =====================================================================

-- 내부 계정 2개 역할 매핑 (teacher@ / admin@)
create table if not exists public.teacher_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('teacher', 'admin')),
  label text,
  created_at timestamptz not null default now()
);

-- 교사 프로필 (일반 열람·수정 가능, 추가·삭제는 임원 전용)
create table if not exists public.teacher_members (
  id uuid primary key default gen_random_uuid(),
  display_name text not null,
  gender text not null default '' check (gender in ('형제', '자매', '')),
  position text not null default '',            -- 예: 부장, 고등부 교무, 중등부 교무, 회계, 서기, 담임, 보조
  photo_path text not null default '',          -- Storage private bucket 경로
  class_name text not null default '',          -- 담당 분반 (임원/서기는 빈 문자열 가능)
  team_name text not null default '',           -- 합심팀 / 순종팀 / 희생팀
  phone text not null default '',
  birth_date date,                              -- 연나이(만나이) 자동 계산 기준
  salvation_date text not null default '',      -- 구원생일 (연도 또는 날짜 자유 입력)
  district text not null default '',            -- 구역
  youth_dept text not null default '',          -- 청년회 부서
  extra_service text not null default '',       -- 겸직봉사
  employment_status text not null default '비직장인' check (employment_status in ('직장인', '비직장인')),
  mbti text not null default '',
  likes text not null default '',
  dislikes text not null default '',
  bio text not null default '',                 -- 자기소개
  role_hint text not null default 'teacher' check (role_hint in ('teacher', 'admin')),
  sort_order integer not null default 100,
  push_prefs jsonb not null default '{}'::jsonb,
  timetable jsonb not null default '[]'::jsonb,
  archived_reason text,
  archived_at timestamptz,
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

-- 교사 개인 4자리 PIN 해시 (service_role 전용, 클라이언트 직접 접근 차단)
create table if not exists public.teacher_member_pins (
  member_id uuid primary key references public.teacher_members(id) on delete cascade,
  pin_hash text not null,
  pin_salt text not null,
  is_default_pin boolean not null default true,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_teacher_member_pins_updated_at on public.teacher_member_pins;
create trigger trg_teacher_member_pins_updated_at
  before update on public.teacher_member_pins
  for each row execute function public.teacher_set_updated_at();

-- 앱 전역 설정 (기준 연도, 상단 제목, 참빛모임 요일 등)
create table if not exists public.teacher_app_settings (
  id text primary key default 'default',
  active_year integer not null default 2027,
  site_title text not null default '2027 중고등부 교사수첩',
  chambit_meeting_days jsonb not null default '{}'::jsonb,
  updated_by_member_id uuid references public.teacher_members(id) on delete set null,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_teacher_app_settings_updated_at on public.teacher_app_settings;
create trigger trg_teacher_app_settings_updated_at
  before update on public.teacher_app_settings
  for each row execute function public.teacher_set_updated_at();

-- [임원 전용] 교사 특이사항 (별도 테이블로 일반 교사 API 접근 원천 차단)
create table if not exists public.teacher_member_private_notes (
  member_id uuid primary key references public.teacher_members(id) on delete cascade,
  special_note text not null default '',
  updated_by_member_id uuid references public.teacher_members(id) on delete set null,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_teacher_member_private_notes_updated_at on public.teacher_member_private_notes;
create trigger trg_teacher_member_private_notes_updated_at
  before update on public.teacher_member_private_notes
  for each row execute function public.teacher_set_updated_at();

-- [임원 전용] 교사 지각 짝꿍 설정
create table if not exists public.teacher_buddy_pairs (
  id uuid primary key default gen_random_uuid(),
  member_a_id uuid not null references public.teacher_members(id) on delete cascade,
  member_b_id uuid not null references public.teacher_members(id) on delete cascade,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_teacher_buddy_distinct check (member_a_id <> member_b_id)
);

drop trigger if exists trg_teacher_buddy_pairs_updated_at on public.teacher_buddy_pairs;
create trigger trg_teacher_buddy_pairs_updated_at
  before update on public.teacher_buddy_pairs
  for each row execute function public.teacher_set_updated_at();

-- 학생 프로필 (일반 열람·수정 가능, 추가·삭제는 임원 전용)
create table if not exists public.teacher_students (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  gender text not null default '' check (gender in ('형제', '자매', '')),
  photo_path text not null default '',
  grade text not null check (grade in ('중1', '중2', '중3', '고1', '고2', '고3', '기타')),
  class_name text not null,
  team_name text not null default '',
  assigned_member_id uuid references public.teacher_members(id) on delete set null,
  phone text not null default '',
  birth_date date,
  salvation_date text not null default '',
  parents text not null default '',
  district text not null default '',
  school text not null default '',
  mbti text not null default '',
  likes text not null default '',
  dislikes text not null default '',
  special_note text not null default '',
  graduated_year integer,
  timetable jsonb not null default '[]'::jsonb,
  archived_reason text,
  archived_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_teacher_students_updated_at on public.teacher_students;
create trigger trg_teacher_students_updated_at
  before update on public.teacher_students
  for each row execute function public.teacher_set_updated_at();

create index if not exists idx_teacher_students_active_class
  on public.teacher_students (is_active, class_name, grade, name);

-- =====================================================================
-- 3. 출석부 & 성경읽기표 (향후 달란트 통장 주간 정산 연동 구조)
-- =====================================================================

-- 학생 주간 출석부 (week_sunday: 해당 주 주일 날짜, 달란트 정산 기준키)
create table if not exists public.teacher_student_attendance (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.teacher_students(id) on delete cascade,
  week_sunday date not null,

  -- 토요교제
  sat_status text check (sat_status in ('present', 'late', 'absent', 'no_meeting')),
  sat_late_memo text not null default '',
  sat_absent_reason text not null default '' check (sat_absent_reason in ('', '무단', '병결', '가족일정', '전도', '교회일정')),
  sat_absent_memo text not null default '',

  -- 공과 (주일 오전)
  sun_am_status text check (sun_am_status in ('present', 'late', 'absent', 'no_meeting')),
  sun_am_late_memo text not null default '',
  sun_am_absent_reason text not null default '' check (sun_am_absent_reason in ('', '무단', '병결', '가족일정', '전도', '교회일정')),
  sun_am_absent_memo text not null default '',

  -- 묵상교제 (주일 오후)
  sun_pm_status text check (sun_pm_status in ('present', 'late', 'absent', 'no_meeting')),
  sun_pm_late_memo text not null default '',
  sun_pm_absent_reason text not null default '' check (sun_pm_absent_reason in ('', '무단', '병결', '가족일정', '전도', '교회일정')),
  sun_pm_absent_memo text not null default '',

  -- 참빛 / 헌금 / 암송
  chambit text check (chambit in ('none', 'brought', 'written')),
  offering boolean,
  memory_verse boolean,

  -- 향후 달란트 통장 웹사이트 연동용 정산 상태
  talent_settled boolean not null default false,
  talent_points integer not null default 0,

  checked_by_member_id uuid references public.teacher_members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_teacher_student_attendance_week unique (student_id, week_sunday)
);

drop trigger if exists trg_teacher_student_attendance_updated_at on public.teacher_student_attendance;
create trigger trg_teacher_student_attendance_updated_at
  before update on public.teacher_student_attendance
  for each row execute function public.teacher_set_updated_at();

create index if not exists idx_teacher_student_attendance_week
  on public.teacher_student_attendance (week_sunday desc);

-- 학생 일별 성경읽기표 (향후 달란트 통장 주간 집계용 week_sunday 병행 저장)
create table if not exists public.teacher_bible_reading (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.teacher_students(id) on delete cascade,
  read_date date not null,
  week_sunday date not null,
  is_read boolean not null default true,
  talent_settled boolean not null default false,
  talent_settled_at timestamptz,
  checked_by_member_id uuid references public.teacher_members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_teacher_bible_reading_date unique (student_id, read_date)
);

drop trigger if exists trg_teacher_bible_reading_updated_at on public.teacher_bible_reading;
create trigger trg_teacher_bible_reading_updated_at
  before update on public.teacher_bible_reading
  for each row execute function public.teacher_set_updated_at();

create index if not exists idx_teacher_bible_reading_date
  on public.teacher_bible_reading (read_date desc);
create index if not exists idx_teacher_bible_reading_week
  on public.teacher_bible_reading (week_sunday desc);

-- [임원 전용] 교사 주간 출석부
create table if not exists public.teacher_staff_attendance (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.teacher_members(id) on delete cascade,
  week_sunday date not null,

  wed_status text check (wed_status in ('present', 'late', 'absent', 'no_meeting')),
  wed_detail jsonb not null default '{}'::jsonb,

  thu_status text check (thu_status in ('present', 'late', 'absent', 'no_meeting')),
  thu_detail jsonb not null default '{}'::jsonb,

  sat_prayer_status text check (sat_prayer_status in ('present', 'late', 'absent', 'no_meeting')),
  sat_prayer_detail jsonb not null default '{}'::jsonb,

  sat_fellowship_status text check (sat_fellowship_status in ('present', 'late', 'absent', 'no_meeting')),
  sat_fellowship_detail jsonb not null default '{}'::jsonb,

  sun_am_status text check (sun_am_status in ('present', 'late', 'absent', 'no_meeting')),
  sun_am_late_fee boolean not null default false,
  sun_am_detail jsonb not null default '{}'::jsonb,

  sun_pm_status text check (sun_pm_status in ('present', 'late', 'absent', 'no_meeting')),
  sun_pm_detail jsonb not null default '{}'::jsonb,

  lesson_plan_done boolean,                      -- 그 주 분반지도안 작성여부 (true=작성/사유미작성/공과미운영, false=미작성, null=미입력)
  lesson_plan_status text check (lesson_plan_status in ('written', 'missing', 'excused', 'no_lesson')),
  lesson_plan_memo text not null default '',
  lesson_plan_fail boolean not null default false,  -- 주일 오전 분반지도안 발표 실패 (벌금 2,000원)
  memory_verse_fail boolean not null default false, -- 주일 오전 암송 발표 실패 (벌금 2,000원)

  checked_by_member_id uuid references public.teacher_members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_teacher_staff_attendance_week unique (member_id, week_sunday)
);

drop trigger if exists trg_teacher_staff_attendance_updated_at on public.teacher_staff_attendance;
create trigger trg_teacher_staff_attendance_updated_at
  before update on public.teacher_staff_attendance
  for each row execute function public.teacher_set_updated_at();

create index if not exists idx_teacher_staff_attendance_week
  on public.teacher_staff_attendance (week_sunday desc);

-- [임원 전용] 월별 교사회비 (직장인 5,000 / 비직장인 3,000)
create table if not exists public.teacher_staff_dues (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.teacher_members(id) on delete cascade,
  year_month text not null check (year_month ~ '^\d{4}-\d{2}$'),
  amount integer not null,
  is_paid boolean not null default false,
  paid_at timestamptz,
  memo text not null default '',
  updated_by_member_id uuid references public.teacher_members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_teacher_staff_dues_month unique (member_id, year_month)
);

drop trigger if exists trg_teacher_staff_dues_updated_at on public.teacher_staff_dues;
create trigger trg_teacher_staff_dues_updated_at
  before update on public.teacher_staff_dues
  for each row execute function public.teacher_set_updated_at();

-- [임원 전용] 지각비 & 벌금 정산 내역 (납부 여부 체크 포함)
create table if not exists public.teacher_staff_fines (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.teacher_members(id) on delete cascade,
  week_sunday date not null,
  fine_type text not null check (fine_type in ('late_self', 'late_buddy', 'lesson_plan_fail', 'memory_verse_fail')),
  source_member_id uuid not null references public.teacher_members(id) on delete cascade,
  amount integer not null,
  is_paid boolean not null default false,
  paid_at timestamptz,
  memo text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_teacher_staff_fines_key unique (member_id, week_sunday, fine_type, source_member_id)
);

drop trigger if exists trg_teacher_staff_fines_updated_at on public.teacher_staff_fines;
create trigger trg_teacher_staff_fines_updated_at
  before update on public.teacher_staff_fines
  for each row execute function public.teacher_set_updated_at();

-- =====================================================================
-- 4. 심방 / 전도 / 기도 / 묵상릴레이 / 캘린더 / 공지사항
-- =====================================================================

-- 학생 심방기록
create table if not exists public.teacher_student_visitations (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.teacher_students(id) on delete cascade,
  student_ids uuid[] not null default '{}',
  visit_type text not null default 'visitation' check (visit_type in ('visitation', 'retreat')),
  visit_date date not null,
  content text not null default '',
  photo_path text not null default '',
  photo_paths text[] not null default '{}',
  author_member_id uuid references public.teacher_members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_teacher_student_visitations_photo_paths_max3 check (cardinality(photo_paths) <= 3)
);

drop trigger if exists trg_teacher_student_visitations_updated_at on public.teacher_student_visitations;
create trigger trg_teacher_student_visitations_updated_at
  before update on public.teacher_student_visitations
  for each row execute function public.teacher_set_updated_at();

create index if not exists idx_teacher_student_visitations_date
  on public.teacher_student_visitations (visit_date desc);

-- [임원 전용] 교사 심방기록
create table if not exists public.teacher_staff_visitations (
  id uuid primary key default gen_random_uuid(),
  target_member_id uuid not null references public.teacher_members(id) on delete cascade,
  target_member_ids uuid[] not null default '{}',
  visit_type text not null default 'visitation' check (visit_type in ('visitation', 'retreat')),
  visit_date date not null,
  content text not null default '',
  photo_path text not null default '',
  photo_paths text[] not null default '{}',
  author_member_id uuid references public.teacher_members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_teacher_staff_visitations_photo_paths_max3 check (cardinality(photo_paths) <= 3)
);

drop trigger if exists trg_teacher_staff_visitations_updated_at on public.teacher_staff_visitations;
create trigger trg_teacher_staff_visitations_updated_at
  before update on public.teacher_staff_visitations
  for each row execute function public.teacher_set_updated_at();

create index if not exists idx_teacher_staff_visitations_date
  on public.teacher_staff_visitations (visit_date desc);

-- 전도기록
create table if not exists public.teacher_evangelism (
  id uuid primary key default gen_random_uuid(),
  evangelizer_student_id uuid references public.teacher_students(id) on delete set null,
  evangelizer_member_id uuid references public.teacher_members(id) on delete set null,
  evangelizer_custom_name text not null default '',
  target_name text not null default '',
  target_gender text not null default '' check (target_gender in ('', '형제', '자매', '기타')),
  target_grade text not null default '' check (target_grade in ('', '중1', '중2', '중3', '고1', '고2', '고3', '기타')),
  target_relation text not null default '',
  event_date date not null,
  content text not null default '',
  photo_path text not null default '',
  photo_paths text[] not null default '{}',
  author_member_id uuid references public.teacher_members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_teacher_evangelism_photo_paths_max3 check (cardinality(photo_paths) <= 3),
  constraint chk_teacher_evangelism_inducer check (
    evangelizer_student_id is not null
    or evangelizer_member_id is not null
    or trim(evangelizer_custom_name) <> ''
  )
);

drop trigger if exists trg_teacher_evangelism_updated_at on public.teacher_evangelism;
create trigger trg_teacher_evangelism_updated_at
  before update on public.teacher_evangelism
  for each row execute function public.teacher_set_updated_at();

create index if not exists idx_teacher_evangelism_date
  on public.teacher_evangelism (event_date desc);

-- 기도 상단 고정 공지형 2개 (교사 가족전도 합심기도 / 토요 기도모임 기도제목)
create table if not exists public.teacher_prayer_banners (
  key text primary key check (key in ('family_evangelism', 'sat_prayer')),
  title text not null,
  content text not null default '',
  photo_path text not null default '',
  photo_paths text[] not null default '{}',
  updated_by_member_id uuid references public.teacher_members(id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint chk_teacher_prayer_banners_photo_paths_max3 check (cardinality(photo_paths) <= 3)
);

drop trigger if exists trg_teacher_prayer_banners_updated_at on public.teacher_prayer_banners;
create trigger trg_teacher_prayer_banners_updated_at
  before update on public.teacher_prayer_banners
  for each row execute function public.teacher_set_updated_at();

-- 학생 기도제목 게시글
create table if not exists public.teacher_student_prayers (
  id uuid primary key default gen_random_uuid(),
  student_id uuid references public.teacher_students(id) on delete set null,
  content text not null,
  author_member_id uuid references public.teacher_members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_teacher_student_prayers_updated_at on public.teacher_student_prayers;
create trigger trg_teacher_student_prayers_updated_at
  before update on public.teacher_student_prayers
  for each row execute function public.teacher_set_updated_at();

-- 묵상릴레이 게시판
create table if not exists public.teacher_meditation_relay (
  id uuid primary key default gen_random_uuid(),
  author_member_id uuid not null references public.teacher_members(id) on delete cascade,
  post_date date not null,
  content text not null default '',
  photo_path text not null default '',
  photo_paths text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_teacher_meditation_relay_photo_paths_max3 check (cardinality(photo_paths) <= 3)
);

drop trigger if exists trg_teacher_meditation_relay_updated_at on public.teacher_meditation_relay;
create trigger trg_teacher_meditation_relay_updated_at
  before update on public.teacher_meditation_relay
  for each row execute function public.teacher_set_updated_at();

create index if not exists idx_teacher_meditation_relay_date
  on public.teacher_meditation_relay (post_date desc);

-- 묵상순번 자동 로테이션 설정 (형제순번 / 자매순번)
create table if not exists public.teacher_meditation_config (
  id text primary key check (id = 'default'),
  start_sunday date not null default date '2027-01-03',
  brother_order uuid[] not null default '{}',
  sister_order uuid[] not null default '{}',
  updated_by_member_id uuid references public.teacher_members(id) on delete set null,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_teacher_meditation_config_updated_at on public.teacher_meditation_config;
create trigger trg_teacher_meditation_config_updated_at
  before update on public.teacher_meditation_config
  for each row execute function public.teacher_set_updated_at();

-- 특정 주 묵상순번 수동 교체 (임원 전용)
create table if not exists public.teacher_meditation_overrides (
  week_sunday date primary key,
  brother_member_id uuid references public.teacher_members(id) on delete set null,
  sister_member_id uuid references public.teacher_members(id) on delete set null,
  memo text not null default '',
  updated_at timestamptz not null default now()
);

-- 캘린더 일정
create table if not exists public.teacher_calendar_events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  event_date date not null,
  end_date date,
  event_time text not null default '',          -- 예: '08:20', '13:20', '14:30', '21:00'
  tag text not null check (tag in ('church', 'youth', 'teacher_meeting', 'sat_fellowship', 'class_event', 'lesson')),
  memo text not null default '',
  sort_order integer,
  is_default_recurring boolean not null default false,
  author_member_id uuid references public.teacher_members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_teacher_calendar_end_date check (end_date is null or end_date >= event_date)
);

drop trigger if exists trg_teacher_calendar_events_updated_at on public.teacher_calendar_events;
create trigger trg_teacher_calendar_events_updated_at
  before update on public.teacher_calendar_events
  for each row execute function public.teacher_set_updated_at();

create index if not exists idx_teacher_calendar_events_date
  on public.teacher_calendar_events (event_date asc);

-- 주차별 공과제목 & 암송 (공지사항 상단 표시, 임원 전용 관리)
create table if not exists public.teacher_weekly_lessons (
  week_sunday date primary key,
  lesson_title text not null default '',
  memory_verse text not null default '',
  updated_by_member_id uuid references public.teacher_members(id) on delete set null,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_teacher_weekly_lessons_updated_at on public.teacher_weekly_lessons;
create trigger trg_teacher_weekly_lessons_updated_at
  before update on public.teacher_weekly_lessons
  for each row execute function public.teacher_set_updated_at();

-- 공지사항 게시글
create table if not exists public.teacher_notices (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  content text not null default '',
  photo_path text not null default '',
  photo_paths text[] not null default '{}',
  attachment_path text not null default '',
  attachment_name text not null default '',
  is_pinned boolean not null default false,
  pin_order integer not null default 0,
  author_member_id uuid references public.teacher_members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_teacher_notices_photo_paths_max3 check (cardinality(photo_paths) <= 3)
);

drop trigger if exists trg_teacher_notices_updated_at on public.teacher_notices;
create trigger trg_teacher_notices_updated_at
  before update on public.teacher_notices
  for each row execute function public.teacher_set_updated_at();

drop index if exists public.idx_teacher_notices_pinned_created;
create index if not exists idx_teacher_notices_pinned_order_created
  on public.teacher_notices (is_pinned desc, pin_order asc, created_at desc);

-- 모든 게시글 공용 댓글
create table if not exists public.teacher_post_comments (
  id uuid primary key default gen_random_uuid(),
  post_type text not null check (post_type in (
    'notice',
    'student_visitation',
    'staff_visitation',
    'evangelism',
    'student_prayer',
    'prayer_banner',
    'meditation_relay'
  )),
  post_id text not null,
  content text not null,
  author_member_id uuid references public.teacher_members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_teacher_post_comments_updated_at on public.teacher_post_comments;
create trigger trg_teacher_post_comments_updated_at
  before update on public.teacher_post_comments
  for each row execute function public.teacher_set_updated_at();

create index if not exists idx_teacher_post_comments_target
  on public.teacher_post_comments (post_type, post_id, created_at asc);

-- 영구 알림 피드 (푸시·새 글·댓글 등) & 교사별 읽음 상태
create table if not exists public.teacher_notifications (
  id uuid primary key default gen_random_uuid(),
  event_type text not null check (event_type in (
    'manual_push',
    'new_notice',
    'new_student_visitation',
    'new_staff_visitation',
    'new_evangelism',
    'new_student_prayer',
    'new_prayer_banner',
    'new_meditation',
    'new_comment',
    'student_absent_warning',
    'staff_absent_warning',
    'meditation_turn'
  )),
  title text not null,
  body text not null default '',
  target_url text not null default '#notices',
  target_role text not null default 'all' check (target_role in ('all', 'teacher', 'admin', 'selected')),
  target_member_ids uuid[] not null default '{}',
  source_member_id uuid references public.teacher_members(id) on delete set null,
  ref_type text not null default '',
  ref_id text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_teacher_notifications_created
  on public.teacher_notifications (created_at desc);

create table if not exists public.teacher_notification_reads (
  notification_id uuid not null references public.teacher_notifications(id) on delete cascade,
  member_id uuid not null references public.teacher_members(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (notification_id, member_id)
);

create index if not exists idx_teacher_notification_reads_member
  on public.teacher_notification_reads (member_id);

-- 기기 단위 Web Push 구독 테이블 (endpoint UNIQUE)
create table if not exists public.teacher_push_subs (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique,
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

-- 게시글/댓글 공용 이모티콘 공감 (리액션 8종)
create table if not exists public.teacher_reactions (
  id uuid primary key default gen_random_uuid(),
  target_type text not null check (target_type in (
    'notice', 'student_visitation', 'staff_visitation', 'evangelism',
    'prayer_banner', 'student_prayer', 'meditation_relay', 'comment'
  )),
  target_id text not null,
  parent_post_type text not null default '',
  parent_post_id text not null default '',
  reaction_key text not null check (reaction_key in (
    'heart', 'thumbs_up', 'pray', 'sad', 'laugh', 'surprised', 'fire', 'angry'
  )),
  member_id uuid not null references public.teacher_members(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (target_type, target_id, reaction_key, member_id)
);

create index if not exists idx_teacher_reactions_target
  on public.teacher_reactions (target_type, target_id);
create index if not exists idx_teacher_reactions_parent
  on public.teacher_reactions (parent_post_type, parent_post_id);

-- =====================================================================
-- 5. SECURITY DEFINER 헬퍼 함수 (RLS 무한 재귀 42P17 방지)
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

-- 공지사항 상단 고정(is_pinned) 및 순서(pin_order)는 임원 교사만 변경 가능하도록 DB 트리거로 강제
create or replace function public.teacher_guard_notice_pin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() = 'service_role' then
    return new;
  end if;

  if tg_op = 'INSERT' and (new.is_pinned = true or coalesce(new.pin_order, 0) <> 0) and not public.is_teacher_admin() then
    raise exception 'Only admin teachers can pin notices' using errcode = '42501';
  end if;

  if tg_op = 'UPDATE'
     and (new.is_pinned is distinct from old.is_pinned or new.pin_order is distinct from old.pin_order)
     and not public.is_teacher_admin() then
    raise exception 'Only admin teachers can change notice pin status or order' using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_teacher_notices_guard_pin on public.teacher_notices;
create trigger trg_teacher_notices_guard_pin
  before insert or update on public.teacher_notices
  for each row execute function public.teacher_guard_notice_pin();

-- 교사 role_hint 변조 차단 트리거 (임원만 변경 가능)
create or replace function public.teacher_guard_member_role_hint()
returns trigger
language plpgsql
security definer
set search_path = 'public'
as $$
begin
  if auth.uid() is null then
    return new;
  end if;

  if not public.is_teacher_admin() then
    if tg_op = 'INSERT' then
      new.role_hint := 'teacher';
    elsif tg_op = 'UPDATE' and new.role_hint is distinct from old.role_hint then
      raise exception '임원 권한(role_hint)은 임원 교사만 변경할 수 있습니다.' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_teacher_members_guard_role_hint on public.teacher_members;
create trigger trg_teacher_members_guard_role_hint
  before insert or update on public.teacher_members
  for each row execute function public.teacher_guard_member_role_hint();

-- =====================================================================
-- 6. 푸시 구독 등록/해제 RPC (role 서버 강제 + member_id 검증)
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
-- 7. RLS 활성화
-- =====================================================================
alter table public.teacher_roles enable row level security;
alter table public.teacher_members enable row level security;
alter table public.teacher_member_private_notes enable row level security;
alter table public.teacher_buddy_pairs enable row level security;
alter table public.teacher_students enable row level security;
alter table public.teacher_student_attendance enable row level security;
alter table public.teacher_bible_reading enable row level security;
alter table public.teacher_staff_attendance enable row level security;
alter table public.teacher_staff_dues enable row level security;
alter table public.teacher_staff_fines enable row level security;
alter table public.teacher_student_visitations enable row level security;
alter table public.teacher_staff_visitations enable row level security;
alter table public.teacher_evangelism enable row level security;
alter table public.teacher_prayer_banners enable row level security;
alter table public.teacher_student_prayers enable row level security;
alter table public.teacher_meditation_relay enable row level security;
alter table public.teacher_meditation_config enable row level security;
alter table public.teacher_meditation_overrides enable row level security;
alter table public.teacher_calendar_events enable row level security;
alter table public.teacher_weekly_lessons enable row level security;
alter table public.teacher_notices enable row level security;
alter table public.teacher_push_subs enable row level security;

-- =====================================================================
-- 8. RLS 정책 정의 (기존 사이트 학생 계정 접근 전면 차단)
-- =====================================================================

-- teacher_roles: 본인 행만 SELECT
drop policy if exists teacher_roles_select_own on public.teacher_roles;
create policy teacher_roles_select_own on public.teacher_roles
  for select to authenticated using (auth.uid() = user_id);

-- teacher_members: 조회·수정(teacher+admin), 추가·삭제(admin 전용)
drop policy if exists teacher_members_select on public.teacher_members;
create policy teacher_members_select on public.teacher_members
  for select to authenticated using (public.is_teacher());
drop policy if exists teacher_members_update on public.teacher_members;
create policy teacher_members_update on public.teacher_members
  for update to authenticated using (public.is_teacher()) with check (public.is_teacher());
drop policy if exists teacher_members_insert on public.teacher_members;
create policy teacher_members_insert on public.teacher_members
  for insert to authenticated with check (public.is_teacher_admin());
drop policy if exists teacher_members_delete on public.teacher_members;
create policy teacher_members_delete on public.teacher_members
  for delete to authenticated using (public.is_teacher_admin());

-- teacher_students: 조회·수정(teacher+admin), 추가·삭제(admin 전용)
drop policy if exists teacher_students_select on public.teacher_students;
create policy teacher_students_select on public.teacher_students
  for select to authenticated using (public.is_teacher());
drop policy if exists teacher_students_update on public.teacher_students;
create policy teacher_students_update on public.teacher_students
  for update to authenticated using (public.is_teacher()) with check (public.is_teacher());
drop policy if exists teacher_students_insert on public.teacher_students;
create policy teacher_students_insert on public.teacher_students
  for insert to authenticated with check (public.is_teacher_admin());
drop policy if exists teacher_students_delete on public.teacher_students;
create policy teacher_students_delete on public.teacher_students
  for delete to authenticated using (public.is_teacher_admin());

-- [임원 전용] 테이블 6종 (일반 교사 읽기/쓰기 전면 차단)
drop policy if exists teacher_member_private_notes_admin on public.teacher_member_private_notes;
create policy teacher_member_private_notes_admin on public.teacher_member_private_notes
  for all to authenticated using (public.is_teacher_admin()) with check (public.is_teacher_admin());

drop policy if exists teacher_buddy_pairs_admin on public.teacher_buddy_pairs;
create policy teacher_buddy_pairs_admin on public.teacher_buddy_pairs
  for all to authenticated using (public.is_teacher_admin()) with check (public.is_teacher_admin());

drop policy if exists teacher_staff_attendance_admin on public.teacher_staff_attendance;
create policy teacher_staff_attendance_admin on public.teacher_staff_attendance
  for all to authenticated using (public.is_teacher_admin()) with check (public.is_teacher_admin());

drop policy if exists teacher_staff_dues_admin on public.teacher_staff_dues;
create policy teacher_staff_dues_admin on public.teacher_staff_dues
  for all to authenticated using (public.is_teacher_admin()) with check (public.is_teacher_admin());

drop policy if exists teacher_staff_fines_admin on public.teacher_staff_fines;
create policy teacher_staff_fines_admin on public.teacher_staff_fines
  for all to authenticated using (public.is_teacher_admin()) with check (public.is_teacher_admin());

drop policy if exists teacher_staff_visitations_admin on public.teacher_staff_visitations;
create policy teacher_staff_visitations_admin on public.teacher_staff_visitations
  for all to authenticated using (public.is_teacher_admin()) with check (public.is_teacher_admin());

-- 학생 출석부: 조회·입력·수정(teacher+admin), 삭제(admin 전용)
drop policy if exists teacher_student_attendance_select on public.teacher_student_attendance;
create policy teacher_student_attendance_select on public.teacher_student_attendance
  for select to authenticated using (public.is_teacher());
drop policy if exists teacher_student_attendance_insert on public.teacher_student_attendance;
create policy teacher_student_attendance_insert on public.teacher_student_attendance
  for insert to authenticated with check (public.is_teacher());
drop policy if exists teacher_student_attendance_update on public.teacher_student_attendance;
create policy teacher_student_attendance_update on public.teacher_student_attendance
  for update to authenticated
  using (public.is_teacher() and (coalesce(talent_settled, false) = false or public.is_teacher_admin()))
  with check (public.is_teacher() and (coalesce(talent_settled, false) = false or public.is_teacher_admin()));
drop policy if exists teacher_student_attendance_delete on public.teacher_student_attendance;
create policy teacher_student_attendance_delete on public.teacher_student_attendance
  for delete to authenticated using (public.is_teacher() and coalesce(talent_settled, false) = false);

-- 성경읽기표: 전체 교사 CRUD (정산 완료 행은 임원만 수정/삭제)
drop policy if exists teacher_bible_reading_all on public.teacher_bible_reading;
drop policy if exists teacher_bible_reading_select on public.teacher_bible_reading;
create policy teacher_bible_reading_select on public.teacher_bible_reading
  for select to authenticated using (public.is_teacher());
drop policy if exists teacher_bible_reading_insert on public.teacher_bible_reading;
create policy teacher_bible_reading_insert on public.teacher_bible_reading
  for insert to authenticated
  with check (public.is_teacher() and (coalesce(talent_settled, false) = false or public.is_teacher_admin()));
drop policy if exists teacher_bible_reading_update on public.teacher_bible_reading;
create policy teacher_bible_reading_update on public.teacher_bible_reading
  for update to authenticated
  using (public.is_teacher() and (coalesce(talent_settled, false) = false or public.is_teacher_admin()))
  with check (public.is_teacher() and (coalesce(talent_settled, false) = false or public.is_teacher_admin()));
drop policy if exists teacher_bible_reading_delete on public.teacher_bible_reading;
create policy teacher_bible_reading_delete on public.teacher_bible_reading
  for delete to authenticated
  using (public.is_teacher() and (coalesce(talent_settled, false) = false or public.is_teacher_admin()));

-- 게시글/공유 기록 테이블 (UI에서 본인 작성글 + 임원만 수정·삭제 허용)
drop policy if exists teacher_student_visitations_all on public.teacher_student_visitations;
create policy teacher_student_visitations_all on public.teacher_student_visitations
  for all to authenticated using (public.is_teacher()) with check (public.is_teacher());

drop policy if exists teacher_evangelism_all on public.teacher_evangelism;
create policy teacher_evangelism_all on public.teacher_evangelism
  for all to authenticated using (public.is_teacher()) with check (public.is_teacher());

drop policy if exists teacher_prayer_banners_all on public.teacher_prayer_banners;
create policy teacher_prayer_banners_all on public.teacher_prayer_banners
  for all to authenticated using (public.is_teacher()) with check (public.is_teacher());

drop policy if exists teacher_student_prayers_all on public.teacher_student_prayers;
create policy teacher_student_prayers_all on public.teacher_student_prayers
  for all to authenticated using (public.is_teacher()) with check (public.is_teacher());

drop policy if exists teacher_meditation_relay_all on public.teacher_meditation_relay;
create policy teacher_meditation_relay_all on public.teacher_meditation_relay
  for all to authenticated using (public.is_teacher()) with check (public.is_teacher());

drop policy if exists teacher_calendar_events_all on public.teacher_calendar_events;
create policy teacher_calendar_events_all on public.teacher_calendar_events
  for all to authenticated using (public.is_teacher()) with check (public.is_teacher());

drop policy if exists teacher_notices_all on public.teacher_notices;
create policy teacher_notices_all on public.teacher_notices
  for all to authenticated using (public.is_teacher()) with check (public.is_teacher());

-- 묵상순번 & 주차별 공과제목: 전체 조회, 임원 전용 수정
drop policy if exists teacher_meditation_config_select on public.teacher_meditation_config;
create policy teacher_meditation_config_select on public.teacher_meditation_config
  for select to authenticated using (public.is_teacher());
drop policy if exists teacher_meditation_config_admin on public.teacher_meditation_config;
create policy teacher_meditation_config_admin on public.teacher_meditation_config
  for all to authenticated using (public.is_teacher_admin()) with check (public.is_teacher_admin());

drop policy if exists teacher_meditation_overrides_select on public.teacher_meditation_overrides;
create policy teacher_meditation_overrides_select on public.teacher_meditation_overrides
  for select to authenticated using (public.is_teacher());
drop policy if exists teacher_meditation_overrides_admin on public.teacher_meditation_overrides;
create policy teacher_meditation_overrides_admin on public.teacher_meditation_overrides
  for all to authenticated using (public.is_teacher_admin()) with check (public.is_teacher_admin());

drop policy if exists teacher_weekly_lessons_select on public.teacher_weekly_lessons;
create policy teacher_weekly_lessons_select on public.teacher_weekly_lessons
  for select to authenticated using (public.is_teacher());
drop policy if exists teacher_weekly_lessons_admin on public.teacher_weekly_lessons;
create policy teacher_weekly_lessons_admin on public.teacher_weekly_lessons
  for all to authenticated using (public.is_teacher_admin()) with check (public.is_teacher_admin());

-- teacher_push_subs: 직접 SELECT·DELETE는 admin 전용 (등록·해제는 RPC 사용)
drop policy if exists teacher_push_subs_admin_select on public.teacher_push_subs;
create policy teacher_push_subs_admin_select on public.teacher_push_subs
  for select to authenticated using (public.is_teacher_admin());
drop policy if exists teacher_push_subs_admin_delete on public.teacher_push_subs;
create policy teacher_push_subs_admin_delete on public.teacher_push_subs
  for delete to authenticated using (public.is_teacher_admin());

-- 댓글 / 알림 / 읽음 상태 RLS (교사 심방 관련은 임원 전용)
alter table public.teacher_post_comments enable row level security;
alter table public.teacher_notifications enable row level security;
alter table public.teacher_notification_reads enable row level security;

drop policy if exists teacher_post_comments_select on public.teacher_post_comments;
create policy teacher_post_comments_select on public.teacher_post_comments
  for select to authenticated
  using (case when post_type = 'staff_visitation' then public.is_teacher_admin() else public.is_teacher() end);

drop policy if exists teacher_post_comments_insert on public.teacher_post_comments;
create policy teacher_post_comments_insert on public.teacher_post_comments
  for insert to authenticated
  with check (case when post_type = 'staff_visitation' then public.is_teacher_admin() else public.is_teacher() end);

drop policy if exists teacher_post_comments_update on public.teacher_post_comments;
create policy teacher_post_comments_update on public.teacher_post_comments
  for update to authenticated
  using (case when post_type = 'staff_visitation' then public.is_teacher_admin() else public.is_teacher() end)
  with check (case when post_type = 'staff_visitation' then public.is_teacher_admin() else public.is_teacher() end);

drop policy if exists teacher_post_comments_delete on public.teacher_post_comments;
create policy teacher_post_comments_delete on public.teacher_post_comments
  for delete to authenticated
  using (case when post_type = 'staff_visitation' then public.is_teacher_admin() else public.is_teacher() end);

drop policy if exists teacher_notifications_select on public.teacher_notifications;
create policy teacher_notifications_select on public.teacher_notifications
  for select to authenticated
  using (case when target_role = 'admin' or event_type = 'new_staff_visitation' then public.is_teacher_admin() else public.is_teacher() end);

drop policy if exists teacher_notifications_insert on public.teacher_notifications;
create policy teacher_notifications_insert on public.teacher_notifications
  for insert to authenticated
  with check (case when target_role = 'admin' or event_type = 'new_staff_visitation' then public.is_teacher_admin() else public.is_teacher() end);

drop policy if exists teacher_notifications_delete_admin on public.teacher_notifications;
create policy teacher_notifications_delete_admin on public.teacher_notifications
  for delete to authenticated
  using (public.is_teacher_admin() or (public.is_teacher() and event_type <> 'manual_push' and target_role <> 'admin'));

drop policy if exists teacher_notification_reads_all on public.teacher_notification_reads;
create policy teacher_notification_reads_all on public.teacher_notification_reads
  for all to authenticated using (public.is_teacher()) with check (public.is_teacher());

-- 신규 테이블 RLS (teacher_member_pins, teacher_app_settings, teacher_reactions)
alter table public.teacher_member_pins enable row level security;
alter table public.teacher_app_settings enable row level security;
alter table public.teacher_reactions enable row level security;

drop policy if exists teacher_app_settings_select on public.teacher_app_settings;
create policy teacher_app_settings_select on public.teacher_app_settings
  for select to authenticated using (public.is_teacher());
drop policy if exists teacher_app_settings_admin_write on public.teacher_app_settings;
create policy teacher_app_settings_admin_write on public.teacher_app_settings
  for all to authenticated using (public.is_teacher_admin()) with check (public.is_teacher_admin());

drop policy if exists teacher_reactions_select on public.teacher_reactions;
create policy teacher_reactions_select on public.teacher_reactions
  for select to authenticated using (
    case
      when target_type = 'staff_visitation' then public.is_teacher_admin()
      when target_type = 'comment' and parent_post_type = 'staff_visitation' then public.is_teacher_admin()
      when target_type = 'comment' and exists (
        select 1 from public.teacher_post_comments c
        where c.id::text = teacher_reactions.target_id and c.post_type = 'staff_visitation'
      ) then public.is_teacher_admin()
      else public.is_teacher()
    end
  );
drop policy if exists teacher_reactions_insert on public.teacher_reactions;
create policy teacher_reactions_insert on public.teacher_reactions
  for insert to authenticated with check (
    case
      when target_type = 'staff_visitation' then public.is_teacher_admin()
      when target_type = 'comment' and parent_post_type = 'staff_visitation' then public.is_teacher_admin()
      when target_type = 'comment' and exists (
        select 1 from public.teacher_post_comments c
        where c.id::text = teacher_reactions.target_id and c.post_type = 'staff_visitation'
      ) then public.is_teacher_admin()
      else public.is_teacher()
    end
  );
drop policy if exists teacher_reactions_delete on public.teacher_reactions;
create policy teacher_reactions_delete on public.teacher_reactions
  for delete to authenticated using (
    case
      when target_type = 'staff_visitation' then public.is_teacher_admin()
      when target_type = 'comment' and parent_post_type = 'staff_visitation' then public.is_teacher_admin()
      when target_type = 'comment' and exists (
        select 1 from public.teacher_post_comments c
        where c.id::text = teacher_reactions.target_id and c.post_type = 'staff_visitation'
      ) then public.is_teacher_admin()
      else public.is_teacher()
    end
  );

-- =====================================================================
-- 9. SCHEMA / TABLE GRANT & REVOKE (anon 차단 + 42501 오류 방지)
-- =====================================================================
grant usage on schema public to authenticated;

revoke all on table
  public.teacher_roles,
  public.teacher_members,
  public.teacher_member_private_notes,
  public.teacher_buddy_pairs,
  public.teacher_students,
  public.teacher_student_attendance,
  public.teacher_bible_reading,
  public.teacher_staff_attendance,
  public.teacher_staff_dues,
  public.teacher_staff_fines,
  public.teacher_student_visitations,
  public.teacher_staff_visitations,
  public.teacher_evangelism,
  public.teacher_prayer_banners,
  public.teacher_student_prayers,
  public.teacher_meditation_relay,
  public.teacher_meditation_config,
  public.teacher_meditation_overrides,
  public.teacher_calendar_events,
  public.teacher_weekly_lessons,
  public.teacher_notices,
  public.teacher_push_subs,
  public.teacher_post_comments,
  public.teacher_notifications,
  public.teacher_notification_reads,
  public.teacher_member_pins,
  public.teacher_app_settings,
  public.teacher_reactions
from public, anon;

grant select on table public.teacher_roles to authenticated;
grant select, insert, delete on table public.teacher_reactions to authenticated;
grant select, insert, update, delete on table public.teacher_app_settings to authenticated;

grant select, insert, update, delete on table
  public.teacher_members,
  public.teacher_member_private_notes,
  public.teacher_buddy_pairs,
  public.teacher_students,
  public.teacher_student_attendance,
  public.teacher_bible_reading,
  public.teacher_staff_attendance,
  public.teacher_staff_dues,
  public.teacher_staff_fines,
  public.teacher_student_visitations,
  public.teacher_staff_visitations,
  public.teacher_evangelism,
  public.teacher_prayer_banners,
  public.teacher_student_prayers,
  public.teacher_meditation_relay,
  public.teacher_meditation_config,
  public.teacher_meditation_overrides,
  public.teacher_calendar_events,
  public.teacher_weekly_lessons,
  public.teacher_notices,
  public.teacher_post_comments,
  public.teacher_notification_reads
to authenticated;

grant select, insert, delete on table public.teacher_notifications to authenticated;

grant select, delete on table public.teacher_push_subs to authenticated;

grant all on table
  public.teacher_roles,
  public.teacher_members,
  public.teacher_member_private_notes,
  public.teacher_buddy_pairs,
  public.teacher_students,
  public.teacher_student_attendance,
  public.teacher_bible_reading,
  public.teacher_staff_attendance,
  public.teacher_staff_dues,
  public.teacher_staff_fines,
  public.teacher_student_visitations,
  public.teacher_staff_visitations,
  public.teacher_evangelism,
  public.teacher_prayer_banners,
  public.teacher_student_prayers,
  public.teacher_meditation_relay,
  public.teacher_meditation_config,
  public.teacher_meditation_overrides,
  public.teacher_calendar_events,
  public.teacher_weekly_lessons,
  public.teacher_notices,
  public.teacher_push_subs,
  public.teacher_post_comments,
  public.teacher_notifications,
  public.teacher_notification_reads,
  public.teacher_member_pins,
  public.teacher_app_settings,
  public.teacher_reactions
to service_role;

-- =====================================================================
-- 10. Supabase Storage 비공개 버킷 (교사·학생 사진, 심방/전도/묵상/공지 첨부)
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit)
values ('teacher-media', 'teacher-media', false, 10485760)
on conflict (id) do update set public = false, file_size_limit = 10485760;

-- staff-visitations/ 하위 파일은 임원 전용, 나머지는 교사 전체 허용
drop policy if exists teacher_media_select on storage.objects;
create policy teacher_media_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'teacher-media'
    and (
      (name like 'staff-visitations/%' and public.is_teacher_admin())
      or (name not like 'staff-visitations/%' and public.is_teacher())
    )
  );

drop policy if exists teacher_media_insert on storage.objects;
create policy teacher_media_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'teacher-media'
    and (
      (name like 'staff-visitations/%' and public.is_teacher_admin())
      or (name not like 'staff-visitations/%' and public.is_teacher())
    )
  );

drop policy if exists teacher_media_update on storage.objects;
create policy teacher_media_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'teacher-media'
    and (
      (name like 'staff-visitations/%' and public.is_teacher_admin())
      or (name not like 'staff-visitations/%' and public.is_teacher())
    )
  );

drop policy if exists teacher_media_delete on storage.objects;
create policy teacher_media_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'teacher-media'
    and (
      (name like 'staff-visitations/%' and public.is_teacher_admin())
      or (name not like 'staff-visitations/%' and public.is_teacher())
    )
  );

-- =====================================================================
-- 11. 기본 상단 고정 기도제목 배너 2건 및 묵상순번 기본 행 생성
-- =====================================================================
insert into public.teacher_prayer_banners (key, title, content) values
  ('family_evangelism', '교사 가족전도 합심기도', ''),
  ('sat_prayer', '토요 기도모임 기도제목', '')
on conflict (key) do nothing;

insert into public.teacher_meditation_config (id, start_sunday, brother_order, sister_order)
values ('default', date '2027-01-03', '{}', '{}')
on conflict (id) do nothing;

-- =====================================================================
-- 12. 2027년 기본 정기 캘린더 일정 자동 생성 (중복 실행 방지)
--     - 매주 수요일: 수요 교사모임 (21:00, teacher_meeting)
--     - 매주 토요일: 토요 기도모임 (13:20, teacher_meeting)
--     - 매주 주일: 오전 교사모임 (08:20) + 오후 교사모임 (14:30)
-- =====================================================================
do $$
declare
  d date := date '2027-01-01';
  dow integer;
begin
  if not exists (
    select 1 from public.teacher_calendar_events
    where is_default_recurring = true
      and event_date between date '2027-01-01' and date '2027-12-31'
  ) then
    while d <= date '2027-12-31' loop
      dow := extract(dow from d)::integer; -- 0=Sun, 3=Wed, 6=Sat
      if dow = 3 then
        insert into public.teacher_calendar_events (title, event_date, event_time, tag, is_default_recurring)
        values ('수요 교사모임', d, '21:00', 'teacher_meeting', true);
      elsif dow = 6 then
        insert into public.teacher_calendar_events (title, event_date, event_time, tag, is_default_recurring)
        values ('토요 기도모임', d, '13:20', 'teacher_meeting', true);
      elsif dow = 0 then
        insert into public.teacher_calendar_events (title, event_date, event_time, tag, is_default_recurring)
        values
          ('오전 교사모임', d, '08:20', 'teacher_meeting', true),
          ('오후 교사모임', d, '14:30', 'teacher_meeting', true);
      end if;
      d := d + 1;
    end loop;
  end if;
end;
$$;
