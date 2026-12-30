// 출석률 간단 통계 '조건설정' 시뮬레이션 공용 모달 (학생 · 교사 · 출석부 공통)
import {
  STAFF_RATE_REASONS,
  STUDENT_RATE_REASONS,
  createDefaultRateConfig,
} from '../core/stats-utils.js';
import { closeModal, escapeHtml, openModal, showToast } from './components.js';

const SCORE_OPTIONS = [
  { val: '0', label: '0 (결석)' },
  { val: '0.5', label: '0.5 (반)' },
  { val: '1', label: '1 (출석)' },
  { val: 'exclude', label: '제외' },
];

const STAFF_DAYS = [
  { key: 'wed', label: '수' },
  { key: 'thu', label: '목' },
  { key: 'sat', label: '토' },
  { key: 'sun', label: '일' },
];

const STUDENT_DAYS = [
  { key: 'sat', label: '토' },
  { key: 'sun', label: '일' },
];

function cloneConfig(cfg, mode) {
  const base = cfg || createDefaultRateConfig(mode);
  return {
    days: [...(base.days || [])],
    lateScore: base.lateScore,
    absentScores: { ...(base.absentScores || {}) },
    chambitBroughtScore: Number(base.chambitBroughtScore || 0),
  };
}

export function openRateConfigModal({ mode = 'student', config = null, onApply }) {
  const draft = cloneConfig(config, mode);
  const daysMeta = mode === 'staff' ? STAFF_DAYS : STUDENT_DAYS;
  const reasons = mode === 'staff' ? STAFF_RATE_REASONS : STUDENT_RATE_REASONS;

  const modal = openModal(
    `출석률 조건설정 (${mode === 'staff' ? '교사' : '학생'} · 시뮬레이션)`,
    `
      <p class="meta-line" style="margin:0 0 10px;">조건을 바꿔 결과값이 어떻게 달라지는지 바로 비교할 수 있습니다. (저장되지 않으며 새로고침 시 기본값 복귀)</p>

      <div class="field">
        <label>요일 선택 (최소 1개)</label>
        <div class="row-gap" style="flex-wrap:wrap;">
          ${daysMeta
            .map(
              (d) =>
                `<label class="tt-day-chk">
                   <input type="checkbox" data-rc-day="${d.key}" ${draft.days.includes(d.key) ? 'checked' : ''}>
                   <span>${d.label}</span>
                 </label>`,
            )
            .join('')}
        </div>
        ${mode === 'staff' ? `<span class="meta-line">※ 참빛모임을 월·화·금으로 옮긴 주간도 '목'에 포함됩니다.</span>` : ''}
      </div>

      <div class="field">
        <label>지각 인정 점수</label>
        <div class="seg-group" style="flex-wrap:wrap;">
          ${SCORE_OPTIONS.map(
            (o) =>
              `<button type="button" class="seg-btn ${String(draft.lateScore) === o.val ? 'active' : ''}" data-rc-late="${o.val}">${o.label}</button>`,
          ).join('')}
        </div>
      </div>

      <div class="field">
        <label>결석 사유별 인정 점수</label>
        <div style="display:flex;flex-direction:column;gap:6px;">
          ${reasons
            .map((r) => {
              const cur = String(draft.absentScores[r] ?? 0);
              return `
                <div class="row-between" style="gap:8px;padding:4px 0;border-bottom:1px solid var(--color-border);">
                  <strong style="font-size:0.84rem;min-width:60px;">${escapeHtml(r)}</strong>
                  <div class="seg-group">
                    ${SCORE_OPTIONS.map(
                      (o) =>
                        `<button type="button" class="seg-btn ${cur === o.val ? 'active' : ''}" data-rc-reason="${escapeHtml(r)}" data-rc-val="${o.val}" style="padding:3px 7px;font-size:0.75rem;">${o.label}</button>`,
                    ).join('')}
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>

      ${
        mode === 'student'
          ? `<div class="field">
               <label>참빛 '가지고는 왔음' 인정 기준</label>
               <div class="seg-group">
                 <button type="button" class="seg-btn ${draft.chambitBroughtScore === 0 ? 'active' : ''}" data-rc-chambit="0">미인정 (0)</button>
                 <button type="button" class="seg-btn ${draft.chambitBroughtScore === 0.5 ? 'active' : ''}" data-rc-chambit="0.5">0.5 인정</button>
                 <button type="button" class="seg-btn ${draft.chambitBroughtScore === 1 ? 'active' : ''}" data-rc-chambit="1">1 인정</button>
               </div>
             </div>`
          : ''
      }

      <div class="row-between" style="margin-top:14px;gap:8px;">
        <button type="button" class="btn btn-secondary btn-sm" id="btn-rc-reset">기본값 복원</button>
        <div class="row-gap">
          <button type="button" class="btn btn-secondary btn-sm" data-modal-close>취소</button>
          <button type="button" class="btn btn-sm" id="btn-rc-apply">적용</button>
        </div>
      </div>
    `,
  );

  modal.querySelectorAll('[data-rc-day]').forEach((chk) => {
    chk.addEventListener('change', () => {
      const k = chk.dataset.rcDay;
      if (!chk.checked && draft.days.length <= 1) {
        chk.checked = true;
        showToast('최소 1개 요일은 선택해야 합니다.', 'info');
        return;
      }
      if (chk.checked && !draft.days.includes(k)) draft.days.push(k);
      else if (!chk.checked) draft.days = draft.days.filter((x) => x !== k);
    });
  });

  modal.querySelectorAll('[data-rc-late]').forEach((btn) => {
    btn.addEventListener('click', () => {
      draft.lateScore = btn.dataset.rcLate === 'exclude' ? 'exclude' : Number(btn.dataset.rcLate);
      modal.querySelectorAll('[data-rc-late]').forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  modal.querySelectorAll('[data-rc-reason]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const r = btn.dataset.rcReason;
      const v = btn.dataset.rcVal;
      draft.absentScores[r] = v === 'exclude' ? 'exclude' : Number(v);
      modal
        .querySelectorAll(`[data-rc-reason="${r}"]`)
        .forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  modal.querySelectorAll('[data-rc-chambit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      draft.chambitBroughtScore = Number(btn.dataset.rcChambit);
      modal.querySelectorAll('[data-rc-chambit]').forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  modal.querySelector('#btn-rc-reset')?.addEventListener('click', () => {
    const def = createDefaultRateConfig(mode);
    closeModal();
    if (typeof onApply === 'function') onApply(def);
  });

  modal.querySelector('#btn-rc-apply')?.addEventListener('click', () => {
    closeModal();
    if (typeof onApply === 'function') onApply(draft);
  });
}

export function renderSimpleRateBarHtml({
  mode = 'student',
  rates,
  isCustom = false,
  btnId = 'btn-rate-config',
}) {
  const pills = [
    `<span class="simple-rate-item">출석 <strong>${escapeHtml(rates.attendanceText)}</strong></span>`,
  ];
  if (mode === 'staff') {
    pills.push(`<span class="simple-rate-item">분반지도안 <strong>${escapeHtml(rates.lessonPlanText)}</strong></span>`);
  } else {
    pills.push(`<span class="simple-rate-item">참빛 <strong>${escapeHtml(rates.chambitText)}</strong></span>`);
    pills.push(`<span class="simple-rate-item">성경읽기 <strong>${escapeHtml(rates.bibleText)}</strong></span>`);
  }

  return `
    <div class="simple-rate-bar">
      <div class="simple-rate-row">${pills.join('')}</div>
      <div class="row-gap" style="margin-top:6px;">
        <button type="button" class="btn btn-secondary btn-xs" id="${btnId}">조건설정</button>
        ${isCustom ? `<span class="badge badge-warning">조건 적용 중</span>` : ''}
      </div>
    </div>
  `;
}
