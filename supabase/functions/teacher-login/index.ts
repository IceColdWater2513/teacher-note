import { createClient } from "npm:@supabase/supabase-js@2";
import { corsPreflightResponse, jsonResponse } from "../_shared/cors.ts";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// SHA-256 해시 후 고정 시간 비교 (비밀번호 길이/타이밍 유출 방지)
async function timingSafePasswordEqual(a: string, b: string): Promise<boolean> {
  if (!a || !b) return false;
  const encoder = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(a)),
    crypto.subtle.digest("SHA-256", encoder.encode(b)),
  ]);
  const bytesA = new Uint8Array(hashA);
  const bytesB = new Uint8Array(hashB);
  let diff = 0;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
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
    // Action 1: 로그인 화면 이름 드롭다운 목록 (최소 정보만 반환)
    // ---------------------------------------------------------------
    if (action === "list_members") {
      const { data: members, error } = await adminClient
        .from("teacher_members")
        .select("id, display_name")
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .order("display_name", { ascending: true });

      if (error) {
        console.error("list_members failed:", error.message);
        return jsonResponse(
          req,
          { error: "교사 목록을 불러오지 못했습니다." },
          500,
        );
      }

      return jsonResponse(
        req,
        { members: members ?? [] },
        200,
        { "Cache-Control": "no-store" },
      );
    }

    // ---------------------------------------------------------------
    // Action 2: 개별 교사 선택 + 공용 비밀번호 로그인
    // ---------------------------------------------------------------
    if (action !== "login") {
      return jsonResponse(req, { error: "지원하지 않는 요청입니다." }, 400);
    }

    const memberId =
      typeof body?.member_id === "string" ? body.member_id.trim() : "";
    const inputPassword =
      typeof body?.password === "string" ? body.password.trim() : "";

    if (!UUID_REGEX.test(memberId)) {
      return jsonResponse(req, { error: "이름을 선택해 주세요." }, 400);
    }
    if (!inputPassword) {
      return jsonResponse(req, { error: "비밀번호를 입력해 주세요." }, 400);
    }

    const teacherSharedPw = Deno.env.get("TEACHER_SHARED_PASSWORD") ?? "";
    const adminSharedPw = Deno.env.get("TEACHER_ADMIN_PASSWORD") ?? "";
    const teacherEmail = Deno.env.get("TEACHER_AUTH_EMAIL") ?? "";
    const teacherAuthPw = Deno.env.get("TEACHER_AUTH_PASSWORD") ?? "";
    const adminEmail = Deno.env.get("ADMIN_AUTH_EMAIL") ?? "";
    const adminAuthPw = Deno.env.get("ADMIN_AUTH_PASSWORD") ?? "";

    if (
      !teacherSharedPw ||
      !adminSharedPw ||
      !teacherEmail ||
      !teacherAuthPw ||
      !adminEmail ||
      !adminAuthPw
    ) {
      console.error("Missing required teacher-login secrets");
      return jsonResponse(
        req,
        { error: "서버 인증 설정이 완료되지 않았습니다." },
        500,
      );
    }

    // 1. 공용 비밀번호 검증 (권한은 오직 입력된 비밀번호로만 결정)
    const [isAdminMatch, isTeacherMatch] = await Promise.all([
      timingSafePasswordEqual(inputPassword, adminSharedPw),
      timingSafePasswordEqual(inputPassword, teacherSharedPw),
    ]);

    let targetRole: "admin" | "teacher" | null = null;
    let targetEmail = "";
    let targetPassword = "";

    if (isAdminMatch) {
      targetRole = "admin";
      targetEmail = adminEmail;
      targetPassword = adminAuthPw;
    } else if (isTeacherMatch) {
      targetRole = "teacher";
      targetEmail = teacherEmail;
      targetPassword = teacherAuthPw;
    }

    if (!targetRole) {
      return jsonResponse(
        req,
        { error: "비밀번호가 일치하지 않습니다." },
        401,
      );
    }

    // 2. 선택된 교사가 활성 명단에 존재하는지 확인
    const { data: memberRow, error: memberError } = await adminClient
      .from("teacher_members")
      .select("id, display_name, class_name, team_name, position, is_active")
      .eq("id", memberId)
      .maybeSingle();

    if (memberError || !memberRow || !memberRow.is_active) {
      return jsonResponse(
        req,
        { error: "선택하신 교사 정보를 찾을 수 없습니다." },
        404,
      );
    }

    // 3. 내부 계정으로 세션 발급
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

    // 4. teacher_roles 실제 매핑 2차 확인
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
