import { state } from '../core/state.js';
import { addDays, getTodayStr, getWeekSundayForDate } from '../core/date-utils.js';
import { computeBibleStatsForStudent } from '../core/stats-utils.js';
import { loadAllBibleReading, setBibleReading } from '../services/db-service.js';
import { escapeHtml, showToast } from './components.js';

export async function renderBibleView(container, params) {
  container.innerHTML = `<div class="card"><p class="card-desc">성경읽기표를 불러오는 중...</p></div>`;

  const myClass =
    state.activeMember?.class_name ||
    state.membersById.get(state.activeMember?.id)?.class_name ||
    '';
  const allRecords = await loadAllBibleReading();
  let subMode = params.get('sub') || 'daily'; // daily | stats
  let selectedDate = params.get('date') || getTodayStr();
  let selectedClass = params.get('class') || myClass || 'ALL';
  let search = params.get('search') || '';

  const render = () => {
    const classes = [...new Set(state.students.map((s) => s.class_name).filter(Boolean))].sort((a, b) => {
      if (a === myClass) return -1;
      if (b === myClass) return 1;
      return a.localeCompare(b, 'ko');
    });
    const weekSunday = getWeekSundayForDate(selectedDate);

    container.innerHTML = `
      <div class="subtabs">
        <button type="button" class="subtab-btn ${subMode === 'daily' ? 'active' : ''}" data-sub="daily">일별 · 주간 체크</button>
        <button type="button" class="subtab-btn ${subMode === 'stats' ? 'active' : ''}" data-sub="stats">전체 · 분반별 · 학생별 통계</button>
      </div>

      <div class="card">
        <div class="toolbar">
          <button type="button" class="btn btn-secondary btn-sm" id="b-prev-week" title="이전 주">◀</button>
          <input id="b-date" type="date" value="${escapeHtml(selectedDate)}">
          <button type="button" class="btn btn-secondary btn-sm" id="b-next-week" title="다음 주">▶</button>
          <button type="button" class="btn btn-secondary btn-sm" id="b-today">오늘</button>
          <select id="b-class">
            <option value="ALL" ${selectedClass === 'ALL' ? 'selected' : ''}>전체 분반</option>
            ${classes.map((c) => `<option value="${escapeHtml(c)}" ${selectedClass === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
          </select>
          <input id="b-search" type="search" placeholder="학생 이름 검색" value="${escapeHtml(search)}" style="flex:1;min-width:140px;">
        </div>
        <p class="card-desc" id="bible-week-note">※ 주일 기준(${weekSunday})으로 함께 저장되어 향후 달란트 통장 주간 포인트 지급에 바로 연동됩니다.</p>
      </div>

      <div id="bible-body"></div>
    `;

    container.querySelectorAll('[data-sub]').forEach((b) => {
      b.addEventListener('click', () => {
        subMode = b.dataset.sub;
        container.querySelectorAll('[data-sub]').forEach((el) => {
          el.classList.toggle('active', el.dataset.sub === subMode);
        });
        renderBody();
      });
    });
    const setDateAndRedraw = (nextDate) => {
      if (!nextDate) return;
      selectedDate = nextDate;
      const dateInput = container.querySelector('#b-date');
      if (dateInput) dateInput.value = selectedDate;
      const noteEl = container.querySelector('#bible-week-note');
      if (noteEl) {
        noteEl.textContent = `※ 주일 기준(${getWeekSundayForDate(selectedDate)})으로 함께 저장되어 향후 달란트 통장 주간 포인트 지급에 바로 연동됩니다.`;
      }
      renderBody();
    };
    container.querySelector('#b-date')?.addEventListener('change', (e) => {
      setDateAndRedraw(e.target.value);
    });
    container.querySelector('#b-prev-week')?.addEventListener('click', () => {
      setDateAndRedraw(addDays(selectedDate, -7));
    });
    container.querySelector('#b-next-week')?.addEventListener('click', () => {
      setDateAndRedraw(addDays(selectedDate, 7));
    });
    container.querySelector('#b-today')?.addEventListener('click', () => {
      setDateAndRedraw(getTodayStr());
    });
    container.querySelector('#b-class')?.addEventListener('change', (e) => {
      selectedClass = e.target.value;
      renderBody();
    });
    container.querySelector('#b-search')?.addEventListener('input', (e) => {
      search = e.target.value;
      renderBody();
    });

    renderBody();
  };

  const renderBody = () => {
    const classes = [...new Set(state.students.map((s) => s.class_name).filter(Boolean))].sort((a, b) => {
      if (a === myClass) return -1;
      if (b === myClass) return 1;
      return a.localeCompare(b, 'ko');
    });
    const activeYr = state.activeYear || 2027;
    const activeYrPrefix = `${activeYr}-`;
    const recMap = new Map();
    const byStudent = new Map();
    const allTrackedDates = new Set();

    for (const r of allRecords) {
      recMap.set(`${r.student_id}_${r.read_date}`, r);
      if (String(r.read_date || '').startsWith(activeYrPrefix)) {
        if (!byStudent.has(r.student_id)) byStudent.set(r.student_id, []);
        byStudent.get(r.student_id).push(r);
        if (r.is_read) allTrackedDates.add(r.read_date);
      }
    }

    const weekSunday = getWeekSundayForDate(selectedDate);
    // 선택 날짜가 속한 주(월~일 7일)
    const weekDates = [];
    for (let i = -6; i <= 0; i++) weekDates.push(addDays(weekSunday, i));

    const q = search.trim().toLowerCase();
    const filteredStudents = state.students.filter((st) => {
      if (selectedClass !== 'ALL' && st.class_name !== selectedClass) return false;
      if (q && !st.name.toLowerCase().includes(q) && !st.class_name.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    // 전체 통계 분모: 기준 연도 1월 1일 ~ 오늘까지 경과 일수 (최소 1일)
    const today = getTodayStr();
    const yrStartStr = `${activeYr}-01-01`;
    const yrEndStr = `${activeYr}-12-31`;
    const clampedToday = today < yrStartStr ? yrStartStr : today > yrEndStr ? yrEndStr : today;
    const startYearDate = new Date(yrStartStr + 'T00:00:00Z');
    const nowD = new Date(clampedToday + 'T00:00:00Z');
    const elapsedDays = Math.max(1, Math.floor((nowD - startYearDate) / 86400000) + 1);

    const bodyEl = container.querySelector('#bible-body');
    if (!bodyEl) return;

    if (subMode === 'daily') {
      const dowNames = ['월', '화', '수', '목', '금', '토', '주일'];
      bodyEl.innerHTML = `
        <div class="table-wrap">
          <table class="data-table bible-table">
            <thead>
              <tr>
                <th class="sticky-col">학생</th>
                <th>분반</th>
                ${weekDates
                  .map(
                    (d, idx) =>
                      `<th style="text-align:center;${d === selectedDate ? 'background:#111827;color:#fff;' : ''}">${dowNames[idx]}<br>${d.slice(5)}</th>`,
                  )
                  .join('')}
                <th style="text-align:center;">주간합계</th>
              </tr>
            </thead>
            <tbody>
              ${(() => {
                const renderRow = (st) => {
                  let wkCnt = 0;
                  const cells = weekDates
                    .map((d) => {
                      const rec = recMap.get(`${st.id}_${d}`);
                      const isRead = Boolean(rec?.is_read);
                      const settled = Boolean(rec?.talent_settled);
                      if (isRead) wkCnt++;
                      return `
                        <td style="text-align:center;">
                          <button
                            type="button"
                            class="seg-btn ${isRead ? 'active' : ''}"
                            data-bible-sid="${st.id}"
                            data-bible-date="${d}"
                            data-bible-read="${isRead}"
                            data-bible-settled="${settled ? '1' : '0'}"
                            ${settled ? 'disabled title="달란트 정산 완료 — 수정 불가"' : ''}
                          >${isRead ? 'O' : '-'}${settled ? '·정산' : ''}</button>
                        </td>
                      `;
                    })
                    .join('');
                  return `
                    <tr data-bible-row="${st.id}">
                      <td class="sticky-col" style="white-space:nowrap;"><strong>${escapeHtml(st.name)}</strong>${st.gender ? `(${st.gender})` : ''}</td>
                      <td style="white-space:nowrap;">${escapeHtml(st.class_name)}</td>
                      ${cells}
                      <td style="text-align:center;font-weight:700;white-space:nowrap;" data-bible-sum="${st.id}">${wkCnt} / 7</td>
                    </tr>
                  `;
                };

                if (selectedClass !== 'ALL') {
                  return filteredStudents.map(renderRow).join('');
                }
                const classOrder = [...new Set([...classes, ...filteredStudents.map((s) => s.class_name || '')])];
                return classOrder
                  .map((cls) => {
                    const grp = filteredStudents.filter((s) => (s.class_name || '') === cls);
                    if (grp.length === 0) return '';
                    return `
                      <tr class="class-group-row"><td colspan="10">${escapeHtml(cls || '미배정')} (${grp.length}명)</td></tr>
                      ${grp.map(renderRow).join('')}
                    `;
                  })
                  .join('');
              })()}
            </tbody>
          </table>
        </div>
      `;

      bodyEl.querySelectorAll('[data-bible-sid]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (btn.dataset.bibleSettled === '1') {
            showToast('달란트 정산이 완료된 기록은 수정할 수 없습니다.', 'info');
            return;
          }
          const sid = btn.dataset.bibleSid;
          const dt = btn.dataset.bibleDate;
          const nextVal = btn.dataset.bibleRead !== 'true';
          const ws = getWeekSundayForDate(dt);
          btn.disabled = true;
          try {
            await setBibleReading(sid, dt, ws, nextVal);
            // 로컬 캐시 즉시 반영
            const existing = allRecords.find(
              (r) => r.student_id === sid && r.read_date === dt,
            );
            if (existing) existing.is_read = nextVal;
            else allRecords.push({ student_id: sid, read_date: dt, week_sunday: ws, is_read: nextVal });

            // 모바일 가로 스크롤 위치를 유지하기 위해 해당 버튼과 주간합계만 부분 갱신
            btn.dataset.bibleRead = String(nextVal);
            btn.classList.toggle('active', nextVal);
            btn.textContent = nextVal ? 'O' : '-';
            btn.disabled = false;

            const rowEl = btn.closest('tr');
            const sumEl = rowEl?.querySelector('[data-bible-sum]');
            if (rowEl && sumEl) {
              const cnt = rowEl.querySelectorAll('[data-bible-read="true"]').length;
              sumEl.textContent = `${cnt} / 7`;
            }
          } catch (err) {
            showToast(err.message, 'error');
            btn.disabled = false;
          }
        });
      });
    } else {
      // 전체 + 분반별 + 학생별 통계
      let totalReadsAll = 0;
      const classSummary = new Map();
      for (const c of classes) classSummary.set(c, { students: 0, reads: 0 });

      const studentRows = filteredStudents.map((st) => {
        const stat = computeBibleStatsForStudent(byStudent.get(st.id) || [], elapsedDays);
        totalReadsAll += stat.totalRead;
        const cs = classSummary.get(st.class_name);
        if (cs) {
          cs.students++;
          cs.reads += stat.totalRead;
        }
        return { st, stat };
      });

      const totalPossible = Math.max(1, filteredStudents.length * elapsedDays);
      const overallPct = Math.round((totalReadsAll / totalPossible) * 100);

      bodyEl.innerHTML = `
        <section class="card">
          <h3 class="card-title">전체 요약 (${activeYr}년 경과 ${elapsedDays}일 기준)</h3>
          <p class="card-desc">총 읽기 누적: <strong>${totalReadsAll}회</strong> · 전체 평균 읽기율: <strong>${overallPct}%</strong> · 기록된 날짜 수: ${allTrackedDates.size}일</p>
        </section>

        <section class="card">
          <h3 class="card-title" style="margin-bottom:8px;">분반별 통계</h3>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>분반</th><th>학생 수</th><th>누적 읽기 합계</th><th>인당 평균 일수</th><th>분반 읽기율</th></tr></thead>
              <tbody>
                ${classes
                  .map((c) => {
                    const cs = classSummary.get(c);
                    if (!cs || cs.students === 0) return '';
                    const avg = (cs.reads / cs.students).toFixed(1);
                    const pct = Math.round((cs.reads / (cs.students * elapsedDays)) * 100);
                    return `<tr><td><strong>${escapeHtml(c)}</strong></td><td>${cs.students}명</td><td>${cs.reads}회</td><td>${avg}일</td><td>${pct}%</td></tr>`;
                  })
                  .join('')}
              </tbody>
            </table>
          </div>
        </section>

        <section class="card">
          <h3 class="card-title" style="margin-bottom:8px;">학생별 통계</h3>
          <div class="table-wrap">
            <table class="data-table bible-table">
              <thead><tr><th class="sticky-col">학생</th><th>분반</th><th>누적 읽기 일수</th><th>연속 읽기</th><th>읽기율</th></tr></thead>
              <tbody>
                ${(() => {
                  const renderRow = ({ st, stat }) => `
                    <tr>
                      <td class="sticky-col" style="white-space:nowrap;"><strong>${escapeHtml(st.name)}</strong>${st.gender ? `(${st.gender})` : ''}</td>
                      <td style="white-space:nowrap;">${escapeHtml(st.class_name)}</td>
                      <td style="white-space:nowrap;">${stat.totalRead}일</td>
                      <td style="white-space:nowrap;">${stat.streak}일</td>
                      <td style="white-space:nowrap;">${stat.pct}%</td>
                    </tr>
                  `;
                  if (selectedClass !== 'ALL') {
                    return studentRows.map(renderRow).join('');
                  }
                  const classOrder = [...new Set([...classes, ...studentRows.map((r) => r.st.class_name || '')])];
                  return classOrder
                    .map((cls) => {
                      const grp = studentRows.filter((r) => (r.st.class_name || '') === cls);
                      if (grp.length === 0) return '';
                      return `
                        <tr class="class-group-row"><td colspan="5">${escapeHtml(cls || '미배정')} (${grp.length}명)</td></tr>
                        ${grp.map(renderRow).join('')}
                      `;
                    })
                    .join('');
                })()}
              </tbody>
            </table>
          </div>
        </section>
      `;
    }
  };

  render();
}
