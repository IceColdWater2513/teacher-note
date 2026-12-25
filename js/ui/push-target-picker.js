import { state } from '../core/state.js';
import { escapeHtml } from './components.js';

/**
 * 수신 대상 선택 드롭다운 + '일부 교사 선택' 체크박스 그리드 공용 컴포넌트
 * (설정 탭 직접 발송, 공지사항 푸시 발송 모달에서 공통 사용)
 */
export function buildPushTargetPickerHtml(prefix = 'push') {
  return `
    <div class="field">
      <label for="${prefix}-target">수신 대상</label>
      <select id="${prefix}-target">
        <option value="all">전체 교사</option>
        <option value="teacher">일반 교사만</option>
        <option value="admin">임원 교사만</option>
        <option value="selected">일부 교사 선택</option>
      </select>
    </div>
    <div id="${prefix}-member-picker" class="field push-member-picker" hidden>
      <div class="row-between" style="flex-wrap:wrap;gap:6px;">
        <strong id="${prefix}-selected-count" style="font-size:0.84rem;">발송 대상 교사 선택 (0명)</strong>
        <div class="row-gap">
          <button type="button" class="btn btn-secondary btn-sm" id="${prefix}-sel-all">전체 선택</button>
          <button type="button" class="btn btn-secondary btn-sm" id="${prefix}-sel-sub">알림ON만 선택</button>
          <button type="button" class="btn btn-secondary btn-sm" id="${prefix}-sel-none">선택 해제</button>
        </div>
      </div>
      <div id="${prefix}-member-grid" class="push-member-grid"></div>
      <p class="meta-line" style="margin-top:6px;">※ 알림ON 표시가 없는 교사는 아직 해당 기기에서 알림을 켜지 않아 발송되지 않습니다.</p>
    </div>
  `;
}

export function bindPushTargetPicker(root, initialSubInfo, prefix = 'push') {
  let subInfo = initialSubInfo || { loaded: false, memberIds: new Set() };
  const targetSel = root.querySelector(`#${prefix}-target`);
  const pickerEl = root.querySelector(`#${prefix}-member-picker`);
  const gridEl = root.querySelector(`#${prefix}-member-grid`);
  const countEl = root.querySelector(`#${prefix}-selected-count`);
  const selSubBtn = root.querySelector(`#${prefix}-sel-sub`);
  const selectedIds = new Set();

  const updateSummary = () => {
    if (!countEl || !gridEl) return;
    countEl.textContent = `발송 대상 교사 선택 (${selectedIds.size}명)`;
    gridEl.querySelectorAll('.push-member-item').forEach((item) => {
      const cb = item.querySelector('input[type="checkbox"]');
      const checked = cb && selectedIds.has(cb.value);
      if (cb) cb.checked = Boolean(checked);
      item.classList.toggle('selected', Boolean(checked));
    });
  };

  const renderGrid = () => {
    if (!gridEl) return;
    if (selSubBtn) selSubBtn.hidden = !subInfo.loaded;
    gridEl.innerHTML = state.members
      .map((m) => {
        const isSub = subInfo.memberIds.has(m.id);
        const badge = subInfo.loaded
          ? isSub
            ? `<span class="badge badge-success">알림ON</span>`
            : `<span class="badge">미구독</span>`
          : '';
        return `
          <label class="push-member-item ${selectedIds.has(m.id) ? 'selected' : ''}">
            <span class="push-member-item-left">
              <input type="checkbox" value="${escapeHtml(m.id)}" ${selectedIds.has(m.id) ? 'checked' : ''}>
              <span class="push-member-name">${escapeHtml(m.display_name)}T</span>
            </span>
            ${badge}
          </label>
        `;
      })
      .join('');

    gridEl.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
      cb.addEventListener('change', () => {
        if (cb.checked) selectedIds.add(cb.value);
        else selectedIds.delete(cb.value);
        updateSummary();
      });
    });
    updateSummary();
  };

  const syncVisibility = () => {
    if (!pickerEl || !targetSel) return;
    pickerEl.hidden = targetSel.value !== 'selected';
  };

  renderGrid();
  syncVisibility();

  targetSel?.addEventListener('change', syncVisibility);
  root.querySelector(`#${prefix}-sel-all`)?.addEventListener('click', () => {
    state.members.forEach((m) => selectedIds.add(m.id));
    updateSummary();
  });
  root.querySelector(`#${prefix}-sel-sub`)?.addEventListener('click', () => {
    selectedIds.clear();
    state.members.forEach((m) => {
      if (subInfo.memberIds.has(m.id)) selectedIds.add(m.id);
    });
    updateSummary();
  });
  root.querySelector(`#${prefix}-sel-none`)?.addEventListener('click', () => {
    selectedIds.clear();
    updateSummary();
  });

  return {
    getValue() {
      const targetRole = targetSel ? targetSel.value : 'all';
      return {
        targetRole,
        targetMemberIds: targetRole === 'selected' ? [...selectedIds] : [],
      };
    },
    setSubInfo(nextSubInfo) {
      subInfo = nextSubInfo || { loaded: false, memberIds: new Set() };
      renderGrid();
    },
    reset() {
      selectedIds.clear();
      if (targetSel) targetSel.value = 'all';
      updateSummary();
      syncVisibility();
    },
  };
}
