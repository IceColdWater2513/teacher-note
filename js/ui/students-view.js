import { state, getMemberName } from '../core/state.js';
import { navigateBackToList, navigateTo } from '../core/router.js';
import { formatKstDateTime, getTodayStr } from '../core/date-utils.js';
import {
  STUDENT_SESSIONS,
  computeBibleStatsForStudent,
  computeEntityAttendanceStats,
  fmtStat,
} from '../core/stats-utils.js';
import {
  deleteStudent,
  listTable,
  loadAllBibleReading,
  loadAllStudentAttendance,
  loadGraduatedStudents,
  loadStudentById,
  restoreGraduatedStudent,
  upsertStudent,
} from '../services/db-service.js';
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

const GRADES = ['중1', '중2', '중3', '고1', '고2', '고3', '기타'];
const savedFilter = { search: '', classFilter: null, gradeFilter: 'ALL' };

export async function renderStudentsView(container, params) {
  container.innerHTML = `<div class="card"><p class="card-desc">학생 정보를 불러오는 중...</p></div>`;

  const [stuAttAll, bibleAll, visitations, evangelisms, prayers] = await Promise.all([
    loadAllStudentAttendance(),
    loadAllBibleReading(),
    listTable('teacher_student_visitations', 'visit_date', false),
    listTable('teacher_evangelism', 'event_date', false),
    listTable('teacher_student_prayers', 'created_at', false),
  ]);

  const activeYr = state.activeYear || 2027;
  const activeYrPrefix = `${activeYr}-`;

  const attByStudent = new Map();
  for (const r of stuAttAll) {
    if (!String(r.week_sunday || '').startsWith(activeYrPrefix)) continue;
    if (!attByStudent.has(r.student_id)) attByStudent.set(r.student_id, []);
    attByStudent.get(r.student_id).push(r);
  }
  const bibleByStudent = new Map();
  for (const r of bibleAll) {
    if (!String(r.read_date || '').startsWith(activeYrPrefix)) continue;
    if (!bibleByStudent.has(r.student_id)) bibleByStudent.set(r.student_id, []);
    bibleByStudent.get(r.student_id).push(r);
  }

  const myClass =
    state.activeMember?.class_name ||
    state.membersById.get(state.activeMember?.id)?.class_name ||
    '';

  let selectedId = params.get('id') || '';
  let search = savedFilter.search || '';
  let classFilter = params.get('class') || savedFilter.classFilter || myClass || 'ALL';
  let gradeFilter = savedFilter.gradeFilter || 'ALL';

  const today = getTodayStr();
  const yrStartStr = `${activeYr}-01-01`;
  const yrEndStr = `${activeYr}-12-31`;
  const clampedToday = today < yrStartStr ? yrStartStr : today > yrEndStr ? yrEndStr : today;
  const start2027 = new Date(yrStartStr + 'T00:00:00Z');
  const nowD = new Date(clampedToday + 'T00:00:00Z');
  const elapsedDays = Math.max(1, Math.floor((nowD - start2027) / 86400000) + 1);

  const render = () => {
    if (selectedId) {
      const st = state.studentsById.get(selectedId);
      if (st) {
        renderDetail(st);
        return;
      }
      selectedId = '';
    }

    const classes = [...new Set(state.students.map((s) => s.class_name).filter(Boolean))].sort((a, b) => {
      if (a === myClass) return -1;
      if (b === myClass) return 1;
      return a.localeCompare(b, 'ko');
    });

    container.innerHTML = `
      <section class="card">
        <div class="card-header">
          <h2 class="card-title">학생 명단 (<span id="st-count">0</span>명)</h2>
          ${
            isAdmin()
              ? `<div class="row-gap">${adminBadgeHtml()}<button type="button" class="btn btn-secondary btn-sm" id="btn-grad-archive">졸업생 보관함</button><button type="button" class="btn btn-sm" id="btn-add-student">학생 추가</button></div>`
              : ''
          }
        </div>

        <div class="toolbar">
          <input id="st-search" type="search" placeholder="이름, 분반, 학교, 부모님, 연락처 검색" value="${escapeHtml(search)}" style="flex:1;min-width:170px;">
          <select id="st-class">
            <option value="ALL">전체 분반</option>
            ${classes.map((c) => `<option value="${escapeHtml(c)}" ${classFilter === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
          </select>
          <select id="st-grade">
            <option value="ALL">전체 학년</option>
            ${GRADES.map((g) => `<option value="${g}" ${gradeFilter === g ? 'selected' : ''}>${g}</option>`).join('')}
          </select>
        </div>

        <div class="item-list" id="st-list"></div>
      </section>
    `;

    container.querySelector('#st-search')?.addEventListener('input', (e) => {
      search = e.target.value;
      savedFilter.search = search;
      renderList();
    });
    container.querySelector('#st-class')?.addEventListener('change', (e) => {
      classFilter = e.target.value;
      savedFilter.classFilter = classFilter;
      renderList();
    });
    container.querySelector('#st-grade')?.addEventListener('change', (e) => {
      gradeFilter = e.target.value;
      savedFilter.gradeFilter = gradeFilter;
      renderList();
    });
    container.querySelector('#btn-add-student')?.addEventListener('click', () => {
      openStudentModal(null, () => renderStudentsView(container, new URLSearchParams()));
    });
    container.querySelector('#btn-grad-archive')?.addEventListener('click', async () => {
      try {
        const grads = await loadGraduatedStudents();
        const modal = openModal(
          `졸업생 보관함 (${grads.length}명 · 임원 전용)`,
          grads.length === 0
            ? `<p class="card-desc">졸업 보관 처리된 학생이 없습니다.</p>`
            : `<p class="card-desc" style="margin-bottom:8px;">새 학년 전환 시 졸업 처리된 학생 목록입니다. 과거 심방·출석 기록을 열람하거나 필요 시 재학 명단으로 복구할 수 있습니다.</p>
               <div class="item-list">
                 ${grads
                   .map(
                     (g) => `
                   <div class="list-row row-between">
                     <div>
                       <strong>${escapeHtml(g.name)}</strong>
                       <span class="badge" style="margin-left:4px;">${g.graduated_year ? `${g.graduated_year}년 졸업` : '졸업/비활성'}</span>
                       <span class="badge">${escapeHtml(g.class_name || '-')}</span>
                       <div class="meta-line">${g.phone ? escapeHtml(g.phone) : '연락처 미등록'}${g.parents ? ` · 부모님: ${escapeHtml(g.parents)}` : ''}</div>
                     </div>
                     <div class="row-gap">
                       <button type="button" class="btn btn-secondary btn-xs" data-grad-view="${g.id}">기록 보기</button>
                       <button type="button" class="btn btn-xs" data-grad-restore="${g.id}" data-grad-name="${escapeHtml(g.name)}">재학 복구</button>
                     </div>
                   </div>
                 `,
                   )
                   .join('')}
               </div>`,
        );
        const gradMap = new Map(grads.map((g) => [g.id, g]));
        modal.querySelectorAll('[data-grad-view]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const g = gradMap.get(btn.dataset.gradView);
            if (!g) return;
            closeModal();
            renderDetail(g);
          });
        });
        modal.querySelectorAll('[data-grad-restore]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const gname = btn.dataset.gradName || '학생';
            if (!window.confirm(`${gname} 학생을 재학 명단으로 복구할까요?`)) return;
            btn.disabled = true;
            try {
              await restoreGraduatedStudent(btn.dataset.gradRestore);
              closeModal();
              showToast(`${gname} 학생이 재학 명단으로 복구되었습니다.`, 'success');
              renderStudentsView(container, new URLSearchParams());
            } catch (err) {
              showToast(err.message, 'error');
              btn.disabled = false;
            }
          });
        });
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    renderList();
  };

  const renderList = () => {
    const q = search.trim().toLowerCase();
    const list = state.students.filter((st) => {
      if (classFilter !== 'ALL' && st.class_name !== classFilter) return false;
      if (gradeFilter !== 'ALL' && st.grade !== gradeFilter) return false;
      if (q) {
        const hay = `${st.name} ${st.class_name} ${st.team_name} ${st.school} ${st.parents} ${st.district || ''} ${st.phone}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const countEl = container.querySelector('#st-count');
    if (countEl) countEl.textContent = String(list.length);
    const listEl = container.querySelector('#st-list');
    if (!listEl) return;

    listEl.innerHTML = list
      .map((st) => {
        const attStat = computeEntityAttendanceStats(
          attByStudent.get(st.id) || [],
          STUDENT_SESSIONS,
          'student',
        );
        return `
          <div class="list-row list-row-clickable person-row" data-open-student="${st.id}">
            <div class="person-row-main">
              ${renderPhotoBox(st.photo_path, st.name, 'photo-thumb')}
              <div class="person-row-info">
                <div class="row-gap">
                  <strong>${escapeHtml(st.name)}</strong>
                  ${st.gender ? `<span class="badge">${escapeHtml(st.gender)}</span>` : ''}
                  <span class="badge">${escapeHtml(st.grade)} · ${escapeHtml(st.class_name)}</span>
                  ${st.team_name ? `<span class="badge">${escapeHtml(st.team_name)}</span>` : ''}
                  ${attStat.hasAbsentWarning ? `<span class="badge badge-danger">경고(${attStat.fullAbsentStreak}주 연속 결석)</span>` : ''}
                </div>
                <div class="meta-line">
                  ${st.phone ? `연락처: ${escapeHtml(st.phone)}` : '연락처 미등록'}
                  ${st.parents ? ` · 부모님: ${escapeHtml(st.parents)}` : ''}
                </div>
              </div>
            </div>
            <span class="meta-line person-row-action">상세보기</span>
          </div>
        `;
      })
      .join('');

    hydratePrivateImages(listEl);

    listEl.querySelectorAll('[data-open-student]').forEach((row) => {
      row.addEventListener('click', () => {
        navigateTo('students', { id: row.dataset.openStudent }, { kind: 'detail' });
      });
    });
  };

  const renderDetail = (st) => {
    const attStat = computeEntityAttendanceStats(
      attByStudent.get(st.id) || [],
      STUDENT_SESSIONS,
      'student',
    );
    const bibleStat = computeBibleStatsForStudent(bibleByStudent.get(st.id) || [], elapsedDays);
    const stVisits = visitations.filter((v) =>
      Array.isArray(v.student_ids) && v.student_ids.length > 0
        ? v.student_ids.includes(st.id)
        : v.student_id === st.id,
    );
    const stEvang = evangelisms.filter((e) => e.evangelizer_student_id === st.id);
    const stPrayers = prayers.filter((p) => p.student_id === st.id);

    container.innerHTML = `
      <div class="toolbar">
        <button type="button" class="btn btn-secondary btn-sm" id="btn-st-back">목록으로</button>
        <button type="button" class="btn btn-sm" id="btn-st-edit">정보 수정</button>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-tt-add">시간표 추가</button>
        ${!st.is_active && isAdmin() ? `<button type="button" class="btn btn-secondary btn-sm" id="btn-st-restore">재학 복구 ${adminBadgeHtml('임원')}</button>` : ''}
        ${isAdmin() ? `<button type="button" class="btn btn-danger btn-sm" id="btn-st-del">삭제 ${adminBadgeHtml('임원')}</button>` : ''}
      </div>

      <section class="card card-strong">
        <div class="row-gap" style="align-items:flex-start;">
          ${renderPhotoBox(st.photo_path, st.name, 'photo-large')}
          <div style="flex:1;">
            <div class="row-gap">
              <h2 class="card-title" style="font-size:1.15rem;">${escapeHtml(st.name)}</h2>
              ${!st.is_active ? `<span class="badge badge-warning">${st.graduated_year ? `${st.graduated_year}년 졸업` : '졸업/보관'}</span>` : ''}
              ${st.gender ? `<span class="badge">${escapeHtml(st.gender)}</span>` : ''}
              <span class="badge">${escapeHtml(st.grade)} · ${escapeHtml(st.class_name)}</span>
              ${st.team_name ? `<span class="badge">${escapeHtml(st.team_name)}</span>` : ''}
              ${attStat.hasAbsentWarning ? `<span class="badge badge-danger">경고(${attStat.fullAbsentStreak}주 연속 결석)</span>` : ''}
            </div>
            <div class="meta-line" style="margin-top:8px;">
              담당 교사: ${escapeHtml(getMemberName(st.assigned_member_id, '-'))}
            </div>
          </div>
        </div>

        <dl class="kv-grid" style="margin-top:12px;">
          <dt>전화번호</dt><dd>${renderPhoneActionsHtml(st.phone)}</dd>
          <dt>생년월일</dt><dd>${escapeHtml(st.birth_date || '-')}</dd>
          <dt>구원생일</dt><dd>${escapeHtml(st.salvation_date || '-')}</dd>
          <dt>부모님</dt><dd>${escapeHtml(st.parents || '-')}</dd>
          <dt>구역</dt><dd>${escapeHtml(st.district || '-')}</dd>
          <dt>학교</dt><dd>${escapeHtml(st.school || '-')}</dd>
          <dt>MBTI</dt><dd>${escapeHtml(st.mbti || '-')}</dd>
          <dt>좋아하는 것</dt><dd>${escapeHtml(st.likes || '-')}</dd>
          <dt>싫어하는 것</dt><dd>${escapeHtml(st.dislikes || '-')}</dd>
          <dt>특이사항</dt><dd style="white-space:pre-wrap;">${escapeHtml(st.special_note || '-')}</dd>
        </dl>
      </section>

      ${renderTimetableSectionHtml(st.timetable, st.name)}

      <section class="card">
        <div class="card-header">
          <h3 class="card-title">출석부 · 성경읽기표 통계</h3>
          <div class="row-gap">
            <button type="button" class="btn btn-secondary btn-sm" id="link-st-att">출석부 바로가기</button>
            <button type="button" class="btn btn-secondary btn-sm" id="link-st-bible">성경읽기표 바로가기</button>
          </div>
        </div>
        <dl class="kv-grid">
          <dt>출석</dt><dd>${fmtStat(attStat.overall.present)}</dd>
          <dt>출석+지각</dt><dd>${fmtStat(attStat.overall.presentOrLate)}</dd>
          <dt>지각 / 결석</dt><dd>지각 ${fmtStat(attStat.overall.late)} / 결석 ${fmtStat(attStat.overall.absent)}</dd>
          <dt>참빛 / 헌금 / 암송</dt><dd>참빛(작성) ${fmtStat(attStat.extras.chambitWritten)} · 헌금 ${fmtStat(attStat.extras.offering)} · 암송 ${fmtStat(attStat.extras.memoryVerse)}</dd>
          <dt>성경읽기표</dt><dd>누적 ${bibleStat.totalRead}일 · 연속 ${bibleStat.streak}일 · 읽기율 ${bibleStat.pct}%</dd>
        </dl>
        ${(() => {
          const rows = [...(attByStudent.get(st.id) || [])].sort((a, b) =>
            b.week_sunday.localeCompare(a.week_sunday),
          );
          if (rows.length === 0) return '';
          const sym = (v) =>
            v === 'present' ? '<span class="sym-o">O</span>'
            : v === 'late' ? '<span class="sym-tri">△</span>'
            : v === 'absent' ? '<span class="sym-x">X</span>'
            : v === 'no_meeting' ? '<span class="sym-nm">-</span>' : '';
          const chSym = (v) =>
            v === 'written' ? '<span class="sym-o">O</span>'
            : v === 'brought' ? '<span class="sym-tri">△</span>'
            : v === 'none' ? '<span class="sym-x">X</span>' : '';
          const bSym = (v) =>
            v === true ? '<span class="sym-o">O</span>' : v === false ? '<span class="sym-x">X</span>' : '';
          return `
            <div class="table-wrap" style="margin-top:10px;">
              <table class="data-table matrix-table">
                <thead><tr><th>주일</th><th>토요교제</th><th>공과</th><th>묵상교제</th><th>참빛</th><th>헌금</th><th>암송</th></tr></thead>
                <tbody>
                  ${rows.slice(0, 12).map((r) => `
                    <tr>
                      <td>${r.week_sunday}</td>
                      <td class="sym-cell">${sym(r.sat_status)}</td>
                      <td class="sym-cell">${sym(r.sun_am_status)}</td>
                      <td class="sym-cell">${sym(r.sun_pm_status)}</td>
                      <td class="sym-cell">${chSym(r.chambit)}</td>
                      <td class="sym-cell">${bSym(r.offering)}</td>
                      <td class="sym-cell">${bSym(r.memory_verse)}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
            ${rows.length > 12 ? `<p class="meta-line" style="margin-top:6px;">※ 최근 12주만 요약 표시됩니다. (전체 ${rows.length}주는 출석부 바로가기에서 확인)</p>` : ''}
          `;
        })()}
      </section>

      <section class="card">
        <div class="card-header">
          <h3 class="card-title">심방기록 (${stVisits.length})</h3>
          <button type="button" class="btn btn-secondary btn-sm" id="link-st-visit">심방 탭 바로가기</button>
        </div>
        ${
          stVisits.length === 0
            ? `<p class="card-desc">등록된 심방기록이 없습니다.</p>`
            : `<div class="item-list">${stVisits
                .slice(0, 5)
                .map((v) => {
                  const vPhotos = getPhotoPaths(v);
                  return `<div class="list-row">
                    <div class="meta-line"><span class="badge ${v.visit_type === 'retreat' ? 'badge-pinned' : ''}" style="margin-right:4px;">${v.visit_type === 'retreat' ? '수련회' : '심방'}</span>${v.visit_date} · 작성자: ${escapeHtml(getMemberName(v.author_member_id))}${vPhotos.length > 0 ? ` · <span class="badge">사진 ${vPhotos.length}장</span>` : ''}</div>
                    ${v.content ? renderPostContentHtml(v.content) : ''}
                    ${renderPhotoGalleryHtml(vPhotos, `${st.name} 심방 사진`, `visit_${v.visit_date || 'photo'}`)}
                  </div>`;
                })
                .join('')}</div>${stVisits.length > 5 ? `<p class="meta-line" style="margin-top:6px;">※ 최근 5건만 표시됩니다. (전체 ${stVisits.length}건은 심방 탭 바로가기에서 확인)</p>` : ''}`
        }
      </section>

      <section class="card">
        <div class="card-header">
          <h3 class="card-title">전도기록 (${stEvang.length})</h3>
          <button type="button" class="btn btn-secondary btn-sm" id="link-st-evang">전도 탭 바로가기</button>
        </div>
        ${
          stEvang.length === 0
            ? `<p class="card-desc">등록된 전도기록이 없습니다.</p>`
            : `<div class="item-list">${stEvang
                .slice(0, 5)
                .map((e) => {
                  const ePhotos = getPhotoPaths(e);
                  return `<div class="list-row">
                    <div class="meta-line">${e.event_date} · 대상자: ${escapeHtml(e.target_name || '-')} (${escapeHtml(e.target_grade || '-')}) · 작성자: ${escapeHtml(getMemberName(e.author_member_id))}${ePhotos.length > 0 ? ` · <span class="badge">사진 ${ePhotos.length}장</span>` : ''}</div>
                    ${e.content ? renderPostContentHtml(e.content) : ''}
                    ${renderPhotoGalleryHtml(ePhotos, `${e.target_name || '전도'} 사진`, `evang_${e.event_date || 'photo'}`)}
                  </div>`;
                })
                .join('')}</div>${stEvang.length > 5 ? `<p class="meta-line" style="margin-top:6px;">※ 최근 5건만 표시됩니다. (전체 ${stEvang.length}건은 전도 탭 바로가기에서 확인)</p>` : ''}`
        }
      </section>

      <section class="card">
        <div class="card-header">
          <h3 class="card-title">기도제목 (${stPrayers.length})</h3>
          <button type="button" class="btn btn-secondary btn-sm" id="link-st-prayer">기도 탭 바로가기</button>
        </div>
        ${
          stPrayers.length === 0
            ? `<p class="card-desc">등록된 기도제목이 없습니다.</p>`
            : `<div class="item-list">${stPrayers
                .slice(0, 5)
                .map(
                  (p) => `<div class="list-row"><div class="meta-line">${formatKstDateTime(p.created_at, 'date')} · 작성자: ${escapeHtml(getMemberName(p.author_member_id))}</div>${renderPostContentHtml(p.content)}</div>`,
                )
                .join('')}</div>${stPrayers.length > 5 ? `<p class="meta-line" style="margin-top:6px;">※ 최근 5건만 표시됩니다. (전체 ${stPrayers.length}건은 기도 탭 바로가기에서 확인)</p>` : ''}`
        }
      </section>
    `;

    hydratePrivateImages(container);
    bindGalleryDownloads(container);
    bindTimetableSection(container, {
      table: 'teacher_students',
      entityId: st.id,
      ownerLabel: st.name,
      entries: st.timetable || [],
      onSaved: (next) => {
        st.timetable = next;
        renderDetail(st);
      },
    });

    container.querySelector('#btn-st-back')?.addEventListener('click', () => {
      navigateBackToList('students');
    });
    container.querySelector('#btn-st-edit')?.addEventListener('click', () => {
      openStudentModal(st, async () => {
        if (!st.is_active) {
          const updated = await loadStudentById(st.id).catch(() => null);
          if (updated) {
            renderDetail(updated);
            return;
          }
        }
        renderStudentsView(container, new URLSearchParams({ id: st.id }));
      });
    });
    container.querySelector('#btn-st-restore')?.addEventListener('click', async (e) => {
      if (!window.confirm(`${st.name} 학생을 재학 명단으로 복구할까요?`)) return;
      const btn = e.currentTarget;
      btn.disabled = true;
      try {
        await restoreGraduatedStudent(st.id);
        showToast(`${st.name} 학생이 재학 명단으로 복구되었습니다.`, 'success');
        navigateTo('students', { id: st.id }, { kind: 'detail' });
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
      }
    });
    container.querySelector('#btn-st-del')?.addEventListener('click', async () => {
      if (!window.confirm(`${st.name} 학생을 삭제할까요? 연결된 출석/심방 기록도 함께 삭제됩니다.`)) return;
      try {
        await deleteStudent(st.id);
        showToast('학생이 삭제되었습니다.', 'info');
        navigateBackToList('students');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelector('#link-st-att')?.addEventListener('click', () => navigateTo('attendance', { class: st.class_name }));
    container.querySelector('#link-st-bible')?.addEventListener('click', () => navigateTo('bible', { class: st.class_name, search: st.name }));
    container.querySelector('#link-st-visit')?.addEventListener('click', () => navigateTo('visitation', { student: st.id }));
    container.querySelector('#link-st-evang')?.addEventListener('click', () => navigateTo('evangelism', { student: st.id }));
    container.querySelector('#link-st-prayer')?.addEventListener('click', () => navigateTo('prayer', { student: st.id }));
  };

  render();
}

function openStudentModal(existing, onSaved) {
  const modal = openModal(
    existing ? `학생 정보 수정 - ${existing.name}` : '학생 추가 (임원 전용)',
    `
      <form id="student-form">
        <div class="form-grid-2">
          <div class="field"><label>이름 (필수)</label><input name="name" required value="${escapeHtml(existing?.name || '')}"></div>
          <div class="field"><label>성별</label>
            <select name="gender">
              <option value="">선택안함</option>
              <option value="형제" ${existing?.gender === '형제' ? 'selected' : ''}>형제</option>
              <option value="자매" ${existing?.gender === '자매' ? 'selected' : ''}>자매</option>
            </select>
          </div>
          <div class="field"><label>학년 (필수)</label>
            <select name="grade" required>
              ${GRADES.map((g) => `<option value="${g}" ${existing?.grade === g ? 'selected' : ''}>${g}</option>`).join('')}
            </select>
          </div>
          <div class="field"><label>분반 (필수)</label><input name="class_name" required value="${escapeHtml(existing?.class_name || '')}"></div>
          <div class="field"><label>팀</label><input name="team_name" value="${escapeHtml(existing?.team_name || '')}"></div>
          <div class="field"><label>담당 교사</label>
            <select name="assigned_member_id">
              <option value="">미지정</option>
              ${state.members.map((m) => `<option value="${m.id}" ${existing?.assigned_member_id === m.id ? 'selected' : ''}>${escapeHtml(m.display_name)}T (${escapeHtml(m.class_name || m.position || '-')})</option>`).join('')}
            </select>
          </div>
          <div class="field"><label>전화번호</label><input name="phone" value="${escapeHtml(existing?.phone || '')}"></div>
          <div class="field"><label>생년월일</label><input name="birth_date" type="date" value="${escapeHtml(existing?.birth_date || '')}"></div>
          <div class="field"><label>구원생일</label><input name="salvation_date" placeholder="예: 2024-07-15 또는 2024년 여름" value="${escapeHtml(existing?.salvation_date || '')}"></div>
          <div class="field"><label>부모님</label><input name="parents" value="${escapeHtml(existing?.parents || '')}"></div>
          <div class="field"><label>구역</label><input name="district" value="${escapeHtml(existing?.district || '')}"></div>
          <div class="field"><label>학교</label><input name="school" value="${escapeHtml(existing?.school || '')}"></div>
          <div class="field"><label>MBTI</label><input name="mbti" value="${escapeHtml(existing?.mbti || '')}"></div>
        </div>
        <div class="field"><label>좋아하는 것</label><input name="likes" value="${escapeHtml(existing?.likes || '')}"></div>
        <div class="field"><label>싫어하는 것</label><input name="dislikes" value="${escapeHtml(existing?.dislikes || '')}"></div>
        <div class="field"><label>특이사항</label><textarea name="special_note" rows="3">${escapeHtml(existing?.special_note || '')}</textarea></div>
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
        <button type="submit" class="btn btn-block" id="st-submit">저장</button>
      </form>
    `,
  );

  modal.querySelector('#student-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const btn = modal.querySelector('#st-submit');
    btn.disabled = true;
    btn.textContent = '저장 중...';
    try {
      const removePhoto = fd.get('remove_photo') === 'on';
      let photo_path = removePhoto ? '' : (existing?.photo_path || '');
      const photoFile = fd.get('photo');
      if (photoFile && photoFile.size > 0) {
        photo_path = await uploadPrivateImage('students', photoFile);
      }
      await upsertStudent(
        {
          name: String(fd.get('name') || '').trim(),
          gender: String(fd.get('gender') || ''),
          grade: String(fd.get('grade') || '기타'),
          class_name: String(fd.get('class_name') || '').trim(),
          team_name: String(fd.get('team_name') || '').trim(),
          assigned_member_id: String(fd.get('assigned_member_id') || '') || null,
          phone: String(fd.get('phone') || '').trim(),
          birth_date: String(fd.get('birth_date') || '') || null,
          salvation_date: String(fd.get('salvation_date') || '').trim(),
          parents: String(fd.get('parents') || '').trim(),
          district: String(fd.get('district') || '').trim(),
          school: String(fd.get('school') || '').trim(),
          mbti: String(fd.get('mbti') || '').trim().toUpperCase(),
          likes: String(fd.get('likes') || '').trim(),
          dislikes: String(fd.get('dislikes') || '').trim(),
          special_note: String(fd.get('special_note') || '').trim(),
          photo_path,
        },
        existing?.id || null,
      );
      closeModal();
      showToast('학생 정보가 저장되었습니다.', 'success');
      onSaved();
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
      btn.textContent = '저장';
    }
  });
}
