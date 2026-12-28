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

// KST(UTC+9) 기준 오늘 날짜와 activeYear 첫 주일 이후 지나간 주일 목록 생성
function getPastSundaysForYearKst(year: number): string[] {
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  const y = kst.getUTCFullYear();
  const m = kst.getUTCMonth();
  const d = kst.getUTCDate();
  const todayUtc = new Date(Date.UTC(y, m, d));

  const jan1 = new Date(Date.UTC(year, 0, 1));
  const offsetToSun = (7 - jan1.getUTCDay()) % 7;
  const start = new Date(Date.UTC(year, 0, 1 + offsetToSun));
  const endLimit = new Date(Date.UTC(year, 11, 31));
  const cutoff = todayUtc < endLimit ? todayUtc : endLimit;

  const sundays: string[] = [];
  const cur = new Date(start.getTime());
  // 월요일 오전 8시 기준 "지난 주일들"이므로 어제(주일)까지 포함 (< todayUtc)
  while (cur < cutoff) {
    sundays.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 7);
  }
  return sundays;
}

// 학생 1건의 주간 출석부 완료 기준 (모임없음 주 완료 처리 + 출결 3개 + 참빛 + 헌금 + 암송 전부 입력)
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

// 교사 1건의 주간 출석부 완료 기준 (모임없음 주 완료 처리 + 6개 모임 + 분반지도안 작성여부 전부 입력)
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
    if (pastSundays.length === 0) {
      return jsonResponse(req, {
        message: `${activeYear}년 첫 주일 이전이므로 발송 대상이 없습니다.`,
        active_year: activeYear,
        sent: 0,
        cleaned: 0,
      });
    }

    // 1,000행 상한 우회용 페이지네이션 조회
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
    ] = await Promise.all([
      adminClient
        .from("teacher_members")
        .select("id, display_name, class_name, role_hint, push_prefs")
        .eq("is_active", true),
      adminClient
        .from("teacher_students")
        .select("id, name, class_name")
        .eq("is_active", true),
      fetchAll(() =>
        adminClient
          .from("teacher_student_attendance")
          .select("id, student_id, week_sunday, sat_status, sun_am_status, sun_pm_status, chambit, offering, memory_verse")
          .in("week_sunday", pastSundays)
          .order("id", { ascending: true })
      ),
      fetchAll(() =>
        adminClient
          .from("teacher_staff_attendance")
          .select("id, member_id, week_sunday, wed_status, thu_status, sat_prayer_status, sat_fellowship_status, sun_am_status, sun_pm_status, lesson_plan_status, lesson_plan_done")
          .in("week_sunday", pastSundays)
          .order("id", { ascending: true })
      ),
      adminClient
        .from("teacher_push_subs")
        .select("endpoint, p256dh, auth, role, member_id"),
    ]);

    const activeMembers = members ?? [];
    const activeStudents = students ?? [];
    const allSubs = (subs ?? []) as PushSubRow[];

    const stuAttMap = new Map<string, Record<string, unknown>>();
    for (const r of stuAtt ?? []) {
      stuAttMap.set(`${r.student_id}_${r.week_sunday}`, r);
    }

    const staffAttMap = new Map<string, Record<string, unknown>>();
    for (const r of staffAtt ?? []) {
      staffAttMap.set(`${r.member_id}_${r.week_sunday}`, r);
    }

    // 1) 분반별 미완료 학생 건수 계산
    const missingByClass = new Map<string, { weeks: Set<string>; count: number }>();
    for (const st of activeStudents) {
      if (!st.class_name) continue;
      for (const sun of pastSundays) {
        const rec = stuAttMap.get(`${st.id}_${sun}`);
        if (!isStudentWeekComplete(rec)) {
          if (!missingByClass.has(st.class_name)) {
            missingByClass.set(st.class_name, { weeks: new Set(), count: 0 });
          }
          const entry = missingByClass.get(st.class_name)!;
          entry.weeks.add(sun);
          entry.count++;
        }
      }
    }

    // 2) 교사 출석 미완료 건수 계산 (임원 알림용)
    const missingStaffWeeks = new Set<string>();
    let missingStaffCount = 0;
    for (const mb of activeMembers) {
      for (const sun of pastSundays) {
        const rec = staffAttMap.get(`${mb.id}_${sun}`);
        if (!isStaffWeekComplete(rec)) {
          missingStaffWeeks.add(sun);
          missingStaffCount++;
        }
      }
    }

    const memberById = new Map(activeMembers.map((m) => [m.id, m]));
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

    for (const sub of allSubs) {
      // 분반 담임/보조 교사에게 학생 출석 미입력 알림
      const member = sub.member_id ? memberById.get(sub.member_id) : null;
      const prefs = (member?.push_prefs && typeof member.push_prefs === "object"
        ? member.push_prefs
        : {}) as Record<string, unknown>;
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

      // 임원 기기에게 교사 출석 미입력 알림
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
      missing_classes: missingByClass.size,
      missing_staff_count: missingStaffCount,
      sent,
      failed,
      cleaned,
    });
  } catch (err) {
    console.error("teacher-cron-remind error:", err);
    return jsonResponse(req, { error: "Cron reminder failed" }, 500);
  }
});
