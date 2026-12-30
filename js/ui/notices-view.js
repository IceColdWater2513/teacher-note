import { state, getMemberName } from '../core/state.js';
import { addDays, formatKstDateTime, getCurrentWeekSunday, getSundays2027 } from '../core/date-utils.js';
import {
  createNotification,
  deleteRow,
  listTable,
  loadCommentsForPostType,
  loadReactionsForPostType,
  loadWeeklyLessons,
  savePinnedNoticeOrder,
  saveRow,
  saveWeeklyLesson,
} from '../services/db-service.js';
import {
  downloadPrivateMedia,
  getPhotoPaths,
  hydratePrivateImages,
  uploadPrivateAttachment,
} from '../services/media-service.js';
import {
  bindGalleryDownloads,
  createMultiPhotoPicker,
  renderPhotoGalleryHtml,
} from './multi-photo.js';
import { loadSubscribedMemberIds, sendPushNotification } from '../services/push-service.js';
import {
  adminBadgeHtml,
  canEditPost,
  closeModal,
  escapeHtml,
  isAdmin,
  openModal,
  showToast,
} from './components.js';
import {
  bindCommentsInContainer,
  groupCommentsByPostId,
  renderCommentsSectionHtml,
} from './comments-widget.js';
import { groupReactionsByTarget } from './reactions-widget.js';
import { invalidateUnreadBadgeCache, renderNotificationsPanel } from './notifications-panel.js';
import { bindPushTargetPicker, buildPushTargetPickerHtml } from './push-target-picker.js';
import { createRichEditor, renderPostContentHtml, stripRichText } from './rich-editor.js';

export async function renderNoticesView(container, params = null) {
  container.innerHTML = `<div class="card"><p class="card-desc">공지사항을 불러오는 중...</p></div>`;

  const [notices, lessonsMap, comments, reactions] = await Promise.all([
    listTable('teacher_notices', 'created_at', false),
    loadWeeklyLessons(),
    loadCommentsForPostType('notice').catch(() => []),
    loadReactionsForPostType('notice').catch(() => []),
  ]);
  const commentsMap = groupCommentsByPostId(comments);
  const reactionsMap = groupReactionsByTarget(reactions);

  // 상단 고정 우선 정렬 (고정 공지는 pin_order 오름차순 → 최신순)
  notices.sort((a, b) => {
    if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
    if (a.is_pinned && b.is_pinned) {
      const ao = Number.isFinite(Number(a.pin_order)) ? Number(a.pin_order) : 0;
      const bo = Number.isFinite(Number(b.pin_order)) ? Number(b.pin_order) : 0;
      if (ao !== bo) return ao - bo;
    }
    return (b.created_at || '').localeCompare(a.created_at || '');
  });

  const pinnedNotices = notices.filter((n) => n.is_pinned);
  const pinnedIndexMap = new Map(pinnedNotices.map((n, idx) => [n.id, idx]));
  const getNextTopPinOrder = () => {
    if (pinnedNotices.length === 0) return 1;
    return Math.min(...pinnedNotices.map((p) => Number(p.pin_order) || 0)) - 1;
  };

  const thisSun = getCurrentWeekSunday();
  const prevSun = addDays(thisSun, -7);
  const nextSun = addDays(thisSun, 7);

  let searchQuery = '';
  let selectedLessonSun = thisSun;
  const expandedIds = new Set();
  const focusNoticeId = params?.get?.('id');
  if (focusNoticeId) expandedIds.add(String(focusNoticeId));

  const getWeekBadge = (sun) => {
    if (sun === thisSun) return '이번주';
    if (sun === prevSun) return '지난주';
    if (sun === nextSun) return '다음주';
    return '주일';
  };

  const render = () => {
    const drawLessonCard = () => {
      const mount = container.querySelector('#lesson-carousel-mount');
      if (!mount) return;
      const row = lessonsMap.get(selectedLessonSun);
      const label = getWeekBadge(selectedLessonSun);
      const isCurrent = selectedLessonSun === thisSun;
      mount.innerHTML = `
        <div class="lesson-nav-row">
          <div class="row-gap">
            <span class="badge ${isCurrent ? 'badge-success' : ''}">${label}</span>
            <strong>${selectedLessonSun}</strong>
          </div>
          <div class="row-gap">
            ${!isCurrent ? `<button type="button" class="btn btn-secondary btn-xs" id="btn-lesson-today">이번주</button>` : ''}
            <button type="button" class="btn btn-secondary btn-sm lesson-nav-btn" id="btn-lesson-prev" aria-label="이전 주">◀</button>
            <button type="button" class="btn btn-secondary btn-sm lesson-nav-btn" id="btn-lesson-next" aria-label="다음 주">▶</button>
          </div>
        </div>
        <div
          class="lesson-box lesson-box-clickable ${isCurrent ? 'current' : ''}"
          role="button"
          tabindex="0"
          data-open-lesson="${selectedLessonSun}"
          title="클릭하여 확대 보기"
          style="margin-top:8px;"
        >
          <div class="row-between">
            <div style="font-size:0.96rem;"><strong>공과:</strong> ${escapeHtml(row?.lesson_title || '미등록')}</div>
            <span class="meta-line lesson-zoom-hint" style="margin:0;flex-shrink:0;">확대</span>
          </div>
          <div class="meta-line" style="white-space:pre-wrap;margin-top:6px;"><strong>암송:</strong> ${escapeHtml(row?.memory_verse || '미등록')}</div>
        </div>
      `;

      mount.querySelector('#btn-lesson-prev')?.addEventListener('click', () => {
        selectedLessonSun = addDays(selectedLessonSun, -7);
        drawLessonCard();
      });
      mount.querySelector('#btn-lesson-next')?.addEventListener('click', () => {
        selectedLessonSun = addDays(selectedLessonSun, 7);
        drawLessonCard();
      });
      mount.querySelector('#btn-lesson-today')?.addEventListener('click', () => {
        selectedLessonSun = thisSun;
        drawLessonCard();
      });
      const box = mount.querySelector('[data-open-lesson]');
      const open = () => openLessonZoomViewer(selectedLessonSun, lessonsMap, { prevSun, thisSun, nextSun });
      box?.addEventListener('click', open);
      box?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          open();
        }
      });
    };

    container.innerHTML = `
      <div id="notif-center-mount"></div>

      <section class="card card-strong">
        <div class="card-header">
          <h2 class="card-title">공과 · 암송</h2>
          ${
            isAdmin()
              ? `<div class="row-gap">
                   ${adminBadgeHtml()}
                   <button type="button" class="btn btn-secondary btn-sm" id="btn-edit-lessons">관리</button>
                 </div>`
              : ''
          }
        </div>
        <div id="lesson-carousel-mount"></div>
      </section>

      <section class="card">
        <div class="card-header">
          <h2 class="card-title">공지사항 (<span id="notice-count">0</span>)</h2>
          <div class="row-gap">
            ${
              isAdmin()
                ? `<button type="button" class="btn btn-secondary btn-sm" id="btn-pin-order">고정 순서 조정 ${adminBadgeHtml('임원')}</button>`
                : ''
            }
            <button type="button" class="btn btn-sm" id="btn-new-notice">공지 작성</button>
          </div>
        </div>

        <div class="toolbar">
          <input id="notice-search" type="search" placeholder="제목, 내용, 작성자 검색" value="${escapeHtml(searchQuery)}" style="flex:1;min-width:180px;">
        </div>

        <div class="item-list" id="notice-list"></div>
      </section>
    `;

    drawLessonCard();
    renderNotificationsPanel(container.querySelector('#notif-center-mount'));

    container.querySelector('#notice-search')?.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      renderList();
    });

    container.querySelector('#btn-new-notice')?.addEventListener('click', () => {
      openNoticeModal(null, getNextTopPinOrder(), () => renderNoticesView(container));
    });

    container.querySelector('#btn-pin-order')?.addEventListener('click', () => {
      openPinOrderModal(pinnedNotices, () => renderNoticesView(container));
    });

    container.querySelector('#btn-edit-lessons')?.addEventListener('click', () => {
      openLessonsModal(lessonsMap, () => renderNoticesView(container));
    });

    renderList();
  };

  const renderList = () => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = notices.filter((n) => {
      if (!q) return true;
      const author = getMemberName(n.author_member_id, '').toLowerCase();
      return (
        (n.title || '').toLowerCase().includes(q) ||
        stripRichText(n.content || '').toLowerCase().includes(q) ||
        author.includes(q)
      );
    });

    const countEl = container.querySelector('#notice-count');
    if (countEl) countEl.textContent = String(filtered.length);
    const listEl = container.querySelector('#notice-list');
    if (!listEl) return;

    listEl.innerHTML =
      filtered.length === 0
        ? `<p class="card-desc">등록된 공지사항이 없습니다.</p>`
        : filtered
            .map((n) => {
              const author = getMemberName(n.author_member_id);
              const dateStr = formatKstDateTime(n.created_at, 'date');
              const editable = canEditPost(n.author_member_id);
              const pinIdx = pinnedIndexMap.get(n.id);
              const showInlineOrder = isAdmin() && n.is_pinned && !q && pinnedNotices.length > 1;
              const isExpanded = expandedIds.has(String(n.id));
              const photoList = getPhotoPaths(n);
              const commentList = commentsMap.get(String(n.id)) || [];
              const hasAttachment = Boolean(n.attachment_path);
              const plainPreview = stripRichText(n.content || '');
              return `
                <article class="list-row notice-card ${n.is_pinned ? 'card-strong' : ''} ${isExpanded ? 'is-expanded' : 'is-collapsed'}" data-notice-card="${escapeHtml(n.id)}">
                  <div class="row-between">
                    <div class="row-gap notice-toggle-trigger" data-toggle-notice="${escapeHtml(n.id)}" role="button" tabindex="0" style="flex:1;min-width:140px;cursor:pointer;">
                      ${n.is_pinned ? `<span class="badge badge-pinned">중요 고정${pinnedNotices.length > 1 ? ` #${pinIdx + 1}` : ''}</span>` : ''}
                      <strong>${escapeHtml(n.title)}</strong>
                    </div>
                    <div class="row-gap">
                      ${
                        showInlineOrder
                          ? `<button type="button" class="btn btn-secondary btn-sm" data-action="pin-up" data-id="${n.id}" title="위로 이동 (임원 전용)" ${pinIdx === 0 ? 'disabled' : ''}>▲</button>
                             <button type="button" class="btn btn-secondary btn-sm" data-action="pin-down" data-id="${n.id}" title="아래로 이동 (임원 전용)" ${pinIdx === pinnedNotices.length - 1 ? 'disabled' : ''}>▼</button>`
                          : ''
                      }
                      ${
                        isAdmin()
                          ? `<button type="button" class="btn btn-secondary btn-sm" data-action="push" data-id="${n.id}">푸시 발송 ${adminBadgeHtml('임원')}</button>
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
                  <div class="meta-line row-between" style="gap:6px;flex-wrap:wrap;">
                    <span>작성자: ${escapeHtml(author)} · ${escapeHtml(dateStr)}</span>
                    ${
                      !isExpanded
                        ? `<span class="row-gap" style="gap:4px;">
                             ${photoList.length > 0 ? `<span class="badge">사진 ${photoList.length}장</span>` : ''}
                             ${hasAttachment ? `<span class="badge">첨부파일</span>` : ''}
                             ${commentList.length > 0 ? `<span class="badge">댓글 ${commentList.length}</span>` : ''}
                           </span>`
                        : ''
                    }
                  </div>
                  ${
                    isExpanded
                      ? `
                        ${n.content ? renderPostContentHtml(n.content) : ''}
                        ${renderPhotoGalleryHtml(photoList, `${n.title || '공지'} 사진`, `${n.title || 'notice'}_photo`)}
                        ${
                          hasAttachment
                            ? `<div class="meta-line" style="margin-top:8px;">
                                 첨부파일: <button type="button" class="btn btn-secondary btn-sm" data-action="download" data-path="${escapeHtml(n.attachment_path)}" data-name="${escapeHtml(n.attachment_name || '첨부파일')}">${escapeHtml(n.attachment_name || '첨부파일 다운로드')} (다운로드)</button>
                               </div>`
                            : ''
                        }
                        ${renderCommentsSectionHtml('notice', n.id, commentList, reactionsMap)}
                        <div class="notice-fold-row">
                          <button type="button" class="btn btn-secondary btn-xs" data-toggle-notice="${escapeHtml(n.id)}">접기 ▲</button>
                        </div>
                      `
                      : `
                        ${plainPreview ? `<p class="notice-preview-text" data-toggle-notice="${escapeHtml(n.id)}" role="button" tabindex="0">${escapeHtml(plainPreview)}</p>` : ''}
                        <div class="notice-fold-row">
                          <button type="button" class="btn btn-secondary btn-xs" data-toggle-notice="${escapeHtml(n.id)}">전체 보기 ▼</button>
                        </div>
                      `
                  }
                </article>
              `;
            })
            .join('');

    hydratePrivateImages(listEl);
    bindGalleryDownloads(listEl);
    bindCommentsInContainer(listEl, {
      postType: 'notice',
      commentsMap,
      reactionsMap,
      getPostMeta: (pid) => {
        const post = notices.find((x) => String(x.id) === String(pid));
        return {
          authorMemberId: post?.author_member_id || null,
          targetUrl: `#notices?id=${encodeURIComponent(post?.id || pid)}`,
          label: `공지 "${post?.title || ''}"`,
        };
      },
    });

    listEl.querySelectorAll('[data-toggle-notice]').forEach((el) => {
      const toggle = (e) => {
        if (e.target.closest('[data-action]')) return;
        const nid = String(el.dataset.toggleNotice);
        if (expandedIds.has(nid)) expandedIds.delete(nid);
        else expandedIds.add(nid);
        renderList();
      };
      el.addEventListener('click', toggle);
      if (el.tagName !== 'BUTTON') {
        el.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            toggle(e);
          }
        });
      }
    });

    listEl.querySelectorAll('[data-action]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const action = btn.dataset.action;
        const id = btn.dataset.id;
        const item = notices.find((x) => x.id === id);

        if (action === 'download') {
          btn.disabled = true;
          try {
            await downloadPrivateMedia(btn.dataset.path, btn.dataset.name || 'file');
          } catch (err) {
            showToast(err.message || '다운로드 실패', 'error');
          } finally {
            btn.disabled = false;
          }
          return;
        }
        if (!item) return;

        if (action === 'edit') {
          openNoticeModal(item, getNextTopPinOrder(), () => renderNoticesView(container));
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
            const nextPinned = !item.is_pinned;
            await saveRow(
              'teacher_notices',
              {
                is_pinned: nextPinned,
                pin_order: nextPinned ? getNextTopPinOrder() : 0,
              },
              item.id,
            );
            showToast(item.is_pinned ? '고정이 해제되었습니다.' : '상단에 고정되었습니다.', 'success');
            await renderNoticesView(container);
          } catch (err) {
            showToast(err.message, 'error');
          }
        } else if (action === 'pin-up' || action === 'pin-down') {
          const curIdx = pinnedIndexMap.get(item.id);
          const targetIdx = action === 'pin-up' ? curIdx - 1 : curIdx + 1;
          if (curIdx == null || targetIdx < 0 || targetIdx >= pinnedNotices.length) return;
          btn.disabled = true;
          try {
            const ids = pinnedNotices.map((p) => p.id);
            [ids[curIdx], ids[targetIdx]] = [ids[targetIdx], ids[curIdx]];
            await savePinnedNoticeOrder(ids);
            showToast('상단 고정 순서가 변경되었습니다.', 'success');
            await renderNoticesView(container);
          } catch (err) {
            showToast(err.message, 'error');
            btn.disabled = false;
          }
        } else if (action === 'push') {
          await openNoticePushModal(item, () => renderNoticesView(container));
        }
      });
    });
  };

  render();
}

async function openNoticePushModal(item, onSent = null) {
  const defaultTitle = `[공지] ${item.title}`;
  const defaultBody = (stripRichText(item.content || '') || '교사수첩에서 공지사항을 확인해 주세요.').slice(0, 140);
  const subInfo = await loadSubscribedMemberIds();

  const modal = openModal(
    '공지사항 푸시 발송 (임원 전용)',
    `
      <form id="notice-push-form">
        ${buildPushTargetPickerHtml('npush')}
        <div class="field">
          <label for="npush-title">알림 제목</label>
          <input id="npush-title" type="text" required value="${escapeHtml(defaultTitle)}">
        </div>
        <div class="field">
          <label for="npush-body">알림 내용</label>
          <textarea id="npush-body" rows="3" required>${escapeHtml(defaultBody)}</textarea>
        </div>
        <button id="npush-submit" type="submit" class="btn btn-block">푸시 발송하기</button>
      </form>
    `,
  );

  const picker = bindPushTargetPicker(modal, subInfo, 'npush');

  modal.querySelector('#notice-push-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const { targetRole, targetMemberIds } = picker.getValue();
    const title = modal.querySelector('#npush-title').value.trim();
    const body = modal.querySelector('#npush-body').value.trim();
    const submitBtn = modal.querySelector('#npush-submit');

    if (!title || !body) return;
    if (targetRole === 'selected' && targetMemberIds.length === 0) {
      showToast('발송할 교사를 1명 이상 선택해 주세요.', 'error');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = '발송 중...';
    try {
      const res = await sendPushNotification({
        title,
        body,
        url: '#notices',
        targetRole,
        targetMemberIds,
      });
      if (res.total === 0) {
        showToast('선택한 대상 중 알림을 켠 기기가 없습니다.', 'info', 3600);
      } else {
        showToast(`발송 완료 (성공 ${res.sent} / 실패 ${res.failed} / 정리 ${res.cleaned})`, 'success', 3600);
      }
      invalidateUnreadBadgeCache();
      closeModal();
      onSent?.();
    } catch (err) {
      showToast(err.message, 'error', 3600);
      submitBtn.disabled = false;
      submitBtn.textContent = '푸시 발송하기';
    }
  });
}

function openNoticeModal(existing, nextTopPinOrder, onSaved) {
  const modal = openModal(
    existing ? '공지사항 수정' : '공지사항 작성',
    `
      <form id="notice-form">
        <div class="field">
          <label for="n-title">제목 (필수)</label>
          <input id="n-title" type="text" required value="${escapeHtml(existing?.title || '')}">
        </div>
        <div class="field">
          <label>내용</label>
          <div id="n-content-editor"></div>
        </div>
        <div class="field">
          <label>사진 첨부 (선택, 최대 3장)</label>
          <div id="n-photo-picker"></div>
        </div>
        <div class="field">
          <label for="n-file">첨부파일 (선택, 최대 10MB)</label>
          <input id="n-file" type="file">
          ${
            existing?.attachment_path
              ? `<div class="meta-line" style="margin-top:6px;">
                   현재 파일: <strong>${escapeHtml(existing.attachment_name || '첨부파일')}</strong>
                   <label style="display:inline-flex;align-items:center;gap:4px;margin-left:8px;font-weight:500;">
                     <input id="n-remove-file" type="checkbox" style="width:auto;min-height:auto;">
                     현재 첨부파일 삭제
                   </label>
                 </div>`
              : ''
          }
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

  const richEditor = createRichEditor({
    mountEl: modal.querySelector('#n-content-editor'),
    initialValue: existing?.content || '',
    placeholder: '공지 내용을 입력하세요 (서식·표 사용 가능)',
    minHeight: 160,
  });
  const photoPicker = createMultiPhotoPicker({
    mountEl: modal.querySelector('#n-photo-picker'),
    folder: 'notices',
    existingPaths: getPhotoPaths(existing),
    max: 3,
  });
  modal._onClose = () => {
    richEditor.destroy();
    photoPicker.destroy();
  };
  modal.querySelector('.modal-panel')?.classList.add('modal-wide');

  modal.querySelector('#notice-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = modal.querySelector('#n-title').value.trim();
    const content = richEditor.getValue();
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
      const { photo_paths, photo_path } = await photoPicker.upload();
      const removeAttach = Boolean(modal.querySelector('#n-remove-file')?.checked);
      let attachment_path = removeAttach ? '' : (existing?.attachment_path || '');
      let attachment_name = removeAttach ? '' : (existing?.attachment_name || '');

      if (attachFile) {
        const up = await uploadPrivateAttachment('attachments', attachFile);
        attachment_path = up.path;
        attachment_name = up.name;
      }

      const payload = {
        title,
        content,
        photo_path,
        photo_paths,
        attachment_path,
        attachment_name,
      };
      if (isAdmin() && pinnedEl) {
        payload.is_pinned = pinnedEl.checked;
        if (pinnedEl.checked && !existing?.is_pinned) {
          payload.pin_order = nextTopPinOrder;
        } else if (!pinnedEl.checked && existing?.is_pinned) {
          payload.pin_order = 0;
        }
      }
      if (!existing) {
        payload.author_member_id = state.activeMember?.id || null;
      }

      const saved = await saveRow('teacher_notices', payload, existing?.id || null);
      photoPicker.destroy();
      if (!existing) {
        await createNotification({
          eventType: 'new_notice',
          title: `[새 공지] ${title}`,
          body: (stripRichText(content) || '공지사항 탭에서 내용을 확인해 주세요.').slice(0, 120),
          targetUrl: `#notices?id=${encodeURIComponent(post?.id || pid)}`,
          targetRole: 'all',
          refType: 'notice',
          refId: saved?.id || '',
        });
      }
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

function openPinOrderModal(pinnedNotices, onSaved) {
  let orderList = [...pinnedNotices];

  const modal = openModal(
    '상단 고정 공지 순서 조정 (임원 전용)',
    `
      <div id="pin-order-wrap"></div>
    `,
  );

  const wrap = modal.querySelector('#pin-order-wrap');

  const renderModalList = () => {
    if (orderList.length < 2) {
      wrap.innerHTML = `
        <p class="card-desc">상단 고정된 공지사항이 2개 이상일 때 순서를 조정할 수 있습니다. (현재 ${orderList.length}개 고정됨)</p>
        ${
          orderList.length === 1
            ? `<div class="list-row" style="margin-top:8px;"><strong>1. ${escapeHtml(orderList[0].title)}</strong></div>`
            : ''
        }
      `;
      return;
    }

    wrap.innerHTML = `
      <p class="card-desc" style="margin-bottom:10px;">▲ / ▼ 버튼으로 상단 고정 공지의 노출 순서를 조정한 뒤 <strong>순서 저장</strong>을 눌러주세요.</p>
      <div class="item-list">
        ${orderList
          .map(
            (n, idx) => `
              <div class="list-row row-between">
                <div>
                  <strong>${idx + 1}. ${escapeHtml(n.title)}</strong>
                  <div class="meta-line">작성자: ${escapeHtml(getMemberName(n.author_member_id))} · ${escapeHtml(formatKstDateTime(n.created_at, 'date'))}</div>
                </div>
                <div class="row-gap">
                  <button type="button" class="btn btn-secondary btn-sm" data-move="up" data-idx="${idx}" ${idx === 0 ? 'disabled' : ''}>▲</button>
                  <button type="button" class="btn btn-secondary btn-sm" data-move="down" data-idx="${idx}" ${idx === orderList.length - 1 ? 'disabled' : ''}>▼</button>
                </div>
              </div>
            `,
          )
          .join('')}
      </div>
      <div style="margin-top:12px;">
        <button type="button" class="btn btn-block" id="btn-save-pin-order">순서 저장</button>
      </div>
    `;

    wrap.querySelectorAll('[data-move]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.idx);
        const dir = btn.dataset.move === 'up' ? -1 : 1;
        const target = idx + dir;
        if (target < 0 || target >= orderList.length) return;
        [orderList[idx], orderList[target]] = [orderList[target], orderList[idx]];
        renderModalList();
      });
    });

    wrap.querySelector('#btn-save-pin-order')?.addEventListener('click', async () => {
      const saveBtn = wrap.querySelector('#btn-save-pin-order');
      saveBtn.disabled = true;
      saveBtn.textContent = '저장 중...';
      try {
        await savePinnedNoticeOrder(orderList.map((n) => n.id));
        closeModal();
        showToast('상단 고정 공지 순서가 저장되었습니다.', 'success');
        onSaved();
      } catch (err) {
        showToast(err.message, 'error');
        saveBtn.disabled = false;
        saveBtn.textContent = '순서 저장';
      }
    });
  };

  renderModalList();
}

function openLessonZoomViewer(initialSun, lessonsMap, { prevSun, thisSun, nextSun }) {
  document.getElementById('lesson-zoom-viewer')?.remove();

  let currentSun = initialSun;
  let scalePct = 100; // 100 ~ 220

  const getWeekLabel = (sun) => {
    if (sun === prevSun) return '지난주';
    if (sun === thisSun) return '이번주';
    if (sun === nextSun) return '다음주';
    return '주일';
  };

  const backdrop = document.createElement('div');
  backdrop.id = 'lesson-zoom-viewer';
  backdrop.className = 'lightbox-backdrop lesson-viewer-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-label', '공과제목 및 암송 확대 보기');

  const prevOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeViewer();
    } else if (e.key === '+' || e.key === '=') {
      scalePct = Math.min(220, scalePct + 20);
      renderViewer();
    } else if (e.key === '-') {
      scalePct = Math.max(100, scalePct - 20);
      renderViewer();
    } else if (e.key === '0') {
      scalePct = 100;
      renderViewer();
    } else if (e.key === 'ArrowLeft') {
      currentSun = addDays(currentSun, -7);
      renderViewer();
    } else if (e.key === 'ArrowRight') {
      currentSun = addDays(currentSun, 7);
      renderViewer();
    }
  };

  const lvToken = Date.now();
  let lvClosed = false;

  const closeViewer = (fromPopState = false) => {
    if (lvClosed) return;
    lvClosed = true;
    backdrop.remove();
    document.body.style.overflow = prevOverflow;
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('hashchange', onHashClose);
    window.removeEventListener('popstate', onPopClose);
    if (!fromPopState) {
      try {
        if (window.history.state?.__lessonViewer === lvToken) {
          window.history.back();
        }
      } catch {
        // ignore
      }
    }
  };
  const onHashClose = () => closeViewer(true);
  const onPopClose = () => {
    if (window.history.state?.__lessonViewer !== lvToken) {
      closeViewer(true);
    }
  };

  const renderViewer = () => {
    const row = lessonsMap.get(currentSun);
    const title = row?.lesson_title || '미등록';
    const verse = row?.memory_verse || '미등록';
    const label = getWeekLabel(currentSun);
    const fontMult = scalePct / 100;

    backdrop.innerHTML = `
      <div class="lightbox-topbar">
        <div class="lightbox-title">${escapeHtml(label)} (${escapeHtml(currentSun)}) 공과 · 암송</div>
        <div class="lightbox-actions">
          <button type="button" class="lightbox-btn" data-lv-zoom="out" ${scalePct <= 100 ? 'disabled' : ''}>−</button>
          <button type="button" class="lightbox-btn lightbox-zoom-label" data-lv-zoom="reset" title="기본 크기">${scalePct}%</button>
          <button type="button" class="lightbox-btn" data-lv-zoom="in" ${scalePct >= 220 ? 'disabled' : ''}>+</button>
          <button type="button" class="lightbox-btn" data-lv-copy>복사</button>
          <button type="button" class="lightbox-btn lightbox-close-btn" data-lv-close>닫기</button>
        </div>
      </div>
      <div class="lesson-viewer-stage" data-lv-stage>
        <div class="lesson-viewer-card">
          <div class="lesson-viewer-nav">
            <button type="button" class="btn btn-secondary btn-sm" data-lv-week="${addDays(currentSun, -7)}">이전 주</button>
            <span class="lesson-viewer-week">${escapeHtml(label)} · ${escapeHtml(currentSun)}</span>
            <button type="button" class="btn btn-secondary btn-sm" data-lv-week="${addDays(currentSun, 7)}">다음 주</button>
          </div>
          <div class="lesson-viewer-section">
            <div class="lesson-viewer-label">공과제목</div>
            <div class="lesson-viewer-title" style="font-size:${(1.55 * fontMult).toFixed(2)}rem;">${escapeHtml(title)}</div>
          </div>
          <div class="lesson-viewer-section lesson-viewer-verse-wrap">
            <div class="lesson-viewer-label">암송 구절</div>
            <div class="lesson-viewer-verse" style="font-size:${(1.35 * fontMult).toFixed(2)}rem;">${escapeHtml(verse)}</div>
          </div>
        </div>
      </div>
    `;

    backdrop.querySelector('[data-lv-close]')?.addEventListener('click', () => closeViewer(false));
    backdrop.querySelector('[data-lv-zoom="out"]')?.addEventListener('click', () => {
      scalePct = Math.max(100, scalePct - 20);
      renderViewer();
    });
    backdrop.querySelector('[data-lv-zoom="reset"]')?.addEventListener('click', () => {
      scalePct = 100;
      renderViewer();
    });
    backdrop.querySelector('[data-lv-zoom="in"]')?.addEventListener('click', () => {
      scalePct = Math.min(220, scalePct + 20);
      renderViewer();
    });
    backdrop.querySelectorAll('[data-lv-week]').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentSun = btn.dataset.lvWeek;
        renderViewer();
      });
    });
    backdrop.querySelector('[data-lv-copy]')?.addEventListener('click', async () => {
      const text = `[${label} ${currentSun}]\n공과: ${title}\n암송: ${verse}`;
      try {
        await navigator.clipboard.writeText(text);
        showToast('공과제목·암송이 복사되었습니다.', 'success');
      } catch {
        showToast('복사에 실패했습니다.', 'error');
      }
    });
    backdrop.querySelector('[data-lv-stage]')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) closeViewer(false);
    });
  };

  renderViewer();
  document.body.appendChild(backdrop);
  try {
    const prevState =
      window.history.state && typeof window.history.state === 'object'
        ? window.history.state
        : {};
    window.history.pushState(
      { ...prevState, __lessonViewer: lvToken },
      '',
      window.location.href,
    );
  } catch {
    // ignore
  }
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('hashchange', onHashClose);
  window.addEventListener('popstate', onPopClose);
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
