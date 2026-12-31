import { state } from '../core/state.js';
import {
  getCurrentWeekSunday,
  getElapsedSundays2027,
  getKstNow,
  getSundays2027,
} from '../core/date-utils.js';
import { STAFF_STAT_DAYS, STUDENT_STAT_DAYS } from '../core/attendance-symbols.js';
import {
  createDefaultRateConfig,
  isStaffWeekComplete,
  isStudentWeekComplete,
} from '../core/stats-utils.js';
import {
  loadAllBibleReading,
  loadAllStaffAttendance,
  loadAllStudentAttendance,
  loadBuddyPairs,
  loadStaffDuesForYear,
  loadStaffFines,
} from '../services/db-service.js';
import { invalidateUnreadBadgeCache } from './notifications-panel.js';
import { adminBadgeHtml, escapeHtml, isAdmin, showToast } from './components.js';
import { renderStudentCheck } from './attendance/student-check.js';
import { renderStaffCheck } from './attendance/staff-check.js';
import { renderStudentStats } from './attendance/student-stats.js';
import { renderStaffStats } from './attendance/staff-stats.js';
import { renderStaffFinance } from './attendance/matrix-and-finance.js';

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
  let selectedYear = String(state.activeYear || getKstNow().getUTCFullYear());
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
  if (!container.isConnected) return;

  const bibleByStudent = new Map();
  for (const b of bibleAll) {
    if (!bibleByStudent.has(b.student_id)) bibleByStudent.set(b.student_id, []);
    bibleByStudent.get(b.student_id).push(b);
  }

  let duesYearList = isAdmin() ? await loadStaffDuesForYear(selectedYear) : [];
  if (!container.isConnected) return;

  // 즉시 자동 저장 큐, 메모 디바운스 플러시, 타이머 & 렌더 토큰 추적
  const pendingSaves = new Set();
  const pendingFlushers = new Set();
  const activeTimers = new Set();
  let renderToken = 0;

  const clearActiveTimers = () => {
    for (const id of activeTimers) {
      window.clearTimeout(id);
    }
    activeTimers.clear();
  };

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

  state.beforeRouteLeave = async () => {
    await flushPendingSaves();
    clearActiveTimers();
  };

  const reloadAll = async () => {
    invalidateUnreadBadgeCache();
    await flushPendingSaves();
    const myTok = renderToken;
    const [a1, a2, bp, fn, dy] = await Promise.all([
      loadAllStudentAttendance(),
      isAdmin() ? loadAllStaffAttendance() : Promise.resolve([]),
      isAdmin() ? loadBuddyPairs() : Promise.resolve([]),
      isAdmin() ? loadStaffFines() : Promise.resolve([]),
      isAdmin() ? loadStaffDuesForYear(selectedYear) : Promise.resolve([]),
    ]);
    if (myTok !== renderToken || !container.isConnected) return;
    stuAttAll.length = 0; stuAttAll.push(...a1);
    staffAttAll.length = 0; staffAttAll.push(...a2);
    buddyPairs.length = 0; buddyPairs.push(...bp);
    finesAll.length = 0; finesAll.push(...fn);
    duesYearList = dy;
    render();
  };

  const reloadFinesAndStats = async () => {
    await flushPendingSaves();
    const myTok = renderToken;
    const [a1, a2, bp, fn] = await Promise.all([
      loadAllStudentAttendance(),
      isAdmin() ? loadAllStaffAttendance() : Promise.resolve([]),
      isAdmin() ? loadBuddyPairs() : Promise.resolve([]),
      isAdmin() ? loadStaffFines() : Promise.resolve([]),
    ]);
    if (myTok !== renderToken || !container.isConnected) return;
    stuAttAll.length = 0; stuAttAll.push(...a1);
    staffAttAll.length = 0; staffAttAll.push(...a2);
    buddyPairs.length = 0; buddyPairs.push(...bp);
    finesAll.length = 0; finesAll.push(...fn);
    render();
  };

  const render = () => {
    renderToken += 1;
    const myToken = renderToken;
    const isStale = (tok) => tok !== renderToken || !container.isConnected;

    clearActiveTimers();
    pendingFlushers.clear();

    const classes = [...new Set(state.students.map((s) => s.class_name).filter(Boolean))].sort((a, b) => {
      if (a === myClass) return -1;
      if (b === myClass) return 1;
      return a.localeCompare(b, 'ko');
    });
    const elapsedSundays = getElapsedSundays2027(false);
    const activeYrPrefix = `${state.activeYear || getKstNow().getUTCFullYear()}-`;

    const stuByStudent = new Map();
    const stuWeekMap = new Map();
    for (const r of stuAttAll) {
      if (String(r.week_sunday || '').startsWith(activeYrPrefix)) {
        if (!stuByStudent.has(r.student_id)) stuByStudent.set(r.student_id, []);
        stuByStudent.get(r.student_id).push(r);
      }
      stuWeekMap.set(`${r.student_id}_${r.week_sunday}`, r);
    }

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
        const myStudents = state.students.filter((s) => (s.class_name || '') === myClass);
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
      if (isStale(myToken)) return;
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
            if (!isStale(myToken)) render();
          });
        });
      }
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
          activeTimers,
          renderToken: myToken,
          isStale,
          onProgressChange: refreshWarningAndProgress,
          onChangeWeek: async (w) => {
            selectedWeek = w;
            await flushPendingSaves();
            if (!isStale(myToken)) render();
          },
          onChangeClass: async (c) => {
            selectedClass = c;
            await flushPendingSaves();
            if (!isStale(myToken)) render();
          },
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
          onChangeClass: (c) => {
            selectedClass = c;
            render();
          },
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
          activeTimers,
          renderToken: myToken,
          isStale,
          flushPendingSaves,
          onProgressChange: refreshWarningAndProgress,
          onRefreshSub: () => {
            if (!isStale(myToken)) render();
          },
          onChangeWeek: async (w) => {
            selectedWeek = w;
            await flushPendingSaves();
            if (!isStale(myToken)) render();
          },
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
            if (!isStale(myToken)) render();
          },
          onReload: reloadAll,
        });
      }
    }
  };

  render();
}
