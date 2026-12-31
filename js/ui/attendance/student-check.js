import { state } from '../../core/state.js';
import {
  ABSENT_REASONS,
  CHAMBIT_OPTIONS,
  STATUS_OPTIONS,
  fmtSessionDateTag,
} from '../../core/attendance-symbols.js';
import {
  STUDENT_SESSIONS,
  computeEntityAttendanceStats,
  isStudentWeekComplete,
} from '../../core/stats-utils.js';
import {
  bulkClearStudentAttendanceWeek,
  bulkSetStudentNoMeeting,
  bulkSetStudentPresent,
  clearStudentAttendanceWeek,
  patchStudentAttendance,
} from '../../services/db-service.js';
import { escapeHtml, showToast } from '../components.js';

function syncStudentCardFromRow(card, row, skipFields = new Set()) {
  if (!card || !row) return;
  for (const prefix of ['sat', 'sun_am', 'sun_pm']) {
    const stField = `${prefix}_status`;
    if (!skipFields.has(stField)) {
      const stVal = row[stField] || null;
      const box = card.querySelector(`.att-box[data-prefix="${prefix}"]`);
      if (box) {
        box.querySelectorAll('.seg-btn').forEach((b) => {
          b.className = 'seg-btn';
          if (b.dataset.val === stVal) {
            if (stVal === 'absent') b.classList.add('active-absent');
            else if (stVal === 'late') b.classList.add('active-late');
            else if (stVal === 'no_meeting') b.classList.add('active-muted');
            else b.classList.add('active');
          }
        });
        const lateBox = box.querySelector(`[data-sub-late="${prefix}"]`);
        const absBox = box.querySelector(`[data-sub-absent="${prefix}"]`);
        if (lateBox) lateBox.hidden = stVal !== 'late';
        if (absBox) absBox.hidden = stVal !== 'absent';
      }
    }
    for (const sub of ['late_memo', 'absent_reason', 'absent_memo']) {
      const f = `${prefix}_${sub}`;
      if (!skipFields.has(f)) {
        const inp = card.querySelector(`[data-input="${f}"]`);
        if (inp) inp.value = row[f] || '';
      }
    }
  }
  if (!skipFields.has('chambit')) {
    card.querySelectorAll('.seg-btn[data-field="chambit"]').forEach((b) => {
      b.className = 'seg-btn';
      if (b.dataset.val === row.chambit) b.classList.add('active');
    });
  }
  for (const bf of ['offering', 'memory_verse']) {
    if (!skipFields.has(bf)) {
      const val = row[bf];
      card.querySelectorAll(`.seg-btn[data-field="${bf}"]`).forEach((b) => {
        b.className = 'seg-btn';
        if (typeof val === 'boolean' && (b.dataset.val === 'true') === val) {
          b.classList.add(val ? 'active' : 'active-absent');
        }
      });
    }
  }
  if (row.talent_settled) {
    card.dataset.settled = '1';
    card.querySelectorAll('.seg-btn, [data-input], [data-clear-stu]').forEach((el) => {
      el.disabled = true;
    });
    const badgeRow = card.querySelector('.row-gap');
    if (badgeRow && !badgeRow.querySelector('[data-settled-badge]')) {
      const span = document.createElement('span');
      span.className = 'badge';
      span.dataset.settledBadge = '1';
      span.textContent = '달란트 정산완료(수정 잠금)';
      badgeRow.appendChild(span);
    }
  }
}

export function renderStudentCheck(bodyEl, ctx) {
  const { sundays, classes, selectedWeek, selectedClass, stuWeekMap, stuByStudent, stuAttAll } = ctx;
  const myToken = ctx.renderToken;
  const students = state.students.filter(
    (s) => selectedClass === 'ALL' || (s.class_name || '') === selectedClass,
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
        <button type="button" class="btn btn-secondary btn-sm" id="btn-stu-bulk-nm">${selectedClass === 'ALL' ? `선택 모임 '모임없음'` : `${escapeHtml(selectedClass)} 선택 모임 '모임없음'`}</button>
      </div>
      <details class="help-fold help-block-wrap">
        <summary>? 도움말</summary>
        <div class="help-fold-body">버튼 클릭 즉시 변경 항목만 부분 저장됩니다. 이미 선택된 버튼을 다시 누르면 체크가 해제(미입력)됩니다. (주일 ${selectedWeek} 기준)</div>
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
                  <span class="badge">${escapeHtml(st.grade)} · ${escapeHtml(st.class_name || '미배정')}</span>
                  ${st.gender ? `<span class="badge">${escapeHtml(st.gender)}</span>` : ''}
                  ${complete ? `<span class="badge badge-success" data-complete-badge>입력완료</span>` : `<span class="badge badge-warning" data-complete-badge>미완료</span>`}
                  ${settled ? `<span class="badge" data-settled-badge="1">달란트 정산완료(수정 잠금)</span>` : ''}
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

        const classOrder = [...new Set([...classes, ...students.map((s) => s.class_name || '')])];
        return classOrder
          .map((cls) => {
            const grp = students.filter((s) => (s.class_name || '') === cls);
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
      if (ctx.isStale?.(myToken)) return;
      const skipMsg = res?.skippedSettledCount ? ` (정산완료 ${res.skippedSettledCount}명 제외)` : '';
      showToast(`${selectedWeek} ${scopeLabel} [${labelMap[selVal]}] 전원 출석(O) 완료${skipMsg}`, 'success');
      await ctx.onReload();
    } catch (err) {
      if (!ctx.isStale?.(myToken)) {
        showToast(err.message, 'error');
        btn.disabled = false;
      }
    }
  });

  bodyEl.querySelector('#btn-stu-bulk-nm')?.addEventListener('click', async (e) => {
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
    const ok1 = window.confirm(
      `[주의] ${selectedWeek} 주일의 ${scopeLabel} [${labelMap[selVal]}] 항목을 '모임없음'으로 일괄 설정할까요?\n\n'모임없음'은 통계에서 제외되며 해당 항목의 기존 값을 덮어씁니다.`,
    );
    if (!ok1) return;
    if (selVal === 'ALL') {
      const ok2 = window.confirm(`정말로 ${scopeLabel}의 3개 모임을 일괄 모임없음 처리하시겠습니까? (2차 확인)`);
      if (!ok2) return;
    }
    btn.disabled = true;
    try {
      const res = await bulkSetStudentNoMeeting(students.map((s) => s.id), selectedWeek, keys);
      if (ctx.isStale?.(myToken)) return;
      const skipMsg = res?.skippedSettledCount ? ` (정산완료 ${res.skippedSettledCount}명 제외)` : '';
      showToast(`${selectedWeek} ${scopeLabel} [${labelMap[selVal]}] '모임없음' 처리 완료${skipMsg}`, 'success');
      await ctx.onReload();
    } catch (err) {
      if (!ctx.isStale?.(myToken)) {
        showToast(err.message, 'error');
        btn.disabled = false;
      }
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
      const res = await bulkClearStudentAttendanceWeek(selectedWeek, targetIds);
      if (ctx.isStale?.(myToken)) return;
      const skipMsg = res?.skippedSettledCount ? ` (정산완료 ${res.skippedSettledCount}명 제외)` : '';
      showToast(`${selectedWeek} ${scopeLabel} 체크가 해제되었습니다.${skipMsg}`, 'info');
      await ctx.onReload();
    } catch (err) {
      if (!ctx.isStale?.(myToken)) showToast(err.message, 'error');
    }
  });

  // 카드별 즉시 부분 패치 저장 (동시 편집 충돌 감지 + 병합)
  bodyEl.querySelectorAll('.att-row-card').forEach((card) => {
    const sid = card.dataset.studentId;
    const draft = {
      ...(stuWeekMap.get(`${sid}_${selectedWeek}`) || {}),
      student_id: sid,
      week_sunday: selectedWeek,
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
      const done = isStudentWeekComplete(row);
      card.classList.toggle('incomplete', !done);
      const badge = card.querySelector('[data-complete-badge]');
      if (badge) {
        badge.className = done ? 'badge badge-success' : 'badge badge-warning';
        badge.textContent = done ? '입력완료' : '미완료';
      }
    };

    const syncUpsertLocal = (saved) => {
      Object.assign(draft, saved);
      stuWeekMap.set(`${sid}_${selectedWeek}`, saved);
      const idx = stuAttAll.findIndex((r) => r.student_id === sid && r.week_sunday === selectedWeek);
      if (idx >= 0) stuAttAll[idx] = saved;
      else stuAttAll.push(saved);
    };

    const enqueuePersist = () => {
      setStatusText('저장중...');
      saveQueue = saveQueue
        .catch(() => undefined)
        .then(async () => {
          for (const prefix of ['sat', 'sun_am', 'sun_pm']) {
            const stVal = draft[`${prefix}_status`];
            if (dirtyFields.has(`${prefix}_status`) || dirtyFields.has(`${prefix}_late_memo`)) {
              draft[`${prefix}_late_memo`] =
                stVal === 'late' ? (card.querySelector(`[data-input="${prefix}_late_memo"]`)?.value.trim() || '') : '';
            }
            if (dirtyFields.has(`${prefix}_status`) || dirtyFields.has(`${prefix}_absent_reason`)) {
              draft[`${prefix}_absent_reason`] =
                stVal === 'absent' ? (card.querySelector(`[data-input="${prefix}_absent_reason"]`)?.value || '') : '';
            }
            if (dirtyFields.has(`${prefix}_status`) || dirtyFields.has(`${prefix}_absent_memo`)) {
              draft[`${prefix}_absent_memo`] =
                stVal === 'absent' ? (card.querySelector(`[data-input="${prefix}_absent_memo"]`)?.value.trim() || '') : '';
            }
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

          const { row: saved, conflictMerged } = await patchStudentAttendance(
            sid,
            selectedWeek,
            patchFields,
            draft.updated_at || null,
          );
          if (ctx.isStale?.(myToken)) return;

          syncUpsertLocal(saved);
          if (conflictMerged) {
            syncStudentCardFromRow(card, saved, dirtyFields);
            showToast('다른 교사의 최근 입력을 반영해 저장했습니다', 'info', 2200);
          }
          syncCardBadge(saved);
          ctx.onProgressChange?.();
          setStatusText('저장됨', 1600);
        })
        .catch((err) => {
          if (ctx.isStale?.(myToken)) return;
          if (err?.settled && err?.serverRow) {
            dirtyFields.clear();
            syncUpsertLocal(err.serverRow);
            syncStudentCardFromRow(card, err.serverRow);
            syncCardBadge(err.serverRow);
            ctx.onProgressChange?.();
            setStatusText('정산잠금');
            showToast(err.message, 'error');
            return;
          }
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

    card.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const field = btn.dataset.field;
        const rawVal = btn.dataset.val;
        const isBool = field === 'offering' || field === 'memory_verse';
        const nextVal = isBool ? rawVal === 'true' : rawVal;
        const isSame = draft[field] === nextVal;
        const finalVal = isSame ? null : nextVal;
        draft[field] = finalVal;
        dirtyFields.add(field);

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
            draft[`${prefix}_late_memo`] = '';
            dirtyFields.add(`${prefix}_late_memo`);
          }
          if (finalVal !== 'absent') {
            const ar = card.querySelector(`[data-input="${prefix}_absent_reason"]`);
            const am = card.querySelector(`[data-input="${prefix}_absent_memo"]`);
            if (ar) ar.value = '';
            if (am) am.value = '';
            draft[`${prefix}_absent_reason`] = '';
            draft[`${prefix}_absent_memo`] = '';
            dirtyFields.add(`${prefix}_absent_reason`);
            dirtyFields.add(`${prefix}_absent_memo`);
          }
        }
        clearTimer(memoTimer);
        memoTimer = null;
        enqueuePersist();
      });
    });

    card.querySelectorAll('[data-input]').forEach((inp) => {
      const field = inp.dataset.input;
      if (inp.tagName === 'SELECT') {
        inp.addEventListener('change', () => {
          draft[field] = inp.value;
          dirtyFields.add(field);
          enqueuePersist();
        });
      } else {
        inp.addEventListener('input', () => {
          draft[field] = inp.value;
          dirtyFields.add(field);
          scheduleMemoSave();
        });
        inp.addEventListener('blur', () => {
          if (memoTimer) {
            clearTimer(memoTimer);
            memoTimer = null;
            draft[field] = inp.value;
            dirtyFields.add(field);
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
      clearTimer(memoTimer);
      memoTimer = null;
      dirtyFields.clear();
      setStatusText('해제중...');
      try {
        await saveQueue.catch(() => undefined);
        await clearStudentAttendanceWeek(sid, selectedWeek);
        if (ctx.isStale?.(myToken)) return;
        for (const prefix of ['sat', 'sun_am', 'sun_pm']) {
          draft[`${prefix}_status`] = null;
          draft[`${prefix}_late_memo`] = '';
          draft[`${prefix}_absent_reason`] = '';
          draft[`${prefix}_absent_memo`] = '';
        }
        draft.chambit = null;
        draft.offering = null;
        draft.memory_verse = null;
        draft.updated_at = null;
        draft.talent_settled = false;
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
        if (!ctx.isStale?.(myToken)) {
          setStatusText('실패');
          showToast(err.message, 'error');
        }
      }
    });
  });
}
