import { state } from '../core/state.js';
import {
  fetchMemberList,
  getLastSelectedMemberId,
  loginWithMember,
} from '../services/auth-service.js';
import {
  enablePushNotifications,
  isIosDevice,
  isPushSupported,
  isStandalonePwa,
  syncPushSubscriptionIfActive,
} from '../services/push-service.js';
import { isSupabaseConfigured } from '../config.js';
import { escapeHtml, showToast } from './components.js';

export async function renderLoginView(root, { onLoginSuccess }) {
  const configured = isSupabaseConfigured();
  const lastId = getLastSelectedMemberId();

  root.innerHTML = `
    <main class="login-shell">
      <section class="login-card">
        <h1 class="login-title" id="login-brand-title">${escapeHtml(state.siteTitle || '2027 중고등부 교사수첩')}</h1>
        <p class="login-subtitle">이름을 선택하고 <strong>숫자 4자리 비밀번호(PIN)</strong>를 입력해 주세요.<br>초기 비밀번호는 <strong>0000</strong>이며, 로그인 후 <strong>설정·알림</strong>에서 변경할 수 있습니다.</p>

        ${
          !configured
            ? `<div class="alert alert-warning">
                 <strong>초기 설정 대기 중</strong><br>
                 <code>js/config.js</code>에 Supabase URL과 Publishable Key를 입력하고 Edge Functions를 배포하면 로그인할 수 있습니다.
               </div>`
            : ''
        }

        <div id="login-error" class="alert alert-error" hidden></div>

        <form id="login-form" novalidate>
          <div class="field">
            <label for="member-select">교사 이름</label>
            <select id="member-select" name="member_id" required ${configured ? '' : 'disabled'}>
              <option value="">명단을 불러오는 중...</option>
            </select>
          </div>

          <div class="field">
            <label for="shared-password">4자리 숫자 비밀번호 (PIN)</label>
            <input
              id="shared-password"
              name="password"
              type="password"
              inputmode="numeric"
              pattern="[0-9]{4}"
              maxlength="4"
              autocomplete="one-time-code"
              placeholder="숫자 4자리 (초기 0000)"
              required
              ${configured ? '' : 'disabled'}
            >
          </div>

          <button id="login-submit" type="submit" class="btn btn-block" ${configured ? '' : 'disabled'}>
            로그인
          </button>
        </form>
      </section>
    </main>
  `;

  if (!configured) return;

  const selectEl = root.querySelector('#member-select');
  const pwEl = root.querySelector('#shared-password');
  const formEl = root.querySelector('#login-form');
  const submitEl = root.querySelector('#login-submit');
  const errEl = root.querySelector('#login-error');

  const showError = (msg) => {
    errEl.textContent = msg;
    errEl.hidden = false;
  };

  try {
    const members = await fetchMemberList();
    const titleEl = root.querySelector('#login-brand-title');
    if (titleEl && state.siteTitle) titleEl.textContent = state.siteTitle;
    if (!members.length) {
      selectEl.innerHTML = `<option value="">등록된 교사 명단이 없습니다</option>`;
      submitEl.disabled = true;
      showError('Supabase teacher_members 테이블에 교사 명단을 먼저 등록해 주세요.');
    } else {
      selectEl.innerHTML = [
        `<option value="">이름을 선택하세요</option>`,
        ...members.map(
          (m) =>
            `<option value="${escapeHtml(m.id)}" ${
              m.id === lastId ? 'selected' : ''
            }>${escapeHtml(m.display_name)}</option>`,
        ),
      ].join('');
    }
  } catch (err) {
    selectEl.innerHTML = `<option value="">명단 불러오기 실패</option>`;
    showError(err.message || '교사 명단을 불러오지 못했습니다.');
  }

  formEl.addEventListener('submit', async (e) => {
    e.preventDefault();
    errEl.hidden = true;

    const memberId = selectEl.value.trim();
    const pin = pwEl.value.trim();

    if (!memberId) {
      showError('교사 이름을 선택해 주세요.');
      selectEl.focus();
      return;
    }
    if (!/^\d{4}$/.test(pin)) {
      showError('숫자 4자리 비밀번호(PIN)를 입력해 주세요. (초기 비밀번호: 0000)');
      pwEl.focus();
      return;
    }

    submitEl.disabled = true;
    submitEl.textContent = '확인 중...';

    try {
      const { member, isDefaultPin } = await loginWithMember(memberId, pin);
      if (
        isPushSupported() &&
        Notification.permission === 'default' &&
        !(isIosDevice() && !isStandalonePwa())
      ) {
        try {
          await enablePushNotifications(member.id);
          showToast('푸시 알림이 허용되었습니다.', 'success');
        } catch {
          // 사용자가 거부하거나 브라우저 제약이 있어도 로그인은 정상 진행
          showToast('알림은 설정·알림 탭에서 언제든 켤 수 있습니다.', 'info');
        }
      } else {
        await syncPushSubscriptionIfActive(member.id);
      }
      if (isDefaultPin) {
        showToast(`${member.display_name}T 로그인 완료 — 설정·알림 탭에서 0000 비밀번호를 변경해 주세요.`, 'info', 4800);
      } else {
        showToast(`${member.display_name} 선생님 로그인 완료`, 'success');
      }
      onLoginSuccess();
    } catch (err) {
      showError(err.message || '로그인에 실패했습니다.');
      submitEl.disabled = false;
      submitEl.textContent = '로그인';
      pwEl.value = '';
      pwEl.focus();
    }
  });
}
