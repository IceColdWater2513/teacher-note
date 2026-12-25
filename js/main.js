import { state } from './core/state.js';
import { getCurrentTab, onRouteChange } from './core/router.js';
import { restoreAutoLogin } from './services/auth-service.js';
import { syncPushSubscriptionIfActive } from './services/push-service.js';
import { renderLoginView } from './ui/login-view.js';
import { renderAppView } from './ui/app-view.js';

const root = document.getElementById('app');

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register('./sw.js', { scope: './' });
  } catch (err) {
    console.warn('Service Worker registration failed:', err);
  }
}

async function renderCurrent() {
  if (state.session && state.activeMember && state.role) {
    state.currentTab = getCurrentTab();
    await renderAppView(root, {
      onLogout: () => {
        renderCurrent();
      },
    });
  } else {
    await renderLoginView(root, {
      onLoginSuccess: () => {
        renderCurrent();
      },
    });
  }
}

async function bootstrap() {
  // 페이지 로드 시 알림 권한 요청은 절대 호출하지 않음 (버튼 클릭 전용)
  registerServiceWorker();

  onRouteChange((tab) => {
    state.currentTab = tab;
    if (state.session && state.activeMember && state.role) {
      renderCurrent();
    }
  });

  const loggedIn = await restoreAutoLogin();
  if (loggedIn && state.activeMember?.id) {
    // 권한 팝업 없이 기존 구독 기기의 member_id / role만 동기화
    syncPushSubscriptionIfActive(state.activeMember.id);
  }

  await renderCurrent();
}

bootstrap();
