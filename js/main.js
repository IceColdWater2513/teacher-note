import { state } from './core/state.js';
import { initRouterHistory, navigateTo, onRouteChange, parseRoute } from './core/router.js';
import { restoreAutoLogin } from './services/auth-service.js';
import { loadDirectories } from './services/db-service.js';
import { syncPushSubscriptionIfActive } from './services/push-service.js';
import { renderLoginView } from './ui/login-view.js';
import { renderAppShell } from './ui/app-shell.js';
import { closeModal, closePhotoLightbox, installPhotoLightboxDelegation } from './ui/components.js';
import { maybePromptPushOnEntry } from './ui/notifications-panel.js';
import { applyAppearance, loadAppearance } from './core/themes.js';

const root = document.getElementById('app');

function showSwUpdateBanner() {
  if (document.getElementById('sw-update-bar')) return;
  const bar = document.createElement('div');
  bar.id = 'sw-update-bar';
  bar.className = 'sw-update-bar';
  bar.setAttribute('role', 'status');
  bar.innerHTML = `
    <span>새 버전이 업데이트되었습니다.</span>
    <div class="row-gap">
      <button type="button" class="btn btn-sm" id="btn-sw-reload">새로고침</button>
      <button type="button" class="btn btn-secondary btn-sm" id="btn-sw-dismiss">닫기</button>
    </div>
  `;
  bar.querySelector('#btn-sw-reload')?.addEventListener('click', () => window.location.reload());
  bar.querySelector('#btn-sw-dismiss')?.addEventListener('click', () => bar.remove());
  document.body.appendChild(bar);
}

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('message', (event) => {
    const data = event.data;
    if (data?.type === 'NAVIGATE_HASH' && typeof data.url === 'string') {
      try {
        const parsed = new URL(data.url, window.location.href);
        if (parsed.hash) {
          const clean = parsed.hash.replace(/^#\/?/, '').trim();
          const [t, qs] = clean.split('?');
          navigateTo(t || 'notices', new URLSearchParams(qs || ''));
        }
      } catch {
        // ignore
      }
    }
  });
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) {
      showSwUpdateBanner();
    }
  });
  try {
    const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
    reg.addEventListener('updatefound', () => {
      const installing = reg.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) {
          showSwUpdateBanner();
        }
      });
    });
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

function installMobileKeyboardWatcher() {
  const isTextInput = (el) => {
    if (!el) return false;
    const tag = el.tagName;
    if (tag === 'TEXTAREA') return true;
    if (tag !== 'INPUT') return false;
    const t = (el.type || 'text').toLowerCase();
    return !['checkbox', 'radio', 'file', 'button', 'submit', 'reset', 'range', 'color'].includes(t);
  };

  let blurTimer = null;
  document.addEventListener('focusin', (e) => {
    if (window.innerWidth > 767) return;
    if (isTextInput(e.target)) {
      if (blurTimer) { window.clearTimeout(blurTimer); blurTimer = null; }
      document.body.classList.add('keyboard-open');
    }
  });
  document.addEventListener('focusout', () => {
    if (blurTimer) window.clearTimeout(blurTimer);
    blurTimer = window.setTimeout(() => {
      if (!isTextInput(document.activeElement)) {
        document.body.classList.remove('keyboard-open');
      }
    }, 120);
  });

  if (window.visualViewport) {
    let baseHeight = window.innerHeight;
    window.addEventListener('orientationchange', () => {
      window.setTimeout(() => {
        baseHeight = window.innerHeight;
      }, 250);
    });
    window.visualViewport.addEventListener('resize', () => {
      if (window.innerWidth > 767) {
        document.body.classList.remove('keyboard-open');
        return;
      }
      if (window.innerHeight > baseHeight) {
        baseHeight = window.innerHeight;
      }
      const shrunk = baseHeight - window.visualViewport.height > 140;
      if (shrunk) document.body.classList.add('keyboard-open');
      else if (!isTextInput(document.activeElement)) document.body.classList.remove('keyboard-open');
    });
  }
}

async function bootstrap() {
  applyAppearance(loadAppearance());
  // 페이지 로드 시 알림 권한 요청은 절대 호출하지 않음 (버튼 클릭 전용)
  initRouterHistory();
  registerServiceWorker();
  installPhotoLightboxDelegation();
  installMobileKeyboardWatcher();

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
    closeModal({ fromPopState: true });
    closePhotoLightbox({ fromPopState: true });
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
