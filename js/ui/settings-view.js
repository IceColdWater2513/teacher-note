import { state } from '../core/state.js';
import { signOutLocal } from '../services/auth-service.js';
import {
  disablePushNotifications,
  enablePushNotifications,
  getExistingSubscription,
  isIosDevice,
  isPushSupported,
  isStandalonePwa,
  loadSubscribedMemberIds,
  sendPushNotification,
} from '../services/push-service.js';
import { adminBadgeHtml, escapeHtml, isAdmin, showToast } from './components.js';

export async function renderSettingsView(container, { onLogout }) {
  const memberName = escapeHtml(state.activeMember?.display_name || '교사');
  const iosNeedsInstall = isIosDevice() && !isStandalonePwa();
  let subInfo = isAdmin()
    ? await loadSubscribedMemberIds()
    : { loaded: false, memberIds: new Set() };

  container.innerHTML = `
    <section class="card card-strong">
      <div class="card-header">
        <h2 class="card-title">사용자 및 기기 설정</h2>
      </div>
      <dl class="kv-grid">
        <dt>로그인 사용자</dt><dd><strong>${memberName}T</strong></dd>
        <dt>권한 구분</dt><dd>${isAdmin() ? `임원 교사 (admin) ${adminBadgeHtml()}` : '일반 교사 (teacher)'}</dd>
        <dt>담당 분반</dt><dd>${escapeHtml(state.activeMember?.class_name || '미지정')}</dd>
      </dl>
      <div class="row-gap" style="margin-top:12px;">
        <button id="btn-switch-user" type="button" class="btn btn-secondary">사용자 변경</button>
        <button id="btn-logout" type="button" class="btn btn-danger">이 기기에서 로그아웃</button>
      </div>
      <p class="meta-line">※ 로그아웃 및 사용자 변경은 현재 기기에서만 해제되며 다른 교사 기기 로그인은 유지됩니다.</p>
    </section>

    <section class="card">
      <div class="card-header">
        <h3 class="card-title">웹 푸시 알림 설정</h3>
      </div>
      ${
        iosNeedsInstall
          ? `<div class="alert alert-info">
               iPhone / iPad Safari에서는 하단 <strong>공유 버튼 → 홈 화면에 추가</strong>로 앱을 설치한 뒤 실행해야 푸시 알림을 켤 수 있습니다.
             </div>`
          : ''
      }
      <p id="push-status" class="card-desc">알림 상태를 확인하는 중...</p>
      <div class="row-gap" style="margin-top:10px;">
        <button id="btn-enable-push" type="button" class="btn" hidden>알림 켜기</button>
        <button id="btn-disable-push" type="button" class="btn btn-secondary" hidden>알림 끄기</button>
      </div>
      <p class="meta-line">※ 매주 월요일 오전 8시에 지난 주일 출석부 미완료 항목이 있으면 자동으로 알림을 보냅니다.</p>
    </section>

    ${
      isAdmin()
        ? `
      <section class="card card-admin">
        <div class="card-header">
          <div class="row-gap">${adminBadgeHtml()}<h3 class="card-title">교사 푸시 알림 직접 발송</h3></div>
        </div>
        <form id="push-send-form">
          <div class="field">
            <label for="push-target">수신 대상</label>
            <select id="push-target">
              <option value="all">전체 교사</option>
              <option value="teacher">일반 교사만</option>
              <option value="admin">임원 교사만</option>
              <option value="selected">일부 교사 선택</option>
            </select>
          </div>
          <div id="push-member-picker" class="field push-member-picker" hidden>
            <div class="row-between" style="flex-wrap:wrap;gap:6px;">
              <strong id="push-selected-count" style="font-size:0.84rem;">발송 대상 교사 선택 (0명)</strong>
              <div class="row-gap">
                <button type="button" class="btn btn-secondary btn-sm" id="btn-push-sel-all">전체 선택</button>
                <button type="button" class="btn btn-secondary btn-sm" id="btn-push-sel-sub">알림ON만 선택</button>
                <button type="button" class="btn btn-secondary btn-sm" id="btn-push-sel-none">선택 해제</button>
              </div>
            </div>
            <div id="push-member-grid" class="push-member-grid"></div>
            <p class="meta-line" style="margin-top:6px;">※ 알림ON 표시가 없는 교사는 아직 해당 기기에서 알림을 켜지 않아 발송되지 않습니다.</p>
          </div>
          <div class="field">
            <label for="push-title">알림 제목</label>
            <input id="push-title" type="text" required placeholder="예: 이번 주 교사회의 안내">
          </div>
          <div class="field">
            <label for="push-body">알림 내용</label>
            <textarea id="push-body" rows="3" required placeholder="전달할 내용을 입력하세요"></textarea>
          </div>
          <button id="btn-send-push" type="submit" class="btn btn-block">푸시 발송하기</button>
        </form>
      </section>
    `
        : ''
    }
  `;

  const doSignOut = async () => {
    await signOutLocal();
    showToast('이 기기에서 로그아웃되었습니다.', 'info');
    onLogout();
  };

  container.querySelector('#btn-switch-user')?.addEventListener('click', doSignOut);
  container.querySelector('#btn-logout')?.addEventListener('click', doSignOut);

  const statusEl = container.querySelector('#push-status');
  const enableBtn = container.querySelector('#btn-enable-push');
  const disableBtn = container.querySelector('#btn-disable-push');
  const targetSel = container.querySelector('#push-target');
  const pickerEl = container.querySelector('#push-member-picker');
  const gridEl = container.querySelector('#push-member-grid');
  const countEl = container.querySelector('#push-selected-count');
  const selSubBtn = container.querySelector('#btn-push-sel-sub');

  const selectedIds = new Set();

  const updatePickerSummary = () => {
    if (!countEl || !gridEl) return;
    countEl.textContent = `발송 대상 교사 선택 (${selectedIds.size}명)`;
    gridEl.querySelectorAll('.push-member-item').forEach((item) => {
      const cb = item.querySelector('input[type="checkbox"]');
      const checked = cb && selectedIds.has(cb.value);
      if (cb) cb.checked = Boolean(checked);
      item.classList.toggle('selected', Boolean(checked));
    });
  };

  const renderMemberGrid = () => {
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
        updatePickerSummary();
      });
    });
    updatePickerSummary();
  };

  const syncPickerVisibility = () => {
    if (!pickerEl || !targetSel) return;
    pickerEl.hidden = targetSel.value !== 'selected';
  };

  if (isAdmin()) {
    renderMemberGrid();
    syncPickerVisibility();
    targetSel?.addEventListener('change', syncPickerVisibility);
    container.querySelector('#btn-push-sel-all')?.addEventListener('click', () => {
      state.members.forEach((m) => selectedIds.add(m.id));
      updatePickerSummary();
    });
    container.querySelector('#btn-push-sel-sub')?.addEventListener('click', () => {
      selectedIds.clear();
      state.members.forEach((m) => {
        if (subInfo.memberIds.has(m.id)) selectedIds.add(m.id);
      });
      updatePickerSummary();
    });
    container.querySelector('#btn-push-sel-none')?.addEventListener('click', () => {
      selectedIds.clear();
      updatePickerSummary();
    });
  }

  const refreshPushUi = async () => {
    if (!isPushSupported()) {
      statusEl.textContent = '이 브라우저는 웹 푸시 알림을 지원하지 않습니다.';
      enableBtn.hidden = true;
      disableBtn.hidden = true;
      return;
    }
    const sub = await getExistingSubscription();
    if (Notification.permission === 'denied') {
      statusEl.textContent = '브라우저 설정에서 알림이 차단되어 있습니다. 사이트 설정에서 허용해 주세요.';
      enableBtn.hidden = true;
      disableBtn.hidden = true;
      return;
    }
    if (sub && Notification.permission === 'granted') {
      statusEl.textContent = '이 기기에서 푸시 알림을 수신 중입니다.';
      enableBtn.hidden = true;
      disableBtn.hidden = false;
    } else {
      statusEl.textContent = '알림이 꺼져 있습니다. 아래 버튼을 직접 눌러 알림을 켜 주세요.';
      enableBtn.hidden = false;
      disableBtn.hidden = true;
    }
  };

  await refreshPushUi();

  enableBtn?.addEventListener('click', async () => {
    enableBtn.disabled = true;
    try {
      await enablePushNotifications(state.activeMember?.id || null);
      showToast('푸시 알림이 켜졌습니다.', 'success');
      await refreshPushUi();
      if (isAdmin()) {
        subInfo = await loadSubscribedMemberIds();
        renderMemberGrid();
      }
    } catch (err) {
      showToast(err.message || '알림을 켜지 못했습니다.', 'error', 3600);
    } finally {
      enableBtn.disabled = false;
    }
  });

  disableBtn?.addEventListener('click', async () => {
    disableBtn.disabled = true;
    try {
      await disablePushNotifications();
      showToast('이 기기의 알림이 꺼졌습니다.', 'info');
      await refreshPushUi();
      if (isAdmin()) {
        subInfo = await loadSubscribedMemberIds();
        renderMemberGrid();
      }
    } catch (err) {
      showToast(err.message || '알림 해제 실패', 'error');
    } finally {
      disableBtn.disabled = false;
    }
  });

  const sendForm = container.querySelector('#push-send-form');
  sendForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const targetRole = targetSel.value;
    const title = container.querySelector('#push-title').value.trim();
    const body = container.querySelector('#push-body').value.trim();
    const btn = container.querySelector('#btn-send-push');

    if (!title || !body) return;

    const targetMemberIds = targetRole === 'selected' ? [...selectedIds] : [];
    if (targetRole === 'selected' && targetMemberIds.length === 0) {
      showToast('발송할 교사를 1명 이상 선택해 주세요.', 'error');
      return;
    }

    btn.disabled = true;
    btn.textContent = '발송 중...';
    try {
      const res = await sendPushNotification({
        title,
        body,
        url: './',
        targetRole,
        targetMemberIds,
      });
      if (res.total === 0) {
        showToast('선택한 대상 중 알림을 켠 기기가 없습니다.', 'info', 3600);
      } else {
        showToast(`발송 완료 (성공 ${res.sent} / 실패 ${res.failed} / 정리 ${res.cleaned})`, 'success', 3600);
      }
      sendForm.reset();
      selectedIds.clear();
      updatePickerSummary();
      syncPickerVisibility();
    } catch (err) {
      showToast(err.message, 'error', 3600);
    } finally {
      btn.disabled = false;
      btn.textContent = '푸시 발송하기';
    }
  });
}
