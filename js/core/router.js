import { state } from './state.js';

export const MAIN_TABS = [
  { id: 'notices', label: '공지사항' },
  { id: 'attendance', label: '출석부' },
  { id: 'bible', label: '성경읽기표' },
  { id: 'students', label: '학생' },
  { id: 'teachers', label: '교사' },
  { id: 'visitation', label: '심방' },
  { id: 'evangelism', label: '전도' },
  { id: 'prayer', label: '기도' },
  { id: 'meditation', label: '묵상릴레이' },
  { id: 'calendar', label: '캘린더' },
];

export const VALID_TABS = [...MAIN_TABS.map((t) => t.id), 'settings'];
const HOME_TAB = 'notices';

let lastRenderedHash = null;
let pendingReplace = null;
let listenersInstalled = false;
const routeHandlers = [];

function buildHash(tab, paramsObj = null) {
  const target = VALID_TABS.includes(tab) ? tab : HOME_TAB;
  let hash = `#${target}`;
  if (paramsObj) {
    const qs = new URLSearchParams();
    const entries =
      paramsObj instanceof URLSearchParams
        ? [...paramsObj.entries()]
        : Object.entries(paramsObj);
    for (const [k, v] of entries) {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    }
    const str = qs.toString();
    if (str) hash += `?${str}`;
  }
  return hash;
}

export function parseRoute() {
  const raw = (window.location.hash || '').replace(/^#\/?/, '').trim();
  const [tabPart, queryPart] = raw.split('?');
  const tab = VALID_TABS.includes(tabPart) ? tabPart : HOME_TAB;
  const params = new URLSearchParams(queryPart || '');
  return { tab, params };
}

function normalizeCurrentHash() {
  const { tab, params } = parseRoute();
  return buildHash(tab, params);
}

function inferKind(tab, paramsObj, options = {}) {
  if (options?.kind === 'detail' || options?.kind === 'tab') {
    return options.kind;
  }
  if (tab === 'students' || tab === 'teachers') {
    if (paramsObj instanceof URLSearchParams) {
      if (paramsObj.get('id')) return 'detail';
    } else if (paramsObj && paramsObj.id) {
      return 'detail';
    }
  }
  return 'tab';
}

function getCleanHistoryState() {
  const s = window.history.state;
  return s && typeof s === 'object' ? { ...s } : {};
}

function hasOpenOverlayState(st) {
  return Boolean(st?.__activeModal || st?.__photoLightbox || st?.__lessonViewer);
}

function stripOverlayState(st) {
  const next = { ...st };
  delete next.__activeModal;
  delete next.__photoLightbox;
  delete next.__lessonViewer;
  return next;
}

async function emitRoute() {
  const hook = state.beforeRouteLeave;
  state.beforeRouteLeave = null;
  if (typeof hook === 'function') {
    try {
      await hook();
    } catch (err) {
      console.error('beforeRouteLeave error:', err);
    }
  }
  const route = parseRoute();
  lastRenderedHash = buildHash(route.tab, route.params);
  for (const fn of routeHandlers) {
    try {
      fn(route);
    } catch (err) {
      console.error('Route handler error:', err);
    }
  }
}

/**
 * 앱 부트스트랩 시 1회 호출하여 하단 탭 뒤로가기 스택을 정규화한다.
 * - slot 0: 홈 탭(#notices)
 * - slot 1: 일반 상위 탭(횡이동은 replaceState로 교체하여 뒤로가기 루프 방지)
 * - slot 2: 상세 화면(#students?id=..., #teachers?id=...)
 */
export function initRouterHistory() {
  const { tab, params } = parseRoute();
  const currentHash = buildHash(tab, params);
  const isHome = tab === HOME_TAB && currentHash === `#${HOME_TAB}`;
  const existing = getCleanHistoryState();

  try {
    if (typeof existing.__navSlot === 'number') {
      // 새로고침(F5) 등 기존 슬롯 유지 + 잔존 오버레이 플래그 제거
      const cleaned = stripOverlayState(existing);
      if (hasOpenOverlayState(existing)) {
        window.history.replaceState(cleaned, '', currentHash);
      }
      lastRenderedHash = currentHash;
      return;
    }

    if (isHome) {
      window.history.replaceState(
        { __navSlot: 0, __tab: HOME_TAB },
        '',
        `#${HOME_TAB}`,
      );
      lastRenderedHash = `#${HOME_TAB}`;
      return;
    }

    // 딥링크(예: 푸시 알림 클릭)로 비-홈 탭에 바로 진입한 경우:
    // 뒤로가기 1회 시 홈(#notices)으로 이동, 2회 시 앱 종료되도록 슬롯 구성
    const kind = inferKind(tab, params);
    window.history.replaceState(
      { __navSlot: 0, __tab: HOME_TAB },
      '',
      `#${HOME_TAB}`,
    );
    window.history.pushState(
      kind === 'detail'
        ? { __navSlot: 2, __prevSlot: 0, __tab: tab }
        : { __navSlot: 1, __tab: tab },
      '',
      currentHash,
    );
    lastRenderedHash = currentHash;
  } catch {
    lastRenderedHash = currentHash;
  }
}

export function navigateTo(tab, paramsObj = null, options = {}) {
  const target = VALID_TABS.includes(tab) ? tab : HOME_TAB;
  const hash = buildHash(target, paramsObj);
  const kind = inferKind(target, paramsObj, options);
  const isHome = target === HOME_TAB && hash === `#${HOME_TAB}`;

  try {
    const rawState = getCleanHistoryState();
    const curState = hasOpenOverlayState(rawState) ? stripOverlayState(rawState) : rawState;
    const curSlot =
      typeof curState.__navSlot === 'number'
        ? curState.__navSlot
        : normalizeCurrentHash() === `#${HOME_TAB}`
          ? 0
          : 1;
    const prevSlot = typeof curState.__prevSlot === 'number' ? curState.__prevSlot : 0;

    if (isHome && kind === 'tab') {
      if (curSlot === 0) {
        window.history.replaceState({ __navSlot: 0, __tab: HOME_TAB }, '', hash);
        emitRoute();
      } else if (curSlot === 1) {
        pendingReplace = { hash, tab: HOME_TAB, slot: 0 };
        window.history.back();
      } else {
        pendingReplace = { hash, tab: HOME_TAB, slot: 0 };
        window.history.go(prevSlot === 1 ? -2 : -1);
      }
      return;
    }

    if (kind === 'tab') {
      if (curSlot === 0) {
        window.history.pushState({ __navSlot: 1, __tab: target }, '', hash);
        emitRoute();
      } else if (curSlot === 1) {
        window.history.replaceState({ __navSlot: 1, __tab: target }, '', hash);
        emitRoute();
      } else if (prevSlot === 1) {
        pendingReplace = { hash, tab: target, slot: 1 };
        window.history.back();
      } else {
        window.history.replaceState({ __navSlot: 1, __tab: target }, '', hash);
        emitRoute();
      }
      return;
    }

    // kind === 'detail'
    if (curSlot === 2 && normalizeCurrentHash() === hash) {
      emitRoute();
    } else if (curSlot === 2) {
      window.history.replaceState(
        { __navSlot: 2, __prevSlot: prevSlot, __tab: target },
        '',
        hash,
      );
      emitRoute();
    } else {
      window.history.pushState(
        { __navSlot: 2, __prevSlot: curSlot, __tab: target },
        '',
        hash,
      );
      emitRoute();
    }
  } catch {
    if (window.location.hash !== hash) {
      window.location.hash = hash;
    } else {
      emitRoute();
    }
  }
}

export function navigateBackToList(listTab) {
  const st = window.history.state;
  if (st && st.__navSlot === 2 && st.__prevSlot === 1 && st.__tab === listTab) {
    window.history.back();
    return;
  }
  navigateTo(listTab, null, { kind: 'tab' });
}

function installRouteListeners() {
  if (listenersInstalled) return;
  listenersInstalled = true;

  window.addEventListener('popstate', () => {
    if (pendingReplace) {
      const next = pendingReplace;
      pendingReplace = null;
      try {
        window.history.replaceState(
          { __navSlot: next.slot, __tab: next.tab },
          '',
          next.hash,
        );
      } catch {
        // ignore
      }
      emitRoute();
      return;
    }

    // 모달/라이트박스/공과뷰어 오버레이만 닫힌 popstate는 탭을 재렌더하지 않음
    const curHash = normalizeCurrentHash();
    if (curHash === lastRenderedHash) return;
    emitRoute();
  });

  window.addEventListener('hashchange', () => {
    if (pendingReplace) return;
    const curHash = normalizeCurrentHash();
    if (curHash === lastRenderedHash) return;
    emitRoute();
  });
}

export function onRouteChange(handler) {
  routeHandlers.push(handler);
  installRouteListeners();
}
