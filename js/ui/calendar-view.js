import { state, getMemberName } from '../core/state.js';
import {
  addDays,
  getCurrentWeekSunday,
  getMeditationTurnForWeek,
  getSundays2027,
  getTodayStr,
} from '../core/date-utils.js';
import {
  deleteMeditationOverride,
  deleteRow,
  listTable,
  loadMeditationSchedule,
  saveMeditationConfig,
  saveMeditationOverride,
  saveRow,
} from '../services/db-service.js';
import {
  adminBadgeHtml,
  canEditPost,
  closeModal,
  escapeHtml,
  isAdmin,
  openModal,
  showToast,
} from './components.js';

const TAGS = [
  { key: 'church', label: '교회일정', color: 'var(--tag-church)' },
  { key: 'youth', label: '중고등부 행사일정', color: 'var(--tag-youth)' },
  { key: 'teacher_meeting', label: '교사모임', color: 'var(--tag-teacher)' },
  { key: 'sat_fellowship', label: '토요교제', color: 'var(--tag-sat)' },
  { key: 'class_event', label: '분반별 일정', color: 'var(--tag-class)' },
];
const TAG_LABEL = Object.fromEntries(TAGS.map((t) => [t.key, t.label]));

export async function renderCalendarView(container) {
  container.innerHTML = `<div class="card"><p class="card-desc">캘린더를 불러오는 중...</p></div>`;

  const [events, sched] = await Promise.all([
    listTable('teacher_calendar_events', 'event_date', true),
    loadMeditationSchedule(),
  ]);

  const today = getTodayStr();
  let viewYear = today.startsWith('2027-') ? 2027 : 2027;
  let viewMonth = today.startsWith('2027-') ? Number(today.slice(5, 7)) : 1;
  let selectedDate = today.startsWith('2027-') ? today : '2027-01-03';
  let tagFilter = 'ALL';

  const thisSun = getCurrentWeekSunday();
  const nextSun = addDays(thisSun, 7);
  const thisTurn = getMeditationTurnForWeek(thisSun, sched.config, sched.overridesMap);
  const nextTurn = getMeditationTurnForWeek(nextSun, sched.config, sched.overridesMap);

  const fmtT = (id) => (id ? `${getMemberName(id)}T` : '미설정');

  const render = () => {
    const filteredEvents = events.filter(
      (ev) => tagFilter === 'ALL' || ev.tag === tagFilter,
    );
    const eventsByDate = new Map();
    for (const ev of filteredEvents) {
      if (!eventsByDate.has(ev.event_date)) eventsByDate.set(ev.event_date, []);
      eventsByDate.get(ev.event_date).push(ev);
    }

    // 월간 달력 셀 계산 (일~토)
    const firstOfMonth = new Date(Date.UTC(viewYear, viewMonth - 1, 1));
    const startDow = firstOfMonth.getUTCDay();
    const gridStart = new Date(firstOfMonth.getTime());
    gridStart.setUTCDate(gridStart.getUTCDate() - startDow);

    const cells = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(gridStart.getTime());
      d.setUTCDate(gridStart.getUTCDate() + i);
      const ymd = d.toISOString().slice(0, 10);
      const inMonth = d.getUTCMonth() + 1 === viewMonth;
      cells.push({ ymd, day: d.getUTCDate(), inMonth });
    }

    const dayEvents = (eventsByDate.get(selectedDate) || []).sort((a, b) =>
      (a.event_time || '').localeCompare(b.event_time || ''),
    );

    container.innerHTML = `
      <section class="card card-strong">
        <div class="card-header">
          <h2 class="card-title">묵상순번 조회</h2>
          ${
            isAdmin()
              ? `<div class="row-gap">
                   ${adminBadgeHtml()}
                   <button type="button" class="btn btn-secondary btn-sm" id="btn-med-cfg">자동 순번 관리</button>
                   <button type="button" class="btn btn-secondary btn-sm" id="btn-med-ov">특정 주 교체</button>
                 </div>`
              : ''
          }
        </div>
        <div class="form-grid-2">
          <div class="lesson-box current">
            <strong>이번주 (${thisSun}) 묵상순번</strong>
            <div style="margin-top:4px;font-weight:700;">형제 : ${escapeHtml(fmtT(thisTurn.brotherId))} / 자매 : ${escapeHtml(fmtT(thisTurn.sisterId))}</div>
            <div class="meta-line">${thisSun} 묵상교제 진행, 분반현황 발표</div>
          </div>
          <div class="lesson-box">
            <strong>다음주 (${nextSun}) 묵상순번</strong>
            <div style="margin-top:4px;font-weight:700;">형제 : ${escapeHtml(fmtT(nextTurn.brotherId))} / 자매 : ${escapeHtml(fmtT(nextTurn.sisterId))}</div>
            <div class="meta-line">${nextSun} 까지 묵상릴레이를 올려주세요</div>
          </div>
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <div class="row-gap">
            <button type="button" class="btn btn-secondary btn-sm" id="cal-prev">이전달</button>
            <h2 class="card-title">${viewYear}년 ${viewMonth}월</h2>
            <button type="button" class="btn btn-secondary btn-sm" id="cal-next">다음달</button>
          </div>
          <button type="button" class="btn btn-sm" id="btn-new-event">일정 추가</button>
        </div>

        <div class="toolbar">
          <button type="button" class="seg-btn ${tagFilter === 'ALL' ? 'active' : ''}" data-tag="ALL">전체</button>
          ${TAGS.map(
            (t) =>
              `<button type="button" class="seg-btn ${tagFilter === t.key ? 'active' : ''}" data-tag="${t.key}">
                 <span class="tag-dot" style="background:${t.color};"></span>${t.label}
               </button>`,
          ).join('')}
        </div>

        <div class="cal-grid">
          ${['일', '월', '화', '수', '목', '금', '토'].map((d) => `<div class="cal-dow">${d}</div>`).join('')}
          ${cells
            .map((c) => {
              const evs = eventsByDate.get(c.ymd) || [];
              return `
                <div class="cal-cell ${c.inMonth ? '' : 'other-month'} ${c.ymd === selectedDate ? 'selected' : ''}" data-cal-date="${c.ymd}">
                  <div class="cal-day-num">${c.day}</div>
                  ${evs
                    .slice(0, 3)
                    .map(
                      (ev) =>
                        `<span class="cal-tag-pill tag-${ev.tag}">${ev.event_time ? `${escapeHtml(ev.event_time)} ` : ''}${escapeHtml(ev.title)}</span>`,
                    )
                    .join('')}
                  ${evs.length > 3 ? `<span class="meta-line">+${evs.length - 3}</span>` : ''}
                </div>
              `;
            })
            .join('')}
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <h3 class="card-title">${selectedDate} 일정 (${dayEvents.length})</h3>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-add-on-day">이 날짜에 추가</button>
        </div>
        <div class="item-list">
          ${
            dayEvents.length === 0
              ? `<p class="card-desc">선택한 날짜에 등록된 일정이 없습니다.</p>`
              : dayEvents
                  .map((ev) => {
                    const editable = isAdmin() || canEditPost(ev.author_member_id) || !ev.author_member_id;
                    return `
                      <div class="list-row">
                        <div class="row-between">
                          <div class="row-gap">
                            <span class="cal-tag-pill tag-${ev.tag}" style="display:inline-block;margin:0;">${TAG_LABEL[ev.tag] || ev.tag}</span>
                            <strong>${escapeHtml(ev.title)}</strong>
                            ${ev.event_time ? `<span class="badge">${escapeHtml(ev.event_time)}</span>` : ''}
                          </div>
                          ${
                            editable
                              ? `<div class="row-gap">
                                   <button type="button" class="btn btn-secondary btn-sm" data-evedit="${ev.id}">수정</button>
                                   <button type="button" class="btn btn-danger btn-sm" data-evdel="${ev.id}">삭제</button>
                                 </div>`
                              : ''
                          }
                        </div>
                        ${ev.memo ? `<p class="post-body">${escapeHtml(ev.memo)}</p>` : ''}
                        ${ev.author_member_id ? `<div class="meta-line">작성자: ${escapeHtml(getMemberName(ev.author_member_id))}</div>` : `<div class="meta-line">기본 정기 일정</div>`}
                      </div>
                    `;
                  })
                  .join('')
          }
        </div>
      </section>
    `;

    container.querySelector('#cal-prev')?.addEventListener('click', () => {
      viewMonth--;
      if (viewMonth < 1) { viewMonth = 12; viewYear--; }
      render();
    });
    container.querySelector('#cal-next')?.addEventListener('click', () => {
      viewMonth++;
      if (viewMonth > 12) { viewMonth = 1; viewYear++; }
      render();
    });
    container.querySelectorAll('[data-tag]').forEach((b) => {
      b.addEventListener('click', () => { tagFilter = b.dataset.tag; render(); });
    });
    container.querySelectorAll('[data-cal-date]').forEach((cell) => {
      cell.addEventListener('click', () => {
        selectedDate = cell.dataset.calDate;
        render();
      });
    });

    const openAdd = () => openEventModal(null, selectedDate, () => renderCalendarView(container));
    container.querySelector('#btn-new-event')?.addEventListener('click', openAdd);
    container.querySelector('#btn-add-on-day')?.addEventListener('click', openAdd);

    container.querySelectorAll('[data-evedit]').forEach((b) => {
      b.addEventListener('click', () => {
        const ev = events.find((x) => x.id === b.dataset.evedit);
        if (ev) openEventModal(ev, ev.event_date, () => renderCalendarView(container));
      });
    });
    container.querySelectorAll('[data-evdel]').forEach((b) => {
      b.addEventListener('click', async () => {
        if (!window.confirm('이 일정을 삭제할까요?')) return;
        try {
          await deleteRow('teacher_calendar_events', b.dataset.evdel);
          showToast('일정이 삭제되었습니다.', 'info');
          await renderCalendarView(container);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelector('#btn-med-cfg')?.addEventListener('click', () => {
      openMeditationRotationModal(sched.config, () => renderCalendarView(container));
    });
    container.querySelector('#btn-med-ov')?.addEventListener('click', () => {
      openMeditationOverrideModal(sched.overridesMap, () => renderCalendarView(container));
    });
  };

  render();
}

function openEventModal(existing, defaultDate, onSaved) {
  const modal = openModal(
    existing ? '일정 수정' : '일정 추가',
    `
      <form id="cal-event-form">
        <div class="field"><label>일정제목 (필수)</label><input name="title" required value="${escapeHtml(existing?.title || '')}"></div>
        <div class="form-grid-2">
          <div class="field"><label>날짜 (필수)</label><input name="event_date" type="date" required value="${escapeHtml(existing?.event_date || defaultDate)}"></div>
          <div class="field"><label>시간 (선택)</label><input name="event_time" type="time" value="${escapeHtml(existing?.event_time || '')}"></div>
        </div>
        <div class="field">
          <label>태그 (필수)</label>
          <select name="tag" required>
            ${TAGS.map((t) => `<option value="${t.key}" ${existing?.tag === t.key ? 'selected' : ''}>${t.label}</option>`).join('')}
          </select>
        </div>
        <div class="field"><label>메모 (선택)</label><textarea name="memo" rows="3">${escapeHtml(existing?.memo || '')}</textarea></div>
        <button type="submit" class="btn btn-block">저장</button>
      </form>
    `,
  );

  modal.querySelector('#cal-event-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const title = String(fd.get('title') || '').trim();
    const event_date = String(fd.get('event_date') || '');
    if (!title || !event_date) {
      showToast('일정제목과 날짜를 입력해 주세요.', 'error');
      return;
    }
    try {
      const payload = {
        title,
        event_date,
        event_time: String(fd.get('event_time') || ''),
        tag: String(fd.get('tag') || 'church'),
        memo: String(fd.get('memo') || '').trim(),
      };
      if (!existing) payload.author_member_id = state.activeMember?.id || null;
      await saveRow('teacher_calendar_events', payload, existing?.id || null);
      closeModal();
      showToast('일정이 저장되었습니다.', 'success');
      onSaved();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

function openMeditationRotationModal(config, onSaved) {
  const brothers = state.members.filter((m) => m.gender === '형제');
  const sisters = state.members.filter((m) => m.gender === '자매');
  let broOrder = (config.brother_order?.length ? config.brother_order : brothers.map((m) => m.id)).filter((id) => state.membersById.has(id));
  let sisOrder = (config.sister_order?.length ? config.sister_order : sisters.map((m) => m.id)).filter((id) => state.membersById.has(id));
  // 누락된 교사 뒤에 추가
  for (const b of brothers) if (!broOrder.includes(b.id)) broOrder.push(b.id);
  for (const s of sisters) if (!sisOrder.includes(s.id)) sisOrder.push(s.id);

  const sundays = getSundays2027();
  let startSun = config.start_sunday || '2027-01-03';

  const renderBody = (modal) => {
    const renderList = (arr, kind) =>
      arr
        .map(
          (id, idx) => `
          <div class="list-row row-between" style="padding:6px 8px;">
            <span>${idx + 1}. <strong>${escapeHtml(getMemberName(id))}T</strong></span>
            <div class="row-gap">
              <button type="button" class="btn btn-secondary btn-sm" data-move="${kind}" data-idx="${idx}" data-dir="-1" ${idx === 0 ? 'disabled' : ''}>위로</button>
              <button type="button" class="btn btn-secondary btn-sm" data-move="${kind}" data-idx="${idx}" data-dir="1" ${idx === arr.length - 1 ? 'disabled' : ''}>아래로</button>
              <button type="button" class="btn btn-danger btn-sm" data-rm="${kind}" data-idx="${idx}">제외</button>
            </div>
          </div>
        `,
        )
        .join('');

    modal.querySelector('.modal-body').innerHTML = `
      <div class="field">
        <label>기준 시작 주일 (1번 순번 시작일)</label>
        <select id="rot-start">
          ${sundays.map((s) => `<option value="${s}" ${s === startSun ? 'selected' : ''}>${s} 주일</option>`).join('')}
        </select>
      </div>
      <div class="form-grid-2">
        <div>
          <h4 class="card-title" style="margin-bottom:6px;">형제 순번</h4>
          <div class="item-list">${renderList(broOrder, 'bro')}</div>
        </div>
        <div>
          <h4 class="card-title" style="margin-bottom:6px;">자매 순번</h4>
          <div class="item-list">${renderList(sisOrder, 'sis')}</div>
        </div>
      </div>
      <div style="margin-top:12px;">
        <button type="button" class="btn btn-block" id="btn-save-rot">자동 순번 저장</button>
      </div>
    `;

    modal.querySelector('#rot-start').addEventListener('change', (e) => { startSun = e.target.value; });
    modal.querySelectorAll('[data-move]').forEach((b) => {
      b.addEventListener('click', () => {
        const arr = b.dataset.move === 'bro' ? broOrder : sisOrder;
        const i = Number(b.dataset.idx);
        const j = i + Number(b.dataset.dir);
        if (j < 0 || j >= arr.length) return;
        [arr[i], arr[j]] = [arr[j], arr[i]];
        renderBody(modal);
      });
    });
    modal.querySelectorAll('[data-rm]').forEach((b) => {
      b.addEventListener('click', () => {
        const arr = b.dataset.rm === 'bro' ? broOrder : sisOrder;
        arr.splice(Number(b.dataset.idx), 1);
        renderBody(modal);
      });
    });
    modal.querySelector('#btn-save-rot').addEventListener('click', async () => {
      try {
        await saveMeditationConfig(startSun, broOrder, sisOrder);
        closeModal();
        showToast('묵상순번 로테이션이 저장되었습니다.', 'success');
        onSaved();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  };

  const modal = openModal('묵상순번 자동 로테이션 관리 (임원 전용)', '');
  renderBody(modal);
}

function openMeditationOverrideModal(overridesMap, onSaved) {
  const sundays = getSundays2027();
  const defSun = sundays.includes(getCurrentWeekSunday()) ? getCurrentWeekSunday() : sundays[0];
  const memberOpts = (sel) =>
    `<option value="">자동 순번 유지</option>` +
    state.members.map((m) => `<option value="${m.id}" ${m.id === sel ? 'selected' : ''}>${escapeHtml(m.display_name)}T</option>`).join('');

  const modal = openModal(
    '특정 주 묵상순번 수동 교체 (임원 전용)',
    `
      <form id="ov-form">
        <div class="field"><label>주일 날짜</label><select id="ov-week">${sundays.map((s) => `<option value="${s}" ${s === defSun ? 'selected' : ''}>${s} 주일</option>`).join('')}</select></div>
        <div class="field"><label>형제 순번</label><select id="ov-bro"></select></div>
        <div class="field"><label>자매 순번</label><select id="ov-sis"></select></div>
        <div class="field"><label>메모</label><input id="ov-memo" placeholder="예: 일정 교환"></div>
        <div class="row-gap">
          <button type="submit" class="btn" style="flex:1;">교체 저장</button>
          <button type="button" class="btn btn-danger" id="ov-reset">수동교체 해제</button>
        </div>
      </form>
    `,
  );

  const weekEl = modal.querySelector('#ov-week');
  const broEl = modal.querySelector('#ov-bro');
  const sisEl = modal.querySelector('#ov-sis');
  const memoEl = modal.querySelector('#ov-memo');

  const fill = () => {
    const ov = overridesMap.get(weekEl.value);
    broEl.innerHTML = memberOpts(ov?.brother_member_id || '');
    sisEl.innerHTML = memberOpts(ov?.sister_member_id || '');
    memoEl.value = ov?.memo || '';
  };
  fill();
  weekEl.addEventListener('change', fill);

  modal.querySelector('#ov-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await saveMeditationOverride(weekEl.value, broEl.value, sisEl.value, memoEl.value.trim());
      closeModal();
      showToast('특정 주 묵상순번이 변경되었습니다.', 'success');
      onSaved();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  modal.querySelector('#ov-reset').addEventListener('click', async () => {
    try {
      await deleteMeditationOverride(weekEl.value);
      closeModal();
      showToast('자동 순번으로 복구되었습니다.', 'info');
      onSaved();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}
