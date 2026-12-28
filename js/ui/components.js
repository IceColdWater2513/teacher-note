import { state } from '../core/state.js';
import { getSignedMediaUrl, triggerUrlDownload } from '../services/media-service.js';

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

export function isRealAdmin() {
  return state.role === 'admin';
}

export function isAdmin() {
  return state.role === 'admin' && !state.previewAsTeacher;
}

export function canEditPost(authorMemberId) {
  if (isAdmin()) return true;
  if (!authorMemberId || !state.activeMember?.id) return false;
  return authorMemberId === state.activeMember.id;
}

export function adminBadgeHtml(text = '임원 전용') {
  return `<span class="badge badge-admin">${escapeHtml(text)}</span>`;
}

export function renderPhoneActionsHtml(phone) {
  const raw = String(phone || '').trim();
  if (!raw) return '-';
  const digits = raw.replace(/[^0-9+]/g, '');
  if (!digits) return escapeHtml(raw);
  return `
    <span class="phone-action-wrap">
      <span>${escapeHtml(raw)}</span>
      <a class="btn btn-secondary btn-xs phone-link-btn" href="tel:${escapeHtml(digits)}">전화</a>
      <a class="btn btn-secondary btn-xs phone-link-btn" href="sms:${escapeHtml(digits)}">문자</a>
    </span>
  `;
}

export function renderPhotoBox(photoPath, label = '사진', sizeClass = 'photo-thumb') {
  if (photoPath) {
    return `<img class="${sizeClass}" data-media-path="${escapeHtml(photoPath)}" alt="${escapeHtml(label)}">`;
  }
  const fullLabel = escapeHtml(label || '-');
  return `<span class="photo-placeholder ${sizeClass}">${fullLabel}</span>`;
}

let modalPopHandler = null;
let modalKeyHandler = null;
let modalTokenSeq = 0;
let activeModalToken = 0;
let modalPrevBodyOverflow = null;

export function openModal(title, bodyHtml) {
  closeModal({ keepHistory: true });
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
  if (modalPrevBodyOverflow === null) {
    modalPrevBodyOverflow = document.body.style.overflow;
  }
  document.body.style.overflow = 'hidden';
  document.body.appendChild(backdrop);

  const myToken = ++modalTokenSeq;
  activeModalToken = myToken;
  try {
    const prevState =
      window.history.state && typeof window.history.state === 'object'
        ? window.history.state
        : {};
    if (prevState.__activeModal) {
      window.history.replaceState(
        { ...prevState, __activeModal: myToken },
        '',
        window.location.href,
      );
    } else {
      window.history.pushState(
        { ...prevState, __activeModal: myToken },
        '',
        window.location.href,
      );
    }
  } catch {
    activeModalToken = 0;
  }

  modalPopHandler = () => {
    if (
      document.getElementById('active-modal') &&
      window.history.state?.__activeModal !== myToken
    ) {
      closeModal({ fromPopState: true });
    }
  };
  modalKeyHandler = (e) => {
    if (
      e.key === 'Escape' &&
      !document.getElementById('photo-lightbox') &&
      document.getElementById('active-modal')
    ) {
      e.preventDefault();
      closeModal();
    }
  };
  window.addEventListener('popstate', modalPopHandler);
  window.addEventListener('keydown', modalKeyHandler);

  return backdrop;
}

export function closeModal({ fromPopState = false, keepHistory = false } = {}) {
  const existing = document.getElementById('active-modal');
  if (existing) {
    if (typeof existing._onClose === 'function') {
      try {
        existing._onClose();
      } catch {
        // ignore
      }
      existing._onClose = null;
    }
    existing.remove();
    if (!keepHistory && modalPrevBodyOverflow !== null && !document.getElementById('photo-lightbox')) {
      document.body.style.overflow = modalPrevBodyOverflow;
      modalPrevBodyOverflow = null;
    }
  }
  if (modalPopHandler) {
    window.removeEventListener('popstate', modalPopHandler);
    modalPopHandler = null;
  }
  if (modalKeyHandler) {
    window.removeEventListener('keydown', modalKeyHandler);
    modalKeyHandler = null;
  }
  const prevToken = activeModalToken;
  activeModalToken = 0;
  if (!fromPopState && !keepHistory && prevToken) {
    try {
      if (
        window.history.state?.__activeModal === prevToken &&
        !window.history.state?.__photoLightbox
      ) {
        window.history.back();
      }
    } catch {
      // ignore
    }
  }
}

// =====================================================================
// 전역 사진 확대 보기 (Lightbox)
// =====================================================================
const LIGHTBOX_MIN_ZOOM = 1;
const LIGHTBOX_MAX_ZOOM = 3;
const LIGHTBOX_ZOOM_STEP = 0.5;

let lightboxKeyHandler = null;
let lightboxPopHandler = null;
let lightboxTokenSeq = 0;
let activeLightboxToken = 0;
let prevBodyOverflow = '';
let lightboxDelegationInstalled = false;

export function closePhotoLightbox({ fromPopState = false, keepHistory = false } = {}) {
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
  if (lightboxPopHandler) {
    window.removeEventListener('popstate', lightboxPopHandler);
    lightboxPopHandler = null;
  }
  const prevToken = activeLightboxToken;
  activeLightboxToken = 0;
  if (!fromPopState && !keepHistory && prevToken) {
    try {
      if (window.history.state?.__photoLightbox === prevToken) {
        window.history.back();
      }
    } catch {
      // ignore
    }
  }
}

export function openPhotoLightbox(srcOrItems, altOrStartIndex = '사진') {
  const items = Array.isArray(srcOrItems)
    ? srcOrItems.filter((it) => it && it.src)
    : srcOrItems
      ? [{ src: srcOrItems, alt: typeof altOrStartIndex === 'string' ? altOrStartIndex : '사진', filename: '' }]
      : [];
  if (items.length === 0) return;

  let currentIdx = Array.isArray(srcOrItems)
    ? Math.min(items.length - 1, Math.max(0, Number(altOrStartIndex) || 0))
    : 0;
  const hasMultiple = items.length > 1;

  closePhotoLightbox({ keepHistory: true });

  let zoom = 1;
  let touchStartX = null;
  let touchStartY = null;

  const backdrop = document.createElement('div');
  backdrop.id = 'photo-lightbox';
  backdrop.className = 'lightbox-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-label', `${items[currentIdx].alt || '사진'} 확대 보기`);
  backdrop.innerHTML = `
    <div class="lightbox-topbar">
      <div class="lightbox-title-group">
        ${hasMultiple ? `<span class="lightbox-counter" data-lb-counter>${currentIdx + 1} / ${items.length}</span>` : ''}
        <div class="lightbox-title" data-lb-title>${escapeHtml(items[currentIdx].alt || '사진')}</div>
      </div>
      <div class="lightbox-actions">
        <button type="button" class="lightbox-btn" data-lb-zoom="out" aria-label="축소">−</button>
        <button type="button" class="lightbox-btn lightbox-zoom-label" data-lb-zoom="reset" title="원래 크기로">100%</button>
        <button type="button" class="lightbox-btn" data-lb-zoom="in" aria-label="확대">+</button>
        <button type="button" class="lightbox-btn" data-lb-download>다운로드</button>
        <a class="lightbox-btn" data-lb-orig href="${escapeHtml(items[currentIdx].src)}" target="_blank" rel="noopener">원본</a>
        <button type="button" class="lightbox-btn lightbox-close-btn" data-lb-close>닫기</button>
      </div>
    </div>
    <div class="lightbox-stage-wrap">
      ${hasMultiple ? `<button type="button" class="lightbox-nav-btn prev" data-lb-nav="prev" aria-label="이전 사진">‹</button>` : ''}
      <div class="lightbox-stage" data-lb-stage>
        <img class="lightbox-img" src="${escapeHtml(items[currentIdx].src)}" alt="${escapeHtml(items[currentIdx].alt || '사진')}" data-lb-img>
      </div>
      ${hasMultiple ? `<button type="button" class="lightbox-nav-btn next" data-lb-nav="next" aria-label="다음 사진">›</button>` : ''}
    </div>
    ${
      hasMultiple
        ? `<div class="lightbox-thumbs" data-lb-thumbs>
             ${items
               .map(
                 (it, idx) => `
                   <button type="button" class="lightbox-thumb-btn ${idx === currentIdx ? 'active' : ''}" data-lb-goto="${idx}" aria-label="${idx + 1}번째 사진">
                     <img src="${escapeHtml(it.src)}" alt="${escapeHtml(it.alt || `사진 ${idx + 1}`)}">
                   </button>
                 `,
               )
               .join('')}
           </div>`
        : ''
    }
  `;

  const imgEl = backdrop.querySelector('[data-lb-img]');
  const stageEl = backdrop.querySelector('[data-lb-stage]');
  const titleEl = backdrop.querySelector('[data-lb-title]');
  const counterEl = backdrop.querySelector('[data-lb-counter]');
  const origEl = backdrop.querySelector('[data-lb-orig]');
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

  const showSlide = (nextIdx) => {
    if (!items.length) return;
    currentIdx = ((nextIdx % items.length) + items.length) % items.length;
    const cur = items[currentIdx];
    imgEl.src = cur.src;
    imgEl.alt = cur.alt || '사진';
    if (titleEl) titleEl.textContent = cur.alt || '사진';
    if (counterEl) counterEl.textContent = `${currentIdx + 1} / ${items.length}`;
    if (origEl) origEl.href = cur.src;
    backdrop.setAttribute('aria-label', `${cur.alt || '사진'} 확대 보기`);
    backdrop.querySelectorAll('[data-lb-goto]').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.lbGoto) === currentIdx);
    });
    stageEl.scrollTop = 0;
    stageEl.scrollLeft = 0;
    applyZoom(1);
  };

  backdrop.addEventListener('click', (e) => {
    if (e.target.closest('[data-lb-close]')) {
      closePhotoLightbox();
      return;
    }
    const navBtn = e.target.closest('[data-lb-nav]');
    if (navBtn && hasMultiple) {
      showSlide(navBtn.dataset.lbNav === 'next' ? currentIdx + 1 : currentIdx - 1);
      return;
    }
    const gotoBtn = e.target.closest('[data-lb-goto]');
    if (gotoBtn && hasMultiple) {
      showSlide(Number(gotoBtn.dataset.lbGoto));
      return;
    }
    if (e.target.closest('[data-lb-download]')) {
      const cur = items[currentIdx];
      const safeName =
        cur.filename ||
        `${(cur.alt || 'photo').replace(/[\\/:*?"<>|]/g, '_')}.jpg`;
      triggerUrlDownload(cur.src, safeName).catch((err) => showToast(err.message, 'error'));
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

  if (hasMultiple) {
    stageEl.addEventListener(
      'touchstart',
      (e) => {
        if (zoom > 1 || e.touches.length !== 1) {
          touchStartX = null;
          touchStartY = null;
          return;
        }
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
      },
      { passive: true },
    );
    stageEl.addEventListener(
      'touchend',
      (e) => {
        if (touchStartX == null || zoom > 1 || e.changedTouches.length !== 1) return;
        const dx = e.changedTouches[0].clientX - touchStartX;
        const dy = e.changedTouches[0].clientY - touchStartY;
        touchStartX = null;
        touchStartY = null;
        if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2) {
          showSlide(dx < 0 ? currentIdx + 1 : currentIdx - 1);
        }
      },
      { passive: true },
    );
  }

  lightboxKeyHandler = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closePhotoLightbox();
    } else if (hasMultiple && e.key === 'ArrowLeft') {
      e.preventDefault();
      showSlide(currentIdx - 1);
    } else if (hasMultiple && e.key === 'ArrowRight') {
      e.preventDefault();
      showSlide(currentIdx + 1);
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

  const myToken = ++lightboxTokenSeq;
  activeLightboxToken = myToken;
  try {
    const prevState =
      window.history.state && typeof window.history.state === 'object'
        ? window.history.state
        : {};
    if (prevState.__photoLightbox) {
      window.history.replaceState(
        { ...prevState, __photoLightbox: myToken },
        '',
        window.location.href,
      );
    } else {
      window.history.pushState(
        { ...prevState, __photoLightbox: myToken },
        '',
        window.location.href,
      );
    }
  } catch {
    activeLightboxToken = 0;
  }
  lightboxPopHandler = () => {
    if (
      document.getElementById('photo-lightbox') &&
      window.history.state?.__photoLightbox !== myToken
    ) {
      closePhotoLightbox({ fromPopState: true });
    }
  };
  window.addEventListener('popstate', lightboxPopHandler);

  applyZoom(1);
}

export function installPhotoLightboxDelegation() {
  if (lightboxDelegationInstalled) return;
  lightboxDelegationInstalled = true;

  document.addEventListener(
    'click',
    (e) => {
      const img = e.target.closest?.('img[data-media-path]');
      if (!img || img.dataset.noLightbox === '1') return;
      // 학생/교사 목록 행 클릭 상세 이동과 충돌 방지 (반드시 동기적으로 차단)
      e.preventDefault();
      e.stopPropagation();

      (async () => {
        const clickedSrc =
          img.currentSrc ||
          img.getAttribute('src') ||
          (await getSignedMediaUrl(img.dataset.mediaPath));
        if (!clickedSrc) return;
        if (!img.getAttribute('src')) img.src = clickedSrc;

        const gallery = img.closest('[data-photo-gallery]');
        if (gallery) {
          const imgs = [...gallery.querySelectorAll('img[data-media-path]')];
          const resolvedUrls = await Promise.all(
            imgs.map(async (el) => {
              if (el === img) return clickedSrc;
              const cur = el.currentSrc || el.getAttribute('src') || '';
              if (cur) return cur;
              const fetched = await getSignedMediaUrl(el.dataset.mediaPath);
              if (fetched) el.src = fetched;
              return fetched;
            }),
          );
          const items = [];
          let startIdx = 0;
          imgs.forEach((el, idx) => {
            const s = resolvedUrls[idx];
            if (!s) return;
            if (el === img) startIdx = items.length;
            items.push({
              src: s,
              alt: el.getAttribute('alt') || '사진',
              filename: el.dataset.filename || '',
            });
          });
          if (items.length > 0) {
            openPhotoLightbox(items, startIdx);
            return;
          }
        }
        openPhotoLightbox(clickedSrc, img.getAttribute('alt') || '사진');
      })();
    },
    true,
  );
}
