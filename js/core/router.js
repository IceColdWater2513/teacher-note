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

export function parseRoute() {
  const raw = (window.location.hash || '').replace(/^#\/?/, '').trim();
  const [tabPart, queryPart] = raw.split('?');
  const tab = VALID_TABS.includes(tabPart) ? tabPart : 'notices';
  const params = new URLSearchParams(queryPart || '');
  return { tab, params };
}

export function navigateTo(tab, paramsObj = null) {
  const target = VALID_TABS.includes(tab) ? tab : 'notices';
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
  if (window.location.hash !== hash) {
    window.location.hash = hash;
  } else {
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  }
}

export function onRouteChange(handler) {
  window.addEventListener('hashchange', () => {
    handler(parseRoute());
  });
}
