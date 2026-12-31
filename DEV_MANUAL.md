# 중랑교회 중고등부 교사수첩 — 개발·인수인계 매뉴얼 (DEV_MANUAL)

> 다른 PC나 새로운 AI 에이전트 세션에서도 이 문서 하나만으로 개발·수정·배포를 이어갈 수 있도록 항상 최신 상태로 유지합니다.
> **보안 원칙**: 실제 공용 비밀번호, 내부 계정 비밀번호, VAPID Private Key, `service_role` / `sb_secret_` 값, `TEACHER_CRON_SECRET`, 교사·학생 실명/연락처/사진 파일은 이 문서와 Public 저장소에 절대 기록하거나 커밋하지 않습니다.

## 1. 프로젝트 개요 및 핵심 제약사항

- **프로젝트명**: 중랑교회 중고등부 교사수첩 (2027, 교사 내부 전용 PWA)
- **로컬 작업 경로**: `G:\내 드라이브\AI 작업\교회\2027 교사수첩`
- **GitHub 저장소**: `IceColdWater2513/teacher-note` (Public)
- **배포 URL**: `https://icecoldwater2513.github.io/teacher-note/` (하위 경로 배포)
- **Supabase 프로젝트 Ref**: `vcuwgaspweevhxuylabt` (`https://vcuwgaspweevhxuylabt.supabase.co`, 기존 무료 프로젝트 공유)
- **디자인 원칙**: 직각 테두리(`border-radius: 0`), 심플한 텍스트 위주 UI, 교회 아이콘/이미지 미사용, 상단 고정 2줄 10개 텍스트 탭바
- **기술 스택**: 순수 HTML / CSS / 모듈형 JS(ESM) + CDN (빌드 없음), Supabase(기존 무료 프로젝트 공유, `sb_publishable_` 키), Supabase Edge Functions(Deno), Supabase Storage Private 버킷(`teacher-media`), Web Push(`@pushforge/builder`), GitHub Pages + GitHub Actions(월요일 08:00 KST 스케줄)
- **핵심 제약사항**:
  1. **기존 테이블 보호 (수정·삭제 절대 금지)**: `fixed_prayers`, `prayer_notes`, `user_profiles`, `prayer_logs`, `bible_mem_user_data`
  2. **신규 테이블 접두사**: 모든 테이블은 `teacher_` 접두사 사용 (총 25개), 트리거 함수 `teacher_set_updated_at`, `teacher_guard_notice_pin`
  3. **동일 도메인(`github.io`) 충돌 방지**:
     - Supabase `createClient` 옵션 `auth: { storageKey: 'teacher-note-auth-token' }` 필수
     - 모든 `localStorage` 키에 `teacher_note_` 접두사 필수 (`teacher_note_active_member`, `teacher_note_last_member_id`, `teacher_note_members_cache`)
  4. **하위 경로 라우팅**: `#hash` + 쿼리 파라미터(`#students?id=...`) 기반 전환만 사용 (`history.pushState('/...')` 금지)
  5. **인증 방식**: 교사 **이름(목록 선택) + 공용 비밀번호** → `teacher-login` Edge Function → 내부 계정 2개(`teacher@` / `admin@`) 세션 발급
     - 재방문 시 세션 + `teacher_roles` 서버 검증 + `teacher_note_active_member` 활성 확인으로 **자동 로그인**
     - **사용자 변경 / 로그아웃**: 반드시 `supabase.auth.signOut({ scope: 'local' })`만 호출
  6. **권한 분리**:
     - 임원 전용 데이터(`teacher_member_private_notes`, `teacher_buddy_pairs`, `teacher_staff_attendance`, `teacher_staff_dues`, `teacher_staff_fines`, `teacher_staff_visitations`, `teacher-media/staff-visitations/*`)는 **DB/Storage RLS 레벨에서 `is_teacher_admin()`으로 원천 차단**
     - 공지 상단 고정(`is_pinned`) 및 고정 순서(`pin_order`)는 DB 트리거 `teacher_guard_notice_pin()`으로 임원만 변경 가능
     - 게시글 수정·삭제는 UI에서 본인 작성글 + 임원만 노출, 학생·교사 정보 수정은 전체 교사 허용(추가·삭제는 임원만)
  7. **푸시 권한 UX**: 최초 로그인 시 및 접속 시 알림이 미허용·미구독 상태이면 매 접속마다 `알림을 허용할까요?` 모달을 띄워 원탭 허용을 유도한다(거부/차단 시에도 로그인·이용 정상 유지, 차단 상태는 브라우저 설정 안내).
  8. **향후 달란트 통장 연동 대비**: `teacher_student_attendance` (`week_sunday`, `talent_settled`, `talent_points`) 및 `teacher_bible_reading` (`read_date`, `week_sunday`)를 주일 날짜 기준으로 정규화 저장
  9. **구글 드라이브 동기화 주의**: `node_modules/` 생성 금지

## 2. 전체 폴더·파일 구조 및 주요 파일 역할

```text
2027 교사수첩/
├─ DEV_MANUAL.md                        # 개발·인수인계 매뉴얼 (항상 최신화)
├─ .gitignore                           # node_modules/, dist/, .env*, .supabase/, seed*.sql, local-scripts/ 차단
├─ .github/workflows/monday-reminder.yml # 매주 월요일 08:00 KST 출석 미입력 푸시 알림 트리거
├─ index.html                           # 앱 엔트리 (모바일 최적화, 직각 텍스트 UI)
├─ manifest.json                        # PWA 매니페스트 (id/start_url/scope 모두 ./ 기준)
├─ sw.js                                # Service Worker (./ 스코프, Network-First, skipWaiting, scope 내 알림 클릭)
├─ icons/                               # 텍스트형 직각 PWA 아이콘 (192, 512, 512-maskable)
├─ css/
│  ├─ tokens.css                        # 색상·캘린더 5색 태그·안전영역 변수
│  ├─ base.css                          # 리셋 (border-radius: 0 전역 적용)
│  └─ app.css                           # 고정 2줄 10탭, 직각 카드/표/출석/캘린더/모달 스타일
├─ js/
│  ├─ config.js                         # 공개 설정만 포함 (SUPABASE_URL, sb_publishable 키, VAPID_PUBLIC_KEY)
│  ├─ main.js                           # 부트스트랩 (세션 복원, 자동 로그인, 디렉터리 로드, SW 등록)
│  ├─ core/
│  │  ├─ supabase-client.js             # storageKey('teacher-note-auth-token') 지정 클라이언트
│  │  ├─ storage.js                     # teacher_note_ 접두사 강제 localStorage 래퍼
│  │  ├─ router.js                      # 10개 메인 탭 + settings 해시 라우터
│  │  ├─ state.js                       # session, role, activeMember, members/students 캐시
│  │  ├─ date-utils.js                  # KST 날짜, 연도별 주일 목록, 연나이(만나이), 묵상순번 로테이션 계산
│  │  ├─ stats-utils.js                 # 학생/교사 출석 연속·미연속·%, 2주 연속 결석 경고, 성경읽기 통계
│  │  └─ attendance-symbols.js          # 출석부·학생/교사 상세·O/△/X 표 공용 심볼 및 세션 메타 헬퍼
│  ├─ services/
│  │  ├─ auth-service.js                # list_members, login, restoreAutoLogin, signOut({ scope: 'local' })
│  │  ├─ db-service.js                  # 22개 테이블 CRUD + 지각비(본인/짝꿍 5,000원)·벌금(각 2,000원) 자동 정산
│  │  ├─ media-service.js               # Private 버킷 Signed URL 캐시, 이미지 리사이징, 첨부파일 업로드
│  │  └─ push-service.js                # 버튼 클릭 권한 요청, 구독 RPC, teacher-send-push 호출
│  └─ ui/
│     ├─ components.js                  # 이스케이프, 토스트, 모달, 권한 배지, 비공개 사진 박스, 사진 확대 뷰어(Lightbox)
│     ├─ login-view.js                  # 교사 이름 선택 + 공용 비밀번호 로그인 화면
│     ├─ app-shell.js                   # 상단 헤더 + 고정 2줄 10개 텍스트 탭바 + 뷰 라우팅
│     ├─ notices-view.js                # 공지사항 + 지난주/이번주/다음주 공과·암송 + 임원 고정/푸시
│     ├─ attendance-view.js             # 출석부 오케스트레이터 (탭/주차/분반/저장큐/renderToken/타이머 관리)
│     ├─ attendance/
│     │  ├─ student-check.js            # 학생 출석 체크 카드 · 일괄 작업 · 부분 패치 동시성 저장
│     │  ├─ staff-check.js              # 임원 교사 출석 체크 · 분반지도안 · 참빛요일 변경 · 부분 패치 저장
│     │  ├─ student-stats.js            # 학생 출석·성경읽기 통계
│     │  ├─ staff-stats.js              # 임원 교사 출석 통계
│     │  └─ matrix-and-finance.js       # O/△/X 표, 교사회비, 지각비·벌금, 지각짝꿍 관리
│     ├─ bible-view.js                  # 성경읽기표 (주간/일별 체크 + 전체·분반·학생 통계)
│     ├─ students-view.js               # 학생 명단/상세(심방·전도·기도·출석·성경통계 모아보기 + 바로가기)
│     ├─ teachers-view.js               # 교사 명단/상세(연나이·만나이 + 임원 특이사항/심방/출석통계)
│     ├─ posts-views.js                 # 심방(학생+임원교사), 전도, 기도(상단 합심/토요 + 학생), 묵상릴레이
│     ├─ calendar-view.js               # 캘린더(5색 태그 + 2027 기본 정기일정) + 이번주/다음주 묵상순번 및 자동 로테이션
│     ├─ settings-view.js               # 사용자 변경, 로그아웃, 알림 켜기/끄기, iOS 안내, 임원 직접 푸시
│     ├─ push-target-picker.js          # 공용 푸시 수신 대상 선택기(전체/일반/임원/일부 교사 선택)
│     ├─ comments-widget.js             # 모든 게시글 공용 댓글 UI(작성/수정/삭제 + 작성자 알림)
│     └─ notifications-panel.js         # 공지사항 상단 미확인 알림·실시간 경고 센터 + 탭 배지
├─ supabase/
│  ├─ config.toml                       # Edge Functions 3종 verify_jwt = false
│  ├─ schema.sql                        # 22개 테이블 + SECURITY DEFINER + RPC + RLS + GRANT + Storage + 2027 기본일정
│  └─ functions/
│     ├─ _shared/cors.ts                # CORS 공용 헤더
│     ├─ teacher-login/index.ts         # list_members / login
│     ├─ teacher-send-push/index.ts     # JWT·admin 검증 → 발송 → 410/404 만료 삭제
│     └─ teacher-cron-remind/index.ts   # 월요일 08:00 KST 미완료 출석 자동 푸시 (X-Cron-Secret 검증)
├─ seed_2027_org.sql                    # [.gitignore 제외] 2027 조직도 초기 데이터(교사 14명·짝꿍 7쌍·학생 40명)
└─ local-scripts/upload_2027_photos.mjs # [.gitignore 제외] 2027 조직도 사진 Private 버킷 일괄 업로더
```

## 3. Supabase DB 스키마 · RLS · Storage · 내부 계정 2개 매핑

- **원본 SQL**: `supabase/schema.sql` (실행 시 2027년 매주 수·토·주일 정기 일정 및 기도 배너 2건 자동 생성)
- **내부 전용 계정 2개** (Dashboard > Authentication > Users, `Auto Confirm User` 체크):
  - `teacher@teacher.jungnang.local` → `public.teacher_roles.role = 'teacher'`
  - `admin@teacher.jungnang.local` → `public.teacher_roles.role = 'admin'`
- **주요 테이블 (25개, 전부 `teacher_` 접두사)**:
  - 인증/조직: `teacher_roles`, `teacher_members`, `teacher_member_private_notes`(임원), `teacher_buddy_pairs`(임원), `teacher_students`
  - 출석/성경/정산: `teacher_student_attendance`, `teacher_bible_reading`, `teacher_staff_attendance`(임원, `lesson_plan_status` 4종+`lesson_plan_memo`), `teacher_staff_dues`(임원), `teacher_staff_fines`(임원)
  - 기록/일정/공지/댓글/알림: `teacher_student_visitations`, `teacher_staff_visitations`(임원), `teacher_evangelism`, `teacher_prayer_banners`, `teacher_student_prayers`, `teacher_meditation_relay`, `teacher_meditation_config`, `teacher_meditation_overrides`, `teacher_calendar_events`, `teacher_weekly_lessons`, `teacher_notices`, `teacher_post_comments`, `teacher_notifications`, `teacher_notification_reads`, `teacher_push_subs`
- **Storage Private 버킷**: `teacher-media` (`public = false`, 10MB 제한). `staff-visitations/*` 경로는 `is_teacher_admin()` 전용, 그 외 경로는 `is_teacher()` 허용.
- **권한 규칙**: `anon`/`public` 전면 차단, `SECURITY DEFINER` + `SET search_path = ''` 헬퍼(`is_teacher()`, `is_teacher_admin()`), `GRANT USAGE ON SCHEMA public TO authenticated;` 및 전체 테이블 `GRANT` 포함.
- **초기 조직도 데이터 등록 (로컬 전용, 절대 커밋 금지)**:
  1. `supabase/schema.sql` 실행
  2. Auth 내부 계정 2개 생성
  3. 로컬 `seed_2027_org.sql` 내용을 Supabase Dashboard SQL Editor에서 실행 (담당 전도인 제외 교사 14명, 짝꿍 7쌍, 학생 40명, 묵상순번 기본배열)
  4. 로컬에서 `local-scripts/upload_2027_photos.mjs` 실행하여 `2027 조직도 사진`을 Private 버킷에 업로드

## 4. Edge Functions · CLI 배포 명령어 · Secrets 변수명 목록

| 함수명 | `verify_jwt` | 역할 |
|---|---|---|
| `teacher-login` | `false` | `list_members`(활성 교사 `id`/`display_name` 최소 반환) / `login`(공용 비번 고정시간 비교 → 내부 계정 세션 발급 + `teacher_roles` 검증) |
| `teacher-send-push` | `false` | `Authorization` JWT 직접 검증(`auth.getUser`) + `admin` 확인 + `service_role` 발송 + `410/404` 자동 삭제 |
| `teacher-cron-remind` | `false` | `X-Cron-Secret` 검증 후 2027년 지나간 주일 중 미완료(학생 6항목 / 교사 7항목) 대상 분반 교사 및 임원에게 자동 푸시 + `410/404` 자동 삭제 |

### Supabase Edge Functions Secrets 변수명 목록 (실제 값 절대 기재 금지)

- `TEACHER_SHARED_PASSWORD` (일반 교사 공용 비밀번호)
- `TEACHER_ADMIN_PASSWORD` (임원 교사 공용 비밀번호)
- `TEACHER_AUTH_EMAIL` (`teacher@teacher.jungnang.local`)
- `TEACHER_AUTH_PASSWORD` (내부 teacher 계정 비밀번호)
- `ADMIN_AUTH_EMAIL` (`admin@teacher.jungnang.local`)
- `ADMIN_AUTH_PASSWORD` (내부 admin 계정 비밀번호)
- `VAPID_PRIVATE_JWK` (`npx.cmd @pushforge/builder vapid` 출력 Private Key JWK)
- `VAPID_SUBJECT` (`mailto:` 연락처)
- `TEACHER_CRON_SECRET` (월요일 08:00 자동 알림 호출용 랜덤 비밀 토큰)
- *(선택)* `TEACHER_ALLOWED_ORIGINS` (`https://icecoldwater2513.github.io,http://localhost:8080`)
- *(선택)* `TEACHER_SUPABASE_PUBLISHABLE_KEY`, `TEACHER_SUPABASE_SECRET_KEY` (기본 주입 키 비활성화 프로젝트용)

### GitHub Actions Secrets 변수명 목록 (월요일 08:00 KST 알림용)
- 저장소 `Settings > Secrets and variables > Actions`에 아래 2개 등록:
  - `SUPABASE_URL`
  - `TEACHER_CRON_SECRET` (Supabase Secrets와 동일한 값)

### CLI 배포 명령어 (Windows PowerShell 기준)

```powershell
Set-Location "G:\내 드라이브\AI 작업\교회\2027 교사수첩"

# 1. VAPID 키쌍 생성 (publicKey -> js/config.js, privateJWK -> Secrets)
npx.cmd @pushforge/builder vapid

# 2. Supabase 로그인 및 기존 프로젝트 연결
npx.cmd supabase login
npx.cmd supabase link --project-ref <EXISTING_PROJECT_REF>

# 3. Secrets 등록 (실제 값은 터미널에서만 입력)
npx.cmd supabase secrets set `
  TEACHER_SHARED_PASSWORD="<일반교사_공용비밀번호>" `
  TEACHER_ADMIN_PASSWORD="<임원교사_공용비밀번호>" `
  TEACHER_AUTH_EMAIL="teacher@teacher.jungnang.local" `
  TEACHER_AUTH_PASSWORD="<내부_teacher_계정_비밀번호>" `
  ADMIN_AUTH_EMAIL="admin@teacher.jungnang.local" `
  ADMIN_AUTH_PASSWORD="<내부_admin_계정_비밀번호>" `
  VAPID_PRIVATE_JWK='<privateJWK JSON>' `
  VAPID_SUBJECT="mailto:<담당자이메일>" `
  TEACHER_CRON_SECRET="<랜덤_긴_토큰>"

# 4. Edge Functions 3종 배포
npx.cmd supabase functions deploy teacher-login --no-verify-jwt
npx.cmd supabase functions deploy teacher-send-push --no-verify-jwt
npx.cmd supabase functions deploy teacher-cron-remind --no-verify-jwt
```

## 5. 로컬 테스트 및 GitHub Pages 수정·배포 절차

1. 로컬 테스트: `npx.cmd serve -l 8080 .` → `http://localhost:8080`
2. 배포 전 확인: `git status`로 `.env*`, `seed*.sql`, `local-scripts/`, 키 파일, `node_modules/` 미포함 확인
3. 배포: `sw.js` `CACHE_NAME` 갱신 후 `git add .` → `git commit` → `git push origin main`
4. 라이브 주소: `https://icecoldwater2513.github.io/teacher-note/`

## 6. 변경 이력(Changelog) · 현재 진행 상태 · TODO

### Changelog
- `2026-12-31 (v2.78)`: **2차 배치(출석부 5모듈 분리·동시 편집 부분 패치·세부 버그 5종 수정)** — ① `attendance-view.js`(2,338줄)를 오케스트레이터(~350줄) + `js/core/attendance-symbols.js` + `js/ui/attendance/` 5모듈(`student-check.js`, `staff-check.js`, `student-stats.js`, `staff-stats.js`, `matrix-and-finance.js`)로 분리하고 `students-view.js`·`teachers-view.js` 중복 심볼·데드 변수·`SESSION_DAY_MAP` 중복 제거, ② `db-service.js` `patchStudentAttendance`/`patchStaffAttendanceAndSyncFines` 도입(변경 필드 단위 부분 패치 + `updated_at` 충돌 감지·병합 + `talent_settled` 롤백 + 벌금 `assertNoError()` 3곳 추가), ③ `router.js` `await state.beforeRouteLeave()` 완료 후 전환 + `renderToken` stale 가드 + `activeTimers` 일괄 정리, ④ `student-check.js` `btn-stu-bulk-nm` 선택 반 범위 통일·`bulkClearStudentAttendanceWeek` `skippedSettledCount` 안내·단일 초기화 메모/사유 필드 초기화·`(s.class_name || '')` 정규화, `staff-check.js` 참빛요일 변경 전 `flushPendingSaves()`·`sun_am_late_fee` 단일화, ⑤ `sw.js` `teacher-note-v78`.
- `2026-12-31 (v2.77)`: **1차 배치 일괄 개선(다크모드·UI 버그·IME·엑셀 속도·2028년 대비·DB 스키마 동기화)** — ① `css/themes.css` `.modal-card`→`.modal-panel` 수정, `css/app.css` `#ffffff` 26곳 시맨틱 변수 치환 및 `html.theme-dark` 오버라이드(`.alert-info`/`.rich-*`/`.rx-*`/`.push-member-item.selected`) 추가, `clay`/`lemon`/`ocean` WCAG AA 대비 보정, ② `appearance-panel.js` 웹폰트 일괄 로드 제거(선택 시 개별 로드) 및 옵션 변경 시 부분 DOM 갱신, `settings-excel.js` 학년 전환 마법사 Step 2 최신 명단 재조회 및 부분 카운트 갱신, ③ `rich-editor.js` `compositionstart`/`compositionend` IME 보호 및 기존 `<font size="7">` 보존, ④ `notifications-panel.js` 푸시 모달 14일 쿨다운·다시 보지 않기·차단/iOS 비차단 배너·`isConnected` 가드, `notices-view.js` 댓글 알림 `#notices?id=...` 이동, `posts-views.js` 전도/묵상 모달 `catch` 버튼 복원, `timetable-widget.js` 겹침 일정 레인(Lane) 분할 표시, ⑤ `db-service.js`·`excel-service.js` 배치 업서트(`upsertStudentsBatch`/`upsertMembersBatch`) 및 `activeMember` 필드 병합, `bible`/`students`/`teachers` 150ms 검색 디바운스·`savedFilter` 교사별 격리, ⑥ `date-utils.js`·`stats-utils.js`·`calendar-view.js` 2028년 연도 전환 대비·`getElapsedDaysInYear()` 단일화·2028 공휴일 추가, ⑦ `supabase/schema.sql` 실 운영 DB 28개 테이블 기준 최신 동기화.
- `2026-12-31 (v2.76)`: **간단 출석률(`출석 00%`) 및 `조건설정` 시뮬레이션 모달 도입** (`js/core/stats-utils.js`, `js/ui/rate-filter-modal.js`) — 기본 규칙: 모든 모임·출석 `1`·지각 `0.5`·결석(모든 사유) `0`, 학생 `참빛(작성만 인정)`·`성경읽기(연초~오늘 경과일수)`, 교사 `분반지도안(O/X)`. `학생`·`교사` 탭 목록/상세는 간단 요약으로 교체, `출석부 > 통계 · 표`는 상단 간단 요약 + 기존 상세 표 유지. `조건설정` 버튼으로 요일·지각·결석 사유별(`제외/0/0.5/1`)·참빛 지참 기준 시뮬레이션 지원.
- `2026-12-31 (v2.75)`: **`졸업생 보관함` → `과거자료 보관함`(임원 전용) 개편 및 이동** — `학생` 탭에서 버튼을 제거하고 `설정·알림 → 새 학년 전환` 옆으로 이동. Supabase `teacher_students`·`teacher_members`에 `archived_reason`·`archived_at` 컬럼 추가(기존 졸업생 백필), 학생·교사 삭제 시 즉시 영구 삭제 대신 임시 보관(soft-delete: `is_active=false`)으로 안전 전환. 보관함 내 `전체/졸업생/삭제 학생/삭제 교사` 탭, 학생 `기록 보기`, `복구`, 2중 확인 **`영구 삭제`** 지원.
- `2026-12-31 (v2.74)`: **모바일 웹 푸시 알림 아이콘 흰색 네모 현상 수정** — 안드로이드 단색 알파 마스크 전용 **`icons/badge-96.png`**(투명 배경 + 흰색 테두리·`교사수첩` 글자) 생성 및 `sw.js` `badge` 경로 교체·프리캐시 반영.
- `2026-12-30 (v2.73)`: ① **공지사항 목록 접기/펼치기**(`js/ui/notices-view.js`, `css/themes.css`) — 기본 상단 3줄 미리보기(`-webkit-line-clamp: 3`) + 사진/첨부/댓글 수 배지 요약, 제목·본문·`전체 보기 ▼` 클릭 시 전체 본문·사진·첨부·공감·댓글 펼침(`#notices?id=...` 진입 시 자동 펼침), ② **모바일 서식 도구 어절 끊김 버그 수정**(`js/ui/rich-editor.js`) — 전역 `selectionchange` 실시간 추적, `pointerdown`/`mousedown` 포커스 이탈 차단, 선택 영역 글자색/배경색/글자크기(`font[size="7"] → span[style]`) 멀티라인 안전 적용, `서식 지우기(Tx)` 버튼 추가.
- `2026-12-29 (v2.72)`: **교사 출석부 결석 사유에 `'휴가'` 추가** (`STAFF_ABSENT_REASONS`, `js/ui/attendance-view.js`). 학생 결석 사유는 기존 6종 유지.
- `2026-12-29 (v2.71)`: **첫 화면(`공지사항`) 가독성 대폭 개선** — ① `공과 · 암송` 카드를 **이번주 1개만 기본 노출** + `◀` / `▶` 화살표로 지난주·다음주 이동(확대 보기 유지), ② 최상단 `알림 · 확인 필요` → **`알림`** 축약 및 확인 가능한 미확인 알림이 0건일 때(상시 `묵상순번` 등은 유지한 채) **여백 + 현재 테마 캐릭터/아이콘 + `확인 끝!` / `모든 알림을 확인했어요.`** 중앙 표시, ③ `참사랑제 올스타 (5종)` 헤더 5인 캐릭터 뒤 흰색 반투명 박스·점선 제거.
- `2026-12-29 (v2.70)`: **`2026 참사랑제` 캐릭터 고해상도 재추출 + 크기 확대 + 올스타 배경 선택(1~5)** — 컬러 원본 배너(`2953×1241`)에서 재추출하여 예수님 흰옷·손·발목, 딸 흰셔츠·치마, 엄마 바지, 양 흰털 색상 100% 보존, 헤더/퍼레이드/갤러리 캐릭터 확대(`36→52px`, 올스타 `44→62px`), `참사랑제 올스타 (5종)` 배경을 기존 5색 그라데이션 대신 **1~5번 티켓 숲 배경 중 자유 선택**(`allstarBgId`) 가능하도록 개선.
- `2026-12-29 (v2.69)`: `설정·알림` **글꼴 12종 선택 버튼**이 각 글씨체 본연의 서체·광학 크기로 미리보기 되도록 개선(`ensureAllWebFontsLoaded()`를 설정 화면 진입 시에만 지연 호출해 평소 앱 초기 로딩 속도 유지).
- `2026-12-29 (v2.68)`: **`2026 참사랑제` 공식 티켓 테마 6종 추가(총 30종)** — 원본 `참사랑제 티켓.ai` 아트보드에서 투명 PNG 캐릭터(`char_robot.png`, `char_detective.png`, `char_goat_crab.png`, `char_mom_daughter.png`, `char_jesus.png`, 합본 `char_all_5.png`)를 edge flood-fill로 추출하고, 티켓별 실측 팔레트·소나무숲·달 SVG 배경·우표 물결 절취선(`theme-ticket`) 헤더를 적용. `참사랑제 올스타 (5종)` 테마 선택 시 상단 헤더 배너에 5종 캐릭터 전원 출동(`#hdr-parade-strip`).
- `2026-12-29 (v2.67)`: **가독성 · 24종 테마 · 12종 글꼴 · TMI 정리 대규모 개편** — ① `js/core/themes.js` + `css/themes.css` + `js/ui/appearance-panel.js`: 서로 완전히 다른 **24종 테마**(기본 `모노 아키텍트`, 저작권 안전한 자체 제작 오리지널 SVG 캐릭터·문양·배경 패턴·테두리 구조 포함) + **12종 한글 글꼴**(Pretendard·Noto Sans/Serif·IBM Plex·고운돋움/바탕·주아·감자꽃·싱글데이·동글·D2Coding, 동적 로드 + 광학 크기 보정) + 글자 크기/행간/자간/밀도/고대비/고정폭 숫자/캐릭터·패턴 ON·OFF 기기별 저장(`teacher_note_appearance_v1`), ② 모든 테마·폰트에서 표 이름 줄바꿈 방지·고정폭 숫자·고대비 안전 표면 유지, ③ 출석부·성경읽기표·학생·교사·설정·엑셀·시간표·사진·푸시 선택기 전반의 긴 `※` 안내문을 **`? 도움말` 접기(`<details class="help-fold">`)** 및 핵심 한 줄 요약으로 정리.
- `2026-12-29 (v2.66)`: ① PC 출석 통계 표에서 교사명 `T`가 다음 줄로 줄바꿈되는 현상 수정(`.data-table .name-cell { white-space: nowrap; }`), ② **`교사` 탭 상세 화면**의 `교사 출석부 표 · 통계` 요약 카드에도 `수/목/토/일` 요일 선택 체크박스(기본 전체 체크, 최소 1개 유지, 부분 갱신으로 스크롤·특이사항 입력 유지, 참빛모임 이동 주간도 `목` 포함) 추가.
- `2026-12-29 (v2.65)`: 출석부 `통계 · 표`에 **요일 선택 체크박스**(학생 `토/일`, 교사 `수/목/토/일`, 기본 전체 선택, 최소 1개 유지) 추가(`js/ui/attendance-view.js`) — 선택된 요일 기준으로 `출석·출석+지각·지각·결석·경고` 통계, 표 열, 하단 `O/△/X` 출석표를 즉시 재계산하며, 참빛모임 요일을 월·화·금으로 변경한 주간도 `thu_status` 키 기준 **`목`** 통계에 고정 집계됨.
- `2026-12-29 (v2.64)`: 시간표 시간 입력을 **`00:00 ~ 23:59` 24시간 숫자 직접 타이핑 방식**으로 개편(`js/ui/timetable-widget.js`) — `inputmode="numeric"` 텍스트 입력 + 타이핑 시 자동 콜론(`:`) 포맷 + `blur` 시 정규화(`9`→`09:00`, `930`→`09:30`, `1630`→`16:30`), 세로 시간축 라벨도 `00:00`~`23:00` 형식으로 표기(`42px` 폭).
- `2026-12-29 (v2.63)`: 학생·교사 상세 화면에 **에브리타임 스타일 주간 시간표** 추가(`js/ui/timetable-widget.js`) — Supabase `teacher_students.timetable` · `teacher_members.timetable` `jsonb` 컬럼 추가, **미입력 시 시간표 카드 미표시(공간 미차지)**·입력 시에만 자동 노출, 월~금 기본(+토/일 데이터 있을 때만 자동 확장)·최소~최대 시간대 자동 맞춤·요일 복수 선택 추가·블록 클릭 수정/삭제·6색 팔레트 지원.
- `2026-12-29 (v2.62)`: `캘린더` **조회 월·선택 날짜 유지**(`savedCalState`: 일정 추가/수정/삭제/일괄입력 후에도 보고 있던 월·날짜·필터 그대로 유지) 및 **2026.12~2027 대한민국 법정공휴일·대체공휴일 표시**(일정 막대/데이터와 분리된 빨간 날짜·작은 명칭 텍스트, 토요일 파랑/일요일 빨강, 우주항공청 월력요항 기준).
- `2026-12-29 (v2.61)`: 웹 푸시 `알림 켜기` 버튼 무한 대기(멈춤) 버그 방어 강화 — `js/services/push-service.js`에 전 단계 타임아웃(`withTimeout`: 권한 15초, SW 10초 + 미등록 시 자동 재등록, 구독 12초 + 손상 구독 정리 후 1회 재시도, 서버 저장 10초) 및 인앱 브라우저(`KAKAOTALK`/`NAVER`/`Instagram` 등) 사전 감지 추가; `settings-view.js`에 단계별 진행 문구 및 영구 오류 안내 박스(`#push-error-detail`) 표시.
- `2026-12-29 (v2.60)`: ① **내 게시글·댓글 공감 푸시 알림(기본 OFF)** 추가 — `teacher-send-push`(`new_reaction`을 opt-in `DEFAULT_OFF_EVENTS`로 처리해 명시적 `true`일 때만 발송), `reactions-widget.js`·`comments-widget.js` 작성자 메타 연동, `push-service.js`·`settings-view.js` `defaultOff` 토글 반영, ② **임원 교사 전 학생 2~4주 연속 결석 경고 연결** — `teacher-cron-remind`에서 담당 분반 교사 + 모든 `role_hint='admin'` 임원에게 중복 없이 알림·푸시 발송(`5주 이상` 장기결석 제외 유지).
- `2026-12-29 (v2.59)`: `심방` 탭 **구분(`심방`/`수련회`) 선택** 및 **대상 학생·교사 복수 선택** 지원 — Supabase `teacher_student_visitations`(`visit_type`, `student_ids uuid[]`) 및 `teacher_staff_visitations`(`visit_type`, `target_member_ids uuid[]`) 컬럼 추가·기존 데이터 백필(기존 `student_id`/`target_member_id`에 첫 대상 병행 저장으로 하위 호환 유지), `posts-views.js`(구분 토글·필터·검색·복수 체크박스·알림 제목), `students-view.js`·`teachers-view.js` 상세 요약 연동.
- `2026-12-29 (v2.58)`: 출석부 결석 사유(`ABSENT_REASONS`)에 **`직장`** 추가(`js/ui/attendance-view.js`, 학생·교사 공통).
- `2026-12-29 (v2.57)`: ① **교사 명단 순서 변경(임원 전용)**: 기존 `teacher_members.sort_order` 컬럼 활용, `saveMemberOrders()`(`db-service.js`) + 공용 `openMemberOrderModal()`(`teachers-view.js`) 추가 — `교사` 탭 및 `교사 출석부` 양쪽에서 `▲`/`▼`로 순서 변경 시 교사 탭·출석부·통계·회비·벌금 표 전체 공통 반영, ② **참빛모임 요일 변경(`월/화/목/금`)**: `teacher_app_settings.chambit_meeting_days jsonb` 추가, `교사 출석부`에서 해당 주일별 `월/화/목/금` 즉시 전환(`월요/화요/목요/금요 참빛모임` + 해당 날짜 자동 계산·저장, 기존 `thu_status` 컬럼 유지로 통계·엑셀·크론 100% 호환).
- `2026-12-28 (v2.56)`: `이번 주 본인 묵상순번` 알림을 월~주일 내내 `공지사항` 상단에 유지되도록 조정(`loadDynamicAlerts()` 복귀, `#meditation` 연결) + `teacher-cron-remind`에서 중복 DB 행 없이 월요일 08:00 웹 푸시만 발송하도록 정리(`sw.js` `teacher-note-v56`).
- `2026-12-28 (v2.55)`: `공지사항` 탭 `알림 확인필요` 전 항목 푸시 알림 100% 통합 — ① 학생·교사 **2~4주 연속 결석 경고**(5주 이상 장기결석 제외, `확인` 클릭 시 이전 알림 보기로 이동)를 월요일 08:00 `teacher-cron-remind` DB 알림 + 푸시(`student_absent_warning`, `staff_absent_warning`)로 이관, ② 미납 지각비·벌금 알림 제거(알림 X), ③ **이번 주 본인 묵상순번** 알림을 월요일 08:00 DB 알림 + 푸시(`meditation_turn`, 예: 1/3 순번 → 12/28 08:00 발송)로 이관, ④ `설정·알림` ON/OFF 토글 14개 항목으로 확장 및 `teacher_notifications_event_type_check` 제약 확장.
- `2026-12-28 (v2.54)`: 임원 교사 전용 **`일반교사 모드로 보기`** 기능 구현 — `state.previewAsTeacher` 및 `isRealAdmin()` 추가(`state.js`, `components.js`), `설정·알림` 전환 버튼 + 미리보기 중 상단 `임원 모드로 복귀` 배너 + 알림 배지 캐시 즉시 무효화(`app-shell.js`, `settings-view.js`). 실제 권한·DB/RLS는 그대로 유지되고 새로고침 시 임원 모드로 자동 복귀.
- `2026-12-28 (v2.53)`: 출석부 미완료 경고 오탐 버그 수정 — `getElapsedSundays2027()`(`js/core/date-utils.js`)이 월~토에 다가오는 주일(`getCurrentWeekSunday()`)을 이미 경과한 주일로 판단하던 문제를 `today` 직접 비교(`s < today` 기본 / `s <= today`)로 수정. `notifications-panel.js` 및 `attendance-view.js` 미입력 경고는 `getElapsedSundays2027(false)`로 호출해 **해당 주일이 실제로 지난 다음날(월요일)부터만** 미완료 경고가 표시되도록 개선(`teacher-cron-remind`와 기준 통일).
- `2026-12-28 (v2.52)`: `묵상릴레이` 탭 상단 안내 카드를 `다음주` → **`이번주`** 묵상순번 안내로 변경(`js/ui/posts-views.js`).
- `2026-12-28 (v2.51)`: **푸시 알림 항목별 ON/OFF 수신 설정** 및 **새 게시글(게시판별)·댓글 자동 웹 푸시** 구현 — Supabase `teacher_members.push_prefs jsonb` 추가(교사 계정별 저장·기본값 전체 ON), `teacher-send-push` Edge Function 확장(일반 교사는 게시판/댓글 자동 이벤트 7종만 허용, 수동 발송·교사 심방은 기존처럼 임원 전용, 작성자 본인 제외·`push_prefs[event_type]` 필터·중복 알림 행 방지), `teacher-cron-remind`에 `cron_student_att`·`cron_staff_att` 필터 연동 후 2개 Edge Function 재배포, `설정·알림`에 그룹별 ON/OFF 토글·전체 ON/OFF 버튼 추가(`db-service.js`, `push-service.js`, `settings-view.js`, `css/app.css`).
- `2026-12-27 (v2.50)`: 캘린더 연속 일정 막대 정리 — 데스크톱·모바일 공통으로 중간 `· ` 및 마지막 `(끝)` 보조 문구를 제거하고 `opacity` 차이를 없애 단일 색상 연속 바로 연결, `.cal-span-*` 데스크톱 규칙을 `@media (min-width: 768px)`로 감싸 모바일 규칙을 덮어쓰던 CSS 우선순위 오류까지 수정(`js/ui/calendar-view.js`, `css/app.css`).
- `2026-12-27 (v2.49)`: 모바일 캘린더(`max-width:767px`) 일정 글자 크기·폭 미세 조정 — `.cal-card .cal-grid` 카드 좌우 밀착(`margin: 0 -14px`, 이중 테두리 제거), 셀 좌우 여백 `0`, `font-size: clamp(7.2px, 2.02vw, 8.2px)` / `letter-spacing: -0.055em` / `word-spacing: -0.14em` 적용으로 `오전 교사모임`·`오후 교사모임`·`수요 교사모임`·`토요 기도모임`까지 1줄에 들어가도록 조정.
- `2026-12-27 (v2.48)`: 공감(`+ 공감`) 8종 피커에서 하단 텍스트 라벨(`하트`, `엄지` 등)을 제거하고 이모지만 깔끔하게 표시되도록 UI 축소·개선(`js/ui/reactions-widget.js`, `css/app.css`).
- `2026-12-27 (v2.47)`: 캘린더 **같은 날짜 일정 위/아래(`▲`/`▼`) 순서 변경** 기능 추가 — Supabase `teacher_calendar_events.sort_order` 컬럼 추가, `db-service.js`(`saveCalendarEventOrders`), `calendar-view.js`(`compareCalendarEvents`로 월간 그리드·선택일 목록 동시 정렬 반영, 태그 필터 활성 시에도 전체 목록 기준 안전 스왑·실패 시 롤백).
- `2026-12-27 (v2.46)`: 캘린더 **주황색 `공과` 태그(`lesson`, `#ea580c`)** 추가 — Supabase `teacher_calendar_events_tag_check` 제약 확장, `css/tokens.css`(`--tag-lesson`), `css/app.css`(`.tag-lesson`), `js/ui/calendar-view.js`, `js/services/excel-service.js`(양식·안내문·파싱) 반영.
- `2026-12-27 (v2.45)`: 게시글·댓글 공용 **이모티콘 공감(리액션) 8종**(`❤️ 하트 · 👍 엄지 · 🙏 기도 · 😢 슬픔 · 😂 웃김 · 😮 놀람 · 🔥 불꽃 · 😠 화남`) 추가 — Supabase `teacher_reactions` 테이블(총 28개 `teacher_*` 테이블, RLS `is_teacher()` / 교사 심방·해당 댓글 `is_teacher_admin()`, `authenticated` `SELECT`/`INSERT`/`DELETE` 최소 권한, `anon`/`PUBLIC` 차단), `js/ui/reactions-widget.js`(칩 토글·인라인 8종 피커·화면 경계 자동 보정·공감 교사 이름 표시·중복 탭 방어), `comments-widget.js`·`notices-view.js`·`posts-views.js` 전체 7종 게시판 및 댓글 통합 적용, 게시글·댓글 삭제 시 연결 공감 자동 정리.
- `2026-12-27 (v2.44)`: 모바일 캘린더 월간 그리드 일정 표기 개선 — 모바일(`max-width:767px`)에서 잘림의 원인이던 시간 접두사(`.cal-pill-time`)·연속 보조 문구(`.cal-pill-affix`)를 숨기고, 셀 좌우 여백 축소·`.cal-card .cal-grid` 폭 확장(`margin: 0 -10px`)·글자 크기(`0.58rem`, `letter-spacing: -0.04em`)·2줄 줄바꿈(`-webkit-line-clamp: 2`)을 적용해 `오전 교사모임`·`수요 교사모임`·`토요 기도모임`·`토요교제` 등 실제 일정 이름이 최대한 온전히 보이도록 개선(`27 오늘` 한 줄 정렬 포함). 데스크톱(`>= 768px`)에서는 기존 `시간 + 제목` 단일 줄 표기 유지.
- `2026-12-27 (v2.43)`: 3대 기능 업그레이드 및 전반적 흐름 점검 반영 — ① **캘린더 며칠 연속 일정 입력**: `teacher_calendar_events.end_date` 컬럼(`CHECK end_date >= event_date`) 마이그레이션, 단건 등록/수정 모달 `종료 날짜` 및 일괄 표 입력 `종료일 (연속)` 열 추가, 월간 그리드 연속 막대(`.cal-span-start/mid/end`)·일별 목록 기간 배지(`YYYY-MM-DD ~ YYYY-MM-DD (N일간)`)·엑셀 양식/검증/중복키/가져오기 반영, ② **게시판 서식 도구(`js/ui/rich-editor.js`)**: 무의존성·XSS 화이트리스트 정화 리치 에디터(`− [10] +` 글자크기, `B I S U`, 글자색 `A`, 배경/형광펜·셀 배경, `표` 삽입, `병합`/행·열 편집, `정렬▾`)를 공지·학생/교사 심방·전도·기도 배너·학생 기도제목·묵상릴레이 전체 작성/수정 폼과 학생/교사 상세 요약에 적용(`<!--rich-->` 접두사로 기존 일반 텍스트 100% 호환, 검색/푸시 미리보기는 `stripRichText()` 정화, `\u200b` 잔여 문자 제거), ③ **모바일 뒤로가기 탭 스택 개선(`js/core/router.js`)**: 표준 하단 내비게이션 스택 구조 적용(`slot 0` `#notices` 홈 · `slot 1` 비-홈 상위 탭 `replaceState` 횡이동 · `slot 2` 상세 화면 `pushState`, 오버레이 `popstate` 재렌더 차단, 딥링크 진입 시 홈 경유 1회 후 종료)으로 여러 탭을 오간 뒤에도 뒤로가기 1~2회 만에 자연스럽게 홈 복귀/종료되도록 개선.
- `2026-12-27 (v2.42)`: 실브라우저(`390×844` 모바일 + `1280×800` 데스크톱) 전 탭 E2E 검증에서 발견된 모바일 레이아웃 3건 최종 폴리싱 — ① 교사 출석부 3번째 하위 탭(`회비·벌금·짝꿍`) 축약 및 모바일 `.subtab-btn` 패딩 조정으로 한 줄 수납, ② `성경읽기표` 학생 이름 열 한 줄 고정(`white-space: nowrap` + `.sticky-col`), ③ 학생·교사 목록 카드(`.person-row`) 아바타·정보·`상세보기` 정렬 고정(긴 부모님/3배지 줄바꿈 깨짐 해소).
- `2026-12-27 (v2.41)`: 7차 최종 미세 점검 4건 반영 — ① 학생 기도제목 작성 폼(`posts-views.js` `#prayer-form`) 중복 제출 방어 추가, ② `묵상순번 관리` 모달(`calendar-view.js`)에서 연도 전환 후에도 기존 `start_sunday` 옵션 유지, ③ `exportYearReportWorkbook()`(`excel-service.js`)에 `loadGraduatedStudents()` 병합으로 과거 연도 백업 시 졸업생 이름·분반 정상 출력, ④ `computeBibleStatsForStudent()`(`stats-utils.js`) `연속 읽기`를 **오늘/어제까지 이어지는 현재 연속 일수** 기준으로 변경.
- `2026-12-27 (v2.40)`: 6차 마무리 점검 반영 — ① `O/△/X` 출석표 `경과·기록 주차`(`getMatrixWeeks`)에 현재 기준 연도(`state.activeYear`) 필터 적용, ② `O/△/X` 표 및 `성경읽기표` `전체 분반` 조회 시 분반 미입력 학생을 `미배정` 그룹으로 포함, ③ 학생·교사 상세 화면의 최근 12주 출석표·최근 5건 심방/전도/기도 요약에 전체 건수 및 바로가기 안내 문구 추가.
- `2026-12-27 (v2.39)`: 5차 심층 점검 5건 일괄 반영 — ① `teacher_bible_reading`에 `talent_settled`/`talent_settled_at` 컬럼 추가 및 `teacher_student_attendance`/`teacher_bible_reading` DB RLS에 정산 완료 행 일반 교사 수정/삭제 차단 적용, ② `excel-service.js` `normalizeGender()` 도입(`남/여/M/F` → `형제/자매` 자동 정규화 + 비정상 값 사전 차단), ③ `db-service.js` `deleteRow()`에서 게시글 삭제 시 고아 댓글(`teacher_post_comments`)·유령 알림(`teacher_notifications`) 동시 정리(비수동·비임원 알림 삭제 RLS 보강), ④ `listTable()` 1,000행 초과 페이지네이션 고유 PK(`id`) 보조 정렬 추가, ⑤ 공지 푸시 발송 후 상단 알림 센터 즉시 갱신 및 `openModal` 닫힘 훅(`_onClose`)으로 사진 미리보기 Blob URL 자동 정리.
- `2026-12-27 (v2.38)`: 4차 포렌식 점검 7건 일괄 수정 — ① **치명적 RLS 버그 수정**: `teacher_student_attendance_delete` 정책을 `is_teacher_admin()` → `is_teacher() AND (COALESCE(talent_settled, false) = false)`로 수정(일반 교사 10명의 학생 출석부 `전체 체크해제` 무음 실패 해결 + 정산 완료 행 DB 보호), ② `bulkSetStudentStatus()` 및 학생 출석 카드에서 `talent_settled = true` 정산 완료 학생 수정·덮어쓰기 전면 잠금, ③ `이 기기에서 로그아웃` 시 푸시 구독 자동 해제(`disablePushNotifications`), ④ 교사 본인 삭제 차단 + `CASCADE` 영구 삭제 2중 경고 + 임원 전용 교사 수정 모달 `권한 구분(일반/임원)` 추가, ⑤ 졸업생 상세 화면 `재학 복구` 버튼 및 수정 후 상세 유지(`loadStudentById`), ⑥ 학생·교사 삭제 후 URL 해시 정리(`navigateTo`), ⑦ `loadMyNotifications()` DB 조회 상한 `200`건 확대 후 본인 필터링.
- `2026-12-27 (v2.37)`: 3차 최종 점검 마무리 2건 반영 — ① `date-utils.js` `formatKstDateTime()` 도입으로 댓글·공지 알림·공지사항·기도제목 등 전체 `created_at`/`updated_at` 표기를 UTC → 한국 표준시(KST, `UTC+9`)로 통일, ② 댓글 수정 UI(`comments-widget.js`)를 `window.prompt()`에서 앱 공통 모달(`openModal`, 뒤로가기 닫기·중복 제출 방어 포함)로 교체.
- `2026-12-27 (v2.36)`: 2차 심층 점검 8건(오류 4건 + 편의성 4건) 일괄 반영 — ① `캘린더` `일정 추가` 모달 → `표로 일괄 입력` 전환 시 중복 `closeModal()`로 새 모달이 즉시 닫히던 레이스 버그 수정, ② `성경읽기표` 통계 및 `공지사항` 상단 실시간 결석 경고(`notifications-panel.js`)에 `activeYear` 연도 필터 적용, ③ `성경읽기표` `talent_settled` 정산 보호 잠금 + 체크 시 해당 셀·주간합계만 부분 갱신(모바일 가로 스크롤 유지) + `◀/오늘/▶` 주간 이동 버튼 추가, ④ `캘린더` `오늘` 버튼 및 오늘 날짜 강조 표시, ⑤ `openModal()`/`closeModal()` 배경 스크롤 잠금·복원, ⑥ `심방·전도·기도·묵상릴레이` 4개 탭 분반/검색 필터 기억 유지, ⑦ `sw.js` 푸시 기본 제목 연도 중립화 및 `postMessage('NAVIGATE_HASH')` 수신 해시 이동 보강.
- `2026-12-27 (v2.35)`: 전체 점검 11건(오류 6건 + 편의성 5건) 일괄 반영 — ① `restoreAutoLogin()`에서 `teacher_members.role_hint`와 세션 권한 불일치 시 자동 로그아웃·재로그인 강제, ② `출석부` 통계·연속 결석 경고·지각비/벌금 및 `학생`·`교사` 상세 통계를 `activeYear`/`selectedYear` 연도 기준으로 분리, ③ 엑셀 수정 업로드 시 빈 셀의 기존 DB 값 덮어쓰기 방지(`keepIfBlank`, 교사 `임원여부`/`직장여부` 보존) + `parseExcelDate()` 실제 달력 날짜 검증/KST 시차 보정 + 캘린더 엑셀 중복 일정 자동 제외(`중복 제외`), ④ `공과·암송 확대 뷰어` 및 일반 `openModal()`에도 모바일 뒤로가기 닫기(고유 토큰 히스토리 스택) 통일, ⑤ `teacher-login` `check_my_pin_status` 추가로 자동 로그인 기기에서도 `0000` 초기 PIN 경고 정확 노출, ⑥ `학생` 탭 임원 전용 **`졸업생 보관함 / 재학 복구`** 추가, ⑦ 활성 하단 탭 재클릭 시 맨 위로 스크롤, 모바일 `visualViewport` 회전 기준높이 보정, PIN `autocomplete="off"` 정리.
- `2026-12-27 (v2.34)`: 모바일 하단 탭·사진 뷰어 사용성 개선 — ① `@media (max-width: 767px)` 규칙을 `css/app.css` 최하단으로 이동해 `.app-main`(`padding-bottom: calc(124px + var(--safe-bottom))`), `.toast-root`, `.sw-update-bar`가 하단 고정 10개 탭에 가리지 않도록 수정, ② 사진 확대 뷰어(`js/ui/components.js`) 열기 시 동일 URL 히스토리 상태(`__photoLightbox`)를 추가해 모바일·브라우저 뒤로가기 시 페이지 이탈 없이 사진 뷰어만 닫히도록 개선, ③ 게시글 본문의 인라인 `사진 다운로드` / `사진 1·2·3 다운로드` 버튼 제거(`js/ui/multi-photo.js`, 확대 뷰어 상단 `다운로드` 버튼으로 일원화; 공지 첨부파일 다운로드는 유지).
- `2026-12-26 (v2.33)`: 3대 구조 업그레이드 일괄 적용 — ① **모바일 하단 10탭 고정 + 키보드 자동 숨김**(PC는 상단 유지, 모바일 `max-width:767px` 하단 2줄 고정 및 입력 포커스/키보드 열림 시 자동 숨김), ② **이름 + 개인 4자리 숫자 PIN 로그인 전환**(`teacher_member_pins` 서버 전용 보안 테이블 + PBKDF2-SHA256 솔트 해시 + 전원 초기값 `0000` + 실패 잠금 없음 + `설정·알림` 본인 변경 및 임원 `0000` 초기화 + 임원 4명 `role_hint` DB 트리거 보호), ③ **`설정·알림` 전용 엑셀 빈 양식 다운로드/업로드(SheetJS CDN 동적 로드, 4종 양식·사전 오류 검증·미리보기 Diff·통합 백업) 및 임원 전용 새 학년 전환 마법사**(`teacher_app_settings.active_year`, 2중 경고 + 확인 문구 직접 입력 + 고3 졸업 보관/중1~고2 자동 진급/차기 연도 정기 일정 자동 생성, `teacher-cron-remind` 동적 연도 적용).
- `2026-12-26 (v2.32)`: 1단계 현장 UX·안정성 9종 일괄 적용 — ① `talent_settled=true` 학생 출석 정산완료 배지·해제 차단, ② 출석 자동 저장/해제 시 상단 미완료 경고 배너 및 분반 헤더(`입력완료 N/M명`) 실시간 갱신, ③ 학생·교사 상세 화면 해시 URL 연동(`#students?id=...`, `#teachers?id=...`)으로 모바일 뒤로가기 정상 복귀 + 목록 필터 유지, ④ 캘린더·묵상순번·회비·벌금·짝꿍·교사 특이사항 저장 버튼 더블탭 중복 제출 방어, ⑤ 학생·교사 전화번호 원터치 `전화(tel:)`/`문자(sms:)` 버튼 추가, ⑥ 학생·교사 출석부 선택 모임 **`전원 출석(O)`** 일괄 버튼 추가, ⑦ 학생·교사 프로필 사진 삭제 및 공지 첨부파일 삭제 체크박스 추가, ⑧ 학생·교사 상세 심방·전도 요약에 사진 개수 배지 및 확대·슬라이드 갤러리 표시, ⑨ 지각 짝꿍 중복 배정 차단 및 PWA 새 버전 업데이트 알림 배너(`새로고침`) 추가.
- `2026-12-26 (v2.31)`: 전체 기능·흐름 심층 점검 결과 9건(실제 버그 4건 + 개선점 5건) 일괄 수정 — ① `router.js` `navigateTo()`가 `URLSearchParams` 파라미터를 보존하도록 수정(공지 상단 알림 클릭 시 학생 상세·임원 교사 출석부·정산 탭 정확 이동), ② `db-service.js` 및 `teacher-cron-remind`에 1,000행 상한 우회 `fetchAllPages` 페이지네이션 적용 + `teacher_notification_reads` `.in()` 최적화, ③ `teacher-cron-remind`에 `lesson_plan_status` 조회 추가 및 임원 푸시 이동 경로 `#attendance?mode=staff` 수정 후 재배포, ④ 라우트 전환 시 `closeModal()` 및 출석부 미저장 메모 자동 플러시(`state.beforeRouteLeave`), ⑤ 상단 알림 배지 45초 캐시·모바일 축약(`공지(N)`), 다중 사진 느린 망 미로딩 슬라이드 자동 확보, 학생 출석부 `전체 체크해제` 분반 범위 한정(선택 분반만 해제 / 전체 분반 시 전체 해제).
- `2026-12-26 (v2.30)`: 게시글·기도 배너 **최대 3장 다중 사진 업로드 & 확대 슬라이드 뷰어** 추가 — DB 6개 테이블(`teacher_notices`, `teacher_student_visitations`, `teacher_staff_visitations`, `teacher_evangelism`, `teacher_prayer_banners`, `teacher_meditation_relay`)에 `photo_paths text[]`(`cardinality <= 3`) 컬럼 추가 및 기존 `photo_path` 호환 동기화, 공용 피커/갤러리(`js/ui/multi-photo.js`: 최대 3장 선택·순서 `◀`/`▶`·개별 삭제·미리보기·개별 다운로드), 전역 Lightbox(`js/ui/components.js`: 좌우 `‹`/`›` 버튼·모바일 터치 스와이프·하단 썸네일 점프·`1 / 3` 카운터·키보드 화살표·현재 사진 다운로드/원본).
- `2026-12-26 (v2.29)`: ① `formatAgePair()`(`js/core/date-utils.js`) 나이 계산 수정 — 기존 `현재연도-출생연도`(법적 연나이)로 표시되던 앞자리를 한국 세는나이(`현재연도-출생연도+1`)로 수정(예: `1996-05-31`, 2026-12-26 기준 `30세(만 30세)` → `31세(만 30세)`, 생일 전 `31세(만 29세)`), ② 전체 8개 검색창(`공지`, `성경읽기표`, `학생`, `교사`, `심방`, `전도`, `기도`, `묵상릴레이`)의 **한글 IME 자음/모음 분리 오류 해결** — 입력 시 전체 DOM 재렌더 대신 검색 input을 고정하고 목록 컨테이너만 부분 갱신(`renderList`/`renderBody`)하도록 리팩토링.
- `2026-12-26 (v2.28)`: `공지사항` 상단 `공과제목 · 암송 안내` 카드 클릭 시 **풀스크린 확대 뷰어** 표시 기능 추가(글자 크기 `100%~220%` 확대·축소, `이전 주/다음 주` 이동, 원클릭 `복사`, `ESC`/배경 클릭/키보드 화살표 지원).
- `2026-12-26 (v2.27)`: 출석부 하위 탭 전환(`출결 입력` ↔ `통계 · 표` ↔ `회비 · 지각비 · 벌금 · 짝꿍`) 및 주차/분반 변경 시 진행 중인 자동 저장 큐(`pendingSaves`)와 메모 디바운스(`pendingFlushers`)를 먼저 완료한 뒤 최신 DB(`finesAll`/`staffAttAll`/`stuAttAll`/`buddyPairs`)를 재조회하도록 개선(새로고침 없이 벌금표·통계 즉시 반영).
- `2026-12-26 (v2.26)`: 출석부·미입력 경고·O/△/X 표·월요일 08:00 리마인더에서 `2026-12-27`을 제거하고 `2027-01-03`부터 깔끔하게 시작하도록 원복(DB `2026-12-27` 출석 행 `0`건 확인, 공과·암송 `2026-12-27`은 유지).
- `2026-12-26 (v2.25)`: 출석부(학생·교사)의 수요(`-4일`)·목요(`-3일`)·토요(`-1일`) 모임 라벨, 모임없음 일괄 선택 드롭다운, O/△/X 표 툴팁에 해당 주일 기준 직전 날짜(`MM/DD`) 표기 추가.
- `2026-12-26 (v2.24)`: 학생·교사 탭 프로필 항목 추가 — 학생(`teacher_students`)에 `구역`(`district`, 부모님 다음), 교사(`teacher_members`)에 `구역`(`district`)·`청년회 부서`(`youth_dept`)·`겸직봉사`(`extra_service`, 구원생일 다음) 컬럼·상세/수정 폼·검색 대상 반영.
- `2026-12-26 (v2.23)`: 출석부(학생·교사) UX 전면 개편 — ① 선택된 버튼 재클릭 시 체크 해제(미입력 복귀), ② `해당 날짜 전체 체크해제` 및 개인 카드 `전체 체크해제` 버튼 추가(교사는 미납 지각비/벌금 함께 정리, 학생은 `talent_settled=false` 대상 보호), ③ 저장 버튼 제거 및 클릭 시 즉시 직렬 자동 저장(메모 500ms 디바운스 + `blur` 즉시 저장, 카드별 `저장중.../저장됨` 표시).
- `2026-12-26 (v2.22)`: ① 접속 시 푸시 알림이 미허용·미구독 상태면 매 접속(페이지 로드)마다 `알림을 허용할까요?` 모달 자동 표시(`js/ui/notifications-panel.js`, `js/main.js`, `차단`·iOS 미설치 안내 포함), ② 교사 출석부 분반지도안 통계(`extras.lessonPlan`)에서 `사유 미작성`·`공과 미운영`을 총 개수(분모)·연속 계산에서 제외하고 `작성(O)`·`미작성(X)`만 집계하도록 수정(`js/core/stats-utils.js`).
- `2026-12-26 (v2.21)`: 5대 기능 대폭 업그레이드 — ① 모든 게시글(공지·학생/교사 심방·전도·기도 배너·학생 기도·묵상릴레이) 공용 **댓글**(`teacher_post_comments`) + **사진/첨부파일 다운로드 버튼**(뷰어 포함), ② `공지사항` 상단 **미확인 알림·실시간 경고 센터**(`teacher_notifications`, `teacher_notification_reads` + 클릭 시 읽음/자동 이동 + `공지사항(N)` 탭 배지), ③ **최초 로그인 시 푸시 권한 즉시 요청**(거부 시 무중단 진입), ④ 학생·교사 출석부 **모임별 개별 '모임없음' 일괄 적용**, ⑤ 교사 출석부 분반지도안 **4종(`작성(O)`/`미작성(X)`/`사유 미작성(O)`/`공과 미운영(O)`) + 메모 + 전체 교사 `공과 미운영(O)` 일괄 버튼**.
- `2026-12-26 (v2.20)`: 앱 전역 **사진 클릭 확대 보기(Lightbox)** 추가 — 공지·학생·교사·심방·전도·기도 배너·묵상릴레이 등 모든 `img[data-media-path]` 클릭 시 풀스크린 확대 뷰어 표시(`− / 100% / +` 100~300% 확대, 사진 클릭 1x↔2x 토글, `원본` 새 창 열기, `ESC`/배경 클릭/라우트 이동 시 닫기, 목록 썸네일 클릭 시 상세 이동과 충돌 방지).
- `2026-12-26 (docs)`: 로컬 작업 폴더 이동 반영 (`G:\내 드라이브\AI 작업\교회\2027 교사수첩`).
- `2026-12-26 (v2.19)`: `공지사항` 푸시 발송에도 **일부 교사 선택** 기능 적용 — 공용 수신 대상 선택기(`js/ui/push-target-picker.js`)로 분리하고, 공지 카드 `푸시 발송 [임원]` 클릭 시 제목·내용·수신 대상(`전체/일반/임원/일부 교사 선택`)을 선택해 보내는 모달 추가.
- `2026-12-26 (v2.18)`: `설정` 화면 임원 전용 푸시 알림 직접 발송에 **일부 교사 선택** 기능 추가 — 교사 체크박스 명단, `전체 선택 / 알림ON만 선택 / 선택 해제` 버튼, 구독 상태(`알림ON`/`미구독`) 표시, `teacher-send-push` Edge Function `target_role: 'selected'` 빈 선택 방어 로직 추가 및 재배포.
- `2026-12-26 (v2.17)`: O/△/X 출석표 기간 필터의 `1~3월` 및 `2027 전체`에도 `2026-12-27`(`26/12/27`)을 포함하도록 변경.
- `2026-12-26 (v2.16)`: 출석부(학생·교사) 선택 주차 및 미입력 경고·출석 통계·월요일 08:00 리마인더(`teacher-cron-remind`)에 `2026-12-27` 주일 추가. O/△/X 출석표에서는 `경과·기록 주차`에만 `26/12/27`로 표시되고 `1~3월` 및 `2027 전체` 등 2027 기간 필터에는 포함되지 않도록 분리.
- `2026-12-26 (v2.15)`: 공지사항 상단 고정 공지 **순서 조정 기능(임원 전용)** 추가 — `teacher_notices.pin_order` 컬럼 및 DB 트리거(`teacher_guard_notice_pin`) 확장, 고정 공지 카드 내 즉시 `▲`/`▼` 이동 버튼 및 헤더 `고정 순서 조정` 일괄 정렬 모달 제공.
- `2026-12-26 (v2.14)`: 전체 기능/보안/흐름 심층 점검 및 7건 버그·UX 수정 — ① 전체 `모임없음` 주 미완료 오탐 수정(프론트 + `teacher-cron-remind` 재배포), ② 출석부 개별 저장 시 타 카드 미저장 값 보존 및 `변경 항목 일괄 저장` 버튼 추가, ③ 출결 상태 변경 시 이전 지각/결석 메모 잔존 정리, ④ `공과·암송 관리`에 2026년 12월 기존 주차 포함, ⑤ 본인 교사 정보 수정 시 `activeMember`/localStorage 즉시 동기화, ⑥ 교사(임원)·학생 상세 화면에 주차별 `O/△/X` 출석표 추가, ⑦ 묵상순번 관리에서 제외된 교사 재추가 지원.
- `2026-12-26 (v2.13)`: `출석부 > 통계 · 표`(학생·임원 교사 공통)에 **날짜별·항목별 O / △ / X 출석표** 매트릭스 추가(항목 필터 `전체/개별`, 기간 필터 `경과·기록/분기/2027 전체`, 고정 이름 열, `전체 분반` 시 분반 구분 행, 셀 마우스오버 메모 툴팁).
- `2026-12-26 (v2.12)`: 홈페이지 이름 및 상단 좌측 헤더명을 `2027 중고등부 교사수첩`으로 통일(`manifest.json`, `index.html`, `js/config.js`, `app-shell.js`), 모바일 헤더 줄바꿈 대응, PWA 아이콘 텍스트를 `교사수첩`(2줄)으로 교체.
- `2026-12-26 (v2.11)`: `기도` 탭 상단 2개 공지형 배너(`교사 가족전도 합심기도`, `토요 기도모임 기도제목`)에 비공개 사진 첨부/교체/삭제 기능 추가(`teacher_prayer_banners.photo_path` 마이그레이션 반영).
- `2026-12-26 (v2.10)`: `출석부`(출결 입력·통계 표) 및 `성경읽기표`(일별 체크·학생별 통계 표)에서 `전체 분반` 조회 시 분반별 헤더 바/구분 행으로 묶어 표시하도록 개선(출결 입력은 분반별 `입력완료 N / M명` 표시 포함).
- `2026-12-26 (v2.9)`: `캘린더` 탭에 표 형식 **여러 일정 일괄 입력** 모달 추가(`+1행/+5행 추가`, `전체 태그 일괄 적용`, 빈 줄 자동 건너뛰기, 행별 유효성 표시, `insertRows` 단건 일괄 등록).
- `2026-12-26 (v2.8)`: 교사 출석부에서 직책(`position`)과 담당 분반(`class_name`) 배지를 모두 표시하도록 수정(겸직 교사 2개 배지 노출). 사진 미등록 프로필 기본 박스에 이름 앞 2글자 대신 전체 이름 표시.
- `2026-12-26 (v2.7)`: 교사 14명 직장인(6명)/비직장인(8명) 초기 구분 DB 반영. 임원 전용 교사회비 화면을 1년치(1~12월) 한눈에 보기 표로 개편 — 미납은 `-`(금액 미표시), 셀 클릭 시 `3,000원`/`5,000원` 선택 납부 및 미납 처리, 교사별 `연납` 일괄 체크(1~12월), 월별·연간 총합계 제공.
- `2026-12-26 (v2.6)`: `teacher_evangelism.evangelizer_member_id` 컬럼 추가(DB 마이그레이션 반영). `심방`·`전도` 탭 기본 분반 필터를 로그인 교사 분반으로 설정(`기도` 탭은 전체 유지). `전도` 탭 인도자 선택·필터에 교사 명단 포함 및 분반별(교사+학생) 조회 지원.
- `2026-12-26 (v2.5)`: `css/base.css`에 `[hidden] { display: none !important; }` 추가(지각 메모/결석 사유·메모가 조건부로만 표시되도록 수정) 및 `학생`·`출석부`·`성경읽기표` 탭 기본 분반 필터를 로그인 교사 분반으로 자동 선택(목록 최상단 정렬)하도록 개선.
- `2026-12-26 (v2.4)`: `teacher_weekly_lessons` 54주 전체 암송 형식을 `본문 (약칭 장:절)` 형식(예: `... (신 17:19)`)으로 통일.
- `2026-12-26 (v2.3)`: 2026년 지난주(`2026-12-20`, 51과 두 아들의 비유) · 이번주(`2026-12-27`, 52과 달란트의 비유) 공과·암송 추가 등록(총 54주). 묵상순번 초기 설정은 사용자가 앱 내에서 직접 입력 완료.
- `2026-12-26 (v2.2)`: 2027년 연간 공과제목 및 암송 구절 52주(`2027-01-03` ~ `2027-12-26`) 전수 교차검증(연간공과계획 이미지 + 2024 중등부 참빛 PDF 52개 + `참빛 암송 1~12권 통합본.docx` 5~8권) 후 `teacher_weekly_lessons` 업로드 완료. `notices-view.js` 암송 줄바꿈 표시 및 편집창(`textarea`) 개선.
- `2026-12-26 (v2.1)`: Supabase(`vcuwgaspweevhxuylabt`) 실연동 완료 — `schema.sql` 적용, 내부 계정 2개 생성, `seed_2027_org.sql` 적용(교사 14명·짝꿍 7쌍·학생 40명), 조직도 사진 42장 `teacher-media` 비공개 버킷 업로드, VAPID 키 생성, Supabase Secrets 12개 및 GitHub Actions Secrets 2개 등록, Edge Functions 3종(`teacher-login`, `teacher-send-push`, `teacher-cron-remind`) 배포, `js/config.js` 공개 키 반영 및 E2E 보안·로그인 검증 완료.
- `2026-12-26 (v2)`: 전체 10개 탭 + 임원 전용 기능 + 직각 텍스트 디자인 + Private Storage + 월요일 08:00 KST 알림 + 로컬 시드/사진 업로더 구현 완료.
- `2026-12-26 (v1)`: 초기 프로젝트 스캐폴딩 생성 및 `IceColdWater2513/teacher-note` GitHub Pages 배포 완료.

### 현재 진행 상태
- [x] 22개 테이블 스키마·RLS·GRANT·Private Storage·2027 정기일정 SQL 적용 완료
- [x] 내부 계정 2개 생성, 교사 14명·짝꿍 7쌍·학생 40명 시드 및 조직도 사진 42장 비공개 업로드 완료
- [x] VAPID 키 생성, Supabase Secrets 12개 및 GitHub Actions Secrets 2개 등록 완료
- [x] Edge Functions 3종(`teacher-login`, `teacher-send-push`, `teacher-cron-remind`) 배포 완료
- [x] `js/config.js` 공개 키 반영 및 GitHub Pages 최종 배포 완료
- [x] 2026년 지난주/이번주 + 2027년 52주 공과제목·암송 구절 총 54주 등록 완료
- [x] 초기 묵상순번(형제/자매 순서) 데이터 입력 완료 (사용자 직접 입력)
- [ ] Android Chrome / iOS Safari 실기기 최종 테스트

### 다음 할 일 (TODO)
1. Android Chrome / iOS Safari(홈 화면에 추가) 실기기에서 로그인·자동 로그인·사용자 변경·알림 켜기·임원 푸시 발송 확인
2. 사용 중 피드백에 맞춰 세부 UI/권한·달란트 통장 연동 보완
