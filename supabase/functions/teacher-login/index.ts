import { createClient } from "npm:@supabase/supabase-js@2";
import { corsPreflightResponse, jsonResponse } from "../_shared/cors.ts";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PIN_REGEX = /^\d{4}$/;
const DEFAULT_PIN = "0000";

function bytesToHex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function generateSaltHex(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

async function hashPin(pin: string, saltHex: string): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    enc.encode(pin),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: enc.encode(saltHex),
      iterations: 10000,
      hash: "SHA-256",
    },
    keyMaterial,
    256,
  );
  return bytesToHex(new Uint8Array(bits));
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function verifyMemberPin(
  adminClient: ReturnType<typeof createClient>,
  memberId: string,
  inputPin: string,
): Promise<{ ok: boolean; isDefaultPin: boolean; hadRow: boolean }> {
  const { data: pinRow, error } = await adminClient
    .from("teacher_member_pins")
    .select("pin_hash, pin_salt, is_default_pin")
    .eq("member_id", memberId)
    .maybeSingle();

  if (error) {
    throw new Error(`PIN 조회 실패: ${error.message}`);
  }

  if (!pinRow) {
    // 아직 개인 PIN이 설정되지 않은 교사는 초기 비밀번호(0000)로 처리
    const ok = timingSafeEqualStr(inputPin, DEFAULT_PIN);
    return { ok, isDefaultPin: true, hadRow: false };
  }

  const computed = await hashPin(inputPin, pinRow.pin_salt);
  const ok = timingSafeEqualStr(computed, pinRow.pin_hash);
  return { ok, isDefaultPin: Boolean(pinRow.is_default_pin), hadRow: true };
}

async function saveMemberPin(
  adminClient: ReturnType<typeof createClient>,
  memberId: string,
  newPin: string,
): Promise<boolean> {
  const salt = generateSaltHex();
  const hash = await hashPin(newPin, salt);
  const isDefaultPin = newPin === DEFAULT_PIN;
  const { error } = await adminClient
    .from("teacher_member_pins")
    .upsert(
      {
        member_id: memberId,
        pin_hash: hash,
        pin_salt: salt,
        is_default_pin: isDefaultPin,
      },
      { onConflict: "member_id" },
    );
  if (error) {
    throw new Error(`PIN 저장 실패: ${error.message}`);
  }
  return isDefaultPin;
}

async function verifyCallerRole(
  req: Request,
  adminClient: ReturnType<typeof createClient>,
): Promise<"teacher" | "admin" | null> {
  const authHeader = req.headers.get("Authorization") ?? "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const token = match[1].trim();
  const {
    data: { user },
    error: authError,
  } = await adminClient.auth.getUser(token);
  if (authError || !user) return null;

  const { data: roleRow, error: roleError } = await adminClient
    .from("teacher_roles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();
  if (roleError || !roleRow) return null;
  if (roleRow.role === "admin") return "admin";
  if (roleRow.role === "teacher") return "teacher";
  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return corsPreflightResponse(req);
  }
  if (req.method !== "POST") {
    return jsonResponse(req, { error: "Method not allowed" }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const publicKey =
      Deno.env.get("SUPABASE_ANON_KEY") ??
      Deno.env.get("TEACHER_SUPABASE_PUBLISHABLE_KEY") ??
      "";
    const serviceKey =
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ??
      Deno.env.get("TEACHER_SUPABASE_SECRET_KEY") ??
      "";

    if (!supabaseUrl || !publicKey || !serviceKey) {
      console.error("Missing Supabase URL or API keys");
      return jsonResponse(req, { error: "Supabase 연결 설정 오류" }, 500);
    }

    const adminClient = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const body = await req.json().catch(() => null);
    const action = typeof body?.action === "string" ? body.action : "login";

    // ---------------------------------------------------------------
    // Action 1: 로그인 화면 이름 드롭다운 목록 + 현재 기준 연도/제목
    // ---------------------------------------------------------------
    if (action === "list_members") {
      const [mRes, sRes] = await Promise.all([
        adminClient
          .from("teacher_members")
          .select("id, display_name")
          .eq("is_active", true)
          .order("sort_order", { ascending: true })
          .order("display_name", { ascending: true }),
        adminClient
          .from("teacher_app_settings")
          .select("active_year, site_title")
          .eq("id", "default")
          .maybeSingle(),
      ]);

      if (mRes.error) {
        console.error("list_members failed:", mRes.error.message);
        return jsonResponse(
          req,
          { error: "교사 목록을 불러오지 못했습니다." },
          500,
        );
      }

      const activeYear = Number(sRes.data?.active_year) || 2027;
      const siteTitle =
        sRes.data?.site_title || `${activeYear} 중고등부 교사수첩`;

      return jsonResponse(
        req,
        {
          members: mRes.data ?? [],
          active_year: activeYear,
          site_title: siteTitle,
        },
        200,
        { "Cache-Control": "no-store" },
      );
    }

    // ---------------------------------------------------------------
    // Action 2: 본인 4자리 PIN 변경 (로그인된 교사/임원)
    // ---------------------------------------------------------------
    if (action === "change_pin") {
      const callerRole = await verifyCallerRole(req, adminClient);
      if (!callerRole) {
        return jsonResponse(req, { error: "로그인이 필요합니다." }, 401);
      }

      const memberId =
        typeof body?.member_id === "string" ? body.member_id.trim() : "";
      const currentPin =
        typeof body?.current_pin === "string" ? body.current_pin.trim() : "";
      const newPin =
        typeof body?.new_pin === "string" ? body.new_pin.trim() : "";

      if (!UUID_REGEX.test(memberId)) {
        return jsonResponse(req, { error: "교사 정보가 올바르지 않습니다." }, 400);
      }
      if (!PIN_REGEX.test(currentPin) || !PIN_REGEX.test(newPin)) {
        return jsonResponse(
          req,
          { error: "비밀번호(PIN)는 숫자 4자리로 입력해 주세요." },
          400,
        );
      }

      const check = await verifyMemberPin(adminClient, memberId, currentPin);
      if (!check.ok) {
        return jsonResponse(
          req,
          { error: "현재 비밀번호(PIN)가 일치하지 않습니다." },
          401,
        );
      }

      const isDefaultPin = await saveMemberPin(adminClient, memberId, newPin);
      return jsonResponse(
        req,
        { ok: true, is_default_pin: isDefaultPin },
        200,
        { "Cache-Control": "no-store" },
      );
    }

    // ---------------------------------------------------------------
    // Action 3: [임원 전용] 특정 교사 PIN을 초기값(0000)으로 초기화
    // ---------------------------------------------------------------
    if (action === "reset_pin") {
      const callerRole = await verifyCallerRole(req, adminClient);
      if (callerRole !== "admin") {
        return jsonResponse(
          req,
          { error: "임원 교사만 비밀번호를 초기화할 수 있습니다." },
          403,
        );
      }

      const memberId =
        typeof body?.member_id === "string" ? body.member_id.trim() : "";
      if (!UUID_REGEX.test(memberId)) {
        return jsonResponse(req, { error: "초기화할 교사를 선택해 주세요." }, 400);
      }

      const { data: memberRow, error: mErr } = await adminClient
        .from("teacher_members")
        .select("id, display_name")
        .eq("id", memberId)
        .maybeSingle();

      if (mErr || !memberRow) {
        return jsonResponse(req, { error: "교사 정보를 찾을 수 없습니다." }, 404);
      }

      await saveMemberPin(adminClient, memberId, DEFAULT_PIN);
      return jsonResponse(
        req,
        { ok: true, member_id: memberRow.id, display_name: memberRow.display_name },
        200,
        { "Cache-Control": "no-store" },
      );
    }

    // ---------------------------------------------------------------
    // Action 4: [임원 전용] 교사별 PIN 변경 여부(초기 0000 여부) 조회
    // ---------------------------------------------------------------
    if (action === "list_pin_statuses") {
      const callerRole = await verifyCallerRole(req, adminClient);
      if (callerRole !== "admin") {
        return jsonResponse(req, { error: "임원 교사만 조회할 수 있습니다." }, 403);
      }

      const { data: pinRows, error } = await adminClient
        .from("teacher_member_pins")
        .select("member_id, is_default_pin, updated_at");
      if (error) {
        return jsonResponse(req, { error: "PIN 상태 조회 실패" }, 500);
      }

      return jsonResponse(
        req,
        { statuses: pinRows ?? [] },
        200,
        { "Cache-Control": "no-store" },
      );
    }

    // ---------------------------------------------------------------
    // Action 4-B: 본인 PIN 초기값(0000) 여부 조회 (자동 로그인 기기 동기화용)
    // ---------------------------------------------------------------
    if (action === "check_my_pin_status") {
      const callerRole = await verifyCallerRole(req, adminClient);
      if (!callerRole) {
        return jsonResponse(req, { error: "로그인이 필요합니다." }, 401);
      }
      const memberId =
        typeof body?.member_id === "string" ? body.member_id.trim() : "";
      if (!UUID_REGEX.test(memberId)) {
        return jsonResponse(req, { error: "교사 정보가 올바르지 않습니다." }, 400);
      }
      const { data: pinRow, error } = await adminClient
        .from("teacher_member_pins")
        .select("is_default_pin")
        .eq("member_id", memberId)
        .maybeSingle();
      if (error) {
        return jsonResponse(req, { error: "PIN 상태 조회 실패" }, 500);
      }
      const isDefaultPin = pinRow ? Boolean(pinRow.is_default_pin) : true;
      return jsonResponse(
        req,
        { is_default_pin: isDefaultPin },
        200,
        { "Cache-Control": "no-store" },
      );
    }

    // ---------------------------------------------------------------
    // Action 5: 이름 선택 + 개인 4자리 숫자 PIN 로그인 (횟수 제한/잠금 없음)
    // ---------------------------------------------------------------
    if (action !== "login") {
      return jsonResponse(req, { error: "지원하지 않는 요청입니다." }, 400);
    }

    const memberId =
      typeof body?.member_id === "string" ? body.member_id.trim() : "";
    const rawPin =
      typeof body?.pin === "string"
        ? body.pin
        : typeof body?.password === "string"
          ? body.password
          : "";
    const inputPin = rawPin.trim();

    if (!UUID_REGEX.test(memberId)) {
      return jsonResponse(req, { error: "교사 이름을 선택해 주세요." }, 400);
    }
    if (!PIN_REGEX.test(inputPin)) {
      return jsonResponse(
        req,
        { error: "숫자 4자리 비밀번호(PIN)를 입력해 주세요. (초기 비밀번호: 0000)" },
        400,
      );
    }

    const teacherEmail = Deno.env.get("TEACHER_AUTH_EMAIL") ?? "";
    const teacherAuthPw = Deno.env.get("TEACHER_AUTH_PASSWORD") ?? "";
    const adminEmail = Deno.env.get("ADMIN_AUTH_EMAIL") ?? "";
    const adminAuthPw = Deno.env.get("ADMIN_AUTH_PASSWORD") ?? "";

    if (!teacherEmail || !teacherAuthPw || !adminEmail || !adminAuthPw) {
      console.error("Missing required internal auth secrets");
      return jsonResponse(
        req,
        { error: "서버 인증 설정이 완료되지 않았습니다." },
        500,
      );
    }

    // 1. 선택된 교사가 활성 명단에 존재하는지 확인 + role_hint 조회
    const { data: memberRow, error: memberError } = await adminClient
      .from("teacher_members")
      .select("id, display_name, class_name, team_name, position, role_hint, is_active")
      .eq("id", memberId)
      .maybeSingle();

    if (memberError || !memberRow || !memberRow.is_active) {
      return jsonResponse(
        req,
        { error: "선택하신 교사 정보를 찾을 수 없습니다." },
        404,
      );
    }

    // 2. 개인 4자리 PIN 검증 (실패 잠금 없음)
    const pinCheck = await verifyMemberPin(adminClient, memberId, inputPin);
    if (!pinCheck.ok) {
      return jsonResponse(
        req,
        { error: "비밀번호(숫자 4자리)가 일치하지 않습니다." },
        401,
      );
    }

    // 최초 로그인(미등록 행) 시 초기 PIN 0000 해시 자동 생성
    if (!pinCheck.hadRow) {
      await saveMemberPin(adminClient, memberId, DEFAULT_PIN).catch(() => undefined);
    }

    // 3. 임원 권한은 오직 DB teacher_members.role_hint 로만 결정
    const targetRole: "admin" | "teacher" =
      memberRow.role_hint === "admin" ? "admin" : "teacher";
    const targetEmail = targetRole === "admin" ? adminEmail : teacherEmail;
    const targetPassword = targetRole === "admin" ? adminAuthPw : teacherAuthPw;

    // 4. 내부 계정으로 세션 발급
    const authClient = createClient(supabaseUrl, publicKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data, error } = await authClient.auth.signInWithPassword({
      email: targetEmail,
      password: targetPassword,
    });

    if (error || !data.session || !data.user) {
      console.error("Internal signInWithPassword failed:", error?.message);
      return jsonResponse(req, { error: "세션 발급에 실패했습니다." }, 500);
    }

    // 5. teacher_roles 실제 매핑 2차 확인
    const { data: roleRow, error: roleError } = await adminClient
      .from("teacher_roles")
      .select("role")
      .eq("user_id", data.user.id)
      .maybeSingle();

    if (roleError || !roleRow || roleRow.role !== targetRole) {
      console.error(
        "teacher_roles mismatch:",
        roleError?.message,
        roleRow?.role,
        targetRole,
      );
      return jsonResponse(req, { error: "교사 권한 매핑을 확인해 주세요." }, 403);
    }

    return jsonResponse(
      req,
      {
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
        role: roleRow.role,
        is_default_pin: pinCheck.isDefaultPin,
        member: {
          id: memberRow.id,
          display_name: memberRow.display_name,
          class_name: memberRow.class_name ?? "",
          team_name: memberRow.team_name ?? "",
          position: memberRow.position ?? "",
        },
      },
      200,
      { "Cache-Control": "no-store" },
    );
  } catch (err) {
    console.error("teacher-login unexpected error:", err);
    return jsonResponse(
      req,
      { error: "로그인 처리 중 오류가 발생했습니다." },
      500,
    );
  }
});
