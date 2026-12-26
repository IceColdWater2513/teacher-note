import { createClient } from "npm:@supabase/supabase-js@2";
import { buildPushHTTPRequest } from "npm:@pushforge/builder";
import { corsPreflightResponse, jsonResponse } from "../_shared/cors.ts";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface PushSubRow {
  endpoint: string;
  p256dh: string;
  auth: string;
  role: "teacher" | "admin";
  member_id: string | null;
}

interface PushRequestBody {
  title?: string;
  body?: string;
  url?: string;
  target_role?: "all" | "teacher" | "admin" | "selected";
  target_member_ids?: string[];
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return corsPreflightResponse(req);
  }
  if (req.method !== "POST") {
    return jsonResponse(req, { error: "Method not allowed" }, 405);
  }

  try {
    // 1. Authorization Bearer JWT 추출
    const authHeader = req.headers.get("Authorization") ?? "";
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      return jsonResponse(req, { error: "인증 토큰이 필요합니다." }, 401);
    }
    const token = match[1].trim();

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceKey =
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ??
      Deno.env.get("TEACHER_SUPABASE_SECRET_KEY") ??
      "";
    const vapidPrivateJwkRaw = Deno.env.get("VAPID_PRIVATE_JWK") ?? "";
    const vapidSubject = Deno.env.get("VAPID_SUBJECT") ?? "";

    if (!supabaseUrl || !serviceKey || !vapidPrivateJwkRaw || !vapidSubject) {
      console.error("Missing required teacher-send-push env/secrets");
      return jsonResponse(
        req,
        { error: "푸시 서버 설정이 완료되지 않았습니다." },
        500,
      );
    }

    let privateJWK: JsonWebKey;
    try {
      privateJWK = JSON.parse(vapidPrivateJwkRaw) as JsonWebKey;
    } catch {
      console.error("Invalid VAPID_PRIVATE_JWK JSON format");
      return jsonResponse(
        req,
        { error: "VAPID 키 형식이 올바르지 않습니다." },
        500,
      );
    }

    const adminClient = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // 2. JWT 직접 검증 (verify_jwt = false 대응)
    const {
      data: { user },
      error: authError,
    } = await adminClient.auth.getUser(token);

    if (authError || !user) {
      return jsonResponse(
        req,
        { error: "유효하지 않거나 만료된 세션입니다." },
        401,
      );
    }

    // 3. teacher_roles에서 admin 권한 확인
    const { data: roleRow, error: roleError } = await adminClient
      .from("teacher_roles")
      .select("role")
      .eq("user_id", user.id)
      .maybeSingle();

    if (roleError || roleRow?.role !== "admin") {
      return jsonResponse(
        req,
        { error: "임원 교사만 푸시 알림을 발송할 수 있습니다." },
        403,
      );
    }

    // 4. 요청 본문 검증
    const payload = (await req.json().catch(() => null)) as
      | PushRequestBody
      | null;
    const title = typeof payload?.title === "string" ? payload.title.trim() : "";
    const body = typeof payload?.body === "string" ? payload.body.trim() : "";
    const rawUrl = typeof payload?.url === "string" ? payload.url.trim() : "";
    const rawTargetRole = payload?.target_role;
    const targetRole =
      rawTargetRole === "teacher" ||
      rawTargetRole === "admin" ||
      rawTargetRole === "selected"
        ? rawTargetRole
        : "all";
    const targetMemberIds = Array.isArray(payload?.target_member_ids)
      ? [
          ...new Set(
            payload.target_member_ids.filter(
              (id): id is string =>
                typeof id === "string" && UUID_REGEX.test(id),
            ),
          ),
        ]
      : [];

    if (!title || !body) {
      return jsonResponse(
        req,
        { error: "알림 제목과 내용을 입력해 주세요." },
        400,
      );
    }

    if (targetRole === "selected" && targetMemberIds.length === 0) {
      return jsonResponse(
        req,
        { error: "발송할 교사를 1명 이상 선택해 주세요." },
        400,
      );
    }

    // 상대 경로/해시만 허용 (외부 URL 차단)
    const safeHashOrPath =
      rawUrl.startsWith("#") || rawUrl.startsWith("./") ? rawUrl : "./";

    // 5. 공지/푸시 알림 피드 기록 (미확인 알림 목록 노출용)
    try {
      const notifTargetRole =
        targetMemberIds.length > 0 ? "selected" : targetRole;
      await adminClient.from("teacher_notifications").insert({
        event_type: "manual_push",
        title: title.slice(0, 120),
        body: body.slice(0, 260),
        target_url: safeHashOrPath.startsWith("#") ? safeHashOrPath : "#notices",
        target_role: notifTargetRole,
        target_member_ids: targetMemberIds,
        ref_type: "push",
        ref_id: "",
      });
    } catch {
      // 알림 기록 실패는 푸시 발송 성공을 막지 않음
    }

    // 6. service_role로 구독 목록 조회
    let query = adminClient
      .from("teacher_push_subs")
      .select("endpoint, p256dh, auth, role, member_id");

    if (targetMemberIds.length > 0) {
      query = query.in("member_id", targetMemberIds);
    } else if (targetRole !== "all") {
      query = query.eq("role", targetRole);
    }

    const { data: subs, error: subsError } = await query;
    if (subsError) {
      console.error("Failed to fetch subscriptions:", subsError.message);
      return jsonResponse(req, { error: "구독 목록 조회 실패" }, 500);
    }

    if (!subs || subs.length === 0) {
      return jsonResponse(req, { total: 0, sent: 0, failed: 0, cleaned: 0 });
    }

    const expiredSet = new Set<string>();
    let sent = 0;
    let failed = 0;

    // 6. 전체 기기 병렬 발송 + 410/404 만료 endpoint 수집
    const results = await Promise.allSettled(
      (subs as PushSubRow[]).map(async (sub) => {
        const { endpoint, headers, body: encryptedBody } =
          await buildPushHTTPRequest({
            privateJWK,
            subscription: {
              endpoint: sub.endpoint,
              keys: {
                p256dh: sub.p256dh,
                auth: sub.auth,
              },
            },
            message: {
              payload: {
                title,
                body,
                url: safeHashOrPath,
                timestamp: Date.now(),
              },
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
          return "expired";
        }
        if (!res.ok) {
          const text = await res.text().catch(() => "");
          console.warn(`Push failed (${res.status}):`, text.slice(0, 200));
          return "failed";
        }
        return "sent";
      }),
    );

    for (const r of results) {
      if (r.status === "fulfilled" && r.value === "sent") {
        sent++;
      } else {
        failed++;
        if (r.status === "rejected") {
          console.warn("Push error:", r.reason);
        }
      }
    }

    // 7. 만료된 기기(410/404) 자동 삭제 정리
    const expiredEndpoints = [...expiredSet];
    let cleaned = 0;
    if (expiredEndpoints.length > 0) {
      const { error: delError } = await adminClient
        .from("teacher_push_subs")
        .delete()
        .in("endpoint", expiredEndpoints);

      if (delError) {
        console.error("Failed to clean expired push subs:", delError.message);
      } else {
        cleaned = expiredEndpoints.length;
      }
    }

    return jsonResponse(req, {
      total: subs.length,
      sent,
      failed,
      cleaned,
    });
  } catch (err) {
    console.error("teacher-send-push unexpected error:", err);
    return jsonResponse(
      req,
      { error: "푸시 발송 처리 중 오류가 발생했습니다." },
      500,
    );
  }
});
