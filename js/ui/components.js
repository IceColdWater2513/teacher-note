import { state } from '../core/state.js';
import { triggerUrlDownload } from '../services/media-service.js';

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
  const fullLabel = escapeHtml(label || '-');
  return `<span class="photo-placeholder ${sizeClass}">${fullLabel}</span>`;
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

// =====================================================================
// 전역 사진 확대 보기 (Lightbox)
// =====================================================================
const LIGHTBOX_MIN_ZOOM = 1;
const LIGHTBOX_MAX_ZOOM = 3;
const LIGHTBOX_ZOOM_STEP = 0.5;

let lightboxKeyHandler = null;
let prevBodyOverflow = '';
let lightboxDelegationInstalled = false;

export function closePhotoLightbox() {
  const existing = document.getElementById('photo-lightbox');
  if (existing) {
    existing.remove();
    document.body.style.overflow = prevBodyOverflow;
    prevBodyOverflow = '';
  }
  if (lightboxKeyHandler) {
    window.removeEventListener('keydown', lightboxKeyHandler);
    lightboxKeyHandler = null;
  }
}

export function openPhotoLightbox(src, alt = '사진') {
  if (!src) return;
  closePhotoLightbox();

  const safeAlt = escapeHtml(alt || '사진');
  const safeSrc = escapeHtml(src);
  let zoom = 1;

  const backdrop = document.createElement('div');
  backdrop.id = 'photo-lightbox';
  backdrop.className = 'lightbox-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-label', `${alt || '사진'} 확대 보기`);
  backdrop.innerHTML = `
    <div class="lightbox-topbar">
      <div class="lightbox-title">${safeAlt}</div>
      <div class="lightbox-actions">
        <button type="button" class="lightbox-btn" data-lb-zoom="out" aria-label="축소">−</button>
        <button type="button" class="lightbox-btn lightbox-zoom-label" data-lb-zoom="reset" title="원래 크기로">100%</button>
        <button type="button" class="lightbox-btn" data-lb-zoom="in" aria-label="확대">+</button>
        <button type="button" class="lightbox-btn" data-lb-download>다운로드</button>
        <a class="lightbox-btn" href="${safeSrc}" target="_blank" rel="noopener">원본</a>
        <button type="button" class="lightbox-btn lightbox-close-btn" data-lb-close>닫기</button>
      </div>
    </div>
    <div class="lightbox-stage" data-lb-stage>
      <img class="lightbox-img" src="${safeSrc}" alt="${safeAlt}" data-lb-img>
    </div>
  `;

  const imgEl = backdrop.querySelector('[data-lb-img]');
  const stageEl = backdrop.querySelector('[data-lb-stage]');
  const zoomLabelEl = backdrop.querySelector('[data-lb-zoom="reset"]');
  const zoomOutBtn = backdrop.querySelector('[data-lb-zoom="out"]');
  const zoomInBtn = backdrop.querySelector('[data-lb-zoom="in"]');

  const applyZoom = (nextZoom) => {
    zoom = Math.min(LIGHTBOX_MAX_ZOOM, Math.max(LIGHTBOX_MIN_ZOOM, nextZoom));
    const pct = Math.round(zoom * 100);
    if (zoomLabelEl) zoomLabelEl.textContent = `${pct}%`;
    if (zoomOutBtn) zoomOutBtn.disabled = zoom <= LIGHTBOX_MIN_ZOOM;
    if (zoomInBtn) zoomInBtn.disabled = zoom >= LIGHTBOX_MAX_ZOOM;

    if (zoom === 1) {
      imgEl.classList.remove('zoomed');
      imgEl.style.width = '';
      imgEl.style.maxWidth = '';
      imgEl.style.maxHeight = '';
      stageEl.classList.remove('is-zoomed');
    } else {
      const baseWidth = Math.min(
        imgEl.naturalWidth || window.innerWidth * 0.9,
        window.innerWidth * 0.94,
      );
      imgEl.classList.add('zoomed');
      imgEl.style.width = `${Math.round(baseWidth * zoom)}px`;
      imgEl.style.maxWidth = 'none';
      imgEl.style.maxHeight = 'none';
      stageEl.classList.add('is-zoomed');
    }
  };

  backdrop.addEventListener('click', (e) => {
    if (e.target.closest('[data-lb-close]')) {
      closePhotoLightbox();
      return;
    }
    if (e.target.closest('[data-lb-download]')) {
      const safeName = `${(alt || 'photo').replace(/[\\/:*?"<>|]/g, '_')}.jpg`;
      triggerUrlDownload(src, safeName).catch((err) => showToast(err.message, 'error'));
      return;
    }
    const zoomBtn = e.target.closest('[data-lb-zoom]');
    if (zoomBtn) {
      const action = zoomBtn.dataset.lbZoom;
      if (action === 'in') applyZoom(zoom + LIGHTBOX_ZOOM_STEP);
      else if (action === 'out') applyZoom(zoom - LIGHTBOX_ZOOM_STEP);
      else applyZoom(1);
      return;
    }
    if (e.target === imgEl) {
      applyZoom(zoom === 1 ? 2 : 1);
      return;
    }
    if (e.target === stageEl || e.target === backdrop) {
      closePhotoLightbox();
    }
  });

  lightboxKeyHandler = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closePhotoLightbox();
    } else if (e.key === '+' || e.key === '=') {
      applyZoom(zoom + LIGHTBOX_ZOOM_STEP);
    } else if (e.key === '-') {
      applyZoom(zoom - LIGHTBOX_ZOOM_STEP);
    } else if (e.key === '0') {
      applyZoom(1);
    }
  };

  prevBodyOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  document.body.appendChild(backdrop);
  window.addEventListener('keydown', lightboxKeyHandler);
  applyZoom(1);
}

export function installPhotoLightboxDelegation() {
  if (lightboxDelegationInstalled) return;
  lightboxDelegationInstalled = true;

  document.addEventListener(
    'click',
    (e) => {
      const img = e.target.closest?.('img[data-media-path]');
      if (!img) return;
      const src = img.currentSrc || img.getAttribute('src') || '';
      if (!src) return;
      // 학생/교사 목록 행 클릭 상세 이동과 충돌 방지
      e.preventDefault();
      e.stopPropagation();
      openPhotoLightbox(src, img.getAttribute('alt') || '사진');
    },
    true,
  );
}
