// 2027 중고등부 교사수첩 — 24종 테마 · 12종 글꼴 · 시스템 서식 관리 모듈 (100% 자체 제작 오리지널 SVG, 저작권 안전)

const STORAGE_KEY = 'teacher_note_appearance_v1';

export const APPEARANCE_DEFAULTS = {
  themeId: 'architect',
  allstarBgId: 'cham-robot',
  fontId: 'system',
  fontSize: 15,
  lineHeight: 1.5,
  letterSpacing: -0.01,
  density: 'normal', // compact | normal | airy
  highContrast: false,
  tabularNums: true,
  showMascot: true,
  showPattern: true,
};

export const ALLSTAR_BG_OPTIONS = [
  { id: 'cham-robot', label: '1. 하늘빛 숲', sub: '로봇 배경', bg: '#a8cfe1', fg: '#1f2e1a' },
  { id: 'cham-detective', label: '2. 갈색 숲', sub: '탐정 배경', bg: '#b36137', fg: '#fef6e4' },
  { id: 'cham-goatcrab', label: '3. 밤 숲 (다크)', sub: '양&꽃게 배경', bg: '#0b1a29', fg: '#e2ddc5' },
  { id: 'cham-momdaughter', label: '4. 블루그레이', sub: '엄마와 딸 배경', bg: '#b4cdd3', fg: '#1e2c37' },
  { id: 'cham-jesus', label: '5. 연보라 숲', sub: '발걸음 배경', bg: '#d6b4d4', fg: '#3a1f39' },
];

export const FONT_OPTIONS = [
  { id: 'system', label: '시스템 고딕 (기본)', family: '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif', scale: 1, tag: '즉시 로딩' },
  { id: 'pretendard', label: 'Pretendard', family: '"Pretendard Variable", "Pretendard", -apple-system, sans-serif', href: 'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css', scale: 1, tag: '추천 표준' },
  { id: 'noto-sans', label: 'Noto Sans KR', family: '"Noto Sans KR", -apple-system, sans-serif', href: 'https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;600;700&display=swap', scale: 1, tag: '단정 고딕' },
  { id: 'ibm-plex', label: 'IBM Plex Sans KR', family: '"IBM Plex Sans KR", -apple-system, sans-serif', href: 'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+KR:wght@400;600;700&display=swap', scale: 1, tag: '표·숫자' },
  { id: 'gowun-dodum', label: '고운돋움', family: '"Gowun Dodum", -apple-system, sans-serif', href: 'https://fonts.googleapis.com/css2?family=Gowun+Dodum&display=swap', scale: 1.02, tag: '부드러움' },
  { id: 'noto-serif', label: 'Noto Serif KR', family: '"Noto Serif KR", Georgia, serif', href: 'https://fonts.googleapis.com/css2?family=Noto+Serif+KR:wght@400;600;700&display=swap', scale: 1, tag: '클래식 명조' },
  { id: 'gowun-batang', label: '고운바탕', family: '"Gowun Batang", Georgia, serif', href: 'https://fonts.googleapis.com/css2?family=Gowun+Batang:wght@400;700&display=swap', scale: 1.02, tag: '에세이 명조' },
  { id: 'jua', label: '배민 주아체', family: '"Jua", -apple-system, sans-serif', href: 'https://fonts.googleapis.com/css2?family=Jua&display=swap', scale: 1.04, tag: '귀염 볼드' },
  { id: 'gamja', label: '감자꽃체', family: '"Gamja Flower", cursive, sans-serif', href: 'https://fonts.googleapis.com/css2?family=Gamja+Flower&display=swap', scale: 1.15, tag: '귀염 손글씨' },
  { id: 'single-day', label: '싱글데이체', family: '"Single Day", cursive, sans-serif', href: 'https://fonts.googleapis.com/css2?family=Single+Day&display=swap', scale: 1.12, tag: '동글 손글씨' },
  { id: 'dongle', label: '동글체', family: '"Dongle", -apple-system, sans-serif', href: 'https://fonts.googleapis.com/css2?family=Dongle:wght@400;700&display=swap', scale: 1.24, tag: '말랑 캐릭터' },
  { id: 'd2coding', label: 'D2Coding 고정폭', family: '"D2Coding", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', href: 'https://cdn.jsdelivr.net/gh/joungkyun/font-d2coding/d2coding.css', scale: 0.96, tag: '칼정렬 숫자' },
];

export const MASCOTS = {
  architect: `<svg width="28" height="28" viewBox="0 0 36 36" fill="none"><rect x="4" y="4" width="28" height="28" stroke="currentColor" stroke-width="2"/><path d="M9 27L18 9L27 27" stroke="currentColor" stroke-width="2"/><line x1="12" y1="21" x2="24" y2="21" stroke="currentColor" stroke-width="2"/><circle cx="18" cy="9" r="2.2" fill="currentColor"/></svg>`,
  ribbonBunny: `<svg width="34" height="30" viewBox="0 0 46 42" fill="none"><ellipse cx="16" cy="12" rx="4.5" ry="9" fill="#fff" stroke="#9f1239" stroke-width="2"/><ellipse cx="30" cy="12" rx="4.5" ry="9" fill="#fff" stroke="#9f1239" stroke-width="2"/><ellipse cx="16" cy="12" rx="2" ry="5" fill="#fbcfe8"/><ellipse cx="30" cy="12" rx="2" ry="5" fill="#fbcfe8"/><ellipse cx="23" cy="26" rx="14" ry="12" fill="#fff" stroke="#9f1239" stroke-width="2"/><ellipse cx="15" cy="28" rx="2.8" ry="1.8" fill="#fda4af"/><ellipse cx="31" cy="28" rx="2.8" ry="1.8" fill="#fda4af"/><circle cx="18.5" cy="25" r="1.8" fill="#3f1624"/><circle cx="27.5" cy="25" r="1.8" fill="#3f1624"/><path d="M21 28.5Q23 30.5 25 28.5" stroke="#9f1239" stroke-width="1.8" stroke-linecap="round"/><path d="M28 15L22 18L28 21Z" fill="#e11d48" stroke="#9f1239" stroke-width="1.2"/><path d="M35 15L29 18L35 21Z" fill="#e11d48" stroke="#9f1239" stroke-width="1.2"/><circle cx="28.5" cy="18" r="2.2" fill="#fb7185" stroke="#9f1239" stroke-width="1.2"/></svg>`,
  diarySmile: `<svg width="28" height="28" viewBox="0 0 40 40" fill="none"><circle cx="20" cy="20" r="16" fill="#fde047" stroke="#854d0e" stroke-width="2.2"/><circle cx="14.5" cy="17" r="2" fill="#422006"/><circle cx="25.5" cy="17" r="2" fill="#422006"/><path d="M13 24C15.5 28.5 24.5 28.5 27 24" stroke="#422006" stroke-width="2.2" stroke-linecap="round"/><path d="M30 8L32 4M34 12L38 11" stroke="#ea580c" stroke-width="2" stroke-linecap="round"/></svg>`,
  brutalPop: `<svg width="28" height="28" viewBox="0 0 40 40" fill="none"><polygon points="20,2 25,13 37,11 29,20 37,29 25,27 20,38 15,27 3,29 11,20 3,11 15,13" fill="#fef08a" stroke="#111" stroke-width="2.5"/><path d="M22 10L14 21H20L18 30L26 19H20L22 10Z" fill="#111"/></svg>`,
  glassPrism: `<svg width="28" height="28" viewBox="0 0 40 40" fill="none"><polygon points="20,4 35,15 29,34 11,34 5,15" fill="rgba(255,255,255,0.45)" stroke="rgba(255,255,255,0.9)" stroke-width="2"/><path d="M20 4L20 34M5 15L35 15" stroke="rgba(255,255,255,0.65)" stroke-width="1.5"/><circle cx="29" cy="9" r="2.2" fill="#fff"/></svg>`,
  pixelSlime: `<svg width="32" height="28" viewBox="0 0 12 10" shape-rendering="crispEdges"><rect x="4" y="1" width="4" height="1" fill="#4ade80"/><rect x="2" y="2" width="8" height="1" fill="#4ade80"/><rect x="1" y="3" width="10" height="5" fill="#22c55e"/><rect x="2" y="8" width="8" height="1" fill="#15803d"/><rect x="3" y="3" width="2" height="1" fill="#bbf7d0"/><rect x="3" y="5" width="1" height="2" fill="#052e16"/><rect x="8" y="5" width="1" height="2" fill="#052e16"/><rect x="5" y="7" width="2" height="1" fill="#86efac"/></svg>`,
  clayBear: `<svg width="32" height="28" viewBox="0 0 44 40" fill="none"><circle cx="11" cy="11" r="6" fill="#fdba74" stroke="#c2410c" stroke-width="2"/><circle cx="33" cy="11" r="6" fill="#fdba74" stroke="#c2410c" stroke-width="2"/><ellipse cx="22" cy="23" rx="15" ry="13" fill="#fed7aa" stroke="#c2410c" stroke-width="2"/><ellipse cx="22" cy="26" rx="6" ry="4.5" fill="#fff7ed"/><circle cx="16.5" cy="20" r="2" fill="#7c2d12"/><circle cx="27.5" cy="20" r="2" fill="#7c2d12"/><ellipse cx="22" cy="24.5" rx="2" ry="1.4" fill="#7c2d12"/><ellipse cx="14" cy="16" rx="3" ry="1.5" fill="rgba(255,255,255,0.65)" transform="rotate(-18 14 16)"/></svg>`,
  pressQuill: `<svg width="28" height="28" viewBox="0 0 36 36" fill="none"><circle cx="18" cy="18" r="15" stroke="currentColor" stroke-width="1.5"/><circle cx="18" cy="18" r="12" stroke="currentColor" stroke-width="1" stroke-dasharray="2 2"/><path d="M11 26C14 17 20 11 27 8C25 15 21 20 14 23L11 26Z" fill="currentColor" opacity="0.9"/></svg>`,
  moonStar: `<svg width="28" height="28" viewBox="0 0 40 40" fill="none"><path d="M26 7A13 13 0 1 0 33 27A10 10 0 1 1 26 7Z" fill="#fde68a" stroke="#f59e0b" stroke-width="1.8"/><circle cx="17" cy="20" r="1.4" fill="#78350f"/><circle cx="22" cy="22" r="1.4" fill="#78350f"/><path d="M30 10L31 12.5L33.5 13.5L31 14.5L30 17L29 14.5L26.5 13.5L29 12.5Z" fill="#fef08a"/></svg>`,
  botanicalLeaf: `<svg width="28" height="28" viewBox="0 0 40 40" fill="none"><path d="M9 32C14 23 22 14 31 8" stroke="#fefce8" stroke-width="2" stroke-linecap="round"/><ellipse cx="17" cy="19" rx="6" ry="3.5" fill="#86efac" transform="rotate(-48 17 19)"/><ellipse cx="25" cy="22" rx="6" ry="3.5" fill="#bbf7d0" transform="rotate(28 25 22)"/><ellipse cx="24" cy="12" rx="5" ry="3" fill="#bbf7d0" transform="rotate(-38 24 12)"/></svg>`,
  cafeMug: `<svg width="28" height="28" viewBox="0 0 40 40" fill="none"><path d="M14 9C13 6 16 5 15 3M21 9C20 6 23 5 22 3" stroke="#fef3c7" stroke-width="2" stroke-linecap="round"/><rect x="9" y="14" width="18" height="17" rx="4" fill="#fffbeb" stroke="#78350f" stroke-width="2"/><path d="M27 18H31A3 3 0 0 1 31 24H27" stroke="#fffbeb" stroke-width="2.5"/><circle cx="15" cy="22" r="1.5" fill="#78350f"/><circle cx="21" cy="22" r="1.5" fill="#78350f"/><path d="M16.5 25Q18 26.8 19.5 25" stroke="#78350f" stroke-width="1.6" stroke-linecap="round"/></svg>`,
  blueprintCompass: `<svg width="28" height="28" viewBox="0 0 36 36" fill="none"><circle cx="18" cy="18" r="14" stroke="#7dd3fc" stroke-width="1.5" stroke-dasharray="3 2"/><line x1="18" y1="2" x2="18" y2="34" stroke="#e0f2fe" stroke-width="1"/><line x1="2" y1="18" x2="34" y2="18" stroke="#e0f2fe" stroke-width="1"/><polygon points="18,7 22,18 18,29 14,18" fill="none" stroke="#ffffff" stroke-width="1.8"/></svg>`,
  sakuraPetal: `<svg width="30" height="30" viewBox="0 0 40 40" fill="none"><g fill="#fce7f3" stroke="#be185d" stroke-width="1.3"><ellipse cx="20" cy="11" rx="5" ry="7"/><ellipse cx="29" cy="18" rx="5" ry="7" transform="rotate(72 29 18)"/><ellipse cx="26" cy="28" rx="5" ry="7" transform="rotate(144 26 28)"/><ellipse cx="14" cy="28" rx="5" ry="7" transform="rotate(216 14 28)"/><ellipse cx="11" cy="18" rx="5" ry="7" transform="rotate(288 11 18)"/></g><circle cx="20" cy="20" r="4" fill="#fb7185"/></svg>`,
  whale: `<svg width="34" height="28" viewBox="0 0 46 36" fill="none"><path d="M18 11C18 6 14 5 12 7M21 11C22 6 26 5 28 7" stroke="#bae6fd" stroke-width="2" stroke-linecap="round"/><path d="M6 20C6 13 13 11 22 11C31 11 35 16 35 21C35 27 29 29 20 29C11 29 6 26 6 20Z" fill="#e0f2fe" stroke="#0369a1" stroke-width="2"/><path d="M35 21C39 18 42 15 43 13C43 17 42 20 40 22C42 24 43 27 42 30C39 27 37 25 35 23" fill="#bae6fd" stroke="#0369a1" stroke-width="1.8" stroke-linejoin="round"/><circle cx="14" cy="20" r="1.8" fill="#0c4a6e"/><path d="M12 24Q16 26 19 24" stroke="#0369a1" stroke-width="1.6" stroke-linecap="round"/></svg>`,
  sun: `<svg width="28" height="28" viewBox="0 0 40 40" fill="none"><g stroke="#fde68a" stroke-width="2.2" stroke-linecap="round"><line x1="20" y1="4" x2="20" y2="9"/><line x1="20" y1="31" x2="20" y2="36"/><line x1="4" y1="20" x2="9" y2="20"/><line x1="31" y1="20" x2="36" y2="20"/><line x1="9" y1="9" x2="12.5" y2="12.5"/><line x1="27.5" y1="27.5" x2="31" y2="31"/><line x1="31" y1="9" x2="27.5" y2="12.5"/><line x1="12.5" y1="27.5" x2="9" y2="31"/></g><circle cx="20" cy="20" r="8" fill="#fef08a" stroke="#9a3412" stroke-width="1.8"/></svg>`,
  mochi: `<svg width="32" height="28" viewBox="0 0 44 38" fill="none"><ellipse cx="22" cy="23" rx="16" ry="11" fill="#ecfccb" stroke="#3f6212" stroke-width="2"/><ellipse cx="15" cy="25" rx="2.6" ry="1.5" fill="#fda4af"/><ellipse cx="29" cy="25" rx="2.6" ry="1.5" fill="#fda4af"/><circle cx="17.5" cy="22" r="1.8" fill="#1a2e05"/><circle cx="26.5" cy="22" r="1.8" fill="#1a2e05"/><path d="M20.5 25Q22 26.8 23.5 25" stroke="#3f6212" stroke-width="1.6" stroke-linecap="round"/><ellipse cx="26" cy="11" rx="5.5" ry="3" fill="#65a30d" transform="rotate(-24 26 11)" stroke="#3f6212" stroke-width="1.4"/></svg>`,
  cloud: `<svg width="34" height="28" viewBox="0 0 46 36" fill="none"><path d="M12 27H34A7 7 0 0 0 34 13A9 9 0 0 0 17 11A6.5 6.5 0 0 0 12 27Z" fill="#fff" stroke="#6d28d9" stroke-width="2"/><circle cx="19" cy="20" r="1.7" fill="#3b0764"/><circle cx="27" cy="20" r="1.7" fill="#3b0764"/><ellipse cx="15" cy="22.5" rx="2.2" ry="1.3" fill="#e9d5ff"/><ellipse cx="31" cy="22.5" rx="2.2" ry="1.3" fill="#e9d5ff"/><path d="M21.5 22.5Q23 24 24.5 22.5" stroke="#6d28d9" stroke-width="1.5" stroke-linecap="round"/></svg>`,
  terminalPrompt: `<svg width="28" height="28" viewBox="0 0 36 36" fill="none"><rect x="3" y="5" width="30" height="26" stroke="#22c55e" stroke-width="2"/><path d="M9 14L15 18L9 22" stroke="#4ade80" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><line x1="18" y1="22" x2="26" y2="22" stroke="#4ade80" stroke-width="2.4"/></svg>`,
  bamboo: `<svg width="28" height="28" viewBox="0 0 36 36" fill="none"><line x1="18" y1="3" x2="18" y2="33" stroke="currentColor" stroke-width="2.4"/><line x1="15" y1="12" x2="21" y2="12" stroke="currentColor" stroke-width="2"/><line x1="15" y1="23" x2="21" y2="23" stroke="currentColor" stroke-width="2"/><ellipse cx="25" cy="14" rx="5.5" ry="2.2" fill="currentColor" transform="rotate(-22 25 14)"/><ellipse cx="11" cy="20" rx="5.5" ry="2.2" fill="currentColor" transform="rotate(20 11 20)"/></svg>`,
  lemon: `<svg width="30" height="28" viewBox="0 0 40 38" fill="none"><ellipse cx="20" cy="19" rx="14" ry="12" fill="#fef08a" stroke="#ca8a04" stroke-width="2"/><ellipse cx="20" cy="19" rx="10" ry="8.5" fill="#fef9c3"/><circle cx="16" cy="18" r="1.6" fill="#713f12"/><circle cx="24" cy="18" r="1.6" fill="#713f12"/><path d="M18 22Q20 24 22 22" stroke="#713f12" stroke-width="1.6" stroke-linecap="round"/><ellipse cx="28" cy="7" rx="4.5" ry="2.4" fill="#22c55e" transform="rotate(-28 28 7)"/></svg>`,
  cherry: `<svg width="30" height="28" viewBox="0 0 40 38" fill="none"><path d="M14 25C15 15 20 8 24 5M27 25C26 16 25 10 24 5" stroke="#15803d" stroke-width="2.2" stroke-linecap="round"/><ellipse cx="28" cy="7" rx="4" ry="2" fill="#22c55e" transform="rotate(-20 28 7)"/><circle cx="13" cy="27" r="6.5" fill="#e11d48" stroke="#881337" stroke-width="1.8"/><circle cx="27" cy="27" r="6.5" fill="#e11d48" stroke="#881337" stroke-width="1.8"/><circle cx="11" cy="25" r="1.6" fill="#fff"/><circle cx="25" cy="25" r="1.6" fill="#fff"/></svg>`,
  camera: `<svg width="32" height="28" viewBox="0 0 44 38" fill="none"><rect x="6" y="10" width="32" height="22" rx="4" fill="#f8fafc" stroke="#1f2937" stroke-width="2"/><rect x="14" y="6" width="10" height="4" fill="#e2e8f0" stroke="#1f2937" stroke-width="1.8"/><circle cx="22" cy="21" r="7" fill="#38bdf8" stroke="#1f2937" stroke-width="2"/><circle cx="20" cy="19" r="2" fill="#fff"/><circle cx="32" cy="15" r="2" fill="#f43f5e"/></svg>`,
  mintCat: `<svg width="32" height="28" viewBox="0 0 44 38" fill="none"><polygon points="10,16 8,4 20,12" fill="#fff" stroke="#0f766e" stroke-width="2" stroke-linejoin="round"/><polygon points="34,16 36,4 24,12" fill="#fff" stroke="#0f766e" stroke-width="2" stroke-linejoin="round"/><polygon points="11.5,14 10.5,8 17,12" fill="#99f6e4"/><polygon points="32.5,14 33.5,8 27,12" fill="#99f6e4"/><ellipse cx="22" cy="23" rx="14" ry="11" fill="#fff" stroke="#0f766e" stroke-width="2"/><circle cx="17" cy="22" r="1.8" fill="#134e4a"/><circle cx="27" cy="22" r="1.8" fill="#134e4a"/><path d="M20.5 25.5L22 27L23.5 25.5" stroke="#0f766e" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  acorn: `<svg width="28" height="28" viewBox="0 0 38 38" fill="none"><path d="M19 4C21 4 22 6 21 9" stroke="#fef3c7" stroke-width="2.2" stroke-linecap="round"/><path d="M10 18C10 27 14 33 19 34C24 33 28 27 28 18Z" fill="#d97706" stroke="#451a03" stroke-width="2"/><path d="M8 18C8 11 13 8 19 8C25 8 30 11 30 18Z" fill="#78350f" stroke="#451a03" stroke-width="2"/></svg>`,
};

const ticketImg = (file, alt = '', h = 34) =>
  `<img src="./icons/tickets/${file}" alt="${alt}" class="ticket-mascot-img" style="height:${h}px;width:auto;display:block;object-fit:contain;">`;

const ticketForestPattern = (moon, tree1, tree2, opacity = 0.22) => {
  const enc = (c) => encodeURIComponent(c);
  return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='160' viewBox='0 0 180 160'%3E%3Ccircle cx='90' cy='34' r='16' fill='${enc(moon)}' fill-opacity='${opacity + 0.14}'/%3E%3Cpolygon points='30,160 55,90 80,160' fill='${enc(tree1)}' fill-opacity='${opacity}'/%3E%3Cpolygon points='36,120 55,66 74,120' fill='${enc(tree1)}' fill-opacity='${opacity}'/%3E%3Cpolygon points='110,160 140,86 170,160' fill='${enc(tree1)}' fill-opacity='${opacity}'/%3E%3Cpolygon points='118,118 140,60 162,118' fill='${enc(tree1)}' fill-opacity='${opacity}'/%3E%3Cpolygon points='62,160 92,98 122,160' fill='${enc(tree2)}' fill-opacity='${opacity + 0.05}'/%3E%3Cpolygon points='70,126 92,76 114,126' fill='${enc(tree2)}' fill-opacity='${opacity + 0.05}'/%3E%3C/svg%3E")`;
};

const ticketForestTile = (sky, moon, tree1, tree2) => {
  const enc = (c) => encodeURIComponent(c);
  return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='60' viewBox='0 0 120 60'%3E%3Crect width='120' height='60' fill='${enc(sky)}'/%3E%3Ccircle cx='28' cy='16' r='8' fill='${enc(moon)}'/%3E%3Cpolygon points='2,60 18,28 34,60' fill='${enc(tree1)}'/%3E%3Cpolygon points='38,60 58,22 78,60' fill='${enc(tree2)}'/%3E%3Cpolygon points='74,60 96,26 118,60' fill='${enc(tree1)}'/%3E%3C/svg%3E")`;
};

// 30 distinct themes (24 base + 6 official 2026 참사랑제 ticket themes)
export const THEMES = [
  {
    id: 'architect', name: '모노 아키텍트', tag: '기본 · 직각 미니멀',
    kicker: 'ARCHITECTURAL MINIMAL', mascot: MASCOTS.architect, classes: '',
    tileBg: '#f6f7f9', tilePattern: 'linear-gradient(to right, rgba(17,24,39,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(17,24,39,0.08) 1px, transparent 1px)', tileSize: '12px 12px', tileFg: '#111827',
    vars: {
      '--color-bg': '#f6f7f9', '--color-surface': '#ffffff', '--color-surface-solid': '#ffffff', '--color-surface-sub': '#f0f2f5',
      '--color-border': '#d4d8df', '--color-border-strong': '#111827', '--color-text': '#111827', '--color-text-muted': '#525b68',
      '--color-primary': '#111827', '--color-primary-hover': '#273244', '--color-primary-fg': '#ffffff', '--color-accent': '#1d4ed8',
      '--color-header-bg': '#111827', '--color-header-fg': '#ffffff',
      '--bg-pattern': 'linear-gradient(to right, rgba(17,24,39,0.04) 1px, transparent 1px), linear-gradient(to bottom, rgba(17,24,39,0.04) 1px, transparent 1px)', '--bg-size': '28px 28px',
      '--radius': '0px', '--btn-radius': '0px', '--chip-radius': '0px', '--border-w': '1px', '--border-style': 'solid',
      '--card-shadow': 'none', '--btn-shadow': 'none',
    },
  },
  {
    id: 'ribbon', name: '스트로베리 리본', tag: '깅엄 · 리본토끼',
    kicker: 'STRAWBERRY RIBBON', mascot: MASCOTS.ribbonBunny, classes: '',
    tileBg: '#fff0f3', tilePattern: 'repeating-linear-gradient(0deg, rgba(244,114,182,0.22) 0 8px, transparent 8px 16px), repeating-linear-gradient(90deg, rgba(244,114,182,0.22) 0 8px, transparent 8px 16px)', tileSize: '16px 16px', tileFg: '#9f1239',
    vars: {
      '--color-bg': '#fff5f7', '--color-surface': '#ffffff', '--color-surface-solid': '#ffffff', '--color-surface-sub': '#ffe4ec',
      '--color-border': '#f472b6', '--color-border-strong': '#be123c', '--color-text': '#3f1624', '--color-text-muted': '#7a4556',
      '--color-primary': '#e11d48', '--color-primary-hover': '#be123c', '--color-primary-fg': '#ffffff', '--color-accent': '#be123c',
      '--color-header-bg': '#e11d48', '--color-header-fg': '#ffffff',
      '--header-pattern': 'repeating-linear-gradient(90deg, rgba(255,255,255,0.16) 0 10px, transparent 10px 20px)',
      '--bg-pattern': 'repeating-linear-gradient(0deg, rgba(244,114,182,0.15) 0 12px, transparent 12px 24px), repeating-linear-gradient(90deg, rgba(244,114,182,0.15) 0 12px, transparent 12px 24px)', '--bg-size': '24px 24px',
      '--radius': '16px', '--btn-radius': '999px', '--chip-radius': '999px', '--border-w': '1.5px', '--border-style': 'dashed',
      '--card-shadow': '0 4px 12px rgba(225,29,72,0.08)', '--btn-shadow': '0 2px 0 #9f1239',
    },
  },
  {
    id: 'diary', name: '모눈 다이어리', tag: '스프링 · 테이프',
    kicker: 'STATIONERY NOTEBOOK', mascot: MASCOTS.diarySmile, classes: 'theme-spiral theme-tape',
    tileBg: '#fefce8', tilePattern: 'linear-gradient(to right, rgba(161,98,7,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(161,98,7,0.14) 1px, transparent 1px)', tileSize: '10px 10px', tileFg: '#713f12',
    vars: {
      '--color-bg': '#fffdf5', '--color-surface': '#ffffff', '--color-surface-solid': '#ffffff', '--color-surface-sub': '#fef9c3',
      '--color-border': '#d6c89c', '--color-border-strong': '#854d0e', '--color-text': '#292524', '--color-text-muted': '#57534e',
      '--color-primary': '#854d0e', '--color-primary-hover': '#713f12', '--color-primary-fg': '#fefce8', '--color-accent': '#c2410c',
      '--color-header-bg': '#fef08a', '--color-header-fg': '#422006',
      '--bg-pattern': 'linear-gradient(to right, rgba(120,113,108,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(120,113,108,0.14) 1px, transparent 1px)', '--bg-size': '18px 18px',
      '--radius': '6px', '--btn-radius': '6px', '--chip-radius': '999px', '--border-w': '1.5px', '--border-style': 'solid',
      '--card-shadow': '2px 2px 0 rgba(161,98,7,0.14)', '--btn-shadow': 'none',
    },
  },
  {
    id: 'brutal', name: '네오 브루탈리즘', tag: '하프톤 · 팝그림자',
    kicker: 'BOLD · POP · GRAPHIC', mascot: MASCOTS.brutalPop, classes: 'theme-pop',
    tileBg: '#fde047', tilePattern: 'radial-gradient(rgba(0,0,0,0.22) 1.4px, transparent 1.4px)', tileSize: '8px 8px', tileFg: '#111111',
    vars: {
      '--color-bg': '#a5f3fc', '--color-surface': '#ffffff', '--color-surface-solid': '#ffffff', '--color-surface-sub': '#fef08a',
      '--color-border': '#111111', '--color-border-strong': '#111111', '--color-text': '#111111', '--color-text-muted': '#27272a',
      '--color-primary': '#111111', '--color-primary-hover': '#27272a', '--color-primary-fg': '#fde047', '--color-accent': '#db2777',
      '--color-header-bg': '#facc15', '--color-header-fg': '#111111',
      '--bg-pattern': 'radial-gradient(rgba(17,17,17,0.18) 1.4px, transparent 1.4px)', '--bg-size': '14px 14px',
      '--radius': '0px', '--btn-radius': '0px', '--chip-radius': '0px', '--border-w': '2px', '--border-style': 'solid',
      '--card-shadow': '3px 3px 0 #111111', '--btn-shadow': '2px 2px 0 #111111',
    },
  },
  {
    id: 'glass', name: '글래스 오로라', tag: '반투명 · 오로라',
    kicker: 'FROSTED GLASS', mascot: MASCOTS.glassPrism, classes: 'theme-glass',
    tileBg: 'linear-gradient(135deg, #60a5fa, #a78bfa, #f472b6)', tilePattern: 'none', tileSize: '100% 100%', tileFg: '#1e1b4b',
    vars: {
      '--color-bg': '#e0e7ff', '--color-surface': 'rgba(255,255,255,0.72)', '--color-surface-solid': '#f8faff', '--color-surface-sub': 'rgba(255,255,255,0.85)',
      '--color-border': 'rgba(255,255,255,0.9)', '--color-border-strong': '#4f46e5', '--color-text': '#1e1b4b', '--color-text-muted': '#4338ca',
      '--color-primary': '#4f46e5', '--color-primary-hover': '#4338ca', '--color-primary-fg': '#ffffff', '--color-accent': '#4338ca',
      '--color-header-bg': 'rgba(255,255,255,0.52)', '--color-header-fg': '#1e1b4b',
      '--bg-pattern': 'radial-gradient(at 10% 15%, #93c5fd 0px, transparent 52%), radial-gradient(at 88% 10%, #f9a8d4 0px, transparent 48%), radial-gradient(at 78% 85%, #a7f3d0 0px, transparent 50%), radial-gradient(at 15% 88%, #c4b5fd 0px, transparent 52%)', '--bg-size': '100% 100%',
      '--radius': '16px', '--btn-radius': '999px', '--chip-radius': '999px', '--border-w': '1px', '--border-style': 'solid',
      '--card-shadow': '0 8px 20px rgba(30,27,75,0.08)', '--btn-shadow': '0 2px 8px rgba(79,70,229,0.2)',
    },
  },
  {
    id: 'pixel', name: '픽셀 아케이드', tag: '8비트 · 스캔라인',
    kicker: '8-BIT ARCADE MODE', mascot: MASCOTS.pixelSlime, classes: 'theme-pixel theme-dark',
    tileBg: '#141824', tilePattern: 'repeating-linear-gradient(0deg, rgba(74,222,128,0.1) 0 2px, transparent 2px 4px)', tileSize: '100% 4px', tileFg: '#4ade80',
    vars: {
      '--color-bg': '#101420', '--color-surface': '#182032', '--color-surface-solid': '#182032', '--color-surface-sub': '#24304a',
      '--color-border': '#4ade80', '--color-border-strong': '#4ade80', '--color-text': '#f0fdf4', '--color-text-muted': '#86efac',
      '--color-primary': '#22c55e', '--color-primary-hover': '#16a34a', '--color-primary-fg': '#052e16', '--color-accent': '#fde047',
      '--color-header-bg': '#1e293b', '--color-header-fg': '#4ade80',
      '--bg-pattern': 'repeating-linear-gradient(0deg, rgba(74,222,128,0.05) 0 2px, transparent 2px 4px), linear-gradient(to right, rgba(74,222,128,0.05) 1px, transparent 1px)', '--bg-size': '16px 4px, 16px 16px',
      '--radius': '0px', '--btn-radius': '0px', '--chip-radius': '0px', '--border-w': '2px', '--border-style': 'solid',
      '--card-shadow': 'none', '--btn-shadow': 'none',
    },
  },
  {
    id: 'clay', name: '클레이 파스텔', tag: '3D 쿠션 · 곰돌이',
    kicker: 'SOFT CLAYMORPHISM', mascot: MASCOTS.clayBear, classes: '',
    tileBg: '#ffedd5', tilePattern: 'radial-gradient(rgba(251,146,60,0.28) 2px, transparent 2px)', tileSize: '12px 12px', tileFg: '#9a3412',
    vars: {
      '--color-bg': '#fff1e6', '--color-surface': '#ffffff', '--color-surface-solid': '#ffffff', '--color-surface-sub': '#ffedd5',
      '--color-border': '#fed7aa', '--color-border-strong': '#ea580c', '--color-text': '#431407', '--color-text-muted': '#9a3412',
      '--color-primary': '#c2410c', '--color-primary-hover': '#9a3412', '--color-primary-fg': '#ffffff', '--color-accent': '#0284c7',
      '--color-header-bg': '#c2410c', '--color-header-fg': '#ffffff',
      '--bg-pattern': 'radial-gradient(rgba(251,146,60,0.2) 2px, transparent 2px)', '--bg-size': '22px 22px',
      '--radius': '20px', '--btn-radius': '14px', '--chip-radius': '999px', '--border-w': '1px', '--border-style': 'solid',
      '--card-shadow': 'inset -2px -2px 6px rgba(234,88,12,0.12), inset 2px 2px 6px rgba(255,255,255,0.9), 0 6px 14px rgba(234,88,12,0.12)', '--btn-shadow': '0 3px 0 #c2410c',
    },
  },
  {
    id: 'press', name: '레트로 호외 신문', tag: '이중액자 · 깃펜',
    kicker: 'EST. 2027 · DAILY EDITION', mascot: MASCOTS.pressQuill, classes: 'theme-masthead',
    tileBg: '#efe8d8', tilePattern: 'radial-gradient(rgba(28,25,23,0.1) 1px, transparent 1px)', tileSize: '6px 6px', tileFg: '#1c1917',
    vars: {
      '--color-bg': '#efe8d8', '--color-surface': '#faf6ec', '--color-surface-solid': '#faf6ec', '--color-surface-sub': '#e4dbc6',
      '--color-border': '#44403c', '--color-border-strong': '#1c1917', '--color-text': '#1c1917', '--color-text-muted': '#57534e',
      '--color-primary': '#1c1917', '--color-primary-hover': '#44403c', '--color-primary-fg': '#faf6ec', '--color-accent': '#7c2d12',
      '--color-header-bg': '#f6f1e5', '--color-header-fg': '#1c1917',
      '--bg-pattern': 'radial-gradient(rgba(28,25,23,0.06) 1px, transparent 1px)', '--bg-size': '7px 7px',
      '--radius': '0px', '--btn-radius': '0px', '--chip-radius': '0px', '--border-w': '3px', '--border-style': 'double',
      '--card-shadow': 'none', '--btn-shadow': 'none',
    },
  },
  {
    id: 'nightsky', name: '밤하늘 별자리', tag: '성도 패턴 · 초승달',
    kicker: 'STARLIGHT MODE', mascot: MASCOTS.moonStar, classes: 'theme-dark',
    tileBg: '#0f172a', tilePattern: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='48' height='48'%3E%3Cpath d='M8 10L26 18L36 8' stroke='%23fde68a' stroke-opacity='0.28' fill='none'/%3E%3Ccircle cx='8' cy='10' r='1.2' fill='%23fef08a'/%3E%3Ccircle cx='26' cy='18' r='1.5' fill='%23fef08a'/%3E%3C/svg%3E")`, tileSize: '48px 48px', tileFg: '#fef08a',
    vars: {
      '--color-bg': '#0b1224', '--color-surface': '#131c36', '--color-surface-solid': '#131c36', '--color-surface-sub': '#1f2b4f',
      '--color-border': 'rgba(253,230,138,0.34)', '--color-border-strong': '#fbbf24', '--color-text': '#f8fafc', '--color-text-muted': '#cbd5e1',
      '--color-primary': '#f59e0b', '--color-primary-hover': '#d97706', '--color-primary-fg': '#1e1b4b', '--color-accent': '#fde047',
      '--color-header-bg': '#17203d', '--color-header-fg': '#fef3c7',
      '--bg-pattern': `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='90' height='90'%3E%3Cpath d='M12 18L44 30L72 14M44 30L60 68' stroke='%23fde68a' stroke-opacity='0.14' fill='none'/%3E%3Ccircle cx='12' cy='18' r='1.4' fill='%23fef08a'/%3E%3Ccircle cx='44' cy='30' r='1.8' fill='%23fef08a'/%3E%3Ccircle cx='72' cy='14' r='1.2' fill='%23fff'/%3E%3C/svg%3E")`, '--bg-size': '90px 90px',
      '--radius': '14px', '--btn-radius': '999px', '--chip-radius': '999px', '--border-w': '1px', '--border-style': 'solid',
      '--card-shadow': '0 4px 16px rgba(0,0,0,0.3)', '--btn-shadow': 'none',
    },
  },
  {
    id: 'botanical', name: '보태니컬 허브', tag: '잎사귀 · 코티지',
    kicker: 'BOTANICAL JOURNAL', mascot: MASCOTS.botanicalLeaf, classes: '',
    tileBg: '#eaf2ec', tilePattern: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='36' height='36'%3E%3Cellipse cx='12' cy='18' rx='5' ry='2.5' fill='%232f6f4e' fill-opacity='0.15' transform='rotate(-35 12 18)'/%3E%3C/svg%3E")`, tileSize: '36px 36px', tileFg: '#14532d',
    vars: {
      '--color-bg': '#eff4ee', '--color-surface': '#fcfdf9', '--color-surface-solid': '#fcfdf9', '--color-surface-sub': '#e3ede2',
      '--color-border': '#adc4ae', '--color-border-strong': '#2f6f4e', '--color-text': '#1b2e24', '--color-text-muted': '#486655',
      '--color-primary': '#2f6f4e', '--color-primary-hover': '#166534', '--color-primary-fg': '#fefce8', '--color-accent': '#166534',
      '--color-header-bg': '#2f6f4e', '--color-header-fg': '#f0fdf4',
      '--bg-pattern': `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='64' height='64'%3E%3Cpath d='M16 48C22 36 28 24 38 14' stroke='%232f6f4e' stroke-opacity='0.1' fill='none'/%3E%3Cellipse cx='22' cy='34' rx='5.5' ry='2.6' fill='%232f6f4e' fill-opacity='0.09' transform='rotate(-40 22 34)'/%3E%3C/svg%3E")`, '--bg-size': '64px 64px',
      '--radius': '12px', '--btn-radius': '10px', '--chip-radius': '999px', '--border-w': '1.5px', '--border-style': 'solid',
      '--card-shadow': '0 2px 6px rgba(47,111,78,0.06)', '--btn-shadow': 'none',
    },
  },
  {
    id: 'cafe', name: '코지 카페', tag: '어닝 · 티켓점선',
    kicker: 'COZY COFFEE NOTE', mascot: MASCOTS.cafeMug, classes: 'theme-awning',
    tileBg: '#f6ede0', tilePattern: 'repeating-linear-gradient(90deg, rgba(111,78,55,0.12) 0 10px, transparent 10px 20px)', tileSize: '20px 20px', tileFg: '#451a03',
    vars: {
      '--color-bg': '#f5ebdd', '--color-surface': '#fffcf6', '--color-surface-solid': '#fffcf6', '--color-surface-sub': '#efe2d0',
      '--color-border': '#b89878', '--color-border-strong': '#5c3a21', '--color-text': '#2e1d12', '--color-text-muted': '#6b4d38',
      '--color-primary': '#6f4e37', '--color-primary-hover': '#5c3a21', '--color-primary-fg': '#fffbeb', '--color-accent': '#9a3412',
      '--color-header-bg': '#6f4e37', '--color-header-fg': '#fffbeb',
      '--header-pattern': 'repeating-linear-gradient(90deg, rgba(255,255,255,0.1) 0 14px, transparent 14px 28px)',
      '--bg-pattern': 'repeating-linear-gradient(90deg, rgba(111,78,55,0.05) 0 18px, transparent 18px 36px)', '--bg-size': '36px 36px',
      '--radius': '10px', '--btn-radius': '8px', '--chip-radius': '6px', '--border-w': '1.5px', '--border-style': 'dashed',
      '--card-shadow': '0 2px 5px rgba(92,58,33,0.07)', '--btn-shadow': 'none',
    },
  },
  {
    id: 'blueprint', name: '청사진 블루프린트', tag: '설계도 · 나침반',
    kicker: 'DWG NO. 2027-TN', mascot: MASCOTS.blueprintCompass, classes: 'theme-corners theme-dark',
    tileBg: '#0c3b6e', tilePattern: 'linear-gradient(to right, rgba(186,230,253,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(186,230,253,0.22) 1px, transparent 1px)', tileSize: '12px 12px', tileFg: '#e0f2fe',
    vars: {
      '--color-bg': '#0c3b6e', '--color-surface': '#0d4078', '--color-surface-solid': '#0a3361', '--color-surface-sub': '#12467f',
      '--color-border': 'rgba(125,211,252,0.58)', '--color-border-strong': '#bae6fd', '--color-text': '#f0f9ff', '--color-text-muted': '#bae6fd',
      '--color-primary': '#38bdf8', '--color-primary-hover': '#0ea5e9', '--color-primary-fg': '#082f49', '--color-accent': '#7dd3fc',
      '--color-header-bg': '#082a50', '--color-header-fg': '#e0f2fe',
      '--bg-pattern': 'linear-gradient(to right, rgba(186,230,253,0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(186,230,253,0.16) 1px, transparent 1px), linear-gradient(to right, rgba(186,230,253,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(186,230,253,0.06) 1px, transparent 1px)', '--bg-size': '48px 48px, 48px 48px, 12px 12px, 12px 12px',
      '--radius': '0px', '--btn-radius': '0px', '--chip-radius': '0px', '--border-w': '1px', '--border-style': 'solid',
      '--card-shadow': 'none', '--btn-shadow': 'none',
    },
  },
  // --- Brand-new 12 themes (#13 ~ #24) ---
  {
    id: 'sakura', name: '벚꽃 한옥', tag: '꽃잎 · 이중테두리',
    kicker: 'SPRING BLOSSOM', mascot: MASCOTS.sakuraPetal, classes: '',
    tileBg: '#fdf2f8', tilePattern: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='40'%3E%3Cellipse cx='12' cy='12' rx='4' ry='2.2' fill='%23f472b6' fill-opacity='0.28' transform='rotate(30 12 12)'/%3E%3Cellipse cx='30' cy='28' rx='3.5' ry='2' fill='%23f9a8d4' fill-opacity='0.35' transform='rotate(-25 30 28)'/%3E%3C/svg%3E")`, tileSize: '40px 40px', tileFg: '#831843',
    vars: {
      '--color-bg': '#fdf2f8', '--color-surface': '#ffffff', '--color-surface-solid': '#ffffff', '--color-surface-sub': '#fce7f3',
      '--color-border': '#db2777', '--color-border-strong': '#9d174d', '--color-text': '#4a0d29', '--color-text-muted': '#831843',
      '--color-primary': '#be185d', '--color-primary-hover': '#9d174d', '--color-primary-fg': '#ffffff', '--color-accent': '#be185d',
      '--color-header-bg': '#9d174d', '--color-header-fg': '#fdf2f8',
      '--bg-pattern': `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='70' height='70'%3E%3Cellipse cx='18' cy='16' rx='5' ry='2.6' fill='%23f472b6' fill-opacity='0.18' transform='rotate(35 18 16)'/%3E%3Cellipse cx='52' cy='46' rx='4.5' ry='2.4' fill='%23f9a8d4' fill-opacity='0.24' transform='rotate(-28 52 46)'/%3E%3C/svg%3E")`, '--bg-size': '70px 70px',
      '--radius': '10px', '--btn-radius': '999px', '--chip-radius': '999px', '--border-w': '3px', '--border-style': 'double',
      '--card-shadow': '0 2px 8px rgba(190,24,93,0.06)', '--btn-shadow': 'none',
    },
  },
  {
    id: 'ocean', name: '파도 서핑', tag: '물결 패턴 · 고래',
    kicker: 'BLUE WAVE CLUB', mascot: MASCOTS.whale, classes: '',
    tileBg: '#e0f2fe', tilePattern: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='20'%3E%3Cpath d='M0 10Q10 2 20 10T40 10' stroke='%230284c7' stroke-opacity='0.22' stroke-width='2' fill='none'/%3E%3C/svg%3E")`, tileSize: '40px 20px', tileFg: '#0c4a6e',
    vars: {
      '--color-bg': '#e0f2fe', '--color-surface': '#ffffff', '--color-surface-solid': '#ffffff', '--color-surface-sub': '#e0f2fe',
      '--color-border': '#38bdf8', '--color-border-strong': '#0369a1', '--color-text': '#0c4a6e', '--color-text-muted': '#0369a1',
      '--color-primary': '#0369a1', '--color-primary-hover': '#075985', '--color-primary-fg': '#ffffff', '--color-accent': '#0d9488',
      '--color-header-bg': '#0369a1', '--color-header-fg': '#f0f9ff',
      '--bg-pattern': `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='64' height='32'%3E%3Cpath d='M0 16Q16 4 32 16T64 16' stroke='%230284c7' stroke-opacity='0.13' stroke-width='2' fill='none'/%3E%3C/svg%3E")`, '--bg-size': '64px 32px',
      '--radius': '14px', '--btn-radius': '999px', '--chip-radius': '999px', '--border-w': '1.5px', '--border-style': 'solid',
      '--card-shadow': '0 4px 10px rgba(2,132,199,0.09)', '--btn-shadow': '0 3px 0 #075985',
    },
  },
  {
    id: 'sunset', name: '선셋 테라코타', tag: '사선노을 · 태양',
    kicker: 'GOLDEN HOUR', mascot: MASCOTS.sun, classes: '',
    tileBg: '#ffedd5', tilePattern: 'linear-gradient(135deg, #fed7aa 0%, #fecaca 100%)', tileSize: '100% 100%', tileFg: '#7c2d12',
    vars: {
      '--color-bg': '#fff7ed', '--color-surface': '#ffffff', '--color-surface-solid': '#ffffff', '--color-surface-sub': '#ffedd5',
      '--color-border': '#fb923c', '--color-border-strong': '#9a3412', '--color-text': '#431407', '--color-text-muted': '#9a3412',
      '--color-primary': '#c2410c', '--color-primary-hover': '#9a3412', '--color-primary-fg': '#fff7ed', '--color-accent': '#be123c',
      '--color-header-bg': '#c2410c', '--color-header-fg': '#fffbeb',
      '--header-pattern': 'linear-gradient(135deg, #ea580c 0%, #c2410c 55%, #be123c 100%)',
      '--bg-pattern': 'repeating-linear-gradient(135deg, rgba(251,146,60,0.08) 0 14px, transparent 14px 28px)', '--bg-size': '40px 40px',
      '--radius': '16px', '--btn-radius': '10px', '--chip-radius': '999px', '--border-w': '1.5px', '--border-style': 'solid',
      '--card-shadow': '0 4px 12px rgba(194,65,12,0.08)', '--btn-shadow': 'none',
    },
  },
  {
    id: 'matcha', name: '말차 모찌', tag: '스트라이프 · 모찌',
    kicker: 'MATCHA MOCHI HOUSE', mascot: MASCOTS.mochi, classes: '',
    tileBg: '#ecfccb', tilePattern: 'repeating-linear-gradient(45deg, rgba(101,163,13,0.12) 0 8px, transparent 8px 16px)', tileSize: '24px 24px', tileFg: '#365314',
    vars: {
      '--color-bg': '#f4f9e8', '--color-surface': '#ffffff', '--color-surface-solid': '#ffffff', '--color-surface-sub': '#e7f3cc',
      '--color-border': '#84cc16', '--color-border-strong': '#3f6212', '--color-text': '#1a2e05', '--color-text-muted': '#3f6212',
      '--color-primary': '#4d7c0f', '--color-primary-hover': '#3f6212', '--color-primary-fg': '#f7fee7', '--color-accent': '#15803d',
      '--color-header-bg': '#4d7c0f', '--color-header-fg': '#f7fee7',
      '--bg-pattern': 'repeating-linear-gradient(45deg, rgba(101,163,13,0.07) 0 12px, transparent 12px 24px)', '--bg-size': '34px 34px',
      '--radius': '20px', '--btn-radius': '999px', '--chip-radius': '999px', '--border-w': '2px', '--border-style': 'solid',
      '--card-shadow': '0 4px 0 rgba(77,124,15,0.18)', '--btn-shadow': '0 2px 0 #365314',
    },
  },
  {
    id: 'lavender', name: '라벤더 드림', tag: '구름 패턴 · 아기구름',
    kicker: 'LAVENDER CLOUD', mascot: MASCOTS.cloud, classes: '',
    tileBg: '#f3e8ff', tilePattern: 'radial-gradient(rgba(168,85,247,0.18) 6px, transparent 6px)', tileSize: '28px 28px', tileFg: '#581c87',
    vars: {
      '--color-bg': '#f5f0ff', '--color-surface': '#ffffff', '--color-surface-solid': '#ffffff', '--color-surface-sub': '#ede9fe',
      '--color-border': '#c4b5fd', '--color-border-strong': '#6d28d9', '--color-text': '#2e1065', '--color-text-muted': '#5b21b6',
      '--color-primary': '#7c3aed', '--color-primary-hover': '#6d28d9', '--color-primary-fg': '#ffffff', '--color-accent': '#6d28d9',
      '--color-header-bg': '#7c3aed', '--color-header-fg': '#f5f3ff',
      '--bg-pattern': `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='50'%3E%3Cpath d='M18 32H40A6 6 0 0 0 40 20A8 8 0 0 0 24 19A5.5 5.5 0 0 0 18 32Z' fill='%23c4b5fd' fill-opacity='0.24'/%3E%3C/svg%3E")`, '--bg-size': '80px 50px',
      '--radius': '18px', '--btn-radius': '999px', '--chip-radius': '999px', '--border-w': '1.5px', '--border-style': 'dashed',
      '--card-shadow': '0 4px 12px rgba(109,40,217,0.08)', '--btn-shadow': 'none',
    },
  },
  {
    id: 'terminal', name: '해커 터미널', tag: '블랙CRT · 프롬프트',
    kicker: 'ROOT@TEACHER-NOTE:~#', mascot: MASCOTS.terminalPrompt, classes: 'theme-terminal theme-dark',
    tileBg: '#030705', tilePattern: 'radial-gradient(rgba(34,197,94,0.22) 1px, transparent 1px)', tileSize: '8px 8px', tileFg: '#4ade80',
    vars: {
      '--color-bg': '#020604', '--color-surface': '#07120c', '--color-surface-solid': '#07120c', '--color-surface-sub': '#0d2217',
      '--color-border': '#15803d', '--color-border-strong': '#22c55e', '--color-text': '#dcfce7', '--color-text-muted': '#86efac',
      '--color-primary': '#22c55e', '--color-primary-hover': '#16a34a', '--color-primary-fg': '#020604', '--color-accent': '#4ade80',
      '--color-header-bg': '#050e09', '--color-header-fg': '#4ade80',
      '--bg-pattern': 'radial-gradient(rgba(34,197,94,0.12) 1px, transparent 1px)', '--bg-size': '14px 14px',
      '--radius': '0px', '--btn-radius': '0px', '--chip-radius': '0px', '--border-w': '1px', '--border-style': 'solid',
      '--card-shadow': '0 0 0 1px rgba(34,197,94,0.2)', '--btn-shadow': 'none',
    },
  },
  {
    id: 'hanji', name: '수묵 한지', tag: '전통 미색 · 대나무',
    kicker: 'KOREAN PAPER CLASSIC', mascot: MASCOTS.bamboo, classes: 'theme-hanji',
    tileBg: '#f3efe6', tilePattern: 'repeating-linear-gradient(0deg, rgba(68,64,60,0.06) 0 1px, transparent 1px 18px)', tileSize: '100% 18px', tileFg: '#292524',
    vars: {
      '--color-bg': '#f2ede2', '--color-surface': '#faf7f0', '--color-surface-solid': '#faf7f0', '--color-surface-sub': '#e7e0d2',
      '--color-border': '#b8afa0', '--color-border-strong': '#292524', '--color-text': '#1c1917', '--color-text-muted': '#57534e',
      '--color-primary': '#292524', '--color-primary-hover': '#44403c', '--color-primary-fg': '#faf7f0', '--color-accent': '#7f1d1d',
      '--color-header-bg': '#e9e2d4', '--color-header-fg': '#1c1917',
      '--bg-pattern': 'repeating-linear-gradient(0deg, rgba(68,64,60,0.035) 0 1px, transparent 1px 22px), repeating-linear-gradient(90deg, rgba(68,64,60,0.025) 0 1px, transparent 1px 44px)', '--bg-size': '44px 22px',
      '--radius': '2px', '--btn-radius': '2px', '--chip-radius': '2px', '--border-w': '1px', '--border-style': 'solid',
      '--card-shadow': 'none', '--btn-shadow': 'none',
    },
  },
  {
    id: 'lemon', name: '레몬 소다', tag: '탄산버블 · 레몬캐릭터',
    kicker: 'FRESH LEMON SODA', mascot: MASCOTS.lemon, classes: '',
    tileBg: '#fefce8', tilePattern: 'radial-gradient(circle, rgba(250,204,21,0.32) 4px, transparent 4.5px)', tileSize: '20px 20px', tileFg: '#713f12',
    vars: {
      '--color-bg': '#fefce8', '--color-surface': '#ffffff', '--color-surface-solid': '#ffffff', '--color-surface-sub': '#fef08a',
      '--color-border': '#eab308', '--color-border-strong': '#0d9488', '--color-text': '#1e293b', '--color-text-muted': '#475569',
      '--color-primary': '#0f766e', '--color-primary-hover': '#115e59', '--color-primary-fg': '#ffffff', '--color-accent': '#ca8a04',
      '--color-header-bg': '#facc15', '--color-header-fg': '#422006',
      '--bg-pattern': `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='60' height='60'%3E%3Ccircle cx='14' cy='16' r='5' fill='none' stroke='%23eab308' stroke-opacity='0.24' stroke-width='1.5'/%3E%3Ccircle cx='44' cy='40' r='8' fill='none' stroke='%2314b8a6' stroke-opacity='0.2' stroke-width='1.5'/%3E%3Ccircle cx='46' cy='14' r='3' fill='%23fde047' fill-opacity='0.4'/%3E%3C/svg%3E")`, '--bg-size': '60px 60px',
      '--radius': '14px', '--btn-radius': '999px', '--chip-radius': '999px', '--border-w': '2px', '--border-style': 'solid',
      '--card-shadow': '0 4px 0 rgba(234,179,8,0.28)', '--btn-shadow': '0 2px 0 #115e59',
    },
  },
  {
    id: 'checkered', name: '레트로 다이너', tag: '체커보드 · 체리',
    kicker: '50S RETRO DINER', mascot: MASCOTS.cherry, classes: 'theme-checkered',
    tileBg: '#ccfbf1', tilePattern: 'conic-gradient(#111 25%, #fff 0 50%, #111 0 75%, #fff 0)', tileSize: '14px 14px', tileFg: '#881337',
    vars: {
      '--color-bg': '#e6fffa', '--color-surface': '#ffffff', '--color-surface-solid': '#ffffff', '--color-surface-sub': '#ffe4e6',
      '--color-border': '#111827', '--color-border-strong': '#111827', '--color-text': '#111827', '--color-text-muted': '#374151',
      '--color-primary': '#e11d48', '--color-primary-hover': '#be123c', '--color-primary-fg': '#ffffff', '--color-accent': '#0d9488',
      '--color-header-bg': '#e11d48', '--color-header-fg': '#ffffff',
      '--bg-pattern': 'radial-gradient(rgba(13,148,136,0.12) 1.5px, transparent 1.5px)', '--bg-size': '18px 18px',
      '--radius': '8px', '--btn-radius': '999px', '--chip-radius': '6px', '--border-w': '2px', '--border-style': 'solid',
      '--card-shadow': '3px 3px 0 #0f766e', '--btn-shadow': '2px 2px 0 #111827',
    },
  },
  {
    id: 'polaroid', name: '폴라로이드 필름', tag: '필름구멍 · 카메라',
    kicker: 'FILM ROLL · 35MM', mascot: MASCOTS.camera, classes: 'theme-sprocket theme-polaroid',
    tileBg: '#e5e7eb', tilePattern: 'linear-gradient(to bottom, #1f2937 0 12px, #e5e7eb 12px 100%)', tileSize: '100% 100%', tileFg: '#1f2937',
    vars: {
      '--color-bg': '#e5e7eb', '--color-surface': '#ffffff', '--color-surface-solid': '#ffffff', '--color-surface-sub': '#f3f4f6',
      '--color-border': '#d1d5db', '--color-border-strong': '#1f2937', '--color-text': '#111827', '--color-text-muted': '#4b5563',
      '--color-primary': '#1f2937', '--color-primary-hover': '#374151', '--color-primary-fg': '#ffffff', '--color-accent': '#0284c7',
      '--color-header-bg': '#1f2937', '--color-header-fg': '#f9fafb',
      '--bg-pattern': 'none', '--bg-size': 'auto',
      '--radius': '2px', '--btn-radius': '2px', '--chip-radius': '2px', '--border-w': '1px', '--border-style': 'solid',
      '--card-shadow': '0 4px 10px rgba(0,0,0,0.08)', '--btn-shadow': 'none',
    },
  },
  {
    id: 'catmint', name: '민트 고양이', tag: '발자국 · 민트냥',
    kicker: 'MINT KITTY NOTES', mascot: MASCOTS.mintCat, classes: '',
    tileBg: '#f0fdfa', tilePattern: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='40'%3E%3Ccircle cx='18' cy='22' r='4' fill='%2314b8a6' fill-opacity='0.22'/%3E%3Ccircle cx='13' cy='16' r='2' fill='%2314b8a6' fill-opacity='0.22'/%3E%3Ccircle cx='18' cy='14' r='2' fill='%2314b8a6' fill-opacity='0.22'/%3E%3Ccircle cx='23' cy='16' r='2' fill='%2314b8a6' fill-opacity='0.22'/%3E%3C/svg%3E")`, tileSize: '40px 40px', tileFg: '#134e4a',
    vars: {
      '--color-bg': '#f0fdfa', '--color-surface': '#ffffff', '--color-surface-solid': '#ffffff', '--color-surface-sub': '#ccfbf1',
      '--color-border': '#2dd4bf', '--color-border-strong': '#0f766e', '--color-text': '#134e4a', '--color-text-muted': '#0f766e',
      '--color-primary': '#0f766e', '--color-primary-hover': '#115e59', '--color-primary-fg': '#f0fdfa', '--color-accent': '#0d9488',
      '--color-header-bg': '#0f766e', '--color-header-fg': '#f0fdfa',
      '--bg-pattern': `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='66' height='66'%3E%3Cg fill='%2314b8a6' fill-opacity='0.14'%3E%3Ccircle cx='22' cy='26' r='4.2'/%3E%3Ccircle cx='16' cy='19' r='2'/%3E%3Ccircle cx='22' cy='16.5' r='2'/%3E%3Ccircle cx='28' cy='19' r='2'/%3E%3C/g%3E%3C/svg%3E")`, '--bg-size': '66px 66px',
      '--radius': '16px', '--btn-radius': '999px', '--chip-radius': '999px', '--border-w': '1.5px', '--border-style': 'solid',
      '--card-shadow': '0 4px 10px rgba(15,118,110,0.08)', '--btn-shadow': '0 2px 0 #115e59',
    },
  },
  {
    id: 'autumn', name: '가을 단풍북', tag: '코듀로이 · 도토리',
    kicker: 'AUTUMN BOOKCLUB', mascot: MASCOTS.acorn, classes: '',
    tileBg: '#fef3c7', tilePattern: 'repeating-linear-gradient(90deg, rgba(180,83,9,0.12) 0 3px, transparent 3px 9px)', tileSize: '9px 9px', tileFg: '#78350f',
    vars: {
      '--color-bg': '#fbf3e4', '--color-surface': '#fffcf5', '--color-surface-solid': '#fffcf5', '--color-surface-sub': '#f5e1bf',
      '--color-border': '#b45309', '--color-border-strong': '#7c2d12', '--color-text': '#451a03', '--color-text-muted': '#78350f',
      '--color-primary': '#9a3412', '--color-primary-hover': '#7c2d12', '--color-primary-fg': '#fffbeb', '--color-accent': '#b45309',
      '--color-header-bg': '#7c2d12', '--color-header-fg': '#fef3c7',
      '--bg-pattern': 'repeating-linear-gradient(90deg, rgba(180,83,9,0.055) 0 2px, transparent 2px 10px)', '--bg-size': '10px 10px',
      '--radius': '8px', '--btn-radius': '6px', '--chip-radius': '6px', '--border-w': '3px', '--border-style': 'double',
      '--card-shadow': '0 2px 6px rgba(124,45,18,0.07)', '--btn-shadow': 'none',
    },
  },
  // --- 2026 참사랑제 공식 티켓 테마 6종 (개별 5종 + 올스타 1종) ---
  {
    id: 'cham-robot', name: '참사랑제 · 로봇', tag: '혼자 걷지 않을 거예요',
    kicker: '2026 참사랑제 · TICKET 01', mascot: ticketImg('char_robot.png', '로봇', 52), classes: 'theme-ticket',
    tileBg: '#a8cfe1', tilePattern: ticketForestTile('#a8cfe1', '#fef9e9', '#759264', '#c2d780'), tileSize: 'cover', tileFg: '#283d22',
    vars: {
      '--color-bg': '#d7eaf3', '--color-surface': '#fffcf7', '--color-surface-solid': '#fffcf7', '--color-surface-sub': '#eaf3dc',
      '--color-border': '#759264', '--color-border-strong': '#4d6b3d', '--color-text': '#1f2e1a', '--color-text-muted': '#475c3e',
      '--color-primary': '#587846', '--color-primary-hover': '#435e35', '--color-primary-fg': '#fef9e9', '--color-accent': '#3b7391',
      '--color-header-bg': '#587846', '--color-header-fg': '#fef9e9',
      '--header-pattern': 'linear-gradient(120deg, #587846 0%, #6f94a8 100%)',
      '--bg-pattern': ticketForestPattern('#fef9e9', '#759264', '#c2d780', 0.24), '--bg-size': '180px 160px',
      '--radius': '10px', '--btn-radius': '8px', '--chip-radius': '999px', '--border-w': '1.5px', '--border-style': 'solid',
      '--card-shadow': '0 3px 0 rgba(117,146,100,0.22)', '--btn-shadow': '0 2px 0 #3a522c',
    },
  },
  {
    id: 'cham-detective', name: '참사랑제 · 탐정', tag: '주의 자녀로 산다는 것은',
    kicker: '2026 참사랑제 · TICKET 02', mascot: ticketImg('char_detective.png', '탐정', 52), classes: 'theme-ticket',
    tileBg: '#b36137', tilePattern: ticketForestTile('#b36137', '#e4a156', '#6f5033', '#442c21'), tileSize: 'cover', tileFg: '#fef3c7',
    vars: {
      '--color-bg': '#ebd6c5', '--color-surface': '#fffaf2', '--color-surface-solid': '#fffaf2', '--color-surface-sub': '#f4e3ce',
      '--color-border': '#8c5a37', '--color-border-strong': '#442c21', '--color-text': '#2e1c13', '--color-text-muted': '#63412c',
      '--color-primary': '#944a27', '--color-primary-hover': '#70351a', '--color-primary-fg': '#fef3c7', '--color-accent': '#b36137',
      '--color-header-bg': '#6f3e24', '--color-header-fg': '#fef6e4',
      '--header-pattern': 'linear-gradient(120deg, #442c21 0%, #b36137 100%)',
      '--bg-pattern': ticketForestPattern('#e4a156', '#6f5033', '#442c21', 0.16), '--bg-size': '180px 160px',
      '--radius': '8px', '--btn-radius': '6px', '--chip-radius': '6px', '--border-w': '1.5px', '--border-style': 'solid',
      '--card-shadow': '0 3px 0 rgba(68,44,33,0.18)', '--btn-shadow': '0 2px 0 #3a2318',
    },
  },
  {
    id: 'cham-goatcrab', name: '참사랑제 · 양&꽃게', tag: '가장 좋은 것을 주시는 하나님',
    kicker: '2026 참사랑제 · TICKET 03', mascot: ticketImg('char_goat_crab.png', '양과 꽃게', 52), classes: 'theme-ticket theme-dark',
    tileBg: '#0b1a29', tilePattern: ticketForestTile('#0b1a29', '#e2ddc5', '#1a4231', '#2c674d'), tileSize: 'cover', tileFg: '#e2ddc5',
    vars: {
      '--color-bg': '#0b1a29', '--color-surface': '#13273a', '--color-surface-solid': '#13273a', '--color-surface-sub': '#1c3b3a',
      '--color-border': '#407a5f', '--color-border-strong': '#e2ddc5', '--color-text': '#f4f1df', '--color-text-muted': '#c8d6cc',
      '--color-primary': '#2c674d', '--color-primary-hover': '#3b8262', '--color-primary-fg': '#fefce8', '--color-accent': '#e4a156',
      '--color-header-bg': '#0f292b', '--color-header-fg': '#f4f1df',
      '--header-pattern': 'linear-gradient(120deg, #0b1a29 0%, #1f4f3c 100%)',
      '--bg-pattern': ticketForestPattern('#e2ddc5', '#1a4231', '#2c674d', 0.24), '--bg-size': '180px 160px',
      '--radius': '10px', '--btn-radius': '8px', '--chip-radius': '999px', '--border-w': '1.5px', '--border-style': 'solid',
      '--card-shadow': '0 4px 14px rgba(0,0,0,0.3)', '--btn-shadow': 'none',
    },
  },
  {
    id: 'cham-momdaughter', name: '참사랑제 · 엄마와 딸', tag: '같이 걸어가기',
    kicker: '2026 참사랑제 · TICKET 04', mascot: ticketImg('char_mom_daughter.png', '엄마와 딸', 52), classes: 'theme-ticket',
    tileBg: '#b4cdd3', tilePattern: ticketForestTile('#b4cdd3', '#dfebf2', '#7a8e9f', '#404d58'), tileSize: 'cover', tileFg: '#1e2c37',
    vars: {
      '--color-bg': '#d8e6ea', '--color-surface': '#fbfdfe', '--color-surface-solid': '#fbfdfe', '--color-surface-sub': '#e4edf1',
      '--color-border': '#7a8e9f', '--color-border-strong': '#1e2c37', '--color-text': '#1e2c37', '--color-text-muted': '#405361',
      '--color-primary': '#324656', '--color-primary-hover': '#1e2c37', '--color-primary-fg': '#dfebf2', '--color-accent': '#9f3f58',
      '--color-header-bg': '#324656', '--color-header-fg': '#eef5f8',
      '--header-pattern': 'linear-gradient(120deg, #1e2c37 0%, #5b7282 100%)',
      '--bg-pattern': ticketForestPattern('#dfebf2', '#7a8e9f', '#404d58', 0.19), '--bg-size': '180px 160px',
      '--radius': '10px', '--btn-radius': '8px', '--chip-radius': '999px', '--border-w': '1.5px', '--border-style': 'solid',
      '--card-shadow': '0 3px 0 rgba(30,44,55,0.14)', '--btn-shadow': '0 2px 0 #18232c',
    },
  },
  {
    id: 'cham-jesus', name: '참사랑제 · 발걸음', tag: '예수님과 함께',
    kicker: '2026 참사랑제 · TICKET 05', mascot: ticketImg('char_jesus.png', '예수님', 52), classes: 'theme-ticket',
    tileBg: '#d6b4d4', tilePattern: ticketForestTile('#d6b4d4', '#fef3f5', '#bcc2e2', '#bd95bc'), tileSize: 'cover', tileFg: '#4c264a',
    vars: {
      '--color-bg': '#f2e2f0', '--color-surface': '#fffafc', '--color-surface-solid': '#fffafc', '--color-surface-sub': '#f5e4ee',
      '--color-border': '#b588b3', '--color-border-strong': '#784476', '--color-text': '#3a1f39', '--color-text-muted': '#6e456c',
      '--color-primary': '#875185', '--color-primary-hover': '#6e3f6c', '--color-primary-fg': '#fef3f5', '--color-accent': '#9e2a2b',
      '--color-header-bg': '#875185', '--color-header-fg': '#fef3f5',
      '--header-pattern': 'linear-gradient(120deg, #875185 0%, #c091bc 100%)',
      '--bg-pattern': ticketForestPattern('#fef3f5', '#bcc2e2', '#bd95bc', 0.24), '--bg-size': '180px 160px',
      '--radius': '14px', '--btn-radius': '999px', '--chip-radius': '999px', '--border-w': '1.5px', '--border-style': 'solid',
      '--card-shadow': '0 3px 10px rgba(135,81,133,0.12)', '--btn-shadow': '0 2px 0 #5b3359',
    },
  },
  {
    id: 'cham-allstar', name: '참사랑제 올스타 (5종)', tag: '캐릭터 5종 + 배경 1~5 선택',
    kicker: '너의 길을 여호와께 맡기라', mascot: '',
    paradeSrc: './icons/tickets/char_all_5.png',
    classes: 'theme-ticket theme-allstar',
    tileBg: '#d7eaf3',
    tilePattern: ticketForestTile('#a8cfe1', '#fef9e9', '#759264', '#c2d780'), tileSize: 'cover', tileFg: '#1f2937',
    tileOverlay: './icons/tickets/char_all_5.png',
    vars: {
      '--color-bg': '#d7eaf3', '--color-surface': '#fffcf7', '--color-surface-solid': '#fffcf7', '--color-surface-sub': '#eaf3dc',
      '--color-border': '#759264', '--color-border-strong': '#4d6b3d', '--color-text': '#1f2e1a', '--color-text-muted': '#475c3e',
      '--color-primary': '#587846', '--color-primary-hover': '#435e35', '--color-primary-fg': '#fef9e9', '--color-accent': '#3b7391',
      '--color-header-bg': '#587846', '--color-header-fg': '#fef9e9',
      '--header-pattern': 'linear-gradient(120deg, #587846 0%, #6f94a8 100%)',
      '--bg-pattern': ticketForestPattern('#fef9e9', '#759264', '#c2d780', 0.24), '--bg-size': '180px 160px',
      '--radius': '10px', '--btn-radius': '8px', '--chip-radius': '999px', '--border-w': '1.5px', '--border-style': 'solid',
      '--card-shadow': '0 3px 0 rgba(117,146,100,0.22)', '--btn-shadow': '0 2px 0 #3a522c',
    },
  },
];

const THEME_BY_ID = new Map(THEMES.map((t) => [t.id, t]));
const FONT_BY_ID = new Map(FONT_OPTIONS.map((f) => [f.id, f]));

const DENSITY_MAP = {
  compact: { cardPad: '9px 10px', cellPad: '4px 6px' },
  normal: { cardPad: '14px', cellPad: '7px 8px' },
  airy: { cardPad: '18px 16px', cellPad: '10px 11px' },
};

const ALL_THEME_CLASSES = [
  'theme-spiral', 'theme-tape', 'theme-pop', 'theme-glass', 'theme-pixel',
  'theme-masthead', 'theme-awning', 'theme-corners', 'theme-dark',
  'theme-terminal', 'theme-hanji', 'theme-checkered', 'theme-sprocket', 'theme-polaroid',
  'theme-ticket', 'theme-allstar',
];

export function loadAppearance() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...APPEARANCE_DEFAULTS };
    const parsed = JSON.parse(raw);
    return {
      ...APPEARANCE_DEFAULTS,
      ...parsed,
      themeId: THEME_BY_ID.has(parsed.themeId) ? parsed.themeId : APPEARANCE_DEFAULTS.themeId,
      fontId: FONT_BY_ID.has(parsed.fontId) ? parsed.fontId : APPEARANCE_DEFAULTS.fontId,
    };
  } catch {
    return { ...APPEARANCE_DEFAULTS };
  }
}

export function saveAppearance(next) {
  const merged = { ...APPEARANCE_DEFAULTS, ...next };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
  } catch {
    // ignore storage quota errors
  }
  applyAppearance(merged);
  return merged;
}

export function getActiveTheme(appearance = null) {
  const cur = appearance || loadAppearance();
  return THEME_BY_ID.get(cur.themeId) || THEMES[0];
}

function ensureWebFontLoaded(fontObj) {
  if (!fontObj?.href) return;
  const id = `tn-webfont-${fontObj.id}`;
  if (document.getElementById(id)) return;
  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = fontObj.href;
  document.head.appendChild(link);
}

export function ensureAllWebFontsLoaded() {
  for (const f of FONT_OPTIONS) {
    ensureWebFontLoaded(f);
  }
}

export function applyAppearance(appearance = null) {
  const cur = appearance || loadAppearance();
  const theme = THEME_BY_ID.get(cur.themeId) || THEMES[0];
  const font = FONT_BY_ID.get(cur.fontId) || FONT_OPTIONS[0];
  const density = DENSITY_MAP[cur.density] || DENSITY_MAP.normal;
  const root = document.documentElement;

  ensureWebFontLoaded(font);

  // Reset optional vars before applying
  root.style.setProperty('--header-pattern', 'none');

  // 올스타(5종) 테마는 선택한 1~5번 티켓 배경 팔레트를 그대로 사용
  const isAllstar = theme.id === 'cham-allstar';
  const bgSourceTheme = isAllstar
    ? THEME_BY_ID.get(cur.allstarBgId) || THEME_BY_ID.get('cham-robot') || theme
    : theme;

  for (const [k, v] of Object.entries(bgSourceTheme.vars)) {
    root.style.setProperty(k, v);
  }

  if (!cur.showPattern) {
    root.style.setProperty('--bg-pattern', 'none');
    root.style.setProperty('--header-pattern', 'none');
  }

  const effectiveClasses = isAllstar
    ? `${bgSourceTheme.classes || ''} theme-allstar`.trim()
    : theme.classes || '';
  const isDark = effectiveClasses.includes('theme-dark');
  if (cur.highContrast) {
    root.style.setProperty('--color-text', isDark ? '#ffffff' : '#000000');
    root.style.setProperty('--color-text-muted', isDark ? '#f1f5f9' : '#1f2937');
  }

  const scaledSize = Math.round(Number(cur.fontSize || 15) * (font.scale || 1) * 10) / 10;
  root.style.setProperty('--font-sans', font.family);
  root.style.setProperty('--base-font-size', `${scaledSize}px`);
  root.style.setProperty('--base-line-height', String(cur.lineHeight || 1.5));
  root.style.setProperty('--base-letter-spacing', `${Number(cur.letterSpacing ?? -0.01)}em`);
  root.style.setProperty('--card-pad', density.cardPad);
  root.style.setProperty('--cell-pad', density.cellPad);
  root.style.setProperty('--table-num-variant', cur.tabularNums ? 'tabular-nums' : 'normal');

  root.dataset.themeId = theme.id;
  root.dataset.mascot = cur.showMascot ? 'on' : 'off';
  root.dataset.pattern = cur.showPattern ? 'on' : 'off';

  root.classList.remove(...ALL_THEME_CLASSES);
  if (effectiveClasses) {
    root.classList.add(...effectiveClasses.split(/\s+/).filter(Boolean));
  }

  // Update theme-color meta for mobile browser bar
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', bgSourceTheme.vars['--color-header-bg'] || '#111827');

  // Sync live header mascot, kicker, and 5-character parade strip if shell is mounted
  const mascotSlot = document.getElementById('hdr-mascot-slot');
  if (mascotSlot) {
    const show = cur.showMascot && Boolean(theme.mascot);
    mascotSlot.innerHTML = show ? theme.mascot : '';
    mascotSlot.hidden = !show;
  }
  const paradeSlot = document.getElementById('hdr-parade-strip');
  if (paradeSlot) {
    const showParade = cur.showMascot && Boolean(theme.paradeSrc);
    paradeSlot.innerHTML = showParade
      ? `<img src="${theme.paradeSrc}" alt="참사랑제 5종 캐릭터" class="ticket-parade-img">`
      : '';
    paradeSlot.hidden = !showParade;
  }
  const kickerEl = document.getElementById('hdr-kicker');
  if (kickerEl) {
    kickerEl.textContent = theme.kicker;
  }
}
