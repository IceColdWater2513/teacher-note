import { state } from '../../core/state.js';
import { getKstNow } from '../../core/date-utils.js';
import { STUDENT_STAT_DAYS } from '../../core/attendance-symbols.js';
import {
  SESSION_DAY_MAP,
  STUDENT_SESSIONS,
  computeEntityAttendanceStats,
  computeSimpleRates,
  fmtStat,
  getElapsedDaysInYear,
  isRateConfigDefault,
} from '../../core/stats-utils.js';
import { escapeHtml } from '../components.js';
import { openRateConfigModal, renderSimpleRateBarHtml } from '../rate-filter-modal.js';
import { STUDENT_MATRIX_ITEMS, renderMatrixSection } from './matrix-and-finance.js';

export function renderStudentStats(
  bodyEl,
  {
    classes,
    selectedClass,
    stuStatDays,
    stuRateConfig,
    bibleByStudent,
    stuByStudent,
    stuAttAll,
    stuWeekMap,
    onChangeClass,
    onToggleDay,
    onApplyRateConfig,
  },
) {
  const activeYr = state.activeYear || getKstNow().getUTCFullYear();
  const yrPrefix = `${activeYr}-`;
  const students = state.students.filter(
    (s) => selectedClass === 'ALL' || s.class_name === selectedClass,
  );
  const stuIdsSet = new Set(students.map((s) => s.id));
  const combinedStuRows = stuAttAll.filter((r) => stuIdsSet.has(r.student_id));

  const topSimpleRates = (() => {
    const base = computeSimpleRates(combinedStuRows, 'student', stuRateConfig, [], activeYr);
    if (students.length === 0) return base;
    const elapsedDays = getElapsedDaysInYear(activeYr);
    if (elapsedDays <= 0) {
      return { ...base, biblePct: null, bibleText: '-' };
    }
    let sumPct = 0;
    for (const st of students) {
      const readDates = new Set(
        (bibleByStudent.get(st.id) || [])
          .filter((b) => b.is_read && String(b.read_date || '').startsWith(yrPrefix))
          .map((b) => b.read_date),
      );
      sumPct += Math.min(100, Math.round((readDates.size / elapsedDays) * 100));
    }
    const avgBible = Math.round(sumPct / students.length);
    return { ...base, biblePct: avgBible, bibleText: `${avgBible}%` };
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
            const classOrder = [...new Set([...classes, ...students.map((s) => s.class_name || '')])];
            return classOrder
              .map((cls) => {
                const grp = students.filter((s) => (s.class_name || '') === cls);
                if (grp.length === 0) return '';
                return `
                  <tr class="class-group-row"><td colspan="${totalCols}">${escapeHtml(cls || '미배정')} (${grp.length}명)</td></tr>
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
