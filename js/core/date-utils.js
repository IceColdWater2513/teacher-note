// KST(UTC+9) 기준 날짜/주차/나이/묵상순번 유틸리티

export function getKstNow() {
  const now = new Date();
  return new Date(now.getTime() + 9 * 60 * 60 * 1000);
}

export function getTodayStr() {
  return getKstNow().toISOString().slice(0, 10);
}

export function parseYmd(ymd) {
  const [y, m, d] = String(ymd).split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

export function formatYmd(utcDate) {
  return utcDate.toISOString().slice(0, 10);
}

export function addDays(ymd, days) {
  const d = parseYmd(ymd);
  d.setUTCDate(d.getUTCDate() + days);
  return formatYmd(d);
}

// 주어진 날짜가 속한 주의 주일(일요일) 날짜 반환
// (월~토는 다가오는 주일, 일요일은 당일 -> 주간 단위: 월~일 기준)
export function getWeekSundayForDate(ymd) {
  const d = parseYmd(ymd);
  const dow = d.getUTCDay(); // 0=일, 1=월 ... 6=토
  const diff = dow === 0 ? 0 : 7 - dow;
  d.setUTCDate(d.getUTCDate() + diff);
  return formatYmd(d);
}

export function getCurrentWeekSunday() {
  return getWeekSundayForDate(getTodayStr());
}

// 2027년 전체 주일 목록 (2027-01-03 ~ 2027-12-26)
export function getSundays2027() {
  const list = [];
  let cur = '2027-01-03';
  while (cur <= '2027-12-31') {
    list.push(cur);
    cur = addDays(cur, 7);
  }
  return list;
}

// 출석부 입력 대상 전체 주일 (2026-12-27 + 2027년 전체 주일)
export function getAttendanceSundays() {
  return ['2026-12-27', ...getSundays2027()];
}

// 2027년 시작부터 '이번 주 주일'까지
export function getElapsedSundays2027(includeCurrent = true) {
  const currentSun = getCurrentWeekSunday();
  const all = getSundays2027();
  if (includeCurrent) {
    return all.filter((s) => s <= currentSun);
  }
  return all.filter((s) => s < currentSun);
}

// 출석부 경과 주일 (2026-12-27부터 '이번 주 주일'까지 — 미입력 경고 및 '경과·기록 주차' 기준)
export function getElapsedAttendanceSundays(includeCurrent = true) {
  const currentSun = getCurrentWeekSunday();
  const all = getAttendanceSundays();
  if (includeCurrent) {
    return all.filter((s) => s <= currentSun);
  }
  return all.filter((s) => s < currentSun);
}

// 생년월일 기준 "연나이(만나이)" 자동 계산 (예: "27세(만 25세)")
export function formatAgePair(birthDateStr) {
  if (!birthDateStr || !/^\d{4}-\d{2}-\d{2}$/.test(birthDateStr)) return '-';
  const today = getKstNow();
  const cy = today.getUTCFullYear();
  const cm = today.getUTCMonth() + 1;
  const cd = today.getUTCDate();
  const [by, bm, bd] = birthDateStr.split('-').map(Number);

  const yearAge = cy - by;
  const hadBirthday = cm > bm || (cm === bm && cd >= bd);
  const manAge = hadBirthday ? yearAge : yearAge - 1;
  return `${yearAge}세(만 ${manAge}세)`;
}

// 묵상순번 자동 로테이션 계산 (특정 주 수동 교체 우선 적용)
export function getMeditationTurnForWeek(weekSunday, config, overridesMap) {
  const override = overridesMap?.get(weekSunday);
  const startSun = config?.start_sunday || '2027-01-03';
  const brothers = Array.isArray(config?.brother_order) ? config.brother_order : [];
  const sisters = Array.isArray(config?.sister_order) ? config.sister_order : [];

  const diffDays = Math.round(
    (parseYmd(weekSunday).getTime() - parseYmd(startSun).getTime()) / 86400000,
  );
  const weekIdx = Math.floor(diffDays / 7);

  const pick = (arr) => {
    if (!arr.length) return null;
    const idx = ((weekIdx % arr.length) + arr.length) % arr.length;
    return arr[idx];
  };

  return {
    weekSunday,
    brotherId: override?.brother_member_id || pick(brothers),
    sisterId: override?.sister_member_id || pick(sisters),
    isOverridden: Boolean(override),
  };
}

export function formatShortKoDate(ymd) {
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-');
  return `${y}.${m}.${d}`;
}
