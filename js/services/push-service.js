import { APP_CONFIG, isVapidConfigured } from '../config.js';
import { getSupabase } from '../core/supabase-client.js';

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding)
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isIosDevice() {
  const ua = window.navigator.userAgent || '';
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (window.navigator.platform === 'MacIntel' &&
      window.navigator.maxTouchPoints > 1)
  );
}

export function isStandalonePwa() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

export function isPushSupported() {
  return (
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export async function getExistingSubscription() {
  if (!isPushSupported()) return null;
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

// 권한 팝업 없이 이미 구독된 기기의 member_id / role만 서버와 조용히 동기화
export async function syncPushSubscriptionIfActive(memberId) {
  try {
    if (!isPushSupported() || Notification.permission !== 'granted') return;
    const supabase = getSupabase();
    if (!supabase) return;

    const sub = await getExistingSubscription();
    if (!sub) return;

    const json = sub.toJSON();
    if (!json?.endpoint || !json?.keys?.p256dh || !json?.keys?.auth) return;

    await supabase.rpc('teacher_upsert_push_sub', {
      p_endpoint: json.endpoint,
      p_p256dh: json.keys.p256dh,
      p_auth: json.keys.auth,
      p_member_id: memberId || null,
      p_user_agent: navigator.userAgent.slice(0, 300),
    });
  } catch {
    // 동기화 실패는 로그인 흐름을 막지 않음
  }
}

// 반드시 사용자의 '알림 켜기' 버튼 클릭 핸들러에서만 호출!
export async function enablePushNotifications(memberId) {
  if (!isPushSupported()) {
    throw new Error('이 브라우저는 웹 푸시 알림을 지원하지 않습니다.');
  }
  if (!isVapidConfigured()) {
    throw new Error('VAPID Public Key가 js/config.js에 설정되지 않았습니다.');
  }
  if (isIosDevice() && !isStandalonePwa()) {
    throw new Error('iPhone/iPad는 먼저 홈 화면에 추가한 앱에서 알림을 켜 주세요.');
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('알림 권한이 허용되지 않았습니다.');
  }

  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(APP_CONFIG.VAPID_PUBLIC_KEY),
    });
  }

  const json = sub.toJSON();
  if (!json?.endpoint || !json?.keys?.p256dh || !json?.keys?.auth) {
    throw new Error('푸시 구독 정보를 가져오지 못했습니다.');
  }

  const supabase = getSupabase();
  if (!supabase) {
    throw new Error('Supabase 연결 설정이 완료되지 않았습니다.');
  }

  const { error } = await supabase.rpc('teacher_upsert_push_sub', {
    p_endpoint: json.endpoint,
    p_p256dh: json.keys.p256dh,
    p_auth: json.keys.auth,
    p_member_id: memberId || null,
    p_user_agent: navigator.userAgent.slice(0, 300),
  });

  if (error) {
    throw new Error(`알림 구독 저장 실패: ${error.message}`);
  }
  return sub;
}

export async function disablePushNotifications() {
  const sub = await getExistingSubscription();
  if (!sub) return;

  const endpoint = sub.endpoint;
  await sub.unsubscribe().catch(() => undefined);

  const supabase = getSupabase();
  if (supabase && endpoint) {
    await supabase.rpc('teacher_delete_push_sub', { p_endpoint: endpoint });
  }
}

export async function loadSubscribedMemberIds() {
  const supabase = getSupabase();
  if (!supabase) return { loaded: false, memberIds: new Set() };
  try {
    const { data, error } = await supabase
      .from('teacher_push_subs')
      .select('member_id');
    if (error) return { loaded: false, memberIds: new Set() };
    const set = new Set();
    for (const row of data || []) {
      if (row.member_id) set.add(row.member_id);
    }
    return { loaded: true, memberIds: set };
  } catch {
    return { loaded: false, memberIds: new Set() };
  }
}

export async function sendPushNotification({
  title,
  body,
  url = './',
  targetRole = 'all',
  targetMemberIds = [],
}) {
  const supabase = getSupabase();
  if (!supabase) {
    throw new Error('Supabase 연결 설정이 완료되지 않았습니다.');
  }

  const { data, error } = await supabase.functions.invoke('teacher-send-push', {
    body: {
      title,
      body,
      url,
      target_role: targetRole,
      target_member_ids: targetMemberIds,
    },
  });

  if (error) {
    let msg = error.message || '푸시 발송에 실패했습니다.';
    try {
      if (error.context && typeof error.context.json === 'function') {
        const errBody = await error.context.json();
        if (errBody?.error) msg = errBody.error;
      }
    } catch {
      // ignore
    }
    throw new Error(msg);
  }

  return data;
}
