import { state } from '../core/state.js';
import { navigateTo } from '../core/router.js';
import { formatKstDateTime } from '../core/date-utils.js';
import {
  executeYearRollover,
  hardDeleteMember,
  hardDeleteStudent,
  loadArchivedMembers,
  loadDirectories,
  loadGraduatedStudents,
  restoreArchivedMember,
  restoreGraduatedStudent,
  saveAppSettings,
} from '../services/db-service.js';
import {
  commitExcelImport,
  downloadBlankTemplate,
  exportDirectoryWorkbook,
  exportYearReportWorkbook,
  parseAndValidateExcel,
} from '../services/excel-service.js';
import {
  adminBadgeHtml,
  closeModal,
  escapeHtml,
  isAdmin,
  openModal,
  showToast,
} from './components.js';

const NEXT_GRADE_MAP = {
  중1: '중2',
  중2: '중3',
  중3: '고1',
  고1: '고2',
  고2: '고3',
};

const KIND_LABELS = {
  students: '학생 명단',
  members: '교사 명단',
  lessons: '연간 공과 · 암송',
  calendar: '연간 캘린더 일정',
};

export function renderSettingsExcelAndRollover(mountEl, { onReloadSettings }) {
  if (!mountEl) return;
  const activeYear = state.activeYear || 2027;
  const nextYear = activeYear + 1;

  mountEl.innerHTML = `
    <section class="card">
      <div class="card-header">
        <h3 class="card-title">엑셀 다운로드 · 업로드</h3>
      </div>
      <p class="card-desc" style="margin-bottom:10px;">
        명단 및 ${activeYear}년 기록을 엑셀(.xlsx)로 내려받거나, 임원 교사는 빈 양식을 받아 작성한 뒤 한꺼번에 업로드할 수 있습니다.
      </p>

      <div class="row-gap" style="margin-bottom:10px;">
        <button type="button" class="btn btn-secondary btn-sm" id="btn-xl-export-dir">현재 명단 다운로드 (.xlsx)</button>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-xl-export-report">${activeYear}년 ${isAdmin() ? '전체 통합 백업' : '출석·성경읽기표'} 다운로드 (.xlsx)</button>
      </div>

      ${
        isAdmin()
          ? `
        <div style="border-top:1px solid var(--color-border);padding-top:10px;margin-top:10px;">
          <div class="row-gap" style="margin-bottom:8px;">
            ${adminBadgeHtml()}
            <strong style="font-size:0.86rem;">빈 양식 다운로드 &amp; 엑셀 일괄 업로드</strong>
          </div>
          <div class="toolbar" style="margin-bottom:6px;">
            <select id="xl-kind-sel">
              <option value="students">학생 명단</option>
              <option value="members">교사 명단</option>
              <option value="lessons">연간 공과 · 암송 (${activeYear}년)</option>
              <option value="calendar">연간 캘린더 일정</option>
            </select>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-xl-template">빈 양식 다운로드</button>
            <label class="btn btn-sm" style="cursor:pointer;">
              작성한 엑셀 업로드
              <input id="xl-upload-input" type="file" accept=".xlsx,.xls,.csv" hidden>
            </label>
          </div>
          <details class="help-fold help-block-wrap">
            <summary>? 도움말</summary>
            <div class="help-fold-body">업로드 시 즉시 저장되지 않고 <strong>미리보기·오류 검증 화면</strong>을 거칩니다. 기존 데이터는 자동 삭제되지 않고 추가·수정만 반영됩니다.</div>
          </details>
        </div>
      `
          : ''
      }
    </section>

    ${
      isAdmin()
        ? `
      <section class="card card-admin" style="border-color:var(--color-danger-border);border-left-color:var(--color-danger);">
        <div class="card-header">
          <div class="row-gap">
            ${adminBadgeHtml()}
            <h3 class="card-title" style="color:var(--color-danger);">새 학년 전환 (${activeYear}년 → ${nextYear}년)</h3>
          </div>
        </div>
        <div class="alert alert-error" style="margin-bottom:10px;">
          <strong>주의 (연 1회 작업):</strong> 새 학년 전환을 실행하면 고3 학생은 졸업 보관 처리되고, 중1~고2 학생은 1학년씩 자동 진급하며, 기준 연도가 <strong>${nextYear}년</strong>으로 바뀝니다.<br>
          반드시 실행 전 전체 데이터를 엑셀로 백업해 두세요.
        </div>
        <div class="row-between" style="flex-wrap:wrap;gap:8px;">
          <div class="row-gap" style="flex-wrap:wrap;">
            <button type="button" class="btn btn-danger" id="btn-open-rollover">새 학년 전환 마법사 열기 (${activeYear} → ${nextYear})</button>
            <button type="button" class="btn btn-secondary" id="btn-open-archive">과거자료 보관함</button>
          </div>
          <div class="row-gap">
            <label for="manual-year-sel" class="meta-line" style="margin:0;">기준 연도 수동 보기:</label>
            <select id="manual-year-sel" style="min-height:32px;padding:4px 8px;border:1px solid var(--color-border);">
              ${[activeYear - 1, activeYear, activeYear + 1].map((y) => `<option value="${y}" ${y === activeYear ? 'selected' : ''}>${y}년</option>`).join('')}
            </select>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-manual-year">연도 변경</button>
          </div>
        </div>
      </section>
    `
        : ''
    }
  `;

  mountEl.querySelector('#btn-xl-export-dir')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      await exportDirectoryWorkbook(activeYear);
      showToast('현재 명단 엑셀이 다운로드되었습니다.', 'success');
    } catch (err) {
      showToast(err.message, 'error', 4000);
    } finally {
      btn.disabled = false;
    }
  });

  mountEl.querySelector('#btn-xl-export-report')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      await exportYearReportWorkbook(activeYear, isAdmin());
      showToast(`${activeYear}년 통합 백업 엑셀이 다운로드되었습니다.`, 'success');
    } catch (err) {
      showToast(err.message, 'error', 4000);
    } finally {
      btn.disabled = false;
    }
  });

  if (!isAdmin()) return;

  mountEl.querySelector('#btn-xl-template')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const kind = mountEl.querySelector('#xl-kind-sel')?.value || 'students';
    btn.disabled = true;
    try {
      await downloadBlankTemplate(kind, activeYear);
      showToast(`${KIND_LABELS[kind]} 빈 양식이 다운로드되었습니다.`, 'success');
    } catch (err) {
      showToast(err.message, 'error', 4000);
    } finally {
      btn.disabled = false;
    }
  });

  mountEl.querySelector('#xl-upload-input')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const kind = mountEl.querySelector('#xl-kind-sel')?.value || 'students';
    showToast('엑셀 파일을 검증하는 중...', 'info', 1800);
    try {
      const result = await parseAndValidateExcel(kind, file);
      openExcelPreviewModal(result, onReloadSettings);
    } catch (err) {
      showToast(err.message, 'error', 4500);
    }
  });

  mountEl.querySelector('#btn-open-archive')?.addEventListener('click', () => {
    openPastArchiveModal();
  });

  mountEl.querySelector('#btn-open-rollover')?.addEventListener('click', () => {
    if (
      !window.confirm(
        `[1차 경고] 새 학년 전환(${activeYear}년 → ${nextYear}년) 마법사를 열까요?\n\n연말·새 학년 준비 시에만 실행해 주세요.`,
      )
    ) {
      return;
    }
    openYearRolloverWizard(activeYear, nextYear, onReloadSettings);
  });

  mountEl.querySelector('#btn-manual-year')?.addEventListener('click', async (e) => {
    const targetYr = Number(mountEl.querySelector('#manual-year-sel')?.value);
    if (!targetYr || targetYr === activeYear) {
      showToast('현재와 다른 연도를 선택해 주세요.', 'info');
      return;
    }
    if (
      !window.confirm(
        `앱 전체 기준 연도를 ${activeYear}년 → ${targetYr}년으로 변경할까요?\n(학생 진급/졸업은 실행되지 않으며, 조회 기준 연도와 상단 제목만 변경됩니다.)`,
      )
    ) {
      return;
    }
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      await saveAppSettings({ active_year: targetYr, site_title: `${targetYr} 중고등부 교사수첩` });
      showToast(`기준 연도가 ${targetYr}년으로 변경되었습니다.`, 'success');
      onReloadSettings?.();
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
    }
  });
}

function openExcelPreviewModal(result, onDone) {
  const { kind, sheetName, rows, validRows, errors, summary } = result;
  const hasErrors = summary.errorCount > 0;

  const modal = openModal(
    `엑셀 업로드 미리보기 — ${KIND_LABELS[kind]}`,
    `
      <div class="alert ${hasErrors ? 'alert-error' : 'alert-info'}">
        시트: <strong>${escapeHtml(sheetName)}</strong> · 전체 <strong>${summary.total}건</strong>
        (신규 <strong>${summary.createCount}</strong> · 수정 <strong>${summary.updateCount}</strong>${summary.skipCount ? ` · 중복 제외 <strong>${summary.skipCount}</strong>` : ''} · 오류 <strong>${summary.errorCount}</strong>)
        ${hasErrors ? '<br>오류가 있는 행을 엑셀에서 수정한 뒤 다시 올려주세요.' : validRows.length === 0 ? '<br>새로 반영할 행이 없습니다.' : '<br>검증을 통과했습니다. 기존 수정 행의 빈 칸은 기존 정보를 유지합니다.'}
      </div>

      ${
        errors.length > 0
          ? `<div class="card" style="border-color:var(--color-danger-border);margin-bottom:10px;">
               <strong style="color:var(--color-danger);font-size:0.84rem;">오류 내역 (${errors.length}건)</strong>
               <ul style="margin:6px 0 0;padding-left:18px;font-size:0.82rem;">
                 ${errors.slice(0, 20).map((er) => `<li>${er.rowNum}행 (${escapeHtml(er.label)}): ${escapeHtml(er.reason)}</li>`).join('')}
               </ul>
             </div>`
          : ''
      }

      <div class="table-wrap" style="max-height:300px;overflow:auto;">
        <table class="data-table">
          <thead><tr><th>행</th><th>구분</th><th>대상</th><th>상태</th></tr></thead>
          <tbody>
            ${rows
              .slice(0, 120)
              .map(
                (r) => `
              <tr class="${r.error ? 'row-invalid' : ''}">
                <td>${r.rowNum}</td>
                <td><span class="badge ${r.mode === '신규' ? 'badge-success' : r.skip ? 'badge-warning' : ''}">${r.mode}</span></td>
                <td>${escapeHtml(r.label)}</td>
                <td>${r.error ? `<span style="color:var(--color-danger);">${escapeHtml(r.error)}</span>` : r.skip ? '기존 일정과 중복(건너뜀)' : '정상'}</td>
              </tr>
            `,
              )
              .join('')}
          </tbody>
        </table>
      </div>
      ${rows.length > 120 ? `<p class="meta-line">※ 미리보기는 상위 120건만 표시됩니다 (전체 ${rows.length}건).</p>` : ''}

      <div class="row-gap" style="margin-top:12px;justify-content:flex-end;">
        <button type="button" class="btn btn-secondary" data-modal-close>취소</button>
        <button type="button" class="btn" id="btn-xl-commit" ${hasErrors || validRows.length === 0 ? 'disabled' : ''}>
          DB 반영 (${validRows.length}건)
        </button>
      </div>
    `,
  );
  modal.querySelector('.modal-panel')?.classList.add('modal-wide');

  modal.querySelector('#btn-xl-commit')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    if (!window.confirm(`${KIND_LABELS[kind]} ${validRows.length}건을 DB에 반영할까요?`)) return;
    btn.disabled = true;
    btn.textContent = '반영 중...';
    try {
      const cnt = await commitExcelImport(kind, validRows);
      closeModal();
      showToast(`${KIND_LABELS[kind]} ${cnt}건이 반영되었습니다.`, 'success', 3600);
      onDone?.();
    } catch (err) {
      showToast(err.message, 'error', 4500);
      btn.disabled = false;
      btn.textContent = `DB 반영 (${validRows.length}건)`;
    }
  });
}

async function openPastArchiveModal() {
  let filter = 'all'; // all | graduated | deleted_student | deleted_member
  let archivedStudents = [];
  let archivedMembers = [];

  try {
    [archivedStudents, archivedMembers] = await Promise.all([
      loadGraduatedStudents(),
      loadArchivedMembers(),
    ]);
  } catch (err) {
    showToast(err.message || '과거자료 보관함 조회 실패', 'error');
    return;
  }

  const gradStudents = archivedStudents.filter(
    (s) => s.archived_reason === 'graduated' || (s.graduated_year && s.archived_reason !== 'deleted'),
  );
  const delStudents = archivedStudents.filter((s) => !gradStudents.includes(s));
  const totalCount = archivedStudents.length + archivedMembers.length;

  const modal = openModal(
    `과거자료 보관함 (${totalCount}명 · 임원 전용)`,
    `<div id="past-archive-mount"></div>`,
  );

  const mount = modal.querySelector('#past-archive-mount');

  const draw = () => {
    const items = [];
    if (filter === 'all' || filter === 'graduated') {
      for (const s of gradStudents) {
        items.push({ kind: 'graduated', id: s.id, name: s.name, row: s, badge: s.graduated_year ? `${s.graduated_year}년 졸업` : '졸업', badgeCls: 'badge-warning' });
      }
    }
    if (filter === 'all' || filter === 'deleted_student') {
      for (const s of delStudents) {
        items.push({ kind: 'deleted_student', id: s.id, name: s.name, row: s, badge: '삭제된 학생', badgeCls: 'badge-danger' });
      }
    }
    if (filter === 'all' || filter === 'deleted_member') {
      for (const m of archivedMembers) {
        items.push({ kind: 'deleted_member', id: m.id, name: `${m.display_name}T`, row: m, badge: '삭제된 교사', badgeCls: 'badge-danger' });
      }
    }

    mount.innerHTML = `
      <p class="card-desc" style="margin-bottom:8px;">졸업생과 삭제한 학생·교사의 임시 보관소입니다. 전달·정리가 끝난 정보만 <strong>영구 삭제</strong>하세요.</p>
      <div class="subtabs" style="margin-bottom:10px;">
        <button type="button" class="subtab-btn ${filter === 'all' ? 'active' : ''}" data-arc-tab="all">전체 (${gradStudents.length + delStudents.length + archivedMembers.length})</button>
        <button type="button" class="subtab-btn ${filter === 'graduated' ? 'active' : ''}" data-arc-tab="graduated">졸업생 (${gradStudents.length})</button>
        <button type="button" class="subtab-btn ${filter === 'deleted_student' ? 'active' : ''}" data-arc-tab="deleted_student">삭제 학생 (${delStudents.length})</button>
        <button type="button" class="subtab-btn ${filter === 'deleted_member' ? 'active' : ''}" data-arc-tab="deleted_member">삭제 교사 (${archivedMembers.length})</button>
      </div>
      ${
        items.length === 0
          ? `<p class="card-desc">보관 중인 항목이 없습니다.</p>`
          : `<div class="item-list" style="max-height:52vh;overflow-y:auto;">
               ${items
                 .map((it) => {
                   const isMember = it.kind === 'deleted_member';
                   const sub = isMember
                     ? [it.row.position, it.row.class_name, it.row.phone].filter(Boolean).join(' · ')
                     : [it.row.grade, it.row.class_name, it.row.phone].filter(Boolean).join(' · ');
                   const dt = it.row.archived_at ? formatKstDateTime(it.row.archived_at, 'date') : '';
                   return `
                     <div class="list-row row-between">
                       <div>
                         <div class="row-gap">
                           <strong>${escapeHtml(it.name)}</strong>
                           <span class="badge ${it.badgeCls}">${escapeHtml(it.badge)}</span>
                         </div>
                         <div class="meta-line">${escapeHtml(sub || '세부 정보 없음')}${dt ? ` · 보관일 ${escapeHtml(dt)}` : ''}</div>
                       </div>
                       <div class="row-gap">
                         ${!isMember ? `<button type="button" class="btn btn-secondary btn-xs" data-arc-view="${it.id}">기록 보기</button>` : ''}
                         <button type="button" class="btn btn-xs" data-arc-restore="${it.id}" data-arc-kind="${it.kind}" data-arc-name="${escapeHtml(it.name)}">복구</button>
                         <button type="button" class="btn btn-danger btn-xs" data-arc-purge="${it.id}" data-arc-kind="${it.kind}" data-arc-name="${escapeHtml(it.name)}">영구 삭제</button>
                       </div>
                     </div>
                   `;
                 })
                 .join('')}
             </div>`
      }
    `;

    mount.querySelectorAll('[data-arc-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        filter = b.dataset.arcTab;
        draw();
      });
    });

    mount.querySelectorAll('[data-arc-view]').forEach((b) => {
      b.addEventListener('click', () => {
        closeModal();
        navigateTo('students', { id: b.dataset.arcView }, { kind: 'detail' });
      });
    });

    mount.querySelectorAll('[data-arc-restore]').forEach((b) => {
      b.addEventListener('click', async () => {
        const id = b.dataset.arcRestore;
        const kind = b.dataset.arcKind;
        const nm = b.dataset.arcName;
        if (!window.confirm(`${nm} 정보를 활성 명단으로 복구할까요?`)) return;
        b.disabled = true;
        try {
          if (kind === 'deleted_member') {
            await restoreArchivedMember(id);
            archivedMembers = archivedMembers.filter((m) => m.id !== id);
          } else {
            await restoreGraduatedStudent(id);
            const idxG = gradStudents.findIndex((s) => s.id === id);
            if (idxG >= 0) gradStudents.splice(idxG, 1);
            const idxD = delStudents.findIndex((s) => s.id === id);
            if (idxD >= 0) delStudents.splice(idxD, 1);
            archivedStudents = archivedStudents.filter((s) => s.id !== id);
          }
          showToast(`${nm} 정보가 복구되었습니다.`, 'success');
          draw();
        } catch (err) {
          showToast(err.message, 'error');
          b.disabled = false;
        }
      });
    });

    mount.querySelectorAll('[data-arc-purge]').forEach((b) => {
      b.addEventListener('click', async () => {
        const id = b.dataset.arcPurge;
        const kind = b.dataset.arcKind;
        const nm = b.dataset.arcName;
        if (!window.confirm(`[1차 경고] ${nm} 정보를 완전히 영구 삭제할까요?\n연결된 출석·심방·회비/벌금·성경읽기 기록도 함께 삭제되며 복구할 수 없습니다.`)) return;
        if (!window.confirm(`[최종 확인] 정말로 ${nm} 정보를 영구 삭제하시겠습니까?`)) return;
        b.disabled = true;
        try {
          if (kind === 'deleted_member') {
            await hardDeleteMember(id);
            archivedMembers = archivedMembers.filter((m) => m.id !== id);
          } else {
            await hardDeleteStudent(id);
            const idxG = gradStudents.findIndex((s) => s.id === id);
            if (idxG >= 0) gradStudents.splice(idxG, 1);
            const idxD = delStudents.findIndex((s) => s.id === id);
            if (idxD >= 0) delStudents.splice(idxD, 1);
            archivedStudents = archivedStudents.filter((s) => s.id !== id);
          }
          showToast(`${nm} 정보가 영구 삭제되었습니다.`, 'info');
          draw();
        } catch (err) {
          showToast(err.message, 'error');
          b.disabled = false;
        }
      });
    });
  };

  draw();
}

function openYearRolloverWizard(currentYear, nextYear, onDone) {
  const expectedPhrase = `${nextYear}년 전환`;

  const buildPlan = (students) =>
    (students || []).map((s) => {
      if (s.grade === '고3') {
        return { student: s, action: 'graduate', nextGrade: '졸업' };
      }
      if (NEXT_GRADE_MAP[s.grade]) {
        return { student: s, action: 'promote', nextGrade: NEXT_GRADE_MAP[s.grade] };
      }
      return { student: s, action: 'keep', nextGrade: s.grade || '기타' };
    });

  let plan = buildPlan(state.students);

  let step = 1;
  let resetClasses = false;
  let seedCalendar = true;

  const modal = openModal(`새 학년 전환 마법사 (${currentYear} → ${nextYear})`, '');
  modal.querySelector('.modal-panel')?.classList.add('modal-wide');
  const bodyEl = modal.querySelector('.modal-body');

  const drawStep = () => {
    const gradCnt = plan.filter((p) => p.action === 'graduate').length;
    const promCnt = plan.filter((p) => p.action === 'promote').length;
    const keepCnt = plan.filter((p) => p.action === 'keep').length;

    if (step === 1) {
      bodyEl.innerHTML = `
        <div class="alert alert-error">
          <strong>[2차 경고] 실행 내용을 반드시 확인하세요</strong>
          <ul style="margin:6px 0 0;padding-left:18px;">
            <li><strong>고3 (${gradCnt}명)</strong>: 졸업 보관 처리 (명단에서 숨김, 과거 출석·심방 기록은 영구 보존)</li>
            <li><strong>중1~고2 (${promCnt}명)</strong>: 자동 1학년 진급 (다음 단계에서 개별 조정 가능)</li>
            <li><strong>${nextYear}년 정기 일정</strong>: 수요/토요/주일 교사모임 자동 생성</li>
            <li><strong>기준 연도</strong>: ${currentYear}년 → <strong>${nextYear}년</strong> 전환</li>
          </ul>
        </div>

        <div class="card" style="margin-bottom:12px;">
          <strong style="font-size:0.86rem;">1단계. 먼저 ${currentYear}년 전체 자료 백업 (강력 권장)</strong>
          <div class="row-gap" style="margin-top:8px;">
            <button type="button" class="btn btn-secondary btn-sm" id="wiz-backup-report">${currentYear}년 통합 백업 엑셀 다운로드</button>
            <button type="button" class="btn btn-secondary btn-sm" id="wiz-backup-dir">${currentYear}년 명단 엑셀 다운로드</button>
          </div>
        </div>

        <div class="field">
          <label for="wiz-phrase">실수 방지를 위해 아래 칸에 <code>${expectedPhrase}</code> 라고 직접 입력해 주세요.</label>
          <input id="wiz-phrase" type="text" placeholder="${expectedPhrase}">
        </div>

        <div class="row-gap" style="justify-content:flex-end;">
          <button type="button" class="btn btn-secondary" data-modal-close>취소</button>
          <button type="button" class="btn btn-danger" id="wiz-next" disabled>다음 (진급·졸업 미리보기)</button>
        </div>
      `;

      bodyEl.querySelector('#wiz-backup-report')?.addEventListener('click', async (e) => {
        e.currentTarget.disabled = true;
        try {
          await exportYearReportWorkbook(currentYear, true);
          showToast('통합 백업이 다운로드되었습니다.', 'success');
        } catch (err) {
          showToast(err.message, 'error');
        } finally {
          e.currentTarget.disabled = false;
        }
      });
      bodyEl.querySelector('#wiz-backup-dir')?.addEventListener('click', async (e) => {
        e.currentTarget.disabled = true;
        try {
          await exportDirectoryWorkbook(currentYear);
          showToast('명단 엑셀이 다운로드되었습니다.', 'success');
        } catch (err) {
          showToast(err.message, 'error');
        } finally {
          e.currentTarget.disabled = false;
        }
      });

      const phraseInp = bodyEl.querySelector('#wiz-phrase');
      const nextBtn = bodyEl.querySelector('#wiz-next');
      phraseInp?.addEventListener('input', () => {
        nextBtn.disabled = phraseInp.value.trim() !== expectedPhrase;
      });
      nextBtn?.addEventListener('click', async () => {
        nextBtn.disabled = true;
        nextBtn.textContent = '최신 명단 조회 중...';
        try {
          await loadDirectories();
          plan = buildPlan(state.students);
          step = 2;
          drawStep();
        } catch (err) {
          showToast(err.message || '학생 명단 조회 실패', 'error');
          nextBtn.disabled = false;
          nextBtn.textContent = '다음 (진급·졸업 미리보기)';
        }
      });
      return;
    }

    // Step 2: 학생별 진급/졸업 미리보기 & 실행
    bodyEl.innerHTML = `
      <div class="alert alert-warning">
        졸업 보관 <strong id="wiz-grad-cnt">${gradCnt}명</strong> · 진급 <strong id="wiz-prom-cnt">${promCnt}명</strong> · 학년 유지 <strong id="wiz-keep-cnt">${keepCnt}명</strong>
      </div>

      <div class="card" style="margin-bottom:10px;">
        <label style="display:flex;align-items:center;gap:6px;font-size:0.84rem;margin-bottom:6px;">
          <input type="checkbox" id="wiz-reset-cls" style="width:auto;min-height:auto;" ${resetClasses ? 'checked' : ''}>
          기존 분반·담임 배정 초기화 (새 학년 조직도 엑셀을 곧 업로드할 예정이면 체크)
        </label>
        <label style="display:flex;align-items:center;gap:6px;font-size:0.84rem;">
          <input type="checkbox" id="wiz-seed-cal" style="width:auto;min-height:auto;" ${seedCalendar ? 'checked' : ''}>
          ${nextYear}년 정기 일정(수요·토요·주일 교사모임) 자동 생성
        </label>
      </div>

      <div class="table-wrap" style="max-height:300px;overflow:auto;">
        <table class="data-table">
          <thead><tr><th>이름</th><th>현재 분반</th><th>현재 학년</th><th>전환 처리</th></tr></thead>
          <tbody>
            ${plan
              .map(
                (p, idx) => `
              <tr>
                <td><strong>${escapeHtml(p.student.name)}</strong></td>
                <td>${escapeHtml(p.student.class_name)}</td>
                <td>${escapeHtml(p.student.grade)}</td>
                <td>
                  <select data-wiz-idx="${idx}" style="min-height:30px;padding:2px 6px;">
                    <option value="promote:${NEXT_GRADE_MAP[p.student.grade] || p.student.grade}" ${p.action === 'promote' ? 'selected' : ''} ${NEXT_GRADE_MAP[p.student.grade] ? '' : 'disabled'}>진급 → ${NEXT_GRADE_MAP[p.student.grade] || '-'}</option>
                    <option value="graduate" ${p.action === 'graduate' ? 'selected' : ''}>졸업 (명단 보관)</option>
                    <option value="keep" ${p.action === 'keep' ? 'selected' : ''}>현재 학년 유지 (${escapeHtml(p.student.grade)})</option>
                  </select>
                </td>
              </tr>
            `,
              )
              .join('')}
          </tbody>
        </table>
      </div>

      <div class="row-between" style="margin-top:12px;">
        <button type="button" class="btn btn-secondary" id="wiz-prev">이전</button>
        <div class="row-gap">
          <button type="button" class="btn btn-secondary" data-modal-close>취소</button>
          <button type="button" class="btn btn-danger" id="wiz-exec">최종 실행 (${nextYear}년으로 전환)</button>
        </div>
      </div>
    `;

    bodyEl.querySelector('#wiz-reset-cls')?.addEventListener('change', (e) => {
      resetClasses = e.target.checked;
    });
    bodyEl.querySelector('#wiz-seed-cal')?.addEventListener('change', (e) => {
      seedCalendar = e.target.checked;
    });
    const updateSummaryCounts = () => {
      const g = plan.filter((p) => p.action === 'graduate').length;
      const pr = plan.filter((p) => p.action === 'promote').length;
      const k = plan.filter((p) => p.action === 'keep').length;
      const gEl = bodyEl.querySelector('#wiz-grad-cnt');
      const pEl = bodyEl.querySelector('#wiz-prom-cnt');
      const kEl = bodyEl.querySelector('#wiz-keep-cnt');
      if (gEl) gEl.textContent = `${g}명`;
      if (pEl) pEl.textContent = `${pr}명`;
      if (kEl) kEl.textContent = `${k}명`;
    };

    bodyEl.querySelectorAll('[data-wiz-idx]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const idx = Number(sel.dataset.wizIdx);
        const v = sel.value;
        if (v === 'graduate') {
          plan[idx].action = 'graduate';
          plan[idx].nextGrade = '졸업';
        } else if (v === 'keep') {
          plan[idx].action = 'keep';
          plan[idx].nextGrade = plan[idx].student.grade;
        } else if (v.startsWith('promote:')) {
          plan[idx].action = 'promote';
          plan[idx].nextGrade = v.slice(8);
        }
        updateSummaryCounts();
      });
    });

    bodyEl.querySelector('#wiz-prev')?.addEventListener('click', () => {
      step = 1;
      drawStep();
    });

    bodyEl.querySelector('#wiz-exec')?.addEventListener('click', async (e) => {
      const gCnt = plan.filter((p) => p.action === 'graduate').length;
      const pCnt = plan.filter((p) => p.action === 'promote').length;
      if (
        !window.confirm(
          `[최종 확인] 정말로 ${currentYear}년 → ${nextYear}년 새 학년 전환을 실행할까요?\n(졸업 ${gCnt}명 · 진급 ${pCnt}명 · 기준 연도 ${nextYear}년 변경)`,
        )
      ) {
        return;
      }
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = '전환 실행 중...';
      try {
        const res = await executeYearRollover({
          currentYear,
          nextYear,
          studentActions: plan.map((p) => ({
            id: p.student.id,
            action: p.action,
            nextGrade: p.nextGrade,
          })),
          resetClassAssignments: resetClasses,
          seedRecurringEvents: seedCalendar,
        });
        closeModal();
        showToast(
          `${nextYear}년 전환 완료 (졸업 ${res.graduatedCount}명 / 진급 ${res.promotedCount}명 / 일정 ${res.createdEvents}건)`,
          'success',
          5000,
        );
        onDone?.();
      } catch (err) {
        showToast(err.message, 'error', 5000);
        btn.disabled = false;
        btn.textContent = `최종 실행 (${nextYear}년으로 전환)`;
      }
    });
  };

  drawStep();
}
