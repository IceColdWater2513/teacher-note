import {
  downloadPrivateMedia,
  getSignedMediaUrl,
  hydratePrivateImages,
  uploadPrivateImage,
} from '../services/media-service.js';
import { escapeHtml, showToast } from './components.js';

export const MAX_POST_PHOTOS = 3;

export function renderPhotoGalleryHtml(photoPaths, altPrefix = '사진', filenamePrefix = 'photo') {
  const paths = Array.isArray(photoPaths) ? photoPaths.filter(Boolean).slice(0, MAX_POST_PHOTOS) : [];
  if (paths.length === 0) return '';

  const safePrefix = String(filenamePrefix || 'photo').replace(/[\\/:*?"<>|]/g, '_');

  if (paths.length === 1) {
    const p = paths[0];
    const fname = `${safePrefix}.jpg`;
    return `
      <div class="media-block" data-photo-gallery>
        <img
          class="post-photo"
          data-media-path="${escapeHtml(p)}"
          data-filename="${escapeHtml(fname)}"
          alt="${escapeHtml(altPrefix)}"
        >
        <div class="media-actions">
          <button
            type="button"
            class="btn btn-secondary btn-xs"
            data-gallery-download
            data-path="${escapeHtml(p)}"
            data-name="${escapeHtml(fname)}"
          >사진 다운로드</button>
        </div>
      </div>
    `;
  }

  const total = paths.length;
  return `
    <div class="media-block" data-photo-gallery>
      <div class="photo-gallery-grid count-${total}">
        ${paths
          .map((p, idx) => {
            const fname = `${safePrefix}_${idx + 1}.jpg`;
            return `
              <div class="photo-gallery-tile">
                <img
                  class="photo-gallery-img"
                  data-media-path="${escapeHtml(p)}"
                  data-filename="${escapeHtml(fname)}"
                  alt="${escapeHtml(`${altPrefix} ${idx + 1}`)}"
                >
                <span class="photo-gallery-badge">${idx + 1} / ${total}</span>
              </div>
            `;
          })
          .join('')}
      </div>
      <div class="media-actions">
        ${paths
          .map((p, idx) => {
            const fname = `${safePrefix}_${idx + 1}.jpg`;
            return `<button
              type="button"
              class="btn btn-secondary btn-xs"
              data-gallery-download
              data-path="${escapeHtml(p)}"
              data-name="${escapeHtml(fname)}"
            >사진 ${idx + 1} 다운로드</button>`;
          })
          .join('')}
      </div>
    </div>
  `;
}

export function bindGalleryDownloads(container) {
  container?.querySelectorAll('[data-gallery-download]').forEach((btn) => {
    if (btn.dataset.dlBound === '1') return;
    btn.dataset.dlBound = '1';
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      btn.disabled = true;
      try {
        await downloadPrivateMedia(btn.dataset.path, btn.dataset.name || 'photo.jpg');
      } catch (err) {
        showToast(err.message || '다운로드 실패', 'error');
      } finally {
        btn.disabled = false;
      }
    });
  });
}

/**
 * 최대 3장 사진 첨부/미리보기/순서변경/삭제 피커
 * @param {object} opts
 * @param {HTMLElement} opts.mountEl
 * @param {string} opts.folder - Supabase Storage 폴더명
 * @param {string[]} [opts.existingPaths] - 기존 저장된 경로 배열
 * @param {number} [opts.max=3]
 */
export function createMultiPhotoPicker({ mountEl, folder, existingPaths = [], max = MAX_POST_PHOTOS }) {
  // item: { kind: 'existing', path } | { kind: 'new', file, previewUrl }
  const items = (Array.isArray(existingPaths) ? existingPaths : [])
    .filter(Boolean)
    .slice(0, max)
    .map((path) => ({ kind: 'existing', path }));

  let destroyed = false;

  const revokeUrl = (item) => {
    if (item?.kind === 'new' && item.previewUrl) {
      URL.revokeObjectURL(item.previewUrl);
    }
  };

  const render = () => {
    if (!mountEl || destroyed) return;
    const count = items.length;
    const canAdd = count < max;

    mountEl.innerHTML = `
      <div class="multi-photo-picker">
        <div class="row-between">
          <span class="meta-line" style="margin:0;">첨부된 사진: <strong>${count} / ${max}</strong></span>
          ${
            canAdd
              ? `<label class="btn btn-secondary btn-sm multi-photo-add-btn">
                   + 사진 선택
                   <input type="file" accept="image/*" multiple data-mp-input hidden>
                 </label>`
              : `<span class="meta-line" style="margin:0;">최대 ${max}장 선택됨</span>`
          }
        </div>
        ${
          count > 0
            ? `<div class="multi-photo-grid">
                 ${items
                   .map((item, idx) => {
                     const imgHtml =
                       item.kind === 'existing'
                         ? `<img class="multi-photo-thumb" data-media-path="${escapeHtml(item.path)}" data-no-lightbox="1" alt="첨부 사진 ${idx + 1}">`
                         : `<img class="multi-photo-thumb" src="${escapeHtml(item.previewUrl)}" data-no-lightbox="1" alt="새 사진 ${idx + 1}">`;
                     return `
                       <div class="multi-photo-item">
                         <div class="multi-photo-img-wrap">
                           ${imgHtml}
                           <span class="photo-gallery-badge">${idx + 1}</span>
                         </div>
                         <div class="multi-photo-controls">
                           <button type="button" class="btn btn-secondary btn-xs" data-mp-move="${idx}" data-mp-dir="-1" title="앞으로" ${idx === 0 ? 'disabled' : ''}>◀</button>
                           <button type="button" class="btn btn-secondary btn-xs" data-mp-move="${idx}" data-mp-dir="1" title="뒤로" ${idx === count - 1 ? 'disabled' : ''}>▶</button>
                           <button type="button" class="btn btn-danger btn-xs" data-mp-remove="${idx}">삭제</button>
                         </div>
                       </div>
                     `;
                   })
                   .join('')}
               </div>`
            : `<p class="card-desc" style="margin-top:8px;">사진을 최대 ${max}장까지 올릴 수 있으며, 상세 보기에서 좌우 슬라이드로 넘겨볼 수 있습니다.</p>`
        }
      </div>
    `;

    hydratePrivateImages(mountEl);

    mountEl.querySelector('[data-mp-input]')?.addEventListener('change', (e) => {
      const files = [...(e.target.files || [])].filter((f) => f && f.size > 0);
      e.target.value = '';
      if (!files.length) return;

      const remain = max - items.length;
      if (remain <= 0) {
        showToast(`사진은 최대 ${max}장까지 업로드할 수 있습니다.`, 'error');
        return;
      }
      const accepted = files.slice(0, remain);
      if (files.length > remain) {
        showToast(`최대 ${max}장까지 가능해 앞의 ${remain}장만 추가되었습니다.`, 'info');
      }
      for (const file of accepted) {
        items.push({
          kind: 'new',
          file,
          previewUrl: URL.createObjectURL(file),
        });
      }
      render();
    });

    mountEl.querySelectorAll('[data-mp-move]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.mpMove);
        const dir = Number(btn.dataset.mpDir);
        const target = idx + dir;
        if (target < 0 || target >= items.length) return;
        [items[idx], items[target]] = [items[target], items[idx]];
        render();
      });
    });

    mountEl.querySelectorAll('[data-mp-remove]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.mpRemove);
        const [removed] = items.splice(idx, 1);
        revokeUrl(removed);
        render();
      });
    });
  };

  render();

  return {
    getCount: () => items.length,
    async upload() {
      const photo_paths = [];
      for (const item of items) {
        if (item.kind === 'existing') {
          photo_paths.push(item.path);
        } else {
          const uploaded = await uploadPrivateImage(folder, item.file);
          photo_paths.push(uploaded);
        }
      }
      return {
        photo_paths,
        photo_path: photo_paths[0] || '',
      };
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      for (const item of items) revokeUrl(item);
    },
  };
}

// 갤러리 내 아직 signed URL이 로딩 중인 <img>도 슬라이드에서 안전하게 표시
export async function resolveGalleryImgSrc(img) {
  const cur = img.currentSrc || img.getAttribute('src') || '';
  if (cur) return cur;
  const path = img.dataset.mediaPath;
  if (!path) return '';
  return getSignedMediaUrl(path);
}
