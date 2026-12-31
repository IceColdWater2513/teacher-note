import { state } from '../../core/state.js';
import { addDays } from '../../core/date-utils.js';
import {
  CHAMBIT_DAY_BY_KEY,
  CHAMBIT_DAY_OPTIONS,
  LESSON_PLAN_OPTIONS,
  STAFF_ABSENT_REASONS,
  STATUS_OPTIONS,
  fmtSessionDateTag,
  getChambitDayInfo,
  getStaffSessionLabel,
  resolveLessonPlanStatus,
} from '../../core/attendance-symbols.js';
import {
  STAFF_SESSIONS,
  computeEntityAttendanceStats,
  isStaffWeekComplete,
} from '../../core/stats-utils.js';
import {
  bulkClearStaffAttendanceWeek,
  bulkSetStaffLessonPlanNoLesson,
  bulkSetStaffNoMeeting,
  bulkSetStaffPresent,
  clearStaffAttendanceWeek,
  patchStaffAttendanceAndSyncFines,
  saveChambitMeetingDay,
} from '../../services/db-service.js';
import { adminBadgeHtml, escapeHtml, showToast } from '../components.js';
import { openMemberOrderModal } from '../teachers-view.js';

function syncStaffCardFromRow(card, row, skipFields = new Set()) {
  if (!card || !row) return;
  for (const s of STAFF_SESSIONS) {
    const prefix = s.key.replace('_status', '');
    if (!skipFields.has(s.key)) {
      const stVal = row[s.key] || null;
      const grp = card.querySelector(`.seg-group[data-session-key="${s.key}"]`);
      if (grp) {
        grp.querySelectorAll('.seg-btn').forEach((b) => {
          b.className = 'seg-btn';
          if (b.dataset.val === stVal) {
            if (stVal === 'absent') b.classList.add('active-absent');
            else if (stVal === 'late') b.classList.add('active-late');
            else if (stVal === 'no_meeting') b.classList.add('active-muted');
            else b.classList.add('active');
          }
        });
      }
      const lateBox = card.querySelector(`[data-sub-late="${prefix}"]`);
      const absBox = card.querySelector(`[data-sub-absent="${prefix}"]`);
      if (lateBox) lateBox.hidden = stVal !== 'late';
      if (absBox) absBox.hidden = stVal !== 'absent';
    }
    if (!skipFields.has(`${prefix}_detail`)) {
      const detail = row[`${prefix}_detail`] || {};
      const lm = card.querySelector(`[data-input="${prefix}_late_memo"]`);
      const ar = card.querySelector(`[data-input="${prefix}_absent_reason"]`);
      const am = card.querySelector(`[data-input="${prefix}_absent_memo"]`);
      if (lm) lm.value = detail.late_memo || '';
      if (ar) ar.value = detail.absent_reason || '';
      if (am) am.value = detail.absent_memo || '';
    }
  }
  if (!skipFields.has('sun_am_late_fee')) {
    const feeOn = Boolean(row.sun_am_late_fee);
    card.querySelectorAll('[data-late-fee="sun_am"]').forEach((lb) => {
      lb.className = 'seg-btn';
      if ((lb.dataset.val === 'true') === feeOn) {
        lb.classList.add(feeOn ? 'active-late' : 'active');
      }
    });
  }
  if (!skipFields.has('lesson_plan_status')) {
    const lpSt = resolveLessonPlanStatus(row);
    card.querySelectorAll('[data-lp-status]').forEach((b) => {
      b.className = 'seg-btn';
      if (b.dataset.lpStatus === lpSt) {
        const opt = LESSON_PLAN_OPTIONS.find((o) => o.v === lpSt);
        b.classList.add(opt?.cls || 'active');
      }
    });
    const memoWrap = card.querySelector('[data-sub-lp-memo]');
    const memoInp = card.querySelector('[data-input="lesson_plan_memo"]');
    const showMemo = lpSt === 'missing' || lpSt === 'excused';
    if (memoWrap) memoWrap.hidden = !showMemo;
    if (memoInp && !skipFields.has('lesson_plan_memo')) {
      memoInp.value = row.lesson_plan_memo || '';
    }
  }
  for (const bf of ['lesson_plan_fail', 'memory_verse_fail']) {
    if (!skipFields.has(bf)) {
      const val = Boolean(row[bf]);
      card.querySelectorAll(`[data-bool="${bf}"]`).forEach((b) => {
        b.className = 'seg-btn';
        if ((b.dataset.val === 'true') === val) {
          b.classList.add(val ? 'active-absent' : 'active');
        }
      });
    }
  }
}

export function renderStaffCheck(bodyEl, ctx) {
  const { sundays, selectedWeek, staffWeekMap, staffByMember, staffAttAll, buddyPairs } = ctx;
  const myToken = ctx.renderToken;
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
        <div class="help-fold-body">버튼 클릭 즉시 변경 항목만 부분 저장됩니다 · 재클릭 시 체크 해제됩니다. 주일 오전 <strong>지각 + 지각비O</strong> 선택 시 본인·짝꿍 각 5,000원이 자동 반영됩니다.</div>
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
            const lateFeeOn = Boolean(rec.sun_am_late_fee);

            return `
              <div class="att-box">
                <div class="att-box-label">${getStaffSessionLabel(selectedWeek, s)}${fmtSessionDateTag(selectedWeek, s.key)}</div>
                <div class="seg-group" data-session-key="${s.key}">
                  ${STATUS_OPTIONS.map(
                    (o) =>
                      `<button type="button" class="seg-btn ${stVal === o.v ? o.cls : ''}" data-field="${s.key}" data-val="${o.v}">${o.l}</button>`,
                  ).join('')}
                </div>
                <div class="att-sub-input" data-sub-late="${prefix}" ${stVal === 'late' ? '' : 'hidden'}>
                  ${
                    isSunAm
                      ? `<div class="seg-group">
                           <button type="button" class="seg-btn ${lateFeeOn ? 'active-late' : ''}" data-late-fee="sun_am" data-val="true">지각비O</button>
                           <button type="button" class="seg-btn ${!lateFeeOn ? 'active' : ''}" data-late-fee="sun_am" data-val="false">지각비X</button>
                         </div>`
                      : ''
                  }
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
      if (ctx.isStale?.(myToken)) return;
      showToast(`${selectedWeek} 교사 [${label}] 전원 출석(O) 완료`, 'success');
      await ctx.onReload();
    } catch (err) {
      if (!ctx.isStale?.(myToken)) {
        showToast(err.message, 'error');
        btn.disabled = false;
      }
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
        await ctx.flushPendingSaves?.();
        await saveChambitMeetingDay(selectedWeek, nextDay);
        if (ctx.isStale?.(myToken)) return;
        const info = CHAMBIT_DAY_BY_KEY[nextDay];
        showToast(`${selectedWeek} 주간 참빛모임이 '${info.full}'로 변경되었습니다.`, 'success');
        ctx.onRefreshSub?.();
      } catch (err) {
        if (!ctx.isStale?.(myToken)) {
          showToast(err.message || '요일 변경 실패', 'error');
          bodyEl.querySelectorAll('[data-chambit-day]').forEach((b) => (b.disabled = false));
        }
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
      if (ctx.isStale?.(myToken)) return;
      showToast(`${selectedWeek} 교사 [${label}] '모임없음' 처리 완료`, 'success');
      await ctx.onReload();
    } catch (err) {
      if (!ctx.isStale?.(myToken)) showToast(err.message, 'error');
    }
  });

  bodyEl.querySelector('#btn-staff-bulk-nolesson')?.addEventListener('click', async () => {
    if (!window.confirm(`${selectedWeek} 주일의 모든 교사(${state.members.length}명) 분반지도안을 '공과 미운영(O)'으로 일괄 설정할까요?`)) return;
    try {
      await bulkSetStaffLessonPlanNoLesson(state.members.map((m) => m.id), selectedWeek);
      if (ctx.isStale?.(myToken)) return;
      showToast(`${selectedWeek} 전체 교사 '공과 미운영(O)' 처리 완료`, 'success');
      await ctx.onReload();
    } catch (err) {
      if (!ctx.isStale?.(myToken)) showToast(err.message, 'error');
    }
  });

  bodyEl.querySelector('#btn-staff-bulk-clear')?.addEventListener('click', async () => {
    if (!window.confirm(`[주의] ${selectedWeek} 주일의 모든 교사 출결·분반지도안·미납 지각비/벌금을 전체 해제(미입력)할까요?`)) return;
    if (!window.confirm('정말로 해당 날짜 전체 교사 체크를 해제하시겠습니까? (2차 확인)')) return;
    try {
      await bulkClearStaffAttendanceWeek(selectedWeek);
      if (ctx.isStale?.(myToken)) return;
      showToast(`${selectedWeek} 전체 교사 체크가 해제되었습니다.`, 'info');
      await ctx.onReload();
    } catch (err) {
      if (!ctx.isStale?.(myToken)) showToast(err.message, 'error');
    }
  });

  // 교사 출석부 즉시 부분 패치 저장 (동시 편집 충돌 감지 + 병합)
  bodyEl.querySelectorAll('.att-row-card[data-member-id]').forEach((card) => {
    const mid = card.dataset.memberId;
    const base = staffWeekMap.get(`${mid}_${selectedWeek}`) || {};
    const draft = {
      member_id: mid,
      week_sunday: selectedWeek,
      updated_at: base.updated_at || null,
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
      sun_am_detail: { ...(base.sun_am_detail || {}), late_fee: Boolean(base.sun_am_late_fee) },
      sun_pm_status: base.sun_pm_status || null,
      sun_pm_detail: { ...(base.sun_pm_detail || {}) },
      lesson_plan_status: resolveLessonPlanStatus(base) || null,
      lesson_plan_done: typeof base.lesson_plan_done === 'boolean' ? base.lesson_plan_done : null,
      lesson_plan_memo: base.lesson_plan_memo || '',
      lesson_plan_fail: Boolean(base.lesson_plan_fail),
      memory_verse_fail: Boolean(base.memory_verse_fail),
    };
    const dirtyFields = new Set();
    const statusEl = card.querySelector('[data-save-status]');
    let saveQueue = Promise.resolve();
    let memoTimer = null;
    let statusHideTimer = null;

    const clearTimer = (id) => {
      if (id) {
        window.clearTimeout(id);
        ctx.activeTimers?.delete(id);
      }
    };
    const regTimer = (fn, ms) => {
      const id = window.setTimeout(() => {
        ctx.activeTimers?.delete(id);
        fn();
      }, ms);
      ctx.activeTimers?.add(id);
      return id;
    };

    const setStatusText = (text, autoClearMs = 0) => {
      if (!statusEl) return;
      clearTimer(statusHideTimer);
      statusHideTimer = null;
      statusEl.textContent = text;
      if (autoClearMs > 0) {
        statusHideTimer = regTimer(() => {
          statusHideTimer = null;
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
            if (dirtyFields.has(s.key) || dirtyFields.has(`${p}_detail`)) {
              const stVal = draft[s.key];
              if (p === 'sun_am' && stVal !== 'late') {
                draft.sun_am_late_fee = false;
                dirtyFields.add('sun_am_late_fee');
              }
              draft[`${p}_detail`] = {
                late_fee: p === 'sun_am' && stVal === 'late' ? Boolean(draft.sun_am_late_fee) : false,
                late_memo: stVal === 'late' ? (card.querySelector(`[data-input="${p}_late_memo"]`)?.value.trim() || '') : '',
                absent_reason: stVal === 'absent' ? (card.querySelector(`[data-input="${p}_absent_reason"]`)?.value || '') : '',
                absent_memo: stVal === 'absent' ? (card.querySelector(`[data-input="${p}_absent_memo"]`)?.value.trim() || '') : '',
              };
            }
          }
          if (dirtyFields.has('lesson_plan_status') || dirtyFields.has('lesson_plan_memo')) {
            const lpSt = draft.lesson_plan_status;
            draft.lesson_plan_done = lpSt ? lpSt !== 'missing' : null;
            draft.lesson_plan_memo =
              lpSt === 'missing' || lpSt === 'excused'
                ? (card.querySelector('[data-input="lesson_plan_memo"]')?.value.trim() || '')
                : '';
            dirtyFields.add('lesson_plan_done');
            dirtyFields.add('lesson_plan_memo');
          }

          if (dirtyFields.size === 0) {
            setStatusText('');
            return;
          }

          const patchFields = {};
          for (const f of dirtyFields) {
            patchFields[f] = draft[f] === undefined ? null : draft[f];
          }
          dirtyFields.clear();

          const { row: saved, conflictMerged } = await patchStaffAttendanceAndSyncFines(
            mid,
            selectedWeek,
            patchFields,
            draft.updated_at || null,
            buddyPairs,
          );
          if (ctx.isStale?.(myToken)) return;

          Object.assign(draft, saved);
          draft.sun_am_late_fee = Boolean(saved.sun_am_late_fee);
          draft.sun_am_detail = { ...(saved.sun_am_detail || {}), late_fee: Boolean(saved.sun_am_late_fee) };
          staffWeekMap.set(`${mid}_${selectedWeek}`, saved);
          const idx = staffAttAll.findIndex((r) => r.member_id === mid && r.week_sunday === selectedWeek);
          if (idx >= 0) staffAttAll[idx] = saved;
          else staffAttAll.push(saved);

          if (conflictMerged) {
            syncStaffCardFromRow(card, saved, dirtyFields);
            showToast('다른 교사의 최근 입력을 반영해 저장했습니다', 'info', 2200);
          }
          syncCardBadge(saved);
          ctx.onProgressChange?.();
          setStatusText('저장됨', 1600);
        })
        .catch((err) => {
          if (ctx.isStale?.(myToken)) return;
          setStatusText('저장실패');
          showToast(err.message, 'error');
        });
      return ctx.trackSave ? ctx.trackSave(saveQueue) : saveQueue;
    };

    const scheduleMemoSave = () => {
      clearTimer(memoTimer);
      setStatusText('입력중...');
      memoTimer = regTimer(() => {
        memoTimer = null;
        enqueuePersist();
      }, 500);
    };

    if (ctx.pendingFlushers) {
      ctx.pendingFlushers.add(() => {
        if (memoTimer) {
          clearTimer(memoTimer);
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
        dirtyFields.add(field);
        dirtyFields.add(`${prefix}_detail`);

        if (finalVal !== 'late') {
          if (prefix === 'sun_am') {
            draft.sun_am_late_fee = false;
            dirtyFields.add('sun_am_late_fee');
            const lateGrp = card.querySelector('[data-sub-late="sun_am"] .seg-group');
            if (lateGrp) {
              lateGrp.querySelectorAll('[data-late-fee]').forEach((lb) => {
                lb.className = lb.dataset.val === 'false' ? 'seg-btn active' : 'seg-btn';
              });
            }
          }
          const lm = card.querySelector(`[data-input="${prefix}_late_memo"]`);
          if (lm) lm.value = '';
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
        clearTimer(memoTimer);
        memoTimer = null;
        enqueuePersist();
      });
    });

    card.querySelectorAll('[data-late-fee="sun_am"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const on = btn.dataset.val === 'true';
        draft.sun_am_late_fee = on;
        draft.sun_am_detail = { ...(draft.sun_am_detail || {}), late_fee: on };
        dirtyFields.add('sun_am_late_fee');
        dirtyFields.add('sun_am_detail');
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
        dirtyFields.add('lesson_plan_status');
        dirtyFields.add('lesson_plan_done');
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
          if (!showMemo) {
            memoInp.value = '';
            draft.lesson_plan_memo = '';
            dirtyFields.add('lesson_plan_memo');
          }
        }
        clearTimer(memoTimer);
        memoTimer = null;
        enqueuePersist();
      });
    });

    card.querySelectorAll('[data-bool]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.bool;
        const val = btn.dataset.val === 'true';
        const finalVal = val && draft[key] === true ? false : val;
        draft[key] = finalVal;
        dirtyFields.add(key);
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
      const key = inp.dataset.input;
      const markDirty = () => {
        if (key === 'lesson_plan_memo') {
          dirtyFields.add('lesson_plan_memo');
        } else {
          const prefix = key
            .replace(/_late_memo$/, '')
            .replace(/_absent_reason$/, '')
            .replace(/_absent_memo$/, '');
          dirtyFields.add(`${prefix}_detail`);
        }
      };
      if (inp.tagName === 'SELECT') {
        inp.addEventListener('change', () => {
          markDirty();
          enqueuePersist();
        });
      } else {
        inp.addEventListener('input', () => {
          markDirty();
          scheduleMemoSave();
        });
        inp.addEventListener('blur', () => {
          if (memoTimer) {
            clearTimer(memoTimer);
            memoTimer = null;
            markDirty();
            enqueuePersist();
          }
        });
      }
    });

    card.querySelector(`[data-clear-staff="${mid}"]`)?.addEventListener('click', async () => {
      if (!window.confirm('이 교사의 해당 주차 출결·분반지도안·미납 지각비/벌금을 모두 해제(미입력)할까요?')) return;
      clearTimer(memoTimer);
      memoTimer = null;
      dirtyFields.clear();
      setStatusText('해제중...');
      try {
        await saveQueue.catch(() => undefined);
        await clearStaffAttendanceWeek(mid, selectedWeek);
        if (ctx.isStale?.(myToken)) return;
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
        draft.updated_at = null;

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
        if (!ctx.isStale?.(myToken)) {
          setStatusText('실패');
          showToast(err.message, 'error');
        }
      }
    });
  });
}
