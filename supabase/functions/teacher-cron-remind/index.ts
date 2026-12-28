import { createClient } from "npm:@supabase/supabase-js@2";
import { buildPushHTTPRequest } from "npm:@pushforge/builder";
import { corsPreflightResponse, jsonResponse } from "../_shared/cors.ts";

interface PushSubRow {
  endpoint: string;
  p256dh: string;
  auth: string;
  role: "teacher" | "admin";
  member_id: string | null;
}

const STUDENT_SESSION_KEYS = ["sat_status", "sun_am_status", "sun_pm_status"];
const STAFF_SESSION_KEYS = [
  "wed_status",
  "thu_status",
  "sat_prayer_status",
  "sat_fellowship_status",
  "sun_am_status",
  "sun_pm_status",
];

async function timingSafeEqualStr(a: string, b: string): Promise<boolean> {
  if (!a || !b) return false;
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b)),
  ]);
  const ba = new Uint8Array(ha);
  const bb = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < ba.length; i++) diff |= ba[i] ^ bb[i];
  return diff === 0;
}

function getKstTodayUtcDate(): Date {
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate()));
}

function getUpcomingSundayKst(): string {
  const todayUtc = getKstTodayUtcDate();
  const dow = todayUtc.getUTCDay(); // 0=일, 1=월 ... 6=토
  const diff = dow === 0 ? 0 : 7 - dow;
  const sun = new Date(todayUtc.getTime());
  sun.setUTCDate(sun.getUTCDate() + diff);
  return sun.toISOString().slice(0, 10);
}

// KST(UTC+9) 기준 activeYear 첫 주일 이후 이미 지난 주일 목록 생성
function getPastSundaysForYearKst(year: number): string[] {
  const todayUtc = getKstTodayUtcDate();
  const jan1 = new Date(Date.UTC(year, 0, 1));
  const offsetToSun = (7 - jan1.getUTCDay()) % 7;
  const start = new Date(Date.UTC(year, 0, 1 + offsetToSun));
  const endLimit = new Date(Date.UTC(year, 11, 31));
  const cutoff = todayUtc < endLimit ? todayUtc : endLimit;

  const sundays: string[] = [];
  const cur = new Date(start.getTime());
  while (cur < cutoff) {
    sundays.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 7);
  }
  return sundays;
}

function parseYmdUtc(ymd: string): Date {
  const [y, m, d] = String(ymd).split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

function isStudentWeekComplete(row: Record<string, unknown> | undefined): boolean {
  if (!row) return false;
  if (
    row.sat_status === "no_meeting" &&
    row.sun_am_status === "no_meeting" &&
    row.sun_pm_status === "no_meeting"
  ) {
    return true;
  }
  return (
    Boolean(row.sat_status) &&
    Boolean(row.sun_am_status) &&
    Boolean(row.sun_pm_status) &&
    Boolean(row.chambit) &&
    typeof row.offering === "boolean" &&
    typeof row.memory_verse === "boolean"
  );
}

function isStaffWeekComplete(row: Record<string, unknown> | undefined): boolean {
  if (!row) return false;
  if (
    row.wed_status === "no_meeting" &&
    row.thu_status === "no_meeting" &&
    row.sat_prayer_status === "no_meeting" &&
    row.sat_fellowship_status === "no_meeting" &&
    row.sun_am_status === "no_meeting" &&
    row.sun_pm_status === "no_meeting"
  ) {
    return true;
  }
  return (
    Boolean(row.wed_status) &&
    Boolean(row.thu_status) &&
    Boolean(row.sat_prayer_status) &&
    Boolean(row.sat_fellowship_status) &&
    Boolean(row.sun_am_status) &&
    Boolean(row.sun_pm_status) &&
    (Boolean(row.lesson_plan_status) || typeof row.lesson_plan_done === "boolean")
  );
}

function calcConsecutiveFullAbsent(
  sortedRows: Record<string, unknown>[],
  sessionKeys: string[],
): { streak: number; latestWeek: string } {
  let streak = 0;
  let latestWeek = "";
  for (let i = sortedRows.length - 1; i >= 0; i--) {
    const row = sortedRows[i];
    const activeStatuses = sessionKeys
      .map((k) => row[k])
      .filter((st) => st && st !== "no_meeting");
    if (activeStatuses.length === 0) continue;
    if (activeStatuses.every((st) => st === "absent")) {
      if (!latestWeek) latestWeek = String(row.week_sunday || "");
      streak++;
    } else {
      break;
    }
  }
  return { streak, latestWeek };
}

function getMeditationTurn(
  weekSunday: string,
  config: Record<string, unknown> | null,
  override: Record<string, unknown> | null,
): { brotherId: string | null; sisterId: string | null } {
  const startSun = String(config?.start_sunday || "2027-01-03");
  const brothers = Array.isArray(config?.brother_order)
    ? (config!.brother_order as string[])
    : [];
  const sisters = Array.isArray(config?.sister_order)
    ? (config!.sister_order as string[])
    : [];

  const diffDays = Math.round(
    (parseYmdUtc(weekSunday).getTime() - parseYmdUtc(startSun).getTime()) / 86400000,
  );
  const weekIdx = Math.floor(diffDays / 7);
  const pick = (arr: string[]) => {
    if (!arr.length) return null;
    const idx = ((weekIdx % arr.length) + arr.length) % arr.length;
    return arr[idx] ?? null;
  };

  return {
    brotherId: (override?.brother_member_id as string) || pick(brothers),
    sisterId: (override?.sister_member_id as string) || pick(sisters),
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return corsPreflightResponse(req);
  }
  if (req.method !== "POST") {
    return jsonResponse(req, { error: "Method not allowed" }, 405);
  }

  try {
    const cronSecret = Deno.env.get("TEACHER_CRON_SECRET") ?? "";
    const reqSecret = req.headers.get("X-Cron-Secret") ?? "";
    if (!cronSecret || !(await timingSafeEqualStr(reqSecret, cronSecret))) {
      return jsonResponse(req, { error: "Unauthorized" }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceKey =
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ??
      Deno.env.get("TEACHER_SUPABASE_SECRET_KEY") ??
      "";
    const vapidPrivateJwkRaw = Deno.env.get("VAPID_PRIVATE_JWK") ?? "";
    const vapidSubject = Deno.env.get("VAPID_SUBJECT") ?? "";

    if (!supabaseUrl || !serviceKey || !vapidPrivateJwkRaw || !vapidSubject) {
      return jsonResponse(req, { error: "Missing server secrets" }, 500);
    }

    const privateJWK = JSON.parse(vapidPrivateJwkRaw) as JsonWebKey;
    const adminClient = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: settingsRow } = await adminClient
      .from("teacher_app_settings")
      .select("active_year")
      .eq("id", "default")
      .maybeSingle();
    const activeYear = Number(settingsRow?.active_year) || 2027;

    const pastSundays = getPastSundaysForYearKst(activeYear);
    const upcomingSunday = getUpcomingSundayKst();

    const fetchAll = async <T extends Record<string, unknown>>(
      build: () => { range: (from: number, to: number) => Promise<{ data: T[] | null; error: { message: string } | null }> },
      pageSize = 1000,
    ): Promise<T[]> => {
      const out: T[] = [];
      let from = 0;
      while (true) {
        const { data, error } = await build().range(from, from + pageSize - 1);
        if (error) throw new Error(error.message);
        const rows = data ?? [];
        out.push(...rows);
        if (rows.length < pageSize) break;
        from += pageSize;
      }
      return out;
    };

    const [
      { data: members },
      { data: students },
      stuAtt,
      staffAtt,
      { data: subs },
      { data: medCfg },
      { data: medOv },
    ] = await Promise.all([
      adminClient
        .from("teacher_members")
        .select("id, display_name, class_name, role_hint, push_prefs")
        .eq("is_active", true),
      adminClient
        .from("teacher_students")
        .select("id, name, class_name")
        .eq("is_active", true),
      pastSundays.length > 0
        ? fetchAll(() =>
            adminClient
              .from("teacher_student_attendance")
              .select("id, student_id, week_sunday, sat_status, sun_am_status, sun_pm_status, chambit, offering, memory_verse")
              .in("week_sunday", pastSundays)
              .order("id", { ascending: true })
          )
        : Promise.resolve([]),
      pastSundays.length > 0
        ? fetchAll(() =>
            adminClient
              .from("teacher_staff_attendance")
              .select("id, member_id, week_sunday, wed_status, thu_status, sat_prayer_status, sat_fellowship_status, sun_am_status, sun_pm_status, lesson_plan_status, lesson_plan_done")
              .in("week_sunday", pastSundays)
              .order("id", { ascending: true })
          )
        : Promise.resolve([]),
      adminClient
        .from("teacher_push_subs")
        .select("endpoint, p256dh, auth, role, member_id"),
      adminClient
        .from("teacher_meditation_config")
        .select("id, start_sunday, brother_order, sister_order")
        .eq("id", "default")
        .maybeSingle(),
      adminClient
        .from("teacher_meditation_overrides")
        .select("week_sunday, brother_member_id, sister_member_id")
        .eq("week_sunday", upcomingSunday)
        .maybeSingle(),
    ]);

    const activeMembers = members ?? [];
    const activeStudents = students ?? [];
    const allSubs = (subs ?? []) as PushSubRow[];
    const memberById = new Map(activeMembers.map((m) => [m.id, m]));
    const memberPrefs = (memberId: string | null | undefined): Record<string, unknown> => {
      if (!memberId) return {};
      const m = memberById.get(memberId);
      return m?.push_prefs && typeof m.push_prefs === "object"
        ? (m.push_prefs as Record<string, unknown>)
        : {};
    };

    const expiredSet = new Set<string>();
    const tasks: Promise<"sent" | "failed">[] = [];

    const dispatchPush = async (
      sub: PushSubRow,
      title: string,
      body: string,
      url: string,
    ): Promise<"sent" | "failed"> => {
      try {
        const { endpoint, headers, body: encryptedBody } =
          await buildPushHTTPRequest({
            privateJWK,
            subscription: {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            message: {
              payload: { title, body, url, timestamp: Date.now() },
              adminContact: vapidSubject,
              ttl: 86400,
              urgency: "normal",
            },
          });
        const res = await fetch(endpoint, {
          method: "POST",
          headers,
          body: encryptedBody,
        });
        if (res.status === 410 || res.status === 404) {
          expiredSet.add(sub.endpoint);
          return "failed";
        }
        return res.ok ? "sent" : "failed";
      } catch {
        return "failed";
      }
    };

    // 동일 ref_type + ref_id 알림 중복 생성 방지
    const ensureNotification = async (row: {
      event_type: string;
      title: string;
      body: string;
      target_url: string;
      target_role: "selected" | "admin";
      target_member_ids: string[];
      ref_type: string;
      ref_id: string;
    }): Promise<boolean> => {
      const { data: existing } = await adminClient
        .from("teacher_notifications")
        .select("id")
        .eq("ref_type", row.ref_type)
        .eq("ref_id", row.ref_id)
        .limit(1);
      if (existing && existing.length > 0) return false;
      const { error } = await adminClient.from("teacher_notifications").insert({
        ...row,
        title: row.title.slice(0, 120),
        body: row.body.slice(0, 260),
      });
      return !error;
    };

    // ------------------------------------------------------------------
    // 1) 출석부 미완료 계산 & 푸시 (기존 유지)
    // ------------------------------------------------------------------
    const stuAttMap = new Map<string, Record<string, unknown>>();
    const stuAttById = new Map<string, Record<string, unknown>[]>();
    for (const r of stuAtt ?? []) {
      stuAttMap.set(`${r.student_id}_${r.week_sunday}`, r);
      const sid = String(r.student_id);
      if (!stuAttById.has(sid)) stuAttById.set(sid, []);
      stuAttById.get(sid)!.push(r);
    }

    const staffAttMap = new Map<string, Record<string, unknown>>();
    const staffAttById = new Map<string, Record<string, unknown>[]>();
    for (const r of staffAtt ?? []) {
      staffAttMap.set(`${r.member_id}_${r.week_sunday}`, r);
      const mid = String(r.member_id);
      if (!staffAttById.has(mid)) staffAttById.set(mid, []);
      staffAttById.get(mid)!.push(r);
    }

    const missingByClass = new Map<string, { weeks: Set<string>; count: number }>();
    const missingStaffWeeks = new Set<string>();
    let missingStaffCount = 0;

    if (pastSundays.length > 0) {
      for (const st of activeStudents) {
        if (!st.class_name) continue;
        for (const sun of pastSundays) {
          if (!isStudentWeekComplete(stuAttMap.get(`${st.id}_${sun}`))) {
            if (!missingByClass.has(st.class_name)) {
              missingByClass.set(st.class_name, { weeks: new Set(), count: 0 });
            }
            const entry = missingByClass.get(st.class_name)!;
            entry.weeks.add(sun);
            entry.count++;
          }
        }
      }

      for (const mb of activeMembers) {
        for (const sun of pastSundays) {
          if (!isStaffWeekComplete(staffAttMap.get(`${mb.id}_${sun}`))) {
            missingStaffWeeks.add(sun);
            missingStaffCount++;
          }
        }
      }

      for (const sub of allSubs) {
        const member = sub.member_id ? memberById.get(sub.member_id) : null;
        const prefs = memberPrefs(sub.member_id);
        if (member?.class_name && prefs.cron_student_att !== false) {
          const miss = missingByClass.get(member.class_name);
          if (miss && miss.count > 0) {
            const latestWeek = [...miss.weeks].sort().pop();
            tasks.push(
              dispatchPush(
                sub,
                `[${member.class_name}] 출석부 미입력 안내`,
                `지난 주일(${latestWeek} 등 ${miss.weeks.size}주) 미완료 학생 출석 ${miss.count}건이 있습니다. 출석부를 입력해 주세요.`,
                "#attendance",
              ),
            );
          }
        }

        if (sub.role === "admin" && missingStaffCount > 0 && prefs.cron_staff_att !== false) {
          const latestWeek = [...missingStaffWeeks].sort().pop();
          tasks.push(
            dispatchPush(
              sub,
              "[임원] 교사 출석부 미입력 안내",
              `지난 주일(${latestWeek} 등 ${missingStaffWeeks.size}주) 미완료 교사 출석 ${missingStaffCount}건이 있습니다.`,
              "#attendance?mode=staff",
            ),
          );
        }
      }
    }

    // ------------------------------------------------------------------
    // 2) 학생 2~4주 연속 결석 경고 (5주 이상 장기결석 제외, 확인형 DB 알림 + 푸시)
    // ------------------------------------------------------------------
    let studentAbsentNotifs = 0;
    if (pastSundays.length > 0) {
      for (const st of activeStudents) {
        if (!st.class_name) continue;
        const rows = (stuAttById.get(st.id) ?? []).sort((a, b) =>
          String(a.week_sunday).localeCompare(String(b.week_sunday)),
        );
        const { streak, latestWeek } = calcConsecutiveFullAbsent(rows, STUDENT_SESSION_KEYS);
        if (streak < 2 || streak > 4 || !latestWeek) continue;

        const targetTeacherIds = activeMembers
          .filter((m) => m.class_name === st.class_name)
          .map((m) => m.id);
        if (targetTeacherIds.length === 0) continue;

        const title = `[${st.class_name}] ${st.name} 학생 ${streak}주 연속 결석`;
        const body = `최근 ${latestWeek} 주일 기준 ${streak}주 연속 결석입니다. 학생 상세 및 심방·출석 기록을 확인해 주세요.`;
        const url = `#students?id=${encodeURIComponent(st.id)}`;
        const created = await ensureNotification({
          event_type: "student_absent_warning",
          title,
          body,
          target_url: url,
          target_role: "selected",
          target_member_ids: targetTeacherIds,
          ref_type: "student_absent_warning",
          ref_id: `${st.id}:${latestWeek}:${streak}`,
        });
        if (!created) continue;
        studentAbsentNotifs++;

        const idSet = new Set(targetTeacherIds);
        for (const sub of allSubs) {
          if (!sub.member_id || !idSet.has(sub.member_id)) continue;
          if (memberPrefs(sub.member_id).student_absent_warning === false) continue;
          tasks.push(dispatchPush(sub, title, body, url));
        }
      }
    }

    // ------------------------------------------------------------------
    // 3) 교사 2~4주 연속 결석 경고 (임원 전용, 5주 이상 장기결석 제외, 확인형 DB 알림 + 푸시)
    // ------------------------------------------------------------------
    let staffAbsentNotifs = 0;
    if (pastSundays.length > 0) {
      for (const mb of activeMembers) {
        const rows = (staffAttById.get(mb.id) ?? []).sort((a, b) =>
          String(a.week_sunday).localeCompare(String(b.week_sunday)),
        );
        const { streak, latestWeek } = calcConsecutiveFullAbsent(rows, STAFF_SESSION_KEYS);
        if (streak < 2 || streak > 4 || !latestWeek) continue;

        const title = `[임원] ${mb.display_name}T ${streak}주 연속 결석`;
        const body = `최근 ${latestWeek} 주일 기준 ${streak}주 연속 결석입니다. 교사 상세에서 출석 및 심방 기록을 확인해 주세요.`;
        const url = `#teachers?id=${encodeURIComponent(mb.id)}`;
        const created = await ensureNotification({
          event_type: "staff_absent_warning",
          title,
          body,
          target_url: url,
          target_role: "admin",
          target_member_ids: [],
          ref_type: "staff_absent_warning",
          ref_id: `${mb.id}:${latestWeek}:${streak}`,
        });
        if (!created) continue;
        staffAbsentNotifs++;

        for (const sub of allSubs) {
          if (sub.role !== "admin") continue;
          if (memberPrefs(sub.member_id).staff_absent_warning === false) continue;
          tasks.push(dispatchPush(sub, title, body, url));
        }
      }
    }

    // ------------------------------------------------------------------
    // 4) 이번 주 본인 묵상순번 알림 & 푸시 (매주 월요일 08:00, 확인형 DB 알림)
    // ------------------------------------------------------------------
    let meditationNotifs = 0;
    const turn = getMeditationTurn(upcomingSunday, medCfg ?? null, medOv ?? null);
    const turnMemberIds = [
      ...new Set([turn.brotherId, turn.sisterId].filter((id): id is string => Boolean(id))),
    ];
    for (const memberId of turnMemberIds) {
      const m = memberById.get(memberId);
      if (!m) continue;
      const title = `이번 주(${upcomingSunday}) 묵상순번입니다`;
      const body = `~${upcomingSunday} 까지 묵상릴레이를 올려주시고, 묵상교제 진행 및 분반현황 발표를 준비해 주세요.`;
      const url = "#meditation";
      const created = await ensureNotification({
        event_type: "meditation_turn",
        title,
        body,
        target_url: url,
        target_role: "selected",
        target_member_ids: [memberId],
        ref_type: "meditation_turn",
        ref_id: `${memberId}:${upcomingSunday}`,
      });
      if (!created) continue;
      meditationNotifs++;

      for (const sub of allSubs) {
        if (sub.member_id !== memberId) continue;
        if (memberPrefs(sub.member_id).meditation_turn === false) continue;
        tasks.push(dispatchPush(sub, title, body, url));
      }
    }

    const results = await Promise.all(tasks);
    const sent = results.filter((r) => r === "sent").length;
    const failed = results.length - sent;

    const expired = [...expiredSet];
    let cleaned = 0;
    if (expired.length > 0) {
      const { error: delErr } = await adminClient
        .from("teacher_push_subs")
        .delete()
        .in("endpoint", expired);
      if (!delErr) cleaned = expired.length;
    }

    return jsonResponse(req, {
      checked_weeks: pastSundays.length,
      upcoming_sunday: upcomingSunday,
      missing_classes: missingByClass.size,
      missing_staff_count: missingStaffCount,
      student_absent_notifs: studentAbsentNotifs,
      staff_absent_notifs: staffAbsentNotifs,
      meditation_notifs: meditationNotifs,
      sent,
      failed,
      cleaned,
    });
  } catch (err) {
    console.error("teacher-cron-remind error:", err);
    return jsonResponse(req, { error: "Cron reminder failed" }, 500);
  }
});
