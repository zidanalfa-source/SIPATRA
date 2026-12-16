// =====================================================
// KONFIGURASI SUPABASE (WAJIB DIISI)
// -----------------------------------------------------
// Cara isi:
// 1. Buka Supabase > Settings (ikon gear) > Data API
//    - Copy "Project URL" lalu paste ke SUPABASE_URL
// 2. Buka Supabase > Settings > API Keys
//    - Copy "Publishable key" (sb_publishable_...) lalu paste ke SUPABASE_ANON_KEY
//
// PENTING:
// - JANGAN pakai Secret key / service_role key.
// - Publishable/anon key aman dipakai di web selama RLS aktif.
// =====================================================

export const SUPABASE_URL = "https://igpybjcfffzddqqktdpu.supabase.co"; 
export const SUPABASE_ANON_KEY = "sb_publishable_cVgQlApNrI0rgJPugbvnng_ZFux65NG"; 

export function isSupabaseConfigured() {
  return (
    typeof SUPABASE_URL === "string" &&
    SUPABASE_URL.startsWith("https://") &&
    !SUPABASE_URL.includes("PASTE_PROJECT_URL_DI_SINI") &&
    typeof SUPABASE_ANON_KEY === "string" &&
    SUPABASE_ANON_KEY.length > 20 &&
    !SUPABASE_ANON_KEY.includes("PASTE_PUBLISHABLE_KEY_DI_SINI")
  );
}
