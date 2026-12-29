import { state } from '../core/state.js';
import { MAIN_TABS, navigateTo } from '../core/router.js';
import { signOutLocal } from '../services/auth-service.js';
import { escapeHtml, isAdmin, isRealAdmin, showToast } from './components.js';
import { renderNoticesView } from './notices-view.js';
import { renderAttendanceView } from './attendance-view.js';
import { renderBibleView } from './bible-view.js';
import { renderStudentsView } from './students-view.js';
import { renderTeachersView } from './teachers-view.js';
import {
  renderEvangelismView,
  renderMeditationView,
  renderPrayerView,
  renderVisitationView,
} from './posts-views.js';
import { renderCalendarView } from './calendar-view.js';
import { renderSettingsView } from './settings-view.js';
import { invalidateUnreadBadgeCache, refreshNoticeUnreadBadgeQuietly } from './notifications-panel.js';
import { getActiveTheme, loadAppearance } from '../core/themes.js';

export async function renderAppShell(root, { onLogout }) {
  const tab = state.currentTab;
  const memberName = escapeHtml(state.activeMember?.display_name || '교사');
  const previewing = isRealAdmin() && state.previewAsTeacher;
  const roleText = previewing ? '일반보기' : isAdmin() ? '임원' : '교사';
  const brandTitle = escapeHtml(state.siteTitle || `${state.activeYear || 2027} 중고등부 교사수첩`);
  const appearance = loadAppearance();
  const activeTheme = getActiveTheme(appearance);

  root.innerHTML = `
    <div class="top-sticky">
      <header class="app-header">
        <div class="header-brand-wrap">
          <span id="hdr-mascot-slot" class="hdr-mascot-slot" ${appearance.showMascot && activeTheme.mascot ? '' : 'hidden'}>${appearance.showMascot && activeTheme.mascot ? activeTheme.mascot : ''}</span>
          <div>
            <span id="hdr-kicker" class="hdr-kicker">${escapeHtml(activeTheme.kicker)}</span>
            <h1 class="header-brand">${brandTitle}</h1>
          </div>
        </div>
        <div class="header-actions">
          <span class="header-user-label">${memberName}T [${roleText}]</span>
          <button type="button" class="header-btn ${tab === 'settings' ? 'active' : ''}" id="hdr-settings">설정·알림</button>
          <button type="button" class="header-btn" id="hdr-switch">사용자 변경</button>
        </div>
        <div id="hdr-parade-strip" class="hdr-parade-strip" ${appearance.showMascot && activeTheme.paradeSrc ? '' : 'hidden'}>${appearance.showMascot && activeTheme.paradeSrc ? `<img src="${activeTheme.paradeSrc}" alt="참사랑제 5종 캐릭터" class="ticket-parade-img">` : ''}</div>
      </header>

      <nav class="top-tabs" aria-label="주요 메뉴">
        ${MAIN_TABS.map(
          (t) => `
          <button
            type="button"
            class="top-tab-btn ${t.id === tab ? 'active' : ''}"
            data-nav-tab="${t.id}"
            aria-current="${t.id === tab ? 'page' : 'false'}"
          >${t.label}</button>
        `,
        ).join('')}
      </nav>
    </div>

    ${
      previewing
        ? `<div class="alert alert-warning" style="margin:8px 12px 0;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;" role="status">
             <span><strong>일반교사 모드로 보기 중</strong> — 임원 전용 메뉴가 숨겨져 있습니다.</span>
             <button type="button" class="btn btn-sm" id="btn-exit-preview">임원 모드로 복귀</button>
           </div>`
        : ''
    }

    <main id="tab-content" class="app-main"></main>
  `;

  root.querySelector('#btn-exit-preview')?.addEventListener('click', () => {
    state.previewAsTeacher = false;
    invalidateUnreadBadgeCache();
    showToast('임원 모드로 복귀했습니다.', 'info');
    renderAppShell(root, { onLogout });
  });

  root.querySelectorAll('[data-nav-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetTab = btn.dataset.navTab;
      // 이미 보고 있는 동일 탭(쿼리 파라미터 없는 기본 목록)을 재클릭하면 맨 위로 스크롤
      if (
        targetTab === state.currentTab &&
        window.location.hash === `#${targetTab}` &&
        window.scrollY > 24
      ) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      navigateTo(targetTab, null, { kind: 'tab' });
    });
  });

  root.querySelector('#hdr-settings')?.addEventListener('click', () => navigateTo('settings', null, { kind: 'tab' }));
  root.querySelector('#hdr-switch')?.addEventListener('click', async () => {
    await signOutLocal();
    showToast('사용자를 변경하려면 다시 로그인해 주세요.', 'info');
    onLogout();
  });

  const contentEl = root.querySelector('#tab-content');
  const params = state.routeParams;

  try {
    if (tab === 'notices') await renderNoticesView(contentEl, params);
    else if (tab === 'attendance') await renderAttendanceView(contentEl, params);
    else if (tab === 'bible') await renderBibleView(contentEl, params);
    else if (tab === 'students') await renderStudentsView(contentEl, params);
    else if (tab === 'teachers') await renderTeachersView(contentEl, params);
    else if (tab === 'visitation') await renderVisitationView(contentEl, params);
    else if (tab === 'evangelism') await renderEvangelismView(contentEl, params);
    else if (tab === 'prayer') await renderPrayerView(contentEl, params);
    else if (tab === 'meditation') await renderMeditationView(contentEl, params);
    else if (tab === 'calendar') await renderCalendarView(contentEl, params);
    else if (tab === 'settings') await renderSettingsView(contentEl, { onLogout });
    else await renderNoticesView(contentEl, params);

    if (tab !== 'notices') {
      refreshNoticeUnreadBadgeQuietly();
    }
  } catch (err) {
    console.error('View render error:', err);
    contentEl.innerHTML = `
      <div class="alert alert-error">
        <strong>화면을 불러오는 중 오류가 발생했습니다.</strong><br>
        ${escapeHtml(err.message || '잠시 후 다시 시도해 주세요.')}
      </div>
    `;
  }
}
