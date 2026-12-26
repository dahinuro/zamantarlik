import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const MEDIA_BUCKET = "zamantarlik-media";
const CONFIRMATION_PHRASE = "HESABIMI SİL";
const MAX_AUTH_AGE_SECONDS = 10 * 60;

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
      const values = Object.values(parsed);
      const defaultValue = (parsed as Record<string, unknown>).default;
      if (typeof defaultValue === "string") return defaultValue;
      const first = values.find((value) => typeof value === "string");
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

async function removeUserMedia(admin: ReturnType<typeof createClient>, userId: string) {
  const bucket = admin.storage.from(MEDIA_BUCKET);

  async function removeFolder(folderPath: string): Promise<void> {
    const entries: Array<{ name: string; id?: string | null }> = [];
    let offset = 0;

    // Read every page before deleting, so offset pagination cannot skip files.
    while (true) {
      const { data, error } = await bucket.list(folderPath, { limit: 1000, offset });
      if (error) throw new Error("Medya dosyaları listelenemedi: " + error.message);
      const page = data || [];
      entries.push(...page);
      if (page.length < 1000) break;
      offset += page.length;
    }

    const folders = entries.filter((entry) => !entry.id).map((entry) => folderPath + "/" + entry.name);
    const files = entries.filter((entry) => !!entry.id).map((entry) => folderPath + "/" + entry.name);

    for (const childFolder of folders) {
      await removeFolder(childFolder);
    }
    for (let index = 0; index < files.length; index += 100) {
      const batch = files.slice(index, index + 100);
      const { error } = await bucket.remove(batch);
      if (error) throw new Error("Medya dosyaları silinemedi: " + error.message);
    }
  }

  await removeFolder(userId);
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
    if (!bearerMatch) return jsonResponse(401, { error: "Oturum doğrulanamadı. Yeniden giriş yap." });

    const projectUrl = Deno.env.get("SUPABASE_URL");
    const publishableKey = Deno.env.get("SUPABASE_ANON_KEY") || getKeyFromMap("SUPABASE_PUBLISHABLE_KEYS");
    const secretKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || getKeyFromMap("SUPABASE_SECRET_KEYS");
    if (!projectUrl || !publishableKey || !secretKey) {
      console.error("Supabase function environment is missing required keys.");
      return jsonResponse(500, { error: "Sunucu yapılandırması tamamlanmamış. Yöneticiyle iletişime geç." });
    }

    const accessToken = bearerMatch[1];
    const callerClient = createClient(projectUrl, publishableKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
      global: { headers: { Authorization: authorization } },
    });
    // getUser validates the caller's token against Supabase Auth.
    const { data: userData, error: userError } = await callerClient.auth.getUser(accessToken);
    if (userError || !userData.user) {
      return jsonResponse(401, { error: "Oturum doğrulanamadı. Yeniden giriş yap." });
    }
    const user = userData.user;

    const body = await request.json().catch(() => ({}));
    if (body?.confirmation !== CONFIRMATION_PHRASE) {
      return jsonResponse(400, { error: "Hesap silme onayı eksik." });
    }

    // Permanent accounts must have re-authenticated with their password recently.
    // Anonymous guest accounts have no password, so the current signed-in session
    // and the explicit typed confirmation are required instead.
    if (!user.is_anonymous) {
      const payload = readJwtPayload(accessToken);
      const authTime = Number(payload.auth_time);
      const age = Math.floor(Date.now() / 1000) - authTime;
      if (!Number.isFinite(authTime) || age < -60 || age > MAX_AUTH_AGE_SECONDS) {
        return jsonResponse(403, { error: "Güvenlik için şifreni yeniden doğrulamalısın." });
      }
    }

    const admin = createClient(projectUrl, secretKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });

    // Supabase Auth refuses to delete users who still own Storage objects.
    // User uploads are stored under <auth.uid()>/ in the private media bucket.
    await removeUserMedia(admin, user.id);

    // Rooms created by this account use SET NULL on created_by; remove those rooms
    // explicitly so their memberships and messages are not left behind.
    const { error: roomsError } = await admin
      .from("chat_rooms")
      .delete()
      .eq("created_by", user.id);
    if (roomsError) throw new Error("Kullanıcının sohbet odaları temizlenemedi: " + roomsError.message);

    // Related profile, entries, letters, roles, posts, messages and shares are
    // removed by the database's ON DELETE CASCADE foreign keys.
    const { error: deleteError } = await admin.auth.admin.deleteUser(user.id, false);
    if (deleteError) throw new Error("Hesap silinemedi: " + deleteError.message);

    return jsonResponse(200, { ok: true });
  } catch (error) {
    console.error("delete-account failed:", error);
    return jsonResponse(500, { error: error instanceof Error ? error.message : "Hesap silme sırasında beklenmeyen bir hata oluştu." });
  }
});
