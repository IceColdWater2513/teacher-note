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
  insertRows,
  listTable,
  loadMeditationSchedule,
  saveCalendarEventOrders,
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
  { key: 'lesson', label: '공과', color: 'var(--tag-lesson)' },
];
const TAG_LABEL = Object.fromEntries(TAGS.map((t) => [t.key, t.label]));

// 대한민국 법정공휴일·대체공휴일 (연도별 맵, 표시 전용)
const KR_HOLIDAYS_BY_YEAR = {
  2026: {
    '2026-12-25': '성탄절',
  },
  2027: {
    '2027-01-01': '신정',
    '2027-02-06': '설날연휴',
    '2027-02-07': '설날',
    '2027-02-08': '설날연휴',
    '2027-02-09': '대체공휴일',
    '2027-03-01': '삼일절',
    '2027-05-01': '노동절',
    '2027-05-03': '대체공휴일',
    '2027-05-05': '어린이날',
    '2027-05-13': '부처님오신날',
    '2027-06-06': '현충일',
    '2027-07-17': '제헌절',
    '2027-08-15': '광복절',
    '2027-08-16': '대체공휴일',
    '2027-09-14': '추석연휴',
    '2027-09-15': '추석',
    '2027-09-16': '추석연휴',
    '2027-10-03': '개천절',
    '2027-10-04': '대체공휴일',
    '2027-10-09': '한글날',
    '2027-10-11': '대체공휴일',
    '2027-12-25': '성탄절',
    '2027-12-27': '대체공휴일',
  },
  2028: {
    '2028-01-01': '신정',
    '2028-01-26': '설날연휴',
    '2028-01-27': '설날',
    '2028-01-28': '설날연휴',
    '2028-03-01': '삼일절',
    '2028-04-12': '국회의원선거', // 확정 고시 전 변동 가능 (임시 공휴일/선거일)
    '2028-05-01': '노동절',
    '2028-05-02': '부처님오신날',
    '2028-05-05': '어린이날',
    '2028-06-06': '현충일',
    '2028-07-17': '제헌절',
    '2028-08-15': '광복절',
    '2028-10-02': '추석연휴',
    '2028-10-03': '추석·개천절',
    '2028-10-04': '추석연휴',
    '2028-10-05': '대체공휴일', // 확정 고시 전 변동 가능 (개천절·추석 중복 대체공휴일)
    '2028-10-09': '한글날',
    '2028-12-25': '성탄절',
  },
};

function getHolidayName(ymd) {
  const yr = String(ymd || '').slice(0, 4);
  return KR_HOLIDAYS_BY_YEAR[yr]?.[ymd] || '';
}

const savedCalState = {
  activeYear: null,
  viewYear: null,
  viewMonth: null,
  selectedDate: null,
  tagFilter: 'ALL',
};

function compareCalendarEvents(a, b) {
  const aOrd = typeof a.sort_order === 'number' ? a.sort_order : Number.MAX_SAFE_INTEGER;
  const bOrd = typeof b.sort_order === 'number' ? b.sort_order : Number.MAX_SAFE_INTEGER;
  if (aOrd !== bOrd) return aOrd - bOrd;
  const t = (a.event_time || '').localeCompare(b.event_time || '');
  if (t !== 0) return t;
  const c = (a.created_at || '').localeCompare(b.created_at || '');
  if (c !== 0) return c;
  return String(a.id || '').localeCompare(String(b.id || ''));
}

export async function renderCalendarView(container) {
  container.innerHTML = `<div class="card"><p class="card-desc">캘린더를 불러오는 중...</p></div>`;

  const [events, sched] = await Promise.all([
    listTable('teacher_calendar_events', 'event_date', true),
    loadMeditationSchedule(),
  ]);

  const today = getTodayStr();
  const activeYr = state.activeYear || 2027;
  const activePrefix = `${activeYr}-`;
  const hasSaved = savedCalState.activeYear === activeYr && savedCalState.viewYear;
  let viewYear = hasSaved ? savedCalState.viewYear : activeYr;
  let viewMonth = hasSaved
    ? savedCalState.viewMonth
    : today.startsWith(activePrefix)
      ? Number(today.slice(5, 7))
      : 1;
  let selectedDate = hasSaved
    ? savedCalState.selectedDate
    : today.startsWith(activePrefix)
      ? today
      : getSundays2027()[0] || `${activeYr}-01-01`;
  let tagFilter = hasSaved ? savedCalState.tagFilter : 'ALL';

  const syncSavedCalState = () => {
    savedCalState.activeYear = activeYr;
    savedCalState.viewYear = viewYear;
    savedCalState.viewMonth = viewMonth;
    savedCalState.selectedDate = selectedDate;
    savedCalState.tagFilter = tagFilter;
  };
  syncSavedCalState();

  const thisSun = getCurrentWeekSunday();
  const nextSun = addDays(thisSun, 7);
  const thisTurn = getMeditationTurnForWeek(thisSun, sched.config, sched.overridesMap);
  const nextTurn = getMeditationTurnForWeek(nextSun, sched.config, sched.overridesMap);

  const fmtT = (id) => (id ? `${getMemberName(id)}T` : '미설정');

  const render = () => {
    const allEventsByDate = new Map();
    const pushEventOnDate = (map, ymd, entry) => {
      if (!map.has(ymd)) map.set(ymd, []);
      map.get(ymd).push(entry);
    };
    for (const ev of events) {
      const start = ev.event_date;
      if (!start) continue;
      const end = ev.end_date && ev.end_date > start ? ev.end_date : start;
      if (end === start) {
        pushEventOnDate(allEventsByDate, start, { ...ev, _span: 'single', _days: 1 });
      } else {
        // 비정상 장기 범위 방어 (최대 366일)
        let cur = start;
        let count = 0;
        const dates = [];
        while (cur <= end && count < 366) {
          dates.push(cur);
          cur = addDays(cur, 1);
          count++;
        }
        const totalDays = dates.length;
        dates.forEach((d, idx) => {
          const span = idx === 0 ? 'start' : idx === totalDays - 1 ? 'end' : 'mid';
          pushEventOnDate(allEventsByDate, d, { ...ev, _span: span, _days: totalDays });
        });
      }
    }
    for (const list of allEventsByDate.values()) {
      list.sort(compareCalendarEvents);
    }

    const eventsByDate = new Map();
    for (const [ymd, list] of allEventsByDate.entries()) {
      const filtered =
        tagFilter === 'ALL' ? list : list.filter((ev) => ev.tag === tagFilter);
      if (filtered.length > 0) eventsByDate.set(ymd, filtered);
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

    const dayEvents = eventsByDate.get(selectedDate) || [];
    const canReorderDay = dayEvents.length > 1;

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

      <section class="card cal-card">
        <div class="card-header">
          <div class="row-gap">
            <button type="button" class="btn btn-secondary btn-sm" id="cal-prev">이전달</button>
            <h2 class="card-title">${viewYear}년 ${viewMonth}월</h2>
            <button type="button" class="btn btn-secondary btn-sm" id="cal-next">다음달</button>
            <button type="button" class="btn btn-secondary btn-sm" id="cal-today">오늘</button>
          </div>
          <div class="row-gap">
            <button type="button" class="btn btn-secondary btn-sm" id="btn-bulk-events">여러 일정 입력(표)</button>
            <button type="button" class="btn btn-sm" id="btn-new-event">일정 추가</button>
          </div>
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
          ${['일', '월', '화', '수', '목', '금', '토']
            .map(
              (d, i) =>
                `<div class="cal-dow ${i === 0 ? 'is-sun' : i === 6 ? 'is-sat' : ''}">${d}</div>`,
            )
            .join('')}
          ${cells
            .map((c, idx) => {
              const evs = eventsByDate.get(c.ymd) || [];
              const isToday = c.ymd === today;
              const dow = idx % 7;
              const holidayName = getHolidayName(c.ymd);
              const numCls = holidayName || dow === 0 ? 'is-holiday' : dow === 6 ? 'is-sat' : '';
              return `
                <div class="cal-cell ${c.inMonth ? '' : 'other-month'} ${isToday ? 'is-today' : ''} ${c.ymd === selectedDate ? 'selected' : ''}" data-cal-date="${c.ymd}">
                  <div class="cal-day-num ${numCls}">
                    <span>${c.day}</span>
                    ${isToday ? '<span class="cal-today-tag">오늘</span>' : ''}
                  </div>
                  ${holidayName ? `<div class="cal-holiday-label" title="${escapeHtml(holidayName)}">${escapeHtml(holidayName)}</div>` : ''}
                  ${evs
                    .slice(0, 3)
                    .map((ev) => {
                      const spanCls = ev._span === 'single' ? '' : ` cal-span-${ev._span}`;
                      const timeHtml =
                        ev.event_time && ev._span !== 'mid' && ev._span !== 'end'
                          ? `<span class="cal-pill-time">${escapeHtml(ev.event_time)} </span>`
                          : '';
                      const fullTitle = `${ev.event_time ? `${ev.event_time} ` : ''}${ev.title}${ev._days > 1 ? ` (${ev.event_date} ~ ${ev.end_date})` : ''}`;
                      return `<span class="cal-tag-pill tag-${ev.tag}${spanCls}" title="${escapeHtml(fullTitle)}">${timeHtml}${escapeHtml(ev.title)}</span>`;
                    })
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
          <h3 class="card-title">${selectedDate}${getHolidayName(selectedDate) ? ` <span class="cal-holiday-title-tag">${escapeHtml(getHolidayName(selectedDate))}</span>` : ''} 일정 (${dayEvents.length})</h3>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-add-on-day">이 날짜에 추가</button>
        </div>
        <div class="item-list">
          ${
            dayEvents.length === 0
              ? `<p class="card-desc">선택한 날짜에 등록된 일정이 없습니다.</p>`
              : dayEvents
                  .map((ev, idx) => {
                    const editable = isAdmin() || canEditPost(ev.author_member_id) || !ev.author_member_id;
                    return `
                      <div class="list-row">
                        <div class="row-between">
                          <div class="row-gap">
                            <span class="cal-tag-pill tag-${ev.tag}" style="display:inline-block;margin:0;">${TAG_LABEL[ev.tag] || ev.tag}</span>
                            <strong>${escapeHtml(ev.title)}</strong>
                            ${ev._days > 1 ? `<span class="badge">${escapeHtml(ev.event_date)} ~ ${escapeHtml(ev.end_date)} (${ev._days}일간)</span>` : ''}
                            ${ev.event_time ? `<span class="badge">${escapeHtml(ev.event_time)}</span>` : ''}
                          </div>
                          <div class="row-gap">
                            ${
                              canReorderDay
                                ? `<button type="button" class="btn btn-secondary btn-xs" data-evmove="up" data-evidx="${idx}" title="위로 이동" aria-label="위로 이동" ${idx === 0 ? 'disabled' : ''}>▲</button>
                                   <button type="button" class="btn btn-secondary btn-xs" data-evmove="down" data-evidx="${idx}" title="아래로 이동" aria-label="아래로 이동" ${idx === dayEvents.length - 1 ? 'disabled' : ''}>▼</button>`
                                : ''
                            }
                            ${
                              editable
                                ? `<button type="button" class="btn btn-secondary btn-sm" data-evedit="${ev.id}">수정</button>
                                   <button type="button" class="btn btn-danger btn-sm" data-evdel="${ev.id}">삭제</button>`
                                : ''
                            }
                          </div>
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
      syncSavedCalState();
      render();
    });
    container.querySelector('#cal-next')?.addEventListener('click', () => {
      viewMonth++;
      if (viewMonth > 12) { viewMonth = 1; viewYear++; }
      syncSavedCalState();
      render();
    });
    container.querySelector('#cal-today')?.addEventListener('click', () => {
      const nowYmd = getTodayStr();
      viewYear = Number(nowYmd.slice(0, 4));
      viewMonth = Number(nowYmd.slice(5, 7));
      selectedDate = nowYmd;
      syncSavedCalState();
      render();
    });
    container.querySelectorAll('[data-tag]').forEach((b) => {
      b.addEventListener('click', () => {
        tagFilter = b.dataset.tag;
        syncSavedCalState();
        render();
      });
    });
    container.querySelectorAll('[data-cal-date]').forEach((cell) => {
      cell.addEventListener('click', () => {
        selectedDate = cell.dataset.calDate;
        syncSavedCalState();
        render();
      });
    });

    const openAdd = () => openEventModal(null, selectedDate, () => renderCalendarView(container));
    container.querySelector('#btn-new-event')?.addEventListener('click', openAdd);
    container.querySelector('#btn-add-on-day')?.addEventListener('click', openAdd);
    container.querySelector('#btn-bulk-events')?.addEventListener('click', () => {
      openBulkEventsModal(selectedDate, () => renderCalendarView(container));
    });

    container.querySelectorAll('[data-evmove]').forEach((b) => {
      b.addEventListener('click', async () => {
        const dir = b.dataset.evmove;
        const idx = Number(b.dataset.evidx);
        const targetIdx = dir === 'up' ? idx - 1 : idx + 1;
        if (!Number.isInteger(idx) || targetIdx < 0 || targetIdx >= dayEvents.length) return;

        const evA = dayEvents[idx];
        const evB = dayEvents[targetIdx];
        const fullDayList = [...(allEventsByDate.get(selectedDate) || [])];
        const posA = fullDayList.findIndex((x) => x.id === evA.id);
        const posB = fullDayList.findIndex((x) => x.id === evB.id);
        if (posA < 0 || posB < 0) return;

        [fullDayList[posA], fullDayList[posB]] = [fullDayList[posB], fullDayList[posA]];
        const prevOrders = new Map(events.map((ev) => [ev.id, ev.sort_order ?? null]));
        const updates = [];
        fullDayList.forEach((item, i) => {
          const nextOrder = i + 1;
          const src = events.find((x) => x.id === item.id);
          if (!src) return;
          if (src.sort_order !== nextOrder) {
            src.sort_order = nextOrder;
            updates.push({ id: src.id, sort_order: nextOrder });
          }
        });

        container.querySelectorAll('[data-evmove]').forEach((btn) => (btn.disabled = true));
        try {
          await saveCalendarEventOrders(updates);
          render();
        } catch (err) {
          events.forEach((ev) => {
            if (prevOrders.has(ev.id)) ev.sort_order = prevOrders.get(ev.id);
          });
          showToast(err.message || '순서 변경 실패', 'error');
          render();
        }
      });
    });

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
          <div class="field"><label>시작 날짜 (필수)</label><input name="event_date" id="cal-start-date" type="date" required value="${escapeHtml(existing?.event_date || defaultDate)}"></div>
          <div class="field"><label>종료 날짜 (연속 일정, 선택)</label><input name="end_date" id="cal-end-date" type="date" min="${escapeHtml(existing?.event_date || defaultDate)}" value="${escapeHtml(existing?.end_date || '')}"></div>
        </div>
        <div class="field"><label>시간 (선택)</label><input name="event_time" type="time" value="${escapeHtml(existing?.event_time || '')}"></div>
        <div class="field">
          <label>태그 (필수)</label>
          <select name="tag" required>
            ${TAGS.map((t) => `<option value="${t.key}" ${existing?.tag === t.key ? 'selected' : ''}>${t.label}</option>`).join('')}
          </select>
        </div>
        <div class="field"><label>메모 (선택)</label><textarea name="memo" rows="3">${escapeHtml(existing?.memo || '')}</textarea></div>
        <button type="submit" class="btn btn-block" id="cal-ev-submit">저장</button>
        ${
          !existing
            ? `<div style="margin-top:8px;text-align:center;">
                 <button type="button" class="btn btn-secondary btn-sm" id="btn-switch-bulk">여러 일정을 표로 한꺼번에 입력하기</button>
               </div>`
            : ''
        }
      </form>
    `,
  );

  const startInput = modal.querySelector('#cal-start-date');
  const endInput = modal.querySelector('#cal-end-date');
  startInput?.addEventListener('change', () => {
    if (!endInput) return;
    endInput.min = startInput.value || '';
    if (endInput.value && startInput.value && endInput.value < startInput.value) {
      endInput.value = startInput.value;
    }
  });

  modal.querySelector('#btn-switch-bulk')?.addEventListener('click', () => {
    openBulkEventsModal(defaultDate, onSaved);
  });

  modal.querySelector('#cal-event-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const title = String(fd.get('title') || '').trim();
    const event_date = String(fd.get('event_date') || '');
    const rawEnd = String(fd.get('end_date') || '').trim();
    if (!title || !event_date) {
      showToast('일정제목과 시작 날짜를 입력해 주세요.', 'error');
      return;
    }
    if (rawEnd && rawEnd < event_date) {
      showToast('종료 날짜는 시작 날짜와 같거나 이후여야 합니다.', 'error');
      return;
    }
    const end_date = rawEnd && rawEnd > event_date ? rawEnd : null;
    const submitBtn = modal.querySelector('#cal-ev-submit');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = '저장 중...';
    }
    try {
      const payload = {
        title,
        event_date,
        end_date,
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
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = '저장';
      }
    }
  });
}

function openBulkEventsModal(defaultDate, onSaved) {
  const modal = openModal('여러 일정 일괄 입력 (표 형식)', '');
  const panel = modal.querySelector('.modal-panel');
  panel?.classList.add('modal-wide');

  const tagOptions = (selectedKey = 'youth') =>
    TAGS.map(
      (t) =>
        `<option value="${t.key}" ${selectedKey === t.key ? 'selected' : ''}>${t.label}</option>`,
    ).join('');

  const createRowHtml = (dateVal = '', tagVal = 'youth') => `
    <tr>
      <td style="text-align:center;font-size:0.76rem;color:var(--color-text-muted);" data-row-num></td>
      <td style="min-width:150px;"><input type="text" data-col="title" placeholder="일정제목 (필수)"></td>
      <td style="min-width:126px;"><input type="date" data-col="event_date" value="${escapeHtml(dateVal)}"></td>
      <td style="min-width:126px;"><input type="date" data-col="end_date" title="연속 일정 시 종료 날짜 선택"></td>
      <td style="min-width:98px;"><input type="time" data-col="event_time"></td>
      <td style="min-width:126px;"><select data-col="tag">${tagOptions(tagVal)}</select></td>
      <td style="min-width:140px;"><input type="text" data-col="memo" placeholder="메모 (선택)"></td>
      <td style="text-align:center;min-width:52px;"><button type="button" class="btn btn-danger btn-sm" data-row-del>삭제</button></td>
    </tr>
  `;

  modal.querySelector('.modal-body').innerHTML = `
    <p class="card-desc" style="margin-bottom:10px;">
      일정제목이 비어 있는 줄은 저장 시 자동으로 건너뜁니다. 아래 <strong>+ 1행 / + 5행 추가</strong>로 원하는 만큼 늘려 한 번에 저장하세요.
    </p>
    <div class="toolbar">
      <button type="button" class="btn btn-secondary btn-sm" id="bulk-add-1">+ 1행 추가</button>
      <button type="button" class="btn btn-secondary btn-sm" id="bulk-add-5">+ 5행 추가</button>
      <span style="margin-left:auto;font-size:0.8rem;font-weight:700;">전체 태그 일괄 적용:</span>
      <select id="bulk-tag-all">${tagOptions('youth')}</select>
      <button type="button" class="btn btn-secondary btn-sm" id="bulk-apply-tag">적용</button>
    </div>

    <div class="table-wrap">
      <table class="data-table bulk-table">
        <thead>
          <tr>
            <th style="text-align:center;width:36px;">#</th>
            <th>일정제목 (필수)</th>
            <th>시작일 (필수)</th>
            <th>종료일 (연속)</th>
            <th>시간 (선택)</th>
            <th>태그 (필수)</th>
            <th>메모 (선택)</th>
            <th style="text-align:center;">삭제</th>
          </tr>
        </thead>
        <tbody id="bulk-tbody">
          ${Array.from({ length: 5 }, (_, i) => createRowHtml(i === 0 ? defaultDate : '', 'youth')).join('')}
        </tbody>
      </table>
    </div>

    <div class="row-between" style="margin-top:12px;">
      <span class="meta-line" id="bulk-count-info">입력된 일정: 0건</span>
      <div class="row-gap">
        <button type="button" class="btn btn-secondary" data-modal-close>취소</button>
        <button type="button" class="btn" id="bulk-save-btn">일괄 저장</button>
      </div>
    </div>
  `;

  const tbody = modal.querySelector('#bulk-tbody');
  const countInfo = modal.querySelector('#bulk-count-info');
  const saveBtn = modal.querySelector('#bulk-save-btn');

  const refreshRowMeta = () => {
    const trs = [...tbody.querySelectorAll('tr')];
    let filled = 0;
    trs.forEach((tr, idx) => {
      const numCell = tr.querySelector('[data-row-num]');
      if (numCell) numCell.textContent = String(idx + 1);
      const title = tr.querySelector('[data-col="title"]')?.value.trim() || '';
      if (title) filled++;
    });
    countInfo.textContent = `입력된 일정: ${filled}건`;
  };

  const addRows = (n) => {
    const defaultTag = modal.querySelector('#bulk-tag-all').value || 'youth';
    const html = Array.from({ length: n }, () => createRowHtml('', defaultTag)).join('');
    tbody.insertAdjacentHTML('beforeend', html);
    refreshRowMeta();
  };

  tbody.addEventListener('input', (e) => {
    const tr = e.target.closest('tr');
    if (tr) tr.classList.remove('row-invalid');
    refreshRowMeta();
  });

  tbody.addEventListener('click', (e) => {
    const delBtn = e.target.closest('[data-row-del]');
    if (!delBtn) return;
    const trs = tbody.querySelectorAll('tr');
    if (trs.length <= 1) {
      const tr = delBtn.closest('tr');
      tr.querySelectorAll('input').forEach((inp) => { inp.value = ''; });
      tr.classList.remove('row-invalid');
    } else {
      delBtn.closest('tr').remove();
    }
    refreshRowMeta();
  });

  modal.querySelector('#bulk-add-1').addEventListener('click', () => addRows(1));
  modal.querySelector('#bulk-add-5').addEventListener('click', () => addRows(5));

  modal.querySelector('#bulk-apply-tag').addEventListener('click', () => {
    const tagVal = modal.querySelector('#bulk-tag-all').value;
    tbody.querySelectorAll('select[data-col="tag"]').forEach((sel) => {
      sel.value = tagVal;
    });
    showToast(`모든 행 태그를 '${TAG_LABEL[tagVal]}'(으)로 변경했습니다.`, 'info');
  });

  saveBtn.addEventListener('click', async () => {
    const trs = [...tbody.querySelectorAll('tr')];
    const payloads = [];
    let firstInvalidRow = null;
    let invalidReason = '';

    trs.forEach((tr, idx) => {
      tr.classList.remove('row-invalid');
      const title = tr.querySelector('[data-col="title"]').value.trim();
      const event_date = tr.querySelector('[data-col="event_date"]').value;
      const rawEnd = tr.querySelector('[data-col="end_date"]').value;
      const event_time = tr.querySelector('[data-col="event_time"]').value;
      const tag = tr.querySelector('[data-col="tag"]').value || 'church';
      const memo = tr.querySelector('[data-col="memo"]').value.trim();

      if (!title && !memo) return; // 빈 줄은 자동 건너뜀

      if (!title) {
        tr.classList.add('row-invalid');
        if (!firstInvalidRow) {
          firstInvalidRow = idx + 1;
          invalidReason = `${idx + 1}번 행의 일정제목을 입력해 주세요.`;
        }
        return;
      }
      if (!event_date) {
        tr.classList.add('row-invalid');
        if (!firstInvalidRow) {
          firstInvalidRow = idx + 1;
          invalidReason = `${idx + 1}번 행의 시작 날짜를 선택해 주세요.`;
        }
        return;
      }
      if (rawEnd && rawEnd < event_date) {
        tr.classList.add('row-invalid');
        if (!firstInvalidRow) {
          firstInvalidRow = idx + 1;
          invalidReason = `${idx + 1}번 행의 종료일이 시작일보다 빠릅니다.`;
        }
        return;
      }

      payloads.push({
        title,
        event_date,
        end_date: rawEnd && rawEnd > event_date ? rawEnd : null,
        event_time,
        tag,
        memo,
        author_member_id: state.activeMember?.id || null,
      });
    });

    if (firstInvalidRow) {
      showToast(invalidReason, 'error', 3600);
      return;
    }
    if (payloads.length === 0) {
      showToast('저장할 일정을 1개 이상 입력해 주세요.', 'error');
      return;
    }

    saveBtn.disabled = true;
    saveBtn.textContent = '저장 중...';
    try {
      await insertRows('teacher_calendar_events', payloads);
      closeModal();
      showToast(`${payloads.length}개의 일정이 한꺼번에 등록되었습니다.`, 'success', 3500);
      onSaved();
    } catch (err) {
      showToast(err.message, 'error', 3600);
      saveBtn.disabled = false;
      saveBtn.textContent = '일괄 저장';
    }
  });

  refreshRowMeta();
}

function openMeditationRotationModal(config, onSaved) {
  const brothers = state.members.filter((m) => m.gender === '형제');
  const sisters = state.members.filter((m) => m.gender === '자매');
  let broOrder = (config.brother_order?.length ? config.brother_order : brothers.map((m) => m.id)).filter((id) => state.membersById.has(id));
  let sisOrder = (config.sister_order?.length ? config.sister_order : sisters.map((m) => m.id)).filter((id) => state.membersById.has(id));

  let startSun = config.start_sunday || '2027-01-03';
  const baseSundays = getSundays2027();
  const sundays = baseSundays.includes(startSun)
    ? baseSundays
    : [startSun, ...baseSundays].sort();

  const renderBody = (modal) => {
    const missingBros = brothers.filter((m) => !broOrder.includes(m.id));
    const missingSiss = sisters.filter((m) => !sisOrder.includes(m.id));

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

    const renderAddBar = (missing, kind) =>
      missing.length === 0
        ? ''
        : `<div class="row-gap" style="margin-top:6px;">
             <select data-add-sel="${kind}" style="flex:1;min-height:32px;border:1px solid var(--color-border);padding:4px 6px;">
               ${missing.map((m) => `<option value="${m.id}">${escapeHtml(m.display_name)}T</option>`).join('')}
             </select>
             <button type="button" class="btn btn-secondary btn-sm" data-add-btn="${kind}">추가</button>
           </div>`;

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
          ${renderAddBar(missingBros, 'bro')}
        </div>
        <div>
          <h4 class="card-title" style="margin-bottom:6px;">자매 순번</h4>
          <div class="item-list">${renderList(sisOrder, 'sis')}</div>
          ${renderAddBar(missingSiss, 'sis')}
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
    modal.querySelectorAll('[data-add-btn]').forEach((b) => {
      b.addEventListener('click', () => {
        const kind = b.dataset.addBtn;
        const sel = modal.querySelector(`[data-add-sel="${kind}"]`);
        const id = sel?.value;
        if (!id) return;
        const arr = kind === 'bro' ? broOrder : sisOrder;
        if (!arr.includes(id)) arr.push(id);
        renderBody(modal);
      });
    });
    modal.querySelector('#btn-save-rot').addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = '저장 중...';
      try {
        await saveMeditationConfig(startSun, broOrder, sisOrder);
        closeModal();
        showToast('묵상순번 로테이션이 저장되었습니다.', 'success');
        onSaved();
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
        btn.textContent = '자동 순번 저장';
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
          <button type="submit" class="btn" id="ov-submit" style="flex:1;">교체 저장</button>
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
    const submitBtn = modal.querySelector('#ov-submit');
    const resetBtn = modal.querySelector('#ov-reset');
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = '저장 중...'; }
    if (resetBtn) resetBtn.disabled = true;
    try {
      await saveMeditationOverride(weekEl.value, broEl.value, sisEl.value, memoEl.value.trim());
      closeModal();
      showToast('특정 주 묵상순번이 변경되었습니다.', 'success');
      onSaved();
    } catch (err) {
      showToast(err.message, 'error');
      if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = '교체 저장'; }
      if (resetBtn) resetBtn.disabled = false;
    }
  });

  modal.querySelector('#ov-reset').addEventListener('click', async (e) => {
    const resetBtn = e.currentTarget;
    const submitBtn = modal.querySelector('#ov-submit');
    resetBtn.disabled = true;
    if (submitBtn) submitBtn.disabled = true;
    try {
      await deleteMeditationOverride(weekEl.value);
      closeModal();
      showToast('자동 순번으로 복구되었습니다.', 'info');
      onSaved();
    } catch (err) {
      showToast(err.message, 'error');
      resetBtn.disabled = false;
      if (submitBtn) submitBtn.disabled = false;
    }
  });
}
