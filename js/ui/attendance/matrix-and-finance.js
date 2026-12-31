import { state, getMemberName } from '../../core/state.js';
import { getElapsedSundays2027, getKstNow, getSundays2027 } from '../../core/date-utils.js';
import { getSessionDateStr, getSymbolInfo } from '../../core/attendance-symbols.js';
import {
  bulkSetStaffDuesForYear,
  deleteBuddyPair,
  saveBuddyPair,
  toggleFinePaid,
  toggleStaffDues,
} from '../../services/db-service.js';
import { adminBadgeHtml, closeModal, escapeHtml, openModal, showToast } from '../components.js';

export const STUDENT_MATRIX_ITEMS = [
  { key: 'sat_status', short: '토', label: '토요교제', kind: 'attendance' },
  { key: 'sun_am_status', short: '공', label: '공과(주일오전)', kind: 'attendance' },
  { key: 'sun_pm_status', short: '묵', label: '묵상교제(주일오후)', kind: 'attendance' },
  { key: 'chambit', short: '빛', label: '참빛', kind: 'chambit' },
  { key: 'offering', short: '헌', label: '헌금', kind: 'bool' },
  { key: 'memory_verse', short: '암', label: '암송', kind: 'bool' },
];

export const STAFF_MATRIX_ITEMS = [
  { key: 'wed_status', short: '수', label: '수요 교사모임', kind: 'attendance' },
  { key: 'thu_status', short: '목', label: '목요 참빛모임', kind: 'attendance' },
  { key: 'sat_prayer_status', short: '기', label: '토요 기도모임', kind: 'attendance' },
  { key: 'sat_fellowship_status', short: '토', label: '토요교제', kind: 'attendance' },
  { key: 'sun_am_status', short: '오전', label: '주일 오전', kind: 'attendance' },
  { key: 'sun_pm_status', short: '오후', label: '주일 오후', kind: 'attendance' },
  { key: 'lesson_plan_status', short: '지도', label: '분반지도안', kind: 'lesson_plan' },
];

function getMatrixWeeks(allRows, rangeKey) {
  const activeYr = state.activeYear || getKstNow().getUTCFullYear();
  const activePrefix = `${activeYr}-`;
  const allYear = getSundays2027();
  if (rangeKey === 'ALL') return allYear;
  if (rangeKey === 'Q1') return allYear.filter((s) => s.slice(5, 7) <= '03');
  if (rangeKey === 'Q2') return allYear.filter((s) => s.slice(5, 7) >= '04' && s.slice(5, 7) <= '06');
  if (rangeKey === 'Q3') return allYear.filter((s) => s.slice(5, 7) >= '07' && s.slice(5, 7) <= '09');
  if (rangeKey === 'Q4') return allYear.filter((s) => s.slice(5, 7) >= '10');

  const set = new Set(getElapsedSundays2027(true));
  for (const r of allRows || []) {
    if (r.week_sunday && String(r.week_sunday).startsWith(activePrefix)) {
      set.add(r.week_sunday);
    }
  }
  const sorted = [...set].sort();
  return sorted.length > 0 ? sorted : allYear.slice(0, 4);
}

export function renderMatrixSection(mountEl, { title, isAdminCard, entities, entityLabel, groupByClass, classes, weekMap, allRows, items, stateKeyPrefix }) {
  if (!mountEl) return;
  let rangeKey = 'recent';
  let itemKey = 'ALL';

  const draw = () => {
    const weeks = getMatrixWeeks(allRows, rangeKey);
    const activeItems = itemKey === 'ALL' ? items : items.filter((it) => it.key === itemKey);
    const isMulti = activeItems.length > 1;
    const totalCols = 1 + weeks.length * activeItems.length;

    const activeYr = state.activeYear || getKstNow().getUTCFullYear();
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

export function renderStaffFinance(bodyEl, ctx) {
  const { selectedYear, duesYearList, finesAll, buddyPairs } = ctx;
  const duesMap = new Map(duesYearList.map((d) => [`${d.member_id}_${d.year_month}`, d]));
  const yearPrefix = `${selectedYear}-`;
  const finesForYear = finesAll.filter((f) => String(f.week_sunday || '').startsWith(yearPrefix));
  const curBaseYear = state.activeYear || getKstNow().getUTCFullYear();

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
          ${[String(curBaseYear - 1), String(curBaseYear), String(curBaseYear + 1)].map((y) => `<option value="${y}" ${y === selectedYear ? 'selected' : ''}>${y}년</option>`).join('')}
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
