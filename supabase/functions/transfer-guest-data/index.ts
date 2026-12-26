import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function getKeyFromMap(envName: string): string | null {
  const raw = Deno.env.get(envName);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed === "string") return parsed;
    if (parsed && typeof parsed === "object") {
      const map = parsed as Record<string, unknown>;
      if (typeof map.default === "string") return map.default;
      const first = Object.values(map).find((value) => typeof value === "string");
      return typeof first === "string" ? first : null;
    }
  } catch {
    return raw;
  }
  return null;
}

function readJwtPayload(token: string): Record<string, unknown> {
  const segment = token.split(".")[1];
  if (!segment) throw new Error("Oturum belirteci okunamadı.");
  const normalized = segment.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return jsonResponse(405, { error: "Yalnızca POST isteği kabul edilir." });
  }

  try {
    const authorization = request.headers.get("Authorization") || "";
    const bearerMatch = authorization.match(/^Bearer\s+(.+)$/i);
    if (!bearerMatch) {
      return jsonResponse(401, { error: "Kalıcı üyelik oturumu doğrulanamadı." });
    }

    const projectUrl = Deno.env.get("SUPABASE_URL");
    const publishableKey =
      Deno.env.get("SUPABASE_ANON_KEY") ||
      getKeyFromMap("SUPABASE_PUBLISHABLE_KEYS");
    const secretKey =
      getKeyFromMap("SUPABASE_SECRET_KEYS") ||
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!projectUrl || !publishableKey || !secretKey) {
      console.error("transfer-guest-data: missing server configuration");
      return jsonResponse(500, { error: "Sunucu yapılandırması tamamlanmamış." });
    }

    const memberToken = bearerMatch[1];
    const body = await request.json().catch(() => ({}));
    const guestToken =
      typeof body?.guestAccessToken === "string" ? body.guestAccessToken : "";

    if (!guestToken || guestToken.length > 10000) {
      return jsonResponse(400, { error: "Misafir oturumu bulunamadı. Misafir hesabına geri dönüp tekrar dene." });
    }

    const memberClient = createClient(projectUrl, publishableKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    const { data: memberData, error: memberError } =
      await memberClient.auth.getUser(memberToken);

    if (memberError || !memberData.user) {
      return jsonResponse(401, { error: "Kalıcı üyelik oturumu geçersiz." });
    }
    const member = memberData.user;

    if (member.is_anonymous || !member.email || !member.email_confirmed_at) {
      return jsonResponse(403, { error: "Aktarım için e-posta adresi doğrulanmış kalıcı üyelik gerekli." });
    }

    const payload = readJwtPayload(memberToken);
    // Supabase access-token JWTs store authentication time per method in
    // amr[].timestamp; auth_time belongs to OIDC ID tokens, not access tokens.
    const authMethods = Array.isArray(payload.amr) ? payload.amr : [];
    const passwordAuthTimes = authMethods
      .filter((entry): entry is Record<string, unknown> =>
        !!entry &&
        typeof entry === "object" &&
        (entry as Record<string, unknown>).method === "password"
      )
      .map((entry) => Number(entry.timestamp))
      .filter((timestamp) => Number.isFinite(timestamp));
    const authTime = passwordAuthTimes.length
      ? Math.max(...passwordAuthTimes)
      : NaN;
    const age = Math.floor(Date.now() / 1000) - authTime;
    if (!Number.isFinite(authTime) || age < -60 || age > 600) {
      return jsonResponse(403, { error: "Güvenlik için kalıcı hesabına yeniden giriş yapmalısın." });
    }

    const guestClient = createClient(projectUrl, publishableKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    const { data: guestData, error: guestError } =
      await guestClient.auth.getUser(guestToken);

    if (guestError || !guestData.user) {
      return jsonResponse(401, { error: "Misafir oturumu doğrulanamadı. Misafir hesabına geri dönüp tekrar dene." });
    }
    const guest = guestData.user;

    if (!guest.is_anonymous) {
      return jsonResponse(403, { error: "Kaynak hesap misafir hesabı değil." });
    }
    if (guest.id === member.id) {
      return jsonResponse(400, { error: "Kaynak ve hedef hesap aynı olamaz." });
    }

    const admin = createClient(projectUrl, secretKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });

    const { data, error } = await admin.rpc("transfer_guest_data", {
      p_guest_id: guest.id,
      p_member_id: member.id,
    });

    if (error) {
      console.error("transfer-guest-data database operation failed:", error.message);
      return jsonResponse(500, { error: "Kayıtlar güvenli biçimde aktarılamadı. Misafir hesabındaki veriler korunmuştur." });
    }

    return jsonResponse(200, {
      ok: true,
      transferred: data || {},
      guestAccountPreserved: true,
    });
  } catch (error) {
    console.error("transfer-guest-data failed:", error);
    return jsonResponse(500, {
      error: error instanceof Error ? error.message : "Aktarım sırasında beklenmeyen bir hata oluştu.",
    });
  }
});
