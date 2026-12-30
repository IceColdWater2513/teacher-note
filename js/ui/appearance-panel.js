// 설정·알림 탭 내 화면 · 테마(24종) · 글꼴(12종) · 글자크기/서식 설정 패널
import {
  ALLSTAR_BG_OPTIONS,
  APPEARANCE_DEFAULTS,
  FONT_OPTIONS,
  THEMES,
  loadAppearance,
  saveAppearance,
} from '../core/themes.js';
import { escapeHtml, showToast } from './components.js';

const FONT_SIZES = [
  { label: '작게 (13px)', val: 13 },
  { label: '보통 (15px)', val: 15 },
  { label: '크게 (17px)', val: 17 },
  { label: '아주 크게 (19px)', val: 19 },
];

const LINE_HEIGHTS = [
  { label: '조밀 (1.35)', val: 1.35 },
  { label: '보통 (1.5)', val: 1.5 },
  { label: '여유 (1.75)', val: 1.75 },
];

const LETTER_SPACINGS = [
  { label: '좁게', val: -0.03 },
  { label: '기본', val: -0.01 },
  { label: '넓게', val: 0.02 },
];

const DENSITIES = [
  { label: '컴팩트', val: 'compact' },
  { label: '표준', val: 'normal' },
  { label: '여유', val: 'airy' },
];

export function renderAppearancePanel(mountEl) {
  if (!mountEl) return;
  let cur = loadAppearance();

  const activeTheme = THEMES.find((t) => t.id === cur.themeId) || THEMES[0];
  mountEl.innerHTML = `
    <section class="card" id="appearance-settings-card">
      <div class="card-header">
        <div class="row-gap">
          <h3 class="card-title">화면 · 테마(${THEMES.length}종) · 글꼴(${FONT_OPTIONS.length}종)</h3>
          <details class="help-fold help-block-wrap" style="width:auto;margin-top:0;">
            <summary>?</summary>
            <div class="help-fold-body">이 기기에만 저장되어 선생님마다 원하는 테마·글꼴·크기를 다르게 쓸 수 있습니다. 어떤 테마를 골라도 표 칸·이름 줄바꿈·숫자 정렬은 자동으로 유지됩니다.</div>
          </details>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-appearance-reset">기본값 복원</button>
      </div>

      <div style="margin-bottom:10px;">
        <div class="meta-line" style="margin:0 0 4px;">현재 테마: <strong id="cur-theme-name">${escapeHtml(activeTheme.name)}</strong> (<span id="cur-theme-tag">${escapeHtml(activeTheme.tag)}</span>)</div>
        <div class="push-member-picker" id="allstar-bg-picker" style="margin:6px 0 8px;" ${cur.themeId === 'cham-allstar' ? '' : 'hidden'}>
          <strong style="font-size:0.82rem;">올스타 배경 선택 (참사랑제 1~5번 중 선택)</strong>
          <div class="row-gap" style="flex-wrap:wrap;margin-top:6px;">
            ${ALLSTAR_BG_OPTIONS.map(
              (bg) =>
                `<button type="button" class="btn btn-sm ${cur.allstarBgId === bg.id ? '' : 'btn-secondary'}" data-pick-allstar-bg="${bg.id}" style="${cur.allstarBgId === bg.id ? '' : `border-left:6px solid ${bg.bg};`}">${escapeHtml(bg.label)}</button>`,
            ).join('')}
          </div>
        </div>
        <div class="theme-gallery-grid">
          ${THEMES.map((t) => {
            const bgTheme = t.id === 'cham-allstar' ? THEMES.find((x) => x.id === cur.allstarBgId) || THEMES.find((x) => x.id === 'cham-robot') : t;
            return `
            <button type="button" class="theme-gallery-tile ${cur.themeId === t.id ? 'active' : ''}" data-pick-theme="${t.id}">
              <div class="theme-gallery-preview" ${t.id === 'cham-allstar' ? 'id="allstar-tile-preview"' : ''} style="background:${bgTheme.tileBg};background-image:${bgTheme.tilePattern};background-size:${bgTheme.tileSize};color:${bgTheme.tileFg};">
                ${
                  t.tileOverlay
                    ? `<img src="${t.tileOverlay}" alt="${escapeHtml(t.name)}" class="theme-gallery-parade">`
                    : `<span class="theme-gallery-chip" style="background:${t.vars['--color-surface']};color:${t.vars['--color-text']};border:${t.vars['--border-w']} ${t.vars['--border-style']} ${t.vars['--color-border']};border-radius:${t.vars['--radius']};">Aa 표</span>
                       <span style="transform:scale(0.88);transform-origin:right center;line-height:0;flex-shrink:0;">${t.mascot}</span>`
                }
              </div>
              <div class="theme-gallery-meta">
                <div class="theme-gallery-name">${escapeHtml(t.name)}</div>
                <div class="theme-gallery-tag">${escapeHtml(t.tag)}</div>
              </div>
            </button>
          `;
          }).join('')}
        </div>
      </div>

      <div class="field" style="margin-top:12px;">
        <label>글꼴 (12종)</label>
        <div class="font-grid">
          ${FONT_OPTIONS.map(
            (f) => `
            <button type="button" class="font-tile ${cur.fontId === f.id ? 'active' : ''}" data-pick-font="${f.id}">
              <div class="font-tile-name" style="font-family:${escapeHtml(f.family)};font-size:${Math.round(14.5 * (f.scale || 1) * 10) / 10}px;">${escapeHtml(f.label)}</div>
              <div class="font-tile-tag" style="font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;">${escapeHtml(f.tag)}</div>
            </button>
          `,
          ).join('')}
        </div>
      </div>

      <div class="form-grid-2" style="margin-top:10px;">
        <div class="field">
          <label>글자 크기</label>
          <div class="seg-group" style="flex-wrap:wrap;">
            ${FONT_SIZES.map(
              (s) =>
                `<button type="button" class="seg-btn ${Number(cur.fontSize) === s.val ? 'active' : ''}" data-pick-size="${s.val}">${s.label}</button>`,
            ).join('')}
          </div>
        </div>
        <div class="field">
          <label>줄 간격 (행간)</label>
          <div class="seg-group">
            ${LINE_HEIGHTS.map(
              (l) =>
                `<button type="button" class="seg-btn ${Number(cur.lineHeight) === l.val ? 'active' : ''}" data-pick-lh="${l.val}">${l.label}</button>`,
            ).join('')}
          </div>
        </div>
        <div class="field">
          <label>자간</label>
          <div class="seg-group">
            ${LETTER_SPACINGS.map(
              (ls) =>
                `<button type="button" class="seg-btn ${Number(cur.letterSpacing) === ls.val ? 'active' : ''}" data-pick-ls="${ls.val}">${ls.label}</button>`,
            ).join('')}
          </div>
        </div>
        <div class="field">
          <label>여백 밀도</label>
          <div class="seg-group">
            ${DENSITIES.map(
              (d) =>
                `<button type="button" class="seg-btn ${cur.density === d.val ? 'active' : ''}" data-pick-density="${d.val}">${d.label}</button>`,
            ).join('')}
          </div>
        </div>
      </div>

      <div class="row-gap" style="flex-wrap:wrap;margin-top:8px;">
        <label class="tt-day-chk"><input type="checkbox" data-app-toggle="showMascot" ${cur.showMascot ? 'checked' : ''}><span>캐릭터 · 문양 표시</span></label>
        <label class="tt-day-chk"><input type="checkbox" data-app-toggle="showPattern" ${cur.showPattern ? 'checked' : ''}><span>배경 패턴 표시</span></label>
        <label class="tt-day-chk"><input type="checkbox" data-app-toggle="highContrast" ${cur.highContrast ? 'checked' : ''}><span>고대비 글자 강화</span></label>
        <label class="tt-day-chk"><input type="checkbox" data-app-toggle="tabularNums" ${cur.tabularNums ? 'checked' : ''}><span>고정폭 숫자 정렬</span></label>
      </div>
    </section>
  `;

  const syncUi = () => {
    const tObj = THEMES.find((t) => t.id === cur.themeId) || THEMES[0];
    const nameEl = mountEl.querySelector('#cur-theme-name');
    const tagEl = mountEl.querySelector('#cur-theme-tag');
    if (nameEl) nameEl.textContent = tObj.name;
    if (tagEl) tagEl.textContent = tObj.tag;

    const allstarPicker = mountEl.querySelector('#allstar-bg-picker');
    if (allstarPicker) allstarPicker.hidden = cur.themeId !== 'cham-allstar';

    const allstarPreview = mountEl.querySelector('#allstar-tile-preview');
    if (allstarPreview) {
      const bgTheme = THEMES.find((x) => x.id === cur.allstarBgId) || THEMES.find((x) => x.id === 'cham-robot');
      if (bgTheme) {
        allstarPreview.style.background = bgTheme.tileBg;
        allstarPreview.style.backgroundImage = bgTheme.tilePattern;
        allstarPreview.style.backgroundSize = bgTheme.tileSize;
        allstarPreview.style.color = bgTheme.tileFg;
      }
    }

    mountEl.querySelectorAll('[data-pick-theme]').forEach((b) => {
      b.classList.toggle('active', b.dataset.pickTheme === cur.themeId);
    });
    mountEl.querySelectorAll('[data-pick-allstar-bg]').forEach((b) => {
      const isSel = b.dataset.pickAllstarBg === cur.allstarBgId;
      const opt = ALLSTAR_BG_OPTIONS.find((o) => o.id === b.dataset.pickAllstarBg);
      b.classList.toggle('btn-secondary', !isSel);
      b.style.borderLeft = isSel || !opt ? '' : `6px solid ${opt.bg}`;
    });
    mountEl.querySelectorAll('[data-pick-font]').forEach((b) => {
      b.classList.toggle('active', b.dataset.pickFont === cur.fontId);
    });
    mountEl.querySelectorAll('[data-pick-size]').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.pickSize) === Number(cur.fontSize));
    });
    mountEl.querySelectorAll('[data-pick-lh]').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.pickLh) === Number(cur.lineHeight));
    });
    mountEl.querySelectorAll('[data-pick-ls]').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.pickLs) === Number(cur.letterSpacing));
    });
    mountEl.querySelectorAll('[data-pick-density]').forEach((b) => {
      b.classList.toggle('active', b.dataset.pickDensity === cur.density);
    });
    mountEl.querySelectorAll('[data-app-toggle]').forEach((chk) => {
      chk.checked = Boolean(cur[chk.dataset.appToggle]);
    });
  };

  const update = (patch) => {
    cur = saveAppearance({ ...cur, ...patch });
    syncUi();
  };

  mountEl.querySelectorAll('[data-pick-theme]').forEach((btn) => {
    btn.addEventListener('click', () => update({ themeId: btn.dataset.pickTheme }));
  });
  mountEl.querySelectorAll('[data-pick-allstar-bg]').forEach((btn) => {
    btn.addEventListener('click', () => update({ allstarBgId: btn.dataset.pickAllstarBg }));
  });
  mountEl.querySelectorAll('[data-pick-font]').forEach((btn) => {
    btn.addEventListener('click', () => update({ fontId: btn.dataset.pickFont }));
  });
  mountEl.querySelectorAll('[data-pick-size]').forEach((btn) => {
    btn.addEventListener('click', () => update({ fontSize: Number(btn.dataset.pickSize) }));
  });
  mountEl.querySelectorAll('[data-pick-lh]').forEach((btn) => {
    btn.addEventListener('click', () => update({ lineHeight: Number(btn.dataset.pickLh) }));
  });
  mountEl.querySelectorAll('[data-pick-ls]').forEach((btn) => {
    btn.addEventListener('click', () => update({ letterSpacing: Number(btn.dataset.pickLs) }));
  });
  mountEl.querySelectorAll('[data-pick-density]').forEach((btn) => {
    btn.addEventListener('click', () => update({ density: btn.dataset.pickDensity }));
  });
  mountEl.querySelectorAll('[data-app-toggle]').forEach((chk) => {
    chk.addEventListener('change', () => update({ [chk.dataset.appToggle]: chk.checked }));
  });
  mountEl.querySelector('#btn-appearance-reset')?.addEventListener('click', () => {
    cur = saveAppearance({ ...APPEARANCE_DEFAULTS });
    showToast('기본 화면 설정(모노 아키텍트)으로 복원했습니다.', 'info');
    syncUi();
  });
}
