import { state, getMemberName } from '../core/state.js';
import { formatKstDateTime } from '../core/date-utils.js';
import {
  addPostComment,
  createNotification,
  deletePostComment,
  loadReactionsForPostType,
  updatePostComment,
} from '../services/db-service.js';
import { canEditPost, closeModal, escapeHtml, openModal, showToast } from './components.js';
import {
  bindReactionsInContainer,
  groupReactionsByTarget,
  makeReactionTargetKey,
  refreshReactionBarEl,
  renderReactionsBarHtml,
} from './reactions-widget.js';

export function groupCommentsByPostId(comments) {
  const map = new Map();
  for (const c of comments || []) {
    const key = String(c.post_id);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(c);
  }
  return map;
}

function renderCommentItemHtml(c, postType, postId, reactionsMap) {
  const editable = canEditPost(c.author_member_id);
  const dateStr = formatKstDateTime(c.created_at, 'datetime');
  const rxList = reactionsMap
    ? reactionsMap.get(makeReactionTargetKey('comment', c.id)) || []
    : [];
  return `
    <div class="comment-item" data-comment-id="${escapeHtml(c.id)}">
      <div class="row-between">
        <span class="comment-meta"><strong>${escapeHtml(getMemberName(c.author_member_id))}T</strong> · ${escapeHtml(dateStr)}</span>
        ${
          editable
            ? `<span class="row-gap">
                 <button type="button" class="btn btn-secondary btn-xs" data-c-edit="${escapeHtml(c.id)}">수정</button>
                 <button type="button" class="btn btn-danger btn-xs" data-c-del="${escapeHtml(c.id)}">삭제</button>
               </span>`
            : ''
        }
      </div>
      <div class="comment-body" data-c-body="${escapeHtml(c.id)}">${escapeHtml(c.content)}</div>
      ${renderReactionsBarHtml({
        targetType: 'comment',
        targetId: c.id,
        parentPostType: postType,
        parentPostId: postId,
        reactions: rxList,
        compact: true,
      })}
    </div>
  `;
}

export function renderCommentsSectionHtml(
  postType,
  postId,
  comments = [],
  reactionsMap = null,
) {
  const count = comments.length;
  const listHtml = comments
    .map((c) => renderCommentItemHtml(c, postType, postId, reactionsMap))
    .join('');
  const postRxList = reactionsMap
    ? reactionsMap.get(makeReactionTargetKey(postType, postId)) || []
    : [];

  return `
    <div class="comments-block" data-comments-post-type="${escapeHtml(postType)}" data-comments-post-id="${escapeHtml(postId)}">
      <div class="comments-header">
        <button type="button" class="comments-toggle" data-c-toggle>
          댓글 <strong data-c-count>(${count})</strong>
        </button>
        ${renderReactionsBarHtml({
          targetType: postType,
          targetId: postId,
          reactions: postRxList,
          compact: false,
        })}
      </div>
      <div class="comments-panel" ${count > 0 ? '' : 'hidden'}>
        <div class="comments-list" data-c-list>${listHtml}</div>
        <form class="comment-form" data-c-form>
          <input type="text" name="content" maxlength="500" placeholder="댓글을 입력하세요" required>
          <button type="submit" class="btn btn-sm">등록</button>
        </form>
      </div>
    </div>
  `;
}

/**
 * 컨테이너 내 모든 .comments-block 에 댓글 작성/수정/삭제 + 게시글/댓글 공감 이벤트 위임 연결
 * getPostMeta(postId) -> { authorMemberId, targetUrl, label } (알림 발송용)
 */
export function bindCommentsInContainer(
  container,
  { postType, commentsMap, reactionsMap = null, getPostMeta },
) {
  let activeRxMap = reactionsMap || new Map();
  const getReactionTargetMeta = (targetType, targetId, parentPostId) => {
    const pid = targetType === 'comment' ? String(parentPostId || '') : String(targetId || '');
    const postMeta = typeof getPostMeta === 'function' ? getPostMeta(pid) || {} : {};
    if (targetType === 'comment') {
      const items = commentsMap.get(pid) || [];
      const comment = items.find((c) => String(c.id) === String(targetId));
      return {
        authorMemberId: comment?.author_member_id || null,
        label: '내 댓글',
        preview: comment?.content || '',
        targetUrl: postMeta.targetUrl || '#notices',
      };
    }
    return {
      authorMemberId: postMeta.authorMemberId || null,
      label: postMeta.label || '내 게시글',
      preview: '',
      targetUrl: postMeta.targetUrl || '#notices',
    };
  };
  bindReactionsInContainer(container, activeRxMap, getReactionTargetMeta);

  if (!reactionsMap) {
    loadReactionsForPostType(postType)
      .then((rows) => {
        activeRxMap = groupReactionsByTarget(rows);
        container._reactionsMap = activeRxMap;
        container
          .querySelectorAll(`.comments-block[data-comments-post-type="${postType}"] .reactions-bar`)
          .forEach((bar) => refreshReactionBarEl(bar, activeRxMap));
      })
      .catch(() => undefined);
  }

  container
    .querySelectorAll(`.comments-block[data-comments-post-type="${postType}"]`)
    .forEach((block) => {
      const postId = String(block.dataset.commentsPostId || '');
      const toggleBtn = block.querySelector('[data-c-toggle]');
      const panel = block.querySelector('.comments-panel');
      const listEl = block.querySelector('[data-c-list]');
      const countEl = block.querySelector('[data-c-count]');
      const form = block.querySelector('[data-c-form]');

      const redraw = () => {
        const items = commentsMap.get(postId) || [];
        if (countEl) countEl.textContent = `(${items.length})`;
        if (!listEl) return;
        listEl.innerHTML = items
          .map((c) => renderCommentItemHtml(c, postType, postId, activeRxMap))
          .join('');
      };

      toggleBtn?.addEventListener('click', () => {
        if (!panel) return;
        panel.hidden = !panel.hidden;
        if (!panel.hidden) {
          form?.querySelector('input[name="content"]')?.focus();
        }
      });

      listEl?.addEventListener('click', async (e) => {
        const editBtn = e.target.closest('[data-c-edit]');
        if (editBtn) {
          const cid = editBtn.dataset.cEdit;
          const items = commentsMap.get(postId) || [];
          const target = items.find((x) => x.id === cid);
          if (!target) return;
          const modal = openModal(
            '댓글 수정',
            `
              <form id="comment-edit-form">
                <div class="field">
                  <label for="comment-edit-input">댓글 내용</label>
                  <textarea id="comment-edit-input" name="content" rows="4" maxlength="500" required>${escapeHtml(target.content || '')}</textarea>
                </div>
                <div class="row-gap" style="justify-content:flex-end;">
                  <button type="button" class="btn btn-secondary btn-sm" data-modal-close>취소</button>
                  <button type="submit" class="btn btn-sm" id="comment-edit-submit">저장</button>
                </div>
              </form>
            `,
          );
          const inp = modal.querySelector('#comment-edit-input');
          if (inp) {
            inp.focus();
            inp.setSelectionRange(inp.value.length, inp.value.length);
          }
          modal.querySelector('#comment-edit-form')?.addEventListener('submit', async (ev) => {
            ev.preventDefault();
            const trimmed = (inp?.value || '').trim();
            if (!trimmed) {
              showToast('댓글 내용을 입력해 주세요.', 'error');
              return;
            }
            const saveBtn = modal.querySelector('#comment-edit-submit');
            if (saveBtn) {
              saveBtn.disabled = true;
              saveBtn.textContent = '저장 중...';
            }
            try {
              const updated = await updatePostComment(cid, trimmed);
              target.content = updated.content;
              target.updated_at = updated.updated_at;
              closeModal();
              redraw();
              showToast('댓글이 수정되었습니다.', 'success');
            } catch (err) {
              showToast(err.message, 'error');
              if (saveBtn) {
                saveBtn.disabled = false;
                saveBtn.textContent = '저장';
              }
            }
          });
          return;
        }

        const delBtn = e.target.closest('[data-c-del]');
        if (delBtn) {
          const cid = delBtn.dataset.cDel;
          if (!window.confirm('이 댓글을 삭제할까요?')) return;
          try {
            await deletePostComment(cid);
            const items = (commentsMap.get(postId) || []).filter((x) => x.id !== cid);
            commentsMap.set(postId, items);
            activeRxMap.delete(makeReactionTargetKey('comment', cid));
            redraw();
            showToast('댓글이 삭제되었습니다.', 'info');
          } catch (err) {
            showToast(err.message, 'error');
          }
        }
      });

      form?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const input = form.querySelector('input[name="content"]');
        const submitBtn = form.querySelector('button[type="submit"]');
        const text = (input?.value || '').trim();
        if (!text) return;

        if (submitBtn) submitBtn.disabled = true;
        try {
          const created = await addPostComment(postType, postId, text);
          const items = commentsMap.get(postId) || [];
          items.push(created);
          commentsMap.set(postId, items);
          if (input) input.value = '';
          if (panel) panel.hidden = false;
          redraw();
          showToast('댓글이 등록되었습니다.', 'success');

          // 내 게시글이 아닌 경우 원글 작성자에게 알림 생성
          if (typeof getPostMeta === 'function') {
            const meta = getPostMeta(postId) || {};
            const authorId = meta.authorMemberId;
            const myId = state.activeMember?.id || null;
            if (authorId && authorId !== myId) {
              const myName = state.activeMember?.display_name || '교사';
              const isStaffOnly = postType === 'staff_visitation';
              await createNotification({
                eventType: 'new_comment',
                title: `[댓글] ${meta.label || '게시글'}에 새 댓글`,
                body: `${myName}T: ${text.slice(0, 100)}`,
                targetUrl: meta.targetUrl || '#notices',
                targetRole: isStaffOnly ? 'admin' : 'selected',
                targetMemberIds: isStaffOnly ? [] : [authorId],
                refType: postType,
                refId: postId,
              });
            }
          }
        } catch (err) {
          showToast(err.message, 'error');
        } finally {
          if (submitBtn) submitBtn.disabled = false;
        }
      });
    });
}
