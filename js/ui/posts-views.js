import { state, getMemberName, getStudentLabel } from '../core/state.js';
import {
  addDays,
  formatKstDateTime,
  getCurrentWeekSunday,
  getMeditationTurnForWeek,
  getTodayStr,
} from '../core/date-utils.js';
import {
  createNotification,
  deleteRow,
  listTable,
  loadCommentsForPostType,
  loadMeditationSchedule,
  loadReactionsForPostType,
  saveRow,
  upsertPrayerBanner,
} from '../services/db-service.js';
import {
  getPhotoPaths,
  hydratePrivateImages,
} from '../services/media-service.js';
import {
  bindGalleryDownloads,
  createMultiPhotoPicker,
  renderPhotoGalleryHtml,
} from './multi-photo.js';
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
import { createRichEditor, renderPostContentHtml, stripRichText } from './rich-editor.js';

function renderPhotoWithDownloadHtml(rowOrPaths, altText, filenameHint) {
  const paths = Array.isArray(rowOrPaths)
    ? rowOrPaths
    : rowOrPaths && typeof rowOrPaths === 'object'
      ? getPhotoPaths(rowOrPaths)
      : rowOrPaths
        ? [rowOrPaths]
        : [];
  const prefix = String(filenameHint || 'photo').replace(/\.jpg$/i, '');
  return renderPhotoGalleryHtml(paths, altText, prefix);
}

function bindMediaDownloadButtons(container) {
  bindGalleryDownloads(container);
}

const GRADES = ['중1', '중2', '중3', '고1', '고2', '고3', '기타'];

const savedPostFilters = {
  visitation: { classFilter: null, search: '' },
  evangelism: { classFilter: null, search: '' },
  prayer: { filterStudent: 'ALL', search: '' },
  meditation: { search: '' },
};

// =====================================================================
// TAB 6: 심방 (학생 심방 + [임원 전용] 교사 심방)
// =====================================================================
const VISIT_TYPE_LABELS = {
  visitation: '심방',
  retreat: '수련회',
};

function getVisitTargetIds(mode, post) {
  if (mode === 'staff') {
    if (Array.isArray(post?.target_member_ids) && post.target_member_ids.length > 0) {
      return [...new Set(post.target_member_ids.filter(Boolean))];
    }
    return post?.target_member_id ? [post.target_member_id] : [];
  }
  if (Array.isArray(post?.student_ids) && post.student_ids.length > 0) {
    return [...new Set(post.student_ids.filter(Boolean))];
  }
  return post?.student_id ? [post.student_id] : [];
}

function getVisitTargetsLabel(mode, post, fallback = '미지정') {
  const ids = getVisitTargetIds(mode, post);
  if (ids.length === 0) return fallback;
  return ids
    .map((id) => (mode === 'staff' ? `${getMemberName(id)}T` : getStudentLabel(id, '학생')))
    .join(', ');
}

function getVisitTypeBadgeHtml(visitType) {
  const isRetreat = visitType === 'retreat';
  return `<span class="badge ${isRetreat ? 'badge-pinned' : ''}">${isRetreat ? '수련회' : '심방'}</span>`;
}

export async function renderVisitationView(container, params) {
  const myClass =
    state.activeMember?.class_name ||
    state.membersById.get(state.activeMember?.id)?.class_name ||
    '';

  let mode = params.get('mode') === 'staff' && isAdmin() ? 'staff' : 'student';
  let visitTypeFilter = 'ALL';
  let filterStudent = params.get('student') || 'ALL';
  let classFilter =
    params.get('class') ||
    (params.get('student') ? 'ALL' : savedPostFilters.visitation.classFilter || myClass || 'ALL');
  let filterMember = params.get('member') || 'ALL';
  let search = params.get('student') || params.get('member') ? '' : savedPostFilters.visitation.search || '';

  container.innerHTML = `<div class="card"><p class="card-desc">심방기록을 불러오는 중...</p></div>`;

  const [stuPosts, staffPosts, stuComments, staffComments, stuRx, staffRx] = await Promise.all([
    listTable('teacher_student_visitations', 'visit_date', false),
    isAdmin() ? listTable('teacher_staff_visitations', 'visit_date', false) : Promise.resolve([]),
    loadCommentsForPostType('student_visitation').catch(() => []),
    isAdmin() ? loadCommentsForPostType('staff_visitation').catch(() => []) : Promise.resolve([]),
    loadReactionsForPostType('student_visitation').catch(() => []),
    isAdmin() ? loadReactionsForPostType('staff_visitation').catch(() => []) : Promise.resolve([]),
  ]);
  const stuCommentsMap = groupCommentsByPostId(stuComments);
  const staffCommentsMap = groupCommentsByPostId(staffComments);
  const stuRxMap = groupReactionsByTarget(stuRx);
  const staffRxMap = groupReactionsByTarget(staffRx);

  const render = () => {
    const classes = [...new Set(state.students.map((s) => s.class_name).filter(Boolean))].sort((a, b) => {
      if (a === myClass) return -1;
      if (b === myClass) return 1;
      return a.localeCompare(b, 'ko');
    });
    const visibleStudents = state.students.filter(
      (s) => classFilter === 'ALL' || s.class_name === classFilter,
    );

    container.innerHTML = `
      ${
        isAdmin()
          ? `<div class="subtabs">
               <button type="button" class="subtab-btn ${mode === 'student' ? 'active' : ''}" data-vmode="student">학생 심방</button>
               <button type="button" class="subtab-btn ${mode === 'staff' ? 'active' : ''}" data-vmode="staff">교사 심방 ${adminBadgeHtml('임원')}</button>
             </div>`
          : ''
      }

      <section class="card ${mode === 'staff' ? 'card-admin' : ''}">
        <div class="card-header">
          <div class="row-gap">
            ${mode === 'staff' ? adminBadgeHtml() : ''}
            <h2 class="card-title">${mode === 'student' ? '학생 심방기록' : '교사 심방기록'} (<span id="v-count">0</span>)</h2>
          </div>
          <button type="button" class="btn btn-sm" id="btn-new-visit">심방 작성</button>
        </div>

        <div class="toolbar">
          <input id="v-search" type="search" placeholder="대상, 내용, 작성자, 날짜 검색" value="${escapeHtml(search)}" style="flex:1;min-width:160px;">
          <select id="v-filter-type">
            <option value="ALL" ${visitTypeFilter === 'ALL' ? 'selected' : ''}>전체 구분</option>
            <option value="visitation" ${visitTypeFilter === 'visitation' ? 'selected' : ''}>심방</option>
            <option value="retreat" ${visitTypeFilter === 'retreat' ? 'selected' : ''}>수련회</option>
          </select>
          ${
            mode === 'student'
              ? `<select id="v-filter-class">
                   <option value="ALL" ${classFilter === 'ALL' ? 'selected' : ''}>전체 분반</option>
                   ${classes.map((c) => `<option value="${escapeHtml(c)}" ${classFilter === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
                 </select>
                 <select id="v-filter-st">
                   <option value="ALL">전체 학생</option>
                   ${visibleStudents.map((s) => `<option value="${s.id}" ${filterStudent === s.id ? 'selected' : ''}>${escapeHtml(getStudentLabel(s.id))}</option>`).join('')}
                 </select>`
              : `<select id="v-filter-mb">
                   <option value="ALL">전체 교사</option>
                   ${state.members.map((m) => `<option value="${m.id}" ${filterMember === m.id ? 'selected' : ''}>${escapeHtml(m.display_name)}T</option>`).join('')}
                 </select>`
          }
        </div>

        <div class="item-list" id="v-list"></div>
      </section>
    `;

    container.querySelectorAll('[data-vmode]').forEach((b) => {
      b.addEventListener('click', () => { mode = b.dataset.vmode; render(); });
    });
    container.querySelector('#v-search')?.addEventListener('input', (e) => {
      search = e.target.value;
      savedPostFilters.visitation.search = search;
      renderList();
    });
    container.querySelector('#v-filter-type')?.addEventListener('change', (e) => {
      visitTypeFilter = e.target.value;
      renderList();
    });
    container.querySelector('#v-filter-class')?.addEventListener('change', (e) => {
      classFilter = e.target.value;
      savedPostFilters.visitation.classFilter = classFilter;
      filterStudent = 'ALL';
      render();
    });
    container.querySelector('#v-filter-st')?.addEventListener('change', (e) => { filterStudent = e.target.value; renderList(); });
    container.querySelector('#v-filter-mb')?.addEventListener('change', (e) => { filterMember = e.target.value; renderList(); });
    container.querySelector('#btn-new-visit')?.addEventListener('click', () => {
      openVisitModal(mode, null, () => renderVisitationView(container, new URLSearchParams({ mode })));
    });

    renderList();
  };

  const renderList = () => {
    const q = search.trim().toLowerCase();
    const list = (mode === 'student' ? stuPosts : staffPosts).filter((p) => {
      const vt = p.visit_type === 'retreat' ? 'retreat' : 'visitation';
      if (visitTypeFilter !== 'ALL' && vt !== visitTypeFilter) return false;
      const targetIds = getVisitTargetIds(mode, p);
      if (mode === 'student') {
        if (classFilter !== 'ALL') {
          const matchClass = targetIds.some(
            (id) => (state.studentsById.get(id)?.class_name || '') === classFilter,
          );
          if (!matchClass) return false;
        }
        if (filterStudent !== 'ALL' && !targetIds.includes(filterStudent)) return false;
      }
      if (mode === 'staff' && filterMember !== 'ALL' && !targetIds.includes(filterMember)) return false;
      if (q) {
        const target = getVisitTargetsLabel(mode, p, '');
        const author = getMemberName(p.author_member_id, '');
        const typeLabel = VISIT_TYPE_LABELS[vt] || '';
        if (!`${typeLabel} ${target} ${author} ${stripRichText(p.content)} ${p.visit_date}`.toLowerCase().includes(q)) return false;
      }
      return true;
    });

    const countEl = container.querySelector('#v-count');
    if (countEl) countEl.textContent = String(list.length);
    const listEl = container.querySelector('#v-list');
    if (!listEl) return;

    listEl.innerHTML =
      list.length === 0
        ? `<p class="card-desc">등록된 심방·수련회 기록이 없습니다.</p>`
        : list
            .map((p) => {
              const target = getVisitTargetsLabel(mode, p);
              const targetIds = getVisitTargetIds(mode, p);
              const editable = canEditPost(p.author_member_id);
              return `
                <article class="list-row">
                  <div class="row-between">
                    <div class="row-gap">
                      ${getVisitTypeBadgeHtml(p.visit_type)}
                      <strong>${escapeHtml(target)}</strong>
                      ${targetIds.length > 1 ? `<span class="meta-line">(${targetIds.length}명)</span>` : ''}
                      <span class="badge">${p.visit_date}</span>
                    </div>
                    ${
                      editable
                        ? `<div class="row-gap">
                             <button type="button" class="btn btn-secondary btn-sm" data-vedit="${p.id}">수정</button>
                             <button type="button" class="btn btn-danger btn-sm" data-vdel="${p.id}">삭제</button>
                           </div>`
                        : ''
                    }
                  </div>
                  <div class="meta-line">작성자: ${escapeHtml(getMemberName(p.author_member_id))}</div>
                  ${p.content ? renderPostContentHtml(p.content) : ''}
                  ${renderPhotoWithDownloadHtml(p, `${target} ${VISIT_TYPE_LABELS[p.visit_type] || '심방'} 사진`, `visit_${p.visit_date || 'photo'}`)}
                  ${renderCommentsSectionHtml(
                    mode === 'staff' ? 'staff_visitation' : 'student_visitation',
                    p.id,
                    (mode === 'staff' ? staffCommentsMap : stuCommentsMap).get(String(p.id)) || [],
                    mode === 'staff' ? staffRxMap : stuRxMap,
                  )}
                </article>
              `;
            })
            .join('');

    hydratePrivateImages(listEl);
    bindMediaDownloadButtons(listEl);
    bindCommentsInContainer(listEl, {
      postType: mode === 'staff' ? 'staff_visitation' : 'student_visitation',
      commentsMap: mode === 'staff' ? staffCommentsMap : stuCommentsMap,
      reactionsMap: mode === 'staff' ? staffRxMap : stuRxMap,
      getPostMeta: (pid) => {
        const src = mode === 'staff' ? staffPosts : stuPosts;
        const post = src.find((x) => String(x.id) === String(pid));
        const target = getVisitTargetsLabel(mode, post, '대상');
        const vtLabel = VISIT_TYPE_LABELS[post?.visit_type] || '심방';
        return {
          authorMemberId: post?.author_member_id || null,
          targetUrl: mode === 'staff' ? '#visitation?mode=staff' : '#visitation',
          label: `${mode === 'staff' ? '교사' : '학생'} ${vtLabel} (${target})`,
        };
      },
    });

    listEl.querySelectorAll('[data-vedit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const src = mode === 'student' ? stuPosts : staffPosts;
        const item = src.find((x) => x.id === btn.dataset.vedit);
        if (item) openVisitModal(mode, item, () => renderVisitationView(container, new URLSearchParams({ mode })));
      });
    });

    listEl.querySelectorAll('[data-vdel]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!window.confirm('이 심방기록을 삭제할까요?')) return;
        try {
          await deleteRow(
            mode === 'student' ? 'teacher_student_visitations' : 'teacher_staff_visitations',
            btn.dataset.vdel,
          );
          showToast('삭제되었습니다.', 'info');
          await renderVisitationView(container, new URLSearchParams({ mode }));
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  };

  render();
}

function openVisitModal(mode, existing, onSaved) {
  const isStaff = mode === 'staff';
  let visitType = existing?.visit_type === 'retreat' ? 'retreat' : 'visitation';
  const selectedIds = new Set(getVisitTargetIds(mode, existing));
  const candidates = isStaff
    ? state.members.map((m) => ({
        id: m.id,
        label: `${m.display_name}T`,
        sub: [m.position, m.class_name].filter(Boolean).join(' · '),
        searchText: `${m.display_name} ${m.position || ''} ${m.class_name || ''}`.toLowerCase(),
      }))
    : state.students.map((s) => ({
        id: s.id,
        label: getStudentLabel(s.id),
        sub: s.grade || '',
        searchText: `${s.name} ${s.class_name || ''} ${s.grade || ''}`.toLowerCase(),
      }));

  const modal = openModal(
    `${isStaff ? '교사 심방·수련회 (임원 전용)' : '학생 심방·수련회'} ${existing ? '수정' : '작성'}`,
    `
      <form id="visit-form">
        <div class="field">
          <label>구분 (필수)</label>
          <div class="seg-group" style="display:inline-flex;">
            <button type="button" class="seg-btn ${visitType === 'visitation' ? 'active' : ''}" data-vt-pick="visitation">심방</button>
            <button type="button" class="seg-btn ${visitType === 'retreat' ? 'active' : ''}" data-vt-pick="retreat">수련회</button>
          </div>
        </div>
        <div class="field">
          <div class="row-between" style="margin-bottom:4px;">
            <label style="margin:0;">${isStaff ? '대상 교사 (복수 선택 가능, 필수)' : '대상 학생 (복수 선택 가능, 필수)'} — <strong id="vf-target-count">${selectedIds.size}명</strong> 선택</label>
            <button type="button" class="btn btn-secondary btn-xs" id="vf-target-clear">선택 해제</button>
          </div>
          <input id="vf-target-search" type="search" placeholder="${isStaff ? '교사 이름·분반 검색' : '학생 이름·분반·학년 검색'}" style="margin-bottom:6px;">
          <div class="push-member-grid" id="vf-target-grid" style="max-height:190px;overflow-y:auto;"></div>
        </div>
        <div class="field">
          <label>날짜 (필수)</label>
          <input name="visit_date" type="date" required value="${escapeHtml(existing?.visit_date || getTodayStr())}">
        </div>
        <div class="field">
          <label>내용</label>
          <div id="vf-content-editor"></div>
        </div>
        <div class="field">
          <label>사진 (선택, 최대 3장)</label>
          <div id="vf-photo-picker"></div>
        </div>
        <button type="submit" class="btn btn-block" id="vf-submit">저장</button>
      </form>
    `,
  );
  modal.querySelector('.modal-panel')?.classList.add('modal-wide');

  const countEl = modal.querySelector('#vf-target-count');
  const gridEl = modal.querySelector('#vf-target-grid');
  const searchEl = modal.querySelector('#vf-target-search');

  const drawCandidates = () => {
    if (!gridEl) return;
    const q = (searchEl?.value || '').trim().toLowerCase();
    const visible = q ? candidates.filter((c) => c.searchText.includes(q)) : candidates;
    if (visible.length === 0) {
      gridEl.innerHTML = `<p class="meta-line" style="padding:6px;">검색 결과가 없습니다.</p>`;
      return;
    }
    gridEl.innerHTML = visible
      .map(
        (c) => `
          <label class="push-member-item" style="cursor:pointer;">
            <input type="checkbox" data-vf-target="${escapeHtml(c.id)}" ${selectedIds.has(c.id) ? 'checked' : ''} style="width:auto;min-height:auto;">
            <span><strong>${escapeHtml(c.label)}</strong>${c.sub ? ` <span class="meta-line">${escapeHtml(c.sub)}</span>` : ''}</span>
          </label>
        `,
      )
      .join('');
    gridEl.querySelectorAll('[data-vf-target]').forEach((chk) => {
      chk.addEventListener('change', () => {
        const id = chk.dataset.vfTarget;
        if (chk.checked) selectedIds.add(id);
        else selectedIds.delete(id);
        if (countEl) countEl.textContent = `${selectedIds.size}명`;
      });
    });
  };
  drawCandidates();

  searchEl?.addEventListener('input', drawCandidates);
  modal.querySelector('#vf-target-clear')?.addEventListener('click', () => {
    selectedIds.clear();
    if (countEl) countEl.textContent = '0명';
    drawCandidates();
  });
  modal.querySelectorAll('[data-vt-pick]').forEach((btn) => {
    btn.addEventListener('click', () => {
      visitType = btn.dataset.vtPick;
      modal.querySelectorAll('[data-vt-pick]').forEach((b) => {
        b.classList.toggle('active', b.dataset.vtPick === visitType);
      });
    });
  });

  const richEditor = createRichEditor({
    mountEl: modal.querySelector('#vf-content-editor'),
    initialValue: existing?.content || '',
    placeholder: '심방 또는 수련회 내용을 입력하세요',
    minHeight: 140,
  });
  const photoPicker = createMultiPhotoPicker({
    mountEl: modal.querySelector('#vf-photo-picker'),
    folder: isStaff ? 'staff-visitations' : 'visitations',
    existingPaths: getPhotoPaths(existing),
    max: 3,
  });
  modal._onClose = () => {
    richEditor.destroy();
    photoPicker.destroy();
  };

  modal.querySelector('#visit-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const ids = [...selectedIds];
    const visitDate = String(fd.get('visit_date') || '');
    if (ids.length === 0 || !visitDate) {
      showToast('대상을 1명 이상 선택하고 날짜를 입력해 주세요.', 'error');
      return;
    }
    const btn = modal.querySelector('#vf-submit');
    btn.disabled = true;
    btn.textContent = '저장 중...';
    try {
      const { photo_paths, photo_path } = await photoPicker.upload();
      const payload = {
        visit_type: visitType,
        visit_date: visitDate,
        content: richEditor.getValue(),
        photo_path,
        photo_paths,
      };
      if (isStaff) {
        payload.target_member_id = ids[0];
        payload.target_member_ids = ids;
      } else {
        payload.student_id = ids[0];
        payload.student_ids = ids;
      }
      if (!existing) payload.author_member_id = state.activeMember?.id || null;

      const saved = await saveRow(
        isStaff ? 'teacher_staff_visitations' : 'teacher_student_visitations',
        payload,
        existing?.id || null,
      );
      photoPicker.destroy();
      if (!existing) {
        const firstLabel = isStaff
          ? `${getMemberName(ids[0])}T`
          : getStudentLabel(ids[0], '학생');
        const targetLabel = ids.length > 1 ? `${firstLabel} 외 ${ids.length - 1}명` : firstLabel;
        const vtLabel = VISIT_TYPE_LABELS[visitType] || '심방';
        await createNotification({
          eventType: isStaff ? 'new_staff_visitation' : 'new_student_visitation',
          title: `[${isStaff ? '교사' : '학생'} ${vtLabel}] ${targetLabel}`,
          body: (stripRichText(payload.content) || `${visitDate} ${vtLabel} 기록이 등록되었습니다.`).slice(0, 120),
          targetUrl: isStaff ? '#visitation?mode=staff' : '#visitation',
          targetRole: isStaff ? 'admin' : 'all',
          refType: isStaff ? 'staff_visitation' : 'student_visitation',
          refId: saved?.id || '',
        });
      }
      closeModal();
      showToast('저장되었습니다.', 'success');
      onSaved();
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
      btn.textContent = '저장';
    }
  });
}

// =====================================================================
// TAB 7: 전도 (인도자: 학생·교사·기타 / 분반별(교사+학생) 조회 / 우리분반 초기설정)
// =====================================================================
function getInducerLabel(p) {
  if (p.evangelizer_student_id) return getStudentLabel(p.evangelizer_student_id);
  if (p.evangelizer_member_id) {
    const m = state.membersById.get(p.evangelizer_member_id);
    if (!m) return '알 수 없음T';
    return m.class_name ? `${m.display_name}T (${m.class_name})` : `${m.display_name}T`;
  }
  return `${p.evangelizer_custom_name || ''} (기타)`;
}

function getInducerClass(p) {
  if (p.evangelizer_student_id) {
    return state.studentsById.get(p.evangelizer_student_id)?.class_name || '';
  }
  if (p.evangelizer_member_id) {
    return state.membersById.get(p.evangelizer_member_id)?.class_name || '';
  }
  return '';
}

export async function renderEvangelismView(container, params) {
  const myClass =
    state.activeMember?.class_name ||
    state.membersById.get(state.activeMember?.id)?.class_name ||
    '';

  container.innerHTML = `<div class="card"><p class="card-desc">전도기록을 불러오는 중...</p></div>`;
  const [posts, evComments, evRx] = await Promise.all([
    listTable('teacher_evangelism', 'event_date', false),
    loadCommentsForPostType('evangelism').catch(() => []),
    loadReactionsForPostType('evangelism').catch(() => []),
  ]);
  const evCommentsMap = groupCommentsByPostId(evComments);
  const evRxMap = groupReactionsByTarget(evRx);

  let classFilter =
    params.get('class') ||
    (params.get('student') || params.get('member')
      ? 'ALL'
      : savedPostFilters.evangelism.classFilter || myClass || 'ALL');
  let filterInducer = params.get('student')
    ? `student:${params.get('student')}`
    : params.get('member')
      ? `member:${params.get('member')}`
      : 'ALL';
  let search = params.get('student') || params.get('member') ? '' : savedPostFilters.evangelism.search || '';

  const render = () => {
    const classes = [
      ...new Set([
        ...state.students.map((s) => s.class_name),
        ...state.members.map((m) => m.class_name),
      ].filter(Boolean)),
    ].sort((a, b) => {
      if (a === myClass) return -1;
      if (b === myClass) return 1;
      return a.localeCompare(b, 'ko');
    });

    const visibleStudents = state.students.filter(
      (s) => classFilter === 'ALL' || s.class_name === classFilter,
    );
    const visibleMembers = state.members.filter(
      (m) => classFilter === 'ALL' || m.class_name === classFilter,
    );

    container.innerHTML = `
      <section class="card">
        <div class="card-header">
          <h2 class="card-title">전도기록 (<span id="ev-count">0</span>)</h2>
          <button type="button" class="btn btn-sm" id="btn-new-evang">전도기록 작성</button>
        </div>
        <div class="toolbar">
          <input id="ev-search" type="search" placeholder="인도자, 대상자, 관계, 내용, 작성자 검색" value="${escapeHtml(search)}" style="flex:1;min-width:160px;">
          <select id="ev-filter-class">
            <option value="ALL" ${classFilter === 'ALL' ? 'selected' : ''}>전체 분반</option>
            ${classes.map((c) => `<option value="${escapeHtml(c)}" ${classFilter === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
          </select>
          <select id="ev-filter-inducer">
            <option value="ALL" ${filterInducer === 'ALL' ? 'selected' : ''}>전체 인도자 (교사+학생)</option>
            ${
              visibleMembers.length
                ? `<optgroup label="교사">
                     ${visibleMembers.map((m) => `<option value="member:${m.id}" ${filterInducer === `member:${m.id}` ? 'selected' : ''}>${escapeHtml(m.display_name)}T${m.class_name ? ` (${escapeHtml(m.class_name)})` : ''}</option>`).join('')}
                   </optgroup>`
                : ''
            }
            ${
              visibleStudents.length
                ? `<optgroup label="학생">
                     ${visibleStudents.map((s) => `<option value="student:${s.id}" ${filterInducer === `student:${s.id}` ? 'selected' : ''}>${escapeHtml(getStudentLabel(s.id))}</option>`).join('')}
                   </optgroup>`
                : ''
            }
          </select>
        </div>

        <div class="item-list" id="ev-list"></div>
      </section>
    `;

    container.querySelector('#ev-search')?.addEventListener('input', (e) => {
      search = e.target.value;
      savedPostFilters.evangelism.search = search;
      renderList();
    });
    container.querySelector('#ev-filter-class')?.addEventListener('change', (e) => {
      classFilter = e.target.value;
      savedPostFilters.evangelism.classFilter = classFilter;
      filterInducer = 'ALL';
      render();
    });
    container.querySelector('#ev-filter-inducer')?.addEventListener('change', (e) => {
      filterInducer = e.target.value;
      renderList();
    });
    container.querySelector('#btn-new-evang')?.addEventListener('click', () => {
      openEvangModal(null, () => renderEvangelismView(container, new URLSearchParams()));
    });

    renderList();
  };

  const renderList = () => {
    const q = search.trim().toLowerCase();
    const list = posts.filter((p) => {
      if (classFilter !== 'ALL' && getInducerClass(p) !== classFilter) return false;
      if (filterInducer.startsWith('student:')) {
        if (p.evangelizer_student_id !== filterInducer.slice(8)) return false;
      } else if (filterInducer.startsWith('member:')) {
        if (p.evangelizer_member_id !== filterInducer.slice(7)) return false;
      }
      if (q) {
        const inducer = getInducerLabel(p);
        const author = getMemberName(p.author_member_id, '');
        const hay = `${inducer} ${p.target_name} ${p.target_grade} ${p.target_relation} ${stripRichText(p.content)} ${author} ${p.event_date}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const countEl = container.querySelector('#ev-count');
    if (countEl) countEl.textContent = String(list.length);
    const listEl = container.querySelector('#ev-list');
    if (!listEl) return;

    listEl.innerHTML =
      list.length === 0
        ? `<p class="card-desc">등록된 전도기록이 없습니다.</p>`
        : list
            .map((p) => {
              const inducer = getInducerLabel(p);
              const editable = canEditPost(p.author_member_id);
              return `
                <article class="list-row">
                  <div class="row-between">
                    <div class="row-gap">
                      <strong>인도자: ${escapeHtml(inducer)}</strong>
                      <span class="badge">${p.event_date}</span>
                    </div>
                    ${
                      editable
                        ? `<div class="row-gap">
                             <button type="button" class="btn btn-secondary btn-sm" data-evedit="${p.id}">수정</button>
                             <button type="button" class="btn btn-danger btn-sm" data-evdel="${p.id}">삭제</button>
                           </div>`
                        : ''
                    }
                  </div>
                  <div class="meta-line">
                    전도대상자: ${escapeHtml(p.target_name || '-')}
                    ${p.target_gender ? ` · ${escapeHtml(p.target_gender)}` : ''}
                    ${p.target_grade ? ` · ${escapeHtml(p.target_grade)}` : ''}
                    ${p.target_relation ? ` · 관계: ${escapeHtml(p.target_relation)}` : ''}
                    · 작성자: ${escapeHtml(getMemberName(p.author_member_id))}
                  </div>
                  ${p.content ? renderPostContentHtml(p.content) : ''}
                  ${renderPhotoWithDownloadHtml(p, `${p.target_name || '전도'} 사진`, `evang_${p.event_date || 'photo'}`)}
                  ${renderCommentsSectionHtml('evangelism', p.id, evCommentsMap.get(String(p.id)) || [], evRxMap)}
                </article>
              `;
            })
            .join('');

    hydratePrivateImages(listEl);
    bindMediaDownloadButtons(listEl);
    bindCommentsInContainer(listEl, {
      postType: 'evangelism',
      commentsMap: evCommentsMap,
      reactionsMap: evRxMap,
      getPostMeta: (pid) => {
        const post = posts.find((x) => String(x.id) === String(pid));
        return {
          authorMemberId: post?.author_member_id || null,
          targetUrl: '#evangelism',
          label: `전도기록 (${post?.target_name || getInducerLabel(post || {})})`,
        };
      },
    });
    listEl.querySelectorAll('[data-evedit]').forEach((b) => {
      b.addEventListener('click', () => {
        const item = posts.find((x) => x.id === b.dataset.evedit);
        if (item) openEvangModal(item, () => renderEvangelismView(container, new URLSearchParams()));
      });
    });
    listEl.querySelectorAll('[data-evdel]').forEach((b) => {
      b.addEventListener('click', async () => {
        if (!window.confirm('이 전도기록을 삭제할까요?')) return;
        try {
          await deleteRow('teacher_evangelism', b.dataset.evdel);
          showToast('삭제되었습니다.', 'info');
          await renderEvangelismView(container, new URLSearchParams());
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  };

  render();
}

function openEvangModal(existing, onSaved) {
  const isCustomInit =
    existing && !existing.evangelizer_student_id && !existing.evangelizer_member_id;
  const initVal = existing?.evangelizer_student_id
    ? `student:${existing.evangelizer_student_id}`
    : existing?.evangelizer_member_id
      ? `member:${existing.evangelizer_member_id}`
      : isCustomInit
        ? '__CUSTOM__'
        : '';

  const modal = openModal(
    existing ? '전도기록 수정' : '전도기록 작성',
    `
      <form id="evang-form">
        <div class="field">
          <label>인도자 (필수)</label>
          <select id="ev-inducer" name="inducer_select" required>
            <option value="">학생·교사 선택 또는 기타</option>
            <optgroup label="교사">
              ${state.members.map((m) => `<option value="member:${m.id}" ${initVal === `member:${m.id}` ? 'selected' : ''}>${escapeHtml(m.display_name)}T${m.class_name ? ` (${escapeHtml(m.class_name)})` : ''}</option>`).join('')}
            </optgroup>
            <optgroup label="학생">
              ${state.students.map((s) => `<option value="student:${s.id}" ${initVal === `student:${s.id}` ? 'selected' : ''}>${escapeHtml(getStudentLabel(s.id))}</option>`).join('')}
            </optgroup>
            <option value="__CUSTOM__" ${isCustomInit ? 'selected' : ''}>기타 (직접입력)</option>
          </select>
        </div>
        <div class="field" id="ev-custom-wrap" ${isCustomInit ? '' : 'hidden'}>
          <label>인도자 직접입력 (필수)</label>
          <input name="evangelizer_custom_name" placeholder="예: 학부모, 지인 등" value="${escapeHtml(existing?.evangelizer_custom_name || '')}">
        </div>
        <div class="form-grid-2">
          <div class="field"><label>전도대상자 이름</label><input name="target_name" value="${escapeHtml(existing?.target_name || '')}"></div>
          <div class="field"><label>성별</label>
            <select name="target_gender">
              <option value="">선택안함</option>
              <option value="형제" ${existing?.target_gender === '형제' ? 'selected' : ''}>형제</option>
              <option value="자매" ${existing?.target_gender === '자매' ? 'selected' : ''}>자매</option>
              <option value="기타" ${existing?.target_gender === '기타' ? 'selected' : ''}>기타</option>
            </select>
          </div>
          <div class="field"><label>학년</label>
            <select name="target_grade">
              <option value="">선택안함</option>
              ${GRADES.map((g) => `<option value="${g}" ${existing?.target_grade === g ? 'selected' : ''}>${g}</option>`).join('')}
            </select>
          </div>
          <div class="field"><label>관계</label><input name="target_relation" placeholder="예: 학교 친구, 사촌" value="${escapeHtml(existing?.target_relation || '')}"></div>
        </div>
        <div class="field"><label>날짜 (필수)</label><input name="event_date" type="date" required value="${escapeHtml(existing?.event_date || getTodayStr())}"></div>
        <div class="field"><label>내용</label><div id="ev-content-editor"></div></div>
        <div class="field"><label>사진 (선택, 최대 3장)</label><div id="ev-photo-picker"></div></div>
        <button type="submit" class="btn btn-block" id="ev-submit">저장</button>
      </form>
    `,
  );
  modal.querySelector('.modal-panel')?.classList.add('modal-wide');

  const richEditor = createRichEditor({
    mountEl: modal.querySelector('#ev-content-editor'),
    initialValue: existing?.content || '',
    placeholder: '전도 내용을 입력하세요',
    minHeight: 130,
  });
  const photoPicker = createMultiPhotoPicker({
    mountEl: modal.querySelector('#ev-photo-picker'),
    folder: 'evangelism',
    existingPaths: getPhotoPaths(existing),
    max: 3,
  });
  modal._onClose = () => {
    richEditor.destroy();
    photoPicker.destroy();
  };

  const sel = modal.querySelector('#ev-inducer');
  const wrap = modal.querySelector('#ev-custom-wrap');
  sel.addEventListener('change', () => {
    wrap.hidden = sel.value !== '__CUSTOM__';
  });

  modal.querySelector('#evang-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const selVal = String(fd.get('inducer_select') || '');
    const customName = String(fd.get('evangelizer_custom_name') || '').trim();
    const eventDate = String(fd.get('event_date') || '');

    if (!selVal || (selVal === '__CUSTOM__' && !customName) || !eventDate) {
      showToast('인도자와 날짜를 입력해 주세요.', 'error');
      return;
    }

    const btn = modal.querySelector('#ev-submit');
    btn.disabled = true;
    btn.textContent = '저장 중...';
    try {
      const { photo_paths, photo_path } = await photoPicker.upload();

      const payload = {
        evangelizer_student_id: selVal.startsWith('student:') ? selVal.slice(8) : null,
        evangelizer_member_id: selVal.startsWith('member:') ? selVal.slice(7) : null,
        evangelizer_custom_name: selVal === '__CUSTOM__' ? customName : '',
        target_name: String(fd.get('target_name') || '').trim(),
        target_gender: String(fd.get('target_gender') || ''),
        target_grade: String(fd.get('target_grade') || ''),
        target_relation: String(fd.get('target_relation') || '').trim(),
        event_date: eventDate,
        content: richEditor.getValue(),
        photo_path,
        photo_paths,
      };
      if (!existing) payload.author_member_id = state.activeMember?.id || null;

      const saved = await saveRow('teacher_evangelism', payload, existing?.id || null);
      photoPicker.destroy();
      if (!existing) {
        await createNotification({
          eventType: 'new_evangelism',
          title: `[새 전도] ${payload.target_name || getInducerLabel(payload)}`,
          body: (stripRichText(payload.content) || `${eventDate} 전도기록이 등록되었습니다.`).slice(0, 120),
          targetUrl: '#evangelism',
          targetRole: 'all',
          refType: 'evangelism',
          refId: saved?.id || '',
        });
      }
      closeModal();
      showToast('전도기록이 저장되었습니다.', 'success');
      onSaved();
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
      btn.textContent = '저장';
    }
  });
}

// =====================================================================
// TAB 8: 기도 (상단 2개 공지형 + 학생 기도제목 게시글)
// =====================================================================
export async function renderPrayerView(container, params) {
  container.innerHTML = `<div class="card"><p class="card-desc">기도제목을 불러오는 중...</p></div>`;

  const [banners, prayers, bannerComments, prayerComments, bannerRx, prayerRx] = await Promise.all([
    listTable('teacher_prayer_banners', 'key', true),
    listTable('teacher_student_prayers', 'created_at', false),
    loadCommentsForPostType('prayer_banner').catch(() => []),
    loadCommentsForPostType('student_prayer').catch(() => []),
    loadReactionsForPostType('prayer_banner').catch(() => []),
    loadReactionsForPostType('student_prayer').catch(() => []),
  ]);
  const bannerCommentsMap = groupCommentsByPostId(bannerComments);
  const prayerCommentsMap = groupCommentsByPostId(prayerComments);
  const bannerRxMap = groupReactionsByTarget(bannerRx);
  const prayerRxMap = groupReactionsByTarget(prayerRx);

  const bannerMap = new Map(banners.map((b) => [b.key, b]));
  let filterStudent = params.get('student') || savedPostFilters.prayer.filterStudent || 'ALL';
  let search = params.get('student') ? '' : savedPostFilters.prayer.search || '';

  const renderBanner = (key, defaultTitle) => {
    const b = bannerMap.get(key) || { key, title: defaultTitle, content: '', photo_path: '', photo_paths: [] };
    const bPhotos = getPhotoPaths(b);
    return `
      <section class="card card-strong">
        <div class="card-header">
          <h2 class="card-title">${escapeHtml(b.title || defaultTitle)}</h2>
          <button type="button" class="btn btn-secondary btn-sm" data-edit-banner="${key}">수정</button>
        </div>
        ${b.content ? renderPostContentHtml(b.content) : (bPhotos.length === 0 ? `<p class="post-body">등록된 내용이 없습니다.</p>` : '')}
        ${renderPhotoWithDownloadHtml(bPhotos, `${b.title || defaultTitle} 사진`, `${key}_photo`)}
        ${b.updated_by_member_id ? `<div class="meta-line">최근 수정: ${escapeHtml(getMemberName(b.updated_by_member_id))} (${formatKstDateTime(b.updated_at, 'date')})</div>` : ''}
        ${renderCommentsSectionHtml('prayer_banner', key, bannerCommentsMap.get(key) || [], bannerRxMap)}
      </section>
    `;
  };

  const render = () => {
    container.innerHTML = `
      <div id="prayer-banners-wrap">
        ${renderBanner('family_evangelism', '교사 가족전도 합심기도')}
        ${renderBanner('sat_prayer', '토요 기도모임 기도제목')}
      </div>

      <section class="card">
        <div class="card-header">
          <h2 class="card-title">학생 기도제목 (<span id="pr-count">0</span>)</h2>
          <button type="button" class="btn btn-sm" id="btn-new-prayer">기도제목 작성</button>
        </div>
        <div class="toolbar">
          <input id="pr-search" type="search" placeholder="학생, 기도제목, 작성자 검색" value="${escapeHtml(search)}" style="flex:1;min-width:160px;">
          <select id="pr-filter-st">
            <option value="ALL">전체</option>
            ${state.students.map((s) => `<option value="${s.id}" ${filterStudent === s.id ? 'selected' : ''}>${escapeHtml(getStudentLabel(s.id))}</option>`).join('')}
          </select>
        </div>

        <div class="item-list" id="pr-list"></div>
      </section>
    `;

    const bannersWrap = container.querySelector('#prayer-banners-wrap');
    hydratePrivateImages(bannersWrap);
    bindMediaDownloadButtons(bannersWrap);
    bindCommentsInContainer(bannersWrap, {
      postType: 'prayer_banner',
      commentsMap: bannerCommentsMap,
      reactionsMap: bannerRxMap,
      getPostMeta: (pid) => {
        const b = bannerMap.get(pid);
        return {
          authorMemberId: b?.updated_by_member_id || null,
          targetUrl: '#prayer',
          label: b?.title || (pid === 'family_evangelism' ? '교사 가족전도 합심기도' : '토요 기도모임 기도제목'),
        };
      },
    });

    container.querySelectorAll('[data-edit-banner]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.editBanner;
        const defTitle = key === 'family_evangelism' ? '교사 가족전도 합심기도' : '토요 기도모임 기도제목';
        const cur = bannerMap.get(key) || { title: defTitle, content: '', photo_path: '', photo_paths: [] };
        const modal = openModal(
          `${cur.title || defTitle} 수정`,
          `
            <form id="banner-form">
              <div class="field"><label>내용</label><div id="banner-content-editor"></div></div>
              <div class="field">
                <label>사진 첨부 (선택, 최대 3장)</label>
                <div id="banner-photo-picker"></div>
              </div>
              <button type="submit" class="btn btn-block" id="banner-submit">저장</button>
            </form>
          `,
        );
        modal.querySelector('.modal-panel')?.classList.add('modal-wide');
        const richEditor = createRichEditor({
          mountEl: modal.querySelector('#banner-content-editor'),
          initialValue: cur.content || '',
          placeholder: '기도제목을 입력하세요',
          minHeight: 170,
        });
        const photoPicker = createMultiPhotoPicker({
          mountEl: modal.querySelector('#banner-photo-picker'),
          folder: 'prayer-banners',
          existingPaths: getPhotoPaths(cur),
          max: 3,
        });
        modal._onClose = () => {
          richEditor.destroy();
          photoPicker.destroy();
        };
        modal.querySelector('#banner-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const submitBtn = modal.querySelector('#banner-submit');
          const content = richEditor.getValue();
          submitBtn.disabled = true;
          submitBtn.textContent = '저장 중...';
          try {
            const { photo_paths } = await photoPicker.upload();
            await upsertPrayerBanner(key, cur.title || defTitle, content, photo_paths);
            photoPicker.destroy();
            await createNotification({
              eventType: 'new_prayer_banner',
              title: `[기도제목 갱신] ${cur.title || defTitle}`,
              body: (stripRichText(content) || '사진이 업데이트되었습니다.').slice(0, 120),
              targetUrl: '#prayer',
              targetRole: 'all',
              refType: 'prayer_banner',
              refId: key,
            });
            closeModal();
            showToast('저장되었습니다.', 'success');
            await renderPrayerView(container, new URLSearchParams());
          } catch (err) {
            showToast(err.message, 'error');
            submitBtn.disabled = false;
            submitBtn.textContent = '저장';
          }
        });
      });
    });

    container.querySelector('#pr-search')?.addEventListener('input', (e) => {
      search = e.target.value;
      savedPostFilters.prayer.search = search;
      renderList();
    });
    container.querySelector('#pr-filter-st')?.addEventListener('change', (e) => {
      filterStudent = e.target.value;
      savedPostFilters.prayer.filterStudent = filterStudent;
      renderList();
    });
    container.querySelector('#btn-new-prayer')?.addEventListener('click', () => {
      openPrayerModal(null, () => renderPrayerView(container, new URLSearchParams()));
    });

    renderList();
  };

  const renderList = () => {
    const q = search.trim().toLowerCase();
    const list = prayers.filter((p) => {
      if (filterStudent !== 'ALL' && p.student_id !== filterStudent) return false;
      if (q) {
        const st = p.student_id ? getStudentLabel(p.student_id, '') : '일반';
        const author = getMemberName(p.author_member_id, '');
        if (!`${st} ${author} ${stripRichText(p.content)}`.toLowerCase().includes(q)) return false;
      }
      return true;
    });

    const countEl = container.querySelector('#pr-count');
    if (countEl) countEl.textContent = String(list.length);
    const listEl = container.querySelector('#pr-list');
    if (!listEl) return;

    listEl.innerHTML =
      list.length === 0
        ? `<p class="card-desc">등록된 학생 기도제목이 없습니다.</p>`
        : list
            .map((p) => {
              const editable = canEditPost(p.author_member_id);
              return `
                <article class="list-row">
                  <div class="row-between">
                    <div class="row-gap">
                      <strong>${p.student_id ? escapeHtml(getStudentLabel(p.student_id)) : '학생 미지정'}</strong>
                      <span class="badge">${formatKstDateTime(p.created_at, 'date')}</span>
                    </div>
                    ${
                      editable
                        ? `<div class="row-gap">
                             <button type="button" class="btn btn-secondary btn-sm" data-pedit="${p.id}">수정</button>
                             <button type="button" class="btn btn-danger btn-sm" data-pdel="${p.id}">삭제</button>
                           </div>`
                        : ''
                    }
                  </div>
                  <div class="meta-line">작성자: ${escapeHtml(getMemberName(p.author_member_id))}</div>
                  ${renderPostContentHtml(p.content)}
                  ${renderCommentsSectionHtml('student_prayer', p.id, prayerCommentsMap.get(String(p.id)) || [], prayerRxMap)}
                </article>
              `;
            })
            .join('');

    bindCommentsInContainer(listEl, {
      postType: 'student_prayer',
      commentsMap: prayerCommentsMap,
      reactionsMap: prayerRxMap,
      getPostMeta: (pid) => {
        const post = prayers.find((x) => String(x.id) === String(pid));
        return {
          authorMemberId: post?.author_member_id || null,
          targetUrl: '#prayer',
          label: post?.student_id ? `${getStudentLabel(post.student_id)} 기도제목` : '학생 기도제목',
        };
      },
    });
    listEl.querySelectorAll('[data-pedit]').forEach((b) => {
      b.addEventListener('click', () => {
        const item = prayers.find((x) => x.id === b.dataset.pedit);
        if (item) openPrayerModal(item, () => renderPrayerView(container, new URLSearchParams()));
      });
    });
    listEl.querySelectorAll('[data-pdel]').forEach((b) => {
      b.addEventListener('click', async () => {
        if (!window.confirm('이 기도제목을 삭제할까요?')) return;
        try {
          await deleteRow('teacher_student_prayers', b.dataset.pdel);
          showToast('삭제되었습니다.', 'info');
          await renderPrayerView(container, new URLSearchParams());
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  };

  render();
}

function openPrayerModal(existing, onSaved) {
  const modal = openModal(
    existing ? '학생 기도제목 수정' : '학생 기도제목 작성',
    `
      <form id="prayer-form">
        <div class="field">
          <label>학생 (선택)</label>
          <select name="student_id">
            <option value="">선택안함</option>
            ${state.students.map((s) => `<option value="${s.id}" ${existing?.student_id === s.id ? 'selected' : ''}>${escapeHtml(getStudentLabel(s.id))}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>기도제목 (필수)</label>
          <div id="pr-content-editor"></div>
        </div>
        <button type="submit" class="btn btn-block" id="pr-submit">저장</button>
      </form>
    `,
  );
  modal.querySelector('.modal-panel')?.classList.add('modal-wide');
  const richEditor = createRichEditor({
    mountEl: modal.querySelector('#pr-content-editor'),
    initialValue: existing?.content || '',
    placeholder: '기도제목을 입력하세요',
    minHeight: 140,
  });
  modal._onClose = () => richEditor.destroy();

  modal.querySelector('#prayer-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const content = richEditor.getValue();
    if (!content || richEditor.isEmpty()) {
      showToast('기도제목을 입력해 주세요.', 'error');
      return;
    }
    const submitBtn = modal.querySelector('#pr-submit');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = '저장 중...';
    }
    try {
      const payload = {
        student_id: String(fd.get('student_id') || '') || null,
        content,
      };
      if (!existing) payload.author_member_id = state.activeMember?.id || null;
      const saved = await saveRow('teacher_student_prayers', payload, existing?.id || null);
      if (!existing) {
        await createNotification({
          eventType: 'new_student_prayer',
          title: `[새 기도제목] ${payload.student_id ? getStudentLabel(payload.student_id) : '학생 기도제목'}`,
          body: stripRichText(content).slice(0, 120),
          targetUrl: '#prayer',
          targetRole: 'all',
          refType: 'student_prayer',
          refId: saved?.id || '',
        });
      }
      closeModal();
      showToast('저장되었습니다.', 'success');
      onSaved();
    } catch (err) {
      showToast(err.message, 'error');
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = '저장';
      }
    }
  });
}

// =====================================================================
// TAB 9: 묵상릴레이
// =====================================================================
export async function renderMeditationView(container) {
  container.innerHTML = `<div class="card"><p class="card-desc">묵상릴레이를 불러오는 중...</p></div>`;

  const [posts, sched, medComments, medRx] = await Promise.all([
    listTable('teacher_meditation_relay', 'post_date', false),
    loadMeditationSchedule(),
    loadCommentsForPostType('meditation_relay').catch(() => []),
    loadReactionsForPostType('meditation_relay').catch(() => []),
  ]);
  const medCommentsMap = groupCommentsByPostId(medComments);
  const medRxMap = groupReactionsByTarget(medRx);

  const thisSun = getCurrentWeekSunday();
  const thisTurn = getMeditationTurnForWeek(thisSun, sched.config, sched.overridesMap);
  const broName = thisTurn.brotherId ? `${getMemberName(thisTurn.brotherId)}T` : '미설정';
  const sisName = thisTurn.sisterId ? `${getMemberName(thisTurn.sisterId)}T` : '미설정';

  let search = savedPostFilters.meditation.search || '';

  const render = () => {
    container.innerHTML = `
      <section class="card card-strong">
        <div class="card-header">
          <h2 class="card-title">이번주 (${thisSun}) 묵상순번 안내</h2>
        </div>
        <p style="margin:0 0 4px;font-weight:700;">형제 : ${escapeHtml(broName)} / 자매 : ${escapeHtml(sisName)}</p>
        <p class="card-desc">~${thisSun} 까지 묵상릴레이를 올려주세요.</p>
      </section>

      <section class="card">
        <div class="card-header">
          <h2 class="card-title">묵상릴레이 게시판 (<span id="med-count">0</span>)</h2>
          <button type="button" class="btn btn-sm" id="btn-new-med">묵상 작성</button>
        </div>
        <div class="toolbar">
          <input id="med-search" type="search" placeholder="작성자, 날짜, 내용 검색" value="${escapeHtml(search)}" style="flex:1;min-width:160px;">
        </div>
        <div class="item-list" id="med-list"></div>
      </section>
    `;

    container.querySelector('#med-search')?.addEventListener('input', (e) => {
      search = e.target.value;
      savedPostFilters.meditation.search = search;
      renderList();
    });
    container.querySelector('#btn-new-med')?.addEventListener('click', () => {
      openMeditationModal(null, () => renderMeditationView(container));
    });

    renderList();
  };

  const renderList = () => {
    const q = search.trim().toLowerCase();
    const list = posts.filter((p) => {
      if (!q) return true;
      const author = getMemberName(p.author_member_id, '');
      return `${author} ${p.post_date} ${stripRichText(p.content)}`.toLowerCase().includes(q);
    });

    const countEl = container.querySelector('#med-count');
    if (countEl) countEl.textContent = String(list.length);
    const listEl = container.querySelector('#med-list');
    if (!listEl) return;

    listEl.innerHTML =
      list.length === 0
        ? `<p class="card-desc">등록된 묵상릴레이가 없습니다.</p>`
        : list
            .map((p) => {
              const editable = canEditPost(p.author_member_id);
              return `
                <article class="list-row">
                  <div class="row-between">
                    <div class="row-gap">
                      <strong>작성자: ${escapeHtml(getMemberName(p.author_member_id))}T</strong>
                      <span class="badge">${p.post_date}</span>
                    </div>
                    ${
                      editable
                        ? `<div class="row-gap">
                             <button type="button" class="btn btn-secondary btn-sm" data-medit="${p.id}">수정</button>
                             <button type="button" class="btn btn-danger btn-sm" data-mdel="${p.id}">삭제</button>
                           </div>`
                        : ''
                    }
                  </div>
                  ${p.content ? renderPostContentHtml(p.content) : ''}
                  ${renderPhotoWithDownloadHtml(p, `${getMemberName(p.author_member_id)}T 묵상 사진`, `meditation_${p.post_date || 'photo'}`)}
                  ${renderCommentsSectionHtml('meditation_relay', p.id, medCommentsMap.get(String(p.id)) || [], medRxMap)}
                </article>
              `;
            })
            .join('');

    hydratePrivateImages(listEl);
    bindMediaDownloadButtons(listEl);
    bindCommentsInContainer(listEl, {
      postType: 'meditation_relay',
      commentsMap: medCommentsMap,
      reactionsMap: medRxMap,
      getPostMeta: (pid) => {
        const post = posts.find((x) => String(x.id) === String(pid));
        return {
          authorMemberId: post?.author_member_id || null,
          targetUrl: '#meditation',
          label: `묵상릴레이 (${post?.post_date || ''})`,
        };
      },
    });
    listEl.querySelectorAll('[data-medit]').forEach((b) => {
      b.addEventListener('click', () => {
        const item = posts.find((x) => x.id === b.dataset.medit);
        if (item) openMeditationModal(item, () => renderMeditationView(container));
      });
    });
    listEl.querySelectorAll('[data-mdel]').forEach((b) => {
      b.addEventListener('click', async () => {
        if (!window.confirm('이 묵상릴레이를 삭제할까요?')) return;
        try {
          await deleteRow('teacher_meditation_relay', b.dataset.mdel);
          showToast('삭제되었습니다.', 'info');
          await renderMeditationView(container);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  };

  render();
}

function openMeditationModal(existing, onSaved) {
  const defAuthor = existing?.author_member_id || state.activeMember?.id || '';
  const modal = openModal(
    existing ? '묵상릴레이 수정' : '묵상릴레이 작성',
    `
      <form id="med-form">
        <div class="field">
          <label>작성자 (필수)</label>
          <select name="author_member_id" required>
            ${state.members.map((m) => `<option value="${m.id}" ${m.id === defAuthor ? 'selected' : ''}>${escapeHtml(m.display_name)}T</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>날짜 (필수)</label>
          <input name="post_date" type="date" required value="${escapeHtml(existing?.post_date || getTodayStr())}">
        </div>
        <div class="field">
          <label>내용 (선택)</label>
          <div id="mf-content-editor"></div>
        </div>
        <div class="field">
          <label>사진 (선택, 최대 3장)</label>
          <div id="mf-photo-picker"></div>
        </div>
        <button type="submit" class="btn btn-block" id="mf-submit">저장</button>
      </form>
    `,
  );
  modal.querySelector('.modal-panel')?.classList.add('modal-wide');

  const richEditor = createRichEditor({
    mountEl: modal.querySelector('#mf-content-editor'),
    initialValue: existing?.content || '',
    placeholder: '묵상 내용을 입력하세요',
    minHeight: 160,
  });
  const photoPicker = createMultiPhotoPicker({
    mountEl: modal.querySelector('#mf-photo-picker'),
    folder: 'meditation',
    existingPaths: getPhotoPaths(existing),
    max: 3,
  });
  modal._onClose = () => {
    richEditor.destroy();
    photoPicker.destroy();
  };

  modal.querySelector('#med-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const authorId = String(fd.get('author_member_id') || '');
    const postDate = String(fd.get('post_date') || '');
    if (!authorId || !postDate) {
      showToast('작성자와 날짜를 입력해 주세요.', 'error');
      return;
    }
    const btn = modal.querySelector('#mf-submit');
    btn.disabled = true;
    btn.textContent = '저장 중...';
    try {
      const { photo_paths, photo_path } = await photoPicker.upload();
      const medContent = richEditor.getValue();
      const saved = await saveRow(
        'teacher_meditation_relay',
        {
          author_member_id: authorId,
          post_date: postDate,
          content: medContent,
          photo_path,
          photo_paths,
        },
        existing?.id || null,
      );
      photoPicker.destroy();
      if (!existing) {
        await createNotification({
          eventType: 'new_meditation',
          title: `[묵상릴레이] ${getMemberName(authorId)}T (${postDate})`,
          body: (stripRichText(medContent) || '사진 묵상이 등록되었습니다.').slice(0, 120),
          targetUrl: '#meditation',
          targetRole: 'all',
          refType: 'meditation_relay',
          refId: saved?.id || '',
        });
      }
      closeModal();
      showToast('묵상릴레이가 저장되었습니다.', 'success');
      onSaved();
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
      btn.textContent = '저장';
    }
  });
}
