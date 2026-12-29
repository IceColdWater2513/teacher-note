import { state, getMemberName } from '../core/state.js';
import { navigateBackToList, navigateTo } from '../core/router.js';
import { formatAgePair } from '../core/date-utils.js';
import {
  STAFF_SESSIONS,
  computeEntityAttendanceStats,
  fmtStat,
} from '../core/stats-utils.js';
import {
  deleteMember,
  listTable,
  loadAllStaffAttendance,
  loadMemberPrivateNotes,
  saveMemberOrders,
  saveMemberPrivateNote,
  upsertMember,
} from '../services/db-service.js';
import { resetMemberPin } from '../services/auth-service.js';
import { getPhotoPaths, hydratePrivateImages, uploadPrivateImage } from '../services/media-service.js';
import {
  adminBadgeHtml,
  closeModal,
  escapeHtml,
  isAdmin,
  openModal,
  renderPhoneActionsHtml,
  renderPhotoBox,
  showToast,
} from './components.js';
import { bindGalleryDownloads, renderPhotoGalleryHtml } from './multi-photo.js';
import { renderPostContentHtml } from './rich-editor.js';
import { bindTimetableSection, renderTimetableSectionHtml } from './timetable-widget.js';

const savedFilter = { search: '', teamFilter: 'ALL' };

export async function renderTeachersView(container, params) {
  container.innerHTML = `<div class="card"><p class="card-desc">교사 정보를 불러오는 중...</p></div>`;

  const [privateNotesMap, staffAttAll, staffVisits] = await Promise.all([
    isAdmin() ? loadMemberPrivateNotes() : Promise.resolve(new Map()),
    isAdmin() ? loadAllStaffAttendance() : Promise.resolve([]),
    isAdmin() ? listTable('teacher_staff_visitations', 'visit_date', false) : Promise.resolve([]),
  ]);

  const activeYrPrefix = `${state.activeYear || 2027}-`;
  const attByMember = new Map();
  for (const r of staffAttAll) {
    if (!String(r.week_sunday || '').startsWith(activeYrPrefix)) continue;
    if (!attByMember.has(r.member_id)) attByMember.set(r.member_id, []);
    attByMember.get(r.member_id).push(r);
  }

  let selectedId = params.get('id') || '';
  let search = savedFilter.search || '';
  let teamFilter = savedFilter.teamFilter || 'ALL';

  const render = () => {
    if (selectedId) {
      const m = state.membersById.get(selectedId);
      if (m) {
        renderDetail(m);
        return;
      }
      selectedId = '';
    }

    const teams = [...new Set(state.members.map((m) => m.team_name).filter(Boolean))];

    container.innerHTML = `
      <section class="card">
        <div class="card-header">
          <h2 class="card-title">교사 명단 (<span id="tm-count">0</span>명)</h2>
          ${
            isAdmin()
              ? `<div class="row-gap">${adminBadgeHtml()}<button type="button" class="btn btn-secondary btn-sm" id="btn-order-members">순서 변경</button><button type="button" class="btn btn-sm" id="btn-add-member">교사 추가</button></div>`
              : ''
          }
        </div>

        <div class="toolbar">
          <input id="tm-search" type="search" placeholder="${isAdmin() ? '이름, 분반, 팀, 연락처, 특이사항 검색' : '이름, 분반, 팀, 연락처 검색'}" value="${escapeHtml(search)}" style="flex:1;min-width:170px;">
          <select id="tm-team">
            <option value="ALL">전체 팀</option>
            ${teams.map((t) => `<option value="${escapeHtml(t)}" ${teamFilter === t ? 'selected' : ''}>${escapeHtml(t)}</option>`).join('')}
          </select>
        </div>

        <div class="item-list" id="tm-list"></div>
      </section>
    `;

    container.querySelector('#tm-search')?.addEventListener('input', (e) => {
      search = e.target.value;
      savedFilter.search = search;
      renderList();
    });
    container.querySelector('#tm-team')?.addEventListener('change', (e) => {
      teamFilter = e.target.value;
      savedFilter.teamFilter = teamFilter;
      renderList();
    });
    container.querySelector('#btn-order-members')?.addEventListener('click', () => {
      openMemberOrderModal(() => renderTeachersView(container, new URLSearchParams()));
    });
    container.querySelector('#btn-add-member')?.addEventListener('click', () => {
      openMemberModal(null, () => renderTeachersView(container, new URLSearchParams()));
    });

    renderList();
  };

  const renderList = () => {
    const q = search.trim().toLowerCase();
    const list = state.members.filter((m) => {
      if (teamFilter !== 'ALL' && m.team_name !== teamFilter) return false;
      if (q) {
        const priv = isAdmin() ? privateNotesMap.get(m.id)?.special_note || '' : '';
        const hay = `${m.display_name} ${m.class_name} ${m.team_name} ${m.position} ${m.district || ''} ${m.youth_dept || ''} ${m.extra_service || ''} ${m.phone} ${m.mbti} ${priv}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const countEl = container.querySelector('#tm-count');
    if (countEl) countEl.textContent = String(list.length);
    const listEl = container.querySelector('#tm-list');
    if (!listEl) return;

    listEl.innerHTML = list
      .map((m) => {
        const attStat = isAdmin()
          ? computeEntityAttendanceStats(attByMember.get(m.id) || [], STAFF_SESSIONS, 'staff')
          : null;
        return `
          <div class="list-row list-row-clickable person-row" data-open-member="${m.id}">
            <div class="person-row-main">
              ${renderPhotoBox(m.photo_path, m.display_name, 'photo-thumb')}
              <div class="person-row-info">
                <div class="row-gap">
                  <strong>${escapeHtml(m.display_name)}T</strong>
                  ${m.position ? `<span class="badge">${escapeHtml(m.position)}</span>` : ''}
                  ${m.class_name ? `<span class="badge">${escapeHtml(m.class_name)}</span>` : ''}
                  ${m.team_name ? `<span class="badge">${escapeHtml(m.team_name)}</span>` : ''}
                  ${attStat?.hasAbsentWarning ? `<span class="badge badge-danger">경고(${attStat.fullAbsentStreak}주 연속 결석) · 임원</span>` : ''}
                </div>
                <div class="meta-line">
                  ${m.phone ? escapeHtml(m.phone) : '연락처 미등록'} · 나이: ${formatAgePair(m.birth_date)} · ${escapeHtml(m.employment_status || '비직장인')}
                </div>
              </div>
            </div>
            <span class="meta-line person-row-action">상세보기</span>
          </div>
        `;
      })
      .join('');

    hydratePrivateImages(listEl);

    listEl.querySelectorAll('[data-open-member]').forEach((row) => {
      row.addEventListener('click', () => {
        navigateTo('teachers', { id: row.dataset.openMember }, { kind: 'detail' });
      });
    });
  };

  const renderDetail = (m) => {
    const privNote = isAdmin() ? privateNotesMap.get(m.id)?.special_note || '' : '';
    const attStat = isAdmin()
      ? computeEntityAttendanceStats(attByMember.get(m.id) || [], STAFF_SESSIONS, 'staff')
      : null;
    const myVisits = isAdmin()
      ? staffVisits.filter((v) =>
          Array.isArray(v.target_member_ids) && v.target_member_ids.length > 0
            ? v.target_member_ids.includes(m.id)
            : v.target_member_id === m.id,
        )
      : [];

    container.innerHTML = `
      <div class="toolbar">
        <button type="button" class="btn btn-secondary btn-sm" id="btn-tm-back">목록으로</button>
        <button type="button" class="btn btn-sm" id="btn-tm-edit">정보 수정</button>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-tt-add">시간표 추가</button>
        ${isAdmin() ? `<button type="button" class="btn btn-secondary btn-sm" id="btn-tm-reset-pin">PIN 초기화(0000) ${adminBadgeHtml('임원')}</button>` : ''}
        ${isAdmin() ? `<button type="button" class="btn btn-danger btn-sm" id="btn-tm-del">삭제 ${adminBadgeHtml('임원')}</button>` : ''}
      </div>

      <section class="card card-strong">
        <div class="row-gap" style="align-items:flex-start;">
          ${renderPhotoBox(m.photo_path, m.display_name, 'photo-large')}
          <div style="flex:1;">
            <div class="row-gap">
              <h2 class="card-title" style="font-size:1.15rem;">${escapeHtml(m.display_name)}T</h2>
              ${m.gender ? `<span class="badge">${escapeHtml(m.gender)}</span>` : ''}
              ${m.position ? `<span class="badge">${escapeHtml(m.position)}</span>` : ''}
              ${m.class_name ? `<span class="badge">${escapeHtml(m.class_name)}</span>` : ''}
              ${m.team_name ? `<span class="badge">${escapeHtml(m.team_name)}</span>` : ''}
              ${attStat?.hasAbsentWarning ? `<span class="badge badge-danger">경고(${attStat.fullAbsentStreak}주 연속 결석) · 임원</span>` : ''}
            </div>
            <div class="meta-line" style="margin-top:8px;">나이: ${formatAgePair(m.birth_date)} · ${escapeHtml(m.employment_status || '비직장인')}</div>
          </div>
        </div>

        <dl class="kv-grid" style="margin-top:12px;">
          <dt>전화번호</dt><dd>${renderPhoneActionsHtml(m.phone)}</dd>
          <dt>생년월일</dt><dd>${escapeHtml(m.birth_date || '-')} (${formatAgePair(m.birth_date)})</dd>
          <dt>구원생일</dt><dd>${escapeHtml(m.salvation_date || '-')}</dd>
          <dt>구역</dt><dd>${escapeHtml(m.district || '-')}</dd>
          <dt>청년회 부서</dt><dd>${escapeHtml(m.youth_dept || '-')}</dd>
          <dt>겸직봉사</dt><dd>${escapeHtml(m.extra_service || '-')}</dd>
          <dt>직장 여부</dt><dd>${escapeHtml(m.employment_status || '비직장인')}</dd>
          <dt>MBTI</dt><dd>${escapeHtml(m.mbti || '-')}</dd>
          <dt>좋아하는 것</dt><dd>${escapeHtml(m.likes || '-')}</dd>
          <dt>싫어하는 것</dt><dd>${escapeHtml(m.dislikes || '-')}</dd>
          <dt>자기소개</dt><dd style="white-space:pre-wrap;">${escapeHtml(m.bio || '-')}</dd>
        </dl>
      </section>

      ${renderTimetableSectionHtml(m.timetable, `${m.display_name}T`)}

      ${
        isAdmin()
          ? `
        <section class="card card-admin">
          <div class="card-header">
            <div class="row-gap">${adminBadgeHtml()}<h3 class="card-title">교사 특이사항</h3></div>
          </div>
          <div class="field">
            <textarea id="priv-note-input" rows="3" placeholder="임원 교사만 열람/수정할 수 있는 특이사항">${escapeHtml(privNote)}</textarea>
          </div>
          <button type="button" class="btn btn-sm" id="btn-save-priv">특이사항 저장</button>
        </section>

        <section class="card card-admin" id="tm-att-summary-section"></section>

        <section class="card card-admin">
          <div class="card-header">
            <div class="row-gap">${adminBadgeHtml()}<h3 class="card-title">교사 심방기록 (${myVisits.length})</h3></div>
            <button type="button" class="btn btn-secondary btn-sm" id="link-tm-visit">교사 심방 바로가기</button>
          </div>
          ${
            myVisits.length === 0
              ? `<p class="card-desc">등록된 교사 심방기록이 없습니다.</p>`
              : `<div class="item-list">${myVisits
                  .slice(0, 5)
                  .map((v) => {
                    const vPhotos = getPhotoPaths(v);
                    return `<div class="list-row">
                      <div class="meta-line"><span class="badge ${v.visit_type === 'retreat' ? 'badge-pinned' : ''}" style="margin-right:4px;">${v.visit_type === 'retreat' ? '수련회' : '심방'}</span>${v.visit_date} · 작성자: ${escapeHtml(getMemberName(v.author_member_id))}${vPhotos.length > 0 ? ` · <span class="badge">사진 ${vPhotos.length}장</span>` : ''}</div>
                      ${v.content ? renderPostContentHtml(v.content) : ''}
                      ${renderPhotoGalleryHtml(vPhotos, `${m.display_name}T 심방 사진`, `staff_visit_${v.visit_date || 'photo'}`)}
                    </div>`;
                  })
                  .join('')}</div>${myVisits.length > 5 ? `<p class="meta-line" style="margin-top:6px;">최근 5건 표시 / 전체 ${myVisits.length}건</p>` : ''}`
          }
        </section>
      `
          : ''
      }
    `;

    hydratePrivateImages(container);
    bindGalleryDownloads(container);
    bindTimetableSection(container, {
      table: 'teacher_members',
      entityId: m.id,
      ownerLabel: `${m.display_name}T`,
      entries: m.timetable || [],
      onSaved: (next) => {
        m.timetable = next;
        renderDetail(m);
      },
    });

    container.querySelector('#btn-tm-back')?.addEventListener('click', () => {
      navigateBackToList('teachers');
    });
    container.querySelector('#btn-tm-edit')?.addEventListener('click', () => {
      openMemberModal(m, () => renderTeachersView(container, new URLSearchParams({ id: m.id })));
    });
    container.querySelector('#btn-tm-reset-pin')?.addEventListener('click', async (e) => {
      if (!window.confirm(`${m.display_name}T의 로그인 비밀번호(PIN)를 초기값 '0000'으로 초기화할까요?`)) return;
      const btn = e.currentTarget;
      btn.disabled = true;
      try {
        await resetMemberPin(m.id);
        showToast(`${m.display_name}T 비밀번호가 0000으로 초기화되었습니다.`, 'success');
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        btn.disabled = false;
      }
    });
    container.querySelector('#btn-tm-del')?.addEventListener('click', async () => {
      if (m.id === state.activeMember?.id) {
        showToast('현재 로그인한 본인 계정은 삭제할 수 없습니다.', 'error');
        return;
      }
      if (
        !window.confirm(
          `[1차 경고] ${m.display_name}T 정보를 삭제할까요?\n\n교사를 삭제하면 연결된 출석부·회비·지각비/벌금·교사 심방·묵상릴레이 기록이 모두 영구 삭제됩니다.`,
        )
      ) {
        return;
      }
      if (
        !window.confirm(
          `[최종 확인] 정말로 ${m.display_name}T 및 연관 기록을 영구 삭제하시겠습니까?`,
        )
      ) {
        return;
      }
      try {
        await deleteMember(m.id);
        showToast('교사 정보가 삭제되었습니다.', 'info');
        navigateTo('teachers', null, { kind: 'tab' });
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelector('#btn-save-priv')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const val = container.querySelector('#priv-note-input').value.trim();
      btn.disabled = true;
      btn.textContent = '저장 중...';
      try {
        await saveMemberPrivateNote(m.id, val);
        privateNotesMap.set(m.id, { member_id: m.id, special_note: val });
        showToast('교사 특이사항이 저장되었습니다.', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = '특이사항 저장';
      }
    });

    const attSection = container.querySelector('#tm-att-summary-section');
    if (attSection && isAdmin()) {
      const statDayMeta = [
        { key: 'wed', label: '수' },
        { key: 'thu', label: '목' },
        { key: 'sat', label: '토' },
        { key: 'sun', label: '일' },
      ];
      const colMeta = [
        { key: 'wed_status', day: 'wed', header: '수요' },
        { key: 'thu_status', day: 'thu', header: '목요' },
        { key: 'sat_prayer_status', day: 'sat', header: '토요기도' },
        { key: 'sat_fellowship_status', day: 'sat', header: '토요교제' },
        { key: 'sun_am_status', day: 'sun', header: '주일오전' },
        { key: 'sun_pm_status', day: 'sun', header: '주일오후' },
      ];
      const dayByKey = Object.fromEntries(colMeta.map((c) => [c.key, c.day]));
      const selectedDays = new Set(['wed', 'thu', 'sat', 'sun']);
      const rows = [...(attByMember.get(m.id) || [])].sort((a, b) =>
        b.week_sunday.localeCompare(a.week_sunday),
      );
      const sym = (v) =>
        v === 'present' ? '<span class="sym-o">O</span>'
        : v === 'late' ? '<span class="sym-tri">△</span>'
        : v === 'absent' ? '<span class="sym-x">X</span>'
        : v === 'no_meeting' ? '<span class="sym-nm">-</span>' : '';
      const lpSym = (r) => {
        const st = r.lesson_plan_status || (r.lesson_plan_done === true ? 'written' : r.lesson_plan_done === false ? 'missing' : '');
        const memo = r.lesson_plan_memo ? ` - ${escapeHtml(r.lesson_plan_memo)}` : '';
        if (st === 'written') return `<span class="sym-o" title="작성(O)${memo}">O</span>`;
        if (st === 'excused') return `<span class="sym-tri" title="사유 미작성(O)${memo}">O</span>`;
        if (st === 'no_lesson') return `<span class="sym-nm" title="공과 미운영(O)${memo}">O</span>`;
        if (st === 'missing') return `<span class="sym-x" title="미작성(X)${memo}">X</span>`;
        return '';
      };

      const drawAttSummary = () => {
        const activeSessions = STAFF_SESSIONS.filter((s) => selectedDays.has(dayByKey[s.key]));
        const visibleCols = colMeta.filter((c) => selectedDays.has(c.day));
        const filteredStat = computeEntityAttendanceStats(rows, activeSessions, 'staff');
        attSection.innerHTML = `
          <div class="card-header">
            <div class="row-gap">${adminBadgeHtml()}<h3 class="card-title">교사 출석부 표 · 통계</h3></div>
            <button type="button" class="btn btn-secondary btn-sm" id="link-tm-att">교사 출석부 바로가기</button>
          </div>
          <div class="toolbar" style="margin-bottom:8px;">
            <span style="font-size:0.82rem;font-weight:700;">요일 선택</span>
            <div class="row-gap" style="flex-wrap:wrap;">
              ${statDayMeta.map(
                (d) =>
                  `<label class="tt-day-chk">
                     <input type="checkbox" data-tm-stat-day="${d.key}" ${selectedDays.has(d.key) ? 'checked' : ''}>
                     <span>${d.label}</span>
                   </label>`,
              ).join('')}
              <details class="help-fold help-block-wrap" style="width:auto;margin:0;">
                <summary>?</summary>
                <div class="help-fold-body">목요 참빛모임을 다른 요일(월·화·금)에 진행한 주간도 <strong>'목'</strong> 통계에 포함됩니다.</div>
              </details>
            </div>
          </div>
          <dl class="kv-grid">
            <dt>출석</dt><dd>${fmtStat(filteredStat.overall.present)}</dd>
            <dt>출석+지각</dt><dd>${fmtStat(filteredStat.overall.presentOrLate)}</dd>
            <dt>지각 / 결석</dt><dd>지각 ${fmtStat(filteredStat.overall.late)} / 결석 ${fmtStat(filteredStat.overall.absent)}</dd>
            <dt>분반지도안</dt><dd>${fmtStat(filteredStat.extras.lessonPlan)}</dd>
          </dl>
          ${
            rows.length === 0
              ? `<p class="meta-line" style="margin-top:8px;">아직 기록된 출석 내역이 없습니다.</p>`
              : `<div class="table-wrap" style="margin-top:10px;">
                   <table class="data-table matrix-table">
                     <thead><tr><th>주일</th>${visibleCols.map((c) => `<th>${c.header}</th>`).join('')}<th>지도안</th></tr></thead>
                     <tbody>
                       ${rows.slice(0, 12).map((r) => `
                         <tr>
                           <td class="name-cell">${r.week_sunday}</td>
                           ${visibleCols.map((c) => `<td class="sym-cell">${sym(r[c.key])}</td>`).join('')}
                           <td class="sym-cell">${lpSym(r)}</td>
                         </tr>
                       `).join('')}
                     </tbody>
                   </table>
                 </div>
                 ${rows.length > 12 ? `<p class="meta-line" style="margin-top:6px;">최근 12주 표시 / 전체 ${rows.length}주</p>` : ''}`
          }
        `;

        attSection.querySelector('#link-tm-att')?.addEventListener('click', () => navigateTo('attendance', { mode: 'staff' }));
        attSection.querySelectorAll('[data-tm-stat-day]').forEach((chk) => {
          chk.addEventListener('change', () => {
            const dk = chk.dataset.tmStatDay;
            if (!chk.checked && selectedDays.size <= 1) {
              chk.checked = true;
              showToast('최소 1개 요일은 선택해야 합니다.', 'info');
              return;
            }
            if (chk.checked) selectedDays.add(dk);
            else selectedDays.delete(dk);
            drawAttSummary();
          });
        });
      };
      drawAttSummary();
    }

    container.querySelector('#link-tm-visit')?.addEventListener('click', () => navigateTo('visitation', { mode: 'staff', member: m.id }));
  };

  render();
}

export function openMemberOrderModal(onSaved) {
  const ordered = [...state.members];
  const modal = openModal(
    '교사 명단 순서 변경 (임원 전용)',
    `
      <p class="card-desc" style="margin-bottom:8px;">변경한 순서는 <strong>교사 탭</strong>과 <strong>교사 출석부</strong>·통계·회비·벌금 표에 모두 공통 적용됩니다.</p>
      <div class="item-list" id="member-order-list" style="max-height:55vh;overflow-y:auto;"></div>
      <div class="row-gap" style="margin-top:12px;justify-content:flex-end;">
        <button type="button" class="btn btn-secondary btn-sm" data-modal-close>취소</button>
        <button type="button" class="btn btn-sm" id="btn-save-member-order">순서 저장</button>
      </div>
    `,
  );

  const listEl = modal.querySelector('#member-order-list');
  const drawList = () => {
    if (!listEl) return;
    listEl.innerHTML = ordered
      .map(
        (m, idx) => `
          <div class="list-row row-between" style="padding:7px 9px;">
            <div class="row-gap">
              <span class="badge">${idx + 1}</span>
              <strong>${escapeHtml(m.display_name)}T</strong>
              ${m.position ? `<span class="meta-line">${escapeHtml(m.position)}</span>` : ''}
              ${m.class_name ? `<span class="meta-line">${escapeHtml(m.class_name)}</span>` : ''}
            </div>
            <div class="row-gap">
              <button type="button" class="btn btn-secondary btn-xs" data-m-move="up" data-m-idx="${idx}" ${idx === 0 ? 'disabled' : ''}>▲</button>
              <button type="button" class="btn btn-secondary btn-xs" data-m-move="down" data-m-idx="${idx}" ${idx === ordered.length - 1 ? 'disabled' : ''}>▼</button>
            </div>
          </div>
        `,
      )
      .join('');

    listEl.querySelectorAll('[data-m-move]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.mIdx);
        const targetIdx = btn.dataset.mMove === 'up' ? idx - 1 : idx + 1;
        if (targetIdx < 0 || targetIdx >= ordered.length) return;
        [ordered[idx], ordered[targetIdx]] = [ordered[targetIdx], ordered[idx]];
        drawList();
      });
    });
  };
  drawList();

  modal.querySelector('#btn-save-member-order')?.addEventListener('click', async (e) => {
    const saveBtn = e.currentTarget;
    saveBtn.disabled = true;
    saveBtn.textContent = '저장 중...';
    try {
      const updates = ordered.map((m, i) => ({ id: m.id, sort_order: (i + 1) * 10 }));
      await saveMemberOrders(updates);
      closeModal();
      showToast('교사 명단 순서가 저장되었습니다.', 'success');
      if (typeof onSaved === 'function') await onSaved();
    } catch (err) {
      showToast(err.message || '순서 저장 실패', 'error');
      saveBtn.disabled = false;
      saveBtn.textContent = '순서 저장';
    }
  });
}

function openMemberModal(existing, onSaved) {
  const modal = openModal(
    existing ? `교사 정보 수정 - ${existing.display_name}T` : '교사 추가 (임원 전용)',
    `
      <form id="member-form">
        <div class="form-grid-2">
          <div class="field"><label>이름 (필수)</label><input name="display_name" required value="${escapeHtml(existing?.display_name || '')}"></div>
          <div class="field"><label>성별</label>
            <select name="gender">
              <option value="">선택안함</option>
              <option value="형제" ${existing?.gender === '형제' ? 'selected' : ''}>형제</option>
              <option value="자매" ${existing?.gender === '자매' ? 'selected' : ''}>자매</option>
            </select>
          </div>
          <div class="field"><label>직책</label><input name="position" placeholder="예: 담임, 보조, 부장" value="${escapeHtml(existing?.position || '')}"></div>
          <div class="field"><label>분반</label><input name="class_name" value="${escapeHtml(existing?.class_name || '')}"></div>
          <div class="field"><label>팀</label><input name="team_name" value="${escapeHtml(existing?.team_name || '')}"></div>
          <div class="field"><label>전화번호</label><input name="phone" value="${escapeHtml(existing?.phone || '')}"></div>
          <div class="field"><label>생년월일</label><input name="birth_date" type="date" value="${escapeHtml(existing?.birth_date || '')}"></div>
          <div class="field"><label>구원생일</label><input name="salvation_date" value="${escapeHtml(existing?.salvation_date || '')}"></div>
          <div class="field"><label>구역</label><input name="district" value="${escapeHtml(existing?.district || '')}"></div>
          <div class="field"><label>청년회 부서</label><input name="youth_dept" value="${escapeHtml(existing?.youth_dept || '')}"></div>
          <div class="field"><label>겸직봉사</label><input name="extra_service" value="${escapeHtml(existing?.extra_service || '')}"></div>
          <div class="field"><label>직장인/비직장인</label>
            <select name="employment_status">
              <option value="비직장인" ${existing?.employment_status !== '직장인' ? 'selected' : ''}>비직장인 (회비 3,000원)</option>
              <option value="직장인" ${existing?.employment_status === '직장인' ? 'selected' : ''}>직장인 (회비 5,000원)</option>
            </select>
          </div>
          <div class="field"><label>MBTI</label><input name="mbti" value="${escapeHtml(existing?.mbti || '')}"></div>
          ${
            isAdmin()
              ? `<div class="field"><label>권한 구분 ${adminBadgeHtml('임원')}</label>
                   <select name="role_hint">
                     <option value="teacher" ${existing?.role_hint !== 'admin' ? 'selected' : ''}>일반 교사</option>
                     <option value="admin" ${existing?.role_hint === 'admin' ? 'selected' : ''}>임원 교사</option>
                   </select>
                 </div>`
              : ''
          }
        </div>
        <div class="field"><label>좋아하는 것</label><input name="likes" value="${escapeHtml(existing?.likes || '')}"></div>
        <div class="field"><label>싫어하는 것</label><input name="dislikes" value="${escapeHtml(existing?.dislikes || '')}"></div>
        <div class="field"><label>자기소개</label><textarea name="bio" rows="3">${escapeHtml(existing?.bio || '')}</textarea></div>
        <div class="field">
          <label>사진 변경/등록</label>
          <input name="photo" type="file" accept="image/*">
          ${
            existing?.photo_path
              ? `<label style="margin-top:6px;font-weight:500;">
                   <input type="checkbox" name="remove_photo" style="width:auto;min-height:auto;">
                   현재 사진 삭제
                 </label>`
              : ''
          }
        </div>
        <button type="submit" class="btn btn-block" id="tm-submit">저장</button>
      </form>
    `,
  );

  modal.querySelector('#member-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const btn = modal.querySelector('#tm-submit');
    btn.disabled = true;
    btn.textContent = '저장 중...';
    try {
      const removePhoto = fd.get('remove_photo') === 'on';
      let photo_path = removePhoto ? '' : (existing?.photo_path || '');
      const photoFile = fd.get('photo');
      if (photoFile && photoFile.size > 0) {
        photo_path = await uploadPrivateImage('members', photoFile);
      }
      const payload = {
        display_name: String(fd.get('display_name') || '').trim(),
        gender: String(fd.get('gender') || ''),
        position: String(fd.get('position') || '').trim(),
        class_name: String(fd.get('class_name') || '').trim(),
        team_name: String(fd.get('team_name') || '').trim(),
        phone: String(fd.get('phone') || '').trim(),
        birth_date: String(fd.get('birth_date') || '') || null,
        salvation_date: String(fd.get('salvation_date') || '').trim(),
        district: String(fd.get('district') || '').trim(),
        youth_dept: String(fd.get('youth_dept') || '').trim(),
        extra_service: String(fd.get('extra_service') || '').trim(),
        employment_status: String(fd.get('employment_status') || '비직장인'),
        mbti: String(fd.get('mbti') || '').trim().toUpperCase(),
        likes: String(fd.get('likes') || '').trim(),
        dislikes: String(fd.get('dislikes') || '').trim(),
        bio: String(fd.get('bio') || '').trim(),
        photo_path,
      };
      if (isAdmin() && fd.has('role_hint')) {
        const nextRole = fd.get('role_hint') === 'admin' ? 'admin' : 'teacher';
        if (
          existing?.id === state.activeMember?.id &&
          existing?.role_hint === 'admin' &&
          nextRole !== 'admin'
        ) {
          if (!window.confirm('본인의 임원 권한을 해제하면 다음 접속 시 일반 교사로 전환됩니다. 계속할까요?')) {
            btn.disabled = false;
            btn.textContent = '저장';
            return;
          }
        }
        payload.role_hint = nextRole;
      }
      await upsertMember(payload, existing?.id || null);
      closeModal();
      showToast('교사 정보가 저장되었습니다.', 'success');
      onSaved();
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
      btn.textContent = '저장';
    }
  });
}
