import { getSupabase } from '../core/supabase-client.js';
import { storage, STORAGE_KEYS } from '../core/storage.js';
import { resetAuthState, setAppSettings, state } from '../core/state.js';

async function extractFunctionError(error, fallbackMessage) {
  if (!error) return fallbackMessage;
  try {
    if (error.context && typeof error.context.json === 'function') {
      const payload = await error.context.json();
      if (payload && typeof payload.error === 'string') {
        return payload.error;
      }
    }
  } catch {
    // ignore
  }
  return error.message || fallbackMessage;
}

export async function fetchMemberList() {
  const supabase = getSupabase();
  if (!supabase) {
    return storage.getJson(STORAGE_KEYS.MEMBERS_CACHE, []);
  }

  const { data, error } = await supabase.functions.invoke('teacher-login', {
    body: { action: 'list_members' },
  });

  if (error) {
    const cached = storage.getJson(STORAGE_KEYS.MEMBERS_CACHE, []);
    if (cached.length > 0) return cached;
    throw new Error(
      await extractFunctionError(error, '교사 명단을 불러오지 못했습니다.'),
    );
  }

  const list = Array.isArray(data?.members) ? data.members : [];
  if (data?.active_year || data?.site_title) {
    setAppSettings({ active_year: data.active_year, site_title: data.site_title });
  }
  storage.setJson(STORAGE_KEYS.MEMBERS_CACHE, list);
  return list;
}

export async function verifyCurrentRole(userId) {
  const supabase = getSupabase();
  if (!supabase || !userId) return null;

  const { data, error } = await supabase
    .from('teacher_roles')
    .select('role')
    .eq('user_id', userId)
    .maybeSingle();

  if (error || !data?.role) return null;
  return data.role === 'admin' ? 'admin' : data.role === 'teacher' ? 'teacher' : null;
}

export async function verifyActiveMember(memberId) {
  const supabase = getSupabase();
  if (!supabase || !memberId) return null;

  const { data, error } = await supabase
    .from('teacher_members')
    .select('id, display_name, class_name, team_name, position, role_hint, is_active')
    .eq('id', memberId)
    .maybeSingle();

  if (error || !data || !data.is_active) return null;
  return {
    id: data.id,
    display_name: data.display_name,
    class_name: data.class_name || '',
    team_name: data.team_name || '',
    position: data.position || '',
    role_hint: data.role_hint === 'admin' ? 'admin' : 'teacher',
  };
}

export async function restoreAutoLogin() {
  const supabase = getSupabase();
  if (!supabase) {
    resetAuthState();
    return false;
  }

  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();

  if (error || !session?.user) {
    resetAuthState();
    return false;
  }

  const role = await verifyCurrentRole(session.user.id);
  if (!role) {
    await signOutLocal();
    return false;
  }

  const savedMember = storage.getJson(STORAGE_KEYS.ACTIVE_MEMBER, null);
  if (!savedMember?.id) {
    resetAuthState();
    return false;
  }

  const activeMember = await verifyActiveMember(savedMember.id);
  if (!activeMember) {
    storage.remove(STORAGE_KEYS.ACTIVE_MEMBER);
    resetAuthState();
    return false;
  }

  // DB role_hint(임원/일반)가 변경된 경우 기존 세션을 즉시 해제하고 재로그인 유도
  if (activeMember.role_hint !== role) {
    await signOutLocal();
    return false;
  }

  const cleanMember = {
    id: activeMember.id,
    display_name: activeMember.display_name,
    class_name: activeMember.class_name,
    team_name: activeMember.team_name,
    position: activeMember.position,
  };

  state.session = session;
  state.role = role;
  state.activeMember = cleanMember;
  storage.setJson(STORAGE_KEYS.ACTIVE_MEMBER, cleanMember);
  storage.set(STORAGE_KEYS.LAST_MEMBER_ID, cleanMember.id);
  return true;
}

export async function loginWithMember(memberId, pin) {
  const supabase = getSupabase();
  if (!supabase) {
    throw new Error('Supabase 연결 설정(js/config.js)을 먼저 완료해 주세요.');
  }

  const { data, error } = await supabase.functions.invoke('teacher-login', {
    body: {
      action: 'login',
      member_id: memberId,
      pin: String(pin || '').trim(),
    },
  });

  if (error) {
    throw new Error(await extractFunctionError(error, '로그인에 실패했습니다.'));
  }

  if (!data?.access_token || !data?.refresh_token || !data?.member?.id) {
    throw new Error('서버에서 올바른 로그인 응답을 받지 못했습니다.');
  }

  const { data: sessionData, error: sessionError } =
    await supabase.auth.setSession({
      access_token: data.access_token,
      refresh_token: data.refresh_token,
    });

  if (sessionError || !sessionData?.session) {
    throw new Error('세션을 기기에 저장하지 못했습니다.');
  }

  const verifiedRole =
    (await verifyCurrentRole(sessionData.session.user.id)) || data.role;

  const activeMember = {
    id: data.member.id,
    display_name: data.member.display_name,
    class_name: data.member.class_name || '',
    team_name: data.member.team_name || '',
    position: data.member.position || '',
  };

  state.session = sessionData.session;
  state.role = verifiedRole;
  state.activeMember = activeMember;
  state.isDefaultPin = Boolean(data.is_default_pin);
  storage.setJson(STORAGE_KEYS.ACTIVE_MEMBER, activeMember);
  storage.set(STORAGE_KEYS.LAST_MEMBER_ID, activeMember.id);

  return {
    role: verifiedRole,
    member: activeMember,
    isDefaultPin: Boolean(data.is_default_pin),
  };
}

export async function changeMyPin(memberId, currentPin, newPin) {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase 연결이 필요합니다.');
  const { data, error } = await supabase.functions.invoke('teacher-login', {
    body: {
      action: 'change_pin',
      member_id: memberId,
      current_pin: String(currentPin || '').trim(),
      new_pin: String(newPin || '').trim(),
    },
  });
  if (error) {
    throw new Error(await extractFunctionError(error, '비밀번호 변경에 실패했습니다.'));
  }
  state.isDefaultPin = Boolean(data?.is_default_pin);
  return data;
}

export async function resetMemberPin(memberId) {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase 연결이 필요합니다.');
  const { data, error } = await supabase.functions.invoke('teacher-login', {
    body: {
      action: 'reset_pin',
      member_id: memberId,
    },
  });
  if (error) {
    throw new Error(await extractFunctionError(error, '비밀번호 초기화에 실패했습니다.'));
  }
  if (memberId && state.activeMember?.id === memberId) {
    state.isDefaultPin = true;
  }
  return data;
}

export async function refreshMyPinStatus(memberId) {
  const supabase = getSupabase();
  if (!supabase || !memberId) return state.isDefaultPin;
  try {
    const { data, error } = await supabase.functions.invoke('teacher-login', {
      body: {
        action: 'check_my_pin_status',
        member_id: memberId,
      },
    });
    if (!error && typeof data?.is_default_pin === 'boolean') {
      state.isDefaultPin = data.is_default_pin;
    }
  } catch {
    // ignore
  }
  return state.isDefaultPin;
}

export async function listMemberPinStatuses() {
  const supabase = getSupabase();
  if (!supabase) return new Map();
  const { data, error } = await supabase.functions.invoke('teacher-login', {
    body: { action: 'list_pin_statuses' },
  });
  if (error || !Array.isArray(data?.statuses)) return new Map();
  return new Map(data.statuses.map((r) => [r.member_id, r]));
}

// 반드시 local 범위로만 로그아웃 (다른 교사 기기 세션 유지)
export async function signOutLocal() {
  const supabase = getSupabase();
  if (supabase) {
    try {
      await supabase.auth.signOut({ scope: 'local' });
    } catch {
      // ignore
    }
  }
  storage.remove(STORAGE_KEYS.ACTIVE_MEMBER);
  resetAuthState();
}

export function getLastSelectedMemberId() {
  return storage.get(STORAGE_KEYS.LAST_MEMBER_ID, '');
}
