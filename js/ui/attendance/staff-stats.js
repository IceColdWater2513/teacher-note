import { state } from '../../core/state.js';
import { getKstNow } from '../../core/date-utils.js';
import { STAFF_STAT_DAYS } from '../../core/attendance-symbols.js';
import {
  SESSION_DAY_MAP,
  STAFF_SESSIONS,
  computeEntityAttendanceStats,
  computeSimpleRates,
  fmtStat,
  isRateConfigDefault,
} from '../../core/stats-utils.js';
import { adminBadgeHtml, escapeHtml } from '../components.js';
import { openRateConfigModal, renderSimpleRateBarHtml } from '../rate-filter-modal.js';
import { STAFF_MATRIX_ITEMS, renderMatrixSection } from './matrix-and-finance.js';

export function renderStaffStats(
  bodyEl,
  { staffStatDays, staffRateConfig, staffByMember, staffAttAll, staffWeekMap, onToggleDay, onApplyRateConfig },
) {
  const activeYr = state.activeYear || getKstNow().getUTCFullYear();
  const yrPrefix = `${activeYr}-`;
  const activeYearRows = (staffAttAll || []).filter((r) => String(r.week_sunday || '').startsWith(yrPrefix));
  const activeSessions = STAFF_SESSIONS.filter((s) => staffStatDays.has(SESSION_DAY_MAP[s.key]));
  const topSimpleRates = computeSimpleRates(activeYearRows, 'staff', staffRateConfig, [], activeYr);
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
