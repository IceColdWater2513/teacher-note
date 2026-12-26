import { getSupabase } from '../core/supabase-client.js';

const BUCKET = 'teacher-media';
const signedUrlCache = new Map(); // path -> { url, expiresAt }

export function getPhotoPaths(row, max = 3) {
  if (Array.isArray(row?.photo_paths) && row.photo_paths.length > 0) {
    return row.photo_paths.filter(Boolean).slice(0, max);
  }
  return row?.photo_path ? [row.photo_path] : [];
}

export async function getSignedMediaUrl(path) {
  if (!path) return '';
  const cached = signedUrlCache.get(path);
  if (cached && cached.expiresAt > Date.now() + 60_000) {
    return cached.url;
  }

  const supabase = getSupabase();
  if (!supabase) return '';

  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(path, 3600);

  if (error || !data?.signedUrl) return '';
  signedUrlCache.set(path, {
    url: data.signedUrl,
    expiresAt: Date.now() + 3500_000,
  });
  return data.signedUrl;
}

// 이미지 업로드 전 클라이언트 자동 리사이징 (최대 1200px JPEG 0.82)
async function compressImageFile(file, maxEdge = 1200, quality = 0.82) {
  if (!file.type.startsWith('image/')) return file;
  return new Promise((resolve) => {
    const img = new Image();
    const objUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objUrl);
      let { width, height } = img;
      if (width <= maxEdge && height <= maxEdge && file.size < 450_000) {
        resolve(file);
        return;
      }
      if (width > height && width > maxEdge) {
        height = Math.round((height * maxEdge) / width);
        width = maxEdge;
      } else if (height >= width && height > maxEdge) {
        width = Math.round((width * maxEdge) / height);
        height = maxEdge;
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve(file);
            return;
          }
          resolve(new File([blob], 'photo.jpg', { type: 'image/jpeg' }));
        },
        'image/jpeg',
        quality,
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      resolve(file);
    };
    img.src = objUrl;
  });
}

function makeStoragePath(folder, ext) {
  const rand = Math.random().toString(36).slice(2, 10);
  const safeExt = ext.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'bin';
  return `${folder}/${Date.now()}_${rand}.${safeExt}`;
}

export async function uploadPrivateImage(folder, file) {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase 연결이 필요합니다.');
  const compressed = await compressImageFile(file);
  const ext = compressed.type === 'image/png' ? 'png' : 'jpg';
  const path = makeStoragePath(folder, ext);

  const { error } = await supabase.storage.from(BUCKET).upload(path, compressed, {
    contentType: compressed.type || 'image/jpeg',
    upsert: false,
  });
  if (error) throw new Error(`사진 업로드 실패: ${error.message}`);
  return path;
}

export async function uploadPrivateAttachment(folder, file) {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase 연결이 필요합니다.');
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('첨부파일은 10MB 이하만 업로드할 수 있습니다.');
  }
  const origName = file.name || 'file';
  const dot = origName.lastIndexOf('.');
  const ext = dot > 0 ? origName.slice(dot + 1) : 'bin';
  const path = makeStoragePath(folder, ext);

  const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
    contentType: file.type || 'application/octet-stream',
    upsert: false,
  });
  if (error) throw new Error(`파일 업로드 실패: ${error.message}`);
  return { path, name: origName };
}

export function hydratePrivateImages(container) {
  const imgs = container.querySelectorAll('img[data-media-path]');
  imgs.forEach(async (img) => {
    const path = img.dataset.mediaPath;
    if (!path) return;
    const url = await getSignedMediaUrl(path);
    if (url) {
      img.src = url;
      if (!img.title) img.title = '클릭하여 확대 보기';
    }
  });
}

function inferDownloadFilename(path, preferredName = '') {
  if (preferredName && preferredName.trim()) return preferredName.trim();
  const base = String(path || '').split('/').pop() || 'file';
  return base;
}

export async function triggerUrlDownload(url, filename = 'download') {
  if (!url) throw new Error('다운로드 URL을 생성하지 못했습니다.');
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = filename || 'download';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
  } catch {
    // CORS/iOS fallback: 새 탭에서 열어 사용자가 직접 저장 가능
    window.open(url, '_blank', 'noopener');
  }
}

export async function downloadPrivateMedia(path, preferredName = '') {
  if (!path) throw new Error('파일 경로가 없습니다.');
  const url = await getSignedMediaUrl(path);
  if (!url) throw new Error('다운로드 링크 생성에 실패했습니다.');
  const filename = inferDownloadFilename(path, preferredName);
  await triggerUrlDownload(url, filename);
}
