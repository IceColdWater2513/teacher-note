import { state, getMemberName } from '../core/state.js';
import {
  addDays,
  getCurrentWeekSunday,
  getElapsedSundays2027,
  getSundays2027,
  getTodayStr,
} from '../core/date-utils.js';
import {
  STAFF_SESSIONS,
  STUDENT_SESSIONS,
  computeEntityAttendanceStats,
  computeSimpleRates,
  createDefaultRateConfig,
  fmtStat,
  isRateConfigDefault,
  isStaffWeekComplete,
  isStudentWeekComplete,
} from '../core/stats-utils.js';
import { openRateConfigModal, renderSimpleRateBarHtml } from './rate-filter-modal.js';
import {
  bulkClearStaffAttendanceWeek,
  bulkClearStudentAttendanceWeek,
  bulkSetStaffDuesForYear,
  bulkSetStaffLessonPlanNoLesson,
  bulkSetStaffNoMeeting,
  bulkSetStaffPresent,
  bulkSetStudentNoMeeting,
  bulkSetStudentPresent,
  clearStaffAttendanceWeek,
  clearStudentAttendanceWeek,
  deleteBuddyPair,
  loadAllBibleReading,
  loadAllStaffAttendance,
  loadAllStudentAttendance,
  loadBuddyPairs,
  loadStaffDuesForYear,
  loadStaffFines,
  saveBuddyPair,
  saveChambitMeetingDay,
  toggleFinePaid,
  toggleStaffDues,
  upsertStaffAttendanceAndSyncFines,
  upsertStudentAttendance,
} from '../services/db-service.js';
import { invalidateUnreadBadgeCache } from './notifications-panel.js';
import {
  adminBadgeHtml,
  closeModal,
  escapeHtml,
  isAdmin,
  openModal,
  showToast,
} from './components.js';
import { openMemberOrderModal } from './teachers-view.js';

const ABSENT_REASONS = ['무단', '병결', '가족일정', '전도', '교회일정', '직장'];
const STAFF_ABSENT_REASONS = [...ABSENT_REASONS, '휴가'];
const STATUS_OPTIONS = [
  { v: 'present', l: '출석', cls: 'active' },
  { v: 'late', l: '지각', cls: 'active-late' },
  { v: 'absent', l: '결석', cls: 'active-absent' },
  { v: 'no_meeting', l: '모임없음', cls: 'active-muted' },
];
const CHAMBIT_OPTIONS = [
  { v: 'none', l: '없음' },
  { v: 'brought', l: '가지고는 왔음' },
  { v: 'written', l: '작성했음' },
];
const LESSON_PLAN_OPTIONS = [
  { v: 'written', l: '작성(O)', cls: 'active' },
  { v: 'missing', l: '미작성(X)', cls: 'active-absent' },
  { v: 'excused', l: '사유 미작성(O)', cls: 'active-late' },
  { v: 'no_lesson', l: '공과 미운영(O)', cls: 'active-muted' },
];

const STUDENT_STAT_DAYS = [
  { key: 'sat', label: '토' },
  { key: 'sun', label: '일' },
];
const STAFF_STAT_DAYS = [
  { key: 'wed', label: '수' },
  { key: 'thu', label: '목' },
  { key: 'sat', label: '토' },
  { key: 'sun', label: '일' },
];
const SESSION_DAY_MAP = {
  wed_status: 'wed',
  thu_status: 'thu',
  sat_status: 'sat',
  sat_prayer_status: 'sat',
  sat_fellowship_status: 'sat',
  sun_am_status: 'sun',
  sun_pm_status: 'sun',
};

const CHAMBIT_DAY_OPTIONS = [
  { key: 'mon', label: '월', full: '월요 참빛모임', offset: -6 },
  { key: 'tue', label: '화', full: '화요 참빛모임', offset: -5 },
  { key: 'thu', label: '목', full: '목요 참빛모임', offset: -3 },
  { key: 'fri', label: '금', full: '금요 참빛모임', offset: -2 },
];
const CHAMBIT_DAY_BY_KEY = Object.fromEntries(CHAMBIT_DAY_OPTIONS.map((d) => [d.key, d]));

function getChambitDayInfo(weekSunday) {
  const key = (state.chambitMeetingDays && state.chambitMeetingDays[weekSunday]) || 'thu';
  return CHAMBIT_DAY_BY_KEY[key] || CHAMBIT_DAY_BY_KEY.thu;
}

function getStaffSessionLabel(weekSunday, sessionObj) {
  if (!sessionObj) return '';
  if (sessionObj.key === 'thu_status' || sessionObj.key === 'thu') {
    return getChambitDayInfo(weekSunday).full;
  }
  return sessionObj.label;
}

function getSessionDateStr(weekSunday, sessionKey) {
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

function fmtSessionDateTag(weekSunday, sessionKey) {
  const ymd = getSessionDateStr(weekSunday, sessionKey);
  if (!ymd) return '';
  return ` (${ymd.slice(5).replace('-', '/')})`;
}

function resolveLessonPlanStatus(rec) {
  if (!rec) return '';
  if (rec.lesson_plan_status) return rec.lesson_plan_status;
  if (rec.lesson_plan_done === true) return 'written';
  if (rec.lesson_plan_done === false) return 'missing';
  return '';
}

export async function renderAttendanceView(container, params) {
  const sundays = getSundays2027();
  const defaultWeek = sundays.includes(getCurrentWeekSunday())
    ? getCurrentWeekSunday()
    : sundays[0];

  const myClass =
    state.activeMember?.class_name ||
    state.membersById.get(state.activeMember?.id)?.class_name ||
    '';

  let mode = params.get('mode') === 'staff' && isAdmin() ? 'staff' : 'student';
  let subMode = params.get('sub') || 'check'; // check | stats | finance(staff)
  let selectedWeek = params.get('week') && sundays.includes(params.get('week'))
    ? params.get('week')
    : defaultWeek;
  let selectedClass = params.get('class') || myClass || 'ALL';
  let selectedYear = String(state.activeYear || 2027);
  const stuStatDays = new Set(STUDENT_STAT_DAYS.map((d) => d.key));
  const staffStatDays = new Set(STAFF_STAT_DAYS.map((d) => d.key));
  let stuRateConfig = createDefaultRateConfig('student');
  let staffRateConfig = createDefaultRateConfig('staff');

  container.innerHTML = `<div class="card"><p class="card-desc">출석부 데이터를 불러오는 중...</p></div>`;

  const [stuAttAll, bibleAll, staffAttAll, buddyPairs, finesAll] = await Promise.all([
    loadAllStudentAttendance(),
    loadAllBibleReading().catch(() => []),
    isAdmin() ? loadAllStaffAttendance() : Promise.resolve([]),
    isAdmin() ? loadBuddyPairs() : Promise.resolve([]),
    isAdmin() ? loadStaffFines() : Promise.resolve([]),
  ]);

  const bibleByStudent = new Map();
  for (const b of bibleAll) {
    if (!bibleByStudent.has(b.student_id)) bibleByStudent.set(b.student_id, []);
    bibleByStudent.get(b.student_id).push(b);
  }

  let duesYearList = isAdmin() ? await loadStaffDuesForYear(selectedYear) : [];

  // 즉시 자동 저장 큐 & 메모 디바운스 플러시 추적 (탭 전환 전 저장 완료 보장)
  const pendingSaves = new Set();
  const pendingFlushers = new Set();

  const flushPendingSaves = async () => {
    const flushers = [...pendingFlushers];
    for (const fn of flushers) {
      try { fn(); } catch { /* ignore */ }
    }
    if (pendingSaves.size > 0) {
      await Promise.allSettled([...pendingSaves]);
    }
  };

  const trackSave = (promise) => {
    invalidateUnreadBadgeCache();
    pendingSaves.add(promise);
    promise.finally(() => pendingSaves.delete(promise));
    return promise;
  };

  // 상단 메뉴 클릭 등 라우트 이탈 시에도 미저장 메모 디바운스를 즉시 플러시
  state.beforeRouteLeave = () => {
    flushPendingSaves();
  };

  const reloadAll = async () => {
    invalidateUnreadBadgeCache();
    await flushPendingSaves();
    const [a1, a2, bp, fn, dy] = await Promise.all([
      loadAllStudentAttendance(),
      isAdmin() ? loadAllStaffAttendance() : Promise.resolve([]),
      isAdmin() ? loadBuddyPairs() : Promise.resolve([]),
      isAdmin() ? loadStaffFines() : Promise.resolve([]),
      isAdmin() ? loadStaffDuesForYear(selectedYear) : Promise.resolve([]),
    ]);
    stuAttAll.length = 0; stuAttAll.push(...a1);
    staffAttAll.length = 0; staffAttAll.push(...a2);
    buddyPairs.length = 0; buddyPairs.push(...bp);
    finesAll.length = 0; finesAll.push(...fn);
    duesYearList = dy;
    render();
  };

  const reloadFinesAndStats = async () => {
    await flushPendingSaves();
    const [a1, a2, bp, fn] = await Promise.all([
      loadAllStudentAttendance(),
      isAdmin() ? loadAllStaffAttendance() : Promise.resolve([]),
      isAdmin() ? loadBuddyPairs() : Promise.resolve([]),
      isAdmin() ? loadStaffFines() : Promise.resolve([]),
    ]);
    stuAttAll.length = 0; stuAttAll.push(...a1);
    staffAttAll.length = 0; staffAttAll.push(...a2);
    buddyPairs.length = 0; buddyPairs.push(...bp);
    finesAll.length = 0; finesAll.push(...fn);
    render();
  };

  const render = () => {
    pendingFlushers.clear();
    const classes = [...new Set(state.students.map((s) => s.class_name).filter(Boolean))].sort((a, b) => {
      if (a === myClass) return -1;
      if (b === myClass) return 1;
      return a.localeCompare(b, 'ko');
    });
    const elapsedSundays = getElapsedSundays2027(false);

    const activeYrPrefix = `${state.activeYear || 2027}-`;

    // 학생 출석 맵 & 통계 계산 (현재 기준 연도 한정)
    const stuByStudent = new Map();
    const stuWeekMap = new Map();
    for (const r of stuAttAll) {
      if (String(r.week_sunday || '').startsWith(activeYrPrefix)) {
        if (!stuByStudent.has(r.student_id)) stuByStudent.set(r.student_id, []);
        stuByStudent.get(r.student_id).push(r);
      }
      stuWeekMap.set(`${r.student_id}_${r.week_sunday}`, r);
    }

    // 임원용 교사 출석 맵 (현재 기준 연도 한정)
    const staffByMember = new Map();
    const staffWeekMap = new Map();
    for (const r of staffAttAll) {
      if (String(r.week_sunday || '').startsWith(activeYrPrefix)) {
        if (!staffByMember.has(r.member_id)) staffByMember.set(r.member_id, []);
        staffByMember.get(r.member_id).push(r);
      }
      staffWeekMap.set(`${r.member_id}_${r.week_sunday}`, r);
    }

    const renderWarningBannerHtml = () => {
      const myMissing = [];
      if (myClass && elapsedSundays.length > 0) {
        const myStudents = state.students.filter((s) => s.class_name === myClass);
        for (const sun of elapsedSundays) {
          const incompleteNames = myStudents
            .filter((st) => !isStudentWeekComplete(stuWeekMap.get(`${st.id}_${sun}`)))
            .map((st) => st.name);
          if (incompleteNames.length > 0) {
            myMissing.push({ week: sun, names: incompleteNames });
          }
        }
      }
      const staffMissing = [];
      if (isAdmin() && elapsedSundays.length > 0) {
        for (const sun of elapsedSundays) {
          const inc = state.members
            .filter((m) => !isStaffWeekComplete(staffWeekMap.get(`${m.id}_${sun}`)))
            .map((m) => m.display_name);
          if (inc.length > 0) staffMissing.push({ week: sun, names: inc });
        }
      }

      if (mode === 'student' && myMissing.length > 0) {
        return `<div class="alert alert-warning">
          <strong>[${escapeHtml(myClass)}] 출석부 미완료 경고</strong><br>
          이번 주 및 지난 주 중 미완료 입력이 ${myMissing.length}주 있습니다. (출결 3개 + 참빛 + 헌금 + 암송 모두 입력 필요)
          <div class="row-gap" style="margin-top:6px;">
            ${myMissing
              .slice(-6)
              .map(
                (m) =>
                  `<button type="button" class="btn btn-secondary btn-sm" data-jump-week="${m.week}">${m.week} (${m.names.length}명)</button>`,
              )
              .join('')}
          </div>
        </div>`;
      }
      if (mode === 'staff' && isAdmin() && staffMissing.length > 0) {
        return `<div class="alert alert-warning">
          <strong>${adminBadgeHtml()} 교사 출석부 미완료 경고</strong><br>
          이번 주 및 지난 주 중 미완료 교사 출석이 ${staffMissing.length}주 있습니다. (6개 모임 + 분반지도안 여부 모두 입력 필요)
          <div class="row-gap" style="margin-top:6px;">
            ${staffMissing
              .slice(-6)
              .map(
                (m) =>
                  `<button type="button" class="btn btn-secondary btn-sm" data-jump-week="${m.week}">${m.week} (${m.names.length}명)</button>`,
              )
              .join('')}
          </div>
        </div>`;
      }
      return '';
    };

    const refreshWarningAndProgress = () => {
      const warnMount = container.querySelector('#att-warning-mount');
      if (warnMount) {
        warnMount.innerHTML = renderWarningBannerHtml();
        warnMount.querySelectorAll('[data-jump-week]').forEach((b) => {
          b.addEventListener('click', async () => {
            b.disabled = true;
            selectedWeek = b.dataset.jumpWeek;
            subMode = 'check';
            if (mode === 'student' && myClass) selectedClass = myClass;
            await flushPendingSaves();
            render();
          });
        });
      }
      // 전체 분반 조회 시 분반 헤더 '입력완료 N / M명' 실시간 동기화
      container.querySelectorAll('[data-class-progress]').forEach((el) => {
        const cls = el.dataset.classProgress;
        const grp = state.students.filter((s) => (s.class_name || '') === cls);
        const doneCnt = grp.filter((st) =>
          isStudentWeekComplete(stuWeekMap.get(`${st.id}_${selectedWeek}`)),
        ).length;
        el.textContent = `입력완료 ${doneCnt} / ${grp.length}명`;
      });
    };

    container.innerHTML = `
      ${
        isAdmin()
          ? `<div class="subtabs">
               <button type="button" class="subtab-btn ${mode === 'student' ? 'active' : ''}" data-mode="student">학생 출석부</button>
               <button type="button" class="subtab-btn ${mode === 'staff' ? 'active' : ''}" data-mode="staff">교사 출석부 ${adminBadgeHtml('임원')}</button>
             </div>`
          : ''
      }

      <div id="att-warning-mount"></div>

      <div class="subtabs">
        <button type="button" class="subtab-btn ${subMode === 'check' ? 'active' : ''}" data-sub="check">출결 입력</button>
        <button type="button" class="subtab-btn ${subMode === 'stats' ? 'active' : ''}" data-sub="stats">통계 · 표</button>
        ${
          mode === 'staff' && isAdmin()
            ? `<button type="button" class="subtab-btn ${subMode === 'finance' ? 'active' : ''}" data-sub="finance">회비·벌금·짝꿍 ${adminBadgeHtml('임원')}</button>`
            : ''
        }
      </div>

      <div id="att-body"></div>
    `;

    refreshWarningAndProgress();

    container.querySelectorAll('[data-mode]').forEach((b) => {
      b.addEventListener('click', async () => {
        b.disabled = true;
        mode = b.dataset.mode;
        if (mode === 'student' && subMode === 'finance') subMode = 'check';
        await reloadFinesAndStats();
      });
    });

    container.querySelectorAll('[data-sub]').forEach((b) => {
      b.addEventListener('click', async () => {
        b.disabled = true;
        subMode = b.dataset.sub;
        await reloadFinesAndStats();
      });
    });

    const bodyEl = container.querySelector('#att-body');
    if (mode === 'student') {
      if (subMode === 'check') {
        renderStudentCheck(bodyEl, {
          sundays,
          classes,
          selectedWeek,
          selectedClass,
          stuWeekMap,
          stuByStudent,
          stuAttAll,
          trackSave,
          pendingFlushers,
          onProgressChange: refreshWarningAndProgress,
          onChangeWeek: async (w) => { selectedWeek = w; await flushPendingSaves(); render(); },
          onChangeClass: async (c) => { selectedClass = c; await flushPendingSaves(); render(); },
          onReload: reloadAll,
        });
      } else {
        renderStudentStats(bodyEl, {
          classes,
          selectedClass,
          stuStatDays,
          stuRateConfig,
          bibleByStudent,
          stuByStudent,
          stuAttAll,
          stuWeekMap,
          onChangeClass: (c) => { selectedClass = c; render(); },
          onToggleDay: (dayKey, checked) => {
            if (!checked && stuStatDays.size <= 1) {
              showToast('최소 1개 요일은 선택해야 합니다.', 'info');
              render();
              return;
            }
            if (checked) stuStatDays.add(dayKey);
            else stuStatDays.delete(dayKey);
            stuRateConfig = { ...stuRateConfig, days: [...stuStatDays] };
            render();
          },
          onApplyRateConfig: (nextCfg) => {
            stuRateConfig = nextCfg;
            stuStatDays.clear();
            for (const d of nextCfg.days) stuStatDays.add(d);
            render();
          },
        });
      }
    } else if (isAdmin()) {
      if (subMode === 'check') {
        renderStaffCheck(bodyEl, {
          sundays,
          selectedWeek,
          staffWeekMap,
          staffByMember,
          staffAttAll,
          buddyPairs,
          trackSave,
          pendingFlushers,
          onProgressChange: refreshWarningAndProgress,
          onChangeWeek: async (w) => { selectedWeek = w; await flushPendingSaves(); render(); },
          onReload: reloadAll,
        });
      } else if (subMode === 'stats') {
        renderStaffStats(bodyEl, {
          staffStatDays,
          staffRateConfig,
          staffByMember,
          staffAttAll,
          staffWeekMap,
          onToggleDay: (dayKey, checked) => {
            if (!checked && staffStatDays.size <= 1) {
              showToast('최소 1개 요일은 선택해야 합니다.', 'info');
              render();
              return;
            }
            if (checked) staffStatDays.add(dayKey);
            else staffStatDays.delete(dayKey);
            staffRateConfig = { ...staffRateConfig, days: [...staffStatDays] };
            render();
          },
          onApplyRateConfig: (nextCfg) => {
            staffRateConfig = nextCfg;
            staffStatDays.clear();
            for (const d of nextCfg.days) staffStatDays.add(d);
            render();
          },
        });
      } else {
        renderStaffFinance(bodyEl, {
          selectedYear,
          duesYearList,
          finesAll,
          buddyPairs,
          onChangeYear: async (yr) => {
            selectedYear = yr;
            duesYearList = await loadStaffDuesForYear(selectedYear);
            render();
          },
          onReload: reloadAll,
        });
      }
    }
  };

  render();
}

function renderStudentCheck(bodyEl, ctx) {
  const { sundays, classes, selectedWeek, selectedClass, stuWeekMap, stuByStudent, stuAttAll } = ctx;
  const students = state.students.filter(
    (s) => selectedClass === 'ALL' || s.class_name === selectedClass,
  );

  bodyEl.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <label for="stu-week-sel" style="font-size:0.82rem;font-weight:700;">주차(주일)</label>
        <select id="stu-week-sel">
          ${sundays.map((s) => `<option value="${s}" ${s === selectedWeek ? 'selected' : ''}>${s} 주일</option>`).join('')}
        </select>

        <label for="stu-class-sel" style="font-size:0.82rem;font-weight:700;">분반</label>
        <select id="stu-class-sel">
          <option value="ALL" ${selectedClass === 'ALL' ? 'selected' : ''}>전체 분반</option>
          ${classes.map((c) => `<option value="${escapeHtml(c)}" ${selectedClass === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
        </select>

        <button type="button" class="btn btn-danger btn-sm" id="btn-stu-bulk-clear">${selectedClass === 'ALL' ? `해당 날짜 전체 체크해제 (${students.length}명)` : `${escapeHtml(selectedClass)} 전체 체크해제 (${students.length}명)`}</button>
      </div>
      <div class="toolbar" style="margin-top:6px;">
        <label for="stu-bulk-nm-target" style="font-size:0.8rem;font-weight:700;">일괄 적용:</label>
        <select id="stu-bulk-nm-target">
          <option value="ALL">전체(3개 모임 모두)</option>
          <option value="sat_status">토요교제${fmtSessionDateTag(selectedWeek, 'sat_status')}만</option>
          <option value="sun_am_status">공과(주일오전)만</option>
          <option value="sun_pm_status">묵상교제(주일오후)만</option>
        </select>
        <button type="button" class="btn btn-sm" id="btn-stu-bulk-present">${selectedClass === 'ALL' ? `전원 출석(O)` : `${escapeHtml(selectedClass)} 전원 출석(O)`}</button>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-stu-bulk-nm">선택 모임 '모임없음'</button>
      </div>
      <details class="help-fold help-block-wrap">
        <summary>? 도움말</summary>
        <div class="help-fold-body">버튼 클릭 즉시 자동 저장됩니다. 이미 선택된 버튼을 다시 누르면 체크가 해제(미입력)됩니다. (주일 ${selectedWeek} 기준)</div>
      </details>
    </div>

    <div id="stu-att-list">
      ${(() => {
        const renderCard = (st) => {
          const rec = stuWeekMap.get(`${st.id}_${selectedWeek}`) || {
            student_id: st.id,
            week_sunday: selectedWeek,
          };
          const complete = isStudentWeekComplete(rec);
          const stats = computeEntityAttendanceStats(
            stuByStudent.get(st.id) || [],
            STUDENT_SESSIONS,
            'student',
          );

          const settled = Boolean(rec.talent_settled);
          const disAttr = settled ? 'disabled' : '';
          const sessionBlock = (prefix, label) => {
            const stVal = rec[`${prefix}_status`] || '';
            const lateMemo = rec[`${prefix}_late_memo`] || '';
            const absReason = rec[`${prefix}_absent_reason`] || '';
            const absMemo = rec[`${prefix}_absent_memo`] || '';
            return `
              <div class="att-box" data-prefix="${prefix}">
                <div class="att-box-label">${label}</div>
                <div class="seg-group">
                  ${STATUS_OPTIONS.map(
                    (o) =>
                      `<button type="button" class="seg-btn ${stVal === o.v ? o.cls : ''}" data-field="${prefix}_status" data-val="${o.v}" ${disAttr}>${o.l}</button>`,
                  ).join('')}
                </div>
                <div class="att-sub-input" data-sub-late="${prefix}" ${stVal === 'late' ? '' : 'hidden'}>
                  <input type="text" data-input="${prefix}_late_memo" placeholder="지각 시간 메모 (예: 10분 지각)" value="${escapeHtml(lateMemo)}" ${disAttr}>
                </div>
                <div class="att-sub-input" data-sub-absent="${prefix}" ${stVal === 'absent' ? '' : 'hidden'}>
                  <select data-input="${prefix}_absent_reason" ${disAttr}>
                    <option value="">결석 사유 선택</option>
                    ${ABSENT_REASONS.map(
                      (r) => `<option value="${r}" ${absReason === r ? 'selected' : ''}>${r}</option>`,
                    ).join('')}
                  </select>
                  <input type="text" data-input="${prefix}_absent_memo" placeholder="구체적인 결석 사유 메모" value="${escapeHtml(absMemo)}" ${disAttr}>
                </div>
              </div>
            `;
          };

          return `
            <div class="att-row-card ${complete ? '' : 'incomplete'}" data-student-id="${st.id}" data-settled="${settled ? '1' : '0'}">
              <div class="row-between">
                <div class="row-gap">
                  <strong>${escapeHtml(st.name)}</strong>
                  <span class="badge">${escapeHtml(st.grade)} · ${escapeHtml(st.class_name)}</span>
                  ${st.gender ? `<span class="badge">${escapeHtml(st.gender)}</span>` : ''}
                  ${complete ? `<span class="badge badge-success" data-complete-badge>입력완료</span>` : `<span class="badge badge-warning" data-complete-badge>미완료</span>`}
                  ${settled ? `<span class="badge">달란트 정산완료(수정 잠금)</span>` : ''}
                  ${stats.hasAbsentWarning ? `<span class="badge badge-danger">경고(${stats.fullAbsentStreak}주 연속 결석)</span>` : ''}
                </div>
                <div class="row-gap">
                  <span class="meta-line" data-save-status style="font-size:0.75rem;"></span>
                  <button type="button" class="btn btn-secondary btn-xs" data-clear-stu="${st.id}" ${settled ? 'disabled title="달란트 정산 완료 주차는 해제할 수 없습니다"' : ''}>전체 체크해제</button>
                </div>
              </div>

              <div class="att-session-grid">
                ${sessionBlock('sat', `토요교제${fmtSessionDateTag(selectedWeek, 'sat')}`)}
                ${sessionBlock('sun_am', '공과 (주일 오전)')}
                ${sessionBlock('sun_pm', '묵상교제 (주일 오후)')}
              </div>

              <div class="att-session-grid">
                <div class="att-box">
                  <div class="att-box-label">참빛</div>
                  <div class="seg-group">
                    ${CHAMBIT_OPTIONS.map(
                      (c) =>
                        `<button type="button" class="seg-btn ${rec.chambit === c.v ? 'active' : ''}" data-field="chambit" data-val="${c.v}" ${disAttr}>${c.l}</button>`,
                    ).join('')}
                  </div>
                </div>
                <div class="att-box">
                  <div class="att-box-label">헌금</div>
                  <div class="seg-group">
                    <button type="button" class="seg-btn ${rec.offering === true ? 'active' : ''}" data-field="offering" data-val="true" ${disAttr}>O</button>
                    <button type="button" class="seg-btn ${rec.offering === false ? 'active-absent' : ''}" data-field="offering" data-val="false" ${disAttr}>X</button>
                  </div>
                </div>
                <div class="att-box">
                  <div class="att-box-label">암송</div>
                  <div class="seg-group">
                    <button type="button" class="seg-btn ${rec.memory_verse === true ? 'active' : ''}" data-field="memory_verse" data-val="true" ${disAttr}>O</button>
                    <button type="button" class="seg-btn ${rec.memory_verse === false ? 'active-absent' : ''}" data-field="memory_verse" data-val="false" ${disAttr}>X</button>
                  </div>
                </div>
              </div>
            </div>
          `;
        };

        if (selectedClass !== 'ALL') {
          return students.map(renderCard).join('');
        }

        // 전체 분반 조회 시 분반별 헤더 바 구분
        const classOrder = [...new Set([...classes, ...students.map((s) => s.class_name)])];
        return classOrder
          .map((cls) => {
            const grp = students.filter((s) => s.class_name === cls);
            if (grp.length === 0) return '';
            const doneCnt = grp.filter((st) =>
              isStudentWeekComplete(stuWeekMap.get(`${st.id}_${selectedWeek}`)),
            ).length;
            return `
              <div class="class-group-header">
                <span>${escapeHtml(cls || '미배정')} (${grp.length}명)</span>
                <span data-class-progress="${escapeHtml(cls || '')}">입력완료 ${doneCnt} / ${grp.length}명</span>
              </div>
              ${grp.map(renderCard).join('')}
            `;
          })
          .join('');
      })()}
    </div>
  `;

  bodyEl.querySelector('#stu-week-sel')?.addEventListener('change', (e) => ctx.onChangeWeek(e.target.value));
  bodyEl.querySelector('#stu-class-sel')?.addEventListener('change', (e) => ctx.onChangeClass(e.target.value));

  bodyEl.querySelector('#btn-stu-bulk-present')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const selVal = bodyEl.querySelector('#stu-bulk-nm-target')?.value || 'ALL';
    const labelMap = {
      ALL: '전체 3개 모임(토요교제·공과·묵상교제)',
      sat_status: '토요교제',
      sun_am_status: '공과(주일오전)',
      sun_pm_status: '묵상교제(주일오후)',
    };
    const keys = selVal === 'ALL' ? null : [selVal];
    const scopeLabel = selectedClass === 'ALL' ? `전체 학생(${students.length}명)` : `${selectedClass} 학생(${students.length}명)`;
    if (!window.confirm(`${selectedWeek} 주일의 ${scopeLabel} [${labelMap[selVal]}] 항목을 일괄 '출석(O)'으로 체크할까요?`)) return;
    btn.disabled = true;
    try {
      const res = await bulkSetStudentPresent(students.map((s) => s.id), selectedWeek, keys);
      const skipMsg = res?.skippedSettledCount ? ` (정산완료 ${res.skippedSettledCount}명 제외)` : '';
      showToast(`${selectedWeek} ${scopeLabel} [${labelMap[selVal]}] 전원 출석(O) 완료${skipMsg}`, 'success');
      await ctx.onReload();
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
    }
  });

  bodyEl.querySelector('#btn-stu-bulk-nm')?.addEventListener('click', async () => {
    const selVal = bodyEl.querySelector('#stu-bulk-nm-target')?.value || 'ALL';
    const labelMap = {
      ALL: '전체 3개 모임(토요교제·공과·묵상교제)',
      sat_status: '토요교제',
      sun_am_status: '공과(주일오전)',
      sun_pm_status: '묵상교제(주일오후)',
    };
    const keys = selVal === 'ALL' ? null : [selVal];
    const ok1 = window.confirm(
      `[주의] ${selectedWeek} 주일의 모든 학생(${state.students.length}명) [${labelMap[selVal]}] 항목을 '모임없음'으로 일괄 설정할까요?\n\n'모임없음'은 통계에서 제외되며 해당 항목의 기존 값을 덮어씁니다.`,
    );
    if (!ok1) return;
    if (selVal === 'ALL') {
      const ok2 = window.confirm('정말로 전체 학생의 3개 모임을 일괄 모임없음 처리하시겠습니까? (2차 확인)');
      if (!ok2) return;
    }
    try {
      const res = await bulkSetStudentNoMeeting(state.students.map((s) => s.id), selectedWeek, keys);
      const skipMsg = res?.skippedSettledCount ? ` (정산완료 ${res.skippedSettledCount}명 제외)` : '';
      showToast(`${selectedWeek} [${labelMap[selVal]}] '모임없음' 처리 완료${skipMsg}`, 'success');
      await ctx.onReload();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  bodyEl.querySelector('#btn-stu-bulk-clear')?.addEventListener('click', async () => {
    const scopeLabel =
      selectedClass === 'ALL'
        ? `전체 학생(${students.length}명)`
        : `${selectedClass} 학생(${students.length}명)`;
    const targetIds = selectedClass === 'ALL' ? null : students.map((s) => s.id);
    const ok1 = window.confirm(
      `[주의] ${selectedWeek} 주일의 ${scopeLabel} 출결 체크(출석·참빛·헌금·암송·메모)를 전체 해제(미입력)할까요?`,
    );
    if (!ok1) return;
    const ok2 = window.confirm(`정말로 ${scopeLabel} 체크를 해제하시겠습니까? (2차 확인)`);
    if (!ok2) return;
    try {
      await bulkClearStudentAttendanceWeek(selectedWeek, targetIds);
      showToast(`${selectedWeek} ${scopeLabel} 체크가 해제되었습니다.`, 'info');
      await ctx.onReload();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // 카드별 즉시 자동 저장 (버튼 재클릭 시 체크 해제, 직렬 큐로 경합 방지)
  bodyEl.querySelectorAll('.att-row-card').forEach((card) => {
    const sid = card.dataset.studentId;
    const draft = {
      ...(stuWeekMap.get(`${sid}_${selectedWeek}`) || {}),
      student_id: sid,
      week_sunday: selectedWeek,
    };
    const statusEl = card.querySelector('[data-save-status]');
    let saveQueue = Promise.resolve();
    let memoTimer = null;
    let statusHideTimer = null;

    const setStatusText = (text, autoClearMs = 0) => {
      if (!statusEl) return;
      if (statusHideTimer) {
        window.clearTimeout(statusHideTimer);
        statusHideTimer = null;
      }
      statusEl.textContent = text;
      if (autoClearMs > 0) {
        statusHideTimer = window.setTimeout(() => {
          if (statusEl.textContent === text) statusEl.textContent = '';
        }, autoClearMs);
      }
    };

    const syncCardBadge = (row) => {
      const done = isStudentWeekComplete(row);
      card.classList.toggle('incomplete', !done);
      const badge = card.querySelector('[data-complete-badge]');
      if (badge) {
        badge.className = done ? 'badge badge-success' : 'badge badge-warning';
        badge.textContent = done ? '입력완료' : '미완료';
      }
    };

    const enqueuePersist = () => {
      setStatusText('저장중...');
      saveQueue = saveQueue
        .catch(() => undefined)
        .then(async () => {
          for (const prefix of ['sat', 'sun_am', 'sun_pm']) {
            const stVal = draft[`${prefix}_status`];
            draft[`${prefix}_late_memo`] =
              stVal === 'late' ? (card.querySelector(`[data-input="${prefix}_late_memo"]`)?.value.trim() || '') : '';
            draft[`${prefix}_absent_reason`] =
              stVal === 'absent' ? (card.querySelector(`[data-input="${prefix}_absent_reason"]`)?.value || '') : '';
            draft[`${prefix}_absent_memo`] =
              stVal === 'absent' ? (card.querySelector(`[data-input="${prefix}_absent_memo"]`)?.value.trim() || '') : '';
          }

          const saved = await upsertStudentAttendance({
            student_id: sid,
            week_sunday: selectedWeek,
            sat_status: draft.sat_status || null,
            sat_late_memo: draft.sat_late_memo,
            sat_absent_reason: draft.sat_absent_reason,
            sat_absent_memo: draft.sat_absent_memo,
            sun_am_status: draft.sun_am_status || null,
            sun_am_late_memo: draft.sun_am_late_memo,
            sun_am_absent_reason: draft.sun_am_absent_reason,
            sun_am_absent_memo: draft.sun_am_absent_memo,
            sun_pm_status: draft.sun_pm_status || null,
            sun_pm_late_memo: draft.sun_pm_late_memo,
            sun_pm_absent_reason: draft.sun_pm_absent_reason,
            sun_pm_absent_memo: draft.sun_pm_absent_memo,
            chambit: draft.chambit || null,
            offering: typeof draft.offering === 'boolean' ? draft.offering : null,
            memory_verse: typeof draft.memory_verse === 'boolean' ? draft.memory_verse : null,
          });

          stuWeekMap.set(`${sid}_${selectedWeek}`, saved);
          const idx = stuAttAll.findIndex((r) => r.student_id === sid && r.week_sunday === selectedWeek);
          if (idx >= 0) stuAttAll[idx] = saved;
          else stuAttAll.push(saved);
          syncCardBadge(saved);
          ctx.onProgressChange?.();
          setStatusText('저장됨', 1600);
        })
        .catch((err) => {
          setStatusText('저장실패');
          showToast(err.message, 'error');
        });
      return ctx.trackSave ? ctx.trackSave(saveQueue) : saveQueue;
    };

    const scheduleMemoSave = () => {
      if (memoTimer) window.clearTimeout(memoTimer);
      setStatusText('입력중...');
      memoTimer = window.setTimeout(() => {
        memoTimer = null;
        enqueuePersist();
      }, 500);
    };

    if (ctx.pendingFlushers) {
      ctx.pendingFlushers.add(() => {
        if (memoTimer) {
          window.clearTimeout(memoTimer);
          memoTimer = null;
          enqueuePersist();
        }
      });
    }

    card.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const field = btn.dataset.field;
        const rawVal = btn.dataset.val;
        const isBool = field === 'offering' || field === 'memory_verse';
        const nextVal = isBool ? rawVal === 'true' : rawVal;
        const isSame = draft[field] === nextVal;
        const finalVal = isSame ? null : nextVal;
        draft[field] = finalVal;

        const group = btn.closest('.seg-group');
        group.querySelectorAll('.seg-btn').forEach((b) => (b.className = 'seg-btn'));
        if (finalVal !== null) {
          if (rawVal === 'absent' || rawVal === 'false') btn.classList.add('active-absent');
          else if (rawVal === 'late') btn.classList.add('active-late');
          else if (rawVal === 'no_meeting') btn.classList.add('active-muted');
          else btn.classList.add('active');
        }

        if (field.endsWith('_status')) {
          const prefix = field.replace('_status', '');
          const lateBox = card.querySelector(`[data-sub-late="${prefix}"]`);
          const absBox = card.querySelector(`[data-sub-absent="${prefix}"]`);
          if (lateBox) lateBox.hidden = finalVal !== 'late';
          if (absBox) absBox.hidden = finalVal !== 'absent';
          if (finalVal !== 'late') {
            const lm = card.querySelector(`[data-input="${prefix}_late_memo"]`);
            if (lm) lm.value = '';
          }
          if (finalVal !== 'absent') {
            const ar = card.querySelector(`[data-input="${prefix}_absent_reason"]`);
            const am = card.querySelector(`[data-input="${prefix}_absent_memo"]`);
            if (ar) ar.value = '';
            if (am) am.value = '';
          }
        }
        if (memoTimer) {
          window.clearTimeout(memoTimer);
          memoTimer = null;
        }
        enqueuePersist();
      });
    });

    card.querySelectorAll('[data-input]').forEach((inp) => {
      if (inp.tagName === 'SELECT') {
        inp.addEventListener('change', () => enqueuePersist());
      } else {
        inp.addEventListener('input', scheduleMemoSave);
        inp.addEventListener('blur', () => {
          if (memoTimer) {
            window.clearTimeout(memoTimer);
            memoTimer = null;
            enqueuePersist();
          }
        });
      }
    });

    card.querySelector(`[data-clear-stu="${sid}"]`)?.addEventListener('click', async () => {
      if (draft.talent_settled) {
        showToast('달란트 정산이 완료된 주차는 해제할 수 없습니다.', 'error');
        return;
      }
      if (!window.confirm('이 학생의 해당 주차 체크 항목을 모두 해제(미입력)할까요?')) return;
      if (memoTimer) {
        window.clearTimeout(memoTimer);
        memoTimer = null;
      }
      setStatusText('해제중...');
      try {
        await saveQueue.catch(() => undefined);
        await clearStudentAttendanceWeek(sid, selectedWeek);
        draft.sat_status = null;
        draft.sun_am_status = null;
        draft.sun_pm_status = null;
        draft.chambit = null;
        draft.offering = null;
        draft.memory_verse = null;
        card.querySelectorAll('.seg-btn').forEach((b) => (b.className = 'seg-btn'));
        card.querySelectorAll('[data-sub-late], [data-sub-absent]').forEach((el) => (el.hidden = true));
        card.querySelectorAll('[data-input]').forEach((inp) => (inp.value = ''));
        stuWeekMap.delete(`${sid}_${selectedWeek}`);
        const idx = stuAttAll.findIndex((r) => r.student_id === sid && r.week_sunday === selectedWeek);
        if (idx >= 0) stuAttAll.splice(idx, 1);
        syncCardBadge(null);
        ctx.onProgressChange?.();
        setStatusText('해제됨', 1600);
      } catch (err) {
        setStatusText('실패');
        showToast(err.message, 'error');
      }
    });
  });
}

const STUDENT_MATRIX_ITEMS = [
  { key: 'sat_status', short: '토', label: '토요교제', kind: 'attendance' },
  { key: 'sun_am_status', short: '공', label: '공과(주일오전)', kind: 'attendance' },
  { key: 'sun_pm_status', short: '묵', label: '묵상교제(주일오후)', kind: 'attendance' },
  { key: 'chambit', short: '빛', label: '참빛', kind: 'chambit' },
  { key: 'offering', short: '헌', label: '헌금', kind: 'bool' },
  { key: 'memory_verse', short: '암', label: '암송', kind: 'bool' },
];

const STAFF_MATRIX_ITEMS = [
  { key: 'wed_status', short: '수', label: '수요 교사모임', kind: 'attendance' },
  { key: 'thu_status', short: '목', label: '목요 참빛모임', kind: 'attendance' },
  { key: 'sat_prayer_status', short: '기', label: '토요 기도모임', kind: 'attendance' },
  { key: 'sat_fellowship_status', short: '토', label: '토요교제', kind: 'attendance' },
  { key: 'sun_am_status', short: '오전', label: '주일 오전', kind: 'attendance' },
  { key: 'sun_pm_status', short: '오후', label: '주일 오후', kind: 'attendance' },
  { key: 'lesson_plan_status', short: '지도', label: '분반지도안', kind: 'lesson_plan' },
];

function getSymbolInfo(val, kind, rec = null) {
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

function getMatrixWeeks(allRows, rangeKey) {
  const activeYr = state.activeYear || 2027;
  const activePrefix = `${activeYr}-`;
  const allYear = getSundays2027();
  if (rangeKey === 'ALL') return allYear;
  if (rangeKey === 'Q1') return allYear.filter((s) => s.slice(5, 7) <= '03');
  if (rangeKey === 'Q2') return allYear.filter((s) => s.slice(5, 7) >= '04' && s.slice(5, 7) <= '06');
  if (rangeKey === 'Q3') return allYear.filter((s) => s.slice(5, 7) >= '07' && s.slice(5, 7) <= '09');
  if (rangeKey === 'Q4') return allYear.filter((s) => s.slice(5, 7) >= '10');

  // 기본('recent'): 현재 기준 연도의 기록 주일 + 경과 주일 (없으면 첫 4주 표시)
  const set = new Set(getElapsedSundays2027(true));
  for (const r of allRows || []) {
    if (r.week_sunday && String(r.week_sunday).startsWith(activePrefix)) {
      set.add(r.week_sunday);
    }
  }
  const sorted = [...set].sort();
  return sorted.length > 0 ? sorted : allYear.slice(0, 4);
}

function renderMatrixSection(mountEl, { title, isAdminCard, entities, entityLabel, groupByClass, classes, weekMap, allRows, items, stateKeyPrefix }) {
  let rangeKey = 'recent';
  let itemKey = 'ALL';

  const draw = () => {
    const weeks = getMatrixWeeks(allRows, rangeKey);
    const activeItems = itemKey === 'ALL' ? items : items.filter((it) => it.key === itemKey);
    const isMulti = activeItems.length > 1;
    const totalCols = 1 + weeks.length * activeItems.length;

    const activeYr = state.activeYear || 2027;
    const fmtMatrixColDate = (w) =>
      w.startsWith(`${activeYr}-`) ? w.slice(5).replace('-', '/') : w.slice(2).replaceAll('-', '/');

    const headHtml = isMulti
      ? `<tr>
           <th class="sticky-col" rowspan="2">${entityLabel}</th>
           ${weeks.map((w) => `<th colspan="${activeItems.length}">${fmtMatrixColDate(w)}</th>`).join('')}
         </tr>
         <tr>
           ${weeks.map(() => activeItems.map((it) => `<th title="${it.label}">${it.short}</th>`).join('')).join('')}
         </tr>`
      : `<tr>
           <th class="sticky-col">${entityLabel}</th>
           ${weeks.map((w) => `<th>${fmtMatrixColDate(w)}</th>`).join('')}
         </tr>`;

    const renderEntityRow = (ent) => {
      const cells = weeks
        .map((w) => {
          const rec = weekMap.get(`${ent.id}_${w}`);
          return activeItems
            .map((it) => {
              const sym = getSymbolInfo(rec ? rec[it.key] : undefined, it.kind, rec);
              const tipDate = getSessionDateStr(w, it.key) || w;
              let tip = `${tipDate} ${it.label}: ${sym.title}`;
              if (rec && it.kind === 'attendance') {
                const prefix = it.key.replace('_status', '');
                const detail = rec[`${prefix}_detail`];
                const lateMemo = rec[`${prefix}_late_memo`] || detail?.late_memo || '';
                const absReason = rec[`${prefix}_absent_reason`] || detail?.absent_reason || '';
                const absMemo = rec[`${prefix}_absent_memo`] || detail?.absent_memo || '';
                if (rec[it.key] === 'late' && lateMemo) tip += ` (${lateMemo})`;
                if (rec[it.key] === 'absent' && (absReason || absMemo)) {
                  tip += ` (${[absReason, absMemo].filter(Boolean).join(' - ')})`;
                }
              }
              return `<td class="sym-cell ${sym.cls}" title="${escapeHtml(tip)}">${sym.text}</td>`;
            })
            .join('');
        })
        .join('');

      const nameText = entityLabel === '교사'
        ? `${escapeHtml(ent.display_name)}T`
        : `${escapeHtml(ent.name)}${ent.gender ? `(${ent.gender})` : ''}`;
      return `<tr><td class="sticky-col"><strong>${nameText}</strong></td>${cells}</tr>`;
    };

    const classOrder = groupByClass
      ? [...new Set([...classes, ...entities.map((e) => e.class_name || '')])]
      : [];
    const bodyHtml = !groupByClass
      ? entities.map(renderEntityRow).join('')
      : classOrder
          .map((cls) => {
            const grp = entities.filter((e) => (e.class_name || '') === cls);
            if (grp.length === 0) return '';
            return `
              <tr class="class-group-row"><td colspan="${totalCols}">${escapeHtml(cls || '미배정')} (${grp.length}명)</td></tr>
              ${grp.map(renderEntityRow).join('')}
            `;
          })
          .join('');

    mountEl.innerHTML = `
      <section class="card ${isAdminCard ? 'card-admin' : ''}" style="margin-top:12px;">
        <div class="card-header">
          <div class="row-gap">
            ${isAdminCard ? adminBadgeHtml() : ''}
            <h3 class="card-title">${title}</h3>
          </div>
          <div class="row-gap">
            <select id="${stateKeyPrefix}-mat-item">
              <option value="ALL" ${itemKey === 'ALL' ? 'selected' : ''}>전체 항목</option>
              ${items.map((it) => `<option value="${it.key}" ${itemKey === it.key ? 'selected' : ''}>${it.label}</option>`).join('')}
            </select>
            <select id="${stateKeyPrefix}-mat-range">
              <option value="recent" ${rangeKey === 'recent' ? 'selected' : ''}>경과·기록 주차</option>
              <option value="Q1" ${rangeKey === 'Q1' ? 'selected' : ''}>1~3월</option>
              <option value="Q2" ${rangeKey === 'Q2' ? 'selected' : ''}>4~6월</option>
              <option value="Q3" ${rangeKey === 'Q3' ? 'selected' : ''}>7~9월</option>
              <option value="Q4" ${rangeKey === 'Q4' ? 'selected' : ''}>10~12월</option>
              <option value="ALL" ${rangeKey === 'ALL' ? 'selected' : ''}>${activeYr} 전체</option>
            </select>
          </div>
        </div>
        <p class="card-desc" style="margin-bottom:8px;">
          범례: <span class="badge sym-o">O 출석·작성</span> <span class="badge sym-tri">△ 지각·지참</span> <span class="badge sym-x">X 결석·없음</span> <span class="badge sym-nm">- 모임없음</span>
          ${isMulti ? ` · 약칭: ${items.map((it) => `${it.short}=${it.label}`).join(', ')}` : ''}
        </p>
        <div class="table-wrap">
          <table class="data-table matrix-table">
            <thead>${headHtml}</thead>
            <tbody>${bodyHtml}</tbody>
          </table>
        </div>
      </section>
    `;

    mountEl.querySelector(`#${stateKeyPrefix}-mat-item`)?.addEventListener('change', (e) => {
      itemKey = e.target.value;
      draw();
    });
    mountEl.querySelector(`#${stateKeyPrefix}-mat-range`)?.addEventListener('change', (e) => {
      rangeKey = e.target.value;
      draw();
    });
  };

  draw();
}

function renderStudentStats(bodyEl, { classes, selectedClass, stuStatDays, stuRateConfig, bibleByStudent, stuByStudent, stuAttAll, stuWeekMap, onChangeClass, onToggleDay, onApplyRateConfig }) {
  const students = state.students.filter(
    (s) => selectedClass === 'ALL' || s.class_name === selectedClass,
  );
  const stuIdsSet = new Set(students.map((s) => s.id));
  const combinedStuRows = stuAttAll.filter((r) => stuIdsSet.has(r.student_id));
  const combinedBibleRows = [];
  for (const st of students) {
    const arr = bibleByStudent.get(st.id) || [];
    for (const b of arr) combinedBibleRows.push(b);
  }
  const topSimpleRates = (() => {
    const base = computeSimpleRates(combinedStuRows, 'student', stuRateConfig, [], state.activeYear || 2027);
    if (students.length === 0) return base;
    let sumPct = 0;
    let cntPct = 0;
    for (const st of students) {
      const r = computeSimpleRates([], 'student', stuRateConfig, bibleByStudent.get(st.id) || [], state.activeYear || 2027);
      if (r.biblePct !== null) { sumPct += r.biblePct; cntPct += 1; }
    }
    const avgBible = cntPct > 0 ? Math.round(sumPct / cntPct) : null;
    return { ...base, biblePct: avgBible, bibleText: avgBible === null ? '-' : `${avgBible}%` };
  })();
  const activeSessions = STUDENT_SESSIONS.filter((s) => stuStatDays.has(SESSION_DAY_MAP[s.key]));
  const sessionColMeta = [
    { key: 'sat_status', header: '토요교제(출+지)' },
    { key: 'sun_am_status', header: '공과(출+지)' },
    { key: 'sun_pm_status', header: '묵상교제(출+지)' },
  ].filter((c) => stuStatDays.has(SESSION_DAY_MAP[c.key]));
  const totalCols = 10 + sessionColMeta.length;

  const matrixItems = STUDENT_MATRIX_ITEMS.filter((it) => {
    const dk = SESSION_DAY_MAP[it.key];
    return !dk || stuStatDays.has(dk);
  });

  bodyEl.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <label for="stat-class-sel" style="font-size:0.82rem;font-weight:700;">분반 필터</label>
        <select id="stat-class-sel">
          <option value="ALL" ${selectedClass === 'ALL' ? 'selected' : ''}>전체 분반</option>
          ${classes.map((c) => `<option value="${escapeHtml(c)}" ${selectedClass === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
        </select>
      </div>
      <div style="margin-top:8px;">
        ${renderSimpleRateBarHtml({
          mode: 'student',
          rates: topSimpleRates,
          isCustom: !isRateConfigDefault(stuRateConfig, 'student'),
          btnId: 'btn-stu-stats-rate-cfg',
        })}
      </div>
      <div class="toolbar" style="margin-top:6px;">
        <span style="font-size:0.82rem;font-weight:700;">요일 선택</span>
        <div class="row-gap" style="flex-wrap:wrap;">
          ${STUDENT_STAT_DAYS.map(
            (d) =>
              `<label class="tt-day-chk">
                 <input type="checkbox" data-stu-stat-day="${d.key}" ${stuStatDays.has(d.key) ? 'checked' : ''}>
                 <span>${d.label}</span>
               </label>`,
          ).join('')}
        </div>
      </div>
      <div class="help-row" style="margin-top:6px;">
        <span class="meta-line" style="margin:0;">표기: <strong>누적/전체 (연속N) %</strong></span>
        <details class="help-fold help-block-wrap" style="width:auto;margin:0;">
          <summary>? 도움말</summary>
          <div class="help-fold-body">'모임없음'은 통계 분모에서 제외됩니다.</div>
        </details>
      </div>
    </div>

    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>학생</th>
            <th>분반</th>
            <th>경고</th>
            <th>출석</th>
            <th>출석+지각</th>
            <th>지각</th>
            <th>결석</th>
            ${sessionColMeta.map((c) => `<th>${c.header}</th>`).join('')}
            <th>참빛(작성)</th>
            <th>헌금</th>
            <th>암송</th>
          </tr>
        </thead>
        <tbody>
          ${(() => {
            const renderRow = (st) => {
              const s = computeEntityAttendanceStats(
                stuByStudent.get(st.id) || [],
                activeSessions,
                'student',
              );
              return `
                <tr>
                  <td class="name-cell"><strong>${escapeHtml(st.name)}</strong> ${st.gender ? `(${st.gender})` : ''}</td>
                  <td>${escapeHtml(st.class_name)}</td>
                  <td>${s.hasAbsentWarning ? `<span class="badge badge-danger">경고(${s.fullAbsentStreak}주)</span>` : '-'}</td>
                  <td>${fmtStat(s.overall.present)}</td>
                  <td>${fmtStat(s.overall.presentOrLate)}</td>
                  <td>${fmtStat(s.overall.late)}</td>
                  <td>${fmtStat(s.overall.absent)}</td>
                  ${sessionColMeta.map((c) => `<td>${fmtStat(s.bySession[c.key]?.presentOrLate)}</td>`).join('')}
                  <td>${fmtStat(s.extras.chambitWritten)}</td>
                  <td>${fmtStat(s.extras.offering)}</td>
                  <td>${fmtStat(s.extras.memoryVerse)}</td>
                </tr>
              `;
            };

            if (selectedClass !== 'ALL') {
              return students.map(renderRow).join('');
            }
            return classes
              .map((cls) => {
                const grp = students.filter((s) => s.class_name === cls);
                if (grp.length === 0) return '';
                return `
                  <tr class="class-group-row"><td colspan="${totalCols}">${escapeHtml(cls)} (${grp.length}명)</td></tr>
                  ${grp.map(renderRow).join('')}
                `;
              })
              .join('');
          })()}
        </tbody>
      </table>
    </div>
    <div id="stu-matrix-mount"></div>
  `;

  bodyEl.querySelector('#stat-class-sel')?.addEventListener('change', (e) => onChangeClass(e.target.value));
  bodyEl.querySelector('#btn-stu-stats-rate-cfg')?.addEventListener('click', () => {
    openRateConfigModal({
      mode: 'student',
      config: stuRateConfig,
      onApply: onApplyRateConfig,
    });
  });
  bodyEl.querySelectorAll('[data-stu-stat-day]').forEach((chk) => {
    chk.addEventListener('change', () => onToggleDay(chk.dataset.stuStatDay, chk.checked));
  });
  renderMatrixSection(bodyEl.querySelector('#stu-matrix-mount'), {
    title: '날짜별 · 항목별 출석표 (O / △ / X)',
    isAdminCard: false,
    entities: students,
    entityLabel: '학생',
    groupByClass: selectedClass === 'ALL',
    classes,
    weekMap: stuWeekMap,
    allRows: stuAttAll,
    items: matrixItems,
    stateKeyPrefix: 'stu',
  });
}

function renderStaffCheck(bodyEl, ctx) {
  const { sundays, selectedWeek, staffWeekMap, staffByMember, staffAttAll, buddyPairs } = ctx;
  const chambitDay = getChambitDayInfo(selectedWeek);
  const chambitDateStr = addDays(selectedWeek, chambitDay.offset).slice(5).replace('-', '/');

  bodyEl.innerHTML = `
    <div class="card card-admin">
      <div class="toolbar">
        ${adminBadgeHtml()}
        <label for="staff-week-sel" style="font-size:0.82rem;font-weight:700;">주차(주일)</label>
        <select id="staff-week-sel">
          ${sundays.map((s) => `<option value="${s}" ${s === selectedWeek ? 'selected' : ''}>${s} 주일</option>`).join('')}
        </select>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-staff-order">교사 순서 변경</button>
        <button type="button" class="btn btn-danger btn-sm" id="btn-staff-bulk-clear">해당 날짜 전체 체크해제</button>
      </div>
      <div class="toolbar" style="margin-top:6px;">
        <span style="font-size:0.8rem;font-weight:700;">참빛모임 요일:</span>
        <div class="seg-group" style="display:inline-flex;">
          ${CHAMBIT_DAY_OPTIONS.map(
            (d) =>
              `<button type="button" class="seg-btn ${chambitDay.key === d.key ? 'active' : ''}" data-chambit-day="${d.key}">${d.label}</button>`,
          ).join('')}
        </div>
        <span class="meta-line">${chambitDay.full} (${chambitDateStr})</span>
      </div>
      <div class="toolbar" style="margin-top:6px;">
        <label for="staff-bulk-nm-target" style="font-size:0.8rem;font-weight:700;">일괄 적용:</label>
        <select id="staff-bulk-nm-target">
          <option value="ALL">전체(6개 모임 모두)</option>
          ${STAFF_SESSIONS.map((s) => `<option value="${s.key}">${getStaffSessionLabel(selectedWeek, s)}${fmtSessionDateTag(selectedWeek, s.key)}만</option>`).join('')}
        </select>
        <button type="button" class="btn btn-sm" id="btn-staff-bulk-present">전원 출석(O)</button>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-staff-bulk-nm">선택 모임 '모임없음'</button>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-staff-bulk-nolesson">전체 교사 '공과 미운영(O)'</button>
      </div>
      <details class="help-fold help-block-wrap">
        <summary>? 도움말</summary>
        <div class="help-fold-body">버튼 클릭 즉시 자동 저장 · 재클릭 시 체크 해제됩니다. 주일 오전 <strong>지각 + 지각비O</strong> 선택 시 본인·짝꿍 각 5,000원이 자동 반영됩니다.</div>
      </details>
    </div>

    <div>
      ${state.members
        .map((m) => {
          const rec = staffWeekMap.get(`${m.id}_${selectedWeek}`) || {
            member_id: m.id,
            week_sunday: selectedWeek,
          };
          const complete = isStaffWeekComplete(rec);
          const stats = computeEntityAttendanceStats(
            staffByMember.get(m.id) || [],
            STAFF_SESSIONS,
            'staff',
          );

          const renderSession = (s) => {
            const prefix = s.key.replace('_status', '');
            const stVal = rec[s.key] || '';
            const detail = rec[`${prefix}_detail`] || {};
            const isSunAm = prefix === 'sun_am';
            const lateFeeOn = isSunAm ? Boolean(rec.sun_am_late_fee) : Boolean(detail.late_fee);

            return `
              <div class="att-box">
                <div class="att-box-label">${getStaffSessionLabel(selectedWeek, s)}${fmtSessionDateTag(selectedWeek, s.key)}</div>
                <div class="seg-group">
                  ${STATUS_OPTIONS.map(
                    (o) =>
                      `<button type="button" class="seg-btn ${stVal === o.v ? o.cls : ''}" data-field="${s.key}" data-val="${o.v}">${o.l}</button>`,
                  ).join('')}
                </div>
                <div class="att-sub-input" data-sub-late="${prefix}" ${stVal === 'late' ? '' : 'hidden'}>
                  <div class="seg-group">
                    <button type="button" class="seg-btn ${lateFeeOn ? 'active-late' : ''}" data-late-fee="${prefix}" data-val="true">지각비O</button>
                    <button type="button" class="seg-btn ${!lateFeeOn ? 'active' : ''}" data-late-fee="${prefix}" data-val="false">지각비X</button>
                  </div>
                  <input type="text" data-input="${prefix}_late_memo" placeholder="지각 시간 메모" value="${escapeHtml(detail.late_memo || '')}">
                </div>
                <div class="att-sub-input" data-sub-absent="${prefix}" ${stVal === 'absent' ? '' : 'hidden'}>
                  <select data-input="${prefix}_absent_reason">
                    <option value="">결석 사유 선택</option>
                    ${STAFF_ABSENT_REASONS.map(
                      (r) => `<option value="${r}" ${detail.absent_reason === r ? 'selected' : ''}>${r}</option>`,
                    ).join('')}
                  </select>
                  <input type="text" data-input="${prefix}_absent_memo" placeholder="구체적 사유 메모" value="${escapeHtml(detail.absent_memo || '')}">
                </div>
              </div>
            `;
          };

          return `
            <div class="att-row-card card-admin ${complete ? '' : 'incomplete'}" data-member-id="${m.id}">
              <div class="row-between">
                <div class="row-gap">
                  <strong>${escapeHtml(m.display_name)}T</strong>
                  ${m.position ? `<span class="badge">${escapeHtml(m.position)}</span>` : ''}
                  ${m.class_name ? `<span class="badge">${escapeHtml(m.class_name)}</span>` : ''}
                  ${!m.position && !m.class_name ? `<span class="badge">${m.role_hint === 'admin' ? '임원' : '교사'}</span>` : ''}
                  ${complete ? `<span class="badge badge-success" data-complete-badge>입력완료</span>` : `<span class="badge badge-warning" data-complete-badge>미완료</span>`}
                  ${stats.hasAbsentWarning ? `<span class="badge badge-danger">경고(${stats.fullAbsentStreak}주 연속 결석)</span>` : ''}
                </div>
                <div class="row-gap">
                  <span class="meta-line" data-save-status style="font-size:0.75rem;"></span>
                  <button type="button" class="btn btn-secondary btn-xs" data-clear-staff="${m.id}">전체 체크해제</button>
                </div>
              </div>

              <div class="att-session-grid">
                ${STAFF_SESSIONS.map(renderSession).join('')}
              </div>

              <div class="att-session-grid">
                <div class="att-box">
                  <div class="att-box-label">그 주 분반지도안 작성여부</div>
                  <div class="seg-group">
                    ${(() => {
                      const lpSt = resolveLessonPlanStatus(rec);
                      return LESSON_PLAN_OPTIONS.map(
                        (o) =>
                          `<button type="button" class="seg-btn ${lpSt === o.v ? o.cls : ''}" data-lp-status="${o.v}">${o.l}</button>`,
                      ).join('');
                    })()}
                  </div>
                  ${(() => {
                    const lpSt = resolveLessonPlanStatus(rec);
                    const showMemo = lpSt === 'missing' || lpSt === 'excused';
                    const ph = lpSt === 'excused' ? '사유 입력 (예: 휴가, 병결 등)' : '미작성 메모 (선택)';
                    return `
                      <div class="att-sub-input" data-sub-lp-memo ${showMemo ? '' : 'hidden'}>
                        <input type="text" data-input="lesson_plan_memo" placeholder="${ph}" value="${escapeHtml(rec.lesson_plan_memo || '')}">
                      </div>
                    `;
                  })()}
                </div>
                <div class="att-box">
                  <div class="att-box-label">주일 오전 분반지도안 발표 실패 (벌금 2,000원)</div>
                  <div class="seg-group">
                    <button type="button" class="seg-btn ${rec.lesson_plan_fail ? 'active-absent' : ''}" data-bool="lesson_plan_fail" data-val="true">실패 (+2,000원)</button>
                    <button type="button" class="seg-btn ${!rec.lesson_plan_fail ? 'active' : ''}" data-bool="lesson_plan_fail" data-val="false">해당없음</button>
                  </div>
                </div>
                <div class="att-box">
                  <div class="att-box-label">주일 오전 암송 발표 실패 (벌금 2,000원)</div>
                  <div class="seg-group">
                    <button type="button" class="seg-btn ${rec.memory_verse_fail ? 'active-absent' : ''}" data-bool="memory_verse_fail" data-val="true">실패 (+2,000원)</button>
                    <button type="button" class="seg-btn ${!rec.memory_verse_fail ? 'active' : ''}" data-bool="memory_verse_fail" data-val="false">해당없음</button>
                  </div>
                </div>
              </div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;

  bodyEl.querySelector('#staff-week-sel')?.addEventListener('change', (e) => ctx.onChangeWeek(e.target.value));

  bodyEl.querySelector('#btn-staff-bulk-present')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const selVal = bodyEl.querySelector('#staff-bulk-nm-target')?.value || 'ALL';
    const sessionObj = STAFF_SESSIONS.find((s) => s.key === selVal);
    const label = selVal === 'ALL' ? '전체 6개 모임' : sessionObj?.label || selVal;
    const keys = selVal === 'ALL' ? null : [selVal];
    if (!window.confirm(`${selectedWeek} 주일의 모든 교사(${state.members.length}명) [${label}] 항목을 일괄 '출석(O)'으로 체크할까요?`)) return;
    btn.disabled = true;
    try {
      await bulkSetStaffPresent(state.members.map((m) => m.id), selectedWeek, keys);
      showToast(`${selectedWeek} 교사 [${label}] 전원 출석(O) 완료`, 'success');
      await ctx.onReload();
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
    }
  });

  bodyEl.querySelector('#btn-staff-order')?.addEventListener('click', () => {
    openMemberOrderModal(() => ctx.onReload());
  });

  bodyEl.querySelectorAll('[data-chambit-day]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const nextDay = btn.dataset.chambitDay;
      if (nextDay === chambitDay.key) return;
      bodyEl.querySelectorAll('[data-chambit-day]').forEach((b) => (b.disabled = true));
      try {
        await saveChambitMeetingDay(selectedWeek, nextDay);
        const info = CHAMBIT_DAY_BY_KEY[nextDay];
        showToast(`${selectedWeek} 주간 참빛모임이 '${info.full}'로 변경되었습니다.`, 'success');
        renderStaffCheck(bodyEl, ctx);
      } catch (err) {
        showToast(err.message || '요일 변경 실패', 'error');
        bodyEl.querySelectorAll('[data-chambit-day]').forEach((b) => (b.disabled = false));
      }
    });
  });

  bodyEl.querySelector('#btn-staff-bulk-nm')?.addEventListener('click', async () => {
    const selVal = bodyEl.querySelector('#staff-bulk-nm-target')?.value || 'ALL';
    const sessionObj = STAFF_SESSIONS.find((s) => s.key === selVal);
    const label = selVal === 'ALL' ? '전체 6개 모임' : sessionObj?.label || selVal;
    const keys = selVal === 'ALL' ? null : [selVal];
    if (!window.confirm(`[주의] ${selectedWeek} 주일의 모든 교사(${state.members.length}명) [${label}] 항목을 '모임없음'으로 일괄 설정할까요?`)) return;
    if (selVal === 'ALL' && !window.confirm('정말로 전체 교사 6개 모임을 일괄 모임없음 처리하시겠습니까? (2차 확인)')) return;
    try {
      await bulkSetStaffNoMeeting(state.members.map((m) => m.id), selectedWeek, keys);
      showToast(`${selectedWeek} 교사 [${label}] '모임없음' 처리 완료`, 'success');
      await ctx.onReload();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  bodyEl.querySelector('#btn-staff-bulk-nolesson')?.addEventListener('click', async () => {
    if (!window.confirm(`${selectedWeek} 주일의 모든 교사(${state.members.length}명) 분반지도안을 '공과 미운영(O)'으로 일괄 설정할까요?`)) return;
    try {
      await bulkSetStaffLessonPlanNoLesson(state.members.map((m) => m.id), selectedWeek);
      showToast(`${selectedWeek} 전체 교사 '공과 미운영(O)' 처리 완료`, 'success');
      await ctx.onReload();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  bodyEl.querySelector('#btn-staff-bulk-clear')?.addEventListener('click', async () => {
    if (!window.confirm(`[주의] ${selectedWeek} 주일의 모든 교사 출결·분반지도안·미납 지각비/벌금을 전체 해제(미입력)할까요?`)) return;
    if (!window.confirm('정말로 해당 날짜 전체 교사 체크를 해제하시겠습니까? (2차 확인)')) return;
    try {
      await bulkClearStaffAttendanceWeek(selectedWeek);
      showToast(`${selectedWeek} 전체 교사 체크가 해제되었습니다.`, 'info');
      await ctx.onReload();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // 교사 출석부 즉시 자동 저장 (버튼 재클릭 시 체크 해제, 직렬 큐로 경합 방지)
  bodyEl.querySelectorAll('.att-row-card[data-member-id]').forEach((card) => {
    const mid = card.dataset.memberId;
    const base = staffWeekMap.get(`${mid}_${selectedWeek}`) || {};
    const draft = {
      member_id: mid,
      week_sunday: selectedWeek,
      wed_status: base.wed_status || null,
      wed_detail: { ...(base.wed_detail || {}) },
      thu_status: base.thu_status || null,
      thu_detail: { ...(base.thu_detail || {}) },
      sat_prayer_status: base.sat_prayer_status || null,
      sat_prayer_detail: { ...(base.sat_prayer_detail || {}) },
      sat_fellowship_status: base.sat_fellowship_status || null,
      sat_fellowship_detail: { ...(base.sat_fellowship_detail || {}) },
      sun_am_status: base.sun_am_status || null,
      sun_am_late_fee: Boolean(base.sun_am_late_fee),
      sun_am_detail: { ...(base.sun_am_detail || {}) },
      sun_pm_status: base.sun_pm_status || null,
      sun_pm_detail: { ...(base.sun_pm_detail || {}) },
      lesson_plan_status: resolveLessonPlanStatus(base) || null,
      lesson_plan_done: typeof base.lesson_plan_done === 'boolean' ? base.lesson_plan_done : null,
      lesson_plan_memo: base.lesson_plan_memo || '',
      lesson_plan_fail: Boolean(base.lesson_plan_fail),
      memory_verse_fail: Boolean(base.memory_verse_fail),
    };
    const statusEl = card.querySelector('[data-save-status]');
    let saveQueue = Promise.resolve();
    let memoTimer = null;
    let statusHideTimer = null;

    const setStatusText = (text, autoClearMs = 0) => {
      if (!statusEl) return;
      if (statusHideTimer) {
        window.clearTimeout(statusHideTimer);
        statusHideTimer = null;
      }
      statusEl.textContent = text;
      if (autoClearMs > 0) {
        statusHideTimer = window.setTimeout(() => {
          if (statusEl.textContent === text) statusEl.textContent = '';
        }, autoClearMs);
      }
    };

    const syncCardBadge = (row) => {
      const done = isStaffWeekComplete(row);
      card.classList.toggle('incomplete', !done);
      const badge = card.querySelector('[data-complete-badge]');
      if (badge) {
        badge.className = done ? 'badge badge-success' : 'badge badge-warning';
        badge.textContent = done ? '입력완료' : '미완료';
      }
    };

    const enqueuePersist = () => {
      setStatusText('저장중...');
      saveQueue = saveQueue
        .catch(() => undefined)
        .then(async () => {
          for (const s of STAFF_SESSIONS) {
            const p = s.key.replace('_status', '');
            const stVal = draft[s.key];
            if (p === 'sun_am' && stVal !== 'late') draft.sun_am_late_fee = false;
            draft[`${p}_detail`] = {
              late_fee: stVal === 'late' ? Boolean(draft[`${p}_detail`]?.late_fee) : false,
              late_memo: stVal === 'late' ? (card.querySelector(`[data-input="${p}_late_memo"]`)?.value.trim() || '') : '',
              absent_reason: stVal === 'absent' ? (card.querySelector(`[data-input="${p}_absent_reason"]`)?.value || '') : '',
              absent_memo: stVal === 'absent' ? (card.querySelector(`[data-input="${p}_absent_memo"]`)?.value.trim() || '') : '',
            };
          }
          const lpSt = draft.lesson_plan_status;
          draft.lesson_plan_done = lpSt ? lpSt !== 'missing' : null;
          draft.lesson_plan_memo =
            lpSt === 'missing' || lpSt === 'excused'
              ? (card.querySelector('[data-input="lesson_plan_memo"]')?.value.trim() || '')
              : '';
          const saved = await upsertStaffAttendanceAndSyncFines(draft, buddyPairs);
          staffWeekMap.set(`${mid}_${selectedWeek}`, saved);
          const idx = staffAttAll.findIndex((r) => r.member_id === mid && r.week_sunday === selectedWeek);
          if (idx >= 0) staffAttAll[idx] = saved;
          else staffAttAll.push(saved);
          syncCardBadge(saved);
          ctx.onProgressChange?.();
          setStatusText('저장됨', 1600);
        })
        .catch((err) => {
          setStatusText('저장실패');
          showToast(err.message, 'error');
        });
      return ctx.trackSave ? ctx.trackSave(saveQueue) : saveQueue;
    };

    const scheduleMemoSave = () => {
      if (memoTimer) window.clearTimeout(memoTimer);
      setStatusText('입력중...');
      memoTimer = window.setTimeout(() => {
        memoTimer = null;
        enqueuePersist();
      }, 500);
    };

    if (ctx.pendingFlushers) {
      ctx.pendingFlushers.add(() => {
        if (memoTimer) {
          window.clearTimeout(memoTimer);
          memoTimer = null;
          enqueuePersist();
        }
      });
    }

    card.querySelectorAll('[data-field]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const field = btn.dataset.field;
        const val = btn.dataset.val;
        const finalVal = draft[field] === val ? null : val;
        draft[field] = finalVal;
        const prefix = field.replace('_status', '');
        if (finalVal !== 'late') {
          if (prefix === 'sun_am') draft.sun_am_late_fee = false;
          else draft[`${prefix}_detail`].late_fee = false;
          const lm = card.querySelector(`[data-input="${prefix}_late_memo"]`);
          if (lm) lm.value = '';
          const lateGrp = card.querySelector(`[data-sub-late="${prefix}"] .seg-group`);
          if (lateGrp) {
            lateGrp.querySelectorAll('[data-late-fee]').forEach((lb) => {
              lb.className = lb.dataset.val === 'false' ? 'seg-btn active' : 'seg-btn';
            });
          }
        }
        if (finalVal !== 'absent') {
          const ar = card.querySelector(`[data-input="${prefix}_absent_reason"]`);
          const am = card.querySelector(`[data-input="${prefix}_absent_memo"]`);
          if (ar) ar.value = '';
          if (am) am.value = '';
        }
        const grp = btn.closest('.seg-group');
        grp.querySelectorAll('.seg-btn').forEach((b) => (b.className = 'seg-btn'));
        if (finalVal !== null) {
          if (finalVal === 'absent') btn.classList.add('active-absent');
          else if (finalVal === 'late') btn.classList.add('active-late');
          else if (finalVal === 'no_meeting') btn.classList.add('active-muted');
          else btn.classList.add('active');
        }

        card.querySelector(`[data-sub-late="${prefix}"]`).hidden = finalVal !== 'late';
        card.querySelector(`[data-sub-absent="${prefix}"]`).hidden = finalVal !== 'absent';
        if (memoTimer) {
          window.clearTimeout(memoTimer);
          memoTimer = null;
        }
        enqueuePersist();
      });
    });

    card.querySelectorAll('[data-late-fee]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const prefix = btn.dataset.lateFee;
        const on = btn.dataset.val === 'true';
        if (prefix === 'sun_am') draft.sun_am_late_fee = on;
        else draft[`${prefix}_detail`].late_fee = on;
        const grp = btn.closest('.seg-group');
        grp.querySelectorAll('.seg-btn').forEach((b) => (b.className = 'seg-btn'));
        btn.classList.add(on ? 'active-late' : 'active');
        enqueuePersist();
      });
    });

    card.querySelectorAll('[data-lp-status]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const clicked = btn.dataset.lpStatus;
        const st = draft.lesson_plan_status === clicked ? null : clicked;
        draft.lesson_plan_status = st;
        draft.lesson_plan_done = st ? st !== 'missing' : null;
        const grp = btn.closest('.seg-group');
        grp.querySelectorAll('.seg-btn').forEach((b) => (b.className = 'seg-btn'));
        if (st !== null) {
          const opt = LESSON_PLAN_OPTIONS.find((o) => o.v === st);
          btn.classList.add(opt?.cls || 'active');
        }

        const memoWrap = card.querySelector('[data-sub-lp-memo]');
        const memoInp = card.querySelector('[data-input="lesson_plan_memo"]');
        const showMemo = st === 'missing' || st === 'excused';
        if (memoWrap) memoWrap.hidden = !showMemo;
        if (memoInp) {
          memoInp.placeholder = st === 'excused' ? '사유 입력 (예: 휴가, 병결 등)' : '미작성 메모 (선택)';
          if (!showMemo) memoInp.value = '';
        }
        if (memoTimer) {
          window.clearTimeout(memoTimer);
          memoTimer = null;
        }
        enqueuePersist();
      });
    });

    card.querySelectorAll('[data-bool]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.bool;
        const val = btn.dataset.val === 'true';
        const finalVal = val && draft[key] === true ? false : val;
        draft[key] = finalVal;
        const grp = btn.closest('.seg-group');
        grp.querySelectorAll('.seg-btn').forEach((b) => {
          const bVal = b.dataset.val === 'true';
          b.className = 'seg-btn';
          if (bVal === finalVal) {
            b.classList.add(finalVal ? 'active-absent' : 'active');
          }
        });
        enqueuePersist();
      });
    });

    card.querySelectorAll('[data-input]').forEach((inp) => {
      if (inp.tagName === 'SELECT') {
        inp.addEventListener('change', () => enqueuePersist());
      } else {
        inp.addEventListener('input', scheduleMemoSave);
        inp.addEventListener('blur', () => {
          if (memoTimer) {
            window.clearTimeout(memoTimer);
            memoTimer = null;
            enqueuePersist();
          }
        });
      }
    });

    card.querySelector(`[data-clear-staff="${mid}"]`)?.addEventListener('click', async () => {
      if (!window.confirm('이 교사의 해당 주차 출결·분반지도안·미납 지각비/벌금을 모두 해제(미입력)할까요?')) return;
      if (memoTimer) {
        window.clearTimeout(memoTimer);
        memoTimer = null;
      }
      setStatusText('해제중...');
      try {
        await saveQueue.catch(() => undefined);
        await clearStaffAttendanceWeek(mid, selectedWeek);
        for (const s of STAFF_SESSIONS) {
          draft[s.key] = null;
          draft[`${s.key.replace('_status', '')}_detail`] = {};
        }
        draft.sun_am_late_fee = false;
        draft.lesson_plan_status = null;
        draft.lesson_plan_done = null;
        draft.lesson_plan_memo = '';
        draft.lesson_plan_fail = false;
        draft.memory_verse_fail = false;

        card.querySelectorAll('.seg-btn').forEach((b) => (b.className = 'seg-btn'));
        card.querySelectorAll('[data-bool][data-val="false"]').forEach((b) => b.classList.add('active'));
        card.querySelectorAll('[data-sub-late], [data-sub-absent], [data-sub-lp-memo]').forEach((el) => (el.hidden = true));
        card.querySelectorAll('[data-input]').forEach((inp) => (inp.value = ''));
        staffWeekMap.delete(`${mid}_${selectedWeek}`);
        const idx = staffAttAll.findIndex((r) => r.member_id === mid && r.week_sunday === selectedWeek);
        if (idx >= 0) staffAttAll.splice(idx, 1);
        syncCardBadge(null);
        ctx.onProgressChange?.();
        setStatusText('해제됨', 1600);
      } catch (err) {
        setStatusText('실패');
        showToast(err.message, 'error');
      }
    });
  });
}

function renderStaffStats(bodyEl, { staffStatDays, staffRateConfig, staffByMember, staffAttAll, staffWeekMap, onToggleDay, onApplyRateConfig }) {
  const activeSessions = STAFF_SESSIONS.filter((s) => staffStatDays.has(SESSION_DAY_MAP[s.key]));
  const topSimpleRates = computeSimpleRates(staffAttAll, 'staff', staffRateConfig, [], state.activeYear || 2027);
  const sessionColMeta = [
    { key: 'wed_status', header: '수요' },
    { key: 'thu_status', header: '목요참빛' },
    { key: 'sat_prayer_status', header: '토요기도' },
    { key: 'sat_fellowship_status', header: '토요교제' },
    { key: 'sun_am_status', header: '주일오전' },
    { key: 'sun_pm_status', header: '주일오후' },
  ].filter((c) => staffStatDays.has(SESSION_DAY_MAP[c.key]));

  const matrixItems = STAFF_MATRIX_ITEMS.filter((it) => {
    const dk = SESSION_DAY_MAP[it.key];
    return !dk || staffStatDays.has(dk);
  });

  bodyEl.innerHTML = `
    <div class="card card-admin">
      <div class="row-gap">
        ${adminBadgeHtml()}
        <span class="card-desc">교사 전체 출석 통계 · <strong>누적/전체 (연속N) %</strong></span>
        <details class="help-fold help-block-wrap" style="width:auto;margin:0;">
          <summary>? 도움말</summary>
          <div class="help-fold-body">분반지도안은 <strong>작성(O)·미작성(X)</strong>만 집계(사유 미작성·공과 미운영은 총 개수에서 제외)됩니다.<br>목요 참빛모임을 다른 요일(월·화·금)에 진행한 주간도 <strong>'목'</strong> 통계에 포함됩니다.</div>
        </details>
      </div>
      <div style="margin-top:8px;">
        ${renderSimpleRateBarHtml({
          mode: 'staff',
          rates: topSimpleRates,
          isCustom: !isRateConfigDefault(staffRateConfig, 'staff'),
          btnId: 'btn-staff-stats-rate-cfg',
        })}
      </div>
      <div class="toolbar" style="margin-top:8px;">
        <span style="font-size:0.82rem;font-weight:700;">요일 선택</span>
        <div class="row-gap" style="flex-wrap:wrap;">
          ${STAFF_STAT_DAYS.map(
            (d) =>
              `<label class="tt-day-chk">
                 <input type="checkbox" data-staff-stat-day="${d.key}" ${staffStatDays.has(d.key) ? 'checked' : ''}>
                 <span>${d.label}</span>
               </label>`,
          ).join('')}
        </div>
      </div>
    </div>
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>교사</th>
            <th>경고</th>
            <th>출석</th>
            <th>출석+지각</th>
            <th>지각</th>
            <th>결석</th>
            ${sessionColMeta.map((c) => `<th>${c.header}</th>`).join('')}
            <th>분반지도안</th>
          </tr>
        </thead>
        <tbody>
          ${state.members
            .map((m) => {
              const s = computeEntityAttendanceStats(
                staffByMember.get(m.id) || [],
                activeSessions,
                'staff',
              );
              return `
                <tr>
                  <td class="name-cell"><strong>${escapeHtml(m.display_name)}T</strong></td>
                  <td>${s.hasAbsentWarning ? `<span class="badge badge-danger">경고(${s.fullAbsentStreak}주)</span>` : '-'}</td>
                  <td>${fmtStat(s.overall.present)}</td>
                  <td>${fmtStat(s.overall.presentOrLate)}</td>
                  <td>${fmtStat(s.overall.late)}</td>
                  <td>${fmtStat(s.overall.absent)}</td>
                  ${sessionColMeta.map((c) => `<td>${fmtStat(s.bySession[c.key]?.presentOrLate)}</td>`).join('')}
                  <td>${fmtStat(s.extras.lessonPlan)}</td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    </div>
    <div id="staff-matrix-mount"></div>
  `;

  bodyEl.querySelector('#btn-staff-stats-rate-cfg')?.addEventListener('click', () => {
    openRateConfigModal({
      mode: 'staff',
      config: staffRateConfig,
      onApply: onApplyRateConfig,
    });
  });
  bodyEl.querySelectorAll('[data-staff-stat-day]').forEach((chk) => {
    chk.addEventListener('change', () => onToggleDay(chk.dataset.staffStatDay, chk.checked));
  });

  renderMatrixSection(bodyEl.querySelector('#staff-matrix-mount'), {
    title: '날짜별 · 항목별 교사 출석표 (O / △ / X)',
    isAdminCard: true,
    entities: state.members,
    entityLabel: '교사',
    groupByClass: false,
    classes: [],
    weekMap: staffWeekMap,
    allRows: staffAttAll,
    items: matrixItems,
    stateKeyPrefix: 'staff',
  });
}

function renderStaffFinance(bodyEl, ctx) {
  const { selectedYear, duesYearList, finesAll, buddyPairs } = ctx;
  const duesMap = new Map(duesYearList.map((d) => [`${d.member_id}_${d.year_month}`, d]));
  const yearPrefix = `${selectedYear}-`;
  const finesForYear = finesAll.filter((f) => String(f.week_sunday || '').startsWith(yearPrefix));

  // 교사별 미납/총 벌금·지각비 집계 (선택 연도 기준)
  const fineSummary = new Map();
  for (const m of state.members) fineSummary.set(m.id, { unpaid: 0, paid: 0 });
  for (const f of finesForYear) {
    const s = fineSummary.get(f.member_id);
    if (!s) continue;
    if (f.is_paid) s.paid += f.amount;
    else s.unpaid += f.amount;
  }

  const monthCols = Array.from({ length: 12 }, (_, i) => ({
    label: `${i + 1}월`,
    ym: `${selectedYear}-${String(i + 1).padStart(2, '0')}`,
  }));

  const monthTotals = monthCols.map((mc) => {
    let sum = 0;
    for (const m of state.members) {
      const d = duesMap.get(`${m.id}_${mc.ym}`);
      if (d?.is_paid) sum += Number(d.amount || 0);
    }
    return sum;
  });
  const grandTotal = monthTotals.reduce((a, b) => a + b, 0);

  const fineTypeLabel = {
    late_self: '본인 지각비',
    late_buddy: '짝꿍 지각비',
    lesson_plan_fail: '지도안 발표 벌금',
    memory_verse_fail: '암송 발표 벌금',
  };

  bodyEl.innerHTML = `
    <section class="card card-admin">
      <div class="card-header">
        <div class="row-gap">${adminBadgeHtml()}<h3 class="card-title">${selectedYear}년 교사회비 현황표 (연간)</h3></div>
        <select id="dues-year-sel">
          ${[String((state.activeYear || 2027) - 1), String(state.activeYear || 2027), String((state.activeYear || 2027) + 1)].map((y) => `<option value="${y}" ${y === selectedYear ? 'selected' : ''}>${y}년</option>`).join('')}
        </select>
      </div>
      <p class="card-desc" style="margin-bottom:8px;">
        각 월 칸을 눌러 <strong>3,000원</strong> 또는 <strong>5,000원</strong> 납부를 선택할 수 있습니다. (미납은 <code>-</code> 표시, 금액 미표시)
      </p>
      <div class="table-wrap">
        <table class="data-table dues-table">
          <thead>
            <tr>
              <th>교사</th>
              <th>구분</th>
              ${monthCols.map((mc) => `<th>${mc.label}</th>`).join('')}
              <th>합계</th>
              <th>연납</th>
            </tr>
          </thead>
          <tbody>
            ${state.members
              .map((m) => {
                let paidMonths = 0;
                let rowSum = 0;
                const cells = monthCols
                  .map((mc) => {
                    const d = duesMap.get(`${m.id}_${mc.ym}`);
                    const paid = Boolean(d?.is_paid);
                    const amt = paid ? Number(d.amount || 0) : 0;
                    if (paid) {
                      paidMonths++;
                      rowSum += amt;
                    }
                    return `
                      <td>
                        <button
                          type="button"
                          class="dues-cell-btn ${paid ? 'paid' : ''}"
                          data-dues-cell="${m.id}"
                          data-dues-ym="${mc.ym}"
                          data-dues-paid="${paid}"
                          data-dues-amt="${amt}"
                        >${paid ? amt.toLocaleString() : '-'}</button>
                      </td>
                    `;
                  })
                  .join('');

                return `
                  <tr>
                    <td class="name-cell"><strong>${escapeHtml(m.display_name)}T</strong></td>
                    <td>${escapeHtml(m.employment_status || '비직장인')}</td>
                    ${cells}
                    <td><strong>${paidMonths}/12</strong><br>${rowSum > 0 ? `${rowSum.toLocaleString()}원` : '-'}</td>
                    <td><button type="button" class="btn btn-secondary btn-sm" data-dues-annual="${m.id}">연납</button></td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
          <tfoot>
            <tr style="background:var(--color-surface-sub);font-weight:700;">
              <td colspan="2">월별 납부 합계</td>
              ${monthTotals.map((s) => `<td>${s > 0 ? s.toLocaleString() : '-'}</td>`).join('')}
              <td colspan="2">${grandTotal.toLocaleString()}원</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>

    <section class="card card-admin">
      <div class="card-header">
        <div class="row-gap">${adminBadgeHtml()}<h3 class="card-title">${selectedYear}년 교사별 지각비 · 벌금 합계</h3></div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>교사</th><th>미납액</th><th>납부완료액</th><th>누적 합계</th></tr></thead>
          <tbody>
            ${state.members
              .map((m) => {
                const s = fineSummary.get(m.id) || { unpaid: 0, paid: 0 };
                return `
                  <tr>
                    <td class="name-cell"><strong>${escapeHtml(m.display_name)}T</strong></td>
                    <td style="color:${s.unpaid > 0 ? 'var(--color-danger)' : 'inherit'};font-weight:700;">${s.unpaid.toLocaleString()}원</td>
                    <td>${s.paid.toLocaleString()}원</td>
                    <td>${(s.unpaid + s.paid).toLocaleString()}원</td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    </section>

    <section class="card card-admin">
      <div class="card-header">
        <div class="row-gap">${adminBadgeHtml()}<h3 class="card-title">${selectedYear}년 지각비 · 벌금 상세 내역 (${finesForYear.length}건)</h3></div>
      </div>
      ${
        finesForYear.length === 0
          ? `<p class="card-desc">${selectedYear}년에 발생한 지각비·벌금 내역이 없습니다.</p>`
          : `<div class="table-wrap">
               <table class="data-table">
                 <thead><tr><th>주일</th><th>대상 교사</th><th>항목</th><th>금액</th><th>사유/발생자</th><th>상태</th><th>처리</th></tr></thead>
                 <tbody>
                   ${finesForYear
                     .map(
                       (f) => `
                       <tr>
                         <td>${f.week_sunday}</td>
                         <td><strong>${escapeHtml(getMemberName(f.member_id))}T</strong></td>
                         <td>${fineTypeLabel[f.fine_type] || f.fine_type}</td>
                         <td>${f.amount.toLocaleString()}원</td>
                         <td>${escapeHtml(f.memo)} (${escapeHtml(getMemberName(f.source_member_id))}T)</td>
                         <td>${f.is_paid ? `<span class="badge badge-success">납부완료</span>` : `<span class="badge badge-danger">미납</span>`}</td>
                         <td>
                           <button type="button" class="btn ${f.is_paid ? 'btn-secondary' : ''} btn-sm" data-toggle-fine="${f.id}" data-paid="${f.is_paid}">
                             ${f.is_paid ? '미납 처리' : '납부완료'}
                           </button>
                         </td>
                       </tr>
                     `,
                     )
                     .join('')}
                 </tbody>
               </table>
             </div>`
      }
    </section>

    <section class="card card-admin">
      <div class="card-header">
        <div class="row-gap">${adminBadgeHtml()}<h3 class="card-title">교사 지각 짝꿍 설정</h3></div>
        <button type="button" class="btn btn-sm" id="btn-add-buddy">짝꿍 추가</button>
      </div>
      <div class="item-list">
        ${buddyPairs
          .map(
            (p) => `
            <div class="list-row row-between">
              <strong>${escapeHtml(getMemberName(p.member_a_id))}T &amp; ${escapeHtml(getMemberName(p.member_b_id))}T</strong>
              <div class="row-gap">
                <button type="button" class="btn btn-secondary btn-sm" data-edit-buddy="${p.id}">수정</button>
                <button type="button" class="btn btn-danger btn-sm" data-del-buddy="${p.id}">삭제</button>
              </div>
            </div>
          `,
          )
          .join('')}
      </div>
    </section>
  `;

  bodyEl.querySelector('#dues-year-sel')?.addEventListener('change', (e) => ctx.onChangeYear(e.target.value));

  bodyEl.querySelectorAll('[data-dues-cell]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const memberId = btn.dataset.duesCell;
      const ym = btn.dataset.duesYm;
      const isPaid = btn.dataset.duesPaid === 'true';
      const curAmt = Number(btn.dataset.duesAmt || 0);
      const member = state.membersById.get(memberId);
      const mName = member ? `${member.display_name}T` : '교사';
      const empLabel = member?.employment_status || '비직장인';

      const modal = openModal(
        `${mName} · ${ym} 교사회비`,
        `
          <p class="card-desc" style="margin-bottom:12px;">
            현재 구분: <strong>${escapeHtml(empLabel)}</strong> (현재 상태: ${isPaid ? `납부완료 ${curAmt.toLocaleString()}원` : '미납'})
          </p>
          <div style="display:flex;flex-direction:column;gap:8px;">
            <button type="button" class="btn btn-block" data-pick-amt="3000">3,000원 납부 체크</button>
            <button type="button" class="btn btn-block" data-pick-amt="5000">5,000원 납부 체크</button>
            ${
              isPaid
                ? `<button type="button" class="btn btn-danger btn-block" data-pick-unpaid="true">미납 처리 (금액 해제)</button>`
                : ''
            }
          </div>
        `,
      );

      const setModalBtnsDisabled = (disabled) => {
        modal.querySelectorAll('button').forEach((el) => (el.disabled = disabled));
      };

      modal.querySelectorAll('[data-pick-amt]').forEach((b) => {
        b.addEventListener('click', async () => {
          setModalBtnsDisabled(true);
          try {
            await toggleStaffDues(memberId, ym, Number(b.dataset.pickAmt), true);
            closeModal();
            showToast(`${mName} ${ym} ${Number(b.dataset.pickAmt).toLocaleString()}원 납부 저장`, 'success');
            await ctx.onReload();
          } catch (err) {
            showToast(err.message, 'error');
            setModalBtnsDisabled(false);
          }
        });
      });

      modal.querySelector('[data-pick-unpaid]')?.addEventListener('click', async () => {
        setModalBtnsDisabled(true);
        try {
          await toggleStaffDues(memberId, ym, 0, false);
          closeModal();
          showToast(`${mName} ${ym} 미납 처리되었습니다.`, 'info');
          await ctx.onReload();
        } catch (err) {
          showToast(err.message, 'error');
          setModalBtnsDisabled(false);
        }
      });
    });
  });

  bodyEl.querySelectorAll('[data-dues-annual]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const memberId = btn.dataset.duesAnnual;
      const member = state.membersById.get(memberId);
      const mName = member ? `${member.display_name}T` : '교사';
      const empLabel = member?.employment_status || '비직장인';

      const modal = openModal(
        `${mName} · ${selectedYear}년 연납 일괄 체크`,
        `
          <p class="card-desc" style="margin-bottom:12px;">
            현재 구분: <strong>${escapeHtml(empLabel)}</strong><br>
            선택한 금액으로 ${selectedYear}년 1월~12월 전체를 한 번에 처리합니다.
          </p>
          <div style="display:flex;flex-direction:column;gap:8px;">
            <button type="button" class="btn btn-block" data-ann-amt="3000">1~12월 전체 3,000원 납부 (연 36,000원)</button>
            <button type="button" class="btn btn-block" data-ann-amt="5000">1~12월 전체 5,000원 납부 (연 60,000원)</button>
            <button type="button" class="btn btn-danger btn-block" data-ann-clear="true">1~12월 전체 미납 처리</button>
          </div>
        `,
      );

      const setAnnBtnsDisabled = (disabled) => {
        modal.querySelectorAll('button').forEach((el) => (el.disabled = disabled));
      };

      modal.querySelectorAll('[data-ann-amt]').forEach((b) => {
        b.addEventListener('click', async () => {
          const amt = Number(b.dataset.annAmt);
          setAnnBtnsDisabled(true);
          try {
            await bulkSetStaffDuesForYear(memberId, selectedYear, amt, true);
            closeModal();
            showToast(`${mName} ${selectedYear}년 전체 ${amt.toLocaleString()}원 연납 완료`, 'success');
            await ctx.onReload();
          } catch (err) {
            showToast(err.message, 'error');
            setAnnBtnsDisabled(false);
          }
        });
      });

      modal.querySelector('[data-ann-clear]')?.addEventListener('click', async () => {
        if (!window.confirm(`${mName} ${selectedYear}년 1~12월을 모두 미납으로 변경할까요?`)) return;
        setAnnBtnsDisabled(true);
        try {
          await bulkSetStaffDuesForYear(memberId, selectedYear, 0, false);
          closeModal();
          showToast(`${mName} ${selectedYear}년 전체 미납 처리 완료`, 'info');
          await ctx.onReload();
        } catch (err) {
          showToast(err.message, 'error');
          setAnnBtnsDisabled(false);
        }
      });
    });
  });

  bodyEl.querySelectorAll('[data-toggle-fine]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        await toggleFinePaid(btn.dataset.toggleFine, btn.dataset.paid !== 'true');
        showToast('지각비/벌금 납부 상태가 변경되었습니다.', 'success');
        await ctx.onReload();
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
      }
    });
  });

  const openBuddyModal = (existing = null) => {
    const options = (selId) =>
      state.members
        .map(
          (m) =>
            `<option value="${m.id}" ${m.id === selId ? 'selected' : ''}>${escapeHtml(m.display_name)}T</option>`,
        )
        .join('');
    const modal = openModal(
      existing ? '지각 짝꿍 수정' : '지각 짝꿍 추가',
      `
        <form id="buddy-form">
          <div class="field"><label for="b-a">교사 A</label><select id="b-a">${options(existing?.member_a_id)}</select></div>
          <div class="field"><label for="b-b">교사 B</label><select id="b-b">${options(existing?.member_b_id)}</select></div>
          <button type="submit" class="btn btn-block" id="buddy-submit">저장</button>
        </form>
      `,
    );
    modal.querySelector('#buddy-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const a = modal.querySelector('#b-a').value;
      const b = modal.querySelector('#b-b').value;
      if (a === b) {
        showToast('서로 다른 교사를 선택해 주세요.', 'error');
        return;
      }
      const dupIds = [];
      for (const p of buddyPairs) {
        if (existing && p.id === existing.id) continue;
        if (p.member_a_id === a || p.member_b_id === a) dupIds.push(a);
        if (p.member_a_id === b || p.member_b_id === b) dupIds.push(b);
      }
      if (dupIds.length > 0) {
        const names = [...new Set(dupIds)].map((id) => `${getMemberName(id)}T`).join(', ');
        showToast(`${names}님은 이미 다른 짝꿍에 등록되어 있습니다. 기존 짝꿍을 먼저 수정/삭제해 주세요.`, 'error', 4000);
        return;
      }
      const submitBtn = modal.querySelector('#buddy-submit');
      submitBtn.disabled = true;
      submitBtn.textContent = '저장 중...';
      try {
        await saveBuddyPair(a, b, existing?.id || null);
        closeModal();
        showToast('짝꿍이 저장되었습니다.', 'success');
        await ctx.onReload();
      } catch (err) {
        showToast(err.message, 'error');
        submitBtn.disabled = false;
        submitBtn.textContent = '저장';
      }
    });
  };

  bodyEl.querySelector('#btn-add-buddy')?.addEventListener('click', () => openBuddyModal(null));
  bodyEl.querySelectorAll('[data-edit-buddy]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pair = buddyPairs.find((p) => p.id === btn.dataset.editBuddy);
      if (pair) openBuddyModal(pair);
    });
  });
  bodyEl.querySelectorAll('[data-del-buddy]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!window.confirm('이 짝꿍 설정을 삭제할까요?')) return;
      try {
        await deleteBuddyPair(btn.dataset.delBuddy);
        showToast('삭제되었습니다.', 'info');
        await ctx.onReload();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}
