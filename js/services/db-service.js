import { getSupabase } from '../core/supabase-client.js';
import { setAppSettings, setDirectoryCache, state } from '../core/state.js';
import { storage, STORAGE_KEYS } from '../core/storage.js';
import { sendEventPushQuietly } from './push-service.js';

function reqClient() {
  const sb = getSupabase();
  if (!sb) throw new Error('Supabase가 설정되지 않았습니다.');
  return sb;
}

function assertNoError(error, ctx) {
  if (error) throw new Error(`${ctx}: ${error.message}`);
}

// Supabase(PostgREST) 기본 1,000행 상한 우회용 페이지네이션 조회 헬퍼
async function fetchAllPages(buildQuery, errorCtx, pageSize = 1000) {
  const all = [];
  let from = 0;
  while (true) {
    const { data, error } = await buildQuery().range(from, from + pageSize - 1);
    assertNoError(error, errorCtx);
    const rows = data || [];
    all.push(...rows);
    if (rows.length < pageSize) break;
    from += pageSize;
  }
  return all;
}

// =====================================================================
// 공통 디렉터리 로드 (교사 / 학생 목록)
// =====================================================================
export async function loadDirectories() {
  const sb = reqClient();
  const [mRes, sRes, cfgRes] = await Promise.all([
    sb
      .from('teacher_members')
      .select('*')
      .eq('is_active', true)
      .order('sort_order', { ascending: true })
      .order('display_name', { ascending: true }),
    sb
      .from('teacher_students')
      .select('*')
      .eq('is_active', true)
      .order('class_name', { ascending: true })
      .order('grade', { ascending: true })
      .order('name', { ascending: true }),
    sb
      .from('teacher_app_settings')
      .select('*')
      .eq('id', 'default')
      .maybeSingle(),
  ]);
  assertNoError(mRes.error, '교사 목록 조회 실패');
  assertNoError(sRes.error, '학생 목록 조회 실패');
  if (!cfgRes.error && cfgRes.data) {
    setAppSettings(cfgRes.data);
  }
  setDirectoryCache(mRes.data || [], sRes.data || []);
  return { members: mRes.data || [], students: sRes.data || [] };
}

export async function saveAppSettings({ active_year, site_title }) {
  const sb = reqClient();
  const yr = Number(active_year) || 2027;
  const title = String(site_title || `${yr} 중고등부 교사수첩`).trim();
  const { data, error } = await sb
    .from('teacher_app_settings')
    .upsert(
      {
        id: 'default',
        active_year: yr,
        site_title: title,
        updated_by_member_id: state.activeMember?.id || null,
      },
      { onConflict: 'id' },
    )
    .select()
    .single();
  assertNoError(error, '연도 설정 저장 실패');
  setAppSettings(data);
  return data;
}

export async function seedRecurringCalendarForYear(year) {
  const sb = reqClient();
  const y = Number(year);
  const existing = await fetchAllPages(
    () =>
      sb
        .from('teacher_calendar_events')
        .select('event_date, title')
        .gte('event_date', `${y}-01-01`)
        .lte('event_date', `${y}-12-31`)
        .order('id', { ascending: true }),
    '기존 일정 확인 실패',
  );
  const existSet = new Set(existing.map((r) => `${r.event_date}|${r.title}`));

  const toInsert = [];
  const d = new Date(Date.UTC(y, 0, 1));
  while (d.getUTCFullYear() === y) {
    const ymd = d.toISOString().slice(0, 10);
    const dow = d.getUTCDay();
    if (dow === 3) {
      if (!existSet.has(`${ymd}|수요 교사모임`)) {
        toInsert.push({ title: '수요 교사모임', event_date: ymd, event_time: '21:00', tag: 'teacher_meeting', memo: '정기 수요 교사모임' });
      }
    } else if (dow === 6) {
      if (!existSet.has(`${ymd}|토요 기도모임`)) {
        toInsert.push({ title: '토요 기도모임', event_date: ymd, event_time: '13:20', tag: 'teacher_meeting', memo: '정기 토요 기도모임' });
      }
    } else if (dow === 0) {
      if (!existSet.has(`${ymd}|오전 교사모임`)) {
        toInsert.push({ title: '오전 교사모임', event_date: ymd, event_time: '08:20', tag: 'teacher_meeting', memo: '정기 주일 오전 교사모임' });
      }
      if (!existSet.has(`${ymd}|오후 교사모임`)) {
        toInsert.push({ title: '오후 교사모임', event_date: ymd, event_time: '14:30', tag: 'teacher_meeting', memo: '정기 주일 오후 교사모임' });
      }
    }
    d.setUTCDate(d.getUTCDate() + 1);
  }

  if (toInsert.length > 0) {
    const { error } = await sb.from('teacher_calendar_events').insert(toInsert);
    assertNoError(error, `${y}년 정기 일정 생성 실패`);
  }
  return toInsert.length;
}

export async function executeYearRollover({
  currentYear,
  nextYear,
  studentActions, // [{ id, action: 'promote' | 'graduate' | 'keep', nextGrade }]
  resetClassAssignments = false,
  seedRecurringEvents = true,
}) {
  const sb = reqClient();
  let graduatedCount = 0;
  let promotedCount = 0;

  for (const item of studentActions || []) {
    if (item.action === 'graduate') {
      const { error } = await sb
        .from('teacher_students')
        .update({
          is_active: false,
          graduated_year: Number(currentYear),
          archived_reason: 'graduated',
          archived_at: new Date().toISOString(),
        })
        .eq('id', item.id);
      assertNoError(error, '졸업 처리 실패');
      graduatedCount++;
    } else if (item.action === 'promote' || resetClassAssignments) {
      const patch = {};
      if (item.action === 'promote' && item.nextGrade) patch.grade = item.nextGrade;
      if (resetClassAssignments) {
        patch.class_name = '미배정';
        patch.team_name = '';
        patch.assigned_member_id = null;
      }
      if (Object.keys(patch).length > 0) {
        const { error } = await sb
          .from('teacher_students')
          .update(patch)
          .eq('id', item.id);
        assertNoError(error, '학년 진급 처리 실패');
        if (item.action === 'promote') promotedCount++;
      }
    }
  }

  let createdEvents = 0;
  if (seedRecurringEvents) {
    createdEvents = await seedRecurringCalendarForYear(nextYear);
  }

  await saveAppSettings({
    active_year: Number(nextYear),
    site_title: `${nextYear} 중고등부 교사수첩`,
  });
  await loadDirectories();

  return { graduatedCount, promotedCount, createdEvents };
}

// =====================================================================
// 교사 / 학생 프로필 & 임원 전용 교사 특이사항
// =====================================================================
export async function upsertMember(payload, id = null) {
  const sb = reqClient();
  if (id) {
    const { data, error } = await sb
      .from('teacher_members')
      .update(payload)
      .eq('id', id)
      .select()
      .single();
    assertNoError(error, '교사 정보 수정 실패');
    if (state.activeMember?.id === id && data) {
      state.activeMember = {
        ...state.activeMember,
        id: data.id,
        display_name: data.display_name,
        class_name: data.class_name || '',
        team_name: data.team_name || '',
        position: data.position || '',
        push_prefs: data.push_prefs ?? state.activeMember.push_prefs,
        timetable: data.timetable ?? state.activeMember.timetable,
      };
      storage.setJson(STORAGE_KEYS.ACTIVE_MEMBER, state.activeMember);
    }
    await loadDirectories();
    return data;
  }
  const { data, error } = await sb
    .from('teacher_members')
    .insert(payload)
    .select()
    .single();
  assertNoError(error, '교사 등록 실패');
  await loadDirectories();
  return data;
}

export async function deleteMember(id) {
  const sb = reqClient();
  const { error } = await sb
    .from('teacher_members')
    .update({
      is_active: false,
      archived_reason: 'deleted',
      archived_at: new Date().toISOString(),
    })
    .eq('id', id);
  assertNoError(error, '교사 보관함 이동 실패');
  await loadDirectories();
}

export async function hardDeleteMember(id) {
  const sb = reqClient();
  const { error } = await sb.from('teacher_members').delete().eq('id', id);
  assertNoError(error, '교사 영구 삭제 실패');
  await loadDirectories();
}

async function batchUpsertRows(table, items, label) {
  const sb = reqClient();
  const inserts = items.filter((r) => !r.id).map((r) => r.payload);
  const updates = items.filter((r) => Boolean(r.id));

  for (let i = 0; i < inserts.length; i += 100) {
    const chunk = inserts.slice(i, i + 100);
    const { error } = await sb.from(table).insert(chunk);
    assertNoError(error, `${label} 일괄 등록 실패`);
  }

  for (let i = 0; i < updates.length; i += 10) {
    const chunk = updates.slice(i, i + 10);
    await Promise.all(
      chunk.map(async (r) => {
        const { error } = await sb.from(table).update(r.payload).eq('id', r.id);
        assertNoError(error, `${label} 일괄 수정 실패`);
      }),
    );
  }
}

export async function upsertMembersBatch(items) {
  await batchUpsertRows('teacher_members', items, '교사');
}

export async function loadArchivedMembers() {
  const sb = reqClient();
  const { data, error } = await sb
    .from('teacher_members')
    .select('*')
    .eq('is_active', false)
    .order('archived_at', { ascending: false, nullsFirst: false })
    .order('display_name', { ascending: true });
  assertNoError(error, '삭제된 교사 보관함 조회 실패');
  return data || [];
}

export async function restoreArchivedMember(id) {
  const sb = reqClient();
  const { data, error } = await sb
    .from('teacher_members')
    .update({ is_active: true, archived_reason: null, archived_at: null })
    .eq('id', id)
    .select()
    .single();
  assertNoError(error, '교사 복구 실패');
  await loadDirectories();
  return data;
}

export async function loadMemberPrivateNotes() {
  if (state.role !== 'admin') return new Map();
  const sb = reqClient();
  const { data, error } = await sb.from('teacher_member_private_notes').select('*');
  assertNoError(error, '교사 특이사항 조회 실패');
  return new Map((data || []).map((r) => [r.member_id, r]));
}

export async function saveMemberPrivateNote(memberId, specialNote) {
  const sb = reqClient();
  const { error } = await sb.from('teacher_member_private_notes').upsert(
    {
      member_id: memberId,
      special_note: specialNote,
      updated_by_member_id: state.activeMember?.id || null,
    },
    { onConflict: 'member_id' },
  );
  assertNoError(error, '교사 특이사항 저장 실패');
}

export async function upsertStudent(payload, id = null) {
  const sb = reqClient();
  if (id) {
    const { data, error } = await sb
      .from('teacher_students')
      .update(payload)
      .eq('id', id)
      .select()
      .single();
    assertNoError(error, '학생 정보 수정 실패');
    await loadDirectories();
    return data;
  }
  const { data, error } = await sb
    .from('teacher_students')
    .insert(payload)
    .select()
    .single();
  assertNoError(error, '학생 등록 실패');
  await loadDirectories();
  return data;
}

export async function deleteStudent(id) {
  const sb = reqClient();
  const { error } = await sb
    .from('teacher_students')
    .update({
      is_active: false,
      archived_reason: 'deleted',
      archived_at: new Date().toISOString(),
    })
    .eq('id', id);
  assertNoError(error, '학생 보관함 이동 실패');
  await loadDirectories();
}

export async function hardDeleteStudent(id) {
  const sb = reqClient();
  const { error } = await sb.from('teacher_students').delete().eq('id', id);
  assertNoError(error, '학생 영구 삭제 실패');
  await loadDirectories();
}

export async function upsertStudentsBatch(items) {
  await batchUpsertRows('teacher_students', items, '학생');
}

export async function loadGraduatedStudents() {
  const sb = reqClient();
  const { data, error } = await sb
    .from('teacher_students')
    .select('*')
    .eq('is_active', false)
    .order('archived_at', { ascending: false, nullsFirst: false })
    .order('graduated_year', { ascending: false, nullsFirst: false })
    .order('name', { ascending: true });
  assertNoError(error, '과거자료 보관함(학생) 조회 실패');
  return data || [];
}

export async function loadStudentById(id) {
  if (!id) return null;
  const sb = reqClient();
  const { data, error } = await sb
    .from('teacher_students')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  assertNoError(error, '학생 단건 조회 실패');
  return data || null;
}

export async function restoreGraduatedStudent(id) {
  const sb = reqClient();
  const { data, error } = await sb
    .from('teacher_students')
    .update({
      is_active: true,
      graduated_year: null,
      archived_reason: null,
      archived_at: null,
    })
    .eq('id', id)
    .select()
    .single();
  assertNoError(error, '학생 복구 실패');
  await loadDirectories();
  return data;
}

// =====================================================================
// 학생 출석부
// =====================================================================
export async function loadAllStudentAttendance() {
  const sb = reqClient();
  return fetchAllPages(
    () =>
      sb
        .from('teacher_student_attendance')
        .select('*')
        .order('week_sunday', { ascending: true })
        .order('id', { ascending: true }),
    '학생 출석부 조회 실패',
  );
}

export async function upsertStudentAttendance(row) {
  const sb = reqClient();
  const { data, error } = await sb
    .from('teacher_student_attendance')
    .upsert(
      {
        ...row,
        checked_by_member_id: state.activeMember?.id || null,
      },
      { onConflict: 'student_id,week_sunday' },
    )
    .select()
    .single();
  assertNoError(error, '학생 출석 저장 실패');
  return data;
}

export async function patchStudentAttendance(studentId, weekSunday, changedFields, expectedUpdatedAt = null) {
  const sb = reqClient();
  const checkerId = state.activeMember?.id || null;

  const fetchCurrent = async () => {
    const { data, error } = await sb
      .from('teacher_student_attendance')
      .select('*')
      .eq('student_id', studentId)
      .eq('week_sunday', weekSunday)
      .maybeSingle();
    assertNoError(error, '학생 출석 조회 실패');
    return data || null;
  };

  let serverRow = await fetchCurrent();
  if (serverRow?.talent_settled) {
    const err = new Error('달란트 정산이 완료된 주차는 수정할 수 없습니다.');
    err.settled = true;
    err.serverRow = serverRow;
    throw err;
  }

  if (!serverRow) {
    const { data, error } = await sb
      .from('teacher_student_attendance')
      .insert({
        student_id: studentId,
        week_sunday: weekSunday,
        ...changedFields,
        checked_by_member_id: checkerId,
      })
      .select()
      .single();
    if (!error) {
      return { row: data, conflictMerged: false };
    }
    if (error.code !== '23505') {
      assertNoError(error, '학생 출석 저장 실패');
    }
    serverRow = await fetchCurrent();
    if (serverRow?.talent_settled) {
      const err = new Error('달란트 정산이 완료된 주차는 수정할 수 없습니다.');
      err.settled = true;
      err.serverRow = serverRow;
      throw err;
    }
  }

  const conflictDetected = Boolean(
    !expectedUpdatedAt || (serverRow.updated_at && serverRow.updated_at !== expectedUpdatedAt),
  );

  let q = sb
    .from('teacher_student_attendance')
    .update({ ...changedFields, checked_by_member_id: checkerId })
    .eq('student_id', studentId)
    .eq('week_sunday', weekSunday);
  if (!conflictDetected && serverRow.updated_at) {
    q = q.eq('updated_at', serverRow.updated_at);
  }
  const { data: updatedRows, error: uErr } = await q.select();
  if (uErr) {
    const latest = await fetchCurrent().catch(() => null);
    if (latest?.talent_settled) {
      const err = new Error('달란트 정산이 완료된 주차는 수정할 수 없습니다.');
      err.settled = true;
      err.serverRow = latest;
      throw err;
    }
    assertNoError(uErr, '학생 출석 저장 실패');
  }

  if (updatedRows && updatedRows.length > 0) {
    return { row: updatedRows[0], conflictMerged: conflictDetected };
  }

  const latest = await fetchCurrent();
  if (latest?.talent_settled) {
    const err = new Error('달란트 정산이 완료된 주차는 수정할 수 없습니다.');
    err.settled = true;
    err.serverRow = latest;
    throw err;
  }
  const { data: finalRow, error: fErr } = await sb
    .from('teacher_student_attendance')
    .update({ ...changedFields, checked_by_member_id: checkerId })
    .eq('student_id', studentId)
    .eq('week_sunday', weekSunday)
    .select()
    .single();
  assertNoError(fErr, '학생 출석 저장 실패');
  return { row: finalRow, conflictMerged: true };
}

export async function bulkSetStudentNoMeeting(studentIds, weekSunday, sessionKeys = null) {
  return bulkSetStudentStatus(studentIds, weekSunday, 'no_meeting', sessionKeys, '일괄 모임없음 처리 실패');
}

export async function bulkSetStudentPresent(studentIds, weekSunday, sessionKeys = null) {
  return bulkSetStudentStatus(studentIds, weekSunday, 'present', sessionKeys, '일괄 전원 출석 처리 실패');
}

async function bulkSetStudentStatus(studentIds, weekSunday, targetStatus, sessionKeys, errCtx) {
  if (!studentIds.length) return { updatedCount: 0, skippedSettledCount: 0 };
  const sb = reqClient();
  // 달란트 정산 완료(talent_settled=true)된 학생은 덮어쓰지 않고 자동 제외
  const { data: settledRows, error: settledErr } = await sb
    .from('teacher_student_attendance')
    .select('student_id')
    .eq('week_sunday', weekSunday)
    .eq('talent_settled', true)
    .in('student_id', studentIds);
  assertNoError(settledErr, '정산 상태 확인 실패');
  const settledSet = new Set((settledRows || []).map((r) => r.student_id));
  const editableIds = studentIds.filter((id) => !settledSet.has(id));
  if (!editableIds.length) {
    return { updatedCount: 0, skippedSettledCount: settledSet.size };
  }

  const targetKeys =
    Array.isArray(sessionKeys) && sessionKeys.length > 0
      ? sessionKeys
      : ['sat_status', 'sun_am_status', 'sun_pm_status'];
  const rows = editableIds.map((student_id) => {
    const patch = {
      student_id,
      week_sunday: weekSunday,
      checked_by_member_id: state.activeMember?.id || null,
    };
    for (const k of targetKeys) {
      patch[k] = targetStatus;
      if (k === 'sat_status') {
        patch.sat_late_memo = '';
        patch.sat_absent_reason = '';
        patch.sat_absent_memo = '';
      } else if (k === 'sun_am_status') {
        patch.sun_am_late_memo = '';
        patch.sun_am_absent_reason = '';
        patch.sun_am_absent_memo = '';
      } else if (k === 'sun_pm_status') {
        patch.sun_pm_late_memo = '';
        patch.sun_pm_absent_reason = '';
        patch.sun_pm_absent_memo = '';
      }
    }
    return patch;
  });
  const { error } = await sb
    .from('teacher_student_attendance')
    .upsert(rows, { onConflict: 'student_id,week_sunday' });
  assertNoError(error, errCtx);
  return { updatedCount: editableIds.length, skippedSettledCount: settledSet.size };
}

export async function clearStudentAttendanceWeek(studentId, weekSunday) {
  const sb = reqClient();
  const { error } = await sb
    .from('teacher_student_attendance')
    .delete()
    .eq('student_id', studentId)
    .eq('week_sunday', weekSunday)
    .eq('talent_settled', false);
  assertNoError(error, '학생 출석 초기화 실패');
}

export async function bulkClearStudentAttendanceWeek(weekSunday, studentIds = null) {
  const sb = reqClient();
  let settledQ = sb
    .from('teacher_student_attendance')
    .select('student_id')
    .eq('week_sunday', weekSunday)
    .eq('talent_settled', true);
  if (Array.isArray(studentIds) && studentIds.length > 0) {
    settledQ = settledQ.in('student_id', studentIds);
  }
  const { data: settledRows, error: settledErr } = await settledQ;
  assertNoError(settledErr, '정산 상태 확인 실패');

  let query = sb
    .from('teacher_student_attendance')
    .delete()
    .eq('week_sunday', weekSunday)
    .eq('talent_settled', false);
  if (Array.isArray(studentIds) && studentIds.length > 0) {
    query = query.in('student_id', studentIds);
  }
  const { error } = await query;
  assertNoError(error, '날짜별 학생 출석 전체 해제 실패');
  return { skippedSettledCount: (settledRows || []).length };
}

// =====================================================================
// [임원 전용] 교사 출석부 · 짝꿍 · 회비 · 지각비/벌금 자동 정산
// =====================================================================
export async function loadAllStaffAttendance() {
  if (state.role !== 'admin') return [];
  const sb = reqClient();
  return fetchAllPages(
    () =>
      sb
        .from('teacher_staff_attendance')
        .select('*')
        .order('week_sunday', { ascending: true })
        .order('id', { ascending: true }),
    '교사 출석부 조회 실패',
  );
}

export async function loadBuddyPairs() {
  if (state.role !== 'admin') return [];
  const sb = reqClient();
  const { data, error } = await sb
    .from('teacher_buddy_pairs')
    .select('*')
    .eq('is_active', true)
    .order('created_at', { ascending: true });
  assertNoError(error, '지각 짝꿍 조회 실패');
  return data || [];
}

export async function saveBuddyPair(memberAId, memberBId, existingId = null) {
  const sb = reqClient();
  if (existingId) {
    const { error } = await sb
      .from('teacher_buddy_pairs')
      .update({ member_a_id: memberAId, member_b_id: memberBId })
      .eq('id', existingId);
    assertNoError(error, '짝꿍 수정 실패');
    return;
  }
  const { error } = await sb
    .from('teacher_buddy_pairs')
    .insert({ member_a_id: memberAId, member_b_id: memberBId, is_active: true });
  assertNoError(error, '짝꿍 추가 실패');
}

export async function deleteBuddyPair(id) {
  const sb = reqClient();
  const { error } = await sb.from('teacher_buddy_pairs').delete().eq('id', id);
  assertNoError(error, '짝꿍 삭제 실패');
}

async function syncStaffFinesForRow(row, buddyPairs) {
  const sb = reqClient();
  const memberId = row.member_id;
  const weekSunday = row.week_sunday;

  // 1) 주일 오전 교사모임 지각 + 지각비O -> 본인 5,000원 + 짝꿍 5,000원
  const isLateFee = row.sun_am_status === 'late' && Boolean(row.sun_am_late_fee);
  const buddyPair = (buddyPairs || []).find(
    (p) => p.member_a_id === memberId || p.member_b_id === memberId,
  );
  const buddyId = buddyPair
    ? buddyPair.member_a_id === memberId
      ? buddyPair.member_b_id
      : buddyPair.member_a_id
    : null;

  if (isLateFee) {
    const upserts = [
      {
        member_id: memberId,
        week_sunday: weekSunday,
        fine_type: 'late_self',
        source_member_id: memberId,
        amount: 5000,
        memo: '주일 오전 교사모임 본인 지각비',
      },
    ];
    if (buddyId) {
      upserts.push({
        member_id: buddyId,
        week_sunday: weekSunday,
        fine_type: 'late_buddy',
        source_member_id: memberId,
        amount: 5000,
        memo: '주일 오전 교사모임 짝꿍 지각비',
      });
    }
    const { error: fErr } = await sb
      .from('teacher_staff_fines')
      .upsert(upserts, {
        onConflict: 'member_id,week_sunday,fine_type,source_member_id',
        ignoreDuplicates: true,
      });
    assertNoError(fErr, '지각비 자동 등록 실패');
  } else {
    // 지각비 해제 시 아직 미납인 해당 주 지각비 자동 제거
    const { error: delLateErr } = await sb
      .from('teacher_staff_fines')
      .delete()
      .eq('week_sunday', weekSunday)
      .eq('source_member_id', memberId)
      .in('fine_type', ['late_self', 'late_buddy'])
      .eq('is_paid', false);
    assertNoError(delLateErr, '미납 지각비 삭제 실패');
  }

  // 2) 분반지도안 발표 실패 (2,000원)
  if (row.lesson_plan_fail) {
    const { error: lpUpErr } = await sb.from('teacher_staff_fines').upsert(
      {
        member_id: memberId,
        week_sunday: weekSunday,
        fine_type: 'lesson_plan_fail',
        source_member_id: memberId,
        amount: 2000,
        memo: '주일 오전 분반지도안 발표 실패 벌금',
      },
      {
        onConflict: 'member_id,week_sunday,fine_type,source_member_id',
        ignoreDuplicates: true,
      },
    );
    assertNoError(lpUpErr, '지도안 벌금 등록 실패');
  } else {
    const { error: lpDelErr } = await sb
      .from('teacher_staff_fines')
      .delete()
      .eq('member_id', memberId)
      .eq('week_sunday', weekSunday)
      .eq('fine_type', 'lesson_plan_fail')
      .eq('is_paid', false);
    assertNoError(lpDelErr, '지도안 벌금 삭제 실패');
  }

  // 3) 암송 발표 실패 (2,000원)
  if (row.memory_verse_fail) {
    const { error: mvUpErr } = await sb.from('teacher_staff_fines').upsert(
      {
        member_id: memberId,
        week_sunday: weekSunday,
        fine_type: 'memory_verse_fail',
        source_member_id: memberId,
        amount: 2000,
        memo: '주일 오전 암송 발표 실패 벌금',
      },
      {
        onConflict: 'member_id,week_sunday,fine_type,source_member_id',
        ignoreDuplicates: true,
      },
    );
    assertNoError(mvUpErr, '암송 벌금 등록 실패');
  } else {
    const { error: mvDelErr } = await sb
      .from('teacher_staff_fines')
      .delete()
      .eq('member_id', memberId)
      .eq('week_sunday', weekSunday)
      .eq('fine_type', 'memory_verse_fail')
      .eq('is_paid', false);
    assertNoError(mvDelErr, '암송 벌금 삭제 실패');
  }
}

export async function upsertStaffAttendanceAndSyncFines(row, buddyPairs) {
  const sb = reqClient();
  const { data, error } = await sb
    .from('teacher_staff_attendance')
    .upsert(
      {
        ...row,
        checked_by_member_id: state.activeMember?.id || null,
      },
      { onConflict: 'member_id,week_sunday' },
    )
    .select()
    .single();
  assertNoError(error, '교사 출석 저장 실패');
  await syncStaffFinesForRow(data, buddyPairs);
  return data;
}

export async function patchStaffAttendanceAndSyncFines(
  memberId,
  weekSunday,
  changedFields,
  expectedUpdatedAt = null,
  buddyPairs = [],
) {
  const sb = reqClient();
  const checkerId = state.activeMember?.id || null;

  const fetchCurrent = async () => {
    const { data, error } = await sb
      .from('teacher_staff_attendance')
      .select('*')
      .eq('member_id', memberId)
      .eq('week_sunday', weekSunday)
      .maybeSingle();
    assertNoError(error, '교사 출석 조회 실패');
    return data || null;
  };

  let serverRow = await fetchCurrent();
  if (!serverRow) {
    const { data, error } = await sb
      .from('teacher_staff_attendance')
      .insert({
        member_id: memberId,
        week_sunday: weekSunday,
        ...changedFields,
        checked_by_member_id: checkerId,
      })
      .select()
      .single();
    if (!error) {
      await syncStaffFinesForRow(data, buddyPairs);
      return { row: data, conflictMerged: false };
    }
    if (error.code !== '23505') {
      assertNoError(error, '교사 출석 저장 실패');
    }
    serverRow = await fetchCurrent();
  }

  const conflictDetected = Boolean(
    !expectedUpdatedAt || (serverRow.updated_at && serverRow.updated_at !== expectedUpdatedAt),
  );

  let q = sb
    .from('teacher_staff_attendance')
    .update({ ...changedFields, checked_by_member_id: checkerId })
    .eq('member_id', memberId)
    .eq('week_sunday', weekSunday);
  if (!conflictDetected && serverRow.updated_at) {
    q = q.eq('updated_at', serverRow.updated_at);
  }
  const { data: updatedRows, error: uErr } = await q.select();
  assertNoError(uErr, '교사 출석 저장 실패');

  let savedRow = updatedRows?.[0] || null;
  let merged = conflictDetected;
  if (!savedRow) {
    const { data: finalRow, error: fErr } = await sb
      .from('teacher_staff_attendance')
      .update({ ...changedFields, checked_by_member_id: checkerId })
      .eq('member_id', memberId)
      .eq('week_sunday', weekSunday)
      .select()
      .single();
    assertNoError(fErr, '교사 출석 저장 실패');
    savedRow = finalRow;
    merged = true;
  }

  await syncStaffFinesForRow(savedRow, buddyPairs);
  return { row: savedRow, conflictMerged: merged };
}

export async function bulkSetStaffNoMeeting(memberIds, weekSunday, sessionKeys = null) {
  return bulkSetStaffStatus(memberIds, weekSunday, 'no_meeting', sessionKeys, '교사 일괄 모임없음 처리 실패');
}

export async function bulkSetStaffPresent(memberIds, weekSunday, sessionKeys = null) {
  return bulkSetStaffStatus(memberIds, weekSunday, 'present', sessionKeys, '교사 일괄 전원 출석 처리 실패');
}

async function bulkSetStaffStatus(memberIds, weekSunday, targetStatus, sessionKeys, errCtx) {
  if (!memberIds.length) return;
  const sb = reqClient();
  const targetKeys =
    Array.isArray(sessionKeys) && sessionKeys.length > 0
      ? sessionKeys
      : [
          'wed_status',
          'thu_status',
          'sat_prayer_status',
          'sat_fellowship_status',
          'sun_am_status',
          'sun_pm_status',
        ];
  const rows = memberIds.map((member_id) => {
    const patch = {
      member_id,
      week_sunday: weekSunday,
      checked_by_member_id: state.activeMember?.id || null,
    };
    for (const k of targetKeys) {
      patch[k] = targetStatus;
      const prefix = k.replace('_status', '');
      patch[`${prefix}_detail`] = {
        late_fee: false,
        late_memo: '',
        absent_reason: '',
        absent_memo: '',
      };
      if (k === 'sun_am_status') patch.sun_am_late_fee = false;
    }
    return patch;
  });
  const { error } = await sb
    .from('teacher_staff_attendance')
    .upsert(rows, { onConflict: 'member_id,week_sunday' });
  assertNoError(error, errCtx);

  // 주일 오전 출석/모임없음 일괄 처리 시 해당 주 미납 지각비 정리
  if (targetKeys.includes('sun_am_status')) {
    await sb
      .from('teacher_staff_fines')
      .delete()
      .eq('week_sunday', weekSunday)
      .in('fine_type', ['late_self', 'late_buddy'])
      .eq('is_paid', false);
  }
}

export async function bulkSetStaffLessonPlanNoLesson(memberIds, weekSunday) {
  if (!memberIds.length) return;
  const sb = reqClient();
  const rows = memberIds.map((member_id) => ({
    member_id,
    week_sunday: weekSunday,
    lesson_plan_status: 'no_lesson',
    lesson_plan_done: true,
    lesson_plan_memo: '',
    lesson_plan_fail: false,
    checked_by_member_id: state.activeMember?.id || null,
  }));
  const { error } = await sb
    .from('teacher_staff_attendance')
    .upsert(rows, { onConflict: 'member_id,week_sunday' });
  assertNoError(error, '분반지도안 공과 미운영 일괄 처리 실패');

  // 공과 미운영 시 해당 주 미납 분반지도안 발표 벌금 정리
  await sb
    .from('teacher_staff_fines')
    .delete()
    .eq('week_sunday', weekSunday)
    .eq('fine_type', 'lesson_plan_fail')
    .eq('is_paid', false);
}

export async function clearStaffAttendanceWeek(memberId, weekSunday) {
  const sb = reqClient();
  const { error } = await sb
    .from('teacher_staff_attendance')
    .delete()
    .eq('member_id', memberId)
    .eq('week_sunday', weekSunday);
  assertNoError(error, '교사 출석 초기화 실패');

  await Promise.all([
    sb
      .from('teacher_staff_fines')
      .delete()
      .eq('week_sunday', weekSunday)
      .eq('source_member_id', memberId)
      .in('fine_type', ['late_self', 'late_buddy'])
      .eq('is_paid', false),
    sb
      .from('teacher_staff_fines')
      .delete()
      .eq('week_sunday', weekSunday)
      .eq('member_id', memberId)
      .in('fine_type', ['lesson_plan_fail', 'memory_verse_fail'])
      .eq('is_paid', false),
  ]);
}

export async function bulkClearStaffAttendanceWeek(weekSunday) {
  const sb = reqClient();
  const { error } = await sb
    .from('teacher_staff_attendance')
    .delete()
    .eq('week_sunday', weekSunday);
  assertNoError(error, '날짜별 교사 출석 전체 해제 실패');

  await sb
    .from('teacher_staff_fines')
    .delete()
    .eq('week_sunday', weekSunday)
    .eq('is_paid', false);
}

export async function loadStaffDues(yearMonth) {
  if (state.role !== 'admin') return [];
  const sb = reqClient();
  const { data, error } = await sb
    .from('teacher_staff_dues')
    .select('*')
    .eq('year_month', yearMonth);
  assertNoError(error, '교사회비 조회 실패');
  return data || [];
}

export async function loadStaffDuesForYear(year) {
  if (state.role !== 'admin') return [];
  const sb = reqClient();
  const { data, error } = await sb
    .from('teacher_staff_dues')
    .select('*')
    .like('year_month', `${year}-%`)
    .order('year_month', { ascending: true });
  assertNoError(error, '연간 교사회비 조회 실패');
  return data || [];
}

export async function bulkSetStaffDuesForYear(memberId, year, amount, isPaid) {
  const sb = reqClient();
  const nowIso = isPaid ? new Date().toISOString() : null;
  const rows = Array.from({ length: 12 }, (_, i) => ({
    member_id: memberId,
    year_month: `${year}-${String(i + 1).padStart(2, '0')}`,
    amount,
    is_paid: isPaid,
    paid_at: nowIso,
    updated_by_member_id: state.activeMember?.id || null,
  }));
  const { error } = await sb
    .from('teacher_staff_dues')
    .upsert(rows, { onConflict: 'member_id,year_month' });
  assertNoError(error, '연간 회비 일괄 저장 실패');
}

export async function toggleStaffDues(memberId, yearMonth, amount, isPaid) {
  const sb = reqClient();
  const { error } = await sb.from('teacher_staff_dues').upsert(
    {
      member_id: memberId,
      year_month: yearMonth,
      amount,
      is_paid: isPaid,
      paid_at: isPaid ? new Date().toISOString() : null,
      updated_by_member_id: state.activeMember?.id || null,
    },
    { onConflict: 'member_id,year_month' },
  );
  assertNoError(error, '회비 납부 상태 저장 실패');
}

export async function loadStaffFines() {
  if (state.role !== 'admin') return [];
  const sb = reqClient();
  return fetchAllPages(
    () =>
      sb
        .from('teacher_staff_fines')
        .select('*')
        .order('week_sunday', { ascending: false })
        .order('created_at', { ascending: false })
        .order('id', { ascending: false }),
    '지각비/벌금 내역 조회 실패',
  );
}

export async function toggleFinePaid(fineId, isPaid) {
  const sb = reqClient();
  const { error } = await sb
    .from('teacher_staff_fines')
    .update({
      is_paid: isPaid,
      paid_at: isPaid ? new Date().toISOString() : null,
    })
    .eq('id', fineId);
  assertNoError(error, '납부 상태 변경 실패');
}

// =====================================================================
// 성경읽기표
// =====================================================================
export async function loadAllBibleReading() {
  const sb = reqClient();
  return fetchAllPages(
    () =>
      sb
        .from('teacher_bible_reading')
        .select('*')
        .order('read_date', { ascending: true })
        .order('id', { ascending: true }),
    '성경읽기표 조회 실패',
  );
}

export async function setBibleReading(studentId, readDate, weekSunday, isRead) {
  const sb = reqClient();
  const { error } = await sb.from('teacher_bible_reading').upsert(
    {
      student_id: studentId,
      read_date: readDate,
      week_sunday: weekSunday,
      is_read: isRead,
      checked_by_member_id: state.activeMember?.id || null,
    },
    { onConflict: 'student_id,read_date' },
  );
  assertNoError(error, '성경읽기 저장 실패');
}

// =====================================================================
// 심방 / 전도 / 기도 / 묵상릴레이 / 캘린더 / 공지사항 공통 CRUD
// =====================================================================
export async function listTable(table, orderCol = 'created_at', ascending = false) {
  const sb = reqClient();
  return fetchAllPages(
    () => {
      let q = sb.from(table).select('*').order(orderCol, { ascending });
      // 1,000행 초과 페이지네이션 경계 중복/누락 방지용 고유 PK 보조 정렬
      if (orderCol !== 'id' && table !== 'teacher_prayer_banners') {
        q = q.order('id', { ascending });
      }
      return q;
    },
    `${table} 조회 실패`,
  );
}

export async function saveRow(table, payload, id = null) {
  const sb = reqClient();
  if (id) {
    const { data, error } = await sb
      .from(table)
      .update(payload)
      .eq('id', id)
      .select()
      .single();
    assertNoError(error, '수정 실패');
    return data;
  }
  const { data, error } = await sb
    .from(table)
    .insert(payload)
    .select()
    .single();
  assertNoError(error, '등록 실패');
  return data;
}

export async function insertRows(table, rows) {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const sb = reqClient();
  const { data, error } = await sb.from(table).insert(rows).select();
  assertNoError(error, '일괄 등록 실패');
  return data || [];
}

const POST_TABLE_TO_REF_TYPE = {
  teacher_notices: 'notice',
  teacher_student_visitations: 'student_visitation',
  teacher_staff_visitations: 'staff_visitation',
  teacher_evangelism: 'evangelism',
  teacher_student_prayers: 'student_prayer',
  teacher_meditation_relay: 'meditation_relay',
};

export async function deleteRow(table, id) {
  const sb = reqClient();
  const { error } = await sb.from(table).delete().eq('id', id);
  assertNoError(error, '삭제 실패');

  // 게시글 삭제 시 연결된 고아 댓글, 공감, 유령 알림 정리
  const refType = POST_TABLE_TO_REF_TYPE[table];
  if (refType && id) {
    const sid = String(id);
    await Promise.allSettled([
      sb
        .from('teacher_post_comments')
        .delete()
        .eq('post_type', refType)
        .eq('post_id', sid),
      sb
        .from('teacher_reactions')
        .delete()
        .eq('target_type', refType)
        .eq('target_id', sid),
      sb
        .from('teacher_reactions')
        .delete()
        .eq('parent_post_type', refType)
        .eq('parent_post_id', sid),
      sb
        .from('teacher_notifications')
        .delete()
        .eq('ref_type', refType)
        .eq('ref_id', sid),
    ]);
  }
}

export async function saveTimetable(table, id, timetable) {
  if (table !== 'teacher_students' && table !== 'teacher_members') {
    throw new Error('지원하지 않는 시간표 대상입니다.');
  }
  const sb = reqClient();
  const clean = Array.isArray(timetable) ? timetable : [];
  const { error } = await sb
    .from(table)
    .update({ timetable: clean })
    .eq('id', id);
  assertNoError(error, '시간표 저장 실패');

  if (table === 'teacher_students') {
    const cached = state.studentsById.get(id);
    if (cached) cached.timetable = clean;
  } else {
    const cached = state.membersById.get(id);
    if (cached) cached.timetable = clean;
    if (state.activeMember?.id === id) state.activeMember.timetable = clean;
  }
  return clean;
}

export async function saveMemberOrders(updates) {
  if (!Array.isArray(updates) || updates.length === 0) return;
  const sb = reqClient();
  const results = await Promise.all(
    updates.map(({ id, sort_order }) =>
      sb.from('teacher_members').update({ sort_order }).eq('id', id),
    ),
  );
  for (const res of results) {
    assertNoError(res.error, '교사 순서 저장 실패');
  }
  const orderMap = new Map(updates.map((u) => [u.id, u.sort_order]));
  const nextMembers = state.members
    .map((m) => (orderMap.has(m.id) ? { ...m, sort_order: orderMap.get(m.id) } : m))
    .sort((a, b) => {
      const ao = typeof a.sort_order === 'number' ? a.sort_order : 100;
      const bo = typeof b.sort_order === 'number' ? b.sort_order : 100;
      if (ao !== bo) return ao - bo;
      return String(a.display_name || '').localeCompare(String(b.display_name || ''), 'ko');
    });
  setDirectoryCache(nextMembers, null);
}

export async function saveChambitMeetingDay(weekSunday, dayKey) {
  const valid = new Set(['mon', 'tue', 'thu', 'fri']);
  const key = valid.has(dayKey) ? dayKey : 'thu';
  const nextMap = { ...(state.chambitMeetingDays || {}) };
  if (key === 'thu') {
    delete nextMap[weekSunday];
  } else {
    nextMap[weekSunday] = key;
  }
  const sb = reqClient();
  const { error } = await sb
    .from('teacher_app_settings')
    .update({
      chambit_meeting_days: nextMap,
      updated_by_member_id: state.activeMember?.id || null,
    })
    .eq('id', 'default');
  assertNoError(error, '참빛모임 요일 저장 실패');
  state.chambitMeetingDays = nextMap;
  return nextMap;
}

export async function saveCalendarEventOrders(updates) {
  if (!Array.isArray(updates) || updates.length === 0) return;
  const sb = reqClient();
  const results = await Promise.all(
    updates.map(({ id, sort_order }) =>
      sb
        .from('teacher_calendar_events')
        .update({ sort_order })
        .eq('id', id),
    ),
  );
  for (const res of results) {
    assertNoError(res.error, '일정 순서 저장 실패');
  }
}

export async function savePinnedNoticeOrder(orderedIds) {
  if (state.role !== 'admin') {
    throw new Error('임원 교사만 상단 고정 공지 순서를 변경할 수 있습니다.');
  }
  if (!Array.isArray(orderedIds) || orderedIds.length === 0) return;
  const sb = reqClient();
  const results = await Promise.all(
    orderedIds.map((id, idx) =>
      sb
        .from('teacher_notices')
        .update({ pin_order: idx + 1 })
        .eq('id', id)
        .eq('is_pinned', true),
    ),
  );
  for (const res of results) {
    assertNoError(res.error, '상단 고정 순서 저장 실패');
  }
}

export async function upsertPrayerBanner(key, title, content, photoPathsOrPath = []) {
  const sb = reqClient();
  const photo_paths = Array.isArray(photoPathsOrPath)
    ? photoPathsOrPath.filter(Boolean).slice(0, 3)
    : photoPathsOrPath
      ? [photoPathsOrPath]
      : [];
  const { error } = await sb.from('teacher_prayer_banners').upsert(
    {
      key,
      title,
      content,
      photo_path: photo_paths[0] || '',
      photo_paths,
      updated_by_member_id: state.activeMember?.id || null,
    },
    { onConflict: 'key' },
  );
  assertNoError(error, '기도 배너 저장 실패');
}

export async function loadMeditationSchedule() {
  const sb = reqClient();
  const [cfgRes, ovRes] = await Promise.all([
    sb.from('teacher_meditation_config').select('*').eq('id', 'default').maybeSingle(),
    sb.from('teacher_meditation_overrides').select('*'),
  ]);
  assertNoError(cfgRes.error, '묵상순번 설정 조회 실패');
  assertNoError(ovRes.error, '묵상순번 변경 내역 조회 실패');
  return {
    config: cfgRes.data || {
      id: 'default',
      start_sunday: '2027-01-03',
      brother_order: [],
      sister_order: [],
    },
    overridesMap: new Map((ovRes.data || []).map((r) => [r.week_sunday, r])),
  };
}

export async function saveMeditationConfig(startSunday, brotherOrder, sisterOrder) {
  const sb = reqClient();
  const { error } = await sb.from('teacher_meditation_config').upsert(
    {
      id: 'default',
      start_sunday: startSunday,
      brother_order: brotherOrder,
      sister_order: sisterOrder,
      updated_by_member_id: state.activeMember?.id || null,
    },
    { onConflict: 'id' },
  );
  assertNoError(error, '묵상순번 저장 실패');
}

export async function saveMeditationOverride(weekSunday, brotherId, sisterId, memo = '') {
  const sb = reqClient();
  const { error } = await sb.from('teacher_meditation_overrides').upsert(
    {
      week_sunday: weekSunday,
      brother_member_id: brotherId || null,
      sister_member_id: sisterId || null,
      memo,
    },
    { onConflict: 'week_sunday' },
  );
  assertNoError(error, '특정 주 묵상순번 변경 실패');
}

export async function deleteMeditationOverride(weekSunday) {
  const sb = reqClient();
  const { error } = await sb
    .from('teacher_meditation_overrides')
    .delete()
    .eq('week_sunday', weekSunday);
  assertNoError(error, '묵상순번 수동 변경 해제 실패');
}

export async function loadWeeklyLessons() {
  const sb = reqClient();
  const { data, error } = await sb
    .from('teacher_weekly_lessons')
    .select('*')
    .order('week_sunday', { ascending: true });
  assertNoError(error, '주차별 공과 조회 실패');
  return new Map((data || []).map((r) => [r.week_sunday, r]));
}

export async function saveWeeklyLesson(weekSunday, lessonTitle, memoryVerse) {
  const sb = reqClient();
  const { error } = await sb.from('teacher_weekly_lessons').upsert(
    {
      week_sunday: weekSunday,
      lesson_title: lessonTitle,
      memory_verse: memoryVerse,
      updated_by_member_id: state.activeMember?.id || null,
    },
    { onConflict: 'week_sunday' },
  );
  assertNoError(error, '주차별 공과/암송 저장 실패');
}

// =====================================================================
// 게시글 공용 댓글 CRUD
// =====================================================================
export async function loadCommentsForPostType(postType) {
  const sb = reqClient();
  return fetchAllPages(
    () =>
      sb
        .from('teacher_post_comments')
        .select('*')
        .eq('post_type', postType)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true }),
    '댓글 조회 실패',
  );
}

export async function addPostComment(postType, postId, content) {
  const sb = reqClient();
  const { data, error } = await sb
    .from('teacher_post_comments')
    .insert({
      post_type: postType,
      post_id: String(postId),
      content: content.trim(),
      author_member_id: state.activeMember?.id || null,
    })
    .select()
    .single();
  assertNoError(error, '댓글 등록 실패');
  return data;
}

export async function updatePostComment(commentId, content) {
  const sb = reqClient();
  const { data, error } = await sb
    .from('teacher_post_comments')
    .update({ content: content.trim() })
    .eq('id', commentId)
    .select()
    .single();
  assertNoError(error, '댓글 수정 실패');
  return data;
}

export async function deletePostComment(commentId) {
  const sb = reqClient();
  const { error } = await sb
    .from('teacher_post_comments')
    .delete()
    .eq('id', commentId);
  assertNoError(error, '댓글 삭제 실패');
  await Promise.allSettled([
    sb
      .from('teacher_reactions')
      .delete()
      .eq('target_type', 'comment')
      .eq('target_id', String(commentId)),
  ]);
}

// =====================================================================
// 게시글 · 댓글 공감(이모티콘 리액션) CRUD
// =====================================================================
export async function loadReactionsForPostType(postType) {
  const sb = reqClient();
  const [postRows, commentRows] = await Promise.all([
    fetchAllPages(
      () =>
        sb
          .from('teacher_reactions')
          .select('*')
          .eq('target_type', postType)
          .order('created_at', { ascending: true })
          .order('id', { ascending: true }),
      '게시글 공감 조회 실패',
    ),
    fetchAllPages(
      () =>
        sb
          .from('teacher_reactions')
          .select('*')
          .eq('target_type', 'comment')
          .eq('parent_post_type', postType)
          .order('created_at', { ascending: true })
          .order('id', { ascending: true }),
      '댓글 공감 조회 실패',
    ),
  ]);
  return [...postRows, ...commentRows];
}

export async function addReaction({
  targetType,
  targetId,
  parentPostType = '',
  parentPostId = '',
  reactionKey,
}) {
  const sb = reqClient();
  const memberId = state.activeMember?.id;
  if (!memberId) throw new Error('로그인 정보가 없습니다.');
  const { data, error } = await sb
    .from('teacher_reactions')
    .insert({
      target_type: targetType,
      target_id: String(targetId),
      parent_post_type: parentPostType ? String(parentPostType) : '',
      parent_post_id: parentPostId ? String(parentPostId) : '',
      reaction_key: reactionKey,
      member_id: memberId,
    })
    .select()
    .single();
  if (error) {
    // 중복 탭으로 UNIQUE 제약에 걸린 경우 기존 행 재조회로 복구
    if (error.code === '23505') {
      const { data: existing } = await sb
        .from('teacher_reactions')
        .select('*')
        .eq('target_type', targetType)
        .eq('target_id', String(targetId))
        .eq('reaction_key', reactionKey)
        .eq('member_id', memberId)
        .single();
      if (existing) return existing;
    }
    assertNoError(error, '공감 추가 실패');
  }
  return data;
}

export async function removeReaction({ targetType, targetId, reactionKey }) {
  const sb = reqClient();
  const memberId = state.activeMember?.id;
  if (!memberId) throw new Error('로그인 정보가 없습니다.');
  const { error } = await sb
    .from('teacher_reactions')
    .delete()
    .eq('target_type', targetType)
    .eq('target_id', String(targetId))
    .eq('reaction_key', reactionKey)
    .eq('member_id', memberId);
  assertNoError(error, '공감 취소 실패');
}

// =====================================================================
// 알림 피드 & 교사별 읽음 상태
// =====================================================================
export async function createNotification({
  eventType,
  title,
  body = '',
  targetUrl = '#notices',
  targetRole = 'all',
  targetMemberIds = [],
  refType = '',
  refId = '',
}) {
  const cleanTitle = String(title || '').slice(0, 120);
  const cleanBody = String(body || '').slice(0, 260);
  const cleanUrl = targetUrl || '#notices';
  const cleanTargets = Array.isArray(targetMemberIds)
    ? targetMemberIds.filter(Boolean)
    : [];
  const sourceMemberId = state.activeMember?.id || null;

  try {
    const sb = reqClient();
    await sb.from('teacher_notifications').insert({
      event_type: eventType,
      title: cleanTitle,
      body: cleanBody,
      target_url: cleanUrl,
      target_role: targetRole,
      target_member_ids: cleanTargets,
      source_member_id: sourceMemberId,
      ref_type: refType || '',
      ref_id: refId ? String(refId) : '',
    });
  } catch {
    // 알림 기록 실패는 본 저장 흐름을 막지 않음
  }

  // 항목별 수신 설정(push_prefs)에 따라 백그라운드 웹 푸시 발송
  if (cleanTitle && cleanBody && eventType) {
    sendEventPushQuietly({
      eventType,
      title: cleanTitle,
      body: cleanBody,
      url: cleanUrl,
      targetRole,
      targetMemberIds: cleanTargets,
      excludeMemberId: sourceMemberId,
    });
  }
}

export async function loadMyPushPrefs(memberId) {
  if (!memberId) return {};
  try {
    const sb = reqClient();
    const { data, error } = await sb
      .from('teacher_members')
      .select('push_prefs')
      .eq('id', memberId)
      .maybeSingle();
    if (error || !data?.push_prefs || typeof data.push_prefs !== 'object') {
      return state.activeMember?.push_prefs && typeof state.activeMember.push_prefs === 'object'
        ? { ...state.activeMember.push_prefs }
        : {};
    }
    const prefs = { ...data.push_prefs };
    if (state.activeMember?.id === memberId) state.activeMember.push_prefs = prefs;
    const cached = state.membersById.get(memberId);
    if (cached) cached.push_prefs = prefs;
    return prefs;
  } catch {
    return {};
  }
}

export async function saveMyPushPrefs(memberId, nextPrefs) {
  if (!memberId) throw new Error('로그인 정보가 없습니다.');
  const sb = reqClient();
  const clean = nextPrefs && typeof nextPrefs === 'object' ? { ...nextPrefs } : {};
  const { error } = await sb
    .from('teacher_members')
    .update({ push_prefs: clean })
    .eq('id', memberId);
  assertNoError(error, '알림 설정 저장 실패');
  if (state.activeMember?.id === memberId) state.activeMember.push_prefs = clean;
  const cached = state.membersById.get(memberId);
  if (cached) cached.push_prefs = clean;
  return clean;
}

export async function loadMyNotifications(limit = 60) {
  const sb = reqClient();
  const memberId = state.activeMember?.id || null;
  const role = state.role || 'teacher';
  const fetchLimit = Math.max(limit * 4, 200);

  const nRes = await sb
    .from('teacher_notifications')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(fetchLimit);
  assertNoError(nRes.error, '알림 목록 조회 실패');

  const rawNotifs = nRes.data || [];
  const filtered = rawNotifs
    .filter((n) => {
      if (n.target_role === 'admin' && role !== 'admin') return false;
      if (n.target_role === 'teacher' && role !== 'teacher') return false;
      if (n.target_role === 'selected') {
        if (!memberId || !Array.isArray(n.target_member_ids)) return false;
        return n.target_member_ids.includes(memberId);
      }
      // 내가 직접 작성한 새 글 알림은 굳이 본인에게 미확인으로 노출하지 않음 (직접 푸시는 본인 포함 확인 가능)
      if (
        n.event_type !== 'manual_push' &&
        n.source_member_id &&
        memberId &&
        n.source_member_id === memberId
      ) {
        return false;
      }
      return true;
    })
    .slice(0, limit);

  const notifIds = filtered.map((n) => n.id);
  let readRows = [];
  if (memberId && notifIds.length > 0) {
    const rRes = await sb
      .from('teacher_notification_reads')
      .select('notification_id')
      .eq('member_id', memberId)
      .in('notification_id', notifIds);
    assertNoError(rRes.error, '알림 읽음 상태 조회 실패');
    readRows = rRes.data || [];
  }

  const readSet = new Set(readRows.map((r) => r.notification_id));
  return filtered.map((n) => ({
    ...n,
    is_read: readSet.has(n.id),
  }));
}

export async function markNotificationRead(notificationId) {
  const memberId = state.activeMember?.id;
  if (!memberId || !notificationId) return;
  const sb = reqClient();
  const { error } = await sb.from('teacher_notification_reads').upsert(
    {
      notification_id: notificationId,
      member_id: memberId,
      read_at: new Date().toISOString(),
    },
    { onConflict: 'notification_id,member_id' },
  );
  assertNoError(error, '알림 확인 처리 실패');
}

export async function markAllNotificationsRead(notificationIds) {
  const memberId = state.activeMember?.id;
  if (!memberId || !Array.isArray(notificationIds) || notificationIds.length === 0) return;
  const sb = reqClient();
  const nowIso = new Date().toISOString();
  const rows = notificationIds.map((notification_id) => ({
    notification_id,
    member_id: memberId,
    read_at: nowIso,
  }));
  const { error } = await sb
    .from('teacher_notification_reads')
    .upsert(rows, { onConflict: 'notification_id,member_id' });
  assertNoError(error, '전체 알림 확인 처리 실패');
}
