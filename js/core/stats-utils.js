// 학생/교사 출석부 & 성경읽기표 통계 및 2주 연속 결석 경고 계산 모듈
import { addDays, getKstNow, getTodayStr } from './date-utils.js';

export const STUDENT_SESSIONS = [
  { key: 'sat_status', label: '토요교제' },
  { key: 'sun_am_status', label: '공과(주일오전)' },
  { key: 'sun_pm_status', label: '묵상교제(주일오후)' },
];

export const STAFF_SESSIONS = [
  { key: 'wed_status', label: '수요 교사모임' },
  { key: 'thu_status', label: '목요 참빛모임' },
  { key: 'sat_prayer_status', label: '토요 기도모임' },
  { key: 'sat_fellowship_status', label: '토요교제' },
  { key: 'sun_am_status', label: '주일 오전 교사모임' },
  { key: 'sun_pm_status', label: '주일 오후 교사모임' },
];

export function isStudentWeekComplete(row) {
  if (!row) return false;
  // 모든 모임이 '모임없음'이면 해당 주는 완료로 간주
  if (
    row.sat_status === 'no_meeting' &&
    row.sun_am_status === 'no_meeting' &&
    row.sun_pm_status === 'no_meeting'
  ) {
    return true;
  }
  return (
    Boolean(row.sat_status) &&
    Boolean(row.sun_am_status) &&
    Boolean(row.sun_pm_status) &&
    Boolean(row.chambit) &&
    typeof row.offering === 'boolean' &&
    typeof row.memory_verse === 'boolean'
  );
}

export function isStaffWeekComplete(row) {
  if (!row) return false;
  // 모든 모임이 '모임없음'이면 해당 주는 완료로 간주
  if (
    row.wed_status === 'no_meeting' &&
    row.thu_status === 'no_meeting' &&
    row.sat_prayer_status === 'no_meeting' &&
    row.sat_fellowship_status === 'no_meeting' &&
    row.sun_am_status === 'no_meeting' &&
    row.sun_pm_status === 'no_meeting'
  ) {
    return true;
  }
  return (
    Boolean(row.wed_status) &&
    Boolean(row.thu_status) &&
    Boolean(row.sat_prayer_status) &&
    Boolean(row.sat_fellowship_status) &&
    Boolean(row.sun_am_status) &&
    Boolean(row.sun_pm_status) &&
    (Boolean(row.lesson_plan_status) || typeof row.lesson_plan_done === 'boolean')
  );
}

// 연속(현재 기준 연속 횟수) / 미연속(총 누적 횟수) / 퍼센트 계산
function calcMetric(orderedValues, predicate) {
  const valid = orderedValues.filter((v) => v && v !== 'no_meeting');
  const denom = valid.length;
  let total = 0;
  for (const v of valid) {
    if (predicate(v)) total++;
  }
  let streak = 0;
  for (let i = valid.length - 1; i >= 0; i--) {
    if (predicate(valid[i])) streak++;
    else break;
  }
  const pct = denom > 0 ? Math.round((total / denom) * 100) : 0;
  return { total, streak, denom, pct };
}

function calcBoolMetric(orderedBools) {
  const valid = orderedBools.filter((v) => typeof v === 'boolean');
  const denom = valid.length;
  let total = 0;
  for (const v of valid) if (v) total++;
  let streak = 0;
  for (let i = valid.length - 1; i >= 0; i--) {
    if (valid[i]) streak++;
    else break;
  }
  const pct = denom > 0 ? Math.round((total / denom) * 100) : 0;
  return { total, streak, denom, pct };
}

// 2주 연속 전항목 결석 경고 계산 ('모임없음' 주는 건너뛰고 실제 모임 기준)
export function calcConsecutiveFullAbsentWeeks(sortedRows, sessionKeys) {
  let streak = 0;
  for (let i = sortedRows.length - 1; i >= 0; i--) {
    const row = sortedRows[i];
    const activeStatuses = sessionKeys
      .map((k) => row[k])
      .filter((st) => st && st !== 'no_meeting');

    // 모임없음만 있거나 아직 미입력인 주는 건너뜀
    if (activeStatuses.length === 0) continue;

    if (activeStatuses.every((st) => st === 'absent')) {
      streak++;
    } else {
      break;
    }
  }
  return streak;
}

export function computeEntityAttendanceStats(rowsForEntity, sessions, extraMode = 'student') {
  const sorted = [...rowsForEntity].sort((a, b) =>
    a.week_sunday.localeCompare(b.week_sunday),
  );

  // 전체 모임 합산 시퀀스
  const allStatuses = [];
  for (const r of sorted) {
    for (const s of sessions) {
      if (r[s.key] && r[s.key] !== 'no_meeting') {
        allStatuses.push(r[s.key]);
      }
    }
  }

  const bySession = {};
  for (const s of sessions) {
    const vals = sorted.map((r) => r[s.key]);
    bySession[s.key] = {
      label: s.label,
      present: calcMetric(vals, (v) => v === 'present'),
      presentOrLate: calcMetric(vals, (v) => v === 'present' || v === 'late'),
      late: calcMetric(vals, (v) => v === 'late'),
      absent: calcMetric(vals, (v) => v === 'absent'),
    };
  }

  const overall = {
    present: calcMetric(allStatuses, (v) => v === 'present'),
    presentOrLate: calcMetric(allStatuses, (v) => v === 'present' || v === 'late'),
    late: calcMetric(allStatuses, (v) => v === 'late'),
    absent: calcMetric(allStatuses, (v) => v === 'absent'),
  };

  const fullAbsentStreak = calcConsecutiveFullAbsentWeeks(
    sorted,
    sessions.map((s) => s.key),
  );

  const extras = {};
  if (extraMode === 'student') {
    const chambitVals = sorted.map((r) => r.chambit).filter(Boolean);
    extras.chambitWritten = calcMetric(chambitVals, (v) => v === 'written');
    extras.chambitBroughtOrWritten = calcMetric(
      chambitVals,
      (v) => v === 'brought' || v === 'written',
    );
    extras.offering = calcBoolMetric(sorted.map((r) => r.offering));
    extras.memoryVerse = calcBoolMetric(sorted.map((r) => r.memory_verse));
  } else {
    // 분반지도안 통계: 작성(O)과 미작성(X)만 집계 (사유 미작성·공과 미운영은 총 개수/분모 및 연속 계산에서 제외)
    extras.lessonPlan = calcBoolMetric(
      sorted.map((r) => {
        if (r.lesson_plan_status === 'written') return true;
        if (r.lesson_plan_status === 'missing') return false;
        if (r.lesson_plan_status === 'excused' || r.lesson_plan_status === 'no_lesson') {
          return null;
        }
        return r.lesson_plan_done;
      }),
    );
  }

  return {
    weeksCount: sorted.length,
    overall,
    bySession,
    extras,
    fullAbsentStreak,
    hasAbsentWarning: fullAbsentStreak >= 2,
  };
}

export function fmtStat(m) {
  if (!m || m.denom === 0) return '-';
  return `${m.total}/${m.denom} (연속${m.streak}) ${m.pct}%`;
}

// 성경읽기표 통계 계산
export function computeBibleStatsForStudent(records, totalDaysDenom = 0) {
  const readDates = records
    .filter((r) => r.is_read)
    .map((r) => r.read_date)
    .sort();
  const readSet = new Set(readDates);
  const totalRead = readSet.size;

  // 오늘/어제까지 이어지는 현재 연속 일수 계산 (오늘 아직 안 읽었어도 어제까지 읽었으면 유지)
  const today = getTodayStr();
  const yesterday = addDays(today, -1);
  let streak = 0;
  let cur = readSet.has(today) ? today : readSet.has(yesterday) ? yesterday : '';
  while (cur && readSet.has(cur)) {
    streak++;
    cur = addDays(cur, -1);
  }

  const pct = totalDaysDenom > 0 ? Math.round((totalRead / totalDaysDenom) * 100) : 0;
  return { totalRead, streak, pct, readDates };
}

// =====================================================================
// 간단 출석률(00%) · 참빛 · 분반지도안 · 성경읽기 계산 + 조건설정 시뮬레이션
// =====================================================================
export const SESSION_DAY_MAP = {
  wed_status: 'wed',
  thu_status: 'thu',
  sat_status: 'sat',
  sat_prayer_status: 'sat',
  sat_fellowship_status: 'sat',
  sun_am_status: 'sun',
  sun_pm_status: 'sun',
};

export const STUDENT_RATE_REASONS = ['무단', '병결', '가족일정', '전도', '교회일정', '직장', '미입력'];
export const STAFF_RATE_REASONS = ['무단', '병결', '가족일정', '전도', '교회일정', '직장', '휴가', '미입력'];

export function createDefaultRateConfig(mode = 'student') {
  const reasons = mode === 'staff' ? STAFF_RATE_REASONS : STUDENT_RATE_REASONS;
  const absentScores = {};
  for (const r of reasons) absentScores[r] = 0;
  return {
    days: mode === 'staff' ? ['wed', 'thu', 'sat', 'sun'] : ['sat', 'sun'],
    lateScore: 0.5,
    absentScores,
    chambitBroughtScore: 0, // 기본: 푼 것(written)만 인정, 지참(brought)은 0
  };
}

export function isRateConfigDefault(config, mode = 'student') {
  const def = createDefaultRateConfig(mode);
  if (!config) return true;
  const d1 = [...(config.days || [])].sort().join(',');
  const d2 = [...def.days].sort().join(',');
  if (d1 !== d2) return false;
  if (String(config.lateScore) !== String(def.lateScore)) return false;
  if (mode === 'student' && Number(config.chambitBroughtScore || 0) !== 0) return false;
  const reasons = mode === 'staff' ? STAFF_RATE_REASONS : STUDENT_RATE_REASONS;
  for (const r of reasons) {
    const val = config.absentScores?.[r] ?? 0;
    if (String(val) !== '0') return false;
  }
  return true;
}

export function getElapsedDaysInYear(year) {
  const yr = Number(year) || getKstNow().getUTCFullYear();
  const today = getTodayStr();
  const start = `${yr}-01-01`;
  const end = `${yr}-12-31`;
  if (today < start) return 0;
  const endCap = today > end ? end : today;
  const d0 = Date.UTC(yr, 0, 1);
  const parts = endCap.split('-').map(Number);
  const d1 = Date.UTC(parts[0], parts[1] - 1, parts[2]);
  return Math.max(0, Math.floor((d1 - d0) / 86400000) + 1);
}

export function computeSimpleRates(rowsForEntity, mode = 'student', config = null, bibleRecords = [], activeYear = 2027) {
  const cfg = config || createDefaultRateConfig(mode);
  const sessions = mode === 'staff' ? STAFF_SESSIONS : STUDENT_SESSIONS;
  const allowedDays = new Set(cfg.days || (mode === 'staff' ? ['wed', 'thu', 'sat', 'sun'] : ['sat', 'sun']));
  const activeSessions = sessions.filter((s) => allowedDays.has(SESSION_DAY_MAP[s.key]));

  const yrPrefix = `${Number(activeYear) || 2027}-`;
  const rows = (rowsForEntity || []).filter((r) => String(r.week_sunday || '').startsWith(yrPrefix));

  let scoreSum = 0;
  let denom = 0;

  for (const row of rows) {
    for (const s of activeSessions) {
      const st = row[s.key];
      if (!st || st === 'no_meeting') continue;
      if (st === 'present') {
        scoreSum += 1;
        denom += 1;
      } else if (st === 'late') {
        if (cfg.lateScore === 'exclude') continue;
        scoreSum += Number(cfg.lateScore);
        denom += 1;
      } else if (st === 'absent') {
        const prefix = s.key.replace('_status', '');
        const rawReason =
          mode === 'staff'
            ? row[`${prefix}_detail`]?.absent_reason
            : row[`${prefix}_absent_reason`];
        const reasonKey = rawReason && rawReason.trim() ? rawReason.trim() : '미입력';
        const val = cfg.absentScores?.[reasonKey] ?? 0;
        if (val === 'exclude') continue;
        scoreSum += Number(val);
        denom += 1;
      }
    }
  }

  const attendancePct = denom > 0 ? Math.round((scoreSum / denom) * 100) : null;

  const result = {
    attendancePct,
    attendanceScore: scoreSum,
    attendanceDenom: denom,
    attendanceText: attendancePct === null ? '-' : `${attendancePct}%`,
  };

  if (mode === 'staff') {
    let lpSum = 0;
    let lpDenom = 0;
    for (const r of rows) {
      if (r.lesson_plan_status === 'written') { lpSum += 1; lpDenom += 1; }
      else if (r.lesson_plan_status === 'missing') { lpDenom += 1; }
      else if (r.lesson_plan_status === 'excused' || r.lesson_plan_status === 'no_lesson') { /* exclude */ }
      else if (r.lesson_plan_done === true) { lpSum += 1; lpDenom += 1; }
      else if (r.lesson_plan_done === false) { lpDenom += 1; }
    }
    const lpPct = lpDenom > 0 ? Math.round((lpSum / lpDenom) * 100) : null;
    result.lessonPlanPct = lpPct;
    result.lessonPlanText = lpPct === null ? '-' : `${lpPct}%`;
  } else {
    let cbSum = 0;
    let cbDenom = 0;
    const broughtScore = Number(cfg.chambitBroughtScore || 0);
    for (const r of rows) {
      if (!r.chambit) continue;
      cbDenom += 1;
      if (r.chambit === 'written') cbSum += 1;
      else if (r.chambit === 'brought') cbSum += broughtScore;
    }
    const cbPct = cbDenom > 0 ? Math.round((cbSum / cbDenom) * 100) : null;
    result.chambitPct = cbPct;
    result.chambitText = cbPct === null ? '-' : `${cbPct}%`;

    const elapsedDays = getElapsedDaysInYear(activeYear);
    const readDates = new Set(
      (bibleRecords || [])
        .filter((b) => b.is_read && String(b.read_date || '').startsWith(yrPrefix))
        .map((b) => b.read_date),
    );
    const biblePct = elapsedDays > 0 ? Math.min(100, Math.round((readDates.size / elapsedDays) * 100)) : null;
    result.biblePct = biblePct;
    result.bibleText = biblePct === null ? '-' : `${biblePct}%`;
    result.bibleReadDays = readDates.size;
    result.bibleElapsedDays = elapsedDays;
  }

  return result;
}
