# 중랑교회 중고등부 교사수첩 — 개발·인수인계 매뉴얼 (DEV_MANUAL)

> 다른 PC나 새로운 AI 에이전트 세션에서도 이 문서 하나만으로 개발·수정·배포를 이어갈 수 있도록 항상 최신 상태로 유지합니다.
> **보안 원칙**: 실제 비밀번호, VAPID Private Key, `service_role` / `sb_secret_` 값, 교사 실명/연락처 목록은 이 문서와 Public 저장소에 절대 기록하지 않습니다.

## 1. 프로젝트 개요 및 핵심 제약사항

- **프로젝트명**: 중랑교회 중고등부 교사수첩 (교사 내부 전용 PWA)
- **로컬 작업 경로**: `G:\내 드라이브\(AI 작업) 중고등부\2027 교사수첩`
- **GitHub 저장소명**: `IceColdWater2513/teacher-note` (Public 저장소)
- **배포 URL**: `https://icecoldwater2513.github.io/teacher-note/` (하위 경로 배포)
- **기술 스택**: 순수 HTML / CSS / 모듈형 JS(ESM) + CDN (빌드 없음), Supabase(기존 무료 프로젝트 공유, `sb_publishable_` 키 환경), Supabase Edge Functions(Deno), Web Push(VAPID, `@pushforge/builder`), GitHub Pages
- **확장성**: 추후 Capacitor / Flutter 전환이 쉽도록 `js/core/`(인프라) · `js/services/`(API) · `js/ui/`(화면) 계층 분리
- **핵심 제약사항**:
  1. **기존 테이블 보호 (수정·삭제 절대 금지)**: `fixed_prayers`, `prayer_notes`, `user_profiles`, `prayer_logs`, `bible_mem_user_data`
  2. **신규 테이블/함수 접두사**: 모든 테이블은 `teacher_` 접두사 사용 (`teacher_roles`, `teacher_members`, `teacher_students`, `teacher_attendance`, `teacher_notes`, `teacher_push_subs`), 트리거 함수 `teacher_set_updated_at`
  3. **동일 도메인(`github.io`) 충돌 방지**:
     - Supabase `createClient` 초기화 시 `auth: { storageKey: 'teacher-note-auth-token' }` 필수
     - 앱 내 모든 `localStorage` 키에 `teacher_note_` 접두사 필수 (`teacher_note_active_member`, `teacher_note_last_member_id`, `teacher_note_members_cache`)
  4. **하위 경로 라우팅**: 상태 기반 탭 전환 또는 `#hash` 라우팅만 사용 (`history.pushState('/...')` 금지)
  5. **인증 방식**: **교사 이름(목록 중 선택) + 공용 비밀번호** → `teacher-login` Edge Function → 내부 전용 계정 2개 세션 발급
     - 기기 재실행 시 복원된 세션(`teacher_roles` 서버 검증) + `teacher_note_active_member` 활성 확인으로 **이전 사용자 자동 로그인**
     - **사용자 변경** 시 반드시 `signOut({ scope: 'local' })` 호출 후 이름 선택 + 공용 비밀번호 재입력 (재로그인 시 기존 기기 푸시 구독의 `member_id`/`role` 자동 동기화)
  6. **로그아웃 방식**: 반드시 `supabase.auth.signOut({ scope: 'local' })`만 호출 (다른 교사 기기 세션 동시 해제 방지)
  7. **보안 모델 명시**: 권한(`teacher`/`admin`)은 서버(`teacher_roles` + RLS)가 강제하며, 개별 이름(`member_id`)은 작성자 표시·내 반 필터·개별 알림 등 내부 식별용임
  8. **푸시 권한 UX**: 페이지 로드 시 자동 권한 요청 금지 — 사용자가 **'알림 켜기' 버튼을 직접 클릭했을 때만** `Notification.requestPermission()` 호출 (iOS Safari '공유 → 홈 화면에 추가' 안내 제공)
  9. **Public 저장소 공개 가능 키**: `SUPABASE_URL`, `sb_publishable_...` 키, `VAPID_PUBLIC_KEY`만 `js/config.js`에 포함
  10. **구글 드라이브 동기화 주의**: `node_modules/` 생성 금지 (빌드리스 구조 유지)

## 2. 전체 폴더·파일 구조 및 주요 파일 역할

```text
2027 교사수첩/
├─ DEV_MANUAL.md                  # 인수인계·멀티 PC 대응 개발 매뉴얼 (항상 최신화)
├─ .gitignore                     # node_modules/, dist/, .env*, .supabase/, 키 파일, seed*.sql 차단
├─ index.html                     # 모바일 최적화 엔트리 (상태/해시 기반 단일 페이지)
├─ manifest.json                  # PWA 매니페스트 (id/start_url/scope 모두 ./ 상대 경로 기준 고유값)
├─ sw.js                          # Service Worker (./ 스코프, Network-First, skipWaiting, notificationclick → scope)
├─ icons/                         # icon-192.png, icon-512.png, icon-512-maskable.png
├─ css/
│  ├─ tokens.css                  # 디자인 토큰 (색상, 타이포, 간격, 안전영역)
│  ├─ base.css                    # 리셋, 모바일 터치·폰트 기본 스타일
│  └─ app.css                     # 로그인, 상단바, 하단 탭바, 카드, 버튼, 설정 화면 스타일
├─ js/
│  ├─ config.js                   # 공개 설정값 (SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, VAPID_PUBLIC_KEY)
│  ├─ main.js                     # 앱 부트스트랩 (세션 복원, 자동 로그인, 라우팅, SW 등록)
│  ├─ core/
│  │  ├─ supabase-client.js       # 전용 storageKey('teacher-note-auth-token') 클라이언트
│  │  ├─ storage.js               # teacher_note_ 접두사 강제 localStorage 래퍼
│  │  ├─ router.js                # #hash 기반 탭 전환 (History 경로 변경 금지)
│  │  └─ state.js                 # session, role, activeMember, members 상태 관리
│  ├─ services/
│  │  ├─ auth-service.js          # list_members, login, setSession, switchUser, signOut('local')
│  │  ├─ members-service.js       # teacher_members 조회/검증
│  │  └─ push-service.js          # 버튼 클릭 권한 요청, 구독 RPC, teacher-send-push 호출
│  └─ ui/
│     ├─ components.js            # 토스트, 공통 이스케이프 유틸
│     ├─ login-view.js            # 이름(목록 선택) + 공용 비밀번호 로그인 화면
│     └─ app-view.js              # 홈/출석/학생/심방/설정 셸 (사용자 변경, 알림, iOS 안내, 임원 푸시)
└─ supabase/
   ├─ config.toml                 # Edge Functions verify_jwt = false
   ├─ schema.sql                  # teacher_* 테이블 + SECURITY DEFINER + RPC + RLS + GRANT
   └─ functions/
      ├─ _shared/cors.ts          # CORS 헤더·응답 헬퍼
      ├─ teacher-login/index.ts   # action: 'list_members' | 'login'
      └─ teacher-send-push/index.ts # JWT·admin 검증 → 발송 → 410/404 만료 endpoint 자동 삭제
```

## 3. Supabase DB 스키마 · RLS · GRANT · 내부 계정 2개 매핑

- **원본 SQL**: `supabase/schema.sql`
- **내부 전용 계정 2개** (Supabase Dashboard > Authentication > Users 생성, `Auto Confirm User` 체크):
  - `teacher@teacher.jungnang.local` → `public.teacher_roles.role = 'teacher'`
  - `admin@teacher.jungnang.local` → `public.teacher_roles.role = 'admin'`
- **테이블 요약**:
  - `public.teacher_roles` (`user_id` PK, `role` `'teacher'|'admin'`, `label`) — 본인 행(`auth.uid() = user_id`)만 `SELECT` 허용
  - `public.teacher_members` (개별 교사 명단) — `anon` 전면 차단, 조회 `teacher+admin`, 변경 `admin` 전용. 로그인 전 이름 목록은 `teacher-login` Edge Function이 `{ id, display_name }`만 반환
  - `public.teacher_students` (`assigned_member_id` FK) — 조회 `teacher+admin`, 변경 `admin` 전용
  - `public.teacher_attendance` (`UNIQUE(student_id, attend_date)`, `checked_by_member_id` FK) — 조회/입력/수정 `teacher+admin`, 삭제 `admin` 전용
  - `public.teacher_notes` (`author_member_id` FK) — 조회/입력/수정 `teacher+admin`, 삭제 `admin` 전용
  - `public.teacher_push_subs` (`endpoint TEXT UNIQUE`, `p256dh`, `auth`, `role`, `member_id` FK) — 등록/해제는 RPC(`teacher_upsert_push_sub`, `teacher_delete_push_sub`) 전용, 직접 `SELECT/DELETE`는 `admin` 전용
- **헬퍼 함수 (`SECURITY DEFINER`, `SET search_path = ''`, 42P17 재귀 방지)**:
  - `public.is_teacher()`
  - `public.is_teacher_admin()`
- **권한 규칙**:
  - `anon`, `public` 역할에 모든 `teacher_*` 테이블/함수 접근 차단 (기존 사이트의 `public` 스키마 사용 권한은 건드리지 않음)
  - `GRANT USAGE ON SCHEMA public TO authenticated;` 및 테이블별 최소 `GRANT` 명시 (`42501` 방지)
- **초기 교사 명단 등록**: 실제 명단은 저장소에 올리지 않고 Supabase Dashboard SQL Editor에서만 `INSERT` 실행 (`seed*.sql`은 `.gitignore` 처리됨)

## 4. Edge Functions · CLI 배포 명령어 · Secrets 변수명 목록

| 함수명 | `verify_jwt` | 역할 |
|---|---|---|
| `teacher-login` | `false` | `action: "list_members"`(활성 교사 `id`/`display_name`만 반환), `action: "login"`(`member_id` 활성 확인 + 공용 비밀번호 SHA-256 고정 시간 비교 → 내부 계정 세션 발급 및 `teacher_roles` 2차 검증) |
| `teacher-send-push` | `false` | `Authorization` Bearer JWT를 `auth.getUser()`로 직접 검증 + `teacher_roles` `admin` 확인 + `service_role`로 `teacher_push_subs` 조회(`target_role`, `target_member_ids` 지원) + `@pushforge/builder`로 Web Push 발송 + `410/404` 응답 `endpoint` 자동 삭제 |

### 필요한 Secrets 변수명 목록 (실제 값 기재 절대 금지)

- `TEACHER_SHARED_PASSWORD` (일반 교사 공용 비밀번호 — 임원 비번과 반드시 다르게 설정)
- `TEACHER_ADMIN_PASSWORD` (임원 교사 공용 비밀번호)
- `TEACHER_AUTH_EMAIL` (`teacher@teacher.jungnang.local`)
- `TEACHER_AUTH_PASSWORD` (내부 teacher 계정 로그인 비밀번호)
- `ADMIN_AUTH_EMAIL` (`admin@teacher.jungnang.local`)
- `ADMIN_AUTH_PASSWORD` (내부 admin 계정 로그인 비밀번호)
- `VAPID_PRIVATE_JWK` (`npx @pushforge/builder vapid`로 생성한 Private Key JWK JSON 문자열)
- `VAPID_SUBJECT` (`mailto:` 형식 연락처)
- *(선택)* `TEACHER_ALLOWED_ORIGINS` (허용 CORS Origin 쉼표 구분 목록, 예: `https://icecoldwater2513.github.io,http://localhost:8080`)
- *(선택)* `TEACHER_SUPABASE_PUBLISHABLE_KEY` (기본 주입 `SUPABASE_ANON_KEY` 비활성화 환경용 `sb_publishable_` 키)
- *(선택)* `TEACHER_SUPABASE_SECRET_KEY` (기본 주입 `SUPABASE_SERVICE_ROLE_KEY` 비활성화 환경용 `sb_secret_` 키)

> 참고: Supabase CLI는 `SUPABASE_` 접두사 변수를 `secrets set`으로 수동 등록하지 못합니다(`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`는 플랫폼이 자동 주입).

### CLI 배포 명령어 (Windows PowerShell 기준 — 실행 정책으로 `npx` 차단 시 `npx.cmd` 사용)

```powershell
Set-Location "G:\내 드라이브\(AI 작업) 중고등부\2027 교사수첩"

# 1. VAPID 키쌍 생성 (publicKey → js/config.js, privateJWK → Secrets)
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
  VAPID_SUBJECT="mailto:<담당자이메일>"

# 4. Edge Functions 배포
npx.cmd supabase functions deploy teacher-login --no-verify-jwt
npx.cmd supabase functions deploy teacher-send-push --no-verify-jwt

# 5. 등록된 변수명 확인 (값 비노출)
npx.cmd supabase secrets list
```

## 5. 로컬 테스트 및 GitHub Pages 수정·배포 절차

1. **로컬 테스트** (ESM/Service Worker 동작을 위해 HTTP 서버 사용, `file://` 금지):
   - Node.js 설치 시: `npx serve -l 8080 .`
   - Python 설치 시: `python -m http.server 8080`
   - 브라우저 접속: `http://localhost:8080`
2. **GitHub Pages 배포 (`teacher-note` Public 저장소)**:
   - 최초 연결 및 푸시:
     ```powershell
     git init -b main
     git add .
     git status   # .env, 키 파일, seed*.sql, node_modules/ 미포함 반드시 확인
     git commit -m "Initial scaffold for 2027 teacher-note PWA"
     gh repo create teacher-note --public --source=. --remote=origin --push
     ```
   - GitHub 저장소 `Settings > Pages > Source: Deploy from a branch (main / root)` 설정
   - 배포 확인 URL: `https://icecoldwater2513.github.io/teacher-note/`
   - 추후 업데이트 시 `sw.js`의 `CACHE_NAME` 버전을 올려 캐시 갱신 유도

## 6. 변경 이력(Changelog) · 현재 진행 상태 · TODO

### Changelog
- `2026-12-26`: `IceColdWater2513/teacher-note` Public 저장소 생성, 첫 커밋·푸시 및 GitHub Pages 활성화 준비 (`Git`, `GitHub CLI`, `Node.js LTS` 설치 완료).
- `2026-12-26`: 초기 프로젝트 파일 전체 생성 (`.gitignore`, `DEV_MANUAL.md`, `supabase/config.toml`, `supabase/schema.sql`, `supabase/functions/**`, PWA 셸 `index.html`/`manifest.json`/`sw.js`/`icons/*`, `css/*`, `js/*` 모듈형 구조). 개별 교사 구분(이름 선택 + 공용 비밀번호), 기기 자동 로그인, 사용자 변경 기능 포함.

### 현재 진행 상태
- [x] 프로젝트 폴더 구조, `.gitignore`, `DEV_MANUAL.md` 생성
- [x] Supabase SQL 스키마(`teacher_*` 6개 테이블 + SECURITY DEFINER + RPC + RLS + GRANT) 생성
- [x] Edge Functions(`teacher-login`, `teacher-send-push`, `_shared/cors.ts`) 및 `config.toml` 생성
- [x] 빌드리스 PWA 프론트엔드 초기 셸(로그인/자동 로그인/사용자 변경/iOS 안내/알림 토글/임원 푸시 발송 UI) 및 아이콘 생성
- [x] 로컬 도구 설치(`Git`, `GitHub CLI`, `Node.js LTS`) 및 GitHub(`IceColdWater2513`) 로그인 완료
- [ ] GitHub `teacher-note` 저장소 푸시 및 GitHub Pages 배포 완료
- [ ] Supabase SQL 실행, 내부 계정 2개 및 교사 명단 등록
- [ ] VAPID 키 생성, `js/config.js` 공개 키 입력, Edge Functions 배포 및 Secrets 등록
- [ ] 세부 테이블·기능·권한 요구사항 반영 고도화 (출석, 학생 명단, 심방/기도제목 CRUD 화면)

### 다음 할 일 (TODO)
1. GitHub `teacher-note` Public 저장소 생성 및 Pages 활성화
2. Supabase 연결 정보(`SUPABASE_URL`, `sb_publishable_` 키) 및 VAPID Public Key를 `js/config.js`에 반영
3. `schema.sql` 적용, 내부 계정 2개 및 실제 교사 명단(`teacher_members`) 등록
4. Edge Functions 배포 및 실기기(Android Chrome / iOS Safari) 로그인·자동 로그인·사용자 변경·푸시 테스트
5. 사용자 제공 세부 명세에 맞춰 테이블·기능·권한 업데이트
