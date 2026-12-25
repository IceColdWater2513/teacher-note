import {
  fetchMemberList,
  getLastSelectedMemberId,
  loginWithMember,
} from '../services/auth-service.js';
import { syncPushSubscriptionIfActive } from '../services/push-service.js';
import { isSupabaseConfigured } from '../config.js';
import { escapeHtml, showToast } from './components.js';

export async function renderLoginView(root, { onLoginSuccess }) {
  const configured = isSupabaseConfigured();
  const lastId = getLastSelectedMemberId();

  root.innerHTML = `
    <main class="login-shell">
      <section class="login-card">
        <div class="brand-mark" aria-hidden="true">교</div>
        <h1 class="login-title">중랑교회 중고등부 교사수첩</h1>
        <p class="login-subtitle">이름을 선택하고 공용 비밀번호를 입력해 주세요.</p>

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
            <label for="shared-password">공용 비밀번호</label>
            <input
              id="shared-password"
              name="password"
              type="password"
              autocomplete="current-password"
              placeholder="비밀번호 입력"
              required
              ${configured ? '' : 'disabled'}
            >
          </div>

          <button id="login-submit" type="submit" class="btn btn-primary" ${configured ? '' : 'disabled'}>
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
    const password = pwEl.value.trim();

    if (!memberId) {
      showError('교사 이름을 선택해 주세요.');
      selectEl.focus();
      return;
    }
    if (!password) {
      showError('공용 비밀번호를 입력해 주세요.');
      pwEl.focus();
      return;
    }

    submitEl.disabled = true;
    submitEl.textContent = '확인 중...';

    try {
      const { member } = await loginWithMember(memberId, password);
      // 이미 알림이 허용된 기기라면 새 사용자 member_id/role로 조용히 동기화
      await syncPushSubscriptionIfActive(member.id);
      showToast(`${member.display_name} 선생님, 반갑습니다!`, 'success');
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
