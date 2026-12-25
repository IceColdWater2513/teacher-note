export const VALID_TABS = ['home', 'attendance', 'students', 'notes', 'settings'];

export function getCurrentTab() {
  const hash = (window.location.hash || '').replace(/^#\/?/, '').trim();
  return VALID_TABS.includes(hash) ? hash : 'home';
}

export function navigateToTab(tab) {
  const target = VALID_TABS.includes(tab) ? tab : 'home';
  if (window.location.hash !== `#${target}`) {
    window.location.hash = `#${target}`;
  }
}

export function onRouteChange(handler) {
  window.addEventListener('hashchange', () => {
    handler(getCurrentTab());
  });
}
