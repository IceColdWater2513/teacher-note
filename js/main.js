import { state } from './core/state.js';
import { onRouteChange, parseRoute } from './core/router.js';
import { restoreAutoLogin } from './services/auth-service.js';
import { loadDirectories } from './services/db-service.js';
import { syncPushSubscriptionIfActive } from './services/push-service.js';
import { renderLoginView } from './ui/login-view.js';
import { renderAppShell } from './ui/app-shell.js';
import { closeModal, closePhotoLightbox, installPhotoLightboxDelegation } from './ui/components.js';
import { maybePromptPushOnEntry } from './ui/notifications-panel.js';

const root = document.getElementById('app');

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register('./sw.js', { scope: './' });
  } catch (err) {
    console.warn('Service Worker registration failed:', err);
  }
}

async function ensureDirectoriesLoaded() {
  if (state.members.length === 0 || state.students.length === 0) {
    await loadDirectories();
  }
}

async function renderCurrent() {
  if (state.session && state.activeMember && state.role) {
    const { tab, params } = parseRoute();
    state.currentTab = tab;
    state.routeParams = params;
    try {
      await ensureDirectoriesLoaded();
    } catch (err) {
      console.warn('Directory preload failed:', err);
    }
    await renderAppShell(root, {
      onLogout: () => {
        renderCurrent();
      },
    });
  } else {
    await renderLoginView(root, {
      onLoginSuccess: async () => {
        await loadDirectories().catch(() => undefined);
        renderCurrent();
      },
    });
  }
}

async function bootstrap() {
  // 페이지 로드 시 알림 권한 요청은 절대 호출하지 않음 (버튼 클릭 전용)
  registerServiceWorker();
  installPhotoLightboxDelegation();

  onRouteChange(({ tab, params }) => {
    if (typeof state.beforeRouteLeave === 'function') {
      const leaveFn = state.beforeRouteLeave;
      state.beforeRouteLeave = null;
      try {
        leaveFn();
      } catch {
        // ignore
      }
    }
    closeModal();
    closePhotoLightbox();
    state.currentTab = tab;
    state.routeParams = params;
    if (state.session && state.activeMember && state.role) {
      renderCurrent();
    }
  });

  const loggedIn = await restoreAutoLogin();
  if (loggedIn && state.activeMember?.id) {
    syncPushSubscriptionIfActive(state.activeMember.id);
  }

  await renderCurrent();

  if (state.session && state.activeMember && state.role) {
    maybePromptPushOnEntry();
  }
}

bootstrap();
