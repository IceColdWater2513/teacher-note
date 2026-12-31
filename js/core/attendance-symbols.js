// 출석부 · 학생/교사 상세 · O/△/X 표 공용 심볼 및 세션 메타 헬퍼
import { addDays } from './date-utils.js';
import { state } from './state.js';

export const ABSENT_REASONS = ['무단', '병결', '가족일정', '전도', '교회일정', '직장'];
export const STAFF_ABSENT_REASONS = [...ABSENT_REASONS, '휴가'];

export const STATUS_OPTIONS = [
  { v: 'present', l: '출석', cls: 'active' },
  { v: 'late', l: '지각', cls: 'active-late' },
  { v: 'absent', l: '결석', cls: 'active-absent' },
  { v: 'no_meeting', l: '모임없음', cls: 'active-muted' },
];

export const CHAMBIT_OPTIONS = [
  { v: 'none', l: '없음' },
  { v: 'brought', l: '가지고는 왔음' },
  { v: 'written', l: '작성했음' },
];

export const LESSON_PLAN_OPTIONS = [
  { v: 'written', l: '작성(O)', cls: 'active' },
  { v: 'missing', l: '미작성(X)', cls: 'active-absent' },
  { v: 'excused', l: '사유 미작성(O)', cls: 'active-late' },
  { v: 'no_lesson', l: '공과 미운영(O)', cls: 'active-muted' },
];

export const STUDENT_STAT_DAYS = [
  { key: 'sat', label: '토' },
  { key: 'sun', label: '일' },
];

export const STAFF_STAT_DAYS = [
  { key: 'wed', label: '수' },
  { key: 'thu', label: '목' },
  { key: 'sat', label: '토' },
  { key: 'sun', label: '일' },
];

export const CHAMBIT_DAY_OPTIONS = [
  { key: 'mon', label: '월', full: '월요 참빛모임', offset: -6 },
  { key: 'tue', label: '화', full: '화요 참빛모임', offset: -5 },
  { key: 'thu', label: '목', full: '목요 참빛모임', offset: -3 },
  { key: 'fri', label: '금', full: '금요 참빛모임', offset: -2 },
];
export const CHAMBIT_DAY_BY_KEY = Object.fromEntries(CHAMBIT_DAY_OPTIONS.map((d) => [d.key, d]));

export function getChambitDayInfo(weekSunday) {
  const key = (state.chambitMeetingDays && state.chambitMeetingDays[weekSunday]) || 'thu';
  return CHAMBIT_DAY_BY_KEY[key] || CHAMBIT_DAY_BY_KEY.thu;
}

export function getStaffSessionLabel(weekSunday, sessionObj) {
  if (!sessionObj) return '';
  if (sessionObj.key === 'thu_status' || sessionObj.key === 'thu') {
    return getChambitDayInfo(weekSunday).full;
  }
  return sessionObj.label;
}

export function getSessionDateStr(weekSunday, sessionKey) {
  if (!weekSunday) return '';
  if (sessionKey === 'wed_status' || sessionKey === 'wed') return addDays(weekSunday, -4);
  if (sessionKey === 'thu_status' || sessionKey === 'thu') {
    return addDays(weekSunday, getChambitDayInfo(weekSunday).offset);
  }
  if (
    sessionKey === 'sat_status' ||
    sessionKey === 'sat' ||
    sessionKey === 'sat_prayer_status' ||
    sessionKey === 'sat_prayer' ||
    sessionKey === 'sat_fellowship_status' ||
    sessionKey === 'sat_fellowship'
  ) {
    return addDays(weekSunday, -1);
  }
  return '';
}

export function fmtSessionDateTag(weekSunday, sessionKey) {
  const ymd = getSessionDateStr(weekSunday, sessionKey);
  if (!ymd) return '';
  return ` (${ymd.slice(5).replace('-', '/')})`;
}

export function resolveLessonPlanStatus(rec) {
  if (!rec) return '';
  if (rec.lesson_plan_status) return rec.lesson_plan_status;
  if (rec.lesson_plan_done === true) return 'written';
  if (rec.lesson_plan_done === false) return 'missing';
  return '';
}

export function sym(val) {
  if (val === 'present') return '<span class="sym-o">O</span>';
  if (val === 'late') return '<span class="sym-tri">△</span>';
  if (val === 'absent') return '<span class="sym-x">X</span>';
  if (val === 'no_meeting') return '<span class="sym-nm">-</span>';
  return '';
}

export function chSym(val) {
  if (val === 'written') return '<span class="sym-o">O</span>';
  if (val === 'brought') return '<span class="sym-tri">△</span>';
  if (val === 'none') return '<span class="sym-x">X</span>';
  return '';
}

export function bSym(val) {
  if (val === true) return '<span class="sym-o">O</span>';
  if (val === false) return '<span class="sym-x">X</span>';
  return '';
}

export function lpSym(rec, escapeHtmlFn = (s) => String(s || '')) {
  const st = resolveLessonPlanStatus(rec);
  const memo = rec?.lesson_plan_memo ? ` - ${escapeHtmlFn(rec.lesson_plan_memo)}` : '';
  if (st === 'written') return `<span class="sym-o" title="작성(O)${memo}">O</span>`;
  if (st === 'excused') return `<span class="sym-tri" title="사유 미작성(O)${memo}">O</span>`;
  if (st === 'no_lesson') return `<span class="sym-nm" title="공과 미운영(O)${memo}">O</span>`;
  if (st === 'missing') return `<span class="sym-x" title="미작성(X)${memo}">X</span>`;
  return '';
}

export function getSymbolInfo(val, kind, rec = null) {
  if (kind === 'lesson_plan') {
    const st = resolveLessonPlanStatus(rec);
    const memo = rec?.lesson_plan_memo ? ` - ${rec.lesson_plan_memo}` : '';
    if (st === 'written') return { text: 'O', cls: 'sym-o', title: `작성(O)${memo}` };
    if (st === 'excused') return { text: 'O', cls: 'sym-tri', title: `사유 미작성(O)${memo}` };
    if (st === 'no_lesson') return { text: 'O', cls: 'sym-nm', title: `공과 미운영(O)${memo}` };
    if (st === 'missing') return { text: 'X', cls: 'sym-x', title: `미작성(X)${memo}` };
    return { text: '', cls: 'sym-empty', title: '미입력' };
  }
  if (kind === 'attendance') {
    if (val === 'present') return { text: 'O', cls: 'sym-o', title: '출석' };
    if (val === 'late') return { text: '△', cls: 'sym-tri', title: '지각' };
    if (val === 'absent') return { text: 'X', cls: 'sym-x', title: '결석' };
    if (val === 'no_meeting') return { text: '-', cls: 'sym-nm', title: '모임없음' };
    return { text: '', cls: 'sym-empty', title: '미입력' };
  }
  if (kind === 'chambit') {
    if (val === 'written') return { text: 'O', cls: 'sym-o', title: '작성했음' };
    if (val === 'brought') return { text: '△', cls: 'sym-tri', title: '가지고는 왔음' };
    if (val === 'none') return { text: 'X', cls: 'sym-x', title: '없음' };
    return { text: '', cls: 'sym-empty', title: '미입력' };
  }
  if (val === true) return { text: 'O', cls: 'sym-o', title: 'O' };
  if (val === false) return { text: 'X', cls: 'sym-x', title: 'X' };
  return { text: '', cls: 'sym-empty', title: '미입력' };
}
