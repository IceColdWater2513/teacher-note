import { state } from '../core/state.js';
import { navigateTo } from '../core/router.js';
import {
  changeMyPin,
  listMemberPinStatuses,
  refreshMyPinStatus,
  resetMemberPin,
  signOutLocal,
} from '../services/auth-service.js';
import {
  loadMyPushPrefs,
  saveMyPushPrefs,
} from '../services/db-service.js';
import {
  PUSH_PREF_GROUPS,
  disablePushNotifications,
  enablePushNotifications,
  getExistingSubscription,
  isIosDevice,
  isPushSupported,
  isStandalonePwa,
  loadSubscribedMemberIds,
  sendPushNotification,
} from '../services/push-service.js';
import { adminBadgeHtml, escapeHtml, isAdmin, isRealAdmin, showToast } from './components.js';
import { invalidateUnreadBadgeCache } from './notifications-panel.js';
import { bindPushTargetPicker, buildPushTargetPickerHtml } from './push-target-picker.js';
import { renderSettingsExcelAndRollover } from './settings-excel.js';

export async function renderSettingsView(container, { onLogout }) {
  const memberName = escapeHtml(state.activeMember?.display_name || '교사');
  const iosNeedsInstall = isIosDevice() && !isStandalonePwa();
  let [subInfo, pinStatusMap, myPushPrefs] = await Promise.all([
    isAdmin() ? loadSubscribedMemberIds() : Promise.resolve({ loaded: false, memberIds: new Set() }),
    isAdmin() ? listMemberPinStatuses() : Promise.resolve(new Map()),
    loadMyPushPrefs(state.activeMember?.id),
    refreshMyPinStatus(state.activeMember?.id),
  ]);
  const prefMetaByKey = new Map(
    PUSH_PREF_GROUPS.flatMap((g) => g.items).map((it) => [it.key, it]),
  );
  const isPrefOn = (prefs, key) => {
    const meta = prefMetaByKey.get(key);
    return meta?.defaultOff ? prefs[key] === true : prefs[key] !== false;
  };

  container.innerHTML = `
    <section class="card card-strong">
      <div class="card-header">
        <h2 class="card-title">사용자 및 기기 설정</h2>
      </div>
      <dl class="kv-grid">
        <dt>로그인 사용자</dt><dd><strong>${memberName}T</strong></dd>
        <dt>권한 구분</dt><dd>${
          isRealAdmin()
            ? state.previewAsTeacher
              ? `임원 교사 (admin) <span class="badge badge-warning">일반교사 미리보기 중</span>`
              : `임원 교사 (admin) ${adminBadgeHtml()}`
            : '일반 교사 (teacher)'
        }</dd>
        <dt>담당 분반</dt><dd>${escapeHtml(state.activeMember?.class_name || '미지정')}</dd>
      </dl>
      <div class="row-gap" style="margin-top:12px;">
        ${
          isRealAdmin()
            ? `<button id="btn-toggle-teacher-preview" type="button" class="btn ${state.previewAsTeacher ? '' : 'btn-secondary'}">${state.previewAsTeacher ? '임원 모드로 복귀' : '일반교사 모드로 보기'}</button>`
            : ''
        }
        <button id="btn-switch-user" type="button" class="btn btn-secondary">사용자 변경</button>
        <button id="btn-logout" type="button" class="btn btn-danger">이 기기에서 로그아웃</button>
      </div>
      ${
        isRealAdmin()
          ? `<p class="meta-line">※ <strong>일반교사 모드로 보기</strong>는 실제 임원 권한을 유지한 채 화면 표시만 일반 교사 기준으로 전환합니다. (새로고침 시 임원 모드로 복귀)</p>`
          : ''
      }
      <p class="meta-line">※ 로그아웃 및 사용자 변경은 현재 기기에서만 해제되며 다른 교사 기기 로그인은 유지됩니다.</p>
    </section>

    <section class="card">
      <div class="card-header">
        <h3 class="card-title">내 4자리 비밀번호(PIN) 변경</h3>
      </div>
      ${
        state.isDefaultPin
          ? `<div class="alert alert-warning">현재 초기 비밀번호(<strong>0000</strong>)를 사용 중입니다. 본인만의 숫자 4자리로 변경해 주세요.</div>`
          : ''
      }
      <form id="pin-change-form">
        <div class="form-grid-2">
          <div class="field">
            <label for="pin-cur">현재 비밀번호 (4자리)</label>
            <input id="pin-cur" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required placeholder="현재 숫자 4자리 (초기 0000)">
          </div>
          <div class="field">
            <label for="pin-new">새 비밀번호 (4자리)</label>
            <input id="pin-new" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required placeholder="새 숫자 4자리">
          </div>
        </div>
        <div class="field">
          <label for="pin-confirm">새 비밀번호 확인 (4자리)</label>
          <input id="pin-confirm" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required placeholder="새 숫자 4자리 다시 입력">
        </div>
        <button type="submit" class="btn btn-sm" id="btn-pin-change">비밀번호 변경</button>
      </form>
    </section>

    ${
      isAdmin()
        ? `
      <section class="card card-admin">
        <div class="card-header">
          <div class="row-gap">${adminBadgeHtml()}<h3 class="card-title">교사 비밀번호(PIN) 0000 초기화</h3></div>
        </div>
        <p class="card-desc" style="margin-bottom:8px;">비밀번호를 잊어버린 교사의 PIN을 초기값(<strong>0000</strong>)으로 초기화합니다.</p>
        <div class="push-member-grid" id="pin-reset-grid">
          ${state.members
            .map((m) => {
              const st = pinStatusMap.get(m.id);
              const isDef = !st || st.is_default_pin;
              return `
                <div class="list-row row-between" style="padding:7px 9px;">
                  <div>
                    <strong>${escapeHtml(m.display_name)}T</strong>
                    <span class="badge ${isDef ? 'badge-warning' : 'badge-success'}" style="margin-left:4px;">${isDef ? '초기(0000)' : '변경됨'}</span>
                  </div>
                  <button type="button" class="btn btn-secondary btn-xs" data-pin-reset="${m.id}" data-pin-name="${escapeHtml(m.display_name)}">초기화</button>
                </div>
              `;
            })
            .join('')}
        </div>
      </section>
    `
        : ''
    }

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

      <div class="push-prefs-section">
        <div class="row-between" style="margin-bottom:8px;">
          <strong style="font-size:0.9rem;">알림 항목별 수신 설정 (ON / OFF)</strong>
          <div class="row-gap">
            <button type="button" class="btn btn-secondary btn-xs" id="btn-prefs-all-on">전체 ON</button>
            <button type="button" class="btn btn-secondary btn-xs" id="btn-prefs-all-off">전체 OFF</button>
          </div>
        </div>
        <div id="push-prefs-list">
          ${PUSH_PREF_GROUPS.map((group) => {
            const visibleItems = group.items.filter((it) => !it.adminOnly || isAdmin());
            if (visibleItems.length === 0) return '';
            return `
              <div class="push-prefs-group">
                <div class="push-prefs-group-title">${escapeHtml(group.title)}</div>
                ${visibleItems
                  .map((it) => {
                    const isOn = isPrefOn(myPushPrefs, it.key);
                    return `
                      <div class="push-prefs-row">
                        <div class="push-prefs-info">
                          <div class="push-prefs-label">${escapeHtml(it.label)}${it.adminOnly ? ` ${adminBadgeHtml('임원')}` : ''}</div>
                          <div class="meta-line">${escapeHtml(it.desc)}</div>
                        </div>
                        <button
                          type="button"
                          class="push-pref-toggle ${isOn ? 'is-on' : 'is-off'}"
                          data-pref-key="${escapeHtml(it.key)}"
                          aria-pressed="${isOn ? 'true' : 'false'}"
                        >${isOn ? 'ON' : 'OFF'}</button>
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            `;
          }).join('')}
        </div>
        <p class="meta-line" style="margin-top:8px;">※ 끈 항목은 기기 푸시 알림만 오지 않으며, 공지사항 상단 알림 목록에는 계속 기록됩니다. 이 설정은 내 계정에 저장되어 기기를 바꿔도 유지됩니다.</p>
      </div>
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

    <div id="settings-excel-mount"></div>
  `;

  const doSwitchUser = async () => {
    await signOutLocal();
    showToast('사용자를 변경하려면 다시 로그인해 주세요.', 'info');
    onLogout();
  };

  const doFullLogout = async () => {
    // 공용 기기에서 로그아웃 시 이전 교사 푸시 알림 수신을 함께 해제
    await disablePushNotifications().catch(() => undefined);
    await signOutLocal();
    showToast('이 기기에서 로그아웃 및 알림 연결이 해제되었습니다.', 'info');
    onLogout();
  };

  container.querySelector('#btn-toggle-teacher-preview')?.addEventListener('click', () => {
    state.previewAsTeacher = !state.previewAsTeacher;
    invalidateUnreadBadgeCache();
    showToast(
      state.previewAsTeacher
        ? '일반교사 모드로 전환했습니다.'
        : '임원 모드로 복귀했습니다.',
      'info',
    );
    navigateTo('settings', null, { kind: 'tab' });
  });
  container.querySelector('#btn-switch-user')?.addEventListener('click', doSwitchUser);
  container.querySelector('#btn-logout')?.addEventListener('click', doFullLogout);

  container.querySelector('#pin-change-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const cur = container.querySelector('#pin-cur').value.trim();
    const next = container.querySelector('#pin-new').value.trim();
    const conf = container.querySelector('#pin-confirm').value.trim();
    const btn = container.querySelector('#btn-pin-change');

    if (!/^\d{4}$/.test(cur) || !/^\d{4}$/.test(next)) {
      showToast('비밀번호는 숫자 4자리로 입력해 주세요.', 'error');
      return;
    }
    if (next !== conf) {
      showToast('새 비밀번호와 확인 입력이 일치하지 않습니다.', 'error');
      return;
    }
    btn.disabled = true;
    btn.textContent = '변경 중...';
    try {
      await changeMyPin(state.activeMember?.id, cur, next);
      showToast('비밀번호가 변경되었습니다.', 'success');
      await renderSettingsView(container, { onLogout });
    } catch (err) {
      showToast(err.message, 'error', 3600);
      btn.disabled = false;
      btn.textContent = '비밀번호 변경';
    }
  });

  container.querySelectorAll('[data-pin-reset]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const mid = btn.dataset.pinReset;
      const mname = btn.dataset.pinName || '교사';
      if (!window.confirm(`${mname}T의 비밀번호(PIN)를 초기값 '0000'으로 초기화할까요?`)) return;
      btn.disabled = true;
      try {
        await resetMemberPin(mid);
        showToast(`${mname}T 비밀번호가 0000으로 초기화되었습니다.`, 'success');
        await renderSettingsView(container, { onLogout });
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
      }
    });
  });

  renderSettingsExcelAndRollover(container.querySelector('#settings-excel-mount'), {
    onReloadSettings: () => {
      // 기준 연도 변경 시 헤더까지 함께 갱신되도록 설정 탭 재렌더
      navigateTo('settings', null, { kind: 'tab' });
    },
  });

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

  const updatePrefToggleUi = (btn, isOn) => {
    btn.classList.toggle('is-on', isOn);
    btn.classList.toggle('is-off', !isOn);
    btn.setAttribute('aria-pressed', isOn ? 'true' : 'false');
    btn.textContent = isOn ? 'ON' : 'OFF';
  };

  container.querySelectorAll('[data-pref-key]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const key = btn.dataset.prefKey;
      const curOn = isPrefOn(myPushPrefs, key);
      const nextOn = !curOn;
      const prevPrefs = { ...myPushPrefs };
      myPushPrefs = { ...myPushPrefs, [key]: nextOn };
      updatePrefToggleUi(btn, nextOn);
      btn.disabled = true;
      try {
        await saveMyPushPrefs(state.activeMember?.id, myPushPrefs);
      } catch (err) {
        myPushPrefs = prevPrefs;
        updatePrefToggleUi(btn, curOn);
        showToast(err.message || '알림 설정 저장 실패', 'error');
      } finally {
        btn.disabled = false;
      }
    });
  });

  const setAllPrefs = async (val) => {
    const buttons = [...container.querySelectorAll('[data-pref-key]')];
    if (buttons.length === 0) return;
    const prevPrefs = { ...myPushPrefs };
    const nextPrefs = { ...myPushPrefs };
    buttons.forEach((b) => {
      nextPrefs[b.dataset.prefKey] = val;
      updatePrefToggleUi(b, val);
      b.disabled = true;
    });
    myPushPrefs = nextPrefs;
    try {
      await saveMyPushPrefs(state.activeMember?.id, myPushPrefs);
      showToast(val ? '모든 푸시 알림을 켰습니다.' : '모든 푸시 알림을 껐습니다.', 'success');
    } catch (err) {
      myPushPrefs = prevPrefs;
      buttons.forEach((b) => updatePrefToggleUi(b, isPrefOn(prevPrefs, b.dataset.prefKey)));
      showToast(err.message || '알림 설정 저장 실패', 'error');
    } finally {
      buttons.forEach((b) => (b.disabled = false));
    }
  };
  container.querySelector('#btn-prefs-all-on')?.addEventListener('click', () => setAllPrefs(true));
  container.querySelector('#btn-prefs-all-off')?.addEventListener('click', () => setAllPrefs(false));

  enableBtn?.addEventListener('click', async () => {
    enableBtn.disabled = true;
    try {
      await enablePushNotifications(state.activeMember?.id || null);
      showToast('푸시 알림이 켜졌습니다.', 'success');
      await refreshPushUi();

  const updatePrefToggleUi = (btn, isOn) => {
    btn.classList.toggle('is-on', isOn);
    btn.classList.toggle('is-off', !isOn);
    btn.setAttribute('aria-pressed', isOn ? 'true' : 'false');
    btn.textContent = isOn ? 'ON' : 'OFF';
  };

  container.querySelectorAll('[data-pref-key]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const key = btn.dataset.prefKey;
      const curOn = isPrefOn(myPushPrefs, key);
      const nextOn = !curOn;
      const prevPrefs = { ...myPushPrefs };
      myPushPrefs = { ...myPushPrefs, [key]: nextOn };
      updatePrefToggleUi(btn, nextOn);
      btn.disabled = true;
      try {
        await saveMyPushPrefs(state.activeMember?.id, myPushPrefs);
      } catch (err) {
        myPushPrefs = prevPrefs;
        updatePrefToggleUi(btn, curOn);
        showToast(err.message || '알림 설정 저장 실패', 'error');
      } finally {
        btn.disabled = false;
      }
    });
  });

  const setAllPrefs = async (val) => {
    const buttons = [...container.querySelectorAll('[data-pref-key]')];
    if (buttons.length === 0) return;
    const prevPrefs = { ...myPushPrefs };
    const nextPrefs = { ...myPushPrefs };
    buttons.forEach((b) => {
      nextPrefs[b.dataset.prefKey] = val;
      updatePrefToggleUi(b, val);
      b.disabled = true;
    });
    myPushPrefs = nextPrefs;
    try {
      await saveMyPushPrefs(state.activeMember?.id, myPushPrefs);
      showToast(val ? '모든 푸시 알림을 켰습니다.' : '모든 푸시 알림을 껐습니다.', 'success');
    } catch (err) {
      myPushPrefs = prevPrefs;
      buttons.forEach((b) => updatePrefToggleUi(b, isPrefOn(prevPrefs, b.dataset.prefKey)));
      showToast(err.message || '알림 설정 저장 실패', 'error');
    } finally {
      buttons.forEach((b) => (b.disabled = false));
    }
  };
  container.querySelector('#btn-prefs-all-on')?.addEventListener('click', () => setAllPrefs(true));
  container.querySelector('#btn-prefs-all-off')?.addEventListener('click', () => setAllPrefs(false));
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

  const updatePrefToggleUi = (btn, isOn) => {
    btn.classList.toggle('is-on', isOn);
    btn.classList.toggle('is-off', !isOn);
    btn.setAttribute('aria-pressed', isOn ? 'true' : 'false');
    btn.textContent = isOn ? 'ON' : 'OFF';
  };

  container.querySelectorAll('[data-pref-key]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const key = btn.dataset.prefKey;
      const curOn = isPrefOn(myPushPrefs, key);
      const nextOn = !curOn;
      const prevPrefs = { ...myPushPrefs };
      myPushPrefs = { ...myPushPrefs, [key]: nextOn };
      updatePrefToggleUi(btn, nextOn);
      btn.disabled = true;
      try {
        await saveMyPushPrefs(state.activeMember?.id, myPushPrefs);
      } catch (err) {
        myPushPrefs = prevPrefs;
        updatePrefToggleUi(btn, curOn);
        showToast(err.message || '알림 설정 저장 실패', 'error');
      } finally {
        btn.disabled = false;
      }
    });
  });

  const setAllPrefs = async (val) => {
    const buttons = [...container.querySelectorAll('[data-pref-key]')];
    if (buttons.length === 0) return;
    const prevPrefs = { ...myPushPrefs };
    const nextPrefs = { ...myPushPrefs };
    buttons.forEach((b) => {
      nextPrefs[b.dataset.prefKey] = val;
      updatePrefToggleUi(b, val);
      b.disabled = true;
    });
    myPushPrefs = nextPrefs;
    try {
      await saveMyPushPrefs(state.activeMember?.id, myPushPrefs);
      showToast(val ? '모든 푸시 알림을 켰습니다.' : '모든 푸시 알림을 껐습니다.', 'success');
    } catch (err) {
      myPushPrefs = prevPrefs;
      buttons.forEach((b) => updatePrefToggleUi(b, isPrefOn(prevPrefs, b.dataset.prefKey)));
      showToast(err.message || '알림 설정 저장 실패', 'error');
    } finally {
      buttons.forEach((b) => (b.disabled = false));
    }
  };
  container.querySelector('#btn-prefs-all-on')?.addEventListener('click', () => setAllPrefs(true));
  container.querySelector('#btn-prefs-all-off')?.addEventListener('click', () => setAllPrefs(false));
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
