import { state, getMemberName } from '../core/state.js';
import { addReaction, removeReaction } from '../services/db-service.js';
import { sendEventPushQuietly } from '../services/push-service.js';
import { escapeHtml, showToast } from './components.js';

export const REACTIONS = [
  { key: 'heart', emoji: '❤️', label: '하트' },
  { key: 'thumbs_up', emoji: '👍', label: '엄지' },
  { key: 'pray', emoji: '🙏', label: '기도' },
  { key: 'sad', emoji: '😢', label: '슬픔' },
  { key: 'laugh', emoji: '😂', label: '웃김' },
  { key: 'surprised', emoji: '😮', label: '놀람' },
  { key: 'fire', emoji: '🔥', label: '불꽃' },
  { key: 'angry', emoji: '😠', label: '화남' },
];

const REACTION_BY_KEY = new Map(REACTIONS.map((r) => [r.key, r]));
const inFlightKeys = new Set();
let globalPickerCloseInstalled = false;

export function makeReactionTargetKey(targetType, targetId) {
  return `${String(targetType)}:${String(targetId)}`;
}

export function groupReactionsByTarget(rows) {
  const map = new Map();
  for (const row of rows || []) {
    const key = makeReactionTargetKey(row.target_type, row.target_id);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(row);
  }
  return map;
}

function summarizeReactions(rows = []) {
  const myId = state.activeMember?.id || null;
  const byKey = new Map();
  for (const r of rows) {
    if (!REACTION_BY_KEY.has(r.reaction_key)) continue;
    if (!byKey.has(r.reaction_key)) {
      byKey.set(r.reaction_key, { key: r.reaction_key, memberIds: [], mine: false });
    }
    const entry = byKey.get(r.reaction_key);
    entry.memberIds.push(r.member_id);
    if (myId && r.member_id === myId) entry.mine = true;
  }
  return REACTIONS
    .map((meta) => {
      const entry = byKey.get(meta.key);
      if (!entry || entry.memberIds.length === 0) return null;
      const names = entry.memberIds.map((id) => `${getMemberName(id)}T`).join(', ');
      return {
        ...meta,
        count: entry.memberIds.length,
        mine: entry.mine,
        names,
      };
    })
    .filter(Boolean);
}

function closeAllReactionPickers(exceptEl = null) {
  document.querySelectorAll('.rx-picker-wrap.is-open').forEach((wrap) => {
    if (exceptEl && wrap === exceptEl) return;
    wrap.classList.remove('is-open');
    const pop = wrap.querySelector('.rx-picker');
    if (pop) pop.hidden = true;
  });
}

function ensureGlobalPickerClose() {
  if (globalPickerCloseInstalled) return;
  globalPickerCloseInstalled = true;
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.rx-picker-wrap')) {
      closeAllReactionPickers();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeAllReactionPickers();
    }
  });
}

export function renderReactionsInnerHtml(reactions = [], compact = false) {
  const summary = summarizeReactions(reactions);
  const myId = state.activeMember?.id || null;
  const mineSet = new Set(
    reactions.filter((r) => myId && r.member_id === myId).map((r) => r.reaction_key),
  );
  const countMap = new Map(summary.map((s) => [s.key, s]));

  const chipsHtml = summary
    .map(
      (s) => `
      <button
        type="button"
        class="rx-chip ${s.mine ? 'active' : ''}"
        data-rx-chip="${s.key}"
        title="${escapeHtml(`${s.label}: ${s.names}`)}"
        aria-pressed="${s.mine ? 'true' : 'false'}"
        aria-label="${escapeHtml(`${s.label} ${s.count}명`)}"
      ><span class="rx-emoji">${s.emoji}</span><span class="rx-cnt">${s.count}</span></button>
    `,
    )
    .join('');

  const pickerButtonsHtml = REACTIONS.map((r) => {
    const active = mineSet.has(r.key);
    const info = countMap.get(r.key);
    return `
      <button
        type="button"
        class="rx-pick-btn ${active ? 'active' : ''}"
        data-rx-pick="${r.key}"
        title="${escapeHtml(info ? `${r.label}: ${info.names}` : r.label)}"
        aria-label="${escapeHtml(r.label)}"
      ><span class="rx-pick-emoji">${r.emoji}</span></button>
    `;
  }).join('');

  const whoHtml =
    summary.length > 0
      ? `<div class="rx-picker-who">${summary
          .map((s) => `<span>${s.emoji} ${escapeHtml(s.names)}</span>`)
          .join('')}</div>`
      : '';

  return `
    ${chipsHtml}
    <span class="rx-picker-wrap">
      <button type="button" class="rx-add-btn" data-rx-open aria-label="공감 추가">${compact ? '공감' : '+ 공감'}</button>
      <div class="rx-picker" hidden>
        <div class="rx-picker-grid">${pickerButtonsHtml}</div>
        ${whoHtml}
      </div>
    </span>
  `;
}

export function renderReactionsBarHtml({
  targetType,
  targetId,
  parentPostType = '',
  parentPostId = '',
  reactions = [],
  compact = false,
}) {
  return `
    <div
      class="reactions-bar ${compact ? 'is-compact' : ''}"
      data-rx-target-type="${escapeHtml(targetType)}"
      data-rx-target-id="${escapeHtml(targetId)}"
      data-rx-parent-type="${escapeHtml(parentPostType)}"
      data-rx-parent-id="${escapeHtml(parentPostId)}"
    >${renderReactionsInnerHtml(reactions, compact)}</div>
  `;
}

export function refreshReactionBarEl(barEl, reactionsMap) {
  if (!barEl || !reactionsMap) return;
  const targetType = barEl.dataset.rxTargetType || '';
  const targetId = barEl.dataset.rxTargetId || '';
  const compact = barEl.classList.contains('is-compact');
  const key = makeReactionTargetKey(targetType, targetId);
  barEl.innerHTML = renderReactionsInnerHtml(reactionsMap.get(key) || [], compact);
}

/**
 * 컨테이너 내 모든 .reactions-bar 클릭 이벤트를 한 번만 위임 연결한다.
 */
export function bindReactionsInContainer(container, reactionsMap, getTargetMeta = null) {
  if (!container) return;
  ensureGlobalPickerClose();

  container._reactionsMap = reactionsMap;
  if (typeof getTargetMeta === 'function') {
    container._reactionsGetMeta = getTargetMeta;
  }
  if (container._reactionsBound) return;
  container._reactionsBound = true;

  container.addEventListener('click', async (e) => {
    const openBtn = e.target.closest('[data-rx-open]');
    if (openBtn && container.contains(openBtn)) {
      e.stopPropagation();
      const wrap = openBtn.closest('.rx-picker-wrap');
      const pop = wrap?.querySelector('.rx-picker');
      if (!wrap || !pop) return;
      const willOpen = pop.hidden;
      closeAllReactionPickers(willOpen ? wrap : null);
      if (willOpen) {
        wrap.classList.add('is-open');
        pop.hidden = false;
        pop.style.left = '0px';
        pop.style.right = 'auto';
        pop.style.top = 'auto';
        pop.style.bottom = 'calc(100% + 4px)';
        const margin = 10;
        let rect = pop.getBoundingClientRect();
        if (rect.right > window.innerWidth - margin) {
          pop.style.left = `${-(rect.right - (window.innerWidth - margin))}px`;
          rect = pop.getBoundingClientRect();
        }
        if (rect.left < margin) {
          pop.style.left = `${parseFloat(pop.style.left || '0') + (margin - rect.left)}px`;
        }
        if (rect.top < 64) {
          pop.style.bottom = 'auto';
          pop.style.top = 'calc(100% + 4px)';
        }
      } else {
        wrap.classList.remove('is-open');
        pop.hidden = true;
      }
      return;
    }

    const actionBtn = e.target.closest('[data-rx-chip], [data-rx-pick]');
    if (!actionBtn || !container.contains(actionBtn)) return;
    e.stopPropagation();

    const barEl = actionBtn.closest('.reactions-bar');
    const map = container._reactionsMap;
    if (!barEl || !map) return;

    const reactionKey = actionBtn.dataset.rxChip || actionBtn.dataset.rxPick;
    const targetType = barEl.dataset.rxTargetType || '';
    const targetId = barEl.dataset.rxTargetId || '';
    const parentPostType = barEl.dataset.rxParentType || '';
    const parentPostId = barEl.dataset.rxParentId || '';
    const myId = state.activeMember?.id || null;

    if (!myId || !targetType || !targetId || !REACTION_BY_KEY.has(reactionKey)) return;

    const lockKey = `${targetType}:${targetId}:${reactionKey}`;
    if (inFlightKeys.has(lockKey)) return;
    inFlightKeys.add(lockKey);

    const tKey = makeReactionTargetKey(targetType, targetId);
    const list = [...(map.get(tKey) || [])];
    const existingIdx = list.findIndex(
      (r) => r.reaction_key === reactionKey && r.member_id === myId,
    );

    closeAllReactionPickers();
    actionBtn.disabled = true;

    try {
      if (existingIdx >= 0) {
        await removeReaction({ targetType, targetId, reactionKey });
        list.splice(existingIdx, 1);
        map.set(tKey, list);
      } else {
        const inserted = await addReaction({
          targetType,
          targetId,
          parentPostType,
          parentPostId,
          reactionKey,
        });
        list.push(inserted);
        map.set(tKey, list);

        // 내 게시글·내 댓글에 공감이 달렸을 때 opt-in 푸시 발송 (기본 OFF, 서버에서 new_reaction === true 검사)
        if (typeof container._reactionsGetMeta === 'function') {
          const meta = container._reactionsGetMeta(targetType, targetId, parentPostId) || {};
          const authorId = meta.authorMemberId;
          if (authorId && authorId !== myId) {
            const rxMeta = REACTION_BY_KEY.get(reactionKey);
            const myName = state.activeMember?.display_name || '교사';
            sendEventPushQuietly({
              eventType: 'new_reaction',
              title: `[공감] ${meta.label || '내 글'}에 ${rxMeta?.emoji || ''} 공감`,
              body: meta.preview
                ? `${myName}T님이 공감했습니다: ${String(meta.preview).slice(0, 60)}`
                : `${myName}T님이 ${rxMeta?.label || '공감'}을 남겼습니다.`,
              url: meta.targetUrl || '#notices',
              targetRole: 'selected',
              targetMemberIds: [authorId],
              excludeMemberId: myId,
            });
          }
        }
      }
      refreshReactionBarEl(barEl, map);
    } catch (err) {
      showToast(err.message || '공감 처리 실패', 'error');
    } finally {
      inFlightKeys.delete(lockKey);
      if (document.body.contains(actionBtn)) actionBtn.disabled = false;
    }
  });
}
