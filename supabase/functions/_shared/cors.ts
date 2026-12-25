const BASE_ALLOW_HEADERS =
  "authorization, x-client-info, apikey, content-type";

export function buildCorsHeaders(req: Request): HeadersInit {
  const origin = req.headers.get("Origin") ?? "";
  const allowedEnv = Deno.env.get("TEACHER_ALLOWED_ORIGINS") ?? "";
  const allowedList = allowedEnv
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  // TEACHER_ALLOWED_ORIGINS 미설정 시 초기 개발 편의를 위해 "*" 허용
  // 운영 시 예: "https://<아이디>.github.io,http://localhost:8080"
  const allowOrigin =
    allowedList.length === 0
      ? "*"
      : allowedList.includes(origin)
        ? origin
        : allowedList[0];

  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Headers": BASE_ALLOW_HEADERS,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

export function jsonResponse(
  req: Request,
  body: unknown,
  status = 200,
  extraHeaders?: HeadersInit,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...buildCorsHeaders(req),
      "Content-Type": "application/json; charset=utf-8",
      ...extraHeaders,
    },
  });
}

export function corsPreflightResponse(req: Request): Response {
  return new Response("ok", {
    status: 200,
    headers: buildCorsHeaders(req),
  });
}
