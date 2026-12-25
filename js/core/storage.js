import { APP_CONFIG } from '../config.js';

const PREFIX = APP_CONFIG.STORAGE_PREFIX;

function fullKey(key) {
  return key.startsWith(PREFIX) ? key : `${PREFIX}${key}`;
}

export const storage = {
  get(key, fallback = null) {
    try {
      const raw = localStorage.getItem(fullKey(key));
      return raw === null ? fallback : raw;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(fullKey(key), String(value));
    } catch {
      // Safari Private Mode 등 저장 불가 환경 무시
    }
  },
  getJson(key, fallback = null) {
    const raw = storage.get(key, null);
    if (!raw) return fallback;
    try {
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  },
  setJson(key, value) {
    storage.set(key, JSON.stringify(value));
  },
  remove(key) {
    try {
      localStorage.removeItem(fullKey(key));
    } catch {
      // ignore
    }
  },
};

export const STORAGE_KEYS = {
  ACTIVE_MEMBER: 'active_member',
  LAST_MEMBER_ID: 'last_member_id',
  MEMBERS_CACHE: 'members_cache',
};
