// @ts-nocheck -- Deno Edge Function: VS Code's TypeScript checker doesn't know Deno globals or URL imports.
// Supabase Edge Function: admin user management for SIPATRA.
// Deploy: supabase functions deploy admin-users
// Requires (auto-provided in Supabase): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  if (!supabaseUrl || !serviceKey || !anonKey) {
    return json({ error: "Server misconfigured" }, 500);
  }

  const authHeader = req.headers.get("Authorization") ?? "";
  const authed = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userErr } = await authed.auth.getUser();
  if (userErr || !userData?.user) return json({ error: "Unauthorized" }, 401);
  const adminUser = userData.user;

  const admin = createClient(supabaseUrl, serviceKey);

  // Check role. Prefer service-role read; fallback to the caller's own RLS read.
  const { data: roleRow, error: roleErr } = await admin
    .from("user_roles")
    .select("role")
    .eq("user_id", adminUser.id)
    .maybeSingle();
  let resolvedRole = roleRow?.role ?? null;
  if (!resolvedRole) {
    const { data: ownRole } = await authed
      .from("user_roles")
      .select("role")
      .eq("user_id", adminUser.id)
      .maybeSingle();
    resolvedRole = ownRole?.role ?? null;
  }
  if (resolvedRole !== "admin") {
    return json({
      error: "Forbidden: akun ini bukan admin",
      debug: { userId: adminUser.id, role: resolvedRole, roleErr: roleErr?.message ?? null },
    }, 403);
  }

  let payload: any = {};
  try {
    payload = await req.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }
  const action = String(payload?.action || "");
  const targetUserId = String(payload?.targetUserId || "");
  const redirectTo = String(payload?.redirectTo || "");

  async function audit(detail: Record<string, unknown> = {}) {
    await admin.from("admin_audit_log").insert({
      admin_id: adminUser.id,
      action,
      target_user_id: targetUserId || null,
      detail,
    });
  }

  try {
    if (action === "list") {
      const { data: profiles } = await admin
        .from("profiles")
        .select("id, nama_pelatih, status, created_at")
        .order("created_at", { ascending: false });
      const { data: roles } = await admin.from("user_roles").select("user_id, role");
      const roleMap = new Map((roles || []).map((r: any) => [r.user_id, r.role]));

      const users: any[] = [];
      let page = 1;
      const perPage = 200;
      // paginate auth users
      while (true) {
        const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
        if (error) throw error;
        users.push(...(data?.users || []));
        if (!data?.users?.length || data.users.length < perPage) break;
        page += 1;
        if (page > 10) break; // safety cap
      }
      const userMap = new Map(users.map((u: any) => [u.id, u]));

      // athlete counts
      const { data: athletes } = await admin.from("athletes").select("id, user_id");
      const counts = new Map<string, number>();
      for (const a of athletes || []) counts.set(a.user_id, (counts.get(a.user_id) || 0) + 1);

      // include users that may not have profile row yet
      const ids = new Set<string>([...(profiles || []).map((p: any) => p.id), ...users.map((u: any) => u.id)]);
      const profileMap = new Map((profiles || []).map((p: any) => [p.id, p]));

      const rows = Array.from(ids).map((id) => {
        const u: any = userMap.get(id);
        const p: any = profileMap.get(id);
        return {
          id,
          email: u?.email || null,
          nama_pelatih: p?.nama_pelatih || u?.user_metadata?.nama_pelatih || null,
          role: roleMap.get(id) || "coach",
          status: p?.status || "aktif",
          created_at: u?.created_at || p?.created_at || null,
          last_sign_in_at: u?.last_sign_in_at || null,
          banned_until: u?.banned_until || null,
          athlete_count: counts.get(id) || 0,
        };
      }).sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));

      return json({ ok: true, users: rows });
    }

    if (!targetUserId) return json({ error: "targetUserId required" }, 400);
    if (targetUserId === adminUser.id && (action === "deactivate" || action === "delete")) {
      return json({ error: "Tidak bisa menonaktifkan/menghapus akun sendiri" }, 400);
    }

    if (action === "send-reset") {
      const { data: target } = await admin.auth.admin.getUserById(targetUserId);
      const email = target?.user?.email;
      if (!email) return json({ error: "Email user tidak ditemukan" }, 400);
      const options = redirectTo ? { redirectTo } : undefined;
      const { error } = await admin.auth.resetPasswordForEmail(email, options);
      if (error) throw error;
      await audit({ email });
      return json({ ok: true });
    }

    if (action === "deactivate") {
      const { error } = await admin.auth.admin.updateUserById(targetUserId, { ban_duration: "876000h" }); // ~100 years
      if (error) throw error;
      await admin.from("profiles").upsert({ id: targetUserId, status: "nonaktif" }, { onConflict: "id" });
      await audit({});
      return json({ ok: true });
    }

    if (action === "activate") {
      const { error } = await admin.auth.admin.updateUserById(targetUserId, { ban_duration: "none" });
      if (error) throw error;
      await admin.from("profiles").upsert({ id: targetUserId, status: "aktif" }, { onConflict: "id" });
      await audit({});
      return json({ ok: true });
    }

    if (action === "delete") {
      const confirmEmail = String(payload?.confirmEmail || "").trim().toLowerCase();
      const { data: target } = await admin.auth.admin.getUserById(targetUserId);
      const email = String(target?.user?.email || "").toLowerCase();
      if (!email || confirmEmail !== email) {
        return json({ error: "Konfirmasi email tidak cocok" }, 400);
      }
      await audit({ email });
      const { error } = await admin.auth.admin.deleteUser(targetUserId);
      if (error) throw error;
      return json({ ok: true });
    }

    return json({ error: "Unknown action" }, 400);
  } catch (err: any) {
    return json({ error: err?.message || String(err) }, 500);
  }
});
