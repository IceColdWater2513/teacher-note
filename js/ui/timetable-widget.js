// 학생 · 교사 공용 주간 시간표 위젯 (에브리타임 스타일, 입력 전에는 화면 공간 미차지)
import { saveTimetable } from '../services/db-service.js';
import { closeModal, escapeHtml, openModal, showToast } from './components.js';

const WEEKDAYS = [
  { key: 'mon', label: '월' },
  { key: 'tue', label: '화' },
  { key: 'wed', label: '수' },
  { key: 'thu', label: '목' },
  { key: 'fri', label: '금' },
  { key: 'sat', label: '토' },
  { key: 'sun', label: '일' },
];

const TT_COLORS = [
  { label: '파랑', value: '#2563eb' },
  { label: '초록', value: '#16a34a' },
  { label: '주황', value: '#ea580c' },
  { label: '보라', value: '#7c3aed' },
  { label: '빨강', value: '#dc2626' },
  { label: '회색', value: '#4b5563' },
];

const HOUR_PX = 38;

function timeToMinutes(hhmm) {
  const m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

function formatHourLabel(hour) {
  return `${String(hour).padStart(2, '0')}:00`;
}

function formatTimeTyping(raw) {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 4);
  if (digits.length >= 3) return `${digits.slice(0, 2)}:${digits.slice(2)}`;
  return digits;
}

function normalizeTimeString(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  let h;
  let min;
  const colon = s.match(/^(\d{1,2}):(\d{1,2})$/);
  if (colon) {
    h = Number(colon[1]);
    min = Number(colon[2]);
  } else {
    const digits = s.replace(/\D/g, '');
    if (digits.length === 1 || digits.length === 2) {
      h = Number(digits);
      min = 0;
    } else if (digits.length === 3) {
      h = Number(digits.slice(0, 1));
      min = Number(digits.slice(1, 3));
    } else if (digits.length === 4) {
      h = Number(digits.slice(0, 2));
      min = Number(digits.slice(2, 4));
    } else {
      return null;
    }
  }
  if (!Number.isInteger(h) || !Number.isInteger(min)) return null;
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

function normalizeEntries(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (it) =>
      it &&
      typeof it === 'object' &&
      it.title &&
      it.day &&
      timeToMinutes(it.start) !== null &&
      timeToMinutes(it.end) !== null &&
      timeToMinutes(it.end) > timeToMinutes(it.start),
  );
}

function makeEntryId() {
  return `tt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * 시간표가 1건 이상 있을 때만 카드 HTML 반환 (비어 있으면 '' 반환 → 칸 미차지!)
 */
export function renderTimetableSectionHtml(rawEntries, ownerLabel = '') {
  const entries = normalizeEntries(rawEntries);
  if (entries.length === 0) return '';

  const hasSat = entries.some((e) => e.day === 'sat');
  const hasSun = entries.some((e) => e.day === 'sun');
  const cols = WEEKDAYS.filter((d) => {
    if (d.key === 'sat') return hasSat;
    if (d.key === 'sun') return hasSun;
    return true;
  });

  let minMin = Infinity;
  let maxMin = -Infinity;
  for (const e of entries) {
    minMin = Math.min(minMin, timeToMinutes(e.start));
    maxMin = Math.max(maxMin, timeToMinutes(e.end));
  }
  const startHour = Math.max(0, Math.floor(minMin / 60));
  const endHour = Math.min(24, Math.max(startHour + 2, Math.ceil(maxMin / 60)));
  const totalHours = endHour - startHour;
  const gridHeight = totalHours * HOUR_PX;

  const hoursHtml = [];
  for (let h = startHour; h < endHour; h++) {
    hoursHtml.push(`<div class="tt-hour-label" style="height:${HOUR_PX}px;">${formatHourLabel(h)}</div>`);
  }

  const layoutDayItems = (items) => {
    const sorted = [...items]
      .map((e) => ({ entry: e, s: timeToMinutes(e.start), end: timeToMinutes(e.end) }))
      .sort((a, b) => a.s - b.s || b.end - a.end);

    const clusters = [];
    let curCluster = null;
    for (const item of sorted) {
      if (!curCluster || item.s >= curCluster.maxEnd) {
        curCluster = { items: [item], maxEnd: item.end };
        clusters.push(curCluster);
      } else {
        curCluster.items.push(item);
        if (item.end > curCluster.maxEnd) curCluster.maxEnd = item.end;
      }
    }

    const laidOut = [];
    for (const cluster of clusters) {
      const laneEnds = [];
      for (const item of cluster.items) {
        let laneIdx = laneEnds.findIndex((endMin) => endMin <= item.s);
        if (laneIdx === -1) {
          laneIdx = laneEnds.length;
          laneEnds.push(item.end);
        } else {
          laneEnds[laneIdx] = item.end;
        }
        item.laneIdx = laneIdx;
      }
      const laneCount = Math.max(1, laneEnds.length);
      for (const item of cluster.items) {
        laidOut.push({ ...item, laneCount });
      }
    }
    return laidOut;
  };

  const dayColsHtml = cols
    .map((day) => {
      const dayItems = layoutDayItems(entries.filter((e) => e.day === day.key));
      const gridLines = Array.from({ length: totalHours })
        .map(() => `<div class="tt-hour-line" style="height:${HOUR_PX}px;"></div>`)
        .join('');
      const blocksHtml = dayItems
        .map(({ entry: e, s, end, laneIdx, laneCount }) => {
          const top = ((s - startHour * 60) / 60) * HOUR_PX;
          const height = Math.max(22, ((end - s) / 60) * HOUR_PX);
          const bg = /^#[0-9a-fA-F]{6}$/.test(e.color || '') ? e.color : '#2563eb';
          const leftPct = (laneIdx * 100) / laneCount;
          const widthPct = 100 / laneCount;
          const tip = `${e.title} (${e.start}~${e.end})${e.place ? ` · ${e.place}` : ''}`;
          return `
            <button
              type="button"
              class="tt-block"
              data-tt-edit="${escapeHtml(e.id)}"
              title="${escapeHtml(tip)}"
              style="top:${top}px;height:${height}px;left:${leftPct}%;width:${widthPct}%;right:auto;background:${bg};box-sizing:border-box;${laneCount > 1 ? 'border-right:1px solid rgba(255,255,255,0.45);' : ''}"
            >
              <span class="tt-block-title">${escapeHtml(e.title)}</span>
              ${height >= 36 ? `<span class="tt-block-sub">${escapeHtml(e.start)}~${escapeHtml(e.end)}</span>` : ''}
              ${height >= 50 && e.place ? `<span class="tt-block-sub">${escapeHtml(e.place)}</span>` : ''}
            </button>
          `;
        })
        .join('');
      return `
        <div class="tt-day-col">
          ${gridLines}
          ${blocksHtml}
        </div>
      `;
    })
    .join('');

  return `
    <section class="card" id="tt-section">
      <div class="card-header">
        <h3 class="card-title">${escapeHtml(ownerLabel)} 시간표 (${entries.length})</h3>
        <div class="row-gap">
          <details class="help-fold help-block-wrap" style="width:auto;margin:0;">
            <summary>?</summary>
            <div class="help-fold-body">시간표 칸을 누르면 수정하거나 삭제할 수 있습니다.</div>
          </details>
          <button type="button" class="btn btn-sm" id="btn-tt-add-inline">+ 일정 추가</button>
        </div>
      </div>
      <div class="tt-wrap">
        <div class="tt-header-row" style="grid-template-columns: 42px repeat(${cols.length}, minmax(0, 1fr));">
          <div class="tt-corner"></div>
          ${cols.map((d) => `<div class="tt-day-head">${d.label}</div>`).join('')}
        </div>
        <div class="tt-body-grid" style="grid-template-columns: 42px repeat(${cols.length}, minmax(0, 1fr)); height:${gridHeight}px;">
          <div class="tt-time-col">${hoursHtml.join('')}</div>
          ${dayColsHtml}
        </div>
      </div>
    </section>
  `;
}

/**
 * 시간표 추가/수정 모달 열기
 */
export function openTimetableEntryModal({
  table,
  entityId,
  ownerLabel,
  entries,
  existing = null,
  onSaved,
}) {
  const list = normalizeEntries(entries);
  const initDays = existing ? new Set([existing.day]) : new Set(['mon']);
  let pickedColor = existing?.color && /^#[0-9a-fA-F]{6}$/.test(existing.color) ? existing.color : '#2563eb';

  const modal = openModal(
    `${ownerLabel} 시간표 ${existing ? '수정' : '추가'}`,
    `
      <form id="tt-form">
        <div class="field">
          <label>일정명 (필수)</label>
          <input name="title" type="text" required placeholder="예: 수학학원, 출근(야간), 아르바이트" value="${escapeHtml(existing?.title || '')}">
        </div>
        <div class="field">
          <label>${existing ? '요일 (필수)' : '요일 (복수 선택 가능, 필수)'}</label>
          <div class="row-gap" style="flex-wrap:wrap;">
            ${WEEKDAYS.map(
              (d) =>
                `<label class="tt-day-chk">
                   <input type="${existing ? 'radio' : 'checkbox'}" name="days" value="${d.key}" ${initDays.has(d.key) ? 'checked' : ''}>
                   <span>${d.label}</span>
                 </label>`,
            ).join('')}
          </div>
        </div>
        <div class="form-grid-2">
          <div class="field">
            <label>시작 시간 (00:00 ~ 23:59)</label>
            <input name="start" type="text" inputmode="numeric" maxlength="5" autocomplete="off" required placeholder="00:00" value="${escapeHtml(normalizeTimeString(existing?.start) || '16:00')}">
          </div>
          <div class="field">
            <label>종료 시간 (00:00 ~ 23:59)</label>
            <input name="end" type="text" inputmode="numeric" maxlength="5" autocomplete="off" required placeholder="23:59" value="${escapeHtml(normalizeTimeString(existing?.end) || '18:00')}">
          </div>
        </div>
        <div class="field">
          <label>장소 / 메모 (선택)</label>
          <input name="place" type="text" placeholder="예: 학원명, 근무지, 과목" value="${escapeHtml(existing?.place || '')}">
        </div>
        <div class="field">
          <label>색상</label>
          <div class="row-gap" style="flex-wrap:wrap;">
            ${TT_COLORS.map(
              (c) =>
                `<button type="button" class="tt-color-swatch ${pickedColor === c.value ? 'active' : ''}" data-tt-color="${c.value}" title="${c.label}" style="background:${c.value};"></button>`,
            ).join('')}
          </div>
        </div>
        <div class="row-gap" style="justify-content:space-between;margin-top:12px;">
          ${existing ? `<button type="button" class="btn btn-danger btn-sm" id="btn-tt-delete">삭제</button>` : '<span></span>'}
          <div class="row-gap">
            <button type="button" class="btn btn-secondary btn-sm" data-modal-close>취소</button>
            <button type="submit" class="btn btn-sm" id="btn-tt-save">저장</button>
          </div>
        </div>
      </form>
    `,
  );

  modal.querySelectorAll('input[name="start"], input[name="end"]').forEach((input) => {
    input.addEventListener('input', () => {
      const formatted = formatTimeTyping(input.value);
      if (input.value !== formatted) input.value = formatted;
    });
    input.addEventListener('blur', () => {
      const norm = normalizeTimeString(input.value);
      if (norm) input.value = norm;
    });
  });

  modal.querySelectorAll('[data-tt-color]').forEach((btn) => {
    btn.addEventListener('click', () => {
      pickedColor = btn.dataset.ttColor;
      modal.querySelectorAll('[data-tt-color]').forEach((b) => {
        b.classList.toggle('active', b.dataset.ttColor === pickedColor);
      });
    });
  });

  modal.querySelector('#btn-tt-delete')?.addEventListener('click', async (e) => {
    if (!existing) return;
    if (!window.confirm(`'${existing.title}' 시간표 항목을 삭제할까요?`)) return;
    const delBtn = e.currentTarget;
    delBtn.disabled = true;
    try {
      const next = list.filter((it) => it.id !== existing.id);
      await saveTimetable(table, entityId, next);
      closeModal();
      showToast('시간표 항목이 삭제되었습니다.', 'info');
      if (typeof onSaved === 'function') onSaved(next);
    } catch (err) {
      showToast(err.message || '삭제 실패', 'error');
      delBtn.disabled = false;
    }
  });

  modal.querySelector('#tt-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const title = String(fd.get('title') || '').trim();
    const start = normalizeTimeString(fd.get('start'));
    const end = normalizeTimeString(fd.get('end'));
    const place = String(fd.get('place') || '').trim();
    const days = [...modal.querySelectorAll('input[name="days"]:checked')].map((el) => el.value);

    if (!title || days.length === 0) {
      showToast('일정명과 요일을 입력해 주세요.', 'error');
      return;
    }
    if (!start || !end) {
      showToast('시간은 00:00 ~ 23:59 형식으로 입력해 주세요.', 'error');
      return;
    }
    const sm = timeToMinutes(start);
    const em = timeToMinutes(end);
    if (sm === null || em === null || em <= sm) {
      showToast('종료 시간은 시작 시간보다 늦어야 합니다.', 'error');
      return;
    }

    const saveBtn = modal.querySelector('#btn-tt-save');
    saveBtn.disabled = true;
    saveBtn.textContent = '저장 중...';
    try {
      let next;
      if (existing) {
        next = list.map((it) =>
          it.id === existing.id
            ? { ...it, title, day: days[0], start, end, place, color: pickedColor }
            : it,
        );
      } else {
        const added = days.map((day) => ({
          id: makeEntryId(),
          title,
          day,
          start,
          end,
          place,
          color: pickedColor,
        }));
        next = [...list, ...added];
      }
      await saveTimetable(table, entityId, next);
      closeModal();
      showToast('시간표가 저장되었습니다.', 'success');
      if (typeof onSaved === 'function') onSaved(next);
    } catch (err) {
      showToast(err.message || '저장 실패', 'error');
      saveBtn.disabled = false;
      saveBtn.textContent = '저장';
    }
  });
}

/**
 * 상세 화면 내 시간표 추가/수정 버튼 연결
 */
export function bindTimetableSection(container, { table, entityId, ownerLabel, entries, onSaved }) {
  const openAdd = () =>
    openTimetableEntryModal({
      table,
      entityId,
      ownerLabel,
      entries,
      existing: null,
      onSaved,
    });

  container.querySelector('#btn-tt-add')?.addEventListener('click', openAdd);
  container.querySelector('#btn-tt-add-inline')?.addEventListener('click', openAdd);
  container.querySelectorAll('[data-tt-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = normalizeEntries(entries).find((it) => it.id === btn.dataset.ttEdit);
      if (!target) return;
      openTimetableEntryModal({
        table,
        entityId,
        ownerLabel,
        entries,
        existing: target,
        onSaved,
      });
    });
  });
}
