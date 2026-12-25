import { state } from '../core/state.js';
import { navigateToTab } from '../core/router.js';
import { signOutLocal } from '../services/auth-service.js';
import {
  disablePushNotifications,
  enablePushNotifications,
  getExistingSubscription,
  isIosDevice,
  isPushSupported,
  isStandalonePwa,
  sendPushNotification,
} from '../services/push-service.js';
import { escapeHtml, showToast } from './components.js';

const TABS = [
  { id: 'home', icon: '🏠', label: '홈' },
  { id: 'attendance', icon: '✅', label: '출석' },
  { id: 'students', icon: '👥', label: '학생' },
  { id: 'notes', icon: '🙏', label: '심방' },
  { id: 'settings', icon: '⚙️', label: '설정' },
];

function renderTabContent(tab) {
  const memberName = escapeHtml(state.activeMember?.display_name || '교사');
  const isAdmin = state.role === 'admin';

  if (tab === 'home') {
    return `
      <section class="card">
        <h2 class="card-title">${memberName} 선생님, 환영합니다</h2>
        <p class="card-desc">
          이 기기에서는 앱을 다시 열면 자동으로 <strong>${memberName}</strong>님으로 로그인됩니다.
          다른 교사로 바꾸려면 상단의 <strong>사용자 변경</strong> 버튼을 눌러 주세요.
        </p>
      </section>
      <section class="card">
        <h3 class="card-title">다음 개발 예정</h3>
        <p class="card-desc">
          세부 테이블·기능·권한 요구사항을 전달해 주시면 출석 체크, 학생 명단, 심방/기도제목 화면을 바로 연결합니다.
        </p>
      </section>
    `;
  }

  if (tab === 'attendance') {
    return `
      <section class="card">
        <h2 class="card-title">출석 체크</h2>
        <p class="card-desc">날짜·반별 출석 체크 및 체크 교사(<code>checked_by_member_id</code>) 기록 화면이 이곳에 구현됩니다.</p>
      </section>
    `;
  }

  if (tab === 'students') {
    return `
      <section class="card">
        <h2 class="card-title">학생 명단</h2>
        <p class="card-desc">
          전체 교사는 명단 조회가 가능하며, ${isAdmin ? '현재 <strong>임원 권한</strong>으로 추가·수정·삭제가 가능합니다.' : '추가·수정·삭제는 임원 권한에서 가능합니다.'}
        </p>
      </section>
    `;
  }

  if (tab === 'notes') {
    return `
      <section class="card">
        <h2 class="card-title">심방 · 기도제목</h2>
        <p class="card-desc">심방 및 기도제목 기록(작성 교사 <code>author_member_id</code> 표시) 화면이 이곳에 구현됩니다.</p>
      </section>
    `;
  }

  // settings tab
  const iosNeedsInstall = isIosDevice() && !isStandalonePwa();
  return `
    <section class="card">
      <div class="row-between">
        <div>
          <h2 class="card-title">${memberName} 선생님</h2>
          <p class="card-desc">현재 권한: <strong>${isAdmin ? '임원 교사 (admin)' : '일반 교사 (teacher)'}</strong></p>
        </div>
        <button id="btn-switch-user" type="button" class="btn btn-secondary btn-sm">사용자 변경</button>
      </div>
      <div class="stack-sm">
        <button id="btn-logout" type="button" class="btn btn-danger">이 기기에서 로그아웃</button>
      </div>
    </section>

    <section class="card">
      <h3 class="card-title">푸시 알림 설정</h3>
      ${
        iosNeedsInstall
          ? `<div class="alert alert-info">
               iPhone/iPad에서는 하단 <strong>공유 버튼 → 홈 화면에 추가</strong>로 앱을 설치한 뒤 실행해야 푸시 알림을 받을 수 있습니다.
             </div>`
          : ''
      }
      <p id="push-status" class="card-desc">알림 상태를 확인하는 중...</p>
      <div class="stack-sm">
        <button id="btn-enable-push" type="button" class="btn btn-primary" hidden>알림 켜기</button>
        <button id="btn-disable-push" type="button" class="btn btn-secondary" hidden>알림 끄기</button>
      </div>
    </section>

    ${
      isAdmin
        ? `
      <section class="card">
        <h3 class="card-title">임원 전용: 푸시 알림 발송</h3>
        <form id="push-send-form" class="stack-sm">
          <div class="field">
            <label for="push-target">수신 대상</label>
            <select id="push-target">
              <option value="all">전체 교사</option>
              <option value="teacher">일반 교사만</option>
              <option value="admin">임원 교사만</option>
            </select>
          </div>
          <div class="field">
            <label for="push-title">제목</label>
            <input id="push-title" type="text" placeholder="예: 이번 주 교사회의 안내" required>
          </div>
          <div class="field">
            <label for="push-body">내용</label>
            <textarea id="push-body" rows="3" placeholder="알림 내용을 입력하세요" required></textarea>
          </div>
          <button id="btn-send-push" type="submit" class="btn btn-primary">푸시 발송하기</button>
        </form>
      </section>
    `
        : ''
    }
  `;
}

export async function renderAppView(root, { onLogout }) {
  const tab = state.currentTab;
  const isAdmin = state.role === 'admin';
  const memberName = escapeHtml(state.activeMember?.display_name || '교사');

  root.innerHTML = `
    <header class="app-header">
      <div class="app-header-inner">
        <h1 class="header-title">2027 교사수첩</h1>
        <div class="header-user">
          <span class="role-badge ${isAdmin ? 'admin' : ''}">
            ${memberName} · ${isAdmin ? '임원' : '교사'}
          </span>
          <button id="header-switch-user" type="button" class="header-switch-btn">사용자 변경</button>
        </div>
      </div>
    </header>

    <main class="app-main">
      ${renderTabContent(tab)}
    </main>

    <nav class="tabbar" aria-label="주요 메뉴">
      <div class="tabbar-inner">
        ${TABS.map(
          (t) => `
          <button
            type="button"
            class="tab-btn ${t.id === tab ? 'active' : ''}"
            data-tab="${t.id}"
            aria-current="${t.id === tab ? 'page' : 'false'}"
          >
            <span class="tab-icon" aria-hidden="true">${t.icon}</span>
            <span>${t.label}</span>
          </button>
        `,
        ).join('')}
      </div>
    </nav>
  `;

  root.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      navigateToTab(btn.dataset.tab);
    });
  });

  const handleSwitchOrLogout = async () => {
    await signOutLocal();
    showToast('이 기기에서 로그아웃되었습니다.', 'info');
    onLogout();
  };

  root
    .querySelector('#header-switch-user')
    ?.addEventListener('click', handleSwitchOrLogout);
  root
    .querySelector('#btn-switch-user')
    ?.addEventListener('click', handleSwitchOrLogout);
  root
    .querySelector('#btn-logout')
    ?.addEventListener('click', handleSwitchOrLogout);

  if (tab === 'settings') {
    await bindSettingsHandlers(root);
  }
}

async function bindSettingsHandlers(root) {
  const statusEl = root.querySelector('#push-status');
  const enableBtn = root.querySelector('#btn-enable-push');
  const disableBtn = root.querySelector('#btn-disable-push');

  const refreshPushUi = async () => {
    if (!isPushSupported()) {
      statusEl.textContent = '이 브라우저는 웹 푸시 알림을 지원하지 않습니다.';
      enableBtn.hidden = true;
      disableBtn.hidden = true;
      return;
    }

    const sub = await getExistingSubscription();
    if (Notification.permission === 'denied') {
      statusEl.textContent =
        '브라우저 설정에서 알림이 차단되어 있습니다. 사이트 설정에서 허용해 주세요.';
      enableBtn.hidden = true;
      disableBtn.hidden = true;
      return;
    }

    if (sub && Notification.permission === 'granted') {
      statusEl.textContent = '이 기기에서 푸시 알림을 수신 중입니다.';
      enableBtn.hidden = true;
      disableBtn.hidden = false;
    } else {
      statusEl.textContent = '아직 알림이 꺼져 있습니다. 아래 버튼을 눌러 직접 켜 주세요.';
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
    } catch (err) {
      showToast(err.message || '알림 해제 중 오류가 발생했습니다.', 'error');
    } finally {
      disableBtn.disabled = false;
    }
  });

  const sendForm = root.querySelector('#push-send-form');
  sendForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const targetRole = root.querySelector('#push-target').value;
    const title = root.querySelector('#push-title').value.trim();
    const body = root.querySelector('#push-body').value.trim();
    const btn = root.querySelector('#btn-send-push');

    if (!title || !body) {
      showToast('제목과 내용을 입력해 주세요.', 'error');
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
      });
      showToast(
        `발송 완료 (성공 ${res.sent} / 실패 ${res.failed} / 정리 ${res.cleaned})`,
        'success',
        3600,
      );
      sendForm.reset();
    } catch (err) {
      showToast(err.message || '푸시 발송 실패', 'error', 3600);
    } finally {
      btn.disabled = false;
      btn.textContent = '푸시 발송하기';
    }
  });
}
