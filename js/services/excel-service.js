import { state, getMemberName } from '../core/state.js';
import { getSundaysForYear } from '../core/date-utils.js';
import {
  insertRows,
  listTable,
  loadAllBibleReading,
  loadAllStaffAttendance,
  loadAllStudentAttendance,
  loadDirectories,
  loadGraduatedStudents,
  loadStaffDuesForYear,
  loadStaffFines,
  loadWeeklyLessons,
  saveWeeklyLesson,
  upsertMember,
  upsertStudent,
} from './db-service.js';

const SHEETJS_CDN = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs';
let xlsxPromise = null;

async function getXlsx() {
  if (!xlsxPromise) {
    xlsxPromise = import(SHEETJS_CDN).catch((err) => {
      xlsxPromise = null;
      throw new Error(`엑셀 라이브러리 로드 실패 (인터넷 연결 확인): ${err.message}`);
    });
  }
  return xlsxPromise;
}

const VALID_GRADES = new Set(['중1', '중2', '중3', '고1', '고2', '고3', '기타']);
const TAG_LABEL_TO_KEY = {
  교회일정: 'church',
  church: 'church',
  '중고등부 행사일정': 'youth',
  중고등부행사일정: 'youth',
  행사일정: 'youth',
  youth: 'youth',
  교사모임: 'teacher_meeting',
  teacher_meeting: 'teacher_meeting',
  토요교제: 'sat_fellowship',
  sat_fellowship: 'sat_fellowship',
  '분반별 일정': 'class_event',
  분반별일정: 'class_event',
  class_event: 'class_event',
  공과: 'lesson',
  lesson: 'lesson',
};

function normCell(v) {
  if (v === null || v === undefined) return '';
  return String(v).trim();
}

function parseExcelDate(val) {
  if (val === null || val === undefined || val === '') return '';
  if (typeof val === 'number' && Number.isFinite(val)) {
    // Excel serial date (1900 epoch)
    const utcMs = Math.round((val - 25569) * 86400 * 1000);
    const d = new Date(utcMs);
    if (!Number.isNaN(d.getTime())) {
      const y = d.getUTCFullYear();
      const mo = d.getUTCMonth() + 1;
      const da = d.getUTCDate();
      if (y >= 1900 && y <= 2200) {
        return `${y}-${String(mo).padStart(2, '0')}-${String(da).padStart(2, '0')}`;
      }
    }
    return null;
  }
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const mo = val.getMonth() + 1;
    const da = val.getDate();
    return `${y}-${String(mo).padStart(2, '0')}-${String(da).padStart(2, '0')}`;
  }
  const s = String(val).trim().replaceAll('.', '-').replaceAll('/', '-');
  const m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!m) return null; // invalid format
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const da = Number(m[3]);
  if (y < 1900 || y > 2200 || mo < 1 || mo > 12 || da < 1 || da > 31) return null;
  const check = new Date(Date.UTC(y, mo - 1, da));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== mo - 1 ||
    check.getUTCDate() !== da
  ) {
    return null; // 존재하지 않는 달력 날짜 (예: 2027-02-31)
  }
  return `${y}-${String(mo).padStart(2, '0')}-${String(da).padStart(2, '0')}`;
}

function keepIfBlank(val, existingVal) {
  return val !== '' ? val : existingVal || '';
}

function normalizeGender(raw) {
  const s = normCell(raw);
  if (!s) return { ok: true, value: '' };
  const lower = s.toLowerCase();
  if (['형제', '남', '남자', '남성', 'm', 'male', 'b'].includes(lower)) {
    return { ok: true, value: '형제' };
  }
  if (['자매', '여', '여자', '여성', 'f', 'female', 's'].includes(lower)) {
    return { ok: true, value: '자매' };
  }
  return { ok: false, value: '' };
}

function parseExcelTime(val) {
  if (val === null || val === undefined || val === '') return '';
  if (typeof val === 'number' && val >= 0 && val < 1) {
    const totalMin = Math.round(val * 24 * 60);
    const hh = Math.floor(totalMin / 60) % 24;
    const mm = totalMin % 60;
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }
  const s = String(val).trim();
  const m = s.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function setSheetCols(ws, widths) {
  ws['!cols'] = widths.map((wch) => ({ wch }));
}

function isExampleRow(firstVal) {
  return String(firstVal || '').trim().startsWith('[예시]');
}

// =====================================================================
// 1. 빈 양식 다운로드 (.xlsx)
// =====================================================================
export async function downloadBlankTemplate(kind, year = state.activeYear || 2027) {
  const XLSX = await getXlsx();
  const wb = XLSX.utils.book_new();
  let filename = `교사수첩_양식_${year}.xlsx`;

  if (kind === 'students') {
    filename = `학생명단_빈양식_${year}.xlsx`;
    const headers = [
      '이름*', '성별', '학년*', '분반*', '팀', '담당교사',
      '전화번호', '생년월일', '구원생일', '부모님', '구역',
      '학교', 'MBTI', '좋아하는것', '싫어하는것', '특이사항', '고유ID(수정용)',
    ];
    const example = [
      '[예시] 홍길동', '형제', '중1', '합심1반', '합심팀', '박지민',
      '010-0000-0000', '2014-03-15', '2025년 여름', '홍부모B, 김부모S', '11구역 (홍부모B)',
      '중랑중', 'ENFP', '축구', '', '예시 줄은 업로드 시 자동 건너뜁니다', '',
    ];
    const ws = XLSX.utils.aoa_to_sheet([headers, example]);
    setSheetCols(ws, [12, 8, 8, 12, 10, 10, 15, 13, 14, 18, 18, 14, 8, 16, 16, 24, 36]);
    XLSX.utils.book_append_sheet(wb, ws, '학생명단');

    const guide = XLSX.utils.aoa_to_sheet([
      ['항목', '필수', '작성 규칙'],
      ['이름*', '필수', '학생 이름 (예시 줄은 [예시]로 시작하면 자동 제외됩니다)'],
      ['성별', '선택', '형제 또는 자매'],
      ['학년*', '필수', '중1, 중2, 중3, 고1, 고2, 고3, 기타 중 하나'],
      ['분반*', '필수', '예: 순종1반, 합심2반, 희생3반'],
      ['담당교사', '선택', '교사 이름만 입력 (예: 윤요한). T는 붙이지 않아도 됩니다'],
      ['생년월일', '선택', 'YYYY-MM-DD 형식 (예: 2014-05-20)'],
      ['고유ID(수정용)', '비워둠', '신규 학생은 비워두세요. 기존 명단 다운로드 파일 수정 시 그대로 두면 동명이인도 정확히 수정됩니다'],
    ]);
    setSheetCols(guide, [16, 10, 62]);
    XLSX.utils.book_append_sheet(wb, guide, '작성안내');
  } else if (kind === 'members') {
    filename = `교사명단_빈양식_${year}.xlsx`;
    const headers = [
      '이름*', '성별', '직책', '분반', '팀', '임원여부',
      '전화번호', '생년월일', '구원생일', '구역', '청년회부서',
      '겸직봉사', '직장여부', 'MBTI', '좋아하는것', '싫어하는것', '자기소개', '고유ID(수정용)',
    ];
    const example = [
      '[예시] 김교사', '형제', '담임', '합심1반', '합심팀', 'X',
      '010-0000-0000', '1998-05-01', '', '11구역', '믿음부',
      '', '직장인', 'INFJ', '커피', '', '예시 줄은 자동 건너뜁니다', '',
    ];
    const ws = XLSX.utils.aoa_to_sheet([headers, example]);
    setSheetCols(ws, [12, 8, 12, 10, 10, 9, 15, 13, 14, 10, 12, 18, 10, 8, 16, 16, 24, 36]);
    XLSX.utils.book_append_sheet(wb, ws, '교사명단');

    const guide = XLSX.utils.aoa_to_sheet([
      ['항목', '필수', '작성 규칙'],
      ['이름*', '필수', '교사 이름 (T 제외)'],
      ['임원여부', '선택', 'O 또는 admin 입력 시 임원 권한 부여 (기본 X = 일반 교사)'],
      ['직장여부', '선택', '직장인 또는 비직장인 (기본 비직장인)'],
      ['초기 비밀번호', '자동', '신규 등록된 교사의 초기 4자리 비밀번호(PIN)는 자동으로 0000입니다'],
    ]);
    setSheetCols(guide, [16, 10, 62]);
    XLSX.utils.book_append_sheet(wb, guide, '작성안내');
  } else if (kind === 'lessons') {
    filename = `공과암송_빈양식_${year}.xlsx`;
    const sundays = getSundaysForYear(year);
    const rows = [
      ['주일날짜*', '공과제목*', '암송구절'],
      ...sundays.map((sun, idx) => [sun, `${idx + 1}과 `, '']),
    ];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    setSheetCols(ws, [14, 32, 68]);
    XLSX.utils.book_append_sheet(wb, ws, `${year}공과암송`);

    const guide = XLSX.utils.aoa_to_sheet([
      ['항목', '필수', '작성 규칙'],
      ['주일날짜*', '필수', `${year}년 52주 주일 날짜가 미리 채워져 있습니다 (YYYY-MM-DD)`],
      ['공과제목*', '필수', '공과제목이 비어 있거나 "N과"만 남은 줄은 수정해 주세요'],
      ['암송구절', '선택', '본문 (약칭 장:절) 형식으로 입력'],
    ]);
    setSheetCols(guide, [16, 10, 62]);
    XLSX.utils.book_append_sheet(wb, guide, '작성안내');
  } else if (kind === 'calendar') {
    filename = `캘린더일정_빈양식_${year}.xlsx`;
    const headers = ['일정제목*', '날짜*', '종료일', '시간', '태그*', '메모'];
    const example = [
      '[예시] 여름수련회', `${year}-07-24`, `${year}-07-26`, '09:00', '중고등부 행사일정', '예시 줄은 자동 건너뜁니다 (연속 일정은 종료일 입력)',
    ];
    const ws = XLSX.utils.aoa_to_sheet([headers, example]);
    setSheetCols(ws, [26, 14, 14, 10, 18, 42]);
    XLSX.utils.book_append_sheet(wb, ws, '일정목록');

    const guide = XLSX.utils.aoa_to_sheet([
      ['항목', '필수', '작성 규칙'],
      ['일정제목*', '필수', '일정 제목'],
      ['날짜*', '필수', '시작 날짜 (YYYY-MM-DD 형식)'],
      ['종료일', '선택', '며칠 연속 일정일 때 종료 날짜 입력 (YYYY-MM-DD, 하루 일정은 비워둠)'],
      ['시간', '선택', 'HH:MM 24시간 형식 (예: 09:30, 21:00)'],
      ['태그*', '필수', '교회일정 / 중고등부 행사일정 / 교사모임 / 토요교제 / 분반별 일정 / 공과 중 선택'],
    ]);
    setSheetCols(guide, [16, 10, 62]);
    XLSX.utils.book_append_sheet(wb, guide, '작성안내');
  } else {
    throw new Error('지원하지 않는 양식 종류입니다.');
  }

  XLSX.writeFile(wb, filename);
}

// =====================================================================
// 2. 현재 명단 & 연간 전체 데이터 엑셀 내보내기 (.xlsx)
// =====================================================================
export async function exportDirectoryWorkbook(year = state.activeYear || 2027) {
  const XLSX = await getXlsx();
  const wb = XLSX.utils.book_new();

  const stuHeader = [
    '이름*', '성별', '학년*', '분반*', '팀', '담당교사',
    '전화번호', '생년월일', '구원생일', '부모님', '구역',
    '학교', 'MBTI', '좋아하는것', '싫어하는것', '특이사항', '고유ID(수정용)',
  ];
  const stuRows = state.students.map((s) => [
    s.name || '',
    s.gender || '',
    s.grade || '',
    s.class_name || '',
    s.team_name || '',
    s.assigned_member_id ? getMemberName(s.assigned_member_id, '') : '',
    s.phone || '',
    s.birth_date || '',
    s.salvation_date || '',
    s.parents || '',
    s.district || '',
    s.school || '',
    s.mbti || '',
    s.likes || '',
    s.dislikes || '',
    s.special_note || '',
    s.id,
  ]);
  const wsStu = XLSX.utils.aoa_to_sheet([stuHeader, ...stuRows]);
  setSheetCols(wsStu, [12, 8, 8, 12, 10, 10, 15, 13, 14, 18, 22, 14, 8, 16, 16, 24, 36]);
  XLSX.utils.book_append_sheet(wb, wsStu, '학생명단');

  const memHeader = [
    '이름*', '성별', '직책', '분반', '팀', '임원여부',
    '전화번호', '생년월일', '구원생일', '구역', '청년회부서',
    '겸직봉사', '직장여부', 'MBTI', '좋아하는것', '싫어하는것', '자기소개', '고유ID(수정용)',
  ];
  const memRows = state.members.map((m) => [
    m.display_name || '',
    m.gender || '',
    m.position || '',
    m.class_name || '',
    m.team_name || '',
    m.role_hint === 'admin' ? 'O' : 'X',
    m.phone || '',
    m.birth_date || '',
    m.salvation_date || '',
    m.district || '',
    m.youth_dept || '',
    m.extra_service || '',
    m.employment_status || '비직장인',
    m.mbti || '',
    m.likes || '',
    m.dislikes || '',
    m.bio || '',
    m.id,
  ]);
  const wsMem = XLSX.utils.aoa_to_sheet([memHeader, ...memRows]);
  setSheetCols(wsMem, [12, 8, 14, 10, 10, 9, 15, 13, 14, 10, 12, 22, 10, 8, 16, 16, 24, 36]);
  XLSX.utils.book_append_sheet(wb, wsMem, '교사명단');

  XLSX.writeFile(wb, `중고등부_명단_${year}.xlsx`);
}

export async function exportYearReportWorkbook(year = state.activeYear || 2027, includeAdmin = false) {
  const XLSX = await getXlsx();
  const yPrefix = `${year}-`;

  const [stuAttAll, bibleAll, lessonsMap, graduatedList, staffAttAll, duesYear, finesAll] = await Promise.all([
    loadAllStudentAttendance(),
    loadAllBibleReading(),
    loadWeeklyLessons(),
    loadGraduatedStudents().catch(() => []),
    includeAdmin ? loadAllStaffAttendance() : Promise.resolve([]),
    includeAdmin ? loadStaffDuesForYear(String(year)) : Promise.resolve([]),
    includeAdmin ? loadStaffFines() : Promise.resolve([]),
  ]);

  const allStudentsById = new Map(
    [...graduatedList, ...state.students].map((s) => [s.id, s]),
  );

  const wb = XLSX.utils.book_new();
  const stLabelMap = { present: '출석', late: '지각', absent: '결석', no_meeting: '모임없음' };
  const chLabelMap = { written: '작성했음', brought: '가지고는왔음', none: '없음' };
  const lpLabelMap = { written: '작성(O)', missing: '미작성(X)', excused: '사유미작성(O)', no_lesson: '공과미운영(O)' };

  // 1) 학생 출석
  const stuAttRows = stuAttAll
    .filter((r) => String(r.week_sunday || '').startsWith(yPrefix))
    .map((r) => {
      const st = allStudentsById.get(r.student_id);
      return [
        r.week_sunday,
        st?.class_name || '',
        st?.grade || '',
        st?.name || r.student_id,
        stLabelMap[r.sat_status] || '',
        stLabelMap[r.sun_am_status] || '',
        stLabelMap[r.sun_pm_status] || '',
        chLabelMap[r.chambit] || '',
        r.offering === true ? 'O' : r.offering === false ? 'X' : '',
        r.memory_verse === true ? 'O' : r.memory_verse === false ? 'X' : '',
        r.talent_settled ? '완료' : '',
      ];
    });
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ['주일', '분반', '학년', '학생', '토요교제', '공과(주일오전)', '묵상교제(주일오후)', '참빛', '헌금', '암송', '달란트정산'],
      ...stuAttRows,
    ]),
    '학생출석',
  );

  // 2) 성경읽기표
  const bibleRows = bibleAll
    .filter((r) => String(r.read_date || '').startsWith(yPrefix) && r.is_read)
    .map((r) => {
      const st = allStudentsById.get(r.student_id);
      return [r.read_date, r.week_sunday, st?.class_name || '', st?.grade || '', st?.name || r.student_id, 'O'];
    });
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([['날짜', '주일기준', '분반', '학년', '학생', '읽음'], ...bibleRows]),
    '성경읽기표',
  );

  // 3) 공과·암송
  const lessonRows = [...lessonsMap.values()]
    .filter((r) => String(r.week_sunday || '').startsWith(yPrefix))
    .sort((a, b) => a.week_sunday.localeCompare(b.week_sunday))
    .map((r) => [r.week_sunday, r.lesson_title || '', r.memory_verse || '']);
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([['주일날짜*', '공과제목*', '암송구절'], ...lessonRows]),
    '공과암송',
  );

  if (includeAdmin) {
    // 4) 교사 출석
    const staffRows = staffAttAll
      .filter((r) => String(r.week_sunday || '').startsWith(yPrefix))
      .map((r) => [
        r.week_sunday,
        getMemberName(r.member_id, r.member_id),
        stLabelMap[r.wed_status] || '',
        stLabelMap[r.thu_status] || '',
        stLabelMap[r.sat_prayer_status] || '',
        stLabelMap[r.sat_fellowship_status] || '',
        stLabelMap[r.sun_am_status] || '',
        stLabelMap[r.sun_pm_status] || '',
        lpLabelMap[r.lesson_plan_status] || (r.lesson_plan_done === true ? '작성(O)' : r.lesson_plan_done === false ? '미작성(X)' : ''),
        r.lesson_plan_memo || '',
      ]);
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ['주일', '교사', '수요모임', '목요참빛', '토요기도', '토요교제', '주일오전', '주일오후', '분반지도안', '지도안메모'],
        ...staffRows,
      ]),
      '교사출석',
    );

    // 5) 교사회비
    const duesMap = new Map(duesYear.map((d) => [`${d.member_id}_${d.year_month}`, d]));
    const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
    const duesRows = state.members.map((m) => {
      let sum = 0;
      const cols = months.map((ym) => {
        const d = duesMap.get(`${m.id}_${ym}`);
        if (d?.is_paid) {
          sum += Number(d.amount || 0);
          return Number(d.amount || 0);
        }
        return '';
      });
      return [m.display_name, m.employment_status || '비직장인', ...cols, sum];
    });
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ['교사', '구분', ...months.map((_, i) => `${i + 1}월`), '연간합계'],
        ...duesRows,
      ]),
      '교사회비',
    );

    // 6) 지각비·벌금
    const fineTypeLabel = {
      late_self: '본인 지각비',
      late_buddy: '짝꿍 지각비',
      lesson_plan_fail: '지도안 발표 벌금',
      memory_verse_fail: '암송 발표 벌금',
    };
    const fineRows = finesAll
      .filter((f) => String(f.week_sunday || '').startsWith(yPrefix))
      .map((f) => [
        f.week_sunday,
        getMemberName(f.member_id, f.member_id),
        fineTypeLabel[f.fine_type] || f.fine_type,
        f.amount,
        f.is_paid ? '납부완료' : '미납',
        f.memo || '',
      ]);
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([['주일', '교사', '항목', '금액', '납부상태', '메모'], ...fineRows]),
      '지각비벌금',
    );
  }

  XLSX.writeFile(wb, `중고등부_통합백업_${year}.xlsx`);
}

// =====================================================================
// 3. 엑셀 파일 파싱 & Dry-Run 사전 검증
// =====================================================================
export async function parseAndValidateExcel(kind, file) {
  const XLSX = await getXlsx();
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) throw new Error('엑셀 파일에 시트가 없습니다.');
  const ws = wb.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
  if (matrix.length < 2) throw new Error('헤더 아래에 입력된 데이터 행이 없습니다.');

  const rawHeaders = matrix[0].map((h) => normCell(h).replace(/\*+$/g, '').replace(/\s+/g, ''));
  const colIdx = (aliases) => {
    for (const a of aliases) {
      const idx = rawHeaders.findIndex((h) => h === a || h.startsWith(a));
      if (idx >= 0) return idx;
    }
    return -1;
  };
  const cell = (row, idx) => (idx >= 0 ? row[idx] : '');

  const parsedRows = [];
  const errors = [];
  let createCount = 0;
  let updateCount = 0;
  let skipCount = 0;

  const memberByName = new Map(state.members.map((m) => [m.display_name.trim(), m]));

  if (kind === 'students') {
    const iName = colIdx(['이름']);
    const iGender = colIdx(['성별']);
    const iGrade = colIdx(['학년']);
    const iClass = colIdx(['분반']);
    const iTeam = colIdx(['팀']);
    const iTeacher = colIdx(['담당교사']);
    const iPhone = colIdx(['전화번호', '연락처']);
    const iBirth = colIdx(['생년월일']);
    const iSalv = colIdx(['구원생일']);
    const iParents = colIdx(['부모님', '보호자']);
    const iDist = colIdx(['구역']);
    const iSchool = colIdx(['학교']);
    const iMbti = colIdx(['MBTI', 'mbti']);
    const iLikes = colIdx(['좋아하는것']);
    const iDislikes = colIdx(['싫어하는것']);
    const iNote = colIdx(['특이사항']);
    const iId = colIdx(['고유ID', 'id', 'ID']);

    if (iName < 0 || iGrade < 0 || iClass < 0) {
      throw new Error('필수 열(이름, 학년, 분반)을 찾을 수 없습니다. 빈 양식을 다운로드해 사용해 주세요.');
    }

    const stuById = new Map(state.students.map((s) => [s.id, s]));
    const stuByNameCount = new Map();
    for (const s of state.students) {
      stuByNameCount.set(s.name, (stuByNameCount.get(s.name) || 0) + 1);
    }

    for (let r = 1; r < matrix.length; r++) {
      const row = matrix[r];
      const rowNum = r + 1;
      const name = normCell(cell(row, iName));
      if (!name || isExampleRow(name)) continue;

      const grade = normCell(cell(row, iGrade));
      const class_name = normCell(cell(row, iClass));
      const rowErrors = [];
      if (!VALID_GRADES.has(grade)) rowErrors.push(`학년 오류('${grade}')`);
      if (!class_name) rowErrors.push('분반 누락');

      const birthVal = parseExcelDate(cell(row, iBirth));
      if (birthVal === null) rowErrors.push('생년월일 형식 오류(YYYY-MM-DD)');
      const genderCheck = normalizeGender(cell(row, iGender));
      if (!genderCheck.ok) rowErrors.push(`성별 오류('${normCell(cell(row, iGender))}' — 형제/자매)`);

      const teacherName = normCell(cell(row, iTeacher)).replace(/T$/i, '');
      let assigned_member_id = null;
      if (teacherName) {
        const tm = memberByName.get(teacherName);
        if (tm) assigned_member_id = tm.id;
        else rowErrors.push(`담당교사 '${teacherName}' 미등록`);
      } else {
        // 담당교사 공란 시 분반 담임 자동 매칭
        const autoT = state.members.find((m) => m.class_name === class_name);
        if (autoT) assigned_member_id = autoT.id;
      }

      const rawId = normCell(cell(row, iId));
      let matched = rawId ? stuById.get(rawId) : null;
      if (!matched && !rawId) {
        if ((stuByNameCount.get(name) || 0) === 1) {
          matched = state.students.find((s) => s.name === name) || null;
        } else if ((stuByNameCount.get(name) || 0) > 1) {
          matched = state.students.find((s) => s.name === name && s.class_name === class_name) || null;
        }
      }

      const mode = matched ? '수정' : '신규';
      if (rowErrors.length > 0) {
        errors.push({ rowNum, label: name, reason: rowErrors.join(', ') });
      } else {
        if (matched) updateCount++;
        else createCount++;
      }

      parsedRows.push({
        rowNum,
        mode,
        label: `${name} (${grade} · ${class_name})`,
        id: matched?.id || null,
        error: rowErrors.join(', '),
        payload: {
          name,
          gender: keepIfBlank(genderCheck.value, matched?.gender),
          grade,
          class_name,
          team_name: keepIfBlank(normCell(cell(row, iTeam)), matched?.team_name),
          assigned_member_id: assigned_member_id ?? matched?.assigned_member_id ?? null,
          phone: keepIfBlank(normCell(cell(row, iPhone)), matched?.phone),
          birth_date: birthVal || matched?.birth_date || null,
          salvation_date: keepIfBlank(normCell(cell(row, iSalv)), matched?.salvation_date),
          parents: keepIfBlank(normCell(cell(row, iParents)), matched?.parents),
          district: keepIfBlank(normCell(cell(row, iDist)), matched?.district),
          school: keepIfBlank(normCell(cell(row, iSchool)), matched?.school),
          mbti: keepIfBlank(normCell(cell(row, iMbti)).toUpperCase(), matched?.mbti),
          likes: keepIfBlank(normCell(cell(row, iLikes)), matched?.likes),
          dislikes: keepIfBlank(normCell(cell(row, iDislikes)), matched?.dislikes),
          special_note: keepIfBlank(normCell(cell(row, iNote)), matched?.special_note),
          is_active: true,
        },
      });
    }
  } else if (kind === 'members') {
    const iName = colIdx(['이름']);
    const iGender = colIdx(['성별']);
    const iPos = colIdx(['직책']);
    const iClass = colIdx(['분반']);
    const iTeam = colIdx(['팀']);
    const iAdmin = colIdx(['임원여부', '임원']);
    const iPhone = colIdx(['전화번호', '연락처']);
    const iBirth = colIdx(['생년월일']);
    const iSalv = colIdx(['구원생일']);
    const iDist = colIdx(['구역']);
    const iYouth = colIdx(['청년회부서', '청년회']);
    const iExtra = colIdx(['겸직봉사']);
    const iEmp = colIdx(['직장여부', '직장']);
    const iMbti = colIdx(['MBTI', 'mbti']);
    const iLikes = colIdx(['좋아하는것']);
    const iDislikes = colIdx(['싫어하는것']);
    const iBio = colIdx(['자기소개']);
    const iId = colIdx(['고유ID', 'id', 'ID']);

    if (iName < 0) {
      throw new Error('필수 열(이름)을 찾을 수 없습니다. 교사명단 빈 양식을 사용해 주세요.');
    }

    const memById = new Map(state.members.map((m) => [m.id, m]));

    for (let r = 1; r < matrix.length; r++) {
      const row = matrix[r];
      const rowNum = r + 1;
      const display_name = normCell(cell(row, iName)).replace(/T$/i, '');
      if (!display_name || isExampleRow(display_name)) continue;

      const rowErrors = [];
      const birthVal = parseExcelDate(cell(row, iBirth));
      if (birthVal === null) rowErrors.push('생년월일 형식 오류(YYYY-MM-DD)');
      const genderCheck = normalizeGender(cell(row, iGender));
      if (!genderCheck.ok) rowErrors.push(`성별 오류('${normCell(cell(row, iGender))}' — 형제/자매)`);

      const rawId = normCell(cell(row, iId));
      const matched = (rawId ? memById.get(rawId) : null) || memberByName.get(display_name) || null;
      const mode = matched ? '수정' : '신규';

      const rawAdmin = normCell(cell(row, iAdmin)).toLowerCase();
      const role_hint =
        rawAdmin === ''
          ? matched?.role_hint || 'teacher'
          : ['o', 'y', 'yes', 'admin', '임원', 'true', '1'].includes(rawAdmin)
            ? 'admin'
            : 'teacher';
      const rawEmp = normCell(cell(row, iEmp));
      const employment_status =
        rawEmp === ''
          ? matched?.employment_status || '비직장인'
          : rawEmp === '직장인'
            ? '직장인'
            : '비직장인';

      if (rowErrors.length > 0) {
        errors.push({ rowNum, label: display_name, reason: rowErrors.join(', ') });
      } else {
        if (matched) updateCount++;
        else createCount++;
      }

      parsedRows.push({
        rowNum,
        mode,
        label: `${display_name}T (${role_hint === 'admin' ? '임원' : '교사'})`,
        id: matched?.id || null,
        error: rowErrors.join(', '),
        payload: {
          display_name,
          gender: keepIfBlank(genderCheck.value, matched?.gender),
          position: keepIfBlank(normCell(cell(row, iPos)), matched?.position),
          class_name: keepIfBlank(normCell(cell(row, iClass)), matched?.class_name),
          team_name: keepIfBlank(normCell(cell(row, iTeam)), matched?.team_name),
          role_hint,
          phone: keepIfBlank(normCell(cell(row, iPhone)), matched?.phone),
          birth_date: birthVal || matched?.birth_date || null,
          salvation_date: keepIfBlank(normCell(cell(row, iSalv)), matched?.salvation_date),
          district: keepIfBlank(normCell(cell(row, iDist)), matched?.district),
          youth_dept: keepIfBlank(normCell(cell(row, iYouth)), matched?.youth_dept),
          extra_service: keepIfBlank(normCell(cell(row, iExtra)), matched?.extra_service),
          employment_status,
          mbti: keepIfBlank(normCell(cell(row, iMbti)).toUpperCase(), matched?.mbti),
          likes: keepIfBlank(normCell(cell(row, iLikes)), matched?.likes),
          dislikes: keepIfBlank(normCell(cell(row, iDislikes)), matched?.dislikes),
          bio: keepIfBlank(normCell(cell(row, iBio)), matched?.bio),
          is_active: true,
        },
      });
    }
  } else if (kind === 'lessons') {
    const iDate = colIdx(['주일날짜', '날짜', '주일']);
    const iTitle = colIdx(['공과제목', '공과']);
    const iVerse = colIdx(['암송구절', '암송']);
    if (iDate < 0 || iTitle < 0) {
      throw new Error('필수 열(주일날짜, 공과제목)을 찾을 수 없습니다.');
    }

    const existingLessons = await loadWeeklyLessons();
    for (let r = 1; r < matrix.length; r++) {
      const row = matrix[r];
      const rowNum = r + 1;
      const rawDate = cell(row, iDate);
      const lesson_title = normCell(cell(row, iTitle));
      const memory_verse = normCell(cell(row, iVerse));
      if (!rawDate && !lesson_title && !memory_verse) continue;
      if (isExampleRow(rawDate) || isExampleRow(lesson_title)) continue;

      const week_sunday = parseExcelDate(rawDate);
      const rowErrors = [];
      if (!week_sunday) rowErrors.push('주일날짜 형식 오류(YYYY-MM-DD)');
      if (!lesson_title) rowErrors.push('공과제목 누락');

      const exists = week_sunday && existingLessons.has(week_sunday);
      const mode = exists ? '수정' : '신규';
      if (rowErrors.length > 0) {
        errors.push({ rowNum, label: String(rawDate || `행 ${rowNum}`), reason: rowErrors.join(', ') });
      } else {
        if (exists) updateCount++;
        else createCount++;
      }

      parsedRows.push({
        rowNum,
        mode,
        label: `${week_sunday || '?'} · ${lesson_title}`,
        error: rowErrors.join(', '),
        payload: { week_sunday, lesson_title, memory_verse },
      });
    }
  } else if (kind === 'calendar') {
    const iTitle = colIdx(['일정제목', '제목']);
    const iDate = colIdx(['날짜', '시작일', '시작날짜']);
    const iEndDate = colIdx(['종료일', '종료날짜', '끝날짜']);
    const iTime = colIdx(['시간']);
    const iTag = colIdx(['태그', '구분']);
    const iMemo = colIdx(['메모', '내용']);
    if (iTitle < 0 || iDate < 0 || iTag < 0) {
      throw new Error('필수 열(일정제목, 날짜, 태그)을 찾을 수 없습니다.');
    }

    const existingEvents = await listTable('teacher_calendar_events', 'event_date', true);
    const seenEventKeys = new Set(
      existingEvents.map(
        (ev) => `${ev.event_date || ''}|${ev.end_date || ''}|${normCell(ev.title)}|${normCell(ev.event_time)}`,
      ),
    );

    for (let r = 1; r < matrix.length; r++) {
      const row = matrix[r];
      const rowNum = r + 1;
      const title = normCell(cell(row, iTitle));
      if (!title || isExampleRow(title)) continue;

      const event_date = parseExcelDate(cell(row, iDate));
      const parsedEnd = iEndDate >= 0 ? parseExcelDate(cell(row, iEndDate)) : '';
      const event_time = parseExcelTime(cell(row, iTime));
      const rawTag = normCell(cell(row, iTag));
      const tag = TAG_LABEL_TO_KEY[rawTag] || TAG_LABEL_TO_KEY[rawTag.replace(/\s+/g, '')] || '';

      const rowErrors = [];
      if (!event_date) rowErrors.push('날짜 형식 오류(YYYY-MM-DD)');
      if (parsedEnd === null) rowErrors.push('종료일 형식 오류(YYYY-MM-DD)');
      if (event_date && parsedEnd && parsedEnd < event_date) rowErrors.push('종료일이 시작일보다 빠름');
      if (event_time === null) rowErrors.push('시간 형식 오류(HH:MM)');
      if (!tag) rowErrors.push(`알 수 없는 태그('${rawTag}')`);

      const end_date = event_date && parsedEnd && parsedEnd > event_date ? parsedEnd : null;
      const dupKey = `${event_date || ''}|${end_date || ''}|${title}|${event_time || ''}`;
      const isDuplicate = rowErrors.length === 0 && seenEventKeys.has(dupKey);

      if (rowErrors.length > 0) {
        errors.push({ rowNum, label: title, reason: rowErrors.join(', ') });
      } else if (isDuplicate) {
        skipCount++;
      } else {
        seenEventKeys.add(dupKey);
        createCount++;
      }

      parsedRows.push({
        rowNum,
        mode: isDuplicate ? '중복 제외' : '신규',
        skip: isDuplicate,
        label: `${event_date || '?'}${end_date ? `~${end_date}` : ''} · ${title}`,
        error: rowErrors.join(', '),
        payload: {
          title,
          event_date,
          end_date,
          event_time: event_time || '',
          tag,
          memo: normCell(cell(row, iMemo)),
          author_member_id: state.activeMember?.id || null,
        },
      });
    }
  } else {
    throw new Error('지원하지 않는 업로드 종류입니다.');
  }

  return {
    kind,
    sheetName,
    rows: parsedRows,
    validRows: parsedRows.filter((r) => !r.error && !r.skip),
    errors,
    summary: {
      total: parsedRows.length,
      createCount,
      updateCount,
      skipCount,
      errorCount: errors.length,
    },
  };
}

// =====================================================================
// 4. 검증 완료된 엑셀 데이터 DB 일괄 반영 (기존 행 삭제 없음)
// =====================================================================
export async function commitExcelImport(kind, validRows) {
  if (!Array.isArray(validRows) || validRows.length === 0) {
    throw new Error('반영할 데이터가 없습니다.');
  }

  if (kind === 'students') {
    for (const r of validRows) {
      await upsertStudent(r.payload, r.id || null);
    }
    await loadDirectories();
  } else if (kind === 'members') {
    for (const r of validRows) {
      await upsertMember(r.payload, r.id || null);
    }
    await loadDirectories();
  } else if (kind === 'lessons') {
    for (const r of validRows) {
      await saveWeeklyLesson(r.payload.week_sunday, r.payload.lesson_title, r.payload.memory_verse);
    }
  } else if (kind === 'calendar') {
    await insertRows('teacher_calendar_events', validRows.map((r) => r.payload));
  }

  return validRows.length;
}
