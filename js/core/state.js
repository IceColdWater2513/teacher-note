export const state = {
  session: null,
  role: null, // 'teacher' | 'admin' | null
  activeMember: null, // { id, display_name, class_name, team_name, position } | null
  members: [],
  students: [],
  membersById: new Map(),
  studentsById: new Map(),
  currentTab: 'notices',
  routeParams: new URLSearchParams(),
  beforeRouteLeave: null,
};

export function resetAuthState() {
  state.session = null;
  state.role = null;
  state.activeMember = null;
  state.members = [];
  state.students = [];
  state.membersById = new Map();
  state.studentsById = new Map();
  state.beforeRouteLeave = null;
}

export function setDirectoryCache(members, students) {
  if (Array.isArray(members)) {
    state.members = members;
    state.membersById = new Map(members.map((m) => [m.id, m]));
  }
  if (Array.isArray(students)) {
    state.students = students;
    state.studentsById = new Map(students.map((s) => [s.id, s]));
  }
}

export function getMemberName(memberId, fallback = '알 수 없음') {
  if (!memberId) return fallback;
  return state.membersById.get(memberId)?.display_name || fallback;
}

export function getStudentLabel(studentId, fallback = '알 수 없음') {
  if (!studentId) return fallback;
  const s = state.studentsById.get(studentId);
  if (!s) return fallback;
  const suffix = s.gender ? `(${s.gender}/${s.class_name})` : `(${s.class_name})`;
  return `${s.name} ${suffix}`;
}
