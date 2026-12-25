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
import { bindPushTargetPicker, buildPushTargetPickerHtml } from './push-target-picker.js';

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
          ${buildPushTargetPickerHtml('push')}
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
  const pushPicker = isAdmin() ? bindPushTargetPicker(container, subInfo, 'push') : null;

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
      if (pushPicker) {
        subInfo = await loadSubscribedMemberIds();
        pushPicker.setSubInfo(subInfo);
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
      if (pushPicker) {
        subInfo = await loadSubscribedMemberIds();
        pushPicker.setSubInfo(subInfo);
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
    const { targetRole, targetMemberIds } = pushPicker.getValue();
    const title = container.querySelector('#push-title').value.trim();
    const body = container.querySelector('#push-body').value.trim();
    const btn = container.querySelector('#btn-send-push');

    if (!title || !body) return;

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
      pushPicker.reset();
    } catch (err) {
      showToast(err.message, 'error', 3600);
    } finally {
      btn.disabled = false;
      btn.textContent = '푸시 발송하기';
    }
  });
}
