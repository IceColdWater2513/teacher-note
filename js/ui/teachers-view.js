import { state, getMemberName } from '../core/state.js';
import { navigateTo } from '../core/router.js';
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
  saveMemberPrivateNote,
  upsertMember,
} from '../services/db-service.js';
import { hydratePrivateImages, uploadPrivateImage } from '../services/media-service.js';
import {
  adminBadgeHtml,
  closeModal,
  escapeHtml,
  isAdmin,
  openModal,
  renderPhotoBox,
  showToast,
} from './components.js';

export async function renderTeachersView(container, params) {
  container.innerHTML = `<div class="card"><p class="card-desc">교사 정보를 불러오는 중...</p></div>`;

  const [privateNotesMap, staffAttAll, staffVisits] = await Promise.all([
    isAdmin() ? loadMemberPrivateNotes() : Promise.resolve(new Map()),
    isAdmin() ? loadAllStaffAttendance() : Promise.resolve([]),
    isAdmin() ? listTable('teacher_staff_visitations', 'visit_date', false) : Promise.resolve([]),
  ]);

  const attByMember = new Map();
  for (const r of staffAttAll) {
    if (!attByMember.has(r.member_id)) attByMember.set(r.member_id, []);
    attByMember.get(r.member_id).push(r);
  }

  let selectedId = params.get('id') || '';
  let search = '';
  let teamFilter = 'ALL';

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

    container.innerHTML = `
      <section class="card">
        <div class="card-header">
          <h2 class="card-title">교사 명단 (${list.length}명)</h2>
          ${
            isAdmin()
              ? `<div class="row-gap">${adminBadgeHtml()}<button type="button" class="btn btn-sm" id="btn-add-member">교사 추가</button></div>`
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

        <div class="item-list">
          ${list
            .map((m) => {
              const attStat = isAdmin()
                ? computeEntityAttendanceStats(attByMember.get(m.id) || [], STAFF_SESSIONS, 'staff')
                : null;
              return `
                <div class="list-row list-row-clickable row-between" data-open-member="${m.id}">
                  <div class="row-gap">
                    ${renderPhotoBox(m.photo_path, m.display_name, 'photo-thumb')}
                    <div>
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
                  <span class="meta-line">상세보기</span>
                </div>
              `;
            })
            .join('')}
        </div>
      </section>
    `;

    hydratePrivateImages(container);

    container.querySelector('#tm-search')?.addEventListener('input', (e) => {
      search = e.target.value;
      render();
      const el = container.querySelector('#tm-search');
      if (el) { el.focus(); el.setSelectionRange(search.length, search.length); }
    });
    container.querySelector('#tm-team')?.addEventListener('change', (e) => { teamFilter = e.target.value; render(); });
    container.querySelector('#btn-add-member')?.addEventListener('click', () => {
      openMemberModal(null, () => renderTeachersView(container, new URLSearchParams()));
    });
    container.querySelectorAll('[data-open-member]').forEach((row) => {
      row.addEventListener('click', () => {
        selectedId = row.dataset.openMember;
        render();
      });
    });
  };

  const renderDetail = (m) => {
    const privNote = isAdmin() ? privateNotesMap.get(m.id)?.special_note || '' : '';
    const attStat = isAdmin()
      ? computeEntityAttendanceStats(attByMember.get(m.id) || [], STAFF_SESSIONS, 'staff')
      : null;
    const myVisits = isAdmin() ? staffVisits.filter((v) => v.target_member_id === m.id) : [];

    container.innerHTML = `
      <div class="toolbar">
        <button type="button" class="btn btn-secondary btn-sm" id="btn-tm-back">목록으로</button>
        <button type="button" class="btn btn-sm" id="btn-tm-edit">정보 수정</button>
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
          <dt>전화번호</dt><dd>${escapeHtml(m.phone || '-')}</dd>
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

        <section class="card card-admin">
          <div class="card-header">
            <div class="row-gap">${adminBadgeHtml()}<h3 class="card-title">교사 출석부 표 · 통계</h3></div>
            <button type="button" class="btn btn-secondary btn-sm" id="link-tm-att">교사 출석부 바로가기</button>
          </div>
          <dl class="kv-grid">
            <dt>출석</dt><dd>${fmtStat(attStat.overall.present)}</dd>
            <dt>출석+지각</dt><dd>${fmtStat(attStat.overall.presentOrLate)}</dd>
            <dt>지각 / 결석</dt><dd>지각 ${fmtStat(attStat.overall.late)} / 결석 ${fmtStat(attStat.overall.absent)}</dd>
            <dt>분반지도안</dt><dd>${fmtStat(attStat.extras.lessonPlan)}</dd>
          </dl>
          ${(() => {
            const rows = [...(attByMember.get(m.id) || [])].sort((a, b) =>
              b.week_sunday.localeCompare(a.week_sunday),
            );
            if (rows.length === 0) return `<p class="meta-line" style="margin-top:8px;">아직 기록된 출석 내역이 없습니다.</p>`;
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
            return `
              <div class="table-wrap" style="margin-top:10px;">
                <table class="data-table matrix-table">
                  <thead><tr><th>주일</th><th>수요</th><th>목요</th><th>토요기도</th><th>토요교제</th><th>주일오전</th><th>주일오후</th><th>지도안</th></tr></thead>
                  <tbody>
                    ${rows.slice(0, 12).map((r) => `
                      <tr>
                        <td>${r.week_sunday}</td>
                        <td class="sym-cell">${sym(r.wed_status)}</td>
                        <td class="sym-cell">${sym(r.thu_status)}</td>
                        <td class="sym-cell">${sym(r.sat_prayer_status)}</td>
                        <td class="sym-cell">${sym(r.sat_fellowship_status)}</td>
                        <td class="sym-cell">${sym(r.sun_am_status)}</td>
                        <td class="sym-cell">${sym(r.sun_pm_status)}</td>
                        <td class="sym-cell">${lpSym(r)}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            `;
          })()}
        </section>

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
                  .map(
                    (v) => `<div class="list-row"><div class="meta-line">${v.visit_date} · 작성자: ${escapeHtml(getMemberName(v.author_member_id))}</div><p class="post-body">${escapeHtml(v.content)}</p></div>`,
                  )
                  .join('')}</div>`
          }
        </section>
      `
          : ''
      }
    `;

    hydratePrivateImages(container);

    container.querySelector('#btn-tm-back')?.addEventListener('click', () => {
      selectedId = '';
      render();
    });
    container.querySelector('#btn-tm-edit')?.addEventListener('click', () => {
      openMemberModal(m, () => renderTeachersView(container, new URLSearchParams({ id: m.id })));
    });
    container.querySelector('#btn-tm-del')?.addEventListener('click', async () => {
      if (!window.confirm(`${m.display_name}T 정보를 삭제할까요?`)) return;
      try {
        await deleteMember(m.id);
        showToast('삭제되었습니다.', 'info');
        selectedId = '';
        await renderTeachersView(container, new URLSearchParams());
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelector('#btn-save-priv')?.addEventListener('click', async () => {
      const val = container.querySelector('#priv-note-input').value.trim();
      try {
        await saveMemberPrivateNote(m.id, val);
        privateNotesMap.set(m.id, { member_id: m.id, special_note: val });
        showToast('교사 특이사항이 저장되었습니다.', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelector('#link-tm-att')?.addEventListener('click', () => navigateTo('attendance', { mode: 'staff' }));
    container.querySelector('#link-tm-visit')?.addEventListener('click', () => navigateTo('visitation', { mode: 'staff', member: m.id }));
  };

  render();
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
        </div>
        <div class="field"><label>좋아하는 것</label><input name="likes" value="${escapeHtml(existing?.likes || '')}"></div>
        <div class="field"><label>싫어하는 것</label><input name="dislikes" value="${escapeHtml(existing?.dislikes || '')}"></div>
        <div class="field"><label>자기소개</label><textarea name="bio" rows="3">${escapeHtml(existing?.bio || '')}</textarea></div>
        <div class="field"><label>사진 변경/등록</label><input name="photo" type="file" accept="image/*"></div>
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
      let photo_path = existing?.photo_path || '';
      const photoFile = fd.get('photo');
      if (photoFile && photoFile.size > 0) {
        photo_path = await uploadPrivateImage('members', photoFile);
      }
      await upsertMember(
        {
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
        },
        existing?.id || null,
      );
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
