// 게시판 공통 서식 편집기 (XSS 화이트리스트 정화 + 기존 일반 텍스트 100% 호환)
// 참고 툴바: [ - | 10 | + ] | B I S U | 글자색 | 배경색 | 표 | 병합/편집 | 정렬

export const RICH_MARKER = '<!--rich-->';

const TEXT_COLORS = [
  { label: '검정', value: '#111827' },
  { label: '회색', value: '#6b7280' },
  { label: '빨강', value: '#dc2626' },
  { label: '주황', value: '#ea580c' },
  { label: '황토', value: '#ca8a04' },
  { label: '초록', value: '#15803d' },
  { label: '파랑', value: '#2563eb' },
  { label: '남색', value: '#1d4ed8' },
  { label: '보라', value: '#7c3aed' },
];

const BG_COLORS = [
  { label: '없음', value: 'transparent' },
  { label: '연노랑', value: '#fef08a' },
  { label: '연주황', value: '#fed7aa' },
  { label: '연초록', value: '#bbf7d0' },
  { label: '연파랑', value: '#bfdbfe' },
  { label: '연분홍', value: '#fbcfe8' },
  { label: '연보라', value: '#ddd6fe' },
  { label: '연회색', value: '#e5e7eb' },
];

const ALLOWED_TAGS = new Set([
  'P', 'DIV', 'BR', 'SPAN', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'DEL',
  'FONT', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'UL', 'OL', 'LI',
]);

const ALLOWED_STYLE_PROPS = new Set([
  'color', 'background-color', 'font-size', 'font-weight',
  'font-style', 'text-decoration', 'text-align',
]);

function escapeText(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function isSafeCssValue(prop, val) {
  const v = String(val || '').trim();
  if (!v || v.length > 80) return false;
  if (/url\s*\(|expression\s*\(|javascript:|behavior:|@import/i.test(v)) return false;
  if (prop === 'color' || prop === 'background-color') {
    return (
      v === 'transparent' ||
      v === 'inherit' ||
      /^#[0-9a-fA-F]{3,8}$/.test(v) ||
      /^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/.test(v) ||
      /^[a-zA-Z]{3,20}$/.test(v)
    );
  }
  if (prop === 'font-size') {
    return /^\d{1,2}(?:\.\d+)?(?:px|pt|em|rem)$/.test(v);
  }
  if (prop === 'text-align') {
    return ['left', 'center', 'right', 'justify'].includes(v.toLowerCase());
  }
  if (prop === 'font-weight') {
    return /^(?:normal|bold|bolder|lighter|[1-9]00)$/.test(v);
  }
  if (prop === 'font-style') {
    return ['normal', 'italic', 'oblique'].includes(v.toLowerCase());
  }
  if (prop === 'text-decoration') {
    return /^[a-z\s-]+$/i.test(v);
  }
  return false;
}

function sanitizeStyleString(rawStyle) {
  if (!rawStyle) return '';
  const out = [];
  for (const part of String(rawStyle).split(';')) {
    const idx = part.indexOf(':');
    if (idx <= 0) continue;
    const prop = part.slice(0, idx).trim().toLowerCase();
    const val = part.slice(idx + 1).trim();
    if (!ALLOWED_STYLE_PROPS.has(prop)) continue;
    if (!isSafeCssValue(prop, val)) continue;
    out.push(`${prop}: ${val}`);
  }
  return out.join('; ');
}

function sanitizeNode(node, outDoc) {
  if (node.nodeType === Node.TEXT_NODE) {
    return outDoc.createTextNode(node.nodeValue || '');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return null;
  }

  const tag = node.tagName.toUpperCase();
  if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'IFRAME' || tag === 'OBJECT' || tag === 'EMBED') {
    return null;
  }

  if (!ALLOWED_TAGS.has(tag)) {
    const frag = outDoc.createDocumentFragment();
    for (const child of node.childNodes) {
      const cleanChild = sanitizeNode(child, outDoc);
      if (cleanChild) frag.appendChild(cleanChild);
    }
    return frag;
  }

  const el = outDoc.createElement(tag.toLowerCase());

  if (node.hasAttribute('style')) {
    const cleanStyle = sanitizeStyleString(node.getAttribute('style'));
    if (cleanStyle) el.setAttribute('style', cleanStyle);
  }
  if (tag === 'TD' || tag === 'TH') {
    const cs = Number(node.getAttribute('colspan'));
    const rs = Number(node.getAttribute('rowspan'));
    if (Number.isInteger(cs) && cs > 1 && cs <= 20) el.setAttribute('colspan', String(cs));
    if (Number.isInteger(rs) && rs > 1 && rs <= 50) el.setAttribute('rowspan', String(rs));
  }
  if (tag === 'FONT') {
    const col = node.getAttribute('color');
    if (col && isSafeCssValue('color', col)) {
      const prev = el.getAttribute('style');
      el.setAttribute('style', prev ? `${prev}; color: ${col}` : `color: ${col}`);
    }
  }
  if (['P', 'DIV', 'TD', 'TH'].includes(tag) && node.hasAttribute('align')) {
    const al = String(node.getAttribute('align') || '').toLowerCase();
    if (isSafeCssValue('text-align', al)) {
      const prev = el.getAttribute('style');
      el.setAttribute('style', prev ? `${prev}; text-align: ${al}` : `text-align: ${al}`);
    }
  }

  for (const child of node.childNodes) {
    const cleanChild = sanitizeNode(child, outDoc);
    if (cleanChild) el.appendChild(cleanChild);
  }
  return el;
}

export function sanitizeRichHtml(rawHtml) {
  if (!rawHtml) return '';
  if (typeof DOMParser === 'undefined') {
    return escapeText(String(rawHtml).replace(/<[^>]*>/g, ''));
  }
  const parser = new DOMParser();
  const parsed = parser.parseFromString(String(rawHtml), 'text/html');
  const outDoc = document.implementation.createHTMLDocument('');
  const container = outDoc.createElement('div');
  for (const child of parsed.body.childNodes) {
    const clean = sanitizeNode(child, outDoc);
    if (clean) container.appendChild(clean);
  }
  return container.innerHTML;
}

export function isRichContent(content) {
  return typeof content === 'string' && content.startsWith(RICH_MARKER);
}

export function stripRichText(content) {
  if (!content) return '';
  const str = String(content);
  if (!isRichContent(str)) return str;
  const body = str.slice(RICH_MARKER.length);
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(body, 'text/html');
    return (doc.body.textContent || '').replace(/\u200b/g, '').replace(/\s+/g, ' ').trim();
  }
  return body.replace(/<[^>]*>/g, ' ').replace(/\u200b/g, '').replace(/\s+/g, ' ').trim();
}

export function renderPostContentHtml(content, extraClass = '') {
  const str = String(content ?? '');
  if (!str) return '';
  const cls = `post-body${extraClass ? ` ${extraClass}` : ''}`;
  if (isRichContent(str)) {
    const cleanHtml = sanitizeRichHtml(str.slice(RICH_MARKER.length));
    return `<div class="${cls} rich-content">${cleanHtml}</div>`;
  }
  return `<p class="${cls}">${escapeText(str)}</p>`;
}

function ptToPx(pt) {
  const n = Math.min(24, Math.max(8, Number(pt) || 10));
  return Math.round(n * 1.4); // 10pt -> 14px, 12pt -> 17px, 14pt -> 20px
}

function hasAnyFormatting(html) {
  return /<(b|strong|i|em|u|s|strike|del|span|font|table|ul|ol|li)\b|style=/i.test(html);
}

function htmlToPlainText(editorEl) {
  const raw = editorEl.innerText || '';
  return raw.replace(/\r\n/g, '\n').replace(/\u00a0/g, ' ').replace(/\u200b/g, '').trim();
}

function getInitialEditorHtml(value) {
  const str = String(value ?? '');
  if (!str) return '';
  if (isRichContent(str)) {
    return sanitizeRichHtml(str.slice(RICH_MARKER.length));
  }
  return escapeText(str).replaceAll('\n', '<br>');
}

function findClosestInEditor(node, selector, rootEl) {
  let cur = node && node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
  while (cur && cur !== rootEl) {
    if (cur.matches && cur.matches(selector)) return cur;
    cur = cur.parentElement;
  }
  return null;
}

function buildTableGridMatrix(table) {
  const rows = [...table.rows];
  const grid = [];
  for (let r = 0; r < rows.length; r++) {
    if (!grid[r]) grid[r] = [];
    let col = 0;
    for (const cell of rows[r].cells) {
      while (grid[r][col]) col++;
      const cs = Math.max(1, Number(cell.colSpan) || 1);
      const rs = Math.max(1, Number(cell.rowSpan) || 1);
      for (let dr = 0; dr < rs; dr++) {
        for (let dc = 0; dc < cs; dc++) {
          if (!grid[r + dr]) grid[r + dr] = [];
          grid[r + dr][col + dc] = { cell, originR: r, originC: col, cs, rs };
        }
      }
      col += cs;
    }
  }
  return grid;
}

/**
 * 서식 도구 포함 게시판 본문 에디터 생성
 * @param {object} opts
 * @param {HTMLElement} opts.mountEl
 * @param {string} [opts.initialValue]
 * @param {string} [opts.placeholder]
 * @param {number} [opts.minHeight=160]
 */
export function createRichEditor({
  mountEl,
  initialValue = '',
  placeholder = '내용을 입력하세요',
  minHeight = 160,
}) {
  if (!mountEl) {
    return { getValue: () => '', isEmpty: () => true, focus: () => {}, destroy: () => {} };
  }

  let currentPt = 10;
  let currentTextColor = '#111827';
  let currentBgColor = '#fef08a';
  let lastRange = null;
  let openPopover = null;
  let destroyed = false;

  mountEl.innerHTML = `
    <div class="rich-editor">
      <div class="rich-toolbar" role="toolbar" aria-label="글 서식 도구">
        <div class="rich-group">
          <button type="button" class="rich-btn rich-btn-sq" data-cmd="size-dec" title="글자 작게">−</button>
          <span class="rich-size-box" data-size-label title="글자 크기">${currentPt}</span>
          <button type="button" class="rich-btn rich-btn-sq" data-cmd="size-inc" title="글자 크게">+</button>
        </div>
        <span class="rich-sep" aria-hidden="true"></span>
        <div class="rich-group">
          <button type="button" class="rich-btn" data-cmd="bold" title="굵게"><strong>B</strong></button>
          <button type="button" class="rich-btn" data-cmd="italic" title="기울임"><em>I</em></button>
          <button type="button" class="rich-btn" data-cmd="strikeThrough" title="취소선"><s>S</s></button>
          <button type="button" class="rich-btn" data-cmd="underline" title="밑줄"><u>U</u></button>
          <button type="button" class="rich-btn rich-btn-color" data-pop-btn="text-color" title="글자 색상">
            <span>A</span>
            <span class="rich-color-bar" data-text-color-bar style="background:${currentTextColor};"></span>
          </button>
        </div>
        <span class="rich-sep" aria-hidden="true"></span>
        <div class="rich-group">
          <button type="button" class="rich-btn rich-btn-color" data-pop-btn="bg-color" title="배경 / 형광펜 색상">
            <span style="font-size:0.74rem;font-weight:700;">배경</span>
            <span class="rich-color-bar" data-bg-color-bar style="background:${currentBgColor};"></span>
          </button>
          <button type="button" class="rich-btn" data-pop-btn="table" title="표 삽입">표</button>
          <button type="button" class="rich-btn" data-pop-btn="cell" title="표 셀 병합·편집">병합</button>
        </div>
        <span class="rich-sep" aria-hidden="true"></span>
        <div class="rich-group">
          <button type="button" class="rich-btn" data-pop-btn="align" title="문단 정렬">정렬▾</button>
          <button type="button" class="rich-btn" data-cmd="removeFormat" title="서식 지우기">Tx</button>
        </div>
      </div>

      <div class="rich-popover" data-pop-panel hidden></div>

      <div
        class="rich-surface"
        contenteditable="true"
        data-placeholder="${escapeText(placeholder)}"
        style="min-height:${Number(minHeight) || 160}px;"
      >${getInitialEditorHtml(initialValue)}</div>
    </div>
  `;

  const editorWrap = mountEl.querySelector('.rich-editor');
  const toolbar = mountEl.querySelector('.rich-toolbar');
  const popover = mountEl.querySelector('[data-pop-panel]');
  const surface = mountEl.querySelector('.rich-surface');
  const sizeLabel = mountEl.querySelector('[data-size-label]');
  const textColorBar = mountEl.querySelector('[data-text-color-bar]');
  const bgColorBar = mountEl.querySelector('[data-bg-color-bar]');

  const saveSelection = () => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (surface.contains(range.commonAncestorContainer)) {
      lastRange = range.cloneRange();
    }
  };

  const restoreSelection = () => {
    surface.focus();
    if (!lastRange) return;
    try {
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(lastRange);
    } catch {
      // ignore
    }
  };

  const closePopover = () => {
    openPopover = null;
    if (popover) {
      popover.hidden = true;
      popover.innerHTML = '';
    }
    toolbar?.querySelectorAll('[data-pop-btn]').forEach((b) => b.classList.remove('active'));
  };

  const applyInlineStyle = (prop, value) => {
    restoreSelection();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (!surface.contains(range.commonAncestorContainer)) return;

    // 1. 선택 영역이 있을 때: 모바일(한글 IME·멀티라인·여러 문단)에서도 끊김 없이 적용되는 execCommand 우선 사용
    if (!range.collapsed) {
      try {
        document.execCommand('styleWithCSS', false, true);
      } catch {
        // ignore
      }
      if (prop === 'color') {
        document.execCommand('foreColor', false, value);
        saveSelection();
        return;
      }
      if (prop === 'backgroundColor') {
        const ok = document.execCommand('hiliteColor', false, value);
        if (!ok) document.execCommand('backColor', false, value);
        saveSelection();
        return;
      }
      if (prop === 'fontSize') {
        // 기존 <font size="7"> 콘텐츠는 보존하고, 방금 생성된 마커만 정확한 px span으로 변환
        const existingFonts = new Set(surface.querySelectorAll('font[size="7"]'));
        document.execCommand('styleWithCSS', false, false);
        document.execCommand('fontSize', false, '7');
        const fonts = [...surface.querySelectorAll('font[size="7"]')].filter((f) => !existingFonts.has(f));
        for (const f of fonts) {
          const span = document.createElement('span');
          span.style.fontSize = value;
          while (f.firstChild) span.appendChild(f.firstChild);
          f.replaceWith(span);
        }
        saveSelection();
        return;
      }
    }

    // 2. 커서만 있는 상태: 한글 IME 조합 중에는 \u200b 스팬 삽입을 건너뛰어 조합 깨짐 방지
    if (isComposing) return;
    try {
      const span = document.createElement('span');
      span.style[prop] = value;
      span.appendChild(document.createTextNode('\u200b'));
      range.insertNode(span);
      const nextRange = document.createRange();
      nextRange.setStart(span.firstChild, 1);
      nextRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(nextRange);
      saveSelection();
    } catch {
      if (prop === 'color') document.execCommand('foreColor', false, value);
      if (prop === 'backgroundColor') document.execCommand('hiliteColor', false, value);
    }
  };

  const execSimple = (cmd) => {
    restoreSelection();
    try {
      document.execCommand('styleWithCSS', false, true);
    } catch {
      // ignore
    }
    document.execCommand(cmd, false, null);
    saveSelection();
  };

  const adjustFontSize = (delta) => {
    currentPt = Math.min(24, Math.max(8, currentPt + delta));
    if (sizeLabel) sizeLabel.textContent = String(currentPt);
    applyInlineStyle('fontSize', `${ptToPx(currentPt)}px`);
  };

  const insertTable = (rows, cols, withHeader) => {
    restoreSelection();
    const r = Math.min(8, Math.max(1, Number(rows) || 2));
    const c = Math.min(6, Math.max(1, Number(cols) || 2));
    let html = '<table class="rich-table"><tbody>';
    for (let i = 0; i < r; i++) {
      html += '<tr>';
      const tag = withHeader && i === 0 ? 'th' : 'td';
      for (let j = 0; j < c; j++) {
        html += `<${tag}>${withHeader && i === 0 ? `제목 ${j + 1}` : '<br>'}</${tag}>`;
      }
      html += '</tr>';
    }
    html += '</tbody></table><p><br></p>';
    document.execCommand('insertHTML', false, html);
    saveSelection();
    closePopover();
  };

  const getActiveCell = () => {
    const sel = window.getSelection();
    const node =
      (sel && sel.rangeCount > 0 && surface.contains(sel.getRangeAt(0).startContainer)
        ? sel.getRangeAt(0).startContainer
        : lastRange?.startContainer) || null;
    if (!node) return null;
    return findClosestInEditor(node, 'td, th', surface);
  };

  const runTableAction = (action) => {
    restoreSelection();
    const cell = getActiveCell();
    if (!cell) {
      closePopover();
      return;
    }
    const table = findClosestInEditor(cell, 'table', surface);
    const tr = findClosestInEditor(cell, 'tr', surface);
    if (!table || !tr) return;

    if (action === 'del-table') {
      table.remove();
    } else if (action === 'add-row') {
      const grid = buildTableGridMatrix(table);
      const colCount = Math.max(...grid.map((row) => row.length), 1);
      const newTr = document.createElement('tr');
      for (let j = 0; j < colCount; j++) {
        const td = document.createElement('td');
        td.innerHTML = '<br>';
        newTr.appendChild(td);
      }
      tr.after(newTr);
    } else if (action === 'add-col') {
      const rIdx = tr.rowIndex;
      const grid = buildTableGridMatrix(table);
      const info = (grid[rIdx] || []).find((x) => x && x.cell === cell);
      const insertAt = info ? info.originC + info.cs : tr.cells.length;
      for (let r = 0; r < table.rows.length; r++) {
        const row = table.rows[r];
        const refEntry = (grid[r] || [])[insertAt];
        const newCell = document.createElement(r === 0 && row.cells[0]?.tagName === 'TH' ? 'th' : 'td');
        newCell.innerHTML = '<br>';
        if (refEntry && refEntry.originC === insertAt && refEntry.originR === r) {
          row.insertBefore(newCell, refEntry.cell);
        } else {
          row.appendChild(newCell);
        }
      }
    } else if (action === 'del-row') {
      if (table.rows.length <= 1) table.remove();
      else tr.remove();
    } else if (action === 'del-col') {
      const grid = buildTableGridMatrix(table);
      const info = (grid[tr.rowIndex] || []).find((x) => x && x.cell === cell);
      if (!info) return;
      const targetC = info.originC;
      const touched = new Set();
      for (let r = 0; r < grid.length; r++) {
        const entry = (grid[r] || [])[targetC];
        if (!entry || touched.has(entry.cell)) continue;
        touched.add(entry.cell);
        if (entry.cs > 1) entry.cell.colSpan = entry.cs - 1;
        else entry.cell.remove();
      }
      if ([...table.rows].every((row) => row.cells.length === 0)) table.remove();
    } else if (action === 'merge-right') {
      const grid = buildTableGridMatrix(table);
      const rIdx = tr.rowIndex;
      const info = (grid[rIdx] || []).find((x) => x && x.cell === cell);
      if (!info) return;
      const right = (grid[rIdx] || [])[info.originC + info.cs];
      if (!right || right.cell === cell || right.originR !== info.originR || right.rs !== info.rs) {
        return;
      }
      const rightHtml = right.cell.innerHTML.replace(/^<br\s*\/?>$/i, '').trim();
      if (rightHtml) cell.innerHTML = `${cell.innerHTML} ${rightHtml}`;
      cell.colSpan = info.cs + right.cs;
      right.cell.remove();
    } else if (action === 'merge-down') {
      const grid = buildTableGridMatrix(table);
      const rIdx = tr.rowIndex;
      const info = (grid[rIdx] || []).find((x) => x && x.cell === cell);
      if (!info) return;
      const down = (grid[info.originR + info.rs] || [])[info.originC];
      if (!down || down.cell === cell || down.originC !== info.originC || down.cs !== info.cs) {
        return;
      }
      const downHtml = down.cell.innerHTML.replace(/^<br\s*\/?>$/i, '').trim();
      if (downHtml) cell.innerHTML = `${cell.innerHTML}<br>${downHtml}`;
      cell.rowSpan = info.rs + down.rs;
      down.cell.remove();
    } else if (action === 'split') {
      const grid = buildTableGridMatrix(table);
      const rIdx = tr.rowIndex;
      const info = (grid[rIdx] || []).find((x) => x && x.cell === cell);
      if (!info || (info.cs <= 1 && info.rs <= 1)) return;
      cell.colSpan = 1;
      cell.rowSpan = 1;
      for (let dc = 1; dc < info.cs; dc++) {
        const td = document.createElement(cell.tagName.toLowerCase());
        td.innerHTML = '<br>';
        cell.after(td);
      }
      for (let dr = 1; dr < info.rs; dr++) {
        const targetRow = table.rows[info.originR + dr];
        if (!targetRow) continue;
        for (let dc = 0; dc < info.cs; dc++) {
          const td = document.createElement('td');
          td.innerHTML = '<br>';
          targetRow.appendChild(td);
        }
      }
    }
    saveSelection();
    closePopover();
  };

  const showPopover = (kind, btnEl) => {
    if (openPopover === kind) {
      closePopover();
      return;
    }
    closePopover();
    openPopover = kind;
    btnEl?.classList.add('active');
    popover.hidden = false;

    if (kind === 'text-color') {
      popover.innerHTML = `
        <div class="rich-pop-title">글자 색상</div>
        <div class="rich-swatch-grid">
          ${TEXT_COLORS.map(
            (c) => `<button type="button" class="rich-swatch" data-pick-tc="${c.value}" title="${c.label}" style="background:${c.value};"></button>`,
          ).join('')}
        </div>
      `;
      popover.querySelectorAll('[data-pick-tc]').forEach((b) => {
        b.addEventListener('mousedown', (e) => e.preventDefault());
        b.addEventListener('click', () => {
          currentTextColor = b.dataset.pickTc;
          if (textColorBar) textColorBar.style.background = currentTextColor;
          applyInlineStyle('color', currentTextColor);
          closePopover();
        });
      });
    } else if (kind === 'bg-color') {
      const hasCell = Boolean(getActiveCell());
      popover.innerHTML = `
        <div class="rich-pop-title">${hasCell ? '셀 배경색 (표 칸) / 형광펜' : '배경 / 형광펜 색상'}</div>
        <div class="rich-swatch-grid">
          ${BG_COLORS.map(
            (c) => `<button type="button" class="rich-swatch ${c.value === 'transparent' ? 'swatch-none' : ''}" data-pick-bg="${c.value}" title="${c.label}" style="background:${c.value};"></button>`,
          ).join('')}
        </div>
        ${hasCell ? `<button type="button" class="btn btn-secondary btn-xs" data-apply-cell-bg style="margin-top:6px;">현재 표 칸 전체에 채우기</button>` : ''}
      `;
      popover.querySelectorAll('[data-pick-bg]').forEach((b) => {
        b.addEventListener('mousedown', (e) => e.preventDefault());
        b.addEventListener('click', () => {
          currentBgColor = b.dataset.pickBg;
          if (bgColorBar) bgColorBar.style.background = currentBgColor === 'transparent' ? '#ffffff' : currentBgColor;
          applyInlineStyle('backgroundColor', currentBgColor);
          closePopover();
        });
      });
      popover.querySelector('[data-apply-cell-bg]')?.addEventListener('mousedown', (e) => e.preventDefault());
      popover.querySelector('[data-apply-cell-bg]')?.addEventListener('click', () => {
        const cell = getActiveCell();
        if (cell) cell.style.backgroundColor = currentBgColor;
        closePopover();
      });
    } else if (kind === 'table') {
      popover.innerHTML = `
        <div class="rich-pop-title">표 삽입</div>
        <div class="row-gap" style="flex-wrap:wrap;">
          <label class="rich-inline-label">행 <input type="number" id="rt-rows" min="1" max="8" value="3"></label>
          <label class="rich-inline-label">열 <input type="number" id="rt-cols" min="1" max="6" value="3"></label>
          <label class="rich-inline-label"><input type="checkbox" id="rt-head" checked style="width:auto;min-height:auto;"> 첫 줄 제목행</label>
          <button type="button" class="btn btn-sm" id="rt-insert">삽입</button>
        </div>
      `;
      popover.querySelector('#rt-insert')?.addEventListener('click', () => {
        const r = popover.querySelector('#rt-rows').value;
        const c = popover.querySelector('#rt-cols').value;
        const h = popover.querySelector('#rt-head').checked;
        insertTable(r, c, h);
      });
    } else if (kind === 'cell') {
      const cell = getActiveCell();
      popover.innerHTML = cell
        ? `
          <div class="rich-pop-title">표 편집 · 셀 병합</div>
          <div class="row-gap" style="flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-xs" data-tbl-act="merge-right">오른쪽 병합</button>
            <button type="button" class="btn btn-secondary btn-xs" data-tbl-act="merge-down">아래 병합</button>
            <button type="button" class="btn btn-secondary btn-xs" data-tbl-act="split">병합 해제</button>
            <button type="button" class="btn btn-secondary btn-xs" data-tbl-act="add-row">행 추가</button>
            <button type="button" class="btn btn-secondary btn-xs" data-tbl-act="add-col">열 추가</button>
            <button type="button" class="btn btn-secondary btn-xs" data-tbl-act="del-row">행 삭제</button>
            <button type="button" class="btn btn-secondary btn-xs" data-tbl-act="del-col">열 삭제</button>
            <button type="button" class="btn btn-danger btn-xs" data-tbl-act="del-table">표 삭제</button>
          </div>
        `
        : `<p class="meta-line" style="margin:0;">먼저 표 안의 칸을 클릭(터치)한 뒤 <strong>병합</strong> 버튼을 눌러주세요.</p>`;
      popover.querySelectorAll('[data-tbl-act]').forEach((b) => {
        b.addEventListener('mousedown', (e) => e.preventDefault());
        b.addEventListener('click', () => runTableAction(b.dataset.tblAct));
      });
    } else if (kind === 'align') {
      popover.innerHTML = `
        <div class="rich-pop-title">문단 정렬</div>
        <div class="row-gap">
          <button type="button" class="btn btn-secondary btn-xs" data-align="justifyLeft">왼쪽</button>
          <button type="button" class="btn btn-secondary btn-xs" data-align="justifyCenter">가운데</button>
          <button type="button" class="btn btn-secondary btn-xs" data-align="justifyRight">오른쪽</button>
          <button type="button" class="btn btn-secondary btn-xs" data-align="justifyFull">양쪽</button>
        </div>
      `;
      popover.querySelectorAll('[data-align]').forEach((b) => {
        b.addEventListener('mousedown', (e) => e.preventDefault());
        b.addEventListener('click', () => {
          execSimple(b.dataset.align);
          closePopover();
        });
      });
    }
  };

  const preventFocusLoss = (e) => {
    if (e.target.closest('button')) e.preventDefault();
  };
  toolbar.addEventListener('pointerdown', preventFocusLoss);
  toolbar.addEventListener('mousedown', preventFocusLoss);
  popover.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) e.preventDefault();
  });

  toolbar.addEventListener('click', (e) => {
    const cmdBtn = e.target.closest('[data-cmd]');
    if (cmdBtn) {
      const cmd = cmdBtn.dataset.cmd;
      if (cmd === 'size-dec') adjustFontSize(-1);
      else if (cmd === 'size-inc') adjustFontSize(1);
      else if (cmd === 'removeFormat') {
        restoreSelection();
        document.execCommand('removeFormat', false, null);
        saveSelection();
      } else execSimple(cmd);
      return;
    }
    const popBtn = e.target.closest('[data-pop-btn]');
    if (popBtn) {
      showPopover(popBtn.dataset.popBtn, popBtn);
    }
  });

  // 붙여넣기 시 외부 HTML/악성 스크립트 제거 (순수 텍스트만 안전하게 삽입)
  surface.addEventListener('paste', (e) => {
    e.preventDefault();
    const text = (e.clipboardData || window.clipboardData)?.getData('text/plain') || '';
    if (text) {
      document.execCommand('insertText', false, text);
    }
  });

  let isComposing = false;
  const onSelChange = () => {
    if (destroyed) return;
    saveSelection();
  };
  // 모바일에서 선택 핸들을 드래그해 여러 어절·문장을 선택할 때도 실시간으로 Range 추적
  document.addEventListener('selectionchange', onSelChange);
  surface.addEventListener('keyup', onSelChange);
  surface.addEventListener('mouseup', onSelChange);
  surface.addEventListener('touchend', onSelChange);
  surface.addEventListener('compositionstart', () => {
    isComposing = true;
  });
  surface.addEventListener('compositionend', () => {
    isComposing = false;
    onSelChange();
  });

  const onDocClick = (e) => {
    if (destroyed || !openPopover) return;
    if (!editorWrap.contains(e.target)) closePopover();
  };
  document.addEventListener('click', onDocClick);

  return {
    getValue() {
      const rawHtml = surface.innerHTML || '';
      const plain = htmlToPlainText(surface);
      if (!plain && !/<table\b/i.test(rawHtml)) return '';
      const clean = sanitizeRichHtml(rawHtml).replace(/\u200b/g, '');
      if (!hasAnyFormatting(clean)) {
        return plain;
      }
      return `${RICH_MARKER}${clean}`;
    },
    isEmpty() {
      const plain = htmlToPlainText(surface);
      return !plain && !/<table\b/i.test(surface.innerHTML || '');
    },
    focus() {
      surface.focus();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      document.removeEventListener('selectionchange', onSelChange);
      document.removeEventListener('click', onDocClick);
    },
  };
}
