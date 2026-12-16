import { supabase } from "./supabaseClient.js";

function requireClient() {
  if (!supabase) throw new Error("Supabase belum dikonfigurasi. Isi js/config.js dulu.");
  return supabase;
}

export async function getCurrentUser() {
  const sb = requireClient();
  const { data, error } = await sb.auth.getUser();
  if (error) throw error;
  return data.user;
}

// ================== ATHLETES ==================
export async function listAthletes() {
  const sb = requireClient();
  const { data, error } = await sb
    .from("athletes")
    .select("*")
    .order("nama", { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function createAthlete(payload) {
  const sb = requireClient();
  const user = await getCurrentUser();
  const row = { ...payload, user_id: user.id };
  const { data, error } = await sb.from("athletes").insert(row).select().single();
  if (error) throw error;
  return data;
}

export async function updateAthlete(id, payload) {
  const sb = requireClient();
  const { data, error } = await sb
    .from("athletes")
    .update({ ...payload })
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteAthlete(id) {
  const sb = requireClient();
  const { error } = await sb.from("athletes").delete().eq("id", id);
  if (error) throw error;
}

// ================== SESSIONS + ITEMS ==================
export async function createTestSession(sessionPayload, itemsPayload) {
  const sb = requireClient();
  const user = await getCurrentUser();

  const sessionRow = { ...sessionPayload, user_id: user.id };
  const { data: session, error: sessionError } = await sb
    .from("test_sessions")
    .insert(sessionRow)
    .select()
    .single();
  if (sessionError) throw sessionError;

  if (Array.isArray(itemsPayload) && itemsPayload.length > 0) {
    const rows = itemsPayload.map((it) => ({
      ...it,
      user_id: user.id,
      session_id: session.id,
      athlete_id: session.athlete_id,
    }));
    const { error: itemsError } = await sb.from("test_items").insert(rows);
    if (itemsError) {
      // rollback sederhana: hapus sesi agar tidak jadi sesi kosong yatim
      await sb.from("test_sessions").delete().eq("id", session.id);
      throw itemsError;
    }
  }

  return session;
}

export async function listSessionsWithItems({ athleteId = null, limit = 200 } = {}) {
  const sb = requireClient();
  let q = sb
    .from("test_sessions")
    .select(`
      *,
      athletes:athlete_id (id, nama, cabang_olahraga, jenis_kelamin),
      test_items (*)
    `)
    .order("tanggal_tes", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(limit);

  if (athleteId) q = q.eq("athlete_id", athleteId);

  const { data, error } = await q;
  if (error) throw error;
  return (data || []).map((s) => ({
    ...s,
    test_items: (s.test_items || []).sort((a, b) => {
      const ca = (a.kategori || "").localeCompare(b.kategori || "");
      if (ca !== 0) return ca;
      const na = (a.nama_tes || "").localeCompare(b.nama_tes || "");
      if (na !== 0) return na;
      return new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime();
    }),
  }));
}

export async function deleteSession(sessionId) {
  const sb = requireClient();
  const { error } = await sb.from("test_sessions").delete().eq("id", sessionId);
  if (error) throw error;
}

export async function listTestItems({ athleteId = null, testKey = null } = {}) {
  const sb = requireClient();
  let q = sb
    .from("test_items")
    .select(`
      *,
      test_sessions:session_id (id, tanggal_tes, athlete_id, created_at)
    `)
    .order("created_at", { ascending: true });

  if (athleteId) q = q.eq("athlete_id", athleteId);
  if (testKey) q = q.eq("test_key", testKey);

  const { data, error } = await q;
  if (error) throw error;

  // normalisasi tanggal dari session + urut kronologis stabil
  const rows = (data || []).map((it) => ({
    ...it,
    tanggal_tes: it.test_sessions?.tanggal_tes || it.created_at?.slice(0, 10) || null,
    session_created_at: it.test_sessions?.created_at || null,
  }));
  rows.sort((a, b) => {
    const da = new Date(a.tanggal_tes || 0).getTime();
    const db = new Date(b.tanggal_tes || 0).getTime();
    if (da !== db) return da - db;
    const sa = new Date(a.session_created_at || a.created_at || 0).getTime();
    const sbt = new Date(b.session_created_at || b.created_at || 0).getTime();
    if (sa !== sbt) return sa - sbt;
    return new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime();
  });
  return rows;
}

export async function getDashboardStats() {
  const sb = requireClient();
  const [athletesRes, sessionsRes, itemsRes] = await Promise.all([
    sb.from("athletes").select("id", { count: "exact", head: true }),
    sb.from("test_sessions").select("id", { count: "exact", head: true }),
    sb.from("test_items").select("id", { count: "exact", head: true }),
  ]);
  if (athletesRes.error) throw athletesRes.error;
  if (sessionsRes.error) throw sessionsRes.error;
  if (itemsRes.error) throw itemsRes.error;
  return {
    athletes: athletesRes.count || 0,
    sessions: sessionsRes.count || 0,
    items: itemsRes.count || 0,
  };
}

/* ==========================================================
   PLANNING (MVP 1) - Musim / Fase Bompa / Target KPI
   ========================================================== */

export async function listSportSeasons() {
  const sb = requireClient();
  const { data, error } = await sb
    .from("sport_seasons")
    .select("*")
    .order("start_date", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function createSportSeason(payload) {
  const sb = requireClient();
  const user = await getCurrentUser();
  const { data, error } = await sb
    .from("sport_seasons")
    .insert({ ...payload, user_id: user.id })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function updateSportSeason(id, payload) {
  const sb = requireClient();
  const { data, error } = await sb
    .from("sport_seasons")
    .update({ ...payload })
    .eq("id", id)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function deleteSportSeason(id) {
  const sb = requireClient();
  const { error } = await sb.from("sport_seasons").delete().eq("id", id);
  if (error) throw error;
}

// Persist the biomotor sub-phase blocks (JSONB array on the season row).
export async function updateSeasonBiomotorBlocks(seasonId, blocks) {
  const sb = requireClient();
  const payload = Array.isArray(blocks) ? blocks : [];
  const { data, error } = await sb
    .from("sport_seasons")
    .update({ biomotor_blocks: payload })
    .eq("id", seasonId)
    .select("id, biomotor_blocks")
    .single();
  if (error) throw error;
  return data;
}

// Persist the planned test / try-out / try-in agenda (JSONB array).
export async function updateSeasonEvents(seasonId, events) {
  const sb = requireClient();
  const payload = Array.isArray(events) ? events : [];
  const { data, error } = await sb
    .from("sport_seasons")
    .update({ season_events: payload })
    .eq("id", seasonId)
    .select("id, season_events")
    .single();
  if (error) throw error;
  return data;
}

export async function listSeasonPhases(seasonId) {
  const sb = requireClient();
  const { data, error } = await sb
    .from("season_phases")
    .select("*")
    .eq("season_id", seasonId)
    .order("order_index", { ascending: true })
    .order("start_date", { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function saveSeasonPhase(payload) {
  const sb = requireClient();
  const user = await getCurrentUser();
  if (payload.id) {
    const { id, ...values } = payload;
    const { data, error } = await sb
      .from("season_phases")
      .update(values)
      .eq("id", id)
      .select("*")
      .single();
    if (error) throw error;
    return data;
  }
  const { data, error } = await sb
    .from("season_phases")
    .insert({ ...payload, user_id: user.id })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function deleteSeasonPhase(id) {
  const sb = requireClient();
  const { error } = await sb.from("season_phases").delete().eq("id", id);
  if (error) throw error;
}

export async function replaceSeasonPhases(seasonId, phases) {
  const sb = requireClient();
  const user = await getCurrentUser();
  const { error: delErr } = await sb.from("season_phases").delete().eq("season_id", seasonId);
  if (delErr) throw delErr;
  if (!phases.length) return [];
  const rows = phases.map((p, idx) => ({
    ...p,
    user_id: user.id,
    season_id: seasonId,
    order_index: p.order_index ?? idx + 1,
  }));
  const { data, error } = await sb
    .from("season_phases")
    .insert(rows)
    .select("*")
    .order("order_index", { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function listSeasonAthletes(seasonId) {
  const sb = requireClient();
  const { data, error } = await sb
    .from("season_athletes")
    .select("id, season_id, athlete_id, is_active, created_at, athletes(id, nama, jenis_kelamin, cabang_olahraga)")
    .eq("season_id", seasonId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function setSeasonAthletes(seasonId, athleteIds) {
  const sb = requireClient();
  const user = await getCurrentUser();
  const { data: existing, error: exErr } = await sb
    .from("season_athletes")
    .select("id, athlete_id")
    .eq("season_id", seasonId);
  if (exErr) throw exErr;

  const existingIds = new Set((existing || []).map((r) => r.athlete_id));
  const wanted = new Set(athleteIds);
  const toInsert = athleteIds
    .filter((id) => !existingIds.has(id))
    .map((athlete_id) => ({ season_id: seasonId, athlete_id, is_active: true, user_id: user.id }));
  const toDelete = (existing || [])
    .filter((r) => !wanted.has(r.athlete_id))
    .map((r) => r.id);

  if (toInsert.length) {
    const { error } = await sb.from("season_athletes").insert(toInsert);
    if (error) throw error;
  }
  if (toDelete.length) {
    const { error } = await sb.from("season_athletes").delete().in("id", toDelete);
    if (error) throw error;
  }
  return listSeasonAthletes(seasonId);
}

export async function listSeasonTargetTemplates(seasonId) {
  const sb = requireClient();
  const { data, error } = await sb
    .from("season_target_templates")
    .select("*")
    .eq("season_id", seasonId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function saveSeasonTargetTemplate(payload) {
  const sb = requireClient();
  const user = await getCurrentUser();
  if (payload.id) {
    const { id, ...values } = payload;
    const { data, error } = await sb
      .from("season_target_templates")
      .update(values)
      .eq("id", id)
      .select("*")
      .single();
    if (error) throw error;
    return data;
  }
  const { data, error } = await sb
    .from("season_target_templates")
    .insert({ ...payload, user_id: user.id })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function deleteSeasonTargetTemplate(id) {
  const sb = requireClient();
  const { error } = await sb.from("season_target_templates").delete().eq("id", id);
  if (error) throw error;
}

export async function listSeasonAthleteTargets(seasonId, athleteId = null) {
  const sb = requireClient();
  let q = sb
    .from("season_athlete_targets")
    .select("*")
    .eq("season_id", seasonId)
    .order("created_at", { ascending: true });
  if (athleteId) q = q.eq("athlete_id", athleteId);
  const { data, error } = await q;
  if (error) throw error;
  return data || [];
}

export async function upsertSeasonAthleteTargets(rows, { ignoreDuplicates = false } = {}) {
  const sb = requireClient();
  if (!rows.length) return [];
  const user = await getCurrentUser();
  const payload = rows.map((row) => ({ ...row, user_id: user.id }));
  const { data, error } = await sb
    .from("season_athlete_targets")
    .upsert(payload, { onConflict: "season_id,athlete_id,test_key", ignoreDuplicates })
    .select("*");
  if (error) throw error;
  return data || [];
}

export async function updateSeasonAthleteTarget(id, payload) {
  const sb = requireClient();
  const { data, error } = await sb
    .from("season_athlete_targets")
    .update(payload)
    .eq("id", id)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function deleteSeasonAthleteTarget(id) {
  const sb = requireClient();
  const { error } = await sb.from("season_athlete_targets").delete().eq("id", id);
  if (error) throw error;
}

export async function deleteSeasonAthleteTargetsForAthletes(seasonId, athleteIds) {
  if (!athleteIds.length) return;
  const sb = requireClient();
  const { error } = await sb
    .from("season_athlete_targets")
    .delete()
    .eq("season_id", seasonId)
    .in("athlete_id", athleteIds);
  if (error) throw error;
}

// ================== ANNUAL PLAN: SEASON WEEKS ==================
export async function listSeasonWeeks(seasonId) {
  const sb = requireClient();
  const { data, error } = await sb
    .from("season_weeks")
    .select("*")
    .eq("season_id", seasonId)
    .order("week_index", { ascending: true });
  if (error) throw error;
  return data || [];
}

function weekPayload(row, userId, seasonId) {
  const keep = {
    week_index: row.week_index,
    start_date: row.start_date,
    end_date: row.end_date,
    phase_id: row.phase_id || null,
    mesocycle_label: row.mesocycle_label || null,
    focus_text: row.focus_text || null,
    volume_pct: Number.isFinite(Number(row.volume_pct)) ? Number(row.volume_pct) : 60,
    intensity_pct: Number.isFinite(Number(row.intensity_pct)) ? Number(row.intensity_pct) : 60,
    notes: row.notes || null,
    is_customized: row.is_customized === true,
  };
  return { ...keep, user_id: userId, season_id: seasonId };
}

// Upsert the generated weeks and delete any week rows that no longer exist
// (e.g. after the season dates were shortened).
export async function syncSeasonWeeks(seasonId, rows) {
  const sb = requireClient();
  const user = await getCurrentUser();
  const payload = (rows || []).map((row) => weekPayload(row, user.id, seasonId));

  if (payload.length) {
    const { error } = await sb
      .from("season_weeks")
      .upsert(payload, { onConflict: "season_id,week_index" });
    if (error) throw error;
  }

  const keepIndexes = payload.map((row) => row.week_index);
  let del = sb.from("season_weeks").delete().eq("season_id", seasonId);
  if (keepIndexes.length) del = del.not("week_index", "in", `(${keepIndexes.join(",")})`);
  const { error: delErr } = await del;
  if (delErr) throw delErr;

  return listSeasonWeeks(seasonId);
}

export async function updateSeasonWeek(id, payload) {
  const sb = requireClient();
  const values = { ...payload, is_customized: true };
  const { data, error } = await sb
    .from("season_weeks")
    .update(values)
    .eq("id", id)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function deleteSeasonWeek(id) {
  const sb = requireClient();
  const { error } = await sb.from("season_weeks").delete().eq("id", id);
  if (error) throw error;
}

// ================== FASE 2: PROGRAM LATIHAN ==================
export async function listTrainingSessions(seasonId, { athleteId = null } = {}) {
  const sb = requireClient();
  let query = sb
    .from("training_sessions")
    .select("*, athletes(id, nama)")
    .eq("season_id", seasonId)
    .order("session_date", { ascending: true })
    .order("start_time", { ascending: true });
  if (athleteId) query = query.eq("athlete_id", athleteId);
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

export async function saveTrainingSession(payload) {
  const sb = requireClient();
  const user = await getCurrentUser();
  if (payload.id) {
    const { id, ...values } = payload;
    const { data, error } = await sb
      .from("training_sessions")
      .update(values)
      .eq("id", id)
      .select("*, athletes(id, nama)")
      .single();
    if (error) throw error;
    return data;
  }
  const { data, error } = await sb
    .from("training_sessions")
    .insert({ ...payload, user_id: user.id })
    .select("*, athletes(id, nama)")
    .single();
  if (error) throw error;
  return data;
}

export async function deleteTrainingSession(id) {
  const sb = requireClient();
  const { error } = await sb.from("training_sessions").delete().eq("id", id);
  if (error) throw error;
}

// ================== FASE 2: PROFIL INDIVIDU ATLET ==================
export async function listSeasonAthleteProfiles(seasonId) {
  const sb = requireClient();
  const { data, error } = await sb
    .from("season_athlete_profiles")
    .select("*")
    .eq("season_id", seasonId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function upsertSeasonAthleteProfile(payload) {
  const sb = requireClient();
  const user = await getCurrentUser();
  const row = { ...payload, user_id: user.id };
  const { data, error } = await sb
    .from("season_athlete_profiles")
    .upsert(row, { onConflict: "season_id,athlete_id" })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function createSeasonPhasesBulk(rows) {
  const sb = requireClient();
  const user = await getCurrentUser();
  if (!rows.length) return [];
  const payload = rows.map((r) => ({ ...r, user_id: user.id }));
  const { data, error } = await sb.from("season_phases").insert(payload).select("*");
  if (error) throw error;
  return data || [];
}

export async function createSeasonTargetTemplatesBulk(rows) {
  const sb = requireClient();
  const user = await getCurrentUser();
  if (!rows.length) return [];
  const payload = rows.map((r) => ({ ...r, user_id: user.id }));
  const { data, error } = await sb.from("season_target_templates").insert(payload).select("*");
  if (error) throw error;
  return data || [];
}

export async function createSeasonAthleteTargetsBulk(rows) {
  const sb = requireClient();
  const user = await getCurrentUser();
  if (!rows.length) return [];
  const payload = rows.map((r) => ({ ...r, user_id: user.id }));
  const { data, error } = await sb.from("season_athlete_targets").insert(payload).select("*");
  if (error) throw error;
  return data || [];
}

export async function createTrainingSessionsBulk(rows) {
  const sb = requireClient();
  const user = await getCurrentUser();
  if (!rows.length) return [];
  const payload = rows.map((r) => ({ ...r, user_id: user.id }));
  const { data, error } = await sb.from("training_sessions").insert(payload).select("*, athletes(id, nama)");
  if (error) throw error;
  return data || [];
}

export async function createSeasonAthleteProfilesBulk(rows) {
  const sb = requireClient();
  const user = await getCurrentUser();
  if (!rows.length) return [];
  const payload = rows.map((r) => ({ ...r, user_id: user.id }));
  const { data, error } = await sb.from("season_athlete_profiles").insert(payload).select("*");
  if (error) throw error;
  return data || [];
}

// ================== PROFILES (admin/head coach read-only) ==================
export async function listProfiles() {
  const sb = requireClient();
  const { data, error } = await sb
    .from("profiles")
    .select("id, nama_pelatih, status, created_at")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data || [];
}

// ================== ADMIN: COACH DETAIL (READ-ONLY) ==================
// Uses head-coach SELECT policies; mutations remain owner-only in RLS.
export async function listCoachSnapshot(coachId) {
  const sb = requireClient();
  if (!coachId) throw new Error("Coach id wajib.");
  const [athletesRes, seasonsRes, sessionsRes] = await Promise.all([
    sb.from("athletes").select("*").eq("user_id", coachId).order("nama", { ascending: true }),
    sb.from("sport_seasons").select("*").eq("user_id", coachId).order("start_date", { ascending: false }),
    sb.from("test_sessions")
      .select("*, athletes:athlete_id (id, nama, cabang_olahraga), test_items (*)")
      .eq("user_id", coachId)
      .order("tanggal_tes", { ascending: false })
      .limit(500),
  ]);
  if (athletesRes.error) throw athletesRes.error;
  if (seasonsRes.error) throw seasonsRes.error;
  if (sessionsRes.error) throw sessionsRes.error;

  const seasons = seasonsRes.data || [];
  const seasonIds = seasons.map((x) => x.id);
  let phases = [], weeks = [], training = [], targets = [], seasonAthletes = [];
  if (seasonIds.length) {
    const [phasesRes, weeksRes, trainingRes, targetsRes, saRes] = await Promise.all([
      sb.from("season_phases").select("*").in("season_id", seasonIds),
      sb.from("season_weeks").select("*").in("season_id", seasonIds).order("week_index", { ascending: true }),
      sb.from("training_sessions").select("*, athletes(id, nama)").in("season_id", seasonIds).order("session_date", { ascending: true }),
      sb.from("season_athlete_targets").select("*").in("season_id", seasonIds),
      sb.from("season_athletes").select("*").in("season_id", seasonIds),
    ]);
    if (phasesRes.error) throw phasesRes.error;
    if (weeksRes.error) throw weeksRes.error;
    if (trainingRes.error) throw trainingRes.error;
    if (targetsRes.error) throw targetsRes.error;
    if (saRes.error) throw saRes.error;
    phases = phasesRes.data || [];
    weeks = weeksRes.data || [];
    training = trainingRes.data || [];
    targets = targetsRes.data || [];
    seasonAthletes = saRes.data || [];
  }
  return {
    athletes: athletesRes.data || [],
    seasons,
    phases,
    weeks,
    training,
    targets,
    seasonAthletes,
    sessions: (sessionsRes.data || []).map((s) => ({
      ...s,
      test_items: (s.test_items || []).sort((a, b) =>
        String(a.kategori || "").localeCompare(String(b.kategori || "")) ||
        String(a.nama_tes || "").localeCompare(String(b.nama_tes || ""))
      ),
    })),
  };
}
