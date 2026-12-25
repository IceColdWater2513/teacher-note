export const state = {
  session: null,
  role: null, // 'teacher' | 'admin' | null
  activeMember: null, // { id, display_name } | null
  members: [], // [{ id, display_name }]
  currentTab: 'home',
  configured: false,
};

export function resetAuthState() {
  state.session = null;
  state.role = null;
  state.activeMember = null;
}
