import { state, getMemberName } from '../core/state.js';
import { addDays, getCurrentWeekSunday, getSundays2027 } from '../core/date-utils.js';
import {
  deleteRow,
  listTable,
  loadWeeklyLessons,
  saveRow,
  saveWeeklyLesson,
} from '../services/db-service.js';
import {
  getSignedMediaUrl,
  hydratePrivateImages,
  uploadPrivateAttachment,
  uploadPrivateImage,
} from '../services/media-service.js';
import { sendPushNotification } from '../services/push-service.js';
import {
  adminBadgeHtml,
  canEditPost,
  closeModal,
  escapeHtml,
  isAdmin,
  openModal,
  showToast,
} from './components.js';

export async function renderNoticesView(container) {
  container.innerHTML = `<div class="card"><p class="card-desc">공지사항을 불러오는 중...</p></div>`;

  const [notices, lessonsMap] = await Promise.all([
    listTable('teacher_notices', 'created_at', false),
    loadWeeklyLessons(),
  ]);

  // 상단 고정 우선 정렬
  notices.sort((a, b) => {
    if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
    return (b.created_at || '').localeCompare(a.created_at || '');
  });

  const thisSun = getCurrentWeekSunday();
  const prevSun = addDays(thisSun, -7);
  const nextSun = addDays(thisSun, 7);

  let searchQuery = '';

  const render = () => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = notices.filter((n) => {
      if (!q) return true;
      const author = getMemberName(n.author_member_id, '').toLowerCase();
      return (
        (n.title || '').toLowerCase().includes(q) ||
        (n.content || '').toLowerCase().includes(q) ||
        author.includes(q)
      );
    });

    const lessonBox = (label, sun, isCurrent = false) => {
      const row = lessonsMap.get(sun);
      return `
        <div class="lesson-box ${isCurrent ? 'current' : ''}">
          <div class="row-between">
            <strong>${label} (${sun})</strong>
          </div>
          <div class="meta-line"><strong>공과:</strong> ${escapeHtml(row?.lesson_title || '미등록')}</div>
          <div class="meta-line" style="white-space:pre-wrap;"><strong>암송:</strong> ${escapeHtml(row?.memory_verse || '미등록')}</div>
        </div>
      `;
    };

    container.innerHTML = `
      <section class="card card-strong">
        <div class="card-header">
          <h2 class="card-title">공과제목 · 암송 안내</h2>
          ${
            isAdmin()
              ? `<div class="row-gap">
                   ${adminBadgeHtml()}
                   <button type="button" class="btn btn-secondary btn-sm" id="btn-edit-lessons">공과·암송 관리</button>
                 </div>`
              : ''
          }
        </div>
        <div class="lesson-grid">
          ${lessonBox('지난주', prevSun)}
          ${lessonBox('이번주', thisSun, true)}
          ${lessonBox('다음주', nextSun)}
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <h2 class="card-title">공지사항 (${filtered.length})</h2>
          <button type="button" class="btn btn-sm" id="btn-new-notice">공지 작성</button>
        </div>

        <div class="toolbar">
          <input id="notice-search" type="search" placeholder="제목, 내용, 작성자 검색" value="${escapeHtml(searchQuery)}" style="flex:1;min-width:180px;">
        </div>

        <div class="item-list">
          ${
            filtered.length === 0
              ? `<p class="card-desc">등록된 공지사항이 없습니다.</p>`
              : filtered
                  .map((n) => {
                    const author = getMemberName(n.author_member_id);
                    const dateStr = (n.created_at || '').slice(0, 10);
                    const editable = canEditPost(n.author_member_id);
                    return `
                      <article class="list-row ${n.is_pinned ? 'card-strong' : ''}">
                        <div class="row-between">
                          <div class="row-gap">
                            ${n.is_pinned ? `<span class="badge badge-pinned">중요 고정</span>` : ''}
                            <strong>${escapeHtml(n.title)}</strong>
                          </div>
                          <div class="row-gap">
                            ${
                              isAdmin()
                                ? `<button type="button" class="btn btn-secondary btn-sm" data-action="push" data-id="${n.id}">전체 푸시 ${adminBadgeHtml('임원')}</button>
                                   <button type="button" class="btn btn-secondary btn-sm" data-action="pin" data-id="${n.id}">${n.is_pinned ? '고정 해제' : '상단 고정'}</button>`
                                : ''
                            }
                            ${
                              editable
                                ? `<button type="button" class="btn btn-secondary btn-sm" data-action="edit" data-id="${n.id}">수정</button>
                                   <button type="button" class="btn btn-danger btn-sm" data-action="delete" data-id="${n.id}">삭제</button>`
                                : ''
                            }
                          </div>
                        </div>
                        <div class="meta-line">작성자: ${escapeHtml(author)} · ${escapeHtml(dateStr)}</div>
                        ${n.content ? `<p class="post-body">${escapeHtml(n.content)}</p>` : ''}
                        ${n.photo_path ? `<img class="post-photo" data-media-path="${escapeHtml(n.photo_path)}" alt="공지 사진">` : ''}
                        ${
                          n.attachment_path
                            ? `<div class="meta-line" style="margin-top:8px;">
                                 첨부파일: <button type="button" class="btn btn-secondary btn-sm" data-action="download" data-path="${escapeHtml(n.attachment_path)}" data-name="${escapeHtml(n.attachment_name || '첨부파일')}">${escapeHtml(n.attachment_name || '첨부파일 다운로드')}</button>
                               </div>`
                            : ''
                        }
                      </article>
                    `;
                  })
                  .join('')
          }
        </div>
      </section>
    `;

    hydratePrivateImages(container);

    container.querySelector('#notice-search')?.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      render();
      const input = container.querySelector('#notice-search');
      if (input) {
        input.focus();
        input.setSelectionRange(searchQuery.length, searchQuery.length);
      }
    });

    container.querySelector('#btn-new-notice')?.addEventListener('click', () => {
      openNoticeModal(null, () => renderNoticesView(container));
    });

    container.querySelector('#btn-edit-lessons')?.addEventListener('click', () => {
      openLessonsModal(lessonsMap, () => renderNoticesView(container));
    });

    container.querySelectorAll('[data-action]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const action = btn.dataset.action;
        const id = btn.dataset.id;
        const item = notices.find((x) => x.id === id);

        if (action === 'download') {
          const url = await getSignedMediaUrl(btn.dataset.path);
          if (!url) {
            showToast('첨부파일 링크 생성 실패', 'error');
            return;
          }
          window.open(url, '_blank', 'noopener');
          return;
        }
        if (!item) return;

        if (action === 'edit') {
          openNoticeModal(item, () => renderNoticesView(container));
        } else if (action === 'delete') {
          if (!window.confirm('이 공지사항을 삭제할까요?')) return;
          try {
            await deleteRow('teacher_notices', item.id);
            showToast('공지사항이 삭제되었습니다.', 'info');
            await renderNoticesView(container);
          } catch (err) {
            showToast(err.message, 'error');
          }
        } else if (action === 'pin') {
          try {
            await saveRow('teacher_notices', { is_pinned: !item.is_pinned }, item.id);
            showToast(item.is_pinned ? '고정이 해제되었습니다.' : '상단에 고정되었습니다.', 'success');
            await renderNoticesView(container);
          } catch (err) {
            showToast(err.message, 'error');
          }
        } else if (action === 'push') {
          if (!window.confirm(`"${item.title}" 공지를 모든 교사에게 푸시 알림으로 발송할까요?`)) return;
          btn.disabled = true;
          try {
            const res = await sendPushNotification({
              title: `[공지] ${item.title}`,
              body: (item.content || '교사수첩에서 공지사항을 확인해 주세요.').slice(0, 140),
              url: '#notices',
              targetRole: 'all',
            });
            showToast(`발송 완료 (성공 ${res.sent} / 실패 ${res.failed} / 정리 ${res.cleaned})`, 'success', 3500);
          } catch (err) {
            showToast(err.message, 'error', 3500);
          } finally {
            btn.disabled = false;
          }
        }
      });
    });
  };

  render();
}

function openNoticeModal(existing, onSaved) {
  const modal = openModal(
    existing ? '공지사항 수정' : '공지사항 작성',
    `
      <form id="notice-form">
        <div class="field">
          <label for="n-title">제목 (필수)</label>
          <input id="n-title" type="text" required value="${escapeHtml(existing?.title || '')}">
        </div>
        <div class="field">
          <label for="n-content">내용</label>
          <textarea id="n-content" rows="6">${escapeHtml(existing?.content || '')}</textarea>
        </div>
        <div class="field">
          <label for="n-photo">사진 첨부 (선택)</label>
          <input id="n-photo" type="file" accept="image/*">
        </div>
        <div class="field">
          <label for="n-file">첨부파일 (선택, 최대 10MB)</label>
          <input id="n-file" type="file">
        </div>
        ${
          isAdmin()
            ? `<div class="field">
                 <label>
                   <input id="n-pinned" type="checkbox" style="width:auto;min-height:auto;" ${existing?.is_pinned ? 'checked' : ''}>
                   중요 공지사항 상단 고정 ${adminBadgeHtml()}
                 </label>
               </div>`
            : ''
        }
        <button type="submit" class="btn btn-block" id="n-submit">저장</button>
      </form>
    `,
  );

  modal.querySelector('#notice-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = modal.querySelector('#n-title').value.trim();
    const content = modal.querySelector('#n-content').value.trim();
    const photoFile = modal.querySelector('#n-photo').files[0];
    const attachFile = modal.querySelector('#n-file').files[0];
    const pinnedEl = modal.querySelector('#n-pinned');
    const submitBtn = modal.querySelector('#n-submit');

    if (!title) {
      showToast('제목을 입력해 주세요.', 'error');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = '저장 중...';
    try {
      let photo_path = existing?.photo_path || '';
      let attachment_path = existing?.attachment_path || '';
      let attachment_name = existing?.attachment_name || '';

      if (photoFile) {
        photo_path = await uploadPrivateImage('notices', photoFile);
      }
      if (attachFile) {
        const up = await uploadPrivateAttachment('attachments', attachFile);
        attachment_path = up.path;
        attachment_name = up.name;
      }

      const payload = {
        title,
        content,
        photo_path,
        attachment_path,
        attachment_name,
      };
      if (isAdmin() && pinnedEl) {
        payload.is_pinned = pinnedEl.checked;
      }
      if (!existing) {
        payload.author_member_id = state.activeMember?.id || null;
      }

      await saveRow('teacher_notices', payload, existing?.id || null);
      closeModal();
      showToast('공지사항이 저장되었습니다.', 'success');
      onSaved();
    } catch (err) {
      showToast(err.message, 'error');
      submitBtn.disabled = false;
      submitBtn.textContent = '저장';
    }
  });
}

function openLessonsModal(lessonsMap, onSaved) {
  const sundays = [...new Set([...lessonsMap.keys(), ...getSundays2027()])].sort();
  const defSun = sundays.includes(getCurrentWeekSunday())
    ? getCurrentWeekSunday()
    : sundays[0];

  const modal = openModal(
    '주차별 공과제목 · 암송 관리 (임원 전용)',
    `
      <form id="lesson-form">
        <div class="field">
          <label for="l-week">주일 날짜 선택</label>
          <select id="l-week">
            ${sundays
              .map(
                (s) =>
                  `<option value="${s}" ${s === defSun ? 'selected' : ''}>${s} 주일</option>`,
              )
              .join('')}
          </select>
        </div>
        <div class="field">
          <label for="l-title">공과제목</label>
          <input id="l-title" type="text" placeholder="예: 1과 하나님의 창조">
        </div>
        <div class="field">
          <label for="l-verse">암송 구절</label>
          <textarea id="l-verse" rows="4" placeholder="예: 평생에 자기 옆에 두고 읽어서 ... (신 17:19)"></textarea>
        </div>
        <button type="submit" class="btn btn-block" id="l-submit">해당 주 저장</button>
      </form>
    `,
  );

  const weekEl = modal.querySelector('#l-week');
  const titleEl = modal.querySelector('#l-title');
  const verseEl = modal.querySelector('#l-verse');

  const fill = () => {
    const row = lessonsMap.get(weekEl.value);
    titleEl.value = row?.lesson_title || '';
    verseEl.value = row?.memory_verse || '';
  };
  fill();
  weekEl.addEventListener('change', fill);

  modal.querySelector('#lesson-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = modal.querySelector('#l-submit');
    btn.disabled = true;
    try {
      await saveWeeklyLesson(weekEl.value, titleEl.value.trim(), verseEl.value.trim());
      closeModal();
      showToast('공과제목·암송이 저장되었습니다.', 'success');
      onSaved();
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
    }
  });
}
