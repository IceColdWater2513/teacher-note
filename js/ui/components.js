import { state } from '../core/state.js';

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function showToast(message, type = 'info', duration = 2800) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  root.appendChild(el);
  window.setTimeout(() => el.remove(), duration);
}

export function isAdmin() {
  return state.role === 'admin';
}

export function canEditPost(authorMemberId) {
  if (isAdmin()) return true;
  if (!authorMemberId || !state.activeMember?.id) return false;
  return authorMemberId === state.activeMember.id;
}

export function adminBadgeHtml(text = '임원 전용') {
  return `<span class="badge badge-admin">${escapeHtml(text)}</span>`;
}

export function renderPhotoBox(photoPath, label = '사진', sizeClass = 'photo-thumb') {
  if (photoPath) {
    return `<img class="${sizeClass}" data-media-path="${escapeHtml(photoPath)}" alt="${escapeHtml(label)}">`;
  }
  const initial = escapeHtml((label || '-').slice(0, 2));
  return `<span class="photo-placeholder ${sizeClass}">${initial}</span>`;
}

export function openModal(title, bodyHtml) {
  closeModal();
  const backdrop = document.createElement('div');
  backdrop.id = 'active-modal';
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal-panel" role="dialog" aria-modal="true">
      <div class="modal-header">
        <h3 class="card-title">${escapeHtml(title)}</h3>
        <button type="button" class="btn btn-secondary btn-sm" data-modal-close>닫기</button>
      </div>
      <div class="modal-body">${bodyHtml}</div>
    </div>
  `;
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop || e.target.closest('[data-modal-close]')) {
      closeModal();
    }
  });
  document.body.appendChild(backdrop);
  return backdrop;
}

export function closeModal() {
  document.getElementById('active-modal')?.remove();
}
