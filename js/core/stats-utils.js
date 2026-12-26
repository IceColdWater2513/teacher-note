// 학생/교사 출석부 & 성경읽기표 통계 및 2주 연속 결석 경고 계산 모듈
import { addDays, getTodayStr } from './date-utils.js';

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
