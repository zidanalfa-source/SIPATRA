import { supabase } from "./supabaseClient.js";

function requireClient() {
  if (!supabase) throw new Error("Supabase belum dikonfigurasi.");
  return supabase;
}

export async function adminAction(payload) {
  const sb = requireClient();
  const { data, error } = await sb.functions.invoke("admin-users", { body: payload });
  if (error) {
    // supabase-js wraps non-2xx; try to surface server message
    let message = error.message || "Gagal memanggil fungsi admin.";
    try {
      const ctx = error.context;
      if (ctx && typeof ctx.json === "function") {
        const body = await ctx.json();
        if (body?.error) message = body.error;
      }
    } catch (_) {}
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function fetchMyRole(userId) {
  const sb = requireClient();
  // Prefer RPC (works even when direct table grants are tight).
  try {
    const { data, error } = await sb.rpc("my_role");
    if (!error && typeof data === "string" && data) return data;
  } catch (_) {}

  const { data, error } = await sb
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .maybeSingle();
  // If table/policy doesn't exist yet, treat as coach so app still works.
  if (error) return "coach";
  return data?.role || "coach";
}
