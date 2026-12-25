// Public 저장소에 포함 가능한 공개 설정값만 이곳에 둡니다.
// 주의: 공용 비밀번호, 내부 계정 비밀번호, VAPID Private Key, service_role/sb_secret 키는
//       절대 이 파일이나 프론트엔드 코드에 넣지 마세요.

export const APP_CONFIG = {
  APP_NAME: '중랑교회 중고등부 교사수첩',
  REPO_NAME: 'teacher-note',

  // Supabase 공개 연결 정보 (RLS로 보호됨)
  SUPABASE_URL: 'https://vcuwgaspweevhxuylabt.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_Ot6QP2hHEktuMgwDQ1J5yQ_Pbx1dp6K',

  // Web Push VAPID 공개 키 (Private JWK는 Supabase Secrets에만 보관)
  VAPID_PUBLIC_KEY: 'BE9bIGgZah4AnHBnDMO7elsh5GbNzVWKO1abo0KJuzCDyaMZb660KpxZk2bWKLpvClijMMSbXwYaZcpsAFJ40_4',

  // 동일 도메인(github.io) 기존 사이트와 세션·스토리지 충돌 방지용 고유 키
  AUTH_STORAGE_KEY: 'teacher-note-auth-token',
  STORAGE_PREFIX: 'teacher_note_',
};

export function isSupabaseConfigured() {
  return (
    typeof APP_CONFIG.SUPABASE_URL === 'string' &&
    APP_CONFIG.SUPABASE_URL.startsWith('https://') &&
    !APP_CONFIG.SUPABASE_URL.includes('YOUR_PROJECT_REF') &&
    typeof APP_CONFIG.SUPABASE_PUBLISHABLE_KEY === 'string' &&
    !APP_CONFIG.SUPABASE_PUBLISHABLE_KEY.includes('YOUR_KEY')
  );
}

export function isVapidConfigured() {
  return (
    typeof APP_CONFIG.VAPID_PUBLIC_KEY === 'string' &&
    APP_CONFIG.VAPID_PUBLIC_KEY.length > 20 &&
    !APP_CONFIG.VAPID_PUBLIC_KEY.includes('YOUR_VAPID_PUBLIC_KEY')
  );
}
