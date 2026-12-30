import { state, getMemberName } from '../core/state.js';
import { getActiveTheme, loadAppearance } from '../core/themes.js';
import {
  formatKstDateTime,
  getCurrentWeekSunday,
  getElapsedSundays2027,
  getMeditationTurnForWeek,
} from '../core/date-utils.js';
import { navigateTo } from '../core/router.js';
import {
  isStaffWeekComplete,
  isStudentWeekComplete,
} from '../core/stats-utils.js';
import {
  loadAllStaffAttendance,
  loadAllStudentAttendance,
  loadMeditationSchedule,
  loadMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/db-service.js';
import {
  enablePushNotifications,
  getExistingSubscription,
  isIosDevice,
  isPushSupported,
  isStandalonePwa,
} from '../services/push-service.js';
import { adminBadgeHtml, closeModal, escapeHtml, isAdmin, openModal, showToast } from './components.js';

const EVENT_LABELS = {
  manual_push: { label: '푸시 알림', cls: 'badge-admin' },
  new_notice: { label: '새 공지', cls: 'badge-pinned' },
  new_student_visitation: { label: '심방', cls: '' },
  new_staff_visitation: { label: '교사심방·임원', cls: 'badge-admin' },
  new_evangelism: { label: '전도', cls: '' },
  new_student_prayer: { label: '기도', cls: '' },
  new_prayer_banner: { label: '기도공지', cls: '' },
  new_meditation: { label: '묵상', cls: '' },
  new_comment: { label: '댓글', cls: 'badge-success' },
  student_absent_warning: { label: '결석 경고', cls: 'badge-danger' },
  staff_absent_warning: { label: '교사 경고·임원', cls: 'badge-danger' },
  meditation_turn: { label: '묵상순번', cls: 'badge-pinned' },
};

function navigateToHash(rawUrl) {
  const url = String(rawUrl || '#notices').trim();
  if (!url.startsWith('#')) {
    navigateTo('notices');
    return;
  }
  const clean = url.slice(1);
  const [tab, qs] = clean.split('?');
  const params = new URLSearchParams(qs || '');
  navigateTo(tab || 'notices', params);
}

/**
 * 실시간 스마트 알림 계산 (조건 해소 시까지 계속 표시되는 항목 3종만 유지)
 * - 이번 주 본인 묵상순번 (월~주일 상시 표시 · 월요일 08:00 푸시)
 * - 우리 분반 학생 출석부 미완료 (입력 완료 시까지 표시 · 월요일 08:00 푸시)
 * - 교사 출석부 미완료 · 임원 (입력 완료 시까지 표시 · 월요일 08:00 푸시)
 */
async function loadDynamicAlerts() {
  const alerts = [];
  const myClass =
    state.activeMember?.class_name ||
    state.membersById.get(state.activeMember?.id)?.class_name ||
    '';
  const myId = state.activeMember?.id || null;
  const elapsed = getElapsedSundays2027(false);

  try {
    const [stuAtt, staffAtt, medSched] = await Promise.all([
      loadAllStudentAttendance(),
      isAdmin() ? loadAllStaffAttendance() : Promise.resolve([]),
      loadMeditationSchedule(),
    ]);

    // 0) 이번 주 본인 묵상순번 (월~주일 끝날 때까지 계속 표시 · 월요일 08:00 푸시 발송)
    if (myId) {
      const thisSun = getCurrentWeekSunday();
      const thisTurn = getMeditationTurnForWeek(thisSun, medSched.config, medSched.overridesMap);
      if (thisTurn.brotherId === myId || thisTurn.sisterId === myId) {
        alerts.push({
          kind: 'info',
          badge: '묵상순번',
          title: `이번 주(${thisSun}) 묵상순번입니다`,
          body: `~${thisSun} 까지 묵상릴레이를 올려주시고, 묵상교제 진행 및 분반현황 발표를 준비해 주세요.`,
          url: '#meditation',
        });
      }
    }

    // 1) 우리 분반 학생 출석부 미완료 (해소 시까지 표시 · 매주 월요일 08:00 푸시)
    if (myClass) {
      const myStudents = state.students.filter((s) => s.class_name === myClass);
      const stuWeekMap = new Map();
      for (const r of stuAtt) {
        stuWeekMap.set(`${r.student_id}_${r.week_sunday}`, r);
      }

      const missingWeeks = [];
      for (const sun of elapsed) {
        const incCnt = myStudents.filter(
          (st) => !isStudentWeekComplete(stuWeekMap.get(`${st.id}_${sun}`)),
        ).length;
        if (incCnt > 0) missingWeeks.push({ sun, incCnt });
      }
      if (missingWeeks.length > 0) {
        const latest = missingWeeks[missingWeeks.length - 1];
        alerts.push({
          kind: 'warning',
          badge: '출석 미완료',
          title: `[${myClass}] 출석부 미완료 ${missingWeeks.length}주`,
          body: `가장 최근: ${latest.sun} 주일 (${latest.incCnt}명 미완료)`,
          url: `#attendance?week=${encodeURIComponent(latest.sun)}&class=${encodeURIComponent(myClass)}`,
        });
      }
    }

    // 2) 임원 전용: 교사 출석부 미완료 (해소 시까지 표시 · 매주 월요일 08:00 푸시)
    if (isAdmin()) {
      const staffWeekMap = new Map();
      for (const r of staffAtt) {
        staffWeekMap.set(`${r.member_id}_${r.week_sunday}`, r);
      }

      const staffMissing = [];
      for (const sun of elapsed) {
        const incCnt = state.members.filter(
          (m) => !isStaffWeekComplete(staffWeekMap.get(`${m.id}_${sun}`)),
        ).length;
        if (incCnt > 0) staffMissing.push({ sun, incCnt });
      }
      if (staffMissing.length > 0) {
        const latest = staffMissing[staffMissing.length - 1];
        alerts.push({
          kind: 'warning',
          badge: '교사 출석·임원',
          title: `교사 출석부 미완료 ${staffMissing.length}주`,
          body: `가장 최근: ${latest.sun} 주일 (${latest.incCnt}명 미완료)`,
          url: `#attendance?mode=staff&week=${encodeURIComponent(latest.sun)}`,
        });
      }
    }
  } catch {
    // 스마트 알림 계산 실패는 공지 화면 전체를 막지 않음
  }

  return alerts;
}

export async function renderNotificationsPanel(mountEl) {
  if (!mountEl) return;

  const [notifs, dynamicAlerts] = await Promise.all([
    loadMyNotifications(50).catch(() => []),
    loadDynamicAlerts(),
  ]);
  if (!mountEl.isConnected) return;

  let showRead = false;

  const draw = () => {
    if (!mountEl.isConnected) return;
    const unreadNotifs = notifs.filter((n) => !n.is_read);
    const visibleNotifs = showRead ? notifs : unreadNotifs;
    // 확인으로 지울 수 없는 상시 안내(묵상순번 등 kind==='info')는 '모두 확인' 판정에서 제외
    const actionDynamicCount = dynamicAlerts.filter((a) => a.kind !== 'info').length;
    const confirmableUnread = unreadNotifs.length + actionDynamicCount;
    const isAllConfirmed = !showRead && confirmableUnread === 0;
    const appearance = loadAppearance();
    const activeTheme = getActiveTheme(appearance);
    const heroGraphic = activeTheme.paradeSrc
      ? `<img src="${activeTheme.paradeSrc}" alt="테마 캐릭터" class="notif-hero-parade">`
      : activeTheme.mascot
        ? `<div class="notif-hero-svg">${activeTheme.mascot}</div>`
        : `<div class="notif-hero-check">✓</div>`;

    const pushNeedsPrompt =
      isPushSupported() &&
      Notification.permission === 'default' &&
      !(isIosDevice() && !isStandalonePwa());
    const pushDenied =
      isPushSupported() &&
      Notification.permission === 'denied' &&
      !(isIosDevice() && !isStandalonePwa());
    const iosNeedsInstall = isIosDevice() && !isStandalonePwa();

    mountEl.innerHTML = `
      ${
        pushNeedsPrompt
          ? `<div class="alert alert-info row-between" style="flex-wrap:wrap;gap:8px;margin-bottom:10px;">
               <span>푸시 알림이 꺼져 있습니다. 새 공지·댓글·출석 알림을 받으려면 허용해 주세요.</span>
               <button type="button" class="btn btn-sm" id="btn-inline-enable-push">알림 허용하기</button>
             </div>`
          : ''
      }
      ${
        pushDenied
          ? `<div class="alert alert-info" style="margin-bottom:10px;">
               브라우저에서 알림 권한이 <strong>차단</strong>되어 있습니다. 주소창 왼쪽 설정 아이콘 → 알림 → <strong>허용</strong>으로 변경하면 푸시 알림을 받을 수 있습니다.
             </div>`
          : ''
      }
      ${
        iosNeedsInstall
          ? `<div class="alert alert-info" style="margin-bottom:10px;">
               iPhone/iPad Safari에서는 하단 <strong>공유 → 홈 화면에 추가</strong>로 앱을 설치한 뒤 열면 푸시 알림을 받을 수 있습니다.
             </div>`
          : ''
      }

      <section class="card card-strong" id="notif-panel-card">
        <div class="card-header">
          <div class="row-gap">
            <h2 class="card-title">알림</h2>
            ${confirmableUnread > 0 ? `<span class="badge badge-danger">${confirmableUnread}</span>` : ''}
          </div>
          <div class="row-gap">
            ${
              unreadNotifs.length > 0
                ? `<button type="button" class="btn btn-secondary btn-sm" id="btn-notif-read-all">모두 확인</button>`
                : ''
            }
            <button type="button" class="btn btn-secondary btn-sm" id="btn-notif-toggle-read">${showRead ? '미확인만' : '이전 알림'}</button>
          </div>
        </div>

        ${
          isAllConfirmed
            ? `<div class="notif-all-done">
                 <div class="notif-hero-mascot" id="notif-hero-mascot">${heroGraphic}</div>
                 <div class="notif-done-title">확인 끝!</div>
                 <div class="notif-done-sub">모든 알림을 확인했어요.</div>
               </div>`
            : ''
        }

        ${
          dynamicAlerts.length > 0
            ? `<div class="notif-list" style="margin-top:${isAllConfirmed ? '10px' : '0'};margin-bottom:${visibleNotifs.length > 0 ? '8px' : '0'};">
                 ${dynamicAlerts
                   .map(
                     (a) => `
                   <div class="notif-item notif-${a.kind}" data-dyn-url="${escapeHtml(a.url)}">
                     <div class="notif-main">
                       <div class="row-gap">
                         <span class="badge ${a.kind === 'danger' ? 'badge-danger' : a.kind === 'warning' ? 'badge-warning' : ''}">${escapeHtml(a.badge)}</span>
                         <strong>${escapeHtml(a.title)}</strong>
                       </div>
                       ${a.body ? `<div class="meta-line">${escapeHtml(a.body)}</div>` : ''}
                     </div>
                     <span class="meta-line" style="flex-shrink:0;">이동 →</span>
                   </div>
                 `,
                   )
                   .join('')}
               </div>`
            : ''
        }

        ${
          visibleNotifs.length === 0
            ? ''
            : `<div class="notif-list">
                 ${visibleNotifs
                   .map((n) => {
                     const meta = EVENT_LABELS[n.event_type] || { label: '알림', cls: '' };
                     const timeStr = formatKstDateTime(n.created_at, 'short');
                     const sender = n.source_member_id ? `${getMemberName(n.source_member_id)}T` : '';
                     return `
                       <div class="notif-item ${n.is_read ? 'is-read' : ''}">
                         <div class="notif-main" data-notif-open="${escapeHtml(n.id)}" data-notif-url="${escapeHtml(n.target_url || '#notices')}" style="cursor:pointer;">
                           <div class="row-gap">
                             <span class="badge ${meta.cls}">${escapeHtml(meta.label)}</span>
                             <strong>${escapeHtml(n.title)}</strong>
                           </div>
                           ${n.body ? `<div class="meta-line">${escapeHtml(n.body)}</div>` : ''}
                           <div class="meta-line">${sender ? `${escapeHtml(sender)} · ` : ''}${escapeHtml(timeStr)}</div>
                         </div>
                         <div class="row-gap" style="flex-shrink:0;">
                           ${
                             !n.is_read
                               ? `<button type="button" class="btn btn-secondary btn-xs" data-notif-read="${escapeHtml(n.id)}">확인</button>`
                               : `<span class="meta-line">확인됨</span>`
                           }
                         </div>
                       </div>
                     `;
                   })
                   .join('')}
               </div>`
        }
      </section>
    `;

    // 상단 공지사항 탭의 미확인 카운트 갱신 및 캐시 동기화
    const badgeTotal = unreadNotifs.length + dynamicAlerts.filter((a) => a.kind !== 'info').length;
    updateTopTabUnreadBadge(badgeTotal);
    setUnreadBadgeCache(badgeTotal);

    mountEl.querySelector('#btn-inline-enable-push')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      try {
        await enablePushNotifications(state.activeMember?.id || null);
        showToast('푸시 알림이 허용되었습니다.', 'success');
        draw();
      } catch (err) {
        showToast(err.message || '알림 권한을 켜지 못했습니다.', 'error');
        btn.disabled = false;
      }
    });

    mountEl.querySelector('#btn-notif-toggle-read')?.addEventListener('click', () => {
      showRead = !showRead;
      draw();
    });

    mountEl.querySelector('#btn-notif-read-all')?.addEventListener('click', async () => {
      const ids = notifs.filter((n) => !n.is_read).map((n) => n.id);
      if (ids.length === 0) return;
      try {
        await markAllNotificationsRead(ids);
        notifs.forEach((n) => (n.is_read = true));
        showToast(`${ids.length}개 알림을 확인 처리했습니다.`, 'success');
        draw();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    mountEl.querySelectorAll('[data-dyn-url]').forEach((el) => {
      el.addEventListener('click', () => navigateToHash(el.dataset.dynUrl));
    });

    mountEl.querySelectorAll('[data-notif-read]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const nid = btn.dataset.notifRead;
        try {
          await markNotificationRead(nid);
          const item = notifs.find((x) => x.id === nid);
          if (item) item.is_read = true;
          draw();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    mountEl.querySelectorAll('[data-notif-open]').forEach((el) => {
      el.addEventListener('click', async () => {
        const nid = el.dataset.notifOpen;
        const url = el.dataset.notifUrl || '#notices';
        const item = notifs.find((x) => x.id === nid);
        if (item && !item.is_read) {
          item.is_read = true;
          markNotificationRead(nid).catch(() => undefined);
          draw();
        }
        navigateToHash(url);
      });
    });
  };

  draw();
}

const BADGE_CACHE_TTL_MS = 45_000;
let badgeCache = { key: '', count: 0, at: 0 };

function getBadgeCacheKey() {
  return `${state.activeMember?.id || ''}:${state.role || ''}`;
}

function setUnreadBadgeCache(count) {
  badgeCache = { key: getBadgeCacheKey(), count: Number(count || 0), at: Date.now() };
}

export function invalidateUnreadBadgeCache() {
  badgeCache = { key: '', count: 0, at: 0 };
}

export function updateTopTabUnreadBadge(count) {
  const btn = document.querySelector('.top-tab-btn[data-nav-tab="notices"]');
  if (!btn) return;
  const n = Number(count || 0);
  // 좁은 모바일 5열 탭에서 말줄임(...) 방지용 축약 표기
  btn.textContent = n > 0 ? `공지(${n > 99 ? '99+' : n})` : '공지사항';
}

export async function refreshNoticeUnreadBadgeQuietly(force = false) {
  const key = getBadgeCacheKey();
  if (!force && badgeCache.key === key && Date.now() - badgeCache.at < BADGE_CACHE_TTL_MS) {
    updateTopTabUnreadBadge(badgeCache.count);
    return;
  }
  try {
    const [notifs, dyn] = await Promise.all([
      loadMyNotifications(50),
      loadDynamicAlerts(),
    ]);
    const unread = notifs.filter((n) => !n.is_read).length;
    const urgent = dyn.filter((a) => a.kind !== 'info').length;
    const total = unread + urgent;
    setUnreadBadgeCache(total);
    updateTopTabUnreadBadge(total);
  } catch {
    // ignore
  }
}

let pushPromptShownThisLoad = false;
const PUSH_DISMISSED_KEY = 'teacher_note_push_prompt_dismissed_at';
const PUSH_COOLDOWN_MS = 14 * 24 * 60 * 60 * 1000;

function isPushPromptDismissed() {
  try {
    const val = window.localStorage.getItem(PUSH_DISMISSED_KEY);
    if (!val) return false;
    if (val === 'never') return true;
    const ts = Number(val);
    return Number.isFinite(ts) && ts > 0 && Date.now() - ts < PUSH_COOLDOWN_MS;
  } catch {
    return false;
  }
}

function setPushPromptDismissed(mode) {
  try {
    window.localStorage.setItem(PUSH_DISMISSED_KEY, mode === 'never' ? 'never' : String(Date.now()));
  } catch {
    // ignore
  }
}

function showNonBlockingPushBanner(html) {
  if (isPushPromptDismissed()) return;
  const host = document.querySelector('.app-main');
  if (!host || host.querySelector('#push-nonblocking-banner')) return;
  const banner = document.createElement('div');
  banner.id = 'push-nonblocking-banner';
  banner.className = 'alert alert-info row-between';
  banner.style.cssText = 'flex-wrap:wrap;gap:8px;margin-bottom:10px;';
  banner.innerHTML = `
    <span style="flex:1;min-width:200px;">${html}</span>
    <div class="row-gap">
      <button type="button" class="btn btn-secondary btn-xs" id="btn-push-banner-never">다시 보지 않기</button>
      <button type="button" class="btn btn-secondary btn-xs" id="btn-push-banner-close">닫기</button>
    </div>
  `;
  host.prepend(banner);
  banner.querySelector('#btn-push-banner-never')?.addEventListener('click', () => {
    setPushPromptDismissed('never');
    banner.remove();
  });
  banner.querySelector('#btn-push-banner-close')?.addEventListener('click', () => {
    setPushPromptDismissed('later');
    banner.remove();
  });
}

/**
 * 접속 시(페이지 로드당 1회) 푸시 알림이 허용·구독되어 있지 않으면
 * 14일 쿨다운·다시 보지 않기를 존중하여 안내 모달 또는 비차단 배너를 표시한다.
 */
export async function maybePromptPushOnEntry() {
  if (pushPromptShownThisLoad) return;
  pushPromptShownThisLoad = true;
  if (isPushPromptDismissed()) return;

  if (isIosDevice() && !isStandalonePwa()) {
    showNonBlockingPushBanner(
      'iPhone/iPad Safari에서는 하단 <strong>공유 → 홈 화면에 추가</strong>로 앱을 설치한 뒤 열면 푸시 알림을 받을 수 있습니다.',
    );
    return;
  }

  if (!isPushSupported()) return;

  const perm = Notification.permission;
  if (perm === 'granted') {
    const existingSub = await getExistingSubscription().catch(() => null);
    if (existingSub) return; // 이미 허용 및 구독 완료
  }

  if (perm === 'denied') {
    showNonBlockingPushBanner(
      '브라우저에서 알림 권한이 <strong>차단</strong>되어 있습니다. 주소창 왼쪽 사이트 설정 → 알림 → <strong>허용</strong>으로 켜 주세요.',
    );
    return;
  }

  // perm === 'default' 또는 granted 이지만 아직 구독 미등록 상태
  let handled = false;
  const modal = openModal(
    '알림을 허용할까요?',
    `
      <p class="post-body" style="margin-top:0;">
        새 공지사항, 내 게시글 댓글, 우리 분반 출석 미완료·결석 경고, 임원 푸시 알림을 바로 받아보시려면 아래 <strong>알림 허용하기</strong> 버튼을 눌러 주세요.
      </p>
      <div class="row-between" style="flex-wrap:wrap;gap:8px;margin-top:14px;">
        <button type="button" class="btn btn-secondary btn-sm" id="btn-entry-never-push">다시 보지 않기</button>
        <div class="row-gap">
          <button type="button" class="btn btn-secondary" data-modal-close>나중에</button>
          <button type="button" class="btn" id="btn-entry-allow-push">알림 허용하기</button>
        </div>
      </div>
    `,
  );
  modal._onClose = () => {
    if (!handled) setPushPromptDismissed('later');
  };

  modal.querySelector('#btn-entry-never-push')?.addEventListener('click', () => {
    handled = true;
    setPushPromptDismissed('never');
    closeModal();
  });

  modal.querySelector('#btn-entry-allow-push')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = '요청 중...';
    try {
      await enablePushNotifications(state.activeMember?.id || null);
      handled = true;
      closeModal();
      showToast('푸시 알림이 허용되었습니다.', 'success');
      // 공지사항 탭에 있는 경우 상단 배너 즉시 정리
      document.querySelector('#btn-inline-enable-push')?.closest('.alert')?.remove();
    } catch (err) {
      showToast(err.message || '알림 권한이 허용되지 않았습니다.', 'error', 3600);
      btn.disabled = false;
      btn.textContent = '알림 허용하기';
    }
  });
}
