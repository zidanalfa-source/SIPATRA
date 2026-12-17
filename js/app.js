import { supabase, isSupabaseConfigured } from "./supabaseClient.js";
import { getSession, signIn, signUp, signOut, onAuthStateChange, getDisplayName, requestPasswordReset, updatePassword } from "./auth.js";
import { adminAction, fetchMyRole } from "./admin.js";
import {
  listAthletes, createAthlete, updateAthlete, deleteAthlete,
  createTestSession, listSessionsWithItems, deleteSession, listTestItems, getDashboardStats,
  listSportSeasons, createSportSeason, updateSportSeason, deleteSportSeason,
  listSeasonPhases, saveSeasonPhase, deleteSeasonPhase, replaceSeasonPhases,
  listSeasonAthletes, setSeasonAthletes,
  listSeasonTargetTemplates, saveSeasonTargetTemplate, deleteSeasonTargetTemplate,
  listSeasonAthleteTargets, upsertSeasonAthleteTargets, updateSeasonAthleteTarget, deleteSeasonAthleteTarget,
  deleteSeasonAthleteTargetsForAthletes,
  listSeasonWeeks, syncSeasonWeeks, updateSeasonWeek,
  updateSeasonBiomotorBlocks, updateSeasonEvents,
  listTrainingSessions, saveTrainingSession, deleteTrainingSession,
  listSeasonAthleteProfiles, upsertSeasonAthleteProfile,
  createSeasonPhasesBulk, createSeasonTargetTemplatesBulk, createSeasonAthleteTargetsBulk,
  createTrainingSessionsBulk, createSeasonAthleteProfilesBulk,
  listProfiles, listCoachSnapshot,
} from "./storage.js";
import { TEST_CATEGORIES, CATEGORY_BY_KEY, getOption, getOptionByTestKey, allTestOptions } from "./tests.js";
import {
  toNumber, round, formatNumber, formatDateId, calcAge, calcBMI, bmiCategory,
  computeTestResult, evaluateTrend, trendText, escapeHtml, compareByDateAsc,
} from "./calc.js";
import { renderTrendChart, renderLoadCurveSvg, renderEmptyChart, destroyTrendChart } from "./charts.js";
import {
  buildSeasonWeeks, buildWeeklySeries, phasePeriodLabel, phaseLabel as bompaPhaseLabel, toISODate,
  BIOMOTOR_ROWS, BIOMOTOR_LABELS, BIOMOTOR_ACCENT, BIOMOTOR_SUGGESTIONS,
  buildDefaultBiomotorBlocks, normalizeBiomotorBlocks, detectBiomotorConflict,
  layoutBiomotorRow, groupConsecutiveWeeks, shortMonthLabel, formatWeekRangeLabel,
  SEASON_EVENT_LABELS, normalizeSeasonEvents, summarizeEventBadges,
  eventResultCount,
  TRAINING_SESSION_TYPES, TRAINING_SESSION_TYPE_LABELS, TRAINING_STATUS_LABELS,
  normalizeWeeklyOverrides, effectiveWeekLoad, findWeekForDate,
  normalizeTrainingSessions, groupTrainingSessionsByWeek,
  calcTrainingLoad, sessionLoadValue, weeklyTrainingLoad, weeklyLoadSpike,
} from "./periodization.js";
import { exportHistoryExcel, exportPeriodizationExcel, buildHistoryRowsByAthlete, loadExcelJs, sanitizeFilename } from "./exportExcel.js";

/* ==========================================================
   STATE
   ========================================================== */
const state = {
  user: null,
  role: "coach",
  adminUsers: [],
  coachProfiles: [],
  selectedCoachFilterId: "",
  selectedAdminCoachId: "",
  adminCoachDetail: null,
  adminCoachDetailSeasonId: "",
  adminCalendarWeekWidth: 52,
  athletes: [],
  sessions: [],      // sessions with items (recent/all loaded)
  items: [],         // flat items for current analysis filter
  currentPage: "dashboard",
  monitoringTab: "input",
  planningTab: "calendar",
  editingAthleteId: null,
  dashboardChart: null,
  analysisChart: null,
  selectedDashAthlete: "",
  selectedDashTestKey: "",
  selectedAnalysisAthlete: "",
  selectedAnalysisTestKey: "",
  selectedAnalysisSeasonId: "",
  selectedReportAthlete: "",
  reportHistoryExpanded: false,
  // Planning / Bompa season
  seasons: [],
  selectedPlanningSport: "",
  selectedSeasonId: "",
  seasonPhases: [],
  seasonAthletes: [],
  seasonTemplates: [],
  seasonTargets: [],
  seasonWeeks: [],       // generated + persisted periodisasi latihan weeks
  biomotorBlocks: [],    // sub-phase blocks (JSONB biomotor_blocks)
  biomotorPreview: null, // live draft while editing a block
  biomotorDraft: null,   // open modal draft
  biomotorConflictIds: new Set(),
  biomotorIsCustom: false,
  seasonEvents: [],       // agenda tes / try out / try in (JSONB season_events)
  seasonEventDraft: null, // open agenda modal draft
  // Fase 2/3: program latihan + individualisasi atlet
  trainingSessions: [],
  trainingAvailable: true,
  trainingSessionDraft: null,
  athleteProfiles: [],
  profilesAvailable: true,
  programAthleteFilter: "",
  programStatusFilter: "",
  programTypeFilter: "",
  programWeekView: "days",
  selectedProfileAthleteId: "",
  periodWeekWidth: 52,
  periodScrollLeft: 0,
  editingWeekIndex: null,
  planningItems: [],
  planningKpiView: "template",
  selectedTargetAthleteId: "",
  // Progress chart display mode
  dashChartMode: "weekly",
  analysisChartMode: "weekly",
  // Export Excel
  exportSessions: [],
  exportLoading: false,
};

const TEST_OPTIONS = allTestOptions();

/* ==========================================================
   UTIL DOM
   ========================================================== */
const $ = (id) => document.getElementById(id);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

function show(el, yes = true) {
  if (!el) return;
  el.classList.toggle("hidden", !yes);
}

function toast(message, type = "info") {
  const wrap = $("toast-container");
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = message;
  wrap.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transition = "opacity .2s ease";
    setTimeout(() => el.remove(), 200);
  }, 3200);
}

function setGlobalMessage(message = "", type = "info") {
  const el = $("global-message");
  el.textContent = message;
  el.className = `global-message ${message ? type : ""}`.trim();
}

function setAuthMessage(message = "", type = "info") {
  const el = $("auth-message");
  el.textContent = message;
  el.className = `auth-message ${message ? type : ""}`.trim();
}

function setFormMessage(elId, message = "", type = "info") {
  const el = $(elId);
  if (!el) return;
  el.textContent = message;
  el.className = `form-message ${message ? type : ""}`.trim();
}

function setLoading(btn, loading, loadingText = "Memproses...") {
  if (!btn) return;
  if (!btn.dataset.originalText) btn.dataset.originalText = btn.textContent;
  btn.disabled = loading;
  btn.textContent = loading ? loadingText : btn.dataset.originalText;
}

function fmtDateInput(d = new Date()) {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function normalizeSport(v) {
  return String(v || "").trim();
}

function getAthleteById(id) {
  return state.athletes.find((a) => a.id === id) || null;
}

function athleteLabel(a) {
  if (!a) return "-";
  const sport = a.cabang_olahraga ? ` • ${a.cabang_olahraga}` : "";
  return `${a.nama}${sport}`;
}

function uniqueSports() {
  const set = new Set(state.athletes.map((a) => normalizeSport(a.cabang_olahraga)).filter(Boolean));
  return Array.from(set);
}

function confirmAction(message) {
  return window.confirm(message);
}

function safeErr(err) {
  console.error(err);
  return err?.message || "Terjadi kesalahan. Coba lagi.";
}

/* ==========================================================
   NAV / PAGE
   ========================================================== */
const PAGE_META = {
  dashboard: { eyebrow: "Ringkasan", title: "Dashboard", subtitle: "Pantau ringkasan data dan perkembangan performa atlet." },
  athletes:  { eyebrow: "Manajemen", title: "Data Atlet", subtitle: "Kelola profil atlet dan antropometri dasar." },
  monitoring: { eyebrow: "Pencatatan & Evaluasi", title: "Monitoring Tes", subtitle: "Catat hasil tes dan lihat riwayat/grafik dalam satu tempat." },
  input:     { eyebrow: "Pencatatan", title: "Input Sesi Tes", subtitle: "Catat sesi tes biomotor atlet secara dinamis." },
  analysis:  { eyebrow: "Analisis", title: "Riwayat & Analisis", subtitle: "Lihat riwayat pengukuran dan grafik tren per jenis tes." },
  report:    { eyebrow: "Laporan", title: "Laporan Atlet", subtitle: "Cetak atau simpan laporan performa atlet sebagai PDF." },
  planning:  { eyebrow: "Perencanaan", title: "Perencanaan Musim", subtitle: "Susun fase Bompa mingguan, kalender periodisasi, kurva volume-intensitas, dan target KPI atlet per musim." },
  admin:     { eyebrow: "Admin", title: "Daftar Pelatih", subtitle: "Pilih pelatih untuk melihat data dan progresnya (mode lihat saja)." },
};

function goToPage(page) {
  if (isAdmin() && page !== "admin") page = "admin";
  if (page === "admin" && !isAdmin()) page = "dashboard";
  if (page === "monitoring") page = state.monitoringTab || "input";
  if (page === "input" || page === "analysis") state.monitoringTab = page;
  const navPage = page === "input" || page === "analysis" ? "monitoring" : page;
  state.currentPage = page;
  $$(".page").forEach((p) => p.classList.toggle("active", p.id === `page-${page}`));
  $$(".nav-item[data-page]").forEach((btn) => btn.classList.toggle("active", btn.dataset.page === navPage));
  $$(".page-tab[data-monitoring-tab]").forEach((btn) => {
    const active = btn.dataset.monitoringTab === state.monitoringTab;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", active ? "true" : "false");
  });
  if (page === "planning") setPlanningTab(state.planningTab);
  const meta = PAGE_META[navPage] || PAGE_META.dashboard;
  $("page-eyebrow").textContent = meta.eyebrow;
  $("page-title").textContent = meta.title;
  $("page-subtitle").textContent = meta.subtitle;
  $("page-header-actions").style.display = page === "dashboard" ? "flex" : "none";
  closeSidebar();
  // refresh page-specific content
  if (page === "dashboard") void refreshDashboard();
  if (page === "analysis") void refreshAnalysis();
  if (page === "report") void refreshReport();
  if (page === "planning") void refreshPlanning();
  if (page === "admin") void loadAdminUsers();
  if (page === "input") syncSessionAthleteOptions();
}

function setPlanningTab(tab) {
  const tabs = ["calendar", "program", "athletes", "phases"];
  if (!tabs.includes(tab)) tab = "calendar";
  state.planningTab = tab;
  $$(".page-tab[data-planning-tab]").forEach((btn) => {
    const active = btn.dataset.planningTab === tab;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", active ? "true" : "false");
  });
  tabs.forEach((key) => {
    const panel = $(`planning-tab-${key}`);
    if (panel) panel.classList.toggle("hidden", key !== tab);
  });
}

function openSidebar() {
  $("sidebar").classList.add("open");
  $("sidebar-overlay").classList.add("show");
}
function closeSidebar() {
  $("sidebar").classList.remove("open");
  $("sidebar-overlay").classList.remove("show");
}

/* ==========================================================
   AUTH UI
   ========================================================== */
function showAuthScreen() {
  $("auth-screen").classList.remove("hidden");
  $("app-shell").classList.add("hidden");
}
function showAppShell() {
  $("auth-screen").classList.add("hidden");
  $("app-shell").classList.remove("hidden");
}

function setUserUI(user) {
  state.user = user;
  const name = getDisplayName(user);
  $("user-name").textContent = name;
  $("user-email").textContent = user?.email || "-";
  $("user-avatar").textContent = (name || "P").trim().charAt(0).toUpperCase();
  $("report-coach-name").textContent = name || "________________________";
}

function isAdmin() {
  return state.role === "admin";
}

function applyRoleUI() {
  const admin = isAdmin();
  $$(".coach-only-nav").forEach((el) => el.classList.toggle("hidden", admin));
  $$(".admin-only-nav").forEach((el) => el.classList.toggle("hidden", !admin));

  if (admin && state.currentPage !== "admin") {
    goToPage("admin");
    return;
  }
  if (!admin && state.currentPage === "admin") {
    goToPage("dashboard");
  }
}

async function handleLogin(e) {
  e.preventDefault();
  setAuthMessage("");
  const email = $("login-email").value.trim();
  const password = $("login-password").value;
  const btn = $("btn-login");
  setLoading(btn, true, "Masuk...");
  try {
    await signIn(email, password);
    setAuthMessage("Berhasil masuk. Memuat data...", "success");
  } catch (err) {
    setAuthMessage(`Gagal masuk: ${safeErr(err)}`, "error");
  } finally {
    setLoading(btn, false);
  }
}

async function handleRegister(e) {
  e.preventDefault();
  setAuthMessage("");
  const namaPelatih = $("register-name").value.trim();
  const email = $("register-email").value.trim();
  const password = $("register-password").value;
  const password2 = $("register-password2").value;
  if (password !== password2) {
    setAuthMessage("Kata sandi tidak sama. Coba ulangi.", "error");
    return;
  }
  const btn = $("btn-register");
  setLoading(btn, true, "Mendaftarkan...");
  try {
    const data = await signUp({ email, password, namaPelatih });
    // Jika confirm email dimatikan, session biasanya langsung ada.
    if (data?.session) {
      setAuthMessage("Pendaftaran berhasil. Selamat datang!", "success");
    } else {
      setAuthMessage("Pendaftaran berhasil. Cek email untuk konfirmasi, lalu masuk.", "success");
      // pindah ke tab login
      switchAuthTab("login");
      $("login-email").value = email;
    }
  } catch (err) {
    setAuthMessage(`Gagal daftar: ${safeErr(err)}`, "error");
  } finally {
    setLoading(btn, false);
  }
}

async function handleLogout() {
  try {
    await signOut();
  } catch (err) {
    toast(`Gagal keluar: ${safeErr(err)}`, "error");
  }
}

function switchAuthTab(tab) {
  $$(".auth-tab").forEach((b) => b.classList.toggle("active", b.dataset.authTab === tab));
  show($("login-form"), tab === "login");
  show($("register-form"), tab === "register");
  $("forgot-form")?.classList.add("hidden");
  $("reset-password-form")?.classList.add("hidden");
  setAuthMessage("");
}

/* ==========================================================
   DATA LOADING
   ========================================================== */
function coachNameById(userId) {
  if (!userId) return "-";
  if (userId === state.user?.id) return getDisplayName(state.user) || "Saya";
  const p = (state.coachProfiles || []).find((x) => x.id === userId);
  if (p?.nama_pelatih) return p.nama_pelatih;
  const u = (state.adminUsers || []).find((x) => x.id === userId);
  return u?.nama_pelatih || u?.email || String(userId).slice(0, 8);
}
function isOwnRow(userId) { return !!state.user?.id && userId === state.user.id; }
function canWriteRow(userId) { return isOwnRow(userId); }
function canWriteAthlete(athleteId) { const a = getAthleteById(athleteId); return a ? canWriteRow(a.user_id) : false; }
function visibleAthletes() {
  if (!isAdmin() || !state.selectedCoachFilterId) return state.athletes;
  return state.athletes.filter((a) => a.user_id === state.selectedCoachFilterId);
}
function visibleSessions() {
  if (!isAdmin() || !state.selectedCoachFilterId) return state.sessions;
  const ids = new Set(visibleAthletes().map((a) => a.id));
  return state.sessions.filter((s) => ids.has(s.athlete_id) || s.user_id === state.selectedCoachFilterId);
}
async function loadCoachProfiles() {
  if (!isAdmin()) { state.coachProfiles = []; return; }
  try { state.coachProfiles = await listProfiles(); } catch (_) { state.coachProfiles = []; }
}

function buildCoachFilterOptions() {
  const map = new Map();
  (state.coachProfiles || []).forEach((p) => map.set(p.id, { id: p.id, name: p.nama_pelatih || p.email || p.id.slice(0, 8) }));
  (state.adminUsers || []).forEach((u) => { if (!map.has(u.id)) map.set(u.id, { id: u.id, name: u.nama_pelatih || u.email || u.id.slice(0, 8) }); });
  (state.athletes || []).forEach((a) => { if (a.user_id && !map.has(a.user_id)) map.set(a.user_id, { id: a.user_id, name: coachNameById(a.user_id) }); });
  // ensure self present
  if (state.user?.id && !map.has(state.user.id)) map.set(state.user.id, { id: state.user.id, name: getDisplayName(state.user) || "Saya" });
  return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, "id"));
}

function syncCoachFilterSelect(selectId, wrapId) {
  const sel = $(selectId);
  const wrap = wrapId ? $(wrapId) : null;
  if (wrap) wrap.classList.toggle("hidden", !isAdmin());
  if (!sel) return;
  if (!isAdmin()) { sel.innerHTML = ""; return; }
  const prev = sel.value || state.selectedCoachFilterId || "";
  const opts = [{ id: "", name: "Semua pelatih" }, ...buildCoachFilterOptions()];
  sel.innerHTML = opts.map((o) => `<option value="${escapeHtml(o.id)}">${escapeHtml(o.name)}</option>`).join("");
  sel.value = opts.some((o) => o.id === prev) ? prev : "";
  state.selectedCoachFilterId = sel.value;
}

async function loadAthletes() {
  state.athletes = await listAthletes();
}

async function loadSessions(athleteId = null) {
  state.sessions = await listSessionsWithItems({ athleteId, limit: 300 });
}

async function refreshAll() {
  await loadMyRole();
  await loadCoachProfiles();
  await Promise.all([loadAthletes(), loadSessions()]);
  renderAthletesTable();
  syncAllAthleteSelects();
  renderDashboard();
  renderAnalysis();
  renderReport();
}

async function refreshDashboard() {
  try {
    await Promise.all([
      loadAthletes(),
      loadSessions(),
      listSportSeasons()
        .then((seasons) => { state.seasons = seasons; })
        .catch((err) => { console.warn("Gagal memuat musim untuk dashboard:", err); }),
    ]);
    renderDashboard();
    syncAllAthleteSelects();
  } catch (err) {
    setGlobalMessage(`Gagal memuat dashboard: ${safeErr(err)}`, "error");
  }
}

async function refreshAnalysis() {
  try {
    if (!state.athletes.length) await loadAthletes();
    if (!state.seasons.length) {
      try { state.seasons = await listSportSeasons(); } catch (err) { console.warn("Gagal memuat musim untuk filter analisis:", err); }
    }
    // load items for selected filter
    const athleteId = $("analysis-athlete").value || null;
    const testKey = $("analysis-testkey").value || null;
    state.items = await listTestItems({ athleteId, testKey });
    // also load sessions for history table context (filtered by athlete)
    state.sessions = await listSessionsWithItems({ athleteId, limit: 300 });
    syncAllAthleteSelects();
    renderAnalysis();
  } catch (err) {
    setGlobalMessage(`Gagal memuat analisis: ${safeErr(err)}`, "error");
  }
}

/* ==========================================================
   PLANNING (BOMPA SEASON) - MVP 1
   ========================================================== */
const PHASE_META = {
  general_prep: {
    label: "Persiapan Umum",
    focus: "Fondasi aerobik, kekuatan umum, dan teknik dasar",
    volume: "Tinggi",
    intensity: "Rendah",
  },
  specific_prep: {
    label: "Persiapan Khusus",
    focus: "Latihan spesifik cabor, intensitas mulai naik",
    volume: "Tinggi",
    intensity: "Sedang",
  },
  pre_competition: {
    label: "Pra-Kompetisi",
    focus: "Uji coba, poles strategi, dan simulasi kompetisi",
    volume: "Sedang",
    intensity: "Tinggi",
  },
  taper_peaking: {
    label: "Tapering / Peaking",
    focus: "Volume turun, intensitas spesifik dipertahankan",
    volume: "Rendah",
    intensity: "Tinggi",
  },
  competition_main: {
    label: "Kompetisi Utama",
    focus: "Puncak performa dan maintenance menjelang lomba",
    volume: "Rendah",
    intensity: "Tinggi",
  },
  transition: {
    label: "Transisi",
    focus: "Recovery aktif dan regenerasi psikologis",
    volume: "Rendah",
    intensity: "Rendah",
  },
};
const PHASE_ORDER = ["general_prep", "specific_prep", "pre_competition", "taper_peaking", "competition_main", "transition"];

function normalizeKey(value) {
  return String(value || "").trim().toLowerCase();
}

function parseDateOnly(value) {
  if (!value) return null;
  const raw = String(value).slice(0, 10);
  const [y, m, d] = raw.split("-").map(Number);
  if (!y || !m || !d) return null;
  const dt = new Date(y, m - 1, d);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function startOfToday() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function addDaysToDate(date, amount) {
  const next = new Date(date.getTime());
  next.setDate(next.getDate() + amount);
  return next;
}

function daysBetweenInclusive(start, end) {
  if (!start || !end || end < start) return 0;
  return Math.round((end.getTime() - start.getTime()) / 86400000) + 1;
}

function formatDateShort(value) {
  const dt = parseDateOnly(value);
  if (!dt) return "-";
  return dt.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
}

function formatWeeks(days) {
  if (!days || days <= 0) return "0 minggu";
  const weeks = days / 7;
  return `${formatNumber(weeks, weeks >= 10 ? 0 : 1)} minggu`;
}

function phaseMeta(type) {
  return PHASE_META[type] || { label: type || "Fase", focus: "", volume: "", intensity: "" };
}

function phaseClass(type) {
  return `phase-${type || "general_prep"}`;
}

function testMetaByKey(testKey) {
  return TEST_OPTIONS.find((option) => option.testKey === testKey) || null;
}

function getSelectedSeason() {
  return state.seasons.find((season) => season.id === state.selectedSeasonId) || null;
}

function shiftDateStr(dateStr, dayDelta) {
  const d = parseDateOnly(dateStr);
  if (!d || !Number.isFinite(dayDelta)) return "";
  return fmtDateInput(addDaysToDate(d, dayDelta));
}

function remapBiomotorBlocksForClone(blocks, weekCount) {
  const normalized = normalizeBiomotorBlocks(blocks, weekCount);
  return normalized.map((b) => ({ ...b, id: `bm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}` }));
}

function remapSeasonEventsForClone(events, sourceStart, targetStart, targetEnd) {
  const delta = Math.round((targetStart.getTime() - sourceStart.getTime()) / 86400000);
  const weeks = buildSeasonWeeks({ start_date: fmtDateInput(targetStart), end_date: fmtDateInput(targetEnd) }, []);
  return (Array.isArray(events) ? events : []).map((ev) => {
    const rawDate = parseDateOnly(ev?.date);
    if (!rawDate) return null;
    const shifted = addDaysToDate(rawDate, delta);
    if (shifted < targetStart || shifted > targetEnd) return null;
    const date = fmtDateInput(shifted);
    const week = findWeekForDate(weeks, date);
    return {
      id: `ev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      date,
      weekIndex: week?.week_index || null,
      type: ev?.type || "tes",
      title: String(ev?.title || ev?.name || "").trim() || (SEASON_EVENT_LABELS[ev?.type] || "Agenda"),
      notes: String(ev?.notes || "").trim() || null,
    };
  }).filter(Boolean);
}

function getSeasonStartEnd(season = getSelectedSeason()) {
  const start = parseDateOnly(season?.start_date);
  const end = parseDateOnly(season?.end_date);
  return { start, end };
}

function isDateInSeason(dateStr, season = getSelectedSeason()) {
  const dt = parseDateOnly(dateStr);
  const { start, end } = getSeasonStartEnd(season);
  return !!(dt && start && end && dt >= start && dt <= end);
}

function athletesForSport(sport) {
  const target = normalizeKey(sport);
  return state.athletes.filter((athlete) => normalizeKey(athlete.cabang_olahraga) === target);
}

function getAthleteName(athleteId) {
  return getAthleteById(athleteId)?.nama || "Atlet";
}

function assignedSeasonAthleteIds() {
  return new Set(state.seasonAthletes.filter((row) => row.is_active !== false).map((row) => row.athlete_id));
}

function assignedSeasonAthleteIdsList() {
  return Array.from(assignedSeasonAthleteIds());
}

function itemsForAthleteTest(athleteId, testKey) {
  return state.planningItems
    .filter((item) => item.athlete_id === athleteId && item.test_key === testKey)
    .sort((a, b) => {
      const da = parseDateOnly(a.tanggal_tes)?.getTime() || 0;
      const db = parseDateOnly(b.tanggal_tes)?.getTime() || 0;
      if (da !== db) return da - db;
      const ca = new Date(a.session_created_at || a.created_at || 0).getTime();
      const cb = new Date(b.session_created_at || b.created_at || 0).getTime();
      return ca - cb;
    });
}

function getSeasonTestInfo(athleteId, testKey) {
  const { start, end } = getSeasonStartEnd();
  const all = itemsForAthleteTest(athleteId, testKey);
  const inSeason = all.filter((item) => {
    const dt = parseDateOnly(item.tanggal_tes);
    return dt && start && end && dt >= start && dt <= end;
  });
  return {
    latest: inSeason[inSeason.length - 1] || null,
    earliest: inSeason[0] || all[0] || null,
    firstInSeason: inSeason[0] || null,
    hasSeasonActual: inSeason.length > 0,
  };
}

function targetAchievementPct(actual, target, direction) {
  const a = toNumber(actual);
  const t = toNumber(target);
  if (a === null || t === null) return null;
  if (direction === "lower_better") {
    if (a === 0) return null;
    return round((t / a) * 100, 2);
  }
  if (t === 0) return null;
  return round((a / t) * 100, 2);
}

function targetIsMet(actual, target, direction) {
  const a = toNumber(actual);
  const t = toNumber(target);
  if (a === null || t === null) return false;
  return direction === "lower_better" ? a <= t : a >= t;
}

function targetStatus(actual, target, direction) {
  const a = toNumber(actual);
  const t = toNumber(target);
  if (a === null) return { label: "Belum ada data", badge: "badge-gray", key: "none" };
  if (t === null) return { label: "Target belum diisi", badge: "badge-gray", key: "none" };
  if (targetIsMet(a, t, direction)) return { label: "Tercapai", badge: "badge-green", key: "achieved" };
  const pct = targetAchievementPct(a, t, direction);
  if (pct !== null && pct >= 95) return { label: "Mendekati", badge: "badge-blue", key: "near" };
  return { label: "Belum tercapai", badge: "badge-red", key: "below" };
}

function countdownInfo(dateStr) {
  const dt = parseDateOnly(dateStr);
  if (!dt) return { label: "-", className: "neutral" };
  const diff = Math.round((dt.getTime() - startOfToday().getTime()) / 86400000);
  if (diff > 0) {
    if (diff <= 14) return { label: `H-${diff}`, className: "bad" };
    if (diff <= 45) return { label: `H-${diff}`, className: "warn" };
    return { label: `H-${diff}`, className: "good" };
  }
  if (diff === 0) return { label: "Hari ini", className: "bad" };
  return { label: "Selesai", className: "neutral" };
}

function formatMetricValue(value, unit = "") {
  const n = toNumber(value);
  if (n === null) return "-";
  return `${formatNumber(n, 2)}${unit ? ` ${unit}` : ""}`;
}

function splitDays(total, weights) {
  const count = weights.length;
  if (total <= 0) return weights.map(() => 0);
  if (total < count) return weights.map((_, idx) => (idx < total ? 1 : 0));
  const out = weights.map((weight) => Math.max(1, Math.floor(weight * total)));
  let sum = out.reduce((acc, value) => acc + value, 0);
  let cursor = 0;
  while (sum < total) {
    out[cursor % count] += 1;
    sum += 1;
    cursor += 1;
  }
  while (sum > total) {
    let largest = -1;
    for (let idx = 0; idx < count; idx += 1) {
      if (out[idx] > 1 && (largest === -1 || out[idx] > out[largest])) largest = idx;
    }
    if (largest === -1) break;
    out[largest] -= 1;
    sum -= 1;
  }
  return out;
}

function buildDefaultBompaPhases(season) {
  const start = parseDateOnly(season?.start_date);
  const end = parseDateOnly(season?.end_date);
  if (!start || !end || end < start) return [];

  const totalDays = daysBetweenInclusive(start, end);
  const competition = parseDateOnly(season?.competition_date);
  const competitionInRange = competition && competition >= start && competition <= end;
  const rows = [];

  const push = (type, phaseStart, phaseEnd) => {
    if (!phaseStart || !phaseEnd || phaseEnd < phaseStart) return;
    const meta = phaseMeta(type);
    rows.push({
      phase_type: type,
      name: meta.label,
      order_index: rows.length + 1,
      start_date: fmtDateInput(phaseStart),
      end_date: fmtDateInput(phaseEnd),
      focus_text: meta.focus,
      volume_level: meta.volume,
      intensity_level: meta.intensity,
      notes: null,
    });
  };

  if (competitionInRange) {
    const compEnd = new Date(Math.min(addDaysToDate(competition, 6).getTime(), end.getTime()));
    let compStart = new Date(Math.max(addDaysToDate(compEnd, -13).getTime(), start.getTime()));
    // Jika kompetisi dekat awal musim, sisakan minimal 1 hari untuk tapering
    // agar fase taper_peaking tidak hilang tertelan competition_main.
    const daysBeforeCompetition = Math.round((competition.getTime() - start.getTime()) / 86400000);
    if (daysBeforeCompetition > 0 && compStart.getTime() === start.getTime()) {
      const reserve = Math.min(
        daysBeforeCompetition,
        Math.min(14, Math.max(1, Math.floor(daysBeforeCompetition / 3))),
      );
      compStart = new Date(Math.min(competition.getTime(), addDaysToDate(start, reserve).getTime()));
    }
    const taperEnd = addDaysToDate(compStart, -1);
    const taperStart = new Date(Math.max(addDaysToDate(taperEnd, -13).getTime(), start.getTime()));
    const prepEnd = addDaysToDate(taperStart, -1);
    const prepDays = prepEnd >= start ? daysBetweenInclusive(start, prepEnd) : 0;

    if (prepDays > 0) {
      const [generalDays, specificDays, preDays] = splitDays(prepDays, [0.4, 0.35, 0.25]);
      let cursor = new Date(start.getTime());
      if (generalDays > 0) {
        const phaseEnd = addDaysToDate(cursor, generalDays - 1);
        push("general_prep", cursor, phaseEnd);
        cursor = addDaysToDate(phaseEnd, 1);
      }
      if (specificDays > 0) {
        const phaseEnd = addDaysToDate(cursor, specificDays - 1);
        push("specific_prep", cursor, phaseEnd);
        cursor = addDaysToDate(phaseEnd, 1);
      }
      if (preDays > 0) {
        const phaseEnd = addDaysToDate(cursor, preDays - 1);
        push("pre_competition", cursor, phaseEnd);
      }
    }

    if (taperEnd >= taperStart) push("taper_peaking", taperStart, taperEnd);
    if (compEnd >= compStart) push("competition_main", compStart, compEnd);
    if (compEnd < end) push("transition", addDaysToDate(compEnd, 1), end);
  } else {
    const parts = splitDays(totalDays, [0.30, 0.25, 0.15, 0.10, 0.12, 0.08]);
    let cursor = new Date(start.getTime());
    PHASE_ORDER.forEach((type, idx) => {
      const duration = parts[idx] || 0;
      if (duration <= 0) return;
      const phaseEnd = addDaysToDate(cursor, duration - 1);
      push(type, cursor, phaseEnd);
      cursor = addDaysToDate(phaseEnd, 1);
    });
  }

  return rows.map((row, idx) => ({ ...row, order_index: idx + 1 }));
}

async function refreshPlanning() {
  try {
    setGlobalMessage("Memuat perencanaan musim...", "info");
    const [, seasons, items] = await Promise.all([
      loadAthletes(),
      listSportSeasons(),
      listTestItems({}),
    ]);
    state.seasons = seasons;
    state.planningItems = items;
    renderPlanningSports();
    renderPlanningSeasonOptions();
    await loadSelectedSeasonData();
    setGlobalMessage("");
  } catch (err) {
    console.error(err);
    const raw = err?.message || "Terjadi kesalahan. Coba lagi.";
    const needsSql = /does not exist|schema cache|relation .*sport_seasons|relation .*season_/i.test(raw);
    const needsAccess = /permission denied|row-level security|jwt|not authenticated/i.test(raw);
    const hint = needsSql
      ? " Jalankan blok SQL MVP 1 di supabase/planning_mvp1.sql pada Supabase SQL Editor, lalu hard refresh."
      : needsAccess
        ? " Pastikan Anda sudah login dan GRANT tabel sudah dijalankan (lihat bagian Troubleshooting di README)."
        : "";
    setGlobalMessage(`Gagal memuat perencanaan musim: ${raw}${hint}`, "error");
  }
}

function renderPlanningSports() {
  const sportMap = new Map();
  const addSport = (value) => {
    const label = normalizeSport(value);
    if (!label) return;
    const key = normalizeKey(label);
    if (!sportMap.has(key)) sportMap.set(key, label);
  };
  state.athletes.forEach((athlete) => addSport(athlete.cabang_olahraga));
  state.seasons.forEach((season) => addSport(season.cabang_olahraga));

  const sports = Array.from(sportMap.values()).sort((a, b) => a.localeCompare(b, "id"));

  if (!state.selectedPlanningSport) {
    state.selectedPlanningSport = sports[0] || "";
  } else {
    const matched = sports.find((sport) => normalizeKey(sport) === normalizeKey(state.selectedPlanningSport));
    state.selectedPlanningSport = matched || sports[0] || "";
  }

  const select = $("planning-sport");
  select.innerHTML = sports.length
    ? sports.map((sport) => `<option value="${escapeHtml(sport)}">${escapeHtml(sport)}</option>`).join("")
    : `<option value="">Belum ada cabang olahraga</option>`;
  select.value = state.selectedPlanningSport;
}

function renderPlanningSeasonOptions() {
  const filtered = state.seasons.filter((season) => normalizeKey(season.cabang_olahraga) === normalizeKey(state.selectedPlanningSport));
  if (!filtered.some((season) => season.id === state.selectedSeasonId)) {
    state.selectedSeasonId = filtered[0]?.id || "";
  }
  const select = $("planning-season");
  select.innerHTML = filtered.length
    ? filtered.map((season) => {
      const start = parseDateOnly(season.start_date);
      const end = parseDateOnly(season.end_date);
      const period = start && end ? ` (${start.getFullYear()}/${end.getFullYear()})` : "";
      return `<option value="${escapeHtml(season.id)}">${escapeHtml(season.nama_musim)}${escapeHtml(period)}</option>`;
    }).join("")
    : `<option value="">Belum ada musim</option>`;
  select.value = state.selectedSeasonId;
}

async function loadSelectedSeasonData() {
  const season = getSelectedSeason();
  if (!season) {
    state.seasonPhases = [];
    state.seasonAthletes = [];
    state.seasonTemplates = [];
    state.seasonTargets = [];
    state.seasonWeeks = [];
    state.biomotorBlocks = [];
    state.biomotorPreview = null;
    state.biomotorDraft = null;
    state.biomotorConflictIds = new Set();
    state.seasonEvents = [];
    state.seasonEventDraft = null;
    state.trainingSessions = [];
    state.trainingSessionDraft = null;
    state.athleteProfiles = [];
    state.selectedProfileAthleteId = "";
    renderPlanning();
    return;
  }

  const [phases, athletes, templates, targets, weeks] = await Promise.all([
    listSeasonPhases(season.id),
    listSeasonAthletes(season.id),
    listSeasonTargetTemplates(season.id),
    listSeasonAthleteTargets(season.id),
    listSeasonWeeks(season.id),
  ]);

  let trainingSessions = [];
  let trainingAvailable = true;
  try {
    trainingSessions = await listTrainingSessions(season.id);
  } catch (err) {
    trainingAvailable = false;
    console.warn("Program latihan belum siap (jalankan supabase/training_program.sql):", err);
  }

  let athleteProfiles = [];
  let profilesAvailable = true;
  try {
    athleteProfiles = await listSeasonAthleteProfiles(season.id);
  } catch (err) {
    profilesAvailable = false;
    console.warn("Profil individu atlet belum siap (jalankan supabase/training_program.sql):", err);
  }

  state.seasonPhases = phases;
  state.seasonAthletes = athletes;
  state.seasonTemplates = templates;
  state.seasonTargets = targets;
  state.seasonWeeks = buildSeasonWeeks({ season, phases, existing: weeks });
  state.trainingSessions = normalizeTrainingSessions(trainingSessions, {
    startDate: season.start_date,
    endDate: season.end_date,
  });
  state.trainingAvailable = trainingAvailable;
  state.trainingSessionDraft = null;
  state.athleteProfiles = athleteProfiles;
  state.profilesAvailable = profilesAvailable;

  const storedBlocks = Array.isArray(season.biomotor_blocks) ? season.biomotor_blocks : null;
  state.biomotorIsCustom = storedBlocks !== null;
  state.biomotorBlocks = storedBlocks
    ? normalizeBiomotorBlocks(storedBlocks, state.seasonWeeks.length)
    : buildDefaultBiomotorBlocks(state.seasonWeeks);
  state.biomotorPreview = null;
  state.biomotorDraft = null;
  state.biomotorConflictIds = new Set();

  state.seasonEvents = normalizeSeasonEvents(season.season_events, {
    startDate: season.start_date,
    endDate: season.end_date,
  });
  state.seasonEventDraft = null;

  const activeIds = athletes.filter((row) => row.is_active !== false).map((row) => row.athlete_id);
  if (!state.selectedTargetAthleteId || !activeIds.includes(state.selectedTargetAthleteId)) {
    state.selectedTargetAthleteId = activeIds[0] || "";
  }
  if (!state.selectedProfileAthleteId || !activeIds.includes(state.selectedProfileAthleteId)) {
    state.selectedProfileAthleteId = activeIds[0] || "";
  }

  renderPlanning();
}

function renderPlanning() {
  const season = getSelectedSeason();
  show($("planning-empty"), !season);
  show($("planning-content"), !!season);

  if (!season) {
    const strong = $("planning-empty").querySelector("strong");
    const note = $("planning-empty").querySelector(".muted");
    if (!state.selectedPlanningSport) {
      if (strong) strong.textContent = "Belum ada cabang olahraga.";
      if (note) note.textContent = "Tambahkan atlet di Data Atlet atau buat musim baru untuk mulai menyusun periodisasi.";
    } else {
      if (strong) strong.textContent = `Belum ada musim untuk ${state.selectedPlanningSport}.`;
      if (note) note.textContent = "Buat musim pertama untuk mulai menyusun fase Bompa dan target KPI atlet.";
    }
    return;
  }

  renderSeasonSummary();
  renderTimeline();
  renderAnnualPlan();
  renderProgramTab();
  renderPhasesTable();
  renderPhaseCheckpointSummary();
  renderAthletesAssignment();
  renderAthleteProfileCard();
  renderTargetSelects();
  renderKpiView();
  setPlanningTab(state.planningTab);
}

function computeSeasonKpis() {
  const activeIds = assignedSeasonAthleteIds();
  let total = 0;
  let withActual = 0;
  let achieved = 0;
  let pctSum = 0;
  for (const target of state.seasonTargets) {
    if (!activeIds.has(target.athlete_id)) continue;
    total += 1;
    const info = getSeasonTestInfo(target.athlete_id, target.test_key);
    if (!info.latest) continue;
    withActual += 1;
    if (targetIsMet(info.latest.nilai, target.target_value, target.arah)) achieved += 1;
    const pct = targetAchievementPct(info.latest.nilai, target.target_value, target.arah);
    if (pct !== null && Number.isFinite(pct)) pctSum += pct;
  }
  return {
    total,
    withActual,
    achieved,
    average: withActual ? pctSum / withActual : null,
  };
}

function renderSeasonSummary() {
  const season = getSelectedSeason();
  if (!season) return;
  const { start, end } = getSeasonStartEnd(season);
  const totalDays = daysBetweenInclusive(start, end);
  const kpis = computeSeasonKpis();

  $("plan-sum-period").textContent = start && end ? `${formatDateShort(season.start_date)} - ${formatDateShort(season.end_date)}` : "-";
  $("plan-sum-period-sub").textContent = `${formatWeeks(totalDays)} • ${season.nama_musim}`;

  $("plan-sum-competition").textContent = season.competition_name || "-";
  const countdown = countdownInfo(season.competition_date);
  $("plan-sum-competition-sub").innerHTML = season.competition_date
    ? `${escapeHtml(formatDateShort(season.competition_date))} <span class="countdown-pill ${countdown.className}">${escapeHtml(countdown.label)}</span>`
    : "Tanggal kompetisi belum diisi";

  const today = startOfToday();
  const activePhase = state.seasonPhases.find((phase) => {
    const phaseStart = parseDateOnly(phase.start_date);
    const phaseEnd = parseDateOnly(phase.end_date);
    return phaseStart && phaseEnd && today >= phaseStart && today <= phaseEnd;
  });
  let phaseLabel = "Di luar fase";
  let phaseSub = "Belum ada fase aktif";
  if (activePhase) {
    phaseLabel = activePhase.name || phaseMeta(activePhase.phase_type).label;
    phaseSub = `${formatDateShort(activePhase.start_date)} - ${formatDateShort(activePhase.end_date)}`;
  } else if (state.seasonPhases.length) {
    const first = state.seasonPhases[0];
    const firstStart = parseDateOnly(first?.start_date);
    if (firstStart && today < firstStart) {
      phaseLabel = "Belum dimulai";
      phaseSub = `Musim mulai ${formatDateShort(season.start_date)}`;
    } else {
      phaseLabel = "Selesai";
      phaseSub = `Musim berakhir ${formatDateShort(season.end_date)}`;
    }
  }
  $("plan-sum-phase").textContent = phaseLabel;
  $("plan-sum-phase-sub").textContent = phaseSub;

  const activeAthletes = state.seasonAthletes.filter((row) => row.is_active !== false).length;
  $("plan-sum-athletes").textContent = String(activeAthletes);
  $("plan-sum-athletes-sub").textContent = `${athletesForSport(season.cabang_olahraga).length} atlet terdaftar di ${season.cabang_olahraga}`;

  $("plan-sum-targets").textContent = `${kpis.achieved}/${kpis.total}`;
  $("plan-sum-targets-sub").textContent = kpis.total
    ? `${kpis.withActual} target sudah punya aktual musim ini`
    : "Belum ada target individu";

  const progressEl = $("plan-sum-progress");
  if (kpis.average === null) {
    progressEl.textContent = "-";
    progressEl.className = "planning-stat-value";
    $("plan-sum-progress-sub").textContent = "Belum ada aktual untuk dihitung";
  } else {
    progressEl.textContent = `${formatNumber(kpis.average, 0)}%`;
    progressEl.className = `planning-stat-value ${kpis.average >= 100 ? "text-green" : kpis.average >= 90 ? "text-warn" : "text-red"}`;
    $("plan-sum-progress-sub").textContent = kpis.average >= 100 ? "Target KPI tercapai" : "Rata-rata capaian target KPI";
  }
}

function renderTimeline() {
  const season = getSelectedSeason();
  const timeline = $("planning-timeline");
  const legend = $("planning-timeline-legend");
  if (!season) return;
  const { start, end } = getSeasonStartEnd(season);

  if (!state.seasonPhases.length || !start || !end) {
    timeline.innerHTML = `<div class="empty-state" style="margin-top:0;"><p><strong>Timeline belum tersedia.</strong></p><p class="muted" style="margin-top:6px;font-size:13px;">Generate fase Bompa default atau tambahkan fase secara manual.</p></div>`;
    legend.innerHTML = "";
    return;
  }

  const totalDays = daysBetweenInclusive(start, end);
  const ordered = state.seasonPhases
    .map((phase) => {
      const phaseStart = parseDateOnly(phase.start_date);
      const phaseEnd = parseDateOnly(phase.end_date);
      if (!phaseStart || !phaseEnd) return null;
      const layoutStart = phaseStart < start ? start : phaseStart;
      const layoutEnd = phaseEnd > end ? end : phaseEnd;
      if (layoutEnd < layoutStart || layoutEnd < start || layoutStart > end) return null;
      return { phase, layoutStart, layoutEnd };
    })
    .filter(Boolean)
    .sort((a, b) => a.layoutStart - b.layoutStart || a.layoutEnd - b.layoutEnd);

  if (!ordered.length) {
    timeline.innerHTML = `<div class="empty-state" style="margin-top:0;"><p><strong>Timeline belum tersedia.</strong></p><p class="muted" style="margin-top:6px;font-size:13px;">Lengkapi tanggal mulai dan selesai pada fase yang sudah dibuat.</p></div>`;
    legend.innerHTML = "";
    return;
  }

  const parts = [];
  let cursor = new Date(start.getTime());
  ordered.forEach(({ phase, layoutStart, layoutEnd }) => {
    const segStart = layoutStart < cursor ? cursor : layoutStart;
    if (layoutStart > cursor) {
      const gapDays = daysBetweenInclusive(cursor, addDaysToDate(layoutStart, -1));
      if (gapDays > 0) {
        parts.push(`<div class="bompa-seg bompa-gap" style="flex:${gapDays} 1 0;" title="Tanpa fase"></div>`);
      }
    }
    if (layoutEnd < segStart) return;
    const days = daysBetweenInclusive(segStart, layoutEnd);
    if (days <= 0) return;
    const label = phase.name || phaseMeta(phase.phase_type).label;
    const showDates = days >= 24;
    parts.push(`
      <div class="bompa-seg ${phaseClass(phase.phase_type)}" style="flex:${days} 1 0;" title="${escapeHtml(label)} (${escapeHtml(formatDateShort(phase.start_date))} - ${escapeHtml(formatDateShort(phase.end_date))})">
        <span class="bompa-seg-label">${escapeHtml(label)}</span>
        ${showDates ? `<span class="bompa-seg-dates">${escapeHtml(formatDateShort(phase.start_date))}</span>` : ""}
      </div>
    `);
    cursor = addDaysToDate(layoutEnd, 1);
  });

  if (cursor <= end) {
    const gapDays = daysBetweenInclusive(cursor, end);
    if (gapDays > 0) {
      parts.push(`<div class="bompa-seg bompa-gap" style="flex:${gapDays} 1 0;" title="Tanpa fase"></div>`);
    }
  }
  const segments = parts.join("");

  const markerPct = (date) => {
    if (!date || date < start || date > end) return null;
    const offset = Math.round((date.getTime() - start.getTime()) / 86400000);
    return Math.min(100, Math.max(0, (offset / Math.max(1, totalDays - 1)) * 100));
  };

  const todayPct = markerPct(startOfToday());
  const competitionPct = markerPct(parseDateOnly(season.competition_date));
  const markers = [
    todayPct !== null ? `<span class="bompa-marker today" style="left:${todayPct}%;" title="Hari ini"></span>` : "",
    competitionPct !== null ? `<span class="bompa-marker competition" style="left:${competitionPct}%;" title="Kompetisi utama"></span>` : "",
  ].join("");

  timeline.innerHTML = `
    <div class="bompa-track">${segments}${markers}</div>
    <div class="bompa-axis"><span>${escapeHtml(formatDateShort(season.start_date))}</span><span>${escapeHtml(formatDateShort(season.end_date))}</span></div>
  `;

  const phaseChips = state.seasonPhases.map((phase) => `
    <span class="legend-item"><span class="legend-swatch ${phaseClass(phase.phase_type)}"></span>${escapeHtml(phase.name || phaseMeta(phase.phase_type).label)}</span>
  `).join("");
  legend.innerHTML = `
    ${phaseChips}
    <span class="legend-item"><span class="legend-line" style="background:#FBBF24;"></span>Hari ini</span>
    ${season.competition_date ? `<span class="legend-item"><span class="legend-line" style="background:#FB7185;"></span>Kompetisi</span>` : ""}
  `;
}

const MONTH_NAMES_ID = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

const PERIOD_CLASS = {
  "Persiapan": "period-prep",
  "Pra-Kompetisi": "period-precomp",
  "Kompetisi": "period-comp",
  "Transisi": "period-trans",
};

function weekMonthKey(week) {
  return String(week?.start_date || "").slice(0, 7);
}

function weekMonthLabel(key) {
  const [year, month] = key.split("-");
  const label = MONTH_NAMES_ID[Number(month) - 1] || month;
  return `${label} ${year}`;
}

function weekIsCurrent(week) {
  const today = toISODate(startOfToday());
  if (!today || !week?.start_date || !week?.end_date) return false;
  return week.start_date <= today && week.end_date >= today;
}

function formatDateCompact(value) {
  const dt = parseDateOnly(value);
  if (!dt) return "-";
  return dt.toLocaleDateString("id-ID", { day: "2-digit", month: "short" });
}

/* ==========================================================
   PERIODISASI LATIHAN (MATRIX KALENDER PERIODISASI)
   ========================================================== */
const PERIOD_ROW_CLASS = {
  "Persiapan": "pm-period-prep",
  "Pra-Kompetisi": "pm-period-precomp",
  "Kompetisi": "pm-period-comp",
  "Transisi": "pm-period-trans",
};

const PHASE_ROW_CLASS = {
  general_prep: "pm-phase-general_prep",
  specific_prep: "pm-phase-specific_prep",
  pre_competition: "pm-phase-pre_competition",
  taper_peaking: "pm-phase-taper_peaking",
  competition_main: "pm-phase-competition_main",
  transition: "pm-phase-transition",
};

const PHASE_SHORT_LABEL = {
  general_prep: "UMUM",
  specific_prep: "KHUSUS",
  pre_competition: "PRA-KOMP",
  taper_peaking: "TAPER",
  competition_main: "KOMPETISI",
  transition: "TRANSISI",
};

const PERIOD_ZOOM_LEVELS = [40, 52, 68, 88];
const ICON_TEST = `<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3h6M10 3v7l-5 8a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-8V3"/></svg>`;
const ICON_TROPHY = `<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/></svg>`;
const ICON_FLAG = `<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4"/><path d="M5 4h11l-1.5 4L16 12H5"/></svg>`;
const ICON_TRYIN = `<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11.5 12 4l9 7.5"/><path d="M5 10v10h14V10"/><path d="M9 20v-5h6v5"/></svg>`;
const EVENT_ICON = { tes: ICON_TEST, try_out: ICON_FLAG, try_in: ICON_TRYIN };

function periodLabelWidth() {
  return window.matchMedia && window.matchMedia("(max-width: 640px)").matches ? 104 : 132;
}

function effectiveBiomotorBlocks() {
  const base = state.biomotorBlocks || [];
  const preview = state.biomotorPreview;
  if (!preview) return base;
  return [...base.filter((block) => block.id !== preview.id), preview];
}

function buildWeekTestMarkers(weeks, items = state.planningItems) {
  const markers = new Map();
  for (const item of items || []) {
    const date = String(item?.tanggal_tes || "").slice(0, 10);
    if (!date) continue;
    const week = weeks.find((row) => row.start_date <= date && row.end_date >= date);
    if (!week) continue;
    if (!markers.has(week.week_index)) markers.set(week.week_index, new Set());
    markers.get(week.week_index).add(item.session_id || item.id || `${date}-${markers.get(week.week_index).size}`);
  }
  return markers;
}

function isCompetitionWeek(week, season) {
  const date = String(season?.competition_date || "").slice(0, 10);
  if (!date || !week?.start_date || !week?.end_date) return false;
  return week.start_date <= date && week.end_date >= date;
}

function renderAnnualPlan() {
  const season = getSelectedSeason();
  if (!season) return;

  const weeks = state.seasonWeeks || [];
  const summary = $("weeks-summary");
  if (!summary) return;

  const current = weeks.find(weekIsCurrent);
  const customized = weeks.filter((week) => week.is_customized).length;
  const phaseCount = new Set(weeks.map((week) => week.phase_type).filter(Boolean)).size;
  summary.innerHTML = `
    <span class="week-chip">${weeks.length} minggu</span>
    <span class="week-chip">${phaseCount} fase terpakai</span>
    <span class="week-chip ${current ? "is-now" : ""}">${current ? `Minggu ke-${current.week_index} berjalan` : "Di luar periode musim"}</span>
    <span class="week-chip">${customized} minggu dikustom</span>
  `;

  renderPeriodMatrix();
}

function buildPeriodMatrixMarkup({
  weeks = [],
  season = null,
  blocks = [],
  events = [],
  planningItems = [],
  weekWidth = 52,
  labelWidth = 132,
  readOnly = false,
  conflictIds = new Set(),
} = {}) {
  const total = weeks.length;
  if (!total) return { width: labelWidth, colgroup: "", body: "" };

  const markers = buildWeekTestMarkers(weeks, planningItems);
  const colgroup = `<col style="width:${labelWidth}px">` + weeks.map(() => `<col style="width:${weekWidth}px">`).join("");

  const monthGroups = groupConsecutiveWeeks(weeks, (week) => weekMonthKey(week));
  const monthCells = monthGroups.map((group) => (
    `<td colspan="${group.colspan}"${readOnly ? "" : ` data-start-week="${group.startWeek}"`} title="${escapeHtml(weekMonthLabel(group.rawKey))}">${escapeHtml(shortMonthLabel(group.rawKey))}</td>`
  )).join("");

  const weekCells = weeks.map((week) => {
    const isCurrent = weekIsCurrent(week);
    const attrs = readOnly ? "" : ` data-week-index="${week.week_index}"`;
    return `<td class="${isCurrent ? "is-current" : ""}"${attrs} title="Minggu ${week.week_index} - ${escapeHtml(formatDateCompact(week.start_date))} - ${escapeHtml(formatDateCompact(week.end_date))}">${week.week_index}</td>`;
  }).join("");

  const dateCells = weeks.map((week) => {
    const isCurrent = weekIsCurrent(week);
    const attrs = readOnly ? "" : ` data-week-index="${week.week_index}"`;
    return `<td class="${isCurrent ? "is-current" : ""}"${attrs} title="${escapeHtml(formatDateCompact(week.start_date))} - ${escapeHtml(formatDateCompact(week.end_date))}">${escapeHtml(formatWeekRangeLabel(week.start_date, week.end_date))}</td>`;
  }).join("");

  const periodGroups = groupConsecutiveWeeks(weeks, (week) => week.periode || "");
  const periodCells = periodGroups.map((group) => {
    const label = group.rawKey === "__empty" ? "-" : group.rawKey;
    const cls = group.rawKey === "__empty" ? "pm-period-empty" : (PERIOD_ROW_CLASS[group.rawKey] || "pm-period-empty");
    const attrs = readOnly ? "" : ` data-start-week="${group.startWeek}"`;
    return `<td colspan="${group.colspan}" class="${cls}"${attrs} title="${escapeHtml(label)}">${escapeHtml(label)}</td>`;
  }).join("");

  const phaseGroups = groupConsecutiveWeeks(weeks, (week) => week.phase_type || "");
  const phaseCells = phaseGroups.map((group) => {
    const label = group.rawKey === "__empty" ? "-" : (PHASE_SHORT_LABEL[group.rawKey] || group.rawKey);
    const cls = group.rawKey === "__empty" ? "pm-phase-empty" : (PHASE_ROW_CLASS[group.rawKey] || "pm-phase-empty");
    const title = group.weeks[0]?.phase_name || label;
    const attrs = readOnly ? "" : ` data-start-week="${group.startWeek}"`;
    return `<td colspan="${group.colspan}" class="${cls}"${attrs} title="${escapeHtml(title)}">${escapeHtml(label)}</td>`;
  }).join("");

  const testCells = weeks.map((week) => {
    const testCount = markers.get(week.week_index)?.size || 0;
    const hasCompetition = isCompetitionWeek(week, season);
    const eventSummary = summarizeEventBadges(events, week, planningItems, 2);
    const eventBadges = eventSummary.visible.map((event) => {
      const typeLabel = SEASON_EVENT_LABELS[event.type] || event.type;
      const range = `${formatDateCompact(event.startDate)} - ${formatDateCompact(event.endDate)}`;
      const status = event.type === "tes"
        ? (event.done ? `Terlaksana (${event.resultCount} sesi)` : "Rencana")
        : "Agenda";
      const title = `${typeLabel} - ${event.title} - ${range} - ${status}`;
      const icon = EVENT_ICON[event.type] || ICON_TEST;
      if (readOnly) {
        return `<span class="pm-event-badge is-${event.type} ${event.done ? "is-done" : "is-plan"}" title="${escapeHtml(title)}">${icon}</span>`;
      }
      return `<button type="button" class="pm-event-badge is-${event.type} ${event.done ? "is-done" : "is-plan"}" data-event-id="${escapeHtml(event.id)}" title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}">${icon}</button>`;
    }).join("");
    const overflowTitle = eventSummary.all.slice(2).map((event) => `${SEASON_EVENT_LABELS[event.type] || event.type}: ${event.title}`).join("\n");
    const overflow = eventSummary.overflow
      ? `<span class="pm-event-overflow" title="${escapeHtml(overflowTitle)}">+${eventSummary.overflow}</span>`
      : "";
    const badges = [
      eventBadges,
      overflow,
      testCount
        ? `<span class="pm-test-badge is-test" title="${testCount} sesi tes aktual pada minggu ini">${ICON_TEST}${testCount}</span>`
        : "",
      hasCompetition
        ? `<span class="pm-test-badge is-comp" title="${escapeHtml(season?.competition_name || "Kompetisi utama")}">${ICON_TROPHY}</span>`
        : "",
    ].filter(Boolean).join("");
    const addBtn = readOnly
      ? ""
      : `<button type="button" class="pm-event-add" data-add-event-week="${week.week_index}" title="Tambah agenda tes / try out / try in" aria-label="Tambah agenda minggu ${week.week_index}">+</button>`;
    const attrs = readOnly ? "" : ` data-week-index="${week.week_index}"`;
    return `<td class="pm-test-cell"${attrs}><span class="pm-test-icons">${badges || `<span class="pm-empty">-</span>`}</span>${addBtn}</td>`;
  }).join("");

  const mesoGroups = groupConsecutiveWeeks(weeks, (week) => week.mesocycle_label || "");
  let mesoNo = 0;
  const mesoCells = mesoGroups.map((group) => {
    const attrs = readOnly ? "" : ` data-start-week="${group.startWeek}"`;
    if (group.rawKey === "__empty") {
      return `<td colspan="${group.colspan}" class="pm-meso-empty"${attrs}><span class="pm-meso-label">-</span></td>`;
    }
    mesoNo += 1;
    const label = group.weeks[0]?.mesocycle_label || "Mesocycle";
    return `<td colspan="${group.colspan}"${attrs} title="${escapeHtml(label)}"><span class="pm-meso-label">MESO ${mesoNo}</span><span class="pm-meso-dur">(${group.colspan}w)</span></td>`;
  }).join("");

  const biomotorRows = BIOMOTOR_ROWS.map((row) => {
    const rowBlocks = blocks.filter((block) => block.biomotor === row.key);
    const cells = layoutBiomotorRow(rowBlocks, total).map((cell) => {
      if (cell.type === "empty") {
        if (readOnly) return `<td class="pm-bm-cell pm-bm-empty"></td>`;
        return `<td class="pm-bm-cell pm-bm-empty" data-biomotor="${row.key}" data-week-index="${cell.weekIndex}" title="Tambah blok ${escapeHtml(row.label)} minggu ${cell.weekIndex}"></td>`;
      }
      const block = cell.block;
      const conflict = conflictIds.has(block.id);
      if (readOnly) {
        return `<td colspan="${cell.colspan}" class="pm-bm-block ${conflict ? "is-conflict" : ""}" style="--bm-color:${escapeHtml(block.color)}" title="${escapeHtml(block.label)} - M${block.startWeek}-M${block.endWeek}">${escapeHtml(block.label)}</td>`;
      }
      return `<td colspan="${cell.colspan}" class="pm-bm-block ${conflict ? "is-conflict" : ""}" style="--bm-color:${escapeHtml(block.color)}" data-block-id="${escapeHtml(block.id)}" tabindex="0" role="button" title="${escapeHtml(block.label)} - M${block.startWeek}-M${block.endWeek}">${escapeHtml(block.label)}</td>`;
    }).join("");
    return `<tr class="pm-row pm-row-bm"><th class="pm-label pm-bm-label" style="--bm-color:${row.accent}">${escapeHtml(row.label)}</th>${cells}</tr>`;
  }).join("");

  const chartRow = `
    <tr class="pm-row pm-row-chart">
      <th class="pm-label pm-chart-legend">
        <div class="pm-chart-legend-inner">
          <span class="pm-chart-scale">100%</span>
          <span class="pm-legend-item"><i class="pm-legend-dot is-volume"></i>Volume</span>
          <span class="pm-legend-item"><i class="pm-legend-dot is-intensity"></i>Intensitas</span>
          <span class="pm-chart-scale">0%</span>
        </div>
      </th>
      <td class="pm-chart-cell" colspan="${total}">${renderLoadCurveSvg({ weeks, weekWidth })}</td>
    </tr>
  `;

  const body = `
    <tr class="pm-row pm-row-month"><th class="pm-label">Bulan</th>${monthCells}</tr>
    <tr class="pm-row pm-row-week"><th class="pm-label">Minggu</th>${weekCells}</tr>
    <tr class="pm-row pm-row-date"><th class="pm-label">Tanggal</th>${dateCells}</tr>
    <tr class="pm-row pm-row-period"><th class="pm-label">Periode</th>${periodCells}</tr>
    <tr class="pm-row pm-row-phase"><th class="pm-label">Fase</th>${phaseCells}</tr>
    <tr class="pm-row pm-row-test"><th class="pm-label">Tes &amp; Kom</th>${testCells}</tr>
    <tr class="pm-row pm-row-meso"><th class="pm-label">Mesocycle</th>${mesoCells}</tr>
    ${biomotorRows}
    ${chartRow}
  `;

  return { width: labelWidth + total * weekWidth, colgroup, body };
}

function renderPeriodMatrix() {
  const weeks = state.seasonWeeks || [];
  const table = $("period-matrix");
  const colgroup = $("period-matrix-colgroup");
  const body = $("period-matrix-body");
  const scroll = $("period-matrix-scroll");
  if (!table || !colgroup || !body) return;

  if (!weeks.length) {
    table.style.width = "";
    colgroup.innerHTML = "";
    body.innerHTML = `<tr><td class="table-empty" style="padding:22px;">Belum ada minggu pada musim ini. Klik "Buat/Perbarui Minggu" untuk membuat rencana mingguan.</td></tr>`;
    updateZoomButtons();
    return;
  }

  const season = getSelectedSeason();
  const labelWidth = periodLabelWidth();
  const built = buildPeriodMatrixMarkup({
    weeks,
    season,
    blocks: effectiveBiomotorBlocks(),
    events: state.seasonEvents,
    planningItems: state.planningItems,
    weekWidth: state.periodWeekWidth,
    labelWidth,
    conflictIds: state.biomotorConflictIds,
  });

  table.style.setProperty("--pm-label-w", `${labelWidth}px`);
  table.style.width = `${built.width}px`;
  colgroup.innerHTML = built.colgroup;
  body.innerHTML = built.body;

  scroll.scrollLeft = state.periodScrollLeft || 0;
  updateZoomButtons();
}

function updateZoomButtons() {
  const levels = PERIOD_ZOOM_LEVELS;
  const index = Math.max(0, levels.indexOf(state.periodWeekWidth));
  const out = document.querySelector('[data-zoom="out"]');
  const reset = document.querySelector('[data-zoom="reset"]');
  const zoomIn = document.querySelector('[data-zoom="in"]');
  if (out) out.disabled = index <= 0;
  if (zoomIn) zoomIn.disabled = index >= levels.length - 1;
  if (reset) reset.classList.toggle("is-active", state.periodWeekWidth === levels[1]);
}

function zoomPeriodMatrix(action) {
  const levels = PERIOD_ZOOM_LEVELS;
  let index = levels.indexOf(state.periodWeekWidth);
  if (index < 0) index = 1;
  if (action === "in") index = Math.min(levels.length - 1, index + 1);
  else if (action === "out") index = Math.max(0, index - 1);
  else index = 1;
  state.periodWeekWidth = levels[index];
  renderPeriodMatrix();
}

function weekIndexFromMatrixEvent(event) {
  const direct = event.target.closest("[data-week-index]");
  if (direct) return Number(direct.dataset.weekIndex);

  const merged = event.target.closest("td[data-start-week]");
  if (!merged) return null;
  const rect = merged.getBoundingClientRect();
  const colspan = Number(merged.getAttribute("colspan")) || 1;
  const cellWidth = rect.width / colspan;
  const offset = Math.max(0, Math.min(rect.width - 1, event.clientX - rect.left));
  const slot = Math.min(colspan - 1, Math.floor(offset / Math.max(1, cellWidth)));
  return Number(merged.dataset.startWeek) + slot;
}

function openWeekByIndex(index) {
  const week = state.seasonWeeks.find((row) => row.week_index === Number(index));
  if (week) openWeekForm(week);
}

function handleMatrixClick(event) {
  const addEvent = event.target.closest("[data-add-event-week]");
  if (addEvent) {
    openEventModal({ weekIndex: Number(addEvent.dataset.addEventWeek) });
    return;
  }
  const eventBadge = event.target.closest("[data-event-id]");
  if (eventBadge) {
    openEventModal({ eventId: eventBadge.dataset.eventId });
    return;
  }
  const blockEl = event.target.closest("[data-block-id]");
  if (blockEl) {
    openBiomotorModal({ blockId: blockEl.dataset.blockId });
    return;
  }
  const emptyBiomotor = event.target.closest("td[data-biomotor][data-week-index]");
  if (emptyBiomotor) {
    openBiomotorModal({
      biomotor: emptyBiomotor.dataset.biomotor,
      weekIndex: Number(emptyBiomotor.dataset.weekIndex),
    });
    return;
  }
  const weekIndex = weekIndexFromMatrixEvent(event);
  if (Number.isFinite(weekIndex)) openWeekByIndex(weekIndex);
}

function handleMatrixKeydown(event) {
  if (event.key !== "Enter" && event.key !== " ") return;
  const blockEl = event.target.closest("[data-block-id]");
  if (!blockEl) return;
  event.preventDefault();
  openBiomotorModal({ blockId: blockEl.dataset.blockId });
}

/* ---------- Biomotor block editor ---------- */

function fillBiomotorRangeOptions() {
  const total = state.seasonWeeks.length;
  const options = Array.from({ length: total }, (_, index) => (
    `<option value="${index + 1}">Minggu ${index + 1}</option>`
  )).join("");
  $("biomotor-start").innerHTML = options;
  $("biomotor-end").innerHTML = options;
}

function renderBiomotorSuggestions(kind) {
  const list = BIOMOTOR_SUGGESTIONS[kind] || [];
  $("biomotor-suggestions").innerHTML = list
    .map((value) => `<option value="${escapeHtml(value)}"></option>`)
    .join("");
}

function renderBiomotorSwatches() {
  const presets = [
    ...BIOMOTOR_ROWS.map((row) => ({ color: row.accent, label: row.label })),
    { color: "#F43F5E", label: "Kompetisi" },
    { color: "#64748B", label: "Netral" },
  ];
  $("biomotor-swatches").innerHTML = presets.map((preset) => (
    `<button type="button" class="bm-swatch" style="background:${preset.color}" data-color="${preset.color}" title="${escapeHtml(preset.label)}" aria-label="Warna ${escapeHtml(preset.label)}"></button>`
  )).join("");
}

function readBiomotorDraft() {
  const start = Number($("biomotor-start").value) || 1;
  const end = Number($("biomotor-end").value) || start;
  return {
    ...state.biomotorDraft,
    biomotor: $("biomotor-kind").value,
    startWeek: Math.min(start, end),
    endWeek: Math.max(start, end),
    label: $("biomotor-label").value.trim(),
    color: String($("biomotor-color").value || "#F59E0B").toUpperCase(),
  };
}

function updateBiomotorPreview({ silent = false } = {}) {
  if (!state.biomotorDraft) return;
  const draft = readBiomotorDraft();
  state.biomotorDraft = draft;
  const others = (state.biomotorBlocks || []).filter((block) => block.id !== draft.id);
  const conflict = detectBiomotorConflict(others, draft);
  state.biomotorConflictIds = new Set(conflict ? [conflict.id, draft.id] : []);
  state.biomotorPreview = conflict ? null : draft;
  $("biomotor-color-hex").textContent = draft.color.toUpperCase();

  if (!silent) {
    if (conflict) {
      setFormMessage(
        "biomotor-message",
        `Rentang bertabrakan dengan "${conflict.label}" (M${conflict.startWeek}-M${conflict.endWeek}). Ubah minggu mulai/selesai.`,
        "error",
      );
    } else if (!draft.label) {
      setFormMessage("biomotor-message", "Isi label sub-fase agar balok mudah dibaca.", "info");
    } else {
      setFormMessage("biomotor-message", "");
    }
  }
  renderPeriodMatrix();
}

function openBiomotorModal({ blockId = null, biomotor = null, weekIndex = null } = {}) {
  if (!state.seasonWeeks.length) return;
  const existing = blockId ? (state.biomotorBlocks || []).find((block) => block.id === blockId) : null;
  const total = state.seasonWeeks.length;
  const start = existing ? existing.startWeek : Math.min(total, Math.max(1, weekIndex || 1));
  const kind = existing?.biomotor || biomotor || "kekuatan";

  state.biomotorDraft = {
    id: existing?.id || `bm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    biomotor: kind,
    startWeek: start,
    endWeek: existing ? existing.endWeek : start,
    label: existing?.label || "",
    color: existing?.color || BIOMOTOR_ACCENT[kind] || "#F59E0B",
  };

  fillBiomotorRangeOptions();
  $("biomotor-kind").value = state.biomotorDraft.biomotor;
  $("biomotor-start").value = String(state.biomotorDraft.startWeek);
  $("biomotor-end").value = String(state.biomotorDraft.endWeek);
  $("biomotor-label").value = state.biomotorDraft.label;
  $("biomotor-color").value = state.biomotorDraft.color;
  $("biomotor-color-hex").textContent = state.biomotorDraft.color.toUpperCase();
  $("biomotor-modal-title").textContent = existing ? "Edit Blok Biomotor" : "Tambah Blok Biomotor";
  $("btn-delete-biomotor").classList.toggle("hidden", !existing);
  setFormMessage("biomotor-message", "");
  renderBiomotorSuggestions(kind);
  renderBiomotorSwatches();
  updateBiomotorPreview({ silent: true });

  const modal = $("biomotor-modal");
  modal.hidden = false;
  modal.setAttribute("aria-hidden", "false");
  document.body.classList.add("has-drawer");
  setTimeout(() => $("biomotor-label").focus(), 60);
}

function closeBiomotorModal() {
  const modal = $("biomotor-modal");
  if (!modal || modal.hidden) return;
  modal.hidden = true;
  modal.setAttribute("aria-hidden", "true");
  state.biomotorDraft = null;
  state.biomotorPreview = null;
  state.biomotorConflictIds = new Set();
  document.body.classList.remove("has-drawer");
  renderPeriodMatrix();
}

async function persistBiomotorBlocks(blocks) {
  const season = getSelectedSeason();
  if (!season) return;
  const normalized = normalizeBiomotorBlocks(blocks, state.seasonWeeks.length);
  await updateSeasonBiomotorBlocks(season.id, normalized);
  season.biomotor_blocks = normalized;
  state.biomotorBlocks = normalized;
  state.biomotorIsCustom = true;
}

async function handleSaveBiomotor(event) {
  event.preventDefault();
  if (!state.biomotorDraft) return;
  const draft = readBiomotorDraft();
  state.biomotorDraft = draft;

  if (!draft.label) {
    setFormMessage("biomotor-message", "Label sub-fase wajib diisi.", "error");
    $("biomotor-label").focus();
    return;
  }
  const conflict = detectBiomotorConflict(
    (state.biomotorBlocks || []).filter((block) => block.id !== draft.id),
    draft,
  );
  if (conflict) {
    state.biomotorConflictIds = new Set([conflict.id, draft.id]);
    state.biomotorPreview = null;
    renderPeriodMatrix();
    setFormMessage(
      "biomotor-message",
      `Rentang bertabrakan dengan "${conflict.label}" (M${conflict.startWeek}-M${conflict.endWeek}).`,
      "error",
    );
    return;
  }

  const btn = $("btn-save-biomotor");
  setLoading(btn, true, "Menyimpan...");
  try {
    const next = [...(state.biomotorBlocks || []).filter((block) => block.id !== draft.id), draft];
    await persistBiomotorBlocks(next);
    closeBiomotorModal();
    toast("Blok biomotor disimpan.", "success");
  } catch (err) {
    console.error(err);
    const hint = /biomotor_blocks|does not exist|schema cache/i.test(err?.message || "")
      ? " Jalankan supabase/biomotor_blocks.sql di Supabase SQL Editor."
      : "";
    setFormMessage("biomotor-message", `Gagal menyimpan blok: ${safeErr(err)}${hint}`, "error");
  } finally {
    setLoading(btn, false);
  }
}

async function handleDeleteBiomotor() {
  if (!state.biomotorDraft) return;
  const existing = (state.biomotorBlocks || []).find((block) => block.id === state.biomotorDraft.id);
  if (!existing) {
    closeBiomotorModal();
    return;
  }
  if (!confirmAction(`Hapus blok "${existing.label}"?`)) return;
  try {
    const next = state.biomotorBlocks.filter((block) => block.id !== existing.id);
    await persistBiomotorBlocks(next);
    closeBiomotorModal();
    toast("Blok biomotor dihapus.", "success");
  } catch (err) {
    console.error(err);
    const hint = /biomotor_blocks|does not exist|schema cache/i.test(err?.message || "")
      ? " Jalankan supabase/biomotor_blocks.sql di Supabase SQL Editor."
      : "";
    setFormMessage("biomotor-message", `Gagal menghapus blok: ${safeErr(err)}${hint}`, "error");
  }
}

/* ==========================================================
   SEASON EVENT MODAL (Tes / Try Out / Try In agenda)
   ========================================================== */

function eventResultPanel(event) {
  const panel = $("event-result-panel");
  if (!panel) return;
  const count = event ? eventResultCount(event, state.planningItems) : 0;
  $("event-result-count").textContent = String(count);
  panel.classList.toggle("hidden", !event || event.type !== "tes");
}

function openEventModal({ eventId = null, weekIndex = null } = {}) {
  const season = getSelectedSeason();
  if (!season) return;
  const existing = eventId ? (state.seasonEvents || []).find((event) => event.id === eventId) : null;
  const week = weekIndex ? state.seasonWeeks.find((row) => row.week_index === Number(weekIndex)) : null;

  const fallbackStart = season.start_date && season.start_date > fmtDateInput(new Date())
    ? season.start_date
    : fmtDateInput(new Date());
  const start = existing?.startDate || week?.start_date || fallbackStart;
  const end = existing?.endDate || week?.end_date || start;

  state.seasonEventDraft = {
    id: existing?.id || null,
    type: existing?.type || "tes",
    title: existing?.title || "",
    startDate: start,
    endDate: end,
    notes: existing?.notes || "",
  };

  $("event-type").value = state.seasonEventDraft.type;
  $("event-title").value = state.seasonEventDraft.title;
  $("event-start").value = state.seasonEventDraft.startDate;
  $("event-end").value = state.seasonEventDraft.endDate;
  $("event-notes").value = state.seasonEventDraft.notes;
  $("event-modal-title").textContent = existing ? "Edit Agenda" : "Tambah Agenda";
  $("btn-delete-event").classList.toggle("hidden", !existing);
  setFormMessage("event-message", "");
  eventResultPanel(existing);

  const modal = $("event-modal");
  modal.hidden = false;
  modal.setAttribute("aria-hidden", "false");
  document.body.classList.add("has-drawer");
  setTimeout(() => $("event-title").focus(), 60);
}

function closeEventModal() {
  const modal = $("event-modal");
  if (!modal || modal.hidden) return;
  modal.hidden = true;
  modal.setAttribute("aria-hidden", "true");
  state.seasonEventDraft = null;
  document.body.classList.remove("has-drawer");
}

function readEventDraft() {
  let start = String($("event-start").value || "").slice(0, 10);
  let end = String($("event-end").value || "").slice(0, 10) || start;
  if (start && end && start > end) [start, end] = [end, start];
  return {
    id: state.seasonEventDraft?.id || null,
    type: $("event-type").value,
    title: $("event-title").value.trim(),
    startDate: start,
    endDate: end,
    notes: $("event-notes").value.trim(),
  };
}

async function persistSeasonEvents(events) {
  const season = getSelectedSeason();
  if (!season) return;
  const normalized = normalizeSeasonEvents(events, {
    startDate: season.start_date,
    endDate: season.end_date,
  });
  await updateSeasonEvents(season.id, normalized);
  season.season_events = normalized;
  state.seasonEvents = normalized;
}

async function handleSaveEvent(event) {
  event.preventDefault();
  if (!state.seasonEventDraft) return;
  const season = getSelectedSeason();
  if (!season) return;
  const draft = readEventDraft();
  if (!draft.startDate) {
    setFormMessage("event-message", "Tanggal mulai wajib diisi.", "error");
    $("event-start").focus();
    return;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.startDate)) {
    setFormMessage("event-message", "Format tanggal tidak valid.", "error");
    return;
  }
  if (season.start_date && draft.startDate < season.start_date) {
    setFormMessage("event-message", `Tanggal mulai tidak boleh sebelum awal musim (${formatDateCompact(season.start_date)}).`, "error");
    return;
  }
  if (season.end_date && draft.endDate > season.end_date) {
    setFormMessage("event-message", `Tanggal selesai tidak boleh melewati akhir musim (${formatDateCompact(season.end_date)}).`, "error");
    return;
  }
  if (!draft.title) {
    setFormMessage("event-message", "Nama agenda wajib diisi.", "error");
    $("event-title").focus();
    return;
  }

  const id = draft.id || `ev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const next = [...(state.seasonEvents || []).filter((row) => row.id !== id), { ...draft, id }];

  const btn = $("btn-save-event");
  setLoading(btn, true, "Menyimpan...");
  try {
    await persistSeasonEvents(next);
    closeEventModal();
    renderPeriodMatrix();
    toast(draft.id ? "Agenda diperbarui." : "Agenda ditambahkan.", "success");
  } catch (err) {
    console.error(err);
    const hint = /season_events|does not exist|schema cache/i.test(err?.message || "")
      ? " Jalankan supabase/season_events.sql di Supabase SQL Editor."
      : "";
    setFormMessage("event-message", `Gagal menyimpan agenda: ${safeErr(err)}${hint}`, "error");
  } finally {
    setLoading(btn, false);
  }
}

async function handleDeleteEvent() {
  if (!state.seasonEventDraft?.id) return;
  const existing = (state.seasonEvents || []).find((event) => event.id === state.seasonEventDraft.id);
  if (!existing) {
    closeEventModal();
    return;
  }
  if (!confirmAction(`Hapus agenda "${existing.title}"? Data hasil tes tidak ikut terhapus.`)) return;
  try {
    const next = (state.seasonEvents || []).filter((event) => event.id !== existing.id);
    await persistSeasonEvents(next);
    closeEventModal();
    renderPeriodMatrix();
    toast("Agenda dihapus.", "success");
  } catch (err) {
    console.error(err);
    const hint = /season_events|does not exist|schema cache/i.test(err?.message || "")
      ? " Jalankan supabase/season_events.sql di Supabase SQL Editor."
      : "";
    setFormMessage("event-message", `Gagal menghapus agenda: ${safeErr(err)}${hint}`, "error");
  }
}

function openEventResultInput() {
  const draft = state.seasonEventDraft;
  if (!draft || draft.type !== "tes") return;
  const date = draft.startDate || fmtDateInput(new Date());
  closeEventModal();
  goToPage("input");
  $("session-date").value = date;
  updateSessionAge();
  toast(`Tanggal ${formatDateCompact(date)} diisi. Pilih atlet lalu input item tes untuk agenda ini.`, "success");
}

/* ==========================================================
   FASE 2: PROGRAM LATIHAN (SESI HARIAN)
   ========================================================== */

function activeSeasonAthleteRows() {
  return (state.seasonAthletes || []).filter((row) => row.is_active !== false);
}

function getTrainingSessionById(id) {
  return (state.trainingSessions || []).find((row) => String(row.id) === String(id)) || null;
}

function getAthleteProfile(athleteId) {
  if (!athleteId) return null;
  return (state.athleteProfiles || []).find((row) => row.athlete_id === athleteId) || null;
}

function trainingAthleteLabel(session) {
  if (!session?.athlete_id) return "Tim";
  const row = (state.seasonAthletes || []).find((item) => item.athlete_id === session.athlete_id);
  const athlete = row?.athletes || getAthleteById(session.athlete_id);
  return athlete?.nama || session.athlete_name || "Atlet";
}

function trainingWeekForSession(session) {
  return findWeekForDate(state.seasonWeeks, session?.session_date);
}

function trainingLoadForSession(session, athleteContextId = "") {
  const week = trainingWeekForSession(session);
  const profileAthleteId = session?.athlete_id || athleteContextId || "";
  const profile = profileAthleteId ? getAthleteProfile(profileAthleteId) : null;
  const base = effectiveWeekLoad(week, profile?.weekly_overrides || {});
  return {
    volume_pct: session?.volume_pct !== null && session?.volume_pct !== undefined ? session.volume_pct : base.volume_pct,
    intensity_pct: session?.intensity_pct !== null && session?.intensity_pct !== undefined ? session.intensity_pct : base.intensity_pct,
    is_override: base.is_override && (session?.volume_pct === null || session?.volume_pct === undefined || session?.intensity_pct === null || session?.intensity_pct === undefined),
  };
}

function renderProgramAthleteFilter() {
  const select = $("program-athlete-filter");
  if (!select) return;
  const prev = state.programAthleteFilter;
  const activeRows = activeSeasonAthleteRows();
  const options = [
    `<option value="">Semua sesi</option>`,
    `<option value="team">Sesi tim saja</option>`,
    ...activeRows.map((row) => {
      const athlete = row.athletes || getAthleteById(row.athlete_id);
      return `<option value="${escapeHtml(row.athlete_id)}">${escapeHtml(athlete?.nama || "Atlet")}</option>`;
    }),
  ];
  select.innerHTML = options.join("");
  const valid = prev === "team" || activeRows.some((row) => row.athlete_id === prev);
  state.programAthleteFilter = valid ? prev : "";
  select.value = state.programAthleteFilter;
}

function renderProgramTypeFilter() {
  const select = $("program-type-filter");
  if (!select) return;
  const prev = state.programTypeFilter;
  select.innerHTML = `<option value="">Semua kategori</option>` + TRAINING_SESSION_TYPES
    .map((type) => `<option value="${escapeHtml(type.key)}">${escapeHtml(type.label)}</option>`)
    .join("");
  const valid = TRAINING_SESSION_TYPES.some((type) => type.key === prev);
  state.programTypeFilter = valid ? prev : "";
  select.value = state.programTypeFilter;
}

function renderProgramSummary(sessions) {
  const el = $("program-summary");
  if (!el) return;
  const done = sessions.filter((row) => row.status === "done").length;
  const skipped = sessions.filter((row) => row.status === "skipped").length;
  const planned = sessions.length - done - skipped;
  const team = sessions.filter((row) => !row.athlete_id).length;
  const totalLoad = sessions.reduce((sum, row) => sum + (sessionLoadValue(row) || 0), 0);
  el.innerHTML = `
    <span class="week-chip">${sessions.length} sesi</span>
    <span class="week-chip">${planned} rencana</span>
    <span class="week-chip">${done} terlaksana</span>
    <span class="week-chip">${skipped} dilewati</span>
    <span class="week-chip">${team} sesi tim</span>
    <span class="week-chip">Beban ${totalLoad}</span>
  `;
}

function weekDayGrid(week) {
  const start = parseDateOnly(week?.start_date);
  if (!start) return [];
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(start);
    day.setDate(start.getDate() + index);
    return fmtDateInput(day);
  });
}

function renderProgramDayCell(date, rows, athleteContextId, weekIndex) {
  const day = parseDateOnly(date);
  const dayName = day ? day.toLocaleDateString("id-ID", { weekday: "short" }) : "-";
  const dayNum = day ? day.toLocaleDateString("id-ID", { day: "2-digit", month: "short" }) : "-";
  const cellLoad = weeklyTrainingLoad(rows, athleteContextId);
  return `
    <div class="program-day">
      <div class="program-day-head">
        <span class="program-day-name">${escapeHtml(dayName)}</span>
        <span class="program-day-date">${escapeHtml(dayNum)}</span>
        <button type="button" class="program-day-add" data-add-training-date="${escapeHtml(date)}" data-add-training-week="${weekIndex}" aria-label="Tambah sesi ${escapeHtml(date)}">+</button>
      </div>
      <div class="program-day-body">
        ${cellLoad.counted ? `<span class="program-day-load">Beban ${cellLoad.total}</span>` : ""}
        ${rows.length
          ? rows.map((row) => renderProgramSession(row, athleteContextId)).join("")
          : `<button type="button" class="program-day-empty" data-add-training-date="${escapeHtml(date)}" data-add-training-week="${weekIndex}">Tambah sesi</button>`}
      </div>
    </div>
  `;
}

function renderProgramSession(session, athleteContextId = "") {
  const typeLabel = TRAINING_SESSION_TYPE_LABELS[session.session_type] || "Latihan";
  const statusLabel = TRAINING_STATUS_LABELS[session.status] || "Rencana";
  const statusBadge = session.status === "done" ? "badge-green" : session.status === "skipped" ? "badge-red" : "badge-gray";
  const load = trainingLoadForSession(session, athleteContextId);
  const sessionLoad = sessionLoadValue(session);
  const date = parseDateOnly(session.session_date);
  const dayLabel = date
    ? date.toLocaleDateString("id-ID", { weekday: "short", day: "2-digit", month: "short" })
    : "-";
  const meta = [
    trainingAthleteLabel(session),
    session.start_time || "",
    session.duration_min ? `${session.duration_min} mnt` : "",
    session.rpe ? `RPE ${session.rpe}` : "",
    sessionLoad !== null ? `Beban ${sessionLoad}` : "",
    load.volume_pct !== null ? `Vol ${load.volume_pct}%` : "",
    load.intensity_pct !== null ? `Int ${load.intensity_pct}%` : "",
    load.is_override ? "override individu" : "",
  ].filter(Boolean).join(" • ");

  return `
    <button type="button" class="program-session is-${escapeHtml(session.status)}" data-training-id="${escapeHtml(session.id)}">
      <span class="program-session-date">${escapeHtml(dayLabel)}</span>
      <span class="program-session-main">
        <span class="program-session-title">
          <span class="program-type-dot is-${escapeHtml(session.session_type)}" aria-hidden="true"></span>
          ${escapeHtml(session.title)}
        </span>
        <span class="program-session-sub">${escapeHtml(meta)}</span>
      </span>
      <span class="program-session-tags">
        <span class="badge badge-blue">${escapeHtml(typeLabel)}</span>
        <span class="badge ${statusBadge}">${escapeHtml(statusLabel)}</span>
      </span>
    </button>
  `;
}

function renderProgramWeek(week, rows, hasFilter, prevLoadTotal = 0) {
  const athleteFilter = state.programAthleteFilter;
  const profile = athleteFilter && athleteFilter !== "team" ? getAthleteProfile(athleteFilter) : null;
  const load = effectiveWeekLoad(week, profile?.weekly_overrides || {});
  const phaseLabel = week.phase_name || week.periode || "Tanpa fase";
  const weekLoad = weeklyTrainingLoad(rows, athleteFilter);
  const spike = weeklyLoadSpike(weekLoad.total, prevLoadTotal);
  const loadChips = [
    load.volume_pct !== null ? `Vol ${load.volume_pct}%` : "",
    load.intensity_pct !== null ? `Int ${load.intensity_pct}%` : "",
    load.is_override ? "individu" : "",
    weekLoad.counted ? `Beban ${weekLoad.total}` : "Beban -",
  ].filter(Boolean).join(" / ");
  const warning = spike.spike
    ? `<div class="program-week-warning">Peringatan: beban naik ${spike.pct}% dari minggu sebelumnya (&gt;30%). Pertimbangkan pemulihan.</div>`
    : "";
  const athleteContextId = athleteFilter && athleteFilter !== "team" ? athleteFilter : "";
  const isDayView = state.programWeekView === "days";
  const byDate = new Map();
  if (isDayView) {
    for (const date of weekDayGrid(week)) byDate.set(date, []);
    for (const row of rows) {
      if (!byDate.has(row.session_date)) byDate.set(row.session_date, []);
      byDate.get(row.session_date).push(row);
    }
  }

  const body = (!rows.length && !isDayView)
    ? `<p class="program-empty">${hasFilter ? "Tidak ada sesi yang cocok dengan filter." : "Belum ada sesi latihan pada minggu ini."}</p>`
    : isDayView
      ? `<div class="program-day-grid">${Array.from(byDate.entries()).map(([date, dayRows]) => renderProgramDayCell(date, dayRows, athleteContextId, week.week_index)).join("")}</div>`
      : `<div class="program-session-list">${rows.map((row) => renderProgramSession(row, athleteContextId)).join("")}</div>`;

  if (!rows.length && !isDayView) {
    return `
      <div class="program-week is-empty">
        <div class="program-week-head">
          <div class="program-week-title">
            <span class="program-week-index">Minggu ${week.week_index}</span>
            <span class="program-week-range">${escapeHtml(formatDateCompact(week.start_date))} – ${escapeHtml(formatDateCompact(week.end_date))}</span>
          </div>
          <div class="program-week-meta">
            <span class="program-week-phase">${escapeHtml(phaseLabel)}</span>
            ${loadChips ? `<span>${escapeHtml(loadChips)}</span>` : ""}
          </div>
          <button type="button" class="btn btn-ghost btn-sm" data-add-training-week="${week.week_index}">+ Sesi</button>
        </div>
        ${warning}
        <p class="program-empty">${hasFilter ? "Tidak ada sesi yang cocok dengan filter." : "Belum ada sesi latihan pada minggu ini."}</p>
      </div>
    `;
  }

  return `
    <div class="program-week${spike.spike ? " has-spike" : ""}">
      <div class="program-week-head">
        <div class="program-week-title">
          <span class="program-week-index">Minggu ${week.week_index}</span>
          <span class="program-week-range">${escapeHtml(formatDateCompact(week.start_date))} – ${escapeHtml(formatDateCompact(week.end_date))}</span>
        </div>
        <div class="program-week-meta">
          <span class="program-week-phase">${escapeHtml(phaseLabel)}</span>
          ${loadChips ? `<span>${escapeHtml(loadChips)}</span>` : ""}
        </div>
        <button type="button" class="btn btn-ghost btn-sm" data-add-training-week="${week.week_index}">+ Sesi</button>
      </div>
      ${warning}
      ${body}
    </div>
  `;
}

function renderProgramTab() {
  const container = $("program-weeks");
  const summary = $("program-summary");
  if (!container || !summary) return;

  renderProgramAthleteFilter();
  renderProgramTypeFilter();
  const statusSelect = $("program-status-filter");
  if (statusSelect && statusSelect.value !== state.programStatusFilter) {
    statusSelect.value = state.programStatusFilter || "";
  }
  const typeSelect = $("program-type-filter");
  if (typeSelect && typeSelect.value !== state.programTypeFilter) {
    typeSelect.value = state.programTypeFilter || "";
  }
  $$("[data-program-view]").forEach((btn) => {
    const active = btn.dataset.programView === state.programWeekView;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });

  if (!state.trainingAvailable) {
    summary.innerHTML = "";
    container.innerHTML = `
      <div class="assign-empty">
        <strong>Program latihan belum aktif.</strong><br>
        Jalankan <code>supabase/training_program.sql</code> di Supabase SQL Editor, lalu klik <strong>Muat Ulang</strong>.
      </div>
    `;
    return;
  }

  const athleteFilter = state.programAthleteFilter;
  const statusFilter = state.programStatusFilter;
  const typeFilter = state.programTypeFilter;
  let sessions = (state.trainingSessions || []).slice();

  if (athleteFilter === "team") {
    sessions = sessions.filter((row) => !row.athlete_id);
  } else if (athleteFilter) {
    sessions = sessions.filter((row) => !row.athlete_id || row.athlete_id === athleteFilter);
  }
  if (statusFilter) sessions = sessions.filter((row) => row.status === statusFilter);
  if (typeFilter) sessions = sessions.filter((row) => row.session_type === typeFilter);

  renderProgramSummary(sessions);

  if (!state.seasonWeeks.length) {
    container.innerHTML = `
      <div class="assign-empty">
        <strong>Minggu musim belum dibuat.</strong><br>
        Buka tab <strong>Kalender Musim</strong> lalu klik <strong>Buat/Perbarui Minggu</strong> sebelum menambah sesi latihan.
      </div>
    `;
    return;
  }

  const groups = groupTrainingSessionsByWeek(state.seasonWeeks, sessions);
  const hasFilter = Boolean(athleteFilter || statusFilter || typeFilter);
  let prevLoadTotal = 0;
  container.innerHTML = groups.map(({ week, sessions: rows }) => {
    const html = renderProgramWeek(week, rows, hasFilter, prevLoadTotal);
    prevLoadTotal = weeklyTrainingLoad(rows, athleteFilter).total;
    return html;
  }).join("");
}

function syncTrainingWeekInfo() {
  const info = $("training-week");
  if (!info) return;
  const date = String($("training-date").value || "").slice(0, 10);
  const week = findWeekForDate(state.seasonWeeks, date);
  if (!date) {
    info.value = "Pilih tanggal sesi";
    return;
  }
  if (!week) {
    info.value = "Di luar minggu musim";
    return;
  }
  const phase = week.phase_name || week.periode || "tanpa fase";
  info.value = `Minggu ${week.week_index} • ${formatDateCompact(week.start_date)}–${formatDateCompact(week.end_date)} • ${phase}`;
}

function syncTrainingLoadInfo() {
  const output = $("training-load");
  if (!output) return;
  const duration = $("training-duration")?.value;
  const rpe = $("training-rpe")?.value;
  const load = calcTrainingLoad(duration, rpe);
  output.value = load === null ? "" : String(load);
}

function fillTrainingTypeOptions() {
  const select = $("training-type");
  if (!select) return;
  select.innerHTML = TRAINING_SESSION_TYPES.map((type) => (
    `<option value="${escapeHtml(type.key)}">${escapeHtml(type.label)}</option>`
  )).join("");
}

function fillTrainingAthleteOptions(selectedId = "") {
  const select = $("training-athlete");
  if (!select) return;
  const rows = activeSeasonAthleteRows();
  select.innerHTML = `<option value="">Tim / semua atlet</option>` + rows.map((row) => {
    const athlete = row.athletes || getAthleteById(row.athlete_id);
    return `<option value="${escapeHtml(row.athlete_id)}">${escapeHtml(athlete?.nama || "Atlet")}</option>`;
  }).join("");
  select.value = selectedId && rows.some((row) => row.athlete_id === selectedId) ? selectedId : "";
  renderTrainingCopyTargets();
}

function renderTrainingCopyTargets() {
  const wrap = $("training-copy-targets");
  const block = $("training-copy-block");
  if (!wrap) return;
  const rows = activeSeasonAthleteRows();
  const currentAthlete = $("training-athlete")?.value || "";
  const show = rows.length > 0;
  if (block) block.classList.toggle("hidden", !show);
  if (!show) { wrap.innerHTML = ""; return; }

  const sourceLabel = currentAthlete
    ? (rows.find((r) => r.athlete_id === currentAthlete)?.athletes?.nama || getAthleteById(currentAthlete)?.nama || "atlet ini")
    : "tim";
  wrap.innerHTML = rows.map((row) => {
    const athlete = row.athletes || getAthleteById(row.athlete_id);
    const disabled = currentAthlete && row.athlete_id === currentAthlete;
    return `
      <label class="training-copy-target${disabled ? " is-disabled" : ""}">
        <input type="checkbox" class="training-copy-check" value="${escapeHtml(row.athlete_id)}" ${disabled ? "disabled" : ""}>
        <span>${escapeHtml(athlete?.nama || "Atlet")}${disabled ? " <small>(sumber)</small>" : ""}</span>
      </label>
    `;
  }).join("") + (currentAthlete ? "" : `<p class="field-hint" style="grid-column:1/-1;margin-top:4px;">Sesi ini disimpan sebagai sesi tim. Centang atlet hanya jika ingin juga membuat salinan per atlet (${escapeHtml(sourceLabel)}).</p>`);
}

function openTrainingModal({ trainingId = null, weekIndex = null, date = null } = {}) {
  const season = getSelectedSeason();
  if (!season) return;
  if (!state.trainingAvailable) {
    setGlobalMessage("Program latihan belum aktif. Jalankan supabase/training_program.sql lalu muat ulang.", "error");
    return;
  }

  const existing = trainingId ? getTrainingSessionById(trainingId) : null;
  const week = weekIndex ? state.seasonWeeks.find((row) => Number(row.week_index) === Number(weekIndex)) : null;
  const today = fmtDateInput(new Date());
  let fallbackDate = date || "";
  if (!fallbackDate && week) {
    fallbackDate = today >= week.start_date && today <= week.end_date ? today : week.start_date;
  }
  if (!fallbackDate) {
    fallbackDate = season.start_date && today < season.start_date ? season.start_date : today;
  }

  state.trainingSessionDraft = {
    id: existing?.id || null,
    session_date: existing?.session_date || fallbackDate,
  };

  fillTrainingTypeOptions();
  fillTrainingAthleteOptions(existing?.athlete_id || "");

  $("training-id").value = existing?.id || "";
  $("training-date").value = existing?.session_date || fallbackDate;
  $("training-title").value = existing?.title || "";
  $("training-type").value = existing?.session_type || "latihan";
  $("training-time").value = existing?.start_time || "";
  $("training-duration").value = existing?.duration_min ?? "";
  if ($("training-rpe")) $("training-rpe").value = existing?.rpe ?? "";
  $("training-volume").value = existing?.volume_pct ?? "";
  $("training-intensity").value = existing?.intensity_pct ?? "";
  $("training-status").value = existing?.status || "planned";
  $("training-location").value = existing?.location || "";
  $("training-focus").value = existing?.focus || "";
  $("training-notes").value = existing?.notes || "";
  $("training-modal-title").textContent = existing ? "Edit Sesi Latihan" : "Tambah Sesi Latihan";
  $("btn-delete-training").classList.toggle("hidden", !existing);
  setFormMessage("training-message", "");
  setFormMessage("training-copy-message", "");
  syncTrainingWeekInfo();
  syncTrainingLoadInfo();
  renderTrainingCopyTargets();

  const modal = $("training-modal");
  modal.hidden = false;
  modal.setAttribute("aria-hidden", "false");
  document.body.classList.add("has-drawer");
  setTimeout(() => $("training-title").focus(), 60);
}

function closeTrainingModal() {
  const modal = $("training-modal");
  if (!modal || modal.hidden) return;
  modal.hidden = true;
  modal.setAttribute("aria-hidden", "true");
  state.trainingSessionDraft = null;
  document.body.classList.remove("has-drawer");
}

function readOptionalRpe() {
  const raw = String($("training-rpe")?.value || "").trim();
  if (!raw) return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 1 || num > 10) {
    throw new Error("RPE harus berupa angka 1-10 atau dikosongkan.");
  }
  return Math.round(num);
}

function readOptionalPercent(id, label) {
  const raw = String($(id).value || "").trim();
  if (!raw) return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0 || num > 100) {
    throw new Error(`${label} harus berupa angka 0-100 atau dikosongkan.`);
  }
  return Math.round(num);
}

async function handleSaveTraining(event) {
  event.preventDefault();
  const season = getSelectedSeason();
  if (!season) return;

  const date = String($("training-date").value || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    setFormMessage("training-message", "Tanggal sesi wajib diisi dengan format yang valid.", "error");
    $("training-date").focus();
    return;
  }
  if (season.start_date && date < season.start_date) {
    setFormMessage("training-message", `Tanggal tidak boleh sebelum awal musim (${formatDateCompact(season.start_date)}).`, "error");
    return;
  }
  if (season.end_date && date > season.end_date) {
    setFormMessage("training-message", `Tanggal tidak boleh melewati akhir musim (${formatDateCompact(season.end_date)}).`, "error");
    return;
  }
  const week = findWeekForDate(state.seasonWeeks, date);
  if (!week) {
    setFormMessage("training-message", "Tanggal tidak masuk minggu musim. Buat/Perbarui Minggu terlebih dahulu.", "error");
    return;
  }

  const title = $("training-title").value.trim();
  if (!title) {
    setFormMessage("training-message", "Judul sesi wajib diisi.", "error");
    $("training-title").focus();
    return;
  }

  let duration = String($("training-duration").value || "").trim();
  duration = duration ? Number(duration) : null;
  if (duration !== null && (!Number.isFinite(duration) || duration <= 0)) {
    setFormMessage("training-message", "Durasi harus lebih dari 0 menit atau dikosongkan.", "error");
    return;
  }

  let volume = null;
  let intensity = null;
  let rpe = null;
  try {
    volume = readOptionalPercent("training-volume", "Volume");
    intensity = readOptionalPercent("training-intensity", "Intensitas");
    rpe = readOptionalRpe();
  } catch (err) {
    setFormMessage("training-message", err.message, "error");
    return;
  }
  if ((duration === null) !== (rpe === null)) {
    setFormMessage("training-message", "Isi Durasi dan RPE bersamaan agar beban latihan bisa dihitung otomatis (atau kosongkan keduanya).", "error");
    return;
  }
  const trainingLoad = calcTrainingLoad(duration, rpe);

  const payload = {
    season_id: season.id,
    athlete_id: $("training-athlete").value || null,
    phase_id: week.phase_id || null,
    week_index: week.week_index,
    session_date: date,
    start_time: $("training-time").value || null,
    duration_min: duration !== null ? Math.round(duration) : null,
    rpe,
    training_load: trainingLoad,
    session_type: $("training-type").value || "latihan",
    title,
    focus: $("training-focus").value.trim() || null,
    volume_pct: volume,
    intensity_pct: intensity,
    location: $("training-location").value.trim() || null,
    notes: $("training-notes").value.trim() || null,
    status: $("training-status").value || "planned",
  };
  const existingId = $("training-id").value;
  if (existingId) payload.id = existingId;

  const copyTargets = Array.from(document.querySelectorAll(".training-copy-check:checked"))
    .map((el) => el.value)
    .filter((id) => id && id !== payload.athlete_id);

  const btn = $("btn-save-training");
  setLoading(btn, true, "Menyimpan...");
  try {
    const saved = await saveTrainingSession(payload);
    let copied = 0;
    let copyFailed = 0;
    for (const athleteId of copyTargets) {
      try {
        const copy = { ...payload, athlete_id: athleteId };
        delete copy.id;
        await saveTrainingSession(copy);
        copied += 1;
      } catch (copyErr) {
        console.warn("Gagal menyalin sesi latihan:", athleteId, copyErr);
        copyFailed += 1;
      }
    }
    closeTrainingModal();
    await loadSelectedSeasonData();
    const baseMsg = existingId ? "Sesi latihan diperbarui." : "Sesi latihan ditambahkan.";
    if (copyTargets.length) {
      const extra = copyFailed ? `, ${copyFailed} gagal disalin` : "";
      toast(`${baseMsg} Disalin ke ${copied} atlet${extra}.`, copyFailed ? "info" : "success");
    } else {
      toast(baseMsg, "success");
    }
  } catch (err) {
    console.error(err);
    const hint = /training_sessions|does not exist|schema cache/i.test(err?.message || "")
      ? " Jalankan supabase/training_program.sql di Supabase SQL Editor."
      : "";
    setFormMessage("training-message", `Gagal menyimpan sesi: ${safeErr(err)}${hint}`, "error");
  } finally {
    setLoading(btn, false);
  }
}

async function handleDeleteTraining() {
  const id = $("training-id").value;
  if (!id) return;
  const existing = getTrainingSessionById(id);
  if (!existing) {
    closeTrainingModal();
    return;
  }
  if (!confirmAction(`Hapus sesi "${existing.title}"?`)) return;
  const btn = $("btn-delete-training");
  setLoading(btn, true, "Menghapus...");
  try {
    await deleteTrainingSession(id);
    closeTrainingModal();
    await loadSelectedSeasonData();
    toast("Sesi latihan dihapus.", "success");
  } catch (err) {
    console.error(err);
    const hint = /training_sessions|does not exist|schema cache/i.test(err?.message || "")
      ? " Jalankan supabase/training_program.sql di Supabase SQL Editor."
      : "";
    setFormMessage("training-message", `Gagal menghapus sesi: ${safeErr(err)}${hint}`, "error");
  } finally {
    setLoading(btn, false);
  }
}

/* ==========================================================
   FASE 2: PROFIL INDIVIDU ATLET (FOKUS + OVERRIDE BEBAN)
   ========================================================== */

function collectWeeklyOverridesFromDom() {
  const overrides = {};
  for (const week of state.seasonWeeks || []) {
    const volumeRaw = String($(`override-vol-${week.week_index}`)?.value || "").trim();
    const intensityRaw = String($(`override-int-${week.week_index}`)?.value || "").trim();
    if (!volumeRaw && !intensityRaw) continue;
    const entry = {};
    if (volumeRaw) {
      const volume = Number(volumeRaw);
      if (!Number.isFinite(volume) || volume < 0 || volume > 100) {
        throw new Error(`Volume individu minggu ${week.week_index} harus 0-100.`);
      }
      entry.volume_pct = Math.round(volume);
    }
    if (intensityRaw) {
      const intensity = Number(intensityRaw);
      if (!Number.isFinite(intensity) || intensity < 0 || intensity > 100) {
        throw new Error(`Intensitas individu minggu ${week.week_index} harus 0-100.`);
      }
      entry.intensity_pct = Math.round(intensity);
    }
    overrides[week.week_index] = entry;
  }
  return overrides;
}

function renderAthleteProfileCard() {
  const select = $("athlete-profile-select");
  const focusEl = $("athlete-profile-focus");
  const notesEl = $("athlete-profile-notes");
  const tbody = $("athlete-overrides-tbody");
  if (!select || !focusEl || !notesEl || !tbody) return;

  const activeRows = activeSeasonAthleteRows();
  select.innerHTML = activeRows.length
    ? activeRows.map((row) => {
      const athlete = row.athletes || getAthleteById(row.athlete_id);
      return `<option value="${escapeHtml(row.athlete_id)}">${escapeHtml(athlete?.nama || "Atlet")}</option>`;
    }).join("")
    : `<option value="">Belum ada atlet</option>`;

  if (!activeRows.some((row) => row.athlete_id === state.selectedProfileAthleteId)) {
    state.selectedProfileAthleteId = activeRows[0]?.athlete_id || "";
  }
  select.value = state.selectedProfileAthleteId;

  const athleteId = state.selectedProfileAthleteId;
  const athleteRow = activeRows.find((row) => row.athlete_id === athleteId);
  const athlete = athleteRow?.athletes || getAthleteById(athleteId);
  const profile = getAthleteProfile(athleteId);

  $("athlete-profile-summary").value = athlete
    ? `${athlete.nama || "Atlet"} • ${state.seasonWeeks.length} minggu musim`
    : "Pilih atlet musim ini";

  const disabled = !state.profilesAvailable || !athleteId;
  focusEl.disabled = disabled;
  notesEl.disabled = disabled;
  $("btn-save-athlete-profile").disabled = disabled;
  $("btn-reset-athlete-profile").disabled = disabled;

  focusEl.value = profile?.focus_text || "";
  notesEl.value = profile?.notes || "";
  const overrides = normalizeWeeklyOverrides(profile?.weekly_overrides, state.seasonWeeks.length);
  $("athlete-override-count").textContent = String(Object.keys(overrides).length);

  if (!state.profilesAvailable) {
    tbody.innerHTML = `<tr><td colspan="7" class="table-empty">Profil individu belum aktif. Jalankan supabase/training_program.sql lalu muat ulang.</td></tr>`;
    setFormMessage(
      "athlete-profile-message",
      "Jalankan supabase/training_program.sql untuk mengaktifkan fokus individu dan override beban mingguan.",
      "error",
    );
    return;
  }

  if (!state.seasonWeeks.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="table-empty">Buat minggu musim terlebih dahulu di tab Kalender Musim.</td></tr>`;
    return;
  }
  if (!athleteId) {
    tbody.innerHTML = `<tr><td colspan="7" class="table-empty">Pilih atlet yang mengikuti musim ini.</td></tr>`;
    return;
  }

  tbody.innerHTML = state.seasonWeeks.map((week) => {
    const master = effectiveWeekLoad(week);
    const override = overrides[week.week_index] || {};
    return `
      <tr>
        <td class="cell-strong">M${week.week_index}</td>
        <td>${escapeHtml(formatDateCompact(week.start_date))} – ${escapeHtml(formatDateCompact(week.end_date))}</td>
        <td>${escapeHtml(week.phase_name || week.periode || "-")}</td>
        <td>${master.volume_pct !== null ? `${master.volume_pct}%` : "-"}</td>
        <td>
          <input type="number" class="input target-input" id="override-vol-${week.week_index}" min="0" max="100" step="1" placeholder="${master.volume_pct ?? "-"}" value="${override.volume_pct ?? ""}" />
        </td>
        <td>${master.intensity_pct !== null ? `${master.intensity_pct}%` : "-"}</td>
        <td>
          <input type="number" class="input target-input" id="override-int-${week.week_index}" min="0" max="100" step="1" placeholder="${master.intensity_pct ?? "-"}" value="${override.intensity_pct ?? ""}" />
        </td>
      </tr>
    `;
  }).join("");
  setFormMessage("athlete-profile-message", "");
}

async function handleSaveAthleteProfile() {
  const season = getSelectedSeason();
  const athleteId = $("athlete-profile-select").value;
  if (!season || !athleteId) {
    setFormMessage("athlete-profile-message", "Pilih musim dan atlet terlebih dahulu.", "error");
    return;
  }

  let overrides = {};
  try {
    overrides = collectWeeklyOverridesFromDom();
  } catch (err) {
    setFormMessage("athlete-profile-message", err.message, "error");
    return;
  }

  const btn = $("btn-save-athlete-profile");
  setLoading(btn, true, "Menyimpan...");
  try {
    const saved = await upsertSeasonAthleteProfile({
      season_id: season.id,
      athlete_id: athleteId,
      focus_text: $("athlete-profile-focus").value.trim() || null,
      notes: $("athlete-profile-notes").value.trim() || null,
      weekly_overrides: overrides,
    });
    state.athleteProfiles = [
      ...(state.athleteProfiles || []).filter((row) => row.athlete_id !== athleteId),
      saved,
    ];
    renderAthleteProfileCard();
    renderProgramTab();
    setFormMessage("athlete-profile-message", "Profil individu atlet disimpan.", "success");
    toast("Fokus & beban individu disimpan.", "success");
  } catch (err) {
    console.error(err);
    const hint = /season_athlete_profiles|does not exist|schema cache/i.test(err?.message || "")
      ? " Jalankan supabase/training_program.sql di Supabase SQL Editor."
      : "";
    setFormMessage("athlete-profile-message", `Gagal menyimpan profil: ${safeErr(err)}${hint}`, "error");
  } finally {
    setLoading(btn, false);
  }
}

function renderPhasesTable() {
  const tbody = $("phases-tbody");
  if (!state.seasonPhases.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="table-empty">Belum ada fase. Klik "Generate Ulang Fase Bompa" atau "+ Tambah Fase".</td></tr>`;
    return;
  }

  tbody.innerHTML = state.seasonPhases.map((phase, idx) => {
    const start = parseDateOnly(phase.start_date);
    const end = parseDateOnly(phase.end_date);
    const days = start && end ? daysBetweenInclusive(start, end) : 0;
    const meta = phaseMeta(phase.phase_type);
    return `
      <tr>
        <td class="cell-strong">${phase.order_index || idx + 1}</td>
        <td>
          <span class="cell-strong"><span class="phase-dot ${phaseClass(phase.phase_type)}"></span>${escapeHtml(phase.name || meta.label)}</span>
          <span class="cell-sub">${escapeHtml(meta.label)}${phase.focus_text ? ` • ${escapeHtml(phase.focus_text)}` : ""}</span>
        </td>
        <td>${escapeHtml(formatDateShort(phase.start_date))}<span class="cell-sub">${escapeHtml(formatDateShort(phase.end_date))}</span></td>
        <td>${days ? `${days} hari<span class="cell-sub">${escapeHtml(formatWeeks(days))}</span>` : "-"}</td>
        <td>${escapeHtml(phase.volume_level || "-")}<span class="cell-sub">Intensitas: ${escapeHtml(phase.intensity_level || "-")}</span></td>
        <td>
          <div class="row-actions">
            <button type="button" class="btn btn-ghost btn-sm" data-action="edit-phase" data-id="${escapeHtml(phase.id)}">Edit</button>
            <button type="button" class="btn btn-danger btn-sm" data-action="delete-phase" data-id="${escapeHtml(phase.id)}">Hapus</button>
          </div>
        </td>
      </tr>
    `;
  }).join("");
}

function renderPhaseCheckpointSummary() {
  const wrap = $("phase-checkpoint-summary");
  if (!wrap) return;
  const season = getSelectedSeason();
  if (!season || !state.seasonPhases.length) {
    wrap.innerHTML = `<p class="muted">Belum ada fase untuk dievaluasi checkpoint-nya.</p>`;
    return;
  }

  const items = (state.planningItems || []).filter((it) => isDateInSeason(it.tanggal_tes, season));
  const sessionsByDate = new Map();
  items.forEach((it) => {
    const d = String(it.tanggal_tes || "").slice(0, 10);
    if (!d) return;
    if (!sessionsByDate.has(d)) sessionsByDate.set(d, new Set());
    sessionsByDate.get(d).add(it.session_id || it.id || d);
  });
  const sessionCountForRange = (start, end) => {
    let count = 0;
    sessionsByDate.forEach((set, d) => {
      const dt = parseDateOnly(d);
      if (dt && dt >= start && dt <= end) count += set.size;
    });
    return count;
  };
  const itemCountForRange = (start, end) => items.filter((it) => {
    const dt = parseDateOnly(it.tanggal_tes);
    return dt && dt >= start && dt <= end;
  }).length;

  const cards = state.seasonPhases.map((phase) => {
    const start = parseDateOnly(phase.start_date);
    const end = parseDateOnly(phase.end_date);
    if (!start || !end) return "";
    const planned = (state.seasonEvents || []).filter((ev) => {
      const d = parseDateOnly(ev.date);
      return ev.type === "tes" && d && d >= start && d <= end;
    });
    const plannedDone = planned.filter((ev) => eventResultCount(ev, state.planningItems) > 0).length;
    const actualSessions = sessionCountForRange(start, end);
    const actualItems = itemCountForRange(start, end);
    const status = !planned.length && actualSessions === 0
      ? { label: "Belum ada tes", cls: "neutral" }
      : (planned.length > 0 && plannedDone >= planned.length)
        ? { label: "Checkpoint terpenuhi", cls: "good" }
        : (actualSessions > 0 ? { label: "Ada data tes", cls: "warn" } : { label: "Perlu tes", cls: "bad" });
    const upcoming = planned
      .filter((ev) => eventResultCount(ev, state.planningItems) === 0)
      .sort((a, b) => String(a.date).localeCompare(String(b.date)))[0];
    return `
      <div class="phase-checkpoint-card">
        <div class="phase-checkpoint-head">
          <div>
            <div class="cell-strong">${escapeHtml(phase.name || phaseMeta(phase.phase_type).label)}</div>
            <div class="cell-sub">${escapeHtml(formatDateShort(phase.start_date))} - ${escapeHtml(formatDateShort(phase.end_date))}</div>
          </div>
          <span class="status-chip ${status.cls}">${escapeHtml(status.label)}</span>
        </div>
        <div class="phase-checkpoint-stats">
          <span><strong>${planned.length}</strong> agenda tes</span>
          <span><strong>${plannedDone}</strong> agenda terisi</span>
          <span><strong>${actualSessions}</strong> sesi aktual</span>
          <span><strong>${actualItems}</strong> item hasil</span>
        </div>
        <div class="cell-sub">${upcoming ? `Tes berikutnya: ${escapeHtml(formatDateShort(upcoming.date))} - ${escapeHtml(upcoming.title || "Tes")}` : (planned.length ? "Semua agenda tes fase ini sudah punya hasil." : "Belum ada agenda tes pada fase ini.")}</div>
      </div>`;
  }).join("");

  wrap.innerHTML = `<div class="phase-checkpoint-grid">${cards}</div>`;
}

function renderAthletesAssignment() {
  const season = getSelectedSeason();
  if (!season) return;
  const list = $("athletes-assign-list");
  const athletes = athletesForSport(season.cabang_olahraga);
  const assigned = assignedSeasonAthleteIds();

  $("season-athletes-summary").textContent = `${assigned.size} atlet aktif dari ${athletes.length} atlet ${season.cabang_olahraga}.`;

  if (!athletes.length) {
    list.innerHTML = `<div class="assign-empty">Belum ada atlet dengan cabang <strong>${escapeHtml(season.cabang_olahraga)}</strong>.<br>Tambahkan atlet terlebih dahulu di menu Data Atlet.</div>`;
    return;
  }

  list.innerHTML = athletes.map((athlete) => {
    const checked = assigned.has(athlete.id) ? "checked" : "";
    const gender = athlete.jenis_kelamin === "P" ? "Perempuan" : athlete.jenis_kelamin === "L" ? "Laki-laki" : "-";
    return `
      <label class="assign-item">
        <input type="checkbox" data-athlete-id="${escapeHtml(athlete.id)}" ${checked} />
        <span class="assign-name">${escapeHtml(athlete.nama)}</span>
        <span class="assign-meta">${escapeHtml(gender)}</span>
      </label>
    `;
  }).join("");
}

function renderTargetSelects() {
  const phaseSelect = $("template-phase");
  const currentPhase = phaseSelect.value;
  phaseSelect.innerHTML = `<option value="">Tanpa fase</option>` + state.seasonPhases.map((phase) => (
    `<option value="${escapeHtml(phase.id)}">${escapeHtml(phase.name || phaseMeta(phase.phase_type).label)}</option>`
  )).join("");
  phaseSelect.value = currentPhase;

  const testSelect = $("template-test");
  const currentTest = testSelect.value;
  if (!testSelect.dataset.ready) {
    testSelect.innerHTML = `<option value="">Pilih parameter tes...</option>` + TEST_CATEGORIES.map((category) => `
      <optgroup label="${escapeHtml(category.label)}">
        ${category.options.map((option) => `<option value="${escapeHtml(option.testKey)}">${escapeHtml(option.label)}</option>`).join("")}
      </optgroup>
    `).join("");
    testSelect.dataset.ready = "1";
  }
  testSelect.value = currentTest;

  const athleteSelect = $("athlete-target-select");
  const activeRows = state.seasonAthletes.filter((row) => row.is_active !== false);
  athleteSelect.innerHTML = activeRows.length
    ? activeRows.map((row) => {
      const athlete = getAthleteById(row.athlete_id);
      return `<option value="${escapeHtml(row.athlete_id)}">${escapeHtml(athlete?.nama || row.athletes?.nama || "Atlet")}</option>`;
    }).join("")
    : `<option value="">Belum ada atlet</option>`;
  if (state.selectedTargetAthleteId && activeRows.some((row) => row.athlete_id === state.selectedTargetAthleteId)) {
    athleteSelect.value = state.selectedTargetAthleteId;
  } else {
    state.selectedTargetAthleteId = activeRows[0]?.athlete_id || "";
    athleteSelect.value = state.selectedTargetAthleteId;
  }
}

function phaseOptionsHtml(selectedId, includeBlank = true) {
  const blank = includeBlank ? `<option value="">-</option>` : "";
  return blank + state.seasonPhases.map((phase) => (
    `<option value="${escapeHtml(phase.id)}" ${phase.id === selectedId ? "selected" : ""}>${escapeHtml(phase.name || phaseMeta(phase.phase_type).label)}</option>`
  )).join("");
}

function renderKpiView() {
  const view = state.planningKpiView;
  $$(".segmented-btn[data-kpi-view]").forEach((btn) => btn.classList.toggle("active", btn.dataset.kpiView === view));
  show($("kpi-template-view"), view === "template");
  show($("kpi-athlete-view"), view === "athlete");
  show($("kpi-team-view"), view === "team");
  renderTemplateTable();
  renderAthleteTargets();
  renderTeamTargets();
}

function renderTemplateTable() {
  const tbody = $("template-tbody");
  if (!state.seasonTemplates.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="table-empty">Belum ada target template. Tambahkan parameter dan nilai target di bawah.</td></tr>`;
    return;
  }

  tbody.innerHTML = state.seasonTemplates.map((target) => {
    const phase = state.seasonPhases.find((row) => row.id === target.target_phase_id);
    const priority = target.priority || "Sedang";
    const priorityBadge = priority === "Tinggi" ? "badge-red" : priority === "Rendah" ? "badge-gray" : "badge-blue";
    const directionLabel = target.arah === "lower_better" ? "Makin kecil makin baik" : "Makin besar makin baik";
    return `
      <tr>
        <td>
          <span class="cell-strong">${escapeHtml(target.nama_tes)}</span>
          <span class="cell-sub">${escapeHtml(testMetaByKey(target.test_key)?.categoryLabel || "")}</span>
        </td>
        <td>${escapeHtml(directionLabel)}<span class="cell-sub">${escapeHtml(target.satuan || "-")}</span></td>
        <td><span class="cell-strong">${escapeHtml(formatMetricValue(target.target_value, target.satuan))}</span></td>
        <td>${escapeHtml(phase?.name || "-")}<span class="cell-sub">${target.target_date ? escapeHtml(formatDateShort(target.target_date)) : "Tanpa deadline"}</span></td>
        <td><span class="badge ${priorityBadge}">${escapeHtml(priority)}</span></td>
        <td>
          <div class="row-actions">
            <button type="button" class="btn btn-ghost btn-sm" data-action="edit-template" data-id="${escapeHtml(target.id)}">Edit</button>
            <button type="button" class="btn btn-danger btn-sm" data-action="delete-template" data-id="${escapeHtml(target.id)}">Hapus</button>
          </div>
        </td>
      </tr>
    `;
  }).join("");
}

function renderAthleteTargets() {
  const tbody = $("athlete-targets-tbody");
  const athleteId = state.selectedTargetAthleteId;
  const targets = state.seasonTargets.filter((target) => target.athlete_id === athleteId);

  if (!athleteId) {
    tbody.innerHTML = `<tr><td colspan="8" class="table-empty">Pilih atlet terlebih dahulu di panel Atlet Musim Ini.</td></tr>`;
    return;
  }
  if (!targets.length) {
    tbody.innerHTML = `<tr><td colspan="8" class="table-empty">Belum ada target untuk atlet ini. Klik "Tarik Template ke Atlet Ini" atau tambahkan template cabor.</td></tr>`;
    return;
  }

  tbody.innerHTML = targets.map((target) => {
    const info = getSeasonTestInfo(target.athlete_id, target.test_key);
    const actualValue = toNumber(info.latest?.nilai);
    const storedBaseline = target.baseline_value !== null && target.baseline_value !== undefined ? toNumber(target.baseline_value) : null;
    const computedBaseline = toNumber(info.earliest?.nilai);
    const baseline = storedBaseline !== null ? storedBaseline : computedBaseline;
    const pct = targetAchievementPct(actualValue, target.target_value, target.arah);
    const status = targetStatus(actualValue, target.target_value, target.arah);
    const unit = target.satuan || "";
    const baselineSub = storedBaseline !== null
      ? "Manual"
      : info.earliest
        ? `Tes ${formatDateShort(info.earliest.tanggal_tes)}`
        : "Belum ada tes";
    const actualSub = info.latest
      ? formatDateShort(info.latest.tanggal_tes)
      : "Belum ada tes musim ini";

    return `
      <tr data-target-id="${escapeHtml(target.id)}">
        <td>
          <span class="cell-strong">${escapeHtml(target.nama_tes)}</span>
          <span class="cell-sub">${escapeHtml(target.arah === "lower_better" ? "Makin kecil makin baik" : "Makin besar makin baik")}${unit ? ` • ${escapeHtml(unit)}` : ""}</span>
        </td>
        <td>
          <input type="number" class="input target-input" step="0.01" data-field="baseline" value="${baseline !== null ? baseline : ""}" placeholder="-" />
          <span class="cell-sub">${escapeHtml(baselineSub)}</span>
        </td>
        <td>
          <input type="number" class="input target-input" step="0.01" data-field="target" value="${target.target_value ?? ""}" />
        </td>
        <td>
          <select class="input phase-select" data-field="phase">${phaseOptionsHtml(target.target_phase_id)}</select>
        </td>
        <td>
          ${actualValue !== null ? `<span class="cell-strong">${escapeHtml(formatMetricValue(actualValue, unit))}</span>` : `<span class="muted">-</span>`}
          <span class="cell-sub">${escapeHtml(actualSub)}</span>
        </td>
        <td>${pct !== null ? `<span class="cell-strong">${escapeHtml(formatNumber(pct, 0))}%</span>` : `<span class="muted">-</span>`}</td>
        <td><span class="badge ${status.badge}">${escapeHtml(status.label)}</span></td>
        <td>
          <div class="row-actions">
            <button type="button" class="btn btn-ghost btn-sm" data-action="save-athlete-target">Simpan</button>
            <button type="button" class="btn btn-danger btn-sm" data-action="delete-athlete-target">Hapus</button>
          </div>
        </td>
      </tr>
    `;
  }).join("");
}

function renderTeamTargets() {
  const tbody = $("team-targets-tbody");
  const activeIds = assignedSeasonAthleteIds();
  const visibleTargets = state.seasonTargets.filter((target) => activeIds.has(target.athlete_id));
  if (!visibleTargets.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="table-empty">Belum ada target atlet. Terapkan template cabor terlebih dahulu.</td></tr>`;
    return;
  }

  const groups = new Map();
  for (const target of visibleTargets) {
    if (!groups.has(target.test_key)) {
      groups.set(target.test_key, { name: target.nama_tes, unit: target.satuan, direction: target.arah, targets: [] });
    }
    groups.get(target.test_key).targets.push(target);
  }

  const rows = Array.from(groups.values()).map((group) => {
    let withActual = 0;
    let achieved = 0;
    let pctSum = 0;
    for (const target of group.targets) {
      const info = getSeasonTestInfo(target.athlete_id, target.test_key);
      if (!info.latest) continue;
      withActual += 1;
      if (targetIsMet(info.latest.nilai, target.target_value, target.arah)) achieved += 1;
      const pct = targetAchievementPct(info.latest.nilai, target.target_value, target.arah);
      if (pct !== null && Number.isFinite(pct)) pctSum += pct;
    }
    const average = withActual ? pctSum / withActual : null;
    let status = { label: "Belum ada data", badge: "badge-gray" };
    if (average !== null) {
      if (average >= 100) status = { label: "Tercapai", badge: "badge-green" };
      else if (average >= 95) status = { label: "Mendekati", badge: "badge-blue" };
      else status = { label: "Belum tercapai", badge: "badge-red" };
    }
    return { ...group, withActual, achieved, average, status };
  }).sort((a, b) => a.name.localeCompare(b.name, "id"));

  tbody.innerHTML = rows.map((row) => `
    <tr>
      <td>
        <span class="cell-strong">${escapeHtml(row.name)}</span>
        <span class="cell-sub">${escapeHtml(row.direction === "lower_better" ? "Makin kecil makin baik" : "Makin besar makin baik")}${row.unit ? ` • ${escapeHtml(row.unit)}` : ""}</span>
      </td>
      <td>${row.targets.length} atlet</td>
      <td>${row.withActual}/${row.targets.length}</td>
      <td>${row.achieved}/${row.withActual || row.targets.length}</td>
      <td>${row.average !== null ? `${escapeHtml(formatNumber(row.average, 0))}%` : `<span class="muted">-</span>`}</td>
      <td><span class="badge ${row.status.badge}">${escapeHtml(row.status.label)}</span></td>
    </tr>
  `).join("");
}

function resetSeasonForm() {
  $("season-id").value = "";
  $("season-name").value = "";
  $("season-sport").value = state.selectedPlanningSport || "";
  $("season-start").value = fmtDateInput(new Date());
  $("season-end").value = fmtDateInput(addDaysToDate(startOfToday(), 364));
  $("season-competition-name").value = "";
  $("season-competition-date").value = "";
  $("season-notes").value = "";
  $("season-editor-title").textContent = "Buat Musim";
  show($("btn-delete-season"), false);
  setFormMessage("season-form-message", "");
}

function openSeasonForm(season = null) {
  show($("season-editor-card"), true);
  if (season) {
    $("season-editor-title").textContent = "Edit Musim";
    $("season-id").value = season.id;
    $("season-name").value = season.nama_musim || "";
    $("season-sport").value = season.cabang_olahraga || "";
    $("season-start").value = season.start_date || "";
    $("season-end").value = season.end_date || "";
    $("season-competition-name").value = season.competition_name || "";
    $("season-competition-date").value = season.competition_date || "";
    $("season-notes").value = season.notes || "";
    show($("btn-delete-season"), true);
    setFormMessage("season-form-message", "");
  } else {
    resetSeasonForm();
  }
  $("season-editor-card").scrollIntoView({ behavior: "smooth", block: "start" });
  $("season-name").focus();
}

function closeSeasonForm() {
  show($("season-editor-card"), false);
  resetSeasonForm();
}

async function handleSaveSeason(e) {
  e.preventDefault();
  const id = $("season-id").value || null;
  const payload = {
    nama_musim: $("season-name").value.trim(),
    cabang_olahraga: $("season-sport").value.trim(),
    start_date: $("season-start").value,
    end_date: $("season-end").value,
    competition_name: $("season-competition-name").value.trim() || null,
    competition_date: $("season-competition-date").value || null,
    notes: $("season-notes").value.trim() || null,
    model_periodisasi: "bompa_monocycle",
  };

  if (!payload.nama_musim || !payload.cabang_olahraga || !payload.start_date || !payload.end_date) {
    setFormMessage("season-form-message", "Nama musim, cabang olahraga, tanggal mulai, dan tanggal selesai wajib diisi.", "error");
    return;
  }
  if (payload.end_date < payload.start_date) {
    setFormMessage("season-form-message", "Tanggal selesai tidak boleh lebih awal dari tanggal mulai.", "error");
    return;
  }
  if (payload.competition_date && (payload.competition_date < payload.start_date || payload.competition_date > payload.end_date)) {
    setFormMessage("season-form-message", "Tanggal kompetisi harus berada di dalam periode musim.", "error");
    return;
  }

  const original = id ? state.seasons.find((season) => season.id === id) : null;
  if (original && normalizeKey(original.cabang_olahraga) !== normalizeKey(payload.cabang_olahraga)) {
    const assignedCount = state.seasonAthletes.filter((row) => row.is_active !== false).length;
    if (assignedCount && !confirmAction(`Cabang olahraga diubah dari "${original.cabang_olahraga}" ke "${payload.cabang_olahraga}".\n\n${assignedCount} atlet yang sudah ditugaskan tidak otomatis dipindahkan dan akan tampil sebagai tidak terpilih saat atlet disimpan. Lanjut?`)) {
      return;
    }
  }

  const btn = $("btn-save-season");
  setLoading(btn, true, "Menyimpan...");
  try {
    let saved;
    if (id) {
      saved = await updateSportSeason(id, payload);
      if (original) {
        const datesChanged = original.start_date !== payload.start_date
          || original.end_date !== payload.end_date
          || (original.competition_date || null) !== (payload.competition_date || null);
        if (datesChanged && state.seasonPhases.length) {
          const regenerate = confirmAction("Periode musim berubah. Generate ulang fase Bompa default agar timeline mengikuti periode baru?\n\nPilih Batal untuk mempertahankan fase yang ada.");
          if (regenerate) await replaceSeasonPhases(saved.id, buildDefaultBompaPhases(saved));
        }
      }
    } else {
      saved = await createSportSeason(payload);
      await replaceSeasonPhases(saved.id, buildDefaultBompaPhases(saved));
    }
    state.selectedPlanningSport = saved.cabang_olahraga;
    state.selectedSeasonId = saved.id;
    closeSeasonForm();
    await refreshPlanning();
    setGlobalMessage(id ? "Musim berhasil diperbarui." : "Musim berhasil dibuat. Fase Bompa default sudah disiapkan.", "success");
    toast(id ? "Musim diperbarui." : "Musim baru dibuat.", "success");
  } catch (err) {
    console.error(err);
    setFormMessage("season-form-message", `Gagal menyimpan musim: ${safeErr(err)}`, "error");
  } finally {
    setLoading(btn, false);
  }
}

async function handleDeleteSeason() {
  const season = getSelectedSeason();
  if (!season) return;
  if (!confirmAction(`Hapus musim "${season.nama_musim}"? Semua fase dan target pada musim ini akan ikut terhapus.`)) return;
  try {
    await deleteSportSeason(season.id);
    closeSeasonForm();
    state.selectedSeasonId = "";
    await refreshPlanning();
    setGlobalMessage("Musim dihapus.", "success");
  } catch (err) {
    setFormMessage("season-form-message", `Gagal menghapus musim: ${safeErr(err)}`, "error");
  }
}

async function handleDuplicateSeason() {
  const season = getSelectedSeason();
  if (!season) return;
  const defaultStart = shiftDateStr(season.start_date, 7) || season.start_date;
  const defaultEnd = shiftDateStr(season.end_date, 7) || season.end_date;
  const name = prompt("Nama musim duplikat:", `${season.nama_musim} (Copy)`);
  if (name === null) return;
  const startDate = prompt("Tanggal mulai musim duplikat (YYYY-MM-DD):", defaultStart);
  if (startDate === null) return;
  const endDate = prompt("Tanggal selesai musim duplikat (YYYY-MM-DD):", defaultEnd);
  if (endDate === null) return;
  const start = parseDateOnly(startDate);
  const end = parseDateOnly(endDate);
  if (!String(name).trim() || !start || !end) {
    setGlobalMessage("Duplikasi dibatalkan: nama/tanggal tidak valid.", "error");
    return;
  }
  if (end < start) {
    setGlobalMessage("Tanggal selesai duplikat tidak boleh lebih awal dari tanggal mulai.", "error");
    return;
  }
  const copyAthletes = confirmAction("Sertakan atlet musim + profil/fokus individu?");
  const copyTraining = copyAthletes && confirmAction("Sertakan juga sesi Program Latihan ke tanggal baru? (OK = ya, Batal = tidak)");
  const sourceStart = parseDateOnly(season.start_date);
  const delta = Math.round((start.getTime() - sourceStart.getTime()) / 86400000);
  const weekCount = buildSeasonWeeks({ start_date: fmtDateInput(start), end_date: fmtDateInput(end) }, []).length;
  const clonedEvents = remapSeasonEventsForClone(state.seasonEvents || [], sourceStart, start, end);
  const clonedBlocks = remapBiomotorBlocksForClone(state.biomotorBlocks, weekCount);
  try {
    setGlobalMessage("Menduplikasi musim...", "info");
    const newSeason = await createSportSeason({
      nama_musim: String(name).trim(),
      cabang_olahraga: season.cabang_olahraga,
      start_date: fmtDateInput(start),
      end_date: fmtDateInput(end),
      competition_name: season.competition_name || null,
      competition_date: shiftDateStr(season.competition_date, delta) || null,
      notes: season.notes || null,
      model_periodisasi: season.model_periodisasi || "bompa_monocycle",
      biomotor_blocks: state.biomotorIsCustom ? clonedBlocks : (season.biomotor_blocks ?? null),
      season_events: clonedEvents,
    });

    const phaseRows = (state.seasonPhases || []).map((p, idx) => ({
      season_id: newSeason.id, phase_type: p.phase_type, name: p.name, order_index: p.order_index ?? idx + 1,
      start_date: shiftDateStr(p.start_date, delta) || p.start_date, end_date: shiftDateStr(p.end_date, delta) || p.end_date,
      volume_level: p.volume_level || null, intensity_level: p.intensity_level || null,
      focus_text: p.focus_text || null, mesocycle_label: p.mesocycle_label || null, notes: p.notes || null,
    })).filter((p) => p.start_date && p.end_date && p.start_date >= fmtDateInput(start) && p.end_date <= fmtDateInput(end));
    const createdPhases = await createSeasonPhasesBulk(phaseRows);
    const phaseIdMap = new Map();
    (state.seasonPhases || []).forEach((p, idx) => { if (createdPhases[idx]) phaseIdMap.set(p.id, createdPhases[idx].id); });

    const templateRows = (state.seasonTemplates || []).map((t) => ({
      season_id: newSeason.id, test_key: t.test_key, nama_tes: t.nama_tes, kategori: t.kategori || null,
      satuan: t.satuan || null, arah: t.arah, default_target: t.default_target ?? null, priority: t.priority || null, notes: t.notes || null,
    }));
    const createdTemplates = await createSeasonTargetTemplatesBulk(templateRows);
    const templateIdMap = new Map();
    (state.seasonTemplates || []).forEach((t, idx) => { if (createdTemplates[idx]) templateIdMap.set(t.id, createdTemplates[idx].id); });

    if (copyAthletes) {
      const athleteIds = assignedSeasonAthleteIdsList();
      if (athleteIds.length) await setSeasonAthletes(newSeason.id, athleteIds);
      const profileRows = (state.athleteProfiles || []).filter((p) => athleteIds.includes(p.athlete_id)).map((p) => ({
        season_id: newSeason.id, athlete_id: p.athlete_id, focus_text: p.focus_text || null, notes: p.notes || null, weekly_overrides: p.weekly_overrides || {},
      }));
      if (profileRows.length) await createSeasonAthleteProfilesBulk(profileRows);

      const targetRows = (state.seasonTargets || []).filter((t) => athleteIds.includes(t.athlete_id)).map((t) => ({
        season_id: newSeason.id, athlete_id: t.athlete_id, template_id: templateIdMap.get(t.template_id) || null,
        test_key: t.test_key, nama_tes: t.nama_tes, satuan: t.satuan || null, arah: t.arah,
        baseline_value: t.baseline_value ?? null, baseline_source: t.baseline_source || null, baseline_date: null,
        target_value: t.target_value, target_phase_id: phaseIdMap.get(t.target_phase_id) || null, target_date: null,
        actual_mode: t.actual_mode || "latest", notes: t.notes || null,
      }));
      if (targetRows.length) await createSeasonAthleteTargetsBulk(targetRows);

      if (copyTraining && state.trainingAvailable) {
        const weeks = buildSeasonWeeks({ start_date: fmtDateInput(start), end_date: fmtDateInput(end) }, createdPhases);
        const sessionRows = (state.trainingSessions || []).map((s) => {
          const shifted = shiftDateStr(s.session_date, delta);
          const sd = parseDateOnly(shifted);
          if (!sd || sd < start || sd > end) return null;
          const week = findWeekForDate(weeks, shifted);
          return {
            season_id: newSeason.id,
            athlete_id: (s.athlete_id && athleteIds.includes(s.athlete_id)) ? s.athlete_id : null,
            phase_id: phaseIdMap.get(s.phase_id) || null,
            week_index: week?.week_index || null,
            session_date: shifted,
            start_time: s.start_time || null,
            duration_min: s.duration_min ?? null,
            rpe: s.rpe ?? null,
            training_load: s.training_load ?? ((Number.isFinite(Number(s.duration_min)) && Number.isFinite(Number(s.rpe))) ? Number(s.duration_min) * Number(s.rpe) : null),
            session_type: s.session_type || "latihan",
            title: s.title || "Sesi Latihan",
            focus: s.focus || null,
            volume_pct: s.volume_pct ?? null,
            intensity_pct: s.intensity_pct ?? null,
            location: s.location || null,
            notes: s.notes || null,
            status: s.status || "planned",
          };
        }).filter(Boolean);
        if (sessionRows.length) await createTrainingSessionsBulk(sessionRows);
      }
    }

    await refreshPlanning();
    state.selectedPlanningSport = newSeason.cabang_olahraga || state.selectedPlanningSport;
    state.selectedSeasonId = newSeason.id;
    renderPlanningSeasonOptions();
    const seasonSelect = $("planning-season");
    if (seasonSelect) seasonSelect.value = newSeason.id;
    await loadSelectedSeasonData();
    setGlobalMessage(`Musim "${newSeason.nama_musim}" berhasil diduplikasi. Data tes/hasil tidak disalin.`, "success");
  } catch (err) {
    console.error(err);
    setGlobalMessage(`Gagal menduplikasi musim: ${safeErr(err)}`, "error");
  }
}

async function handleGeneratePhases() {
  const season = getSelectedSeason();
  if (!season) return;
  if (state.seasonPhases.length) {
    if (!confirmAction("Generate ulang fase akan menghapus fase saat ini dan menggantinya dengan fase Bompa default. Referensi fase pada target akan menjadi kosong. Lanjut?")) return;
  }
  try {
    const phases = buildDefaultBompaPhases(season);
    if (!phases.length) {
      setGlobalMessage("Periode musim terlalu pendek untuk membuat fase default.", "error");
      return;
    }
    await replaceSeasonPhases(season.id, phases);
    await loadSelectedSeasonData();
    setGlobalMessage("Fase Bompa default berhasil dibuat.", "success");
    toast("Fase Bompa diperbarui.", "success");
  } catch (err) {
    console.error(err);
    setGlobalMessage(`Gagal membuat fase: ${safeErr(err)}`, "error");
  }
}

function resetPhaseForm() {
  $("phase-id").value = "";
  $("phase-type").value = "general_prep";
  $("phase-name").value = "";
  $("phase-order").value = "";
  $("phase-start").value = "";
  $("phase-end").value = "";
  $("phase-volume").value = "";
  $("phase-intensity").value = "";
  $("phase-focus").value = "";
  $("phase-mesocycle").value = "";
  $("phase-notes").value = "";
  $("phase-form-title").textContent = "Tambah Fase";
  setFormMessage("phase-form-message", "");
}

function openPhaseForm(phase = null) {
  show($("phase-form"), true);
  if (phase) {
    $("phase-form-title").textContent = "Edit Fase";
    $("phase-id").value = phase.id;
    $("phase-type").value = phase.phase_type || "general_prep";
    $("phase-name").value = phase.name || "";
    $("phase-order").value = phase.order_index || "";
    $("phase-start").value = phase.start_date || "";
    $("phase-end").value = phase.end_date || "";
    $("phase-volume").value = phase.volume_level || "";
    $("phase-intensity").value = phase.intensity_level || "";
    $("phase-focus").value = phase.focus_text || "";
    $("phase-mesocycle").value = phase.mesocycle_label || "";
    $("phase-notes").value = phase.notes || "";
    setFormMessage("phase-form-message", "");
  } else {
    resetPhaseForm();
    const lastPhase = state.seasonPhases[state.seasonPhases.length - 1];
    const meta = phaseMeta("general_prep");
    $("phase-name").value = meta.label;
    $("phase-volume").value = meta.volume;
    $("phase-intensity").value = meta.intensity;
    $("phase-order").value = state.seasonPhases.length + 1;

    // Default tanggal harus tetap berada di dalam rentang musim. Jika fase
    // terakhir sudah menyentuh akhir musim, tawarkan minggu terakhir musim
    // (bukan tanggal di luar musim yang akan ditolak saat disimpan).
    const season = getSelectedSeason();
    const seasonStart = parseDateOnly(season?.start_date);
    const seasonEnd = parseDateOnly(season?.end_date);
    let phaseStart = lastPhase?.end_date
      ? addDaysToDate(parseDateOnly(lastPhase.end_date), 1)
      : seasonStart;
    if (seasonStart && phaseStart && phaseStart < seasonStart) phaseStart = seasonStart;
    if (seasonEnd && phaseStart && phaseStart > seasonEnd) {
      phaseStart = addDaysToDate(seasonEnd, -6);
      if (seasonStart && phaseStart < seasonStart) phaseStart = seasonStart;
    }
    if (phaseStart) {
      const weekEnd = addDaysToDate(phaseStart, 6);
      $("phase-start").value = fmtDateInput(phaseStart);
      $("phase-end").value = fmtDateInput(seasonEnd && weekEnd > seasonEnd ? seasonEnd : weekEnd);
    }
  }
  $("phase-form").scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function handleSavePhase(e) {
  e.preventDefault();
  const season = getSelectedSeason();
  if (!season) return;
  const id = $("phase-id").value || null;
  const type = $("phase-type").value;
  const meta = phaseMeta(type);
  const payload = {
    season_id: season.id,
    phase_type: type,
    name: $("phase-name").value.trim() || meta.label,
    order_index: Number($("phase-order").value) || state.seasonPhases.length + 1,
    start_date: $("phase-start").value || null,
    end_date: $("phase-end").value || null,
    focus_text: $("phase-focus").value.trim() || null,
    volume_level: $("phase-volume").value || null,
    intensity_level: $("phase-intensity").value || null,
    mesocycle_label: $("phase-mesocycle").value.trim() || null,
    notes: $("phase-notes").value.trim() || null,
  };
  if (id) payload.id = id;

  if (payload.start_date && payload.end_date && payload.end_date < payload.start_date) {
    setFormMessage("phase-form-message", "Tanggal selesai fase tidak boleh lebih awal dari tanggal mulai.", "error");
    return;
  }
  if ((payload.start_date && !payload.end_date) || (!payload.start_date && payload.end_date)) {
    setFormMessage("phase-form-message", "Isi tanggal mulai dan tanggal selesai fase sekaligus.", "error");
    return;
  }
  const { start: seasonStart, end: seasonEnd } = getSeasonStartEnd(season);
  const newPhaseStart = parseDateOnly(payload.start_date);
  const newPhaseEnd = parseDateOnly(payload.end_date);
  if (seasonStart && newPhaseStart && newPhaseStart < seasonStart) {
    setFormMessage("phase-form-message", `Tanggal mulai fase tidak boleh sebelum awal musim (${formatDateShort(season.start_date)}).`, "error");
    return;
  }
  if (seasonEnd && newPhaseEnd && newPhaseEnd > seasonEnd) {
    setFormMessage("phase-form-message", `Tanggal selesai fase tidak boleh melewati akhir musim (${formatDateShort(season.end_date)}).`, "error");
    return;
  }

  const btn = $("btn-save-phase");
  setLoading(btn, true, "Menyimpan...");
  try {
    await saveSeasonPhase(payload);
    await loadSelectedSeasonData();
    show($("phase-form"), false);
    resetPhaseForm();
    setGlobalMessage(id ? "Fase diperbarui." : "Fase ditambahkan.", "success");
  } catch (err) {
    console.error(err);
    setFormMessage("phase-form-message", `Gagal menyimpan fase: ${safeErr(err)}`, "error");
  } finally {
    setLoading(btn, false);
  }
}

async function handleDeletePhase(phaseId) {
  const phase = state.seasonPhases.find((row) => row.id === phaseId);
  if (!phase) return;
  if (!confirmAction(`Hapus fase "${phase.name}"?`)) return;
  try {
    await deleteSeasonPhase(phaseId);
    await loadSelectedSeasonData();
    setGlobalMessage("Fase dihapus.", "success");
  } catch (err) {
    setGlobalMessage(`Gagal menghapus fase: ${safeErr(err)}`, "error");
  }
}

/* ==========================================================
   PERIODISASI LATIHAN (SEASON WEEKS)
   ========================================================== */
function resetWeekForm() {
  state.editingWeekIndex = null;
  $("week-index").value = "";
  $("week-phase").value = "";
  $("week-periode").value = "";
  $("week-mesocycle").value = "";
  $("week-focus").value = "";
  $("week-volume").value = "";
  $("week-intensity").value = "";
  $("week-notes").value = "";
  $("week-form-title").textContent = "Edit Minggu";
  $("week-form-range").textContent = "Ubah beban dan fokus minggu ini. Perubahan disimpan sebagai nilai kustom.";
  setFormMessage("week-form-message", "");
}

function openWeekForm(week) {
  if (!week) return;
  const drawer = $("week-drawer");
  if (!drawer) return;
  state.editingWeekIndex = week.week_index;
  drawer.hidden = false;
  drawer.setAttribute("aria-hidden", "false");
  document.body.classList.add("has-drawer");
  requestAnimationFrame(() => drawer.classList.add("open"));
  $("week-form-title").textContent = `Minggu ${week.week_index}`;
  $("week-form-range").textContent = `${formatDateCompact(week.start_date)} - ${formatDateCompact(week.end_date)} • ${week.periode || "-"}`;
  $("week-index").value = String(week.week_index);
  $("week-phase").value = week.phase_name || "-";
  $("week-periode").value = week.periode || "-";
  $("week-mesocycle").value = week.mesocycle_label || "";
  $("week-focus").value = week.focus_text || "";
  $("week-volume").value = week.volume_pct ?? "";
  $("week-intensity").value = week.intensity_pct ?? "";
  $("week-notes").value = week.notes || "";
  setFormMessage("week-form-message", "");
}

function closeWeekDrawer() {
  const drawer = $("week-drawer");
  if (!drawer || drawer.hidden) return;
  drawer.classList.remove("open");
  drawer.setAttribute("aria-hidden", "true");
  document.body.classList.remove("has-drawer");
  const finish = () => {
    drawer.hidden = true;
    resetWeekForm();
  };
  setTimeout(finish, 200);
}

function applyWeekDefaults() {
  const week = state.seasonWeeks.find((row) => row.week_index === state.editingWeekIndex);
  if (!week) return;
  $("week-mesocycle").value = week.default_mesocycle || "";
  $("week-focus").value = week.default_focus || "";
  $("week-volume").value = week.default_volume ?? "";
  $("week-intensity").value = week.default_intensity ?? "";
  setFormMessage("week-form-message", "Nilai default dari fase dimuat. Klik Simpan Minggu untuk menerapkan.", "info");
}

async function handleSyncWeeks() {
  const season = getSelectedSeason();
  if (!season) return;
  if (!state.seasonPhases.length) {
    setGlobalMessage("Buat fase Bompa terlebih dahulu sebelum membuat rencana mingguan.", "error");
    return;
  }
  const btn = $("btn-sync-weeks");
  setLoading(btn, true, "Menyinkronkan...");
  try {
    const rows = buildSeasonWeeks({ season, phases: state.seasonPhases, existing: state.seasonWeeks });
    if (!rows.length) {
      setGlobalMessage("Periode musim tidak valid untuk dipecah menjadi minggu.", "error");
      return;
    }
    await syncSeasonWeeks(season.id, rows);
    await loadSelectedSeasonData();
    setGlobalMessage(`${rows.length} minggu berhasil disinkronkan dengan fase Bompa.`, "success");
    toast("Periodisasi latihan diperbarui.", "success");
  } catch (err) {
    console.error(err);
    const hint = /relation .*season_weeks|does not exist|schema cache/i.test(err?.message || "")
      ? " Jalankan supabase/annual_plan.sql di Supabase SQL Editor."
      : "";
    setGlobalMessage(`Gagal menyinkronkan minggu: ${safeErr(err)}${hint}`, "error");
  } finally {
    setLoading(btn, false);
  }
}

async function handleSaveWeek(e) {
  e.preventDefault();
  const season = getSelectedSeason();
  if (!season) return;
  const weekIndex = Number($("week-index").value);
  const week = state.seasonWeeks.find((row) => row.week_index === weekIndex);
  if (!week) {
    setFormMessage("week-form-message", "Minggu tidak ditemukan. Muat ulang perencanaan.", "error");
    return;
  }

  const volume = Number($("week-volume").value);
  const intensity = Number($("week-intensity").value);
  if (!Number.isFinite(volume) || volume < 0 || volume > 100) {
    setFormMessage("week-form-message", "Volume harus berupa angka 0-100.", "error");
    return;
  }
  if (!Number.isFinite(intensity) || intensity < 0 || intensity > 100) {
    setFormMessage("week-form-message", "Intensitas harus berupa angka 0-100.", "error");
    return;
  }

  const payload = {
    mesocycle_label: $("week-mesocycle").value.trim() || null,
    focus_text: $("week-focus").value.trim() || null,
    volume_pct: Math.round(volume),
    intensity_pct: Math.round(intensity),
    notes: $("week-notes").value.trim() || null,
  };

  const btn = $("btn-save-week");
  setLoading(btn, true, "Menyimpan...");
  try {
    if (week.id) {
      await updateSeasonWeek(week.id, payload);
    } else {
      const rows = state.seasonWeeks.map((row) => (
        row.week_index === weekIndex ? { ...row, ...payload, is_customized: true } : row
      ));
      await syncSeasonWeeks(season.id, rows);
    }
    await loadSelectedSeasonData();
    closeWeekDrawer();
    setGlobalMessage(`Minggu ${weekIndex} diperbarui.`, "success");
  } catch (err) {
    console.error(err);
    setFormMessage("week-form-message", `Gagal menyimpan minggu: ${safeErr(err)}`, "error");
  } finally {
    setLoading(btn, false);
  }
}

async function handleSaveSeasonAthletes() {
  const season = getSelectedSeason();
  if (!season) return;
  const before = assignedSeasonAthleteIds();
  const ids = $$("#athletes-assign-list input[type='checkbox']:checked").map((input) => input.dataset.athleteId);
  const removed = [...before].filter((id) => !ids.includes(id));
  if (removed.length) {
    const names = removed.map((id) => getAthleteName(id)).join(", ");
    if (!confirmAction(`Lepas ${removed.length} atlet dari musim ini?\n\nTarget KPI milik ${names} pada musim ini akan dihapus.`)) return;
  }

  const btn = $("btn-save-season-athletes");
  setLoading(btn, true, "Menyimpan...");
  try {
    await setSeasonAthletes(season.id, ids);
    if (removed.length) await deleteSeasonAthleteTargetsForAthletes(season.id, removed);
    state.seasonAthletes = await listSeasonAthletes(season.id);
    const added = ids.filter((id) => !before.has(id));
    let copied = 0;
    if (added.length && state.seasonTemplates.length) {
      copied = await applyTemplatesToAthletes(added, { silent: true });
    } else {
      state.seasonTargets = await listSeasonAthleteTargets(season.id);
    }
    if (state.selectedTargetAthleteId && !ids.includes(state.selectedTargetAthleteId)) {
      state.selectedTargetAthleteId = ids[0] || "";
    }
    renderPlanning();
    const messageParts = ["Atlet dalam musim berhasil disimpan."];
    if (copied > 0) messageParts.push(`${copied} target template disalin ke atlet baru.`);
    if (removed.length) messageParts.push(`${removed.length} atlet dilepas beserta targetnya.`);
    setFormMessage("athletes-assign-message", messageParts.join(" "), "success");
    toast("Atlet musim diperbarui.", "success");
  } catch (err) {
    console.error(err);
    setFormMessage("athletes-assign-message", `Gagal menyimpan atlet: ${safeErr(err)}`, "error");
  } finally {
    setLoading(btn, false);
  }
}

function resetTemplateForm() {
  $("template-id").value = "";
  $("template-form-title").textContent = "Tambah Target Cabor";
  $("template-test").value = "";
  $("template-target").value = "";
  $("template-phase").value = "";
  $("template-date").value = "";
  $("template-priority").value = "Sedang";
  $("template-notes").value = "";
  $("template-unit-hint").textContent = "Satuan mengikuti parameter tes.";
  setFormMessage("template-form-message", "");
}

function fillTemplateForm(target) {
  const meta = testMetaByKey(target.test_key);
  $("template-id").value = target.id;
  $("template-form-title").textContent = "Edit Target Cabor";
  $("template-test").value = target.test_key;
  $("template-target").value = target.target_value ?? "";
  $("template-phase").value = target.target_phase_id || "";
  $("template-date").value = target.target_date || "";
  $("template-priority").value = target.priority || "Sedang";
  $("template-notes").value = target.notes || "";
  $("template-unit-hint").textContent = meta ? `Satuan: ${meta.unit || "-"} • ${meta.directionLabel || ""}` : "Satuan mengikuti parameter tes.";
  setFormMessage("template-form-message", "");
  $("template-form").scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function handleSaveTemplate(e) {
  e.preventDefault();
  const season = getSelectedSeason();
  if (!season) return;
  const id = $("template-id").value || null;
  const testKey = $("template-test").value;
  const meta = testMetaByKey(testKey);
  const targetValue = toNumber($("template-target").value);

  if (!testKey || !meta) {
    setFormMessage("template-form-message", "Pilih parameter tes terlebih dahulu.", "error");
    return;
  }
  if (targetValue === null) {
    setFormMessage("template-form-message", "Nilai target wajib diisi dengan angka.", "error");
    return;
  }

  const payload = {
    season_id: season.id,
    test_key: testKey,
    nama_tes: meta.label,
    satuan: meta.unit || null,
    arah: meta.direction || "higher_better",
    target_value: targetValue,
    target_phase_id: $("template-phase").value || null,
    target_date: $("template-date").value || null,
    priority: $("template-priority").value || "Sedang",
    notes: $("template-notes").value.trim() || null,
  };
  if (id) payload.id = id;

  const btn = $("btn-save-template");
  setLoading(btn, true, "Menyimpan...");
  try {
    await saveSeasonTargetTemplate(payload);
    state.seasonTemplates = await listSeasonTargetTemplates(season.id);
    resetTemplateForm();
    renderKpiView();
    renderSeasonSummary();
    setGlobalMessage(id ? "Target cabor diperbarui." : "Target cabor ditambahkan.", "success");
    toast("Target cabor disimpan.", "success");
  } catch (err) {
    console.error(err);
    const errText = String(err?.message || "").toLowerCase();
    const message = err?.code === "23505" || errText.includes("duplicate")
      ? "Parameter ini sudah punya target pada musim ini. Edit target yang sudah ada."
      : `Gagal menyimpan target: ${safeErr(err)}`;
    setFormMessage("template-form-message", message, "error");
  } finally {
    setLoading(btn, false);
  }
}

async function handleDeleteTemplate(templateId) {
  const target = state.seasonTemplates.find((row) => row.id === templateId);
  if (!target) return;
  if (!confirmAction(`Hapus target template "${target.nama_tes}"?`)) return;
  try {
    await deleteSeasonTargetTemplate(templateId);
    state.seasonTemplates = await listSeasonTargetTemplates(getSelectedSeason().id);
    renderKpiView();
    renderSeasonSummary();
    setGlobalMessage("Target template dihapus.", "success");
  } catch (err) {
    setGlobalMessage(`Gagal menghapus target: ${safeErr(err)}`, "error");
  }
}

async function applyTemplatesToAthletes(athleteIds, { silent = false, messageEl = "template-form-message" } = {}) {
  const season = getSelectedSeason();
  if (!season) return 0;
  if (!state.seasonTemplates.length) {
    if (!silent) setFormMessage(messageEl, "Belum ada target template cabor untuk disalin.", "info");
    return 0;
  }
  if (!athleteIds.length) {
    if (!silent) setFormMessage(messageEl, "Belum ada atlet dalam musim ini.", "info");
    return 0;
  }

  const existing = new Set(state.seasonTargets.map((target) => `${target.athlete_id}__${target.test_key}`));
  const rows = [];
  for (const athleteId of athleteIds) {
    for (const template of state.seasonTemplates) {
      if (existing.has(`${athleteId}__${template.test_key}`)) continue;
      const info = getSeasonTestInfo(athleteId, template.test_key);
      const baseline = info.earliest;
      rows.push({
        season_id: season.id,
        athlete_id: athleteId,
        template_id: template.id,
        test_key: template.test_key,
        nama_tes: template.nama_tes,
        satuan: template.satuan,
        arah: template.arah,
        baseline_value: toNumber(baseline?.nilai),
        baseline_source: baseline ? "Tes awal" : null,
        baseline_date: baseline?.tanggal_tes || null,
        target_value: template.target_value,
        target_phase_id: template.target_phase_id || null,
        target_date: template.target_date || null,
        actual_mode: "latest",
        notes: template.notes || null,
      });
    }
  }

  if (rows.length) await upsertSeasonAthleteTargets(rows, { ignoreDuplicates: true });
  state.seasonTargets = await listSeasonAthleteTargets(season.id);
  if (!silent) {
    setFormMessage(messageEl, rows.length ? `${rows.length} target berhasil disalin ke atlet.` : "Semua atlet sudah memiliki target untuk template ini.", rows.length ? "success" : "info");
  }
  return rows.length;
}

async function handleApplyTemplates() {
  const ids = state.seasonAthletes.filter((row) => row.is_active !== false).map((row) => row.athlete_id);
  const count = await applyTemplatesToAthletes(ids, { messageEl: "template-form-message" });
  if (count) {
    renderKpiView();
    renderSeasonSummary();
    toast(`${count} target disalin ke atlet.`, "success");
  }
}

async function handleSyncAthleteTargets() {
  const athleteId = state.selectedTargetAthleteId;
  if (!athleteId) {
    setFormMessage("athlete-targets-message", "Pilih atlet terlebih dahulu.", "error");
    return;
  }
  const count = await applyTemplatesToAthletes([athleteId], { messageEl: "athlete-targets-message" });
  if (count) {
    renderKpiView();
    renderSeasonSummary();
    toast(`${count} target disalin ke atlet.`, "success");
  }
}

async function handleSaveAthleteTargetRow(tr) {
  const targetId = tr.dataset.targetId;
  const targetRow = state.seasonTargets.find((row) => row.id === targetId);
  if (!targetRow) return;
  const baselineRaw = tr.querySelector("[data-field='baseline']").value.trim();
  const targetRaw = tr.querySelector("[data-field='target']").value.trim();
  const phaseId = tr.querySelector("[data-field='phase']").value || null;
  const targetValue = toNumber(targetRaw);
  if (targetValue === null) {
    setFormMessage("athlete-targets-message", "Nilai target harus berupa angka.", "error");
    return;
  }
  try {
    const updated = await updateSeasonAthleteTarget(targetId, {
      baseline_value: baselineRaw === "" ? null : toNumber(baselineRaw),
      target_value: targetValue,
      target_phase_id: phaseId,
    });
    state.seasonTargets = state.seasonTargets.map((row) => (row.id === updated.id ? updated : row));
    renderKpiView();
    renderSeasonSummary();
    setFormMessage("athlete-targets-message", "Target atlet disimpan.", "success");
  } catch (err) {
    setFormMessage("athlete-targets-message", `Gagal menyimpan target atlet: ${safeErr(err)}`, "error");
  }
}

async function handleDeleteAthleteTargetRow(tr) {
  const targetId = tr.dataset.targetId;
  const targetRow = state.seasonTargets.find((row) => row.id === targetId);
  if (!targetRow) return;
  if (!confirmAction(`Hapus target "${targetRow.nama_tes}" untuk atlet ini?`)) return;
  try {
    await deleteSeasonAthleteTarget(targetId);
    state.seasonTargets = state.seasonTargets.filter((row) => row.id !== targetId);
    renderKpiView();
    renderSeasonSummary();
    setFormMessage("athlete-targets-message", "Target atlet dihapus.", "success");
  } catch (err) {
    setFormMessage("athlete-targets-message", `Gagal menghapus target atlet: ${safeErr(err)}`, "error");
  }
}

function updateTemplateUnitHint() {
  const meta = testMetaByKey($("template-test").value);
  $("template-unit-hint").textContent = meta
    ? `Satuan: ${meta.unit || "-"} • ${meta.directionLabel || ""}`
    : "Satuan mengikuti parameter tes.";
}

/* ==========================================================
   DASHBOARD
   ========================================================== */
function pctChange(curr, prev, direction) {
  const c = toNumber(curr);
  const p = toNumber(prev);
  if (c === null || p === null || p === 0) return null;
  const raw = ((c - p) / Math.abs(p)) * 100;
  return direction === "lower_better" ? -raw : raw; // positive = improvement
}

function computeAvgImprovement() {
  const byKey = new Map();
  const sorted = [...state.sessions].sort(compareByDateAsc);
  for (const s of sorted) {
    for (const it of (s.test_items || [])) {
      const k = `${s.athlete_id}__${it.test_key}`;
      if (!byKey.has(k)) byKey.set(k, []);
      byKey.get(k).push({ nilai: it.nilai, arah: it.arah });
    }
  }
  const vals = [];
  for (const arr of byKey.values()) {
    if (arr.length < 2) continue;
    const last = arr[arr.length - 1];
    const prev = arr[arr.length - 2];
    const p = pctChange(last.nilai, prev.nilai, last.arah);
    if (p !== null && Number.isFinite(p)) vals.push(p);
  }
  if (!vals.length) return null;
  return vals.reduce((a,b)=>a+b,0) / vals.length;
}

function countSessionsThisMonth() {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  return state.sessions.filter((s) => {
    const d = new Date(s.tanggal_tes || s.created_at);
    return !Number.isNaN(d.getTime()) && d.getFullYear() === y && d.getMonth() === m;
  }).length;
}

function renderDashboardActions() {
  const today = startOfToday();
  const seasons = state.seasons || [];

  // Agenda terdekat dari seluruh musim (yang belum selesai)
  const upcoming = [];
  for (const season of seasons) {
    const events = normalizeSeasonEvents(season.season_events, {
      startDate: season.start_date,
      endDate: season.end_date,
    });
    for (const event of events) {
      const end = parseDateOnly(event.endDate);
      if (!end || end < today) continue;
      upcoming.push({ ...event, season });
    }
  }
  upcoming.sort((a, b) => String(a.startDate || "").localeCompare(String(b.startDate || "")));
  const eventsEl = $("dash-upcoming-events");
  if (eventsEl) {
    const rows = upcoming.slice(0, 4);
    eventsEl.innerHTML = rows.length
      ? rows.map((event) => {
          const typeLabel = SEASON_EVENT_LABELS[event.type] || event.type;
          const sameDay = event.startDate === event.endDate;
          const range = sameDay
            ? formatDateShort(event.startDate)
            : `${formatDateShort(event.startDate)} – ${formatDateShort(event.endDate)}`;
          return `
            <div class="action-item">
              <span class="action-badge is-${escapeHtml(event.type)}">${escapeHtml(typeLabel)}</span>
              <span class="action-item-title">${escapeHtml(event.title || typeLabel)}</span>
              <span class="action-item-sub">${escapeHtml(range)} • ${escapeHtml(event.season.nama_musim || event.season.cabang_olahraga || "Musim")}</span>
            </div>`;
        }).join("")
      : `<p class="action-empty">Belum ada agenda yang akan datang.</p>`;
  }

  // Atlet yang belum tes / sudah lama tidak tes
  const activeAthletes = (state.athletes || []).filter((athlete) => athlete.is_active !== false);
  const lastTestByAthlete = new Map();
  for (const session of state.sessions) {
    const date = parseDateOnly(session.tanggal_tes);
    if (!date) continue;
    const prev = lastTestByAthlete.get(session.athlete_id);
    if (!prev || date > prev) lastTestByAthlete.set(session.athlete_id, date);
  }
  const due = activeAthletes.map((athlete) => {
    const last = lastTestByAthlete.get(athlete.id) || null;
    const days = last ? Math.round((today.getTime() - last.getTime()) / 86400000) : null;
    return { athlete, last, days };
  }).filter((row) => row.days === null || row.days > 30)
    .sort((a, b) => {
      if (a.days === null && b.days === null) return (a.athlete.nama || "").localeCompare(b.athlete.nama || "", "id");
      if (a.days === null) return -1;
      if (b.days === null) return 1;
      return b.days - a.days;
    });
  const dueEl = $("dash-athletes-due");
  if (dueEl) {
    if (!activeAthletes.length) {
      dueEl.innerHTML = `<p class="action-empty">Belum ada atlet terdaftar.</p>`;
    } else {
      const rows = due.slice(0, 4);
      dueEl.innerHTML = rows.length
        ? rows.map((row) => {
            const sub = row.days === null ? "Belum pernah tes" : `Terakhir ${row.days} hari lalu`;
            return `
              <div class="action-item">
                <span class="action-item-title">${escapeHtml(row.athlete.nama || "Atlet")}</span>
                <span class="action-item-sub">${escapeHtml(sub)} • ${escapeHtml(row.athlete.cabang_olahraga || "-")}</span>
              </div>`;
          }).join("") + (due.length > rows.length ? `<p class="action-empty">+${due.length - rows.length} atlet lainnya</p>` : "")
        : `<p class="action-empty">Semua atlet sudah tercatat dalam 30 hari terakhir.</p>`;
    }
  }

  // Musim yang sedang berjalan
  const activeSeasons = seasons.filter((season) => {
    const start = parseDateOnly(season.start_date);
    const end = parseDateOnly(season.end_date);
    return start && end && today >= start && today <= end;
  });
  const seasonEl = $("dash-active-seasons");
  if (seasonEl) {
    const rows = activeSeasons.slice(0, 4);
    seasonEl.innerHTML = rows.length
      ? rows.map((season) => {
          const range = `${formatDateShort(season.start_date)} – ${formatDateShort(season.end_date)}`;
          const sub = season.competition_name
            ? `${range} • ${season.competition_name}`
            : range;
          return `
            <div class="action-item">
              <span class="action-item-title">${escapeHtml(season.nama_musim || "Musim")}</span>
              <span class="action-item-sub">${escapeHtml(season.cabang_olahraga || "-")} • ${escapeHtml(sub)}</span>
            </div>`;
        }).join("")
      : `<p class="action-empty">Belum ada musim yang berjalan hari ini.</p>`;
  }
}

function renderDashboard() {
  const itemCount = state.sessions.reduce((sum, s) => sum + ((s.test_items || []).length), 0);
  const monthCount = countSessionsThisMonth();
  const avgImp = computeAvgImprovement();

  $("stat-athletes").textContent = String(state.athletes.length);
  const metaAth = $("stat-athletes-meta");
  if (metaAth) metaAth.innerHTML = `<span class="meta-dot blue"></span>${state.athletes.length ? "Aktif dipantau" : "Belum ada atlet"}`;

  $("stat-sessions").textContent = String(itemCount);
  const metaSes = $("stat-sessions-meta");
  if (metaSes) metaSes.innerHTML = `<span class="meta-dot purple"></span>${state.sessions.length} sesi tercatat`;

  const impEl = $("stat-items");
  const impMeta = $("stat-items-meta");
  if (avgImp === null) {
    impEl.textContent = "-";
    impEl.className = "stat-value";
    if (impMeta) impMeta.innerHTML = `<span class="meta-dot green"></span>Belum ada pembanding`;
  } else {
    const sign = avgImp > 0 ? "+" : "";
    impEl.textContent = `${sign}${formatNumber(avgImp, 1)}%`;
    impEl.className = "stat-value " + (avgImp > 0 ? "text-green" : avgImp < 0 ? "text-red" : "");
    if (impMeta) impMeta.innerHTML = `<span class="meta-dot green"></span>${avgImp >= 0 ? "Rata-rata progres membaik" : "Perlu perhatian"}`;
  }

  $("stat-sports").textContent = String(monthCount);
  const metaMonth = $("stat-sports-meta");
  if (metaMonth) metaMonth.innerHTML = `<span class="meta-dot orange"></span>Bulan ${new Date().toLocaleDateString("id-ID",{month:"long",year:"numeric"})}`;

  renderRecentSessions();
  renderDashboardActions();
  renderDashboardCategories();
  renderDashboardLatestMeasurements();
  syncDashboardFilters();
  void renderDashboardChart();
}

function renderDashboardCategories() {
  const wrap = $("dash-category-list");
  if (!wrap) return;
  const counts = new Map();
  for (const c of TEST_CATEGORIES) counts.set(c.key, 0);
  for (const s of visibleSessions()) {
    for (const it of (s.test_items || [])) {
      counts.set(it.kategori, (counts.get(it.kategori) || 0) + 1);
    }
  }
  const icons = {
    antropometri: { bg: "rgba(56,189,248,.12)", color: "#38BDF8", icon: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M16 4h2a2 2 0 0 1 2 2v2"/><path d="M8 20H6a2 2 0 0 1-2-2v-2"/><path d="m7 7 10 10"/><path d="M7 17 17 7"/></svg>' },
    kecepatan: { bg: "rgba(245,158,11,.12)", color: "#F59E0B", icon: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M13 2 4 14h7l-1 8 10-12h-7z"/></svg>' },
    daya_ledak: { bg: "rgba(168,85,247,.12)", color: "#A855F7", icon: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14 3 5 13h5l-1 8 9-11h-6z"/><path d="M16 4c1.5.5 2.5 1.5 3 3"/></svg>' },
    kekuatan: { bg: "rgba(239,68,68,.12)", color: "#EF4444", icon: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 7v10M18 7v10M4 9h4v6H4zM16 9h4v6h-4zM8 12h8"/></svg>' },
    daya_tahan_otot: { bg: "rgba(16,185,129,.12)", color: "#10B981", icon: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M17 2 21 6l-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>' },
    kelincahan: { bg: "rgba(59,130,246,.12)", color: "#3B82F6", icon: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m13 5 4 4-4 4 4 4-4 4"/><path d="m5 5 4 4-4 4 4 4-4 4"/></svg>' },
    kelentukan: { bg: "rgba(20,184,166,.12)", color: "#14B8A6", icon: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="5" r="2"/><path d="M9 21l2-6 1-3 3-2"/><path d="m7 10 3 2 2 0"/><path d="M11 15 8 13"/></svg>' },
    kardiovaskular: { bg: "rgba(244,63,94,.12)", color: "#F43F5E", icon: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20.8 8.6a4.5 4.5 0 0 0-7.8-3L12 6.6l-1-1a4.5 4.5 0 0 0-7.8 3c0 1.4.6 2.7 1.6 3.6L12 19l7.2-6.8c1-.9 1.6-2.2 1.6-3.6Z"/></svg>' },
    keseimbangan_koordinasi: { bg: "rgba(99,102,241,.12)", color: "#6366F1", icon: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/></svg>' },
    anaerobik: { bg: "rgba(251,146,60,.12)", color: "#FB923C", icon: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3c2 3-1 4.5-1 7a3 3 0 0 0 6 0c0-1.8-1-3.2-2-4.5 0 2-1 2.5-2 2.5C12 6.5 13 4.8 12 3Z"/><path d="M8 14a4 4 0 0 0 8 0"/></svg>' },
  };

  wrap.innerHTML = TEST_CATEGORIES.map((cat) => {
    const n = counts.get(cat.key) || 0;
    const ic = icons[cat.key] || { bg: "rgba(148,163,184,.12)", color: "#94A3B8", icon: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="8"/><path d="M12 8v5l3 2"/></svg>' };
    return `
      <button type="button" class="category-item" data-category-key="${escapeHtml(cat.key)}" title="Buka analisis kategori ${escapeHtml(cat.label)}">
        <div class="category-item-left">
          <div class="category-icon" style="background:${ic.bg};color:${ic.color}">${ic.icon}</div>
          <div>
            <div class="category-name">${escapeHtml(cat.label)}</div>
            <div class="category-count">${cat.options.length} item tes • ${n} pengukuran tercatat</div>
          </div>
        </div>
        <div class="category-arrow" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m9 18 6-6-6-6"/></svg>
        </div>
      </button>`;
  }).join("");
}

function renderDashboardLatestMeasurements() {
  const tbody = $("dashboard-latest-tbody");
  if (!tbody) return;
  const flat = [];
  for (const s of visibleSessions()) {
    const athlete = s.athletes || getAthleteById(s.athlete_id);
    for (const it of (s.test_items || [])) {
      flat.push({
        athleteName: athlete?.nama || "-",
        sport: athlete?.cabang_olahraga || "-",
        kategori: it.kategori,
        namaTes: it.nama_tes,
        nilai: it.nilai,
        satuan: it.satuan,
        arah: it.arah,
        testKey: it.test_key,
        athleteId: s.athlete_id,
        tanggal: s.tanggal_tes,
        createdAt: s.created_at,
        itemCreatedAt: it.created_at,
      });
    }
  }
  flat.sort((a,b) => {
    const da = new Date(a.tanggal||0).getTime(); const db = new Date(b.tanggal||0).getTime();
    if (da!==db) return db-da;
    const ca = new Date(a.createdAt||0).getTime(); const cb = new Date(b.createdAt||0).getTime();
    if (ca!==cb) return cb-ca;
    return new Date(b.itemCreatedAt||0).getTime() - new Date(a.itemCreatedAt||0).getTime();
  });

  // trend per series (last vs previous) based on chronological sessions
  const bySeries = new Map();
  const chronoSessions = [...state.sessions].sort(compareByDateAsc);
  for (const s of chronoSessions) {
    for (const it of (s.test_items||[])) {
      const k = `${s.athlete_id}__${it.test_key}`;
      if (!bySeries.has(k)) bySeries.set(k, []);
      bySeries.get(k).push(it.nilai);
    }
  }
  const trendBySeries = new Map();
  for (const [k, arr] of bySeries.entries()) {
    const last = arr[arr.length-1];
    const prev = arr.length>1 ? arr[arr.length-2] : null;
    trendBySeries.set(k, { last, prev });
  }

  const rows = flat.slice(0, 8);
  if (!rows.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="muted center">Belum ada data pengukuran.</td></tr>';
    return;
  }
  tbody.innerHTML = rows.map((r) => {
    const meta = getOptionByTestKey(r.testKey);
    const catLabel = meta?.category?.label || r.kategori || '-';
    const series = trendBySeries.get(`${r.athleteId}__${r.testKey}`);
    let trend = evaluateTrend(null, null, r.arah);
    if (series && series.prev !== null && series.prev !== undefined) {
      trend = evaluateTrend(series.last, series.prev, r.arah);
    }
    const badgeClass = trend.status === 'membaik' ? 'badge-green' : trend.status === 'menurun' ? 'badge-red' : 'badge-gray';
    const trendLabel = trend.status === 'awal' ? 'Awal' : `${trend.icon} ${trend.label}`;
    const statusLabel = trend.status === 'membaik' ? 'Membaik' : trend.status === 'menurun' ? 'Perlu perhatian' : (trend.status === 'stabil' ? 'Stabil' : 'Data awal');
    const statusClass = trend.status === 'membaik' ? 'status-good' : trend.status === 'menurun' ? 'status-bad' : 'status-neutral';
    return `
      <tr>
        <td><div class="td-primary">${escapeHtml(r.athleteName)}</div><div class="td-sub">${escapeHtml(formatDateId(r.tanggal))}</div></td>
        <td>${escapeHtml(r.sport)}</td>
        <td><div class="td-primary">${escapeHtml(r.namaTes || '-')}</div><div class="td-sub">${escapeHtml(catLabel)}</div></td>
        <td class="result-value">${formatNumber(r.nilai, 2)} <span class="result-unit">${escapeHtml(r.satuan || '')}</span></td>
        <td><span class="badge ${badgeClass}">${escapeHtml(trendLabel)}</span></td>
        <td><span class="status-pill ${statusClass}">${escapeHtml(statusLabel)}</span></td>
      </tr>`;
  }).join('');
}

function renderRecentSessions() {
  const wrap = $("dashboard-recent");
  const sessions = [...state.sessions]
    .sort((a, b) => compareByDateAsc(b, a))
    .slice(0, 6);

  if (!sessions.length) {
    wrap.innerHTML = `<p class="muted">Belum ada sesi tes. Mulai dari menu <strong>Input Sesi Tes</strong>.</p>`;
    return;
  }

  wrap.innerHTML = sessions.map((s) => {
    const athlete = s.athletes || getAthleteById(s.athlete_id);
    const n = (s.test_items || []).length;
    return `
      <div class="recent-item">
        <div>
          <div class="recent-title">${escapeHtml(athlete?.nama || "Atlet")}</div>
          <div class="recent-meta">${escapeHtml(formatDateId(s.tanggal_tes))} • ${escapeHtml(athlete?.cabang_olahraga || "-")}</div>
        </div>
        <span class="recent-badge">${n} item tes</span>
      </div>
    `;
  }).join("");
}

function getTestKeysForAthlete(athleteId, sessions = state.sessions) {
  const map = new Map();
  for (const s of sessions) {
    if (athleteId && s.athlete_id !== athleteId) continue;
    for (const it of (s.test_items || [])) {
      if (!map.has(it.test_key)) {
        const meta = getOptionByTestKey(it.test_key);
        const dir = meta?.option?.direction || meta?.category?.direction || it.arah || "higher_better";
        map.set(it.test_key, {
          testKey: it.test_key,
          label: meta?.option?.label || it.nama_tes || it.test_key,
          categoryLabel: meta?.category?.label || it.kategori || "-",
          direction: dir,
          unit: meta?.option?.unit || it.satuan || "",
        });
      }
    }
  }
  return Array.from(map.values()).sort((a, b) => {
    const c = a.categoryLabel.localeCompare(b.categoryLabel);
    return c !== 0 ? c : a.label.localeCompare(b.label);
  });
}

function syncDashboardFilters() {
  const athleteSel = $("dash-athlete");
  const testSel = $("dash-testkey");
  const prevAthlete = athleteSel.value || state.selectedDashAthlete;
  const prevTest = testSel.value || state.selectedDashTestKey;

  athleteSel.innerHTML = `<option value="">Pilih atlet...</option>` + state.athletes.map((a) =>
    `<option value="${a.id}">${escapeHtml(athleteLabel(a))}</option>`
  ).join("");

  if (prevAthlete && state.athletes.some((a) => a.id === prevAthlete)) {
    athleteSel.value = prevAthlete;
  } else if (state.athletes[0]) {
    athleteSel.value = state.athletes[0].id;
  }
  state.selectedDashAthlete = athleteSel.value;

  const keys = getTestKeysForAthlete(athleteSel.value || null);
  testSel.innerHTML = `<option value="">Pilih jenis tes...</option>` + keys.map((k) =>
    `<option value="${k.testKey}">${escapeHtml(k.categoryLabel)} — ${escapeHtml(k.label)}</option>`
  ).join("");

  if (prevTest && keys.some((k) => k.testKey === prevTest)) {
    testSel.value = prevTest;
  } else if (keys[0]) {
    testSel.value = keys[0].testKey;
  }
  state.selectedDashTestKey = testSel.value;
}

// Aggregate raw test rows for the chart depending on the selected mode.
// Weekly mode uses Mon-Sun averages plus a min-max band per week.
function buildTrendChartSeries(rows, mode = "weekly") {
  const points = (rows || [])
    .map((row) => ({ tanggal_tes: row.tanggal_tes, nilai: toNumber(row.nilai) }))
    .filter((point) => point.tanggal_tes && point.nilai !== null && Number.isFinite(point.nilai))
    .sort((a, b) => String(a.tanggal_tes).localeCompare(String(b.tanggal_tes)));

  if (mode === "session") {
    return {
      labels: points.map((point) => point.tanggal_tes),
      values: points.map((point) => point.nilai),
      band: null,
      labelFormatter: null,
      countLabel: `${points.length} sesi`,
    };
  }

  const weekly = buildWeeklySeries(points);
  return {
    labels: weekly.map((week) => week.weekStart),
    values: weekly.map((week) => week.avg),
    band: weekly.length ? { min: weekly.map((week) => week.min), max: weekly.map((week) => week.max) } : null,
    labelFormatter: (value) => formatDateCompact(value),
    countLabel: `${weekly.length} minggu`,
  };
}

async function renderDashboardChart() {
  const athleteId = $("dash-athlete").value;
  const testKey = $("dash-testkey").value;
  state.selectedDashAthlete = athleteId;
  state.selectedDashTestKey = testKey;

  const canvas = $("dashboard-chart");
  const summary = $("dash-trend-summary");
  const latestEl = $("dash-latest-value");
  const bestBadge = $("dash-best-badge");
  if (latestEl) latestEl.textContent = "-";
  if (bestBadge) { bestBadge.classList.add("hidden"); bestBadge.textContent = "Personal Best: -"; }
  if (!athleteId || !testKey) {
    renderEmptyChart(canvas, "Pilih atlet dan jenis tes");
    summary.textContent = "Pilih atlet dan jenis tes untuk melihat ringkasan tren.";
    summary.className = "trend-summary muted";
    return;
  }

  try {
    const rows = await listTestItems({ athleteId, testKey });
    if (!rows.length) {
      renderEmptyChart(canvas, "Belum ada data tes ini");
      summary.textContent = "Belum ada data untuk kombinasi atlet dan jenis tes ini. Pilih kombinasi lain atau input sesi baru.";
      summary.className = "trend-summary muted";
      return;
    }
    const meta = getOptionByTestKey(testKey);
    const label = meta?.option?.label || rows[0].nama_tes || "Nilai";
    const unit = meta?.option?.unit || rows[0].satuan || "";
    const direction = meta?.option?.direction || meta?.category?.direction || rows[0].arah || "higher_better";
    const series = buildTrendChartSeries(rows, state.dashChartMode);
    renderTrendChart(canvas, {
      labels: series.labels,
      values: series.values,
      label,
      unit,
      direction,
      band: series.band,
      labelFormatter: series.labelFormatter,
    });
    const first = rows[0];
    const last = rows[rows.length - 1];
    const trend = evaluateTrend(last.nilai, rows.length > 1 ? rows[rows.length - 2].nilai : null, direction);
    const overall = evaluateTrend(last.nilai, first.nilai, direction);
    const athlete = getAthleteById(athleteId);
    const latestEl2 = $("dash-latest-value");
    const bestBadge2 = $("dash-best-badge");
    if (latestEl2) latestEl2.textContent = `${formatNumber(last.nilai, 2)} ${unit || ""}`.trim();
    if (bestBadge2) {
      const nums = rows.map(r => toNumber(r.nilai)).filter(v => v !== null);
      if (nums.length) {
        const best = direction === "lower_better" ? Math.min(...nums) : Math.max(...nums);
        bestBadge2.textContent = `Personal Best: ${formatNumber(best, 2)} ${unit || ""}`.trim();
        bestBadge2.classList.remove("hidden");
      }
    }
    summary.className = "trend-summary";
    const deltaAbs = (toNumber(last.nilai) !== null && toNumber(first.nilai) !== null) ? round(toNumber(last.nilai) - toNumber(first.nilai), 2) : null;
    const deltaText = deltaAbs === null ? "-" : `${deltaAbs > 0 ? "+" : ""}${formatNumber(deltaAbs, 2)} ${unit || ""}`.trim();
    summary.innerHTML = `
      <div class="trend-summary-head">
        <div>
          <div class="trend-summary-title">${escapeHtml(athlete?.nama || "Atlet")} <span class="muted">/</span> ${escapeHtml(label)}</div>
          <div class="trend-summary-sub">${rows.length} pengukuran • ${escapeHtml(series.countLabel)} • Satuan: ${escapeHtml(unit || "-")} • ${escapeHtml(overall.status === "membaik" ? "Tren membaik" : overall.status === "menurun" ? "Perlu perhatian" : overall.status === "stabil" ? "Tren stabil" : "Data awal")}</div>
        </div>
        <span class="badge ${overall.status === "membaik" ? "badge-green" : overall.status === "menurun" ? "badge-red" : "badge-gray"}">${escapeHtml(overall.icon)} ${escapeHtml(overall.label)}</span>
      </div>
      <div class="trend-metrics">
        <div class="trend-metric"><span class="trend-metric-label">Awal</span><strong class="trend-metric-value">${formatNumber(first.nilai, 2)} <small>${escapeHtml(unit || "")}</small></strong><span class="trend-metric-sub">${escapeHtml(formatDateId(first.tanggal_tes))}</span></div>
        <div class="trend-metric"><span class="trend-metric-label">Terakhir</span><strong class="trend-metric-value">${formatNumber(last.nilai, 2)} <small>${escapeHtml(unit || "")}</small></strong><span class="trend-metric-sub">${escapeHtml(formatDateId(last.tanggal_tes))}</span></div>
        <div class="trend-metric"><span class="trend-metric-label">Perubahan</span><strong class="trend-metric-value ${overall.className}">${escapeHtml(deltaText)}</strong><span class="trend-metric-sub">vs awal</span></div>
        <div class="trend-metric"><span class="trend-metric-label">Terakhir vs Sebelumnya</span><strong class="trend-metric-value ${trend.className}">${escapeHtml(trend.label)}</strong><span class="trend-metric-sub">${rows.length > 1 ? escapeHtml(trendText(trend, unit)) : "Belum ada pembanding"}</span></div>
      </div>
    `;
  } catch (err) {
    renderEmptyChart(canvas, "Gagal memuat grafik");
    summary.textContent = `Gagal memuat grafik: ${safeErr(err)}`;
    summary.className = "trend-summary trend-down";
  }
}

/* ==========================================================
   ATHLETES (CRUD)
   ========================================================== */
function resetAthleteForm() {
  $("athlete-form").reset();
  $("athlete-id").value = "";
  state.editingAthleteId = null;
  $("athlete-form-title").textContent = "Tambah Atlet";
  $("btn-save-athlete").textContent = "Simpan Atlet";
  show($("btn-cancel-edit-athlete"), false);
  setFormMessage("athlete-form-message", "");
  updateAthleteBmiPreview();
}

function renderBmiPreview(targetId, heightVal, weightVal) {
  const el = $(targetId);
  if (!el) return;
  const bmi = calcBMI(weightVal, heightVal);
  if (!bmi) {
    el.className = "bmi-preview";
    el.innerHTML = `<span class="bmi-preview-empty">Isi TB &amp; BB untuk melihat IMT</span>`;
    return;
  }
  const cat = bmiCategory(bmi);
  const tone = cat === "Normal" ? "good" : (cat === "Kurus" ? "warn" : "bad");
  el.className = `bmi-preview has-value ${tone}`;
  el.innerHTML = `
    <div class="bmi-preview-main">
      <span class="bmi-preview-number">${escapeHtml(formatNumber(bmi, 2))}</span>
      <span class="bmi-preview-label">IMT</span>
    </div>
    <span class="bmi-preview-badge ${tone}">${escapeHtml(cat)}</span>
  `;
}

function updateAthleteBmiPreview() {
  renderBmiPreview("athlete-bmi-preview", $("athlete-height").value, $("athlete-weight").value);
}

function fillAthleteForm(athlete) {
  $("athlete-id").value = athlete.id;
  $("athlete-name").value = athlete.nama || "";
  $("athlete-dob").value = athlete.tgl_lahir || "";
  $("athlete-age").value = calcAge(athlete.tgl_lahir) ?? "";
  $("athlete-gender").value = athlete.jenis_kelamin || "";
  $("athlete-sport").value = athlete.cabang_olahraga || "";
  $("athlete-height").value = athlete.tinggi_cm ?? "";
  $("athlete-weight").value = athlete.berat_kg ?? "";
  $("athlete-armspan").value = athlete.rentang_lengan_cm ?? "";
  state.editingAthleteId = athlete.id;
  $("athlete-form-title").textContent = "Edit Atlet";
  $("btn-save-athlete").textContent = "Perbarui Atlet";
  show($("btn-cancel-edit-athlete"), true);
  setFormMessage("athlete-form-message", `Mode edit: ${athlete.nama || "atlet"}. Perbarui data lalu klik "Perbarui Atlet".`, "info");
  updateAthleteBmiPreview();
}

async function handleSaveAthlete(e) {
  e.preventDefault();
  const id = $("athlete-id").value || null;
  const payload = {
    nama: $("athlete-name").value.trim(),
    tgl_lahir: $("athlete-dob").value || null,
    jenis_kelamin: $("athlete-gender").value || null,
    cabang_olahraga: normalizeSport($("athlete-sport").value),
    tinggi_cm: toNumber($("athlete-height").value),
    berat_kg: toNumber($("athlete-weight").value),
    rentang_lengan_cm: toNumber($("athlete-armspan").value),
  };
  if (!payload.nama) { setFormMessage("athlete-form-message", "Nama atlet wajib diisi.", "error"); return toast("Nama atlet wajib diisi.", "error"); }
  if (!payload.jenis_kelamin) { setFormMessage("athlete-form-message", "Jenis kelamin wajib dipilih.", "error"); return toast("Jenis kelamin wajib dipilih.", "error"); }
  if (!payload.cabang_olahraga) { setFormMessage("athlete-form-message", "Cabang olahraga wajib diisi.", "error"); return toast("Cabang olahraga wajib diisi.", "error"); }

  const btn = $("btn-save-athlete");
  setLoading(btn, true, "Menyimpan...");
  setFormMessage("athlete-form-message", "Menyimpan data atlet...", "info");
  try {
    if (id) {
      await updateAthlete(id, payload);
      toast("Data atlet berhasil diperbarui.", "success");
    } else {
      await createAthlete(payload);
      toast("Atlet berhasil ditambahkan.", "success");
    }
    resetAthleteForm();
    setFormMessage("athlete-form-message", id ? "Data atlet berhasil diperbarui." : "Atlet baru berhasil ditambahkan.", "success");
    await loadAthletes();
    renderAthletesTable();
    syncAllAthleteSelects();
    renderDashboard();
  } catch (err) {
    setFormMessage("athlete-form-message", `Gagal menyimpan atlet: ${safeErr(err)}`, "error");
    toast(`Gagal menyimpan atlet: ${safeErr(err)}`, "error");
  } finally {
    setLoading(btn, false);
  }
}

async function handleDeleteAthlete(id) {
  const athlete = getAthleteById(id);
  if (!athlete) return;
  const ok = confirmAction(`Hapus atlet "${athlete.nama}"?\n\nSemua sesi tes dan riwayat atlet ini juga akan ikut terhapus.`);
  if (!ok) return;
  try {
    await deleteAthlete(id);
    toast("Atlet berhasil dihapus.", "success");
    if (state.editingAthleteId === id) resetAthleteForm();
    await Promise.all([loadAthletes(), loadSessions()]);
    renderAthletesTable();
    syncAllAthleteSelects();
    renderDashboard();
    renderAnalysis();
    renderReport();
  } catch (err) {
    toast(`Gagal menghapus atlet: ${safeErr(err)}`, "error");
  }
}

function renderAthletesTable() {
  const tbody = $("athletes-tbody");
  const q = ($("athlete-search")?.value || "").trim().toLowerCase();
  syncCoachFilterSelect("athlete-coach-filter");
  const base = visibleAthletes();
  const rows = base.filter((a) => {
    if (!q) return true;
    return `${a.nama} ${a.cabang_olahraga || ""} ${coachNameById(a.user_id)}`.toLowerCase().includes(q);
  });

  const colCount = isAdmin() ? 7 : 6;
  const theadRow = document.querySelector("#page-athletes thead tr");
  if (theadRow) {
    const cols = ["Nama", "Cabang", "L/P", "TB / BB", "IMT", ...(isAdmin() ? ["Pelatih"] : []), "Aksi"];
    theadRow.innerHTML = cols.map((c) => `<th>${escapeHtml(c)}</th>`).join("");
  }

  if (!rows.length) {
    const msg = base.length ? "Tidak ada atlet yang cocok dengan pencarian/filter." : "Belum ada data atlet. Tambahkan atlet pertama melalui form di samping.";
    tbody.innerHTML = `<tr><td colspan="${colCount}" class="table-empty">${escapeHtml(msg)}</td></tr>`;
    return;
  }

  tbody.innerHTML = rows.map((a) => {
    const bmi = calcBMI(a.berat_kg, a.tinggi_cm);
    const tb = a.tinggi_cm ? `${formatNumber(a.tinggi_cm, 1)} cm` : "-";
    const bb = a.berat_kg ? `${formatNumber(a.berat_kg, 1)} kg` : "-";
    const own = canWriteRow(a.user_id);
    const coachCell = isAdmin() ? `<td><span class="muted">${escapeHtml(coachNameById(a.user_id))}</span></td>` : "";
    const actions = own
      ? `<div class="actions">
            <button class="btn btn-ghost btn-sm" data-action="edit-athlete" data-id="${a.id}">Edit</button>
            <button class="btn btn-danger btn-sm" data-action="delete-athlete" data-id="${a.id}">Hapus</button>
          </div>`
      : `<span class="muted">Lihat saja</span>`;
    return `
      <tr>
        <td>
          <div class="athlete-name">${escapeHtml(a.nama)}</div>
          <div class="td-sub">${escapeHtml(a.tgl_lahir ? `Lahir: ${formatDateId(a.tgl_lahir)}` : "Tgl lahir: -")}</div>
        </td>
        <td>${escapeHtml(a.cabang_olahraga || "-")}</td>
        <td>${escapeHtml(a.jenis_kelamin || "-")}</td>
        <td>${tb} / ${bb}</td>
        <td>${bmi ? `${formatNumber(bmi, 1)} <span class="td-sub" style="display:inline;margin-left:4px;">(${bmiCategory(bmi)})</span>` : "-"}</td>
        ${coachCell}
        <td>${actions}</td>
      </tr>
    `;
  }).join("");
}

/* ==========================================================
   SESSION FORM (DYNAMIC TESTS)
   ========================================================== */
function syncSessionAthleteOptions() {
  const sel = $("session-athlete");
  const prev = sel.value;
  sel.innerHTML = `<option value="">Pilih atlet...</option>` + state.athletes.map((a) =>
    `<option value="${a.id}">${escapeHtml(athleteLabel(a))}</option>`
  ).join("");
  if (prev && state.athletes.some((a) => a.id === prev)) sel.value = prev;
}

function prefillSessionFromAthlete() {
  const athlete = getAthleteById($("session-athlete").value);
  if (!athlete) return;
  $("session-sport").value = athlete.cabang_olahraga || "";
  $("session-gender").value = athlete.jenis_kelamin || "";
  $("session-dob").value = athlete.tgl_lahir || "";
  $("session-age").value = calcAge(athlete.tgl_lahir) ?? "";
  $("session-height").value = athlete.tinggi_cm ?? "";
  $("session-weight").value = athlete.berat_kg ?? "";
  $("session-armspan").value = athlete.rentang_lengan_cm ?? "";
  updateSessionBmiPreview();
}

function updateSessionBmiPreview() {
  renderBmiPreview("session-bmi-preview", $("session-height").value, $("session-weight").value);
}

function updateSessionAge() {
  const age = calcAge($("session-dob").value, $("session-date").value || new Date());
  $("session-age").value = age ?? "";
}

function initTestPicker() {
  const catSel = $("pick-category");
  catSel.innerHTML = TEST_CATEGORIES.map((c) => `<option value="${c.key}">${escapeHtml(c.label)}</option>`).join("");
  catSel.value = TEST_CATEGORIES[0]?.key || "";
  syncTestPickerOptions();
}

function syncTestPickerOptions() {
  const catKey = $("pick-category").value;
  const cat = CATEGORY_BY_KEY[catKey];
  const testSel = $("pick-test");
  if (!cat) { testSel.innerHTML = ""; return; }
  testSel.innerHTML = cat.options.map((o) => `<option value="${o.testKey}">${escapeHtml(o.label)}</option>`).join("");
  updatePickHint();
}

function updatePickHint() {
  const cat = CATEGORY_BY_KEY[$("pick-category").value];
  const opt = getOption($("pick-category").value, $("pick-test").value);
  if (!cat || !opt) { $("pick-test-hint").textContent = ""; return; }
  const unit = opt.unit ? `Satuan: ${opt.unit}.` : "";
  const dir = opt.directionLabel || cat.directionLabel;
  $("pick-test-hint").textContent = `${dir}. ${unit}`;
}

function testItemRowId() {
  return `ti_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function addTestItemRow(categoryKey, testKey) {
  const cat = CATEGORY_BY_KEY[categoryKey];
  const opt = getOption(categoryKey, testKey);
  if (!cat || !opt) return;

  const rowId = testItemRowId();
  const container = $("test-items-container");
  $("test-items-empty")?.classList.add("hidden");

  const fieldsHtml = (opt.fields || []).map((f) => {
    const minAttr = f.min !== undefined ? `min="${f.min}"` : "";
    const maxAttr = f.max !== undefined ? `max="${f.max}"` : "";
    const stepAttr = f.step !== undefined ? `step="${f.step}"` : "";
    const ph = f.placeholder ? `placeholder="${escapeHtml(f.placeholder)}"` : "";
    return `
      <div class="form-group">
        <label for="${rowId}_${f.name}">${escapeHtml(f.label)} <span class="muted">(${escapeHtml(f.unit)})</span></label>
        <input type="number" class="input test-field" id="${rowId}_${f.name}" data-field="${escapeHtml(f.name)}" ${minAttr} ${maxAttr} ${stepAttr} ${ph} />
      </div>
    `;
  }).join("");

  const isVo2 = ["mft","cooper","run2400","run1600","yoyo_ir1"].includes(opt.kind);
  const isTime = opt.kind === "time_min_sec";
  const computedHtml = (isVo2 || isTime)
    ? `<div class="form-group">
         <label>${isVo2 ? "Hasil VO2max (otomatis)" : "Hasil (otomatis)"}</label>
         <div class="test-computed" id="${rowId}_computed"><strong>${isVo2 ? "VO2max:" : "Total:"}</strong> <span class="computed-value">-</span></div>
       </div>`
    : "";

  const row = document.createElement("div");
  row.className = "test-item-card";
  row.dataset.rowId = rowId;
  row.dataset.categoryKey = categoryKey;
  row.dataset.testKey = testKey;
  row.innerHTML = `
    <div class="test-item-head">
      <div>
        <div class="test-item-title">${escapeHtml(opt.label)}</div>
        <div class="test-item-meta">
          <span class="badge badge-blue">${escapeHtml(cat.label)}</span>
          <span>${escapeHtml(opt.directionLabel || cat.directionLabel)}</span>
          <span>Satuan: ${escapeHtml(opt.unit)}</span>
        </div>
      </div>
      <button type="button" class="btn btn-danger btn-sm" data-action="remove-test-item" data-row-id="${rowId}">Hapus</button>
    </div>
    <div class="test-item-body">
      <div class="test-item-fields">
        ${fieldsHtml}
        ${computedHtml}
      </div>
    </div>
  `;

  container.appendChild(row);

  // live compute for VO2max items
  row.querySelectorAll(".test-field").forEach((inp) => {
    inp.addEventListener("input", () => updateTestItemComputed(rowId));
  });
}

function removeTestItemRow(rowId) {
  const row = $(`test-items-container`).querySelector(`[data-row-id="${CSS.escape(rowId)}"]`);
  if (row) row.remove();
  const container = $("test-items-container");
  const remaining = container.querySelectorAll(".test-item-card").length;
  if (remaining === 0) $("test-items-empty")?.classList.remove("hidden");
}

function getTestItemValues(row) {
  const values = {};
  row.querySelectorAll(".test-field").forEach((inp) => {
    values[inp.dataset.field] = inp.value;
  });
  return values;
}

function updateTestItemComputed(rowId) {
  const row = $("test-items-container").querySelector(`[data-row-id="${CSS.escape(rowId)}"]`);
  if (!row) return;
  const opt = getOption(row.dataset.categoryKey, row.dataset.testKey);
  if (!opt) return;
  const result = computeTestResult(opt, getTestItemValues(row));
  const target = row.querySelector(".computed-value");
  if (target) target.textContent = result.display || "-";
}

function collectSessionItems() {
  const rows = Array.from($("test-items-container").querySelectorAll(".test-item-card"));
  const items = [];
  const errors = [];

  rows.forEach((row, index) => {
    const categoryKey = row.dataset.categoryKey;
    const testKey = row.dataset.testKey;
    const cat = CATEGORY_BY_KEY[categoryKey];
    const opt = getOption(categoryKey, testKey);
    if (!cat || !opt) return;

    const rawValues = getTestItemValues(row);
    const result = computeTestResult(opt, rawValues);

    // cek apakah semua field wajib kosong
    const allEmpty = (opt.fields || []).every((f) => rawValues[f.name] === "" || rawValues[f.name] === null || rawValues[f.name] === undefined);
    if (allEmpty) {
      errors.push(`Item ${index + 1} (${opt.label}): nilai belum diisi.`);
      return;
    }

    // cek field invalid
    for (const f of (opt.fields || [])) {
      const v = toNumber(rawValues[f.name]);
      if (v === null) { errors.push(`Item ${index + 1} (${opt.label}): ${f.label} belum valid.`); return; }
      if (f.min !== undefined && v < f.min) { errors.push(`Item ${index + 1} (${opt.label}): ${f.label} minimal ${f.min}.`); return; }
      if (f.max !== undefined && v > f.max) { errors.push(`Item ${index + 1} (${opt.label}): ${f.label} maksimal ${f.max}.`); return; }
    }

    if (result.nilai === null || !Number.isFinite(Number(result.nilai))) {
      errors.push(`Item ${index + 1} (${opt.label}): hasil tidak valid.`);
      return;
    }

    // validasi khusus
    if (opt.kind === "mft") {
      const lvl = toNumber(rawValues.level);
      const bal = toNumber(rawValues.balikan);
      if (!Number.isInteger(lvl) || lvl < 1) { errors.push(`Item ${index + 1} (${opt.label}): Level harus bilangan bulat >= 1.`); return; }
      if (!Number.isInteger(bal) || bal < 1) { errors.push(`Item ${index + 1} (${opt.label}): Balikan harus bilangan bulat >= 1.`); return; }
    }
    if (opt.kind === "run2400") {
      const m = toNumber(rawValues.menit) ?? 0;
      const s = toNumber(rawValues.detik) ?? 0;
      if (m + s <= 0) { errors.push(`Item ${index + 1} (${opt.label}): waktu lari harus lebih dari 0.`); return; }
    }

    const arah = opt.direction || cat.direction;
    items.push({
      kategori: cat.key,
      test_key: opt.testKey,
      nama_tes: opt.label,
      input_json: result.input,
      nilai: result.nilai,
      satuan: opt.unit,
      arah,
    });
  });

  return { items, errors };
}

function resetSessionForm() {
  $("session-form").reset();
  $("test-items-container").querySelectorAll(".test-item-card").forEach((n) => n.remove());
  $("test-items-empty")?.classList.remove("hidden");
  $("session-date").value = fmtDateInput(new Date());
  renderBmiPreview("session-bmi-preview", "", "");
  $("session-age").value = "";
  setFormMessage("session-form-message", "");
  initTestPicker();
}

async function handleSaveSession(e) {
  e.preventDefault();
  setFormMessage("session-form-message", "");

  const athleteId = $("session-athlete").value;
  let tanggalTes = $("session-date").value;
  if (!tanggalTes) {
    tanggalTes = fmtDateInput(new Date());
    $("session-date").value = tanggalTes; // fallback otomatis hari ini
  }
  if (!athleteId) { setFormMessage("session-form-message", "Pilih atlet terlebih dahulu.", "error"); return; }

  const { items, errors } = collectSessionItems();
  if (errors.length) {
    setFormMessage("session-form-message", errors[0], "error");
    toast(errors[0], "error");
    return;
  }
  if (items.length === 0) {
    setFormMessage("session-form-message", "Tambahkan minimal 1 item tes dan isi nilainya.", "error");
    return;
  }

  const tinggi = toNumber($("session-height").value);
  const berat = toNumber($("session-weight").value);
  const rentang = toNumber($("session-armspan").value);
  const imt = calcBMI(berat, tinggi);

  const sessionPayload = {
    athlete_id: athleteId,
    tanggal_tes: tanggalTes,
    tinggi_cm: tinggi,
    berat_kg: berat,
    rentang_lengan_cm: rentang,
    imt: imt,
    catatan: $("session-notes").value.trim() || null,
  };

  // Update profil antropometri atlet juga agar data atlet ikut terbaru (opsional tapi berguna)
  const athleteUpdate = {};
  const sport = normalizeSport($("session-sport").value);
  const gender = $("session-gender").value;
  const dob = $("session-dob").value;
  if (sport) athleteUpdate.cabang_olahraga = sport;
  if (gender) athleteUpdate.jenis_kelamin = gender;
  if (dob) athleteUpdate.tgl_lahir = dob;
  if (tinggi !== null) athleteUpdate.tinggi_cm = tinggi;
  if (berat !== null) athleteUpdate.berat_kg = berat;
  if (rentang !== null) athleteUpdate.rentang_lengan_cm = rentang;

  const btn = $("btn-save-session");
  setLoading(btn, true, "Menyimpan...");
  try {
    await createTestSession(sessionPayload, items);
    // update athlete basic profile (best-effort)
    if (Object.keys(athleteUpdate).length > 0) {
      try { await updateAthlete(athleteId, athleteUpdate); } catch (e) { console.warn("Gagal update profil atlet:", e); }
    }
    toast("Sesi tes berhasil disimpan.", "success");
    setFormMessage("session-form-message", "Sesi tes berhasil disimpan.", "success");
    resetSessionForm();
    syncSessionAthleteOptions();
    $("session-athlete").value = athleteId; // keep athlete selected
    prefillSessionFromAthlete();
    await Promise.all([loadAthletes(), loadSessions()]);
    syncAllAthleteSelects();
    renderDashboard();
  } catch (err) {
    const msg = safeErr(err);
    setFormMessage("session-form-message", `Gagal menyimpan: ${msg}`, "error");
    toast(`Gagal menyimpan sesi: ${msg}`, "error");
  } finally {
    setLoading(btn, false);
  }
}

/* ==========================================================
   ANALYSIS / HISTORY
   ========================================================== */
function syncAnalysisSeasonFilter() {
  const sel = $("analysis-season");
  if (!sel) return;
  const prev = sel.value || state.selectedAnalysisSeasonId;
  const seasons = [...(state.seasons || [])].sort((a, b) =>
    String(b.start_date || "").localeCompare(String(a.start_date || ""))
  );
  sel.innerHTML = `<option value="">Semua musim</option>` + seasons.map((s) =>
    `<option value="${s.id}">${escapeHtml(s.nama_musim || "Musim")} • ${escapeHtml(s.cabang_olahraga || "-")}</option>`
  ).join("");
  if (prev && seasons.some((s) => s.id === prev)) sel.value = prev;
  state.selectedAnalysisSeasonId = sel.value;
}

function getAnalysisSeason() {
  return (state.seasons || []).find((season) => season.id === state.selectedAnalysisSeasonId) || null;
}

function isDateInAnalysisSeason(isoDate) {
  const season = getAnalysisSeason();
  if (!season) return true;
  const date = parseDateOnly(isoDate);
  if (!date) return true;
  const start = parseDateOnly(season.start_date);
  const end = parseDateOnly(season.end_date);
  if (start && date < start) return false;
  if (end && date > end) return false;
  return true;
}

function syncAnalysisFilters() {
  syncCoachFilterSelect("analysis-coach-filter", "analysis-coach-filter-wrap");
  const athleteSel = $("analysis-athlete");
  const testSel = $("analysis-testkey");
  const prevAthlete = athleteSel.value || state.selectedAnalysisAthlete;
  const prevTest = testSel.value || state.selectedAnalysisTestKey;

  const athletes = visibleAthletes();
  athleteSel.innerHTML = `<option value="">Semua atlet</option>` + athletes.map((a) => {
    const label = isAdmin() ? `${athleteLabel(a)} — ${coachNameById(a.user_id)}` : athleteLabel(a);
    return `<option value="${a.id}">${escapeHtml(label)}</option>`;
  }).join("");
  if (prevAthlete && athletes.some((a) => a.id === prevAthlete)) athleteSel.value = prevAthlete;
  state.selectedAnalysisAthlete = athleteSel.value;

  const keys = getTestKeysForAthlete(athleteSel.value || null);
  // tambahkan juga opsi dari semua test keys yang ada (kalau "Semua atlet")
  testSel.innerHTML = `<option value="">Semua jenis tes</option>` + keys.map((k) =>
    `<option value="${k.testKey}">${escapeHtml(k.categoryLabel)} — ${escapeHtml(k.label)}</option>`
  ).join("");
  if (prevTest && keys.some((k) => k.testKey === prevTest)) testSel.value = prevTest;
  state.selectedAnalysisTestKey = testSel.value;
}

function renderAnalysis() {
  syncAnalysisFilters();
  syncAnalysisSeasonFilter();
  void renderAnalysisChartAndEval();
  renderHistoryTable();
}

async function renderAnalysisChartAndEval() {
  const athleteId = $("analysis-athlete").value;
  const testKey = $("analysis-testkey").value;
  const canvas = $("analysis-chart");
  const summary = $("analysis-trend-summary");
  const evalBox = $("analysis-eval");
  const chartSub = $("analysis-chart-sub");

  if (!athleteId || !testKey) {
    renderEmptyChart(canvas, "Pilih atlet dan jenis tes spesifik");
    summary.textContent = "Pilih satu atlet dan satu jenis tes spesifik untuk melihat grafik tren.";
    summary.className = "trend-summary muted";
    chartSub.textContent = "Pilih atlet + jenis tes spesifik untuk menampilkan tren.";
    evalBox.innerHTML = `<p class="muted">Pilih satu atlet dan satu jenis tes spesifik untuk melihat evaluasi (awal vs terakhir).</p>`;
    // tetap muat tabel riwayat sesuai filter longgar
    return;
  }

  try {
    let rows = await listTestItems({ athleteId, testKey });
    rows = rows.filter((row) => isDateInAnalysisSeason(row.tanggal_tes));
    state.items = rows;
    const athlete = getAthleteById(athleteId);
    const meta = getOptionByTestKey(testKey);
    const label = meta?.option?.label || rows[0]?.nama_tes || testKey;
    const unit = meta?.option?.unit || rows[0]?.satuan || "";
    const direction = meta?.option?.direction || meta?.category?.direction || rows[0]?.arah || "higher_better";
    chartSub.textContent = `${athlete?.nama || "Atlet"} — ${label}` + (getAnalysisSeason() ? ` • ${getAnalysisSeason().nama_musim || "Musim"}` : "");

    if (!rows.length) {
      renderEmptyChart(canvas, "Belum ada data");
      summary.textContent = "Belum ada data untuk filter ini.";
      summary.className = "trend-summary muted";
      evalBox.innerHTML = `<p class="muted">Belum ada data untuk dievaluasi.</p>`;
      return;
    }

    const series = buildTrendChartSeries(rows, state.analysisChartMode);
    renderTrendChart(canvas, {
      labels: series.labels,
      values: series.values,
      label, unit, direction,
      band: series.band,
      labelFormatter: series.labelFormatter,
    });

    const first = rows[0];
    const last = rows[rows.length - 1];
    const prev = rows.length > 1 ? rows[rows.length - 2] : null;
    const overall = evaluateTrend(last.nilai, first.nilai, direction);
    const latest = evaluateTrend(last.nilai, prev?.nilai ?? null, direction);
    const delta = (toNumber(last.nilai) !== null && toNumber(first.nilai) !== null) ? round(toNumber(last.nilai) - toNumber(first.nilai), 2) : null;
    const pct = (delta !== null && toNumber(first.nilai) !== 0) ? round((delta / Math.abs(toNumber(first.nilai))) * 100, 2) : null;

    summary.className = "trend-summary";
    const deltaText2 = delta === null ? "-" : `${delta > 0 ? "+" : ""}${formatNumber(delta, 2)} ${unit || ""}`.trim();
    const pctText2 = pct === null ? "" : ` (${pct > 0 ? "+" : ""}${formatNumber(pct, 2)}%)`;
    summary.innerHTML = `
      <div class="trend-summary-head">
        <div>
          <div class="trend-summary-title">${escapeHtml(athlete?.nama || "Atlet")} <span class="muted">/</span> ${escapeHtml(label)}</div>
          <div class="trend-summary-sub">${rows.length} pengukuran • ${escapeHtml(series.countLabel)} • Satuan: ${escapeHtml(unit || "-")} • ${escapeHtml(direction === "lower_better" ? "Makin kecil makin baik" : "Makin besar makin baik")}</div>
        </div>
        <span class="badge ${overall.status === "membaik" ? "badge-green" : overall.status === "menurun" ? "badge-red" : "badge-gray"}">${escapeHtml(overall.icon)} ${escapeHtml(overall.label)}</span>
      </div>
      <div class="trend-metrics">
        <div class="trend-metric"><span class="trend-metric-label">Awal</span><strong class="trend-metric-value">${formatNumber(first.nilai, 2)} <small>${escapeHtml(unit || "")}</small></strong><span class="trend-metric-sub">${escapeHtml(formatDateId(first.tanggal_tes))}</span></div>
        <div class="trend-metric"><span class="trend-metric-label">Terakhir</span><strong class="trend-metric-value">${formatNumber(last.nilai, 2)} <small>${escapeHtml(unit || "")}</small></strong><span class="trend-metric-sub">${escapeHtml(formatDateId(last.tanggal_tes))}</span></div>
        <div class="trend-metric"><span class="trend-metric-label">Perubahan</span><strong class="trend-metric-value ${overall.className}">${escapeHtml(deltaText2)}</strong><span class="trend-metric-sub">vs awal${escapeHtml(pctText2)}</span></div>
        <div class="trend-metric"><span class="trend-metric-label">Status Terbaru</span><strong class="trend-metric-value ${latest.className}">${escapeHtml(latest.label)}</strong><span class="trend-metric-sub">${prev ? escapeHtml(trendText(latest, unit)) : "Belum ada pembanding"}</span></div>
      </div>
    `;

    const bestNum = (direction === "lower_better")
      ? Math.min(...rows.map(r => toNumber(r.nilai)).filter(v => v !== null))
      : Math.max(...rows.map(r => toNumber(r.nilai)).filter(v => v !== null));
    evalBox.innerHTML = `
      <div class="eval-metrics">
        <div class="eval-metric">
          <div class="eval-metric-label">Atlet / Tes</div>
          <div class="eval-metric-value" style="font-size:18px">${escapeHtml(athlete?.nama || "-")}</div>
          <div class="eval-metric-sub">${escapeHtml(label)} • ${escapeHtml(direction === "lower_better" ? "Makin kecil makin baik" : "Makin besar makin baik")}</div>
        </div>
        <div class="eval-metric">
          <div class="eval-metric-label">Nilai Awal</div>
          <div class="eval-metric-value">${formatNumber(first.nilai, 2)} <small style="font-size:12px;color:#94A3B8">${escapeHtml(unit)}</small></div>
          <div class="eval-metric-sub">${escapeHtml(formatDateId(first.tanggal_tes))}</div>
        </div>
        <div class="eval-metric">
          <div class="eval-metric-label">Nilai Terakhir</div>
          <div class="eval-metric-value">${formatNumber(last.nilai, 2)} <small style="font-size:12px;color:#94A3B8">${escapeHtml(unit)}</small></div>
          <div class="eval-metric-sub">${escapeHtml(formatDateId(last.tanggal_tes))}</div>
        </div>
      </div>
      <div class="eval-note">
        <strong>Status:</strong> <span class="${overall.className}">${escapeHtml(overall.label)}</span>
        <span class="muted"> • Perubahan: </span><strong class="${overall.className}">${escapeHtml(deltaText2)}${escapeHtml(pctText2)}</strong>
        <span class="muted"> • Personal best: </span><strong>${Number.isFinite(bestNum) ? escapeHtml(formatNumber(bestNum,2)) : "-"} ${escapeHtml(unit || "")}</strong>
      </div>
    `;
  } catch (err) {
    renderEmptyChart(canvas, "Gagal memuat");
    summary.textContent = `Gagal memuat analisis: ${safeErr(err)}`;
    summary.className = "trend-summary trend-down";
  }
}

function renderHistoryTable() {
  const tbody = $("history-tbody");
  const athleteId = $("analysis-athlete").value || null;
  const testKey = $("analysis-testkey").value || null;

  // Bangun baris flat dari sessions
  let rows = [];
  for (const s of visibleSessions()) {
    if (athleteId && s.athlete_id !== athleteId) continue;
    if (!isDateInAnalysisSeason(s.tanggal_tes)) continue;
    const athlete = s.athletes || getAthleteById(s.athlete_id);
    for (const it of (s.test_items || [])) {
      if (testKey && it.test_key !== testKey) continue;
      rows.push({
        sessionId: s.id,
        tanggal: s.tanggal_tes,
        createdAt: s.created_at,
        itemCreatedAt: it.created_at,
        sessionCreatedAt: s.created_at,
        athleteName: athlete?.nama || "-",
        athleteId: s.athlete_id,
        testKey: it.test_key,
        namaTes: it.nama_tes,
        kategori: it.kategori,
        nilai: it.nilai,
        satuan: it.satuan,
        arah: it.arah,
      });
    }
  }

  // urut kronologis naik untuk hitung tren (tanggal sama -> created_at)
  rows.sort((a, b) => {
    const da = new Date(a.tanggal || 0).getTime();
    const db = new Date(b.tanggal || 0).getTime();
    if (da !== db) return da - db;
    const sa = new Date(a.sessionCreatedAt || a.createdAt || 0).getTime();
    const sb = new Date(b.sessionCreatedAt || b.createdAt || 0).getTime();
    if (sa !== sb) return sa - sb;
    return new Date(a.itemCreatedAt || a.createdAt || 0).getTime() - new Date(b.itemCreatedAt || b.createdAt || 0).getTime();
  });

  // hitung tren per athlete+testKey
  const prevMap = new Map();
  const withTrend = rows.map((r) => {
    const k = `${r.athleteId}__${r.testKey}`;
    const prev = prevMap.has(k) ? prevMap.get(k) : null;
    const trend = evaluateTrend(r.nilai, prev, r.arah);
    prevMap.set(k, r.nilai);
    return { ...r, trend };
  });

  const display = withTrend.sort((a, b) => {
    const da = new Date(a.tanggal || 0).getTime();
    const db = new Date(b.tanggal || 0).getTime();
    if (da !== db) return db - da;
    const sa = new Date(a.sessionCreatedAt || a.createdAt || 0).getTime();
    const sb = new Date(b.sessionCreatedAt || b.createdAt || 0).getTime();
    if (sa !== sb) return sb - sa;
    return new Date(b.itemCreatedAt || b.createdAt || 0).getTime() - new Date(a.itemCreatedAt || a.createdAt || 0).getTime();
  }).slice(0, 200);

  if (!display.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="table-empty">Belum ada riwayat untuk filter ini. Coba ubah filter atau tambahkan sesi tes baru.</td></tr>`;
    return;
  }

  tbody.innerHTML = display.map((r) => {
    const cat = CATEGORY_BY_KEY[r.kategori];
    const badgeClass = r.trend.status === "membaik" ? "badge-green" : r.trend.status === "menurun" ? "badge-red" : "badge-gray";
    const trendLabel = r.trend.status === "awal" ? "Awal" : `${r.trend.icon} ${r.trend.label}`;
    return `
      <tr>
        <td>${escapeHtml(formatDateId(r.tanggal))}</td>
        <td>${escapeHtml(r.athleteName)}</td>
        <td>${escapeHtml(cat?.label || r.kategori || "-")}</td>
        <td>${escapeHtml(r.namaTes || "-")}</td>
        <td><strong>${formatNumber(r.nilai, 2)}</strong> <span class="muted">${escapeHtml(r.satuan || "")}</span></td>
        <td><span class="badge ${badgeClass}">${escapeHtml(trendLabel)}</span></td>
        <td>
          <div class="actions">
            <button class="btn btn-danger btn-sm" data-action="delete-session" data-session-id="${r.sessionId}" title="Hapus 1 sesi (termasuk semua item di sesi ini)">Hapus sesi</button>
          </div>
        </td>
      </tr>
    `;
  }).join("");
}



function exportHistoryCsv() {
  const athleteId = $("analysis-athlete").value || null;
  const testKey = $("analysis-testkey").value || null;
  const season = getAnalysisSeason();
  let rows = [];
  for (const s of visibleSessions()) {
    if (athleteId && s.athlete_id !== athleteId) continue;
    if (!isDateInAnalysisSeason(s.tanggal_tes)) continue;
    const athlete = s.athletes || getAthleteById(s.athlete_id);
    for (const it of (s.test_items || [])) {
      if (testKey && it.test_key !== testKey) continue;
      rows.push({
        tanggal: s.tanggal_tes || "",
        atlet: athlete?.nama || "",
        cabang: athlete?.cabang_olahraga || "",
        kategori: CATEGORY_BY_KEY[it.kategori]?.label || it.kategori || "",
        nama_tes: it.nama_tes || "",
        nilai: it.nilai ?? "",
        satuan: it.satuan || "",
        arah: it.arah || "",
        catatan: s.catatan || "",
      });
    }
  }
  rows.sort((a,b)=> String(a.tanggal).localeCompare(String(b.tanggal)) || String(a.atlet).localeCompare(String(b.atlet)));
  if (!rows.length) {
    toast(season ? "Tidak ada data pada musim yang dipilih untuk diekspor." : "Tidak ada data untuk diekspor.", "error");
    return;
  }
  const headers = ["tanggal","atlet","cabang","kategori","nama_tes","nilai","satuan","arah","catatan"];
  const esc = (v) => {
    const s = String(v ?? "");
    return /[",\n;]/.test(s) ? '"' + s.replace(/"/g,'""') + '"' : s;
  };
  const csv = [headers.join(","), ...rows.map(r => headers.map(h => esc(r[h])).join(","))].join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `sipatra-riwayat-${new Date().toISOString().slice(0,10)}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
  toast("CSV berhasil diekspor.", "success");
}

/* ==========================================================
   EXPORT EXCEL (RIWAYAT TES & KALENDER PERIODISASI)
   ========================================================== */
function setExportCheckboxes(checked) {
  $$("#export-athlete-list input[type='checkbox']").forEach((el) => {
    if (el.disabled) return;
    el.checked = checked;
  });
}

async function openExportExcelModal() {
  const modal = $("export-modal");
  if (!modal) return;
  modal.hidden = false;
  modal.setAttribute("aria-hidden", "false");
  setFormMessage("export-message", "");
  const list = $("export-athlete-list");
  const season = getAnalysisSeason();
  $("export-season-label").textContent = season
    ? `Musim: ${season.nama_musim || "Musim"} • ${formatDateShort(season.start_date)} - ${formatDateShort(season.end_date)}`
    : "Semua musim (tanpa filter)";
  list.innerHTML = `<p class="muted">Memuat riwayat tes...</p>`;

  try {
    const sessions = await listSessionsWithItems({ athleteId: null, limit: 5000 });
    state.exportSessions = sessions;
    const groups = buildHistoryRowsByAthlete({ sessions, athletes: state.athletes, season });
    const counts = new Map(groups.map((group) => [group.athleteId, group.rows.length]));
    const athletes = [...state.athletes].sort((a, b) => String(a.nama || "").localeCompare(String(b.nama || ""), "id"));
    list.innerHTML = athletes.length
      ? athletes.map((athlete) => {
        const count = counts.get(athlete.id) || 0;
        return `
          <label class="export-athlete-item ${count ? "" : "is-disabled"}">
            <input type="checkbox" value="${escapeHtml(athlete.id)}" ${count ? "checked" : "disabled"} />
            <span>${escapeHtml(athleteLabel(athlete))}</span>
            <small>${count ? `${count} data` : "tanpa riwayat"}</small>
          </label>
        `;
      }).join("")
      : `<p class="muted">Belum ada atlet.</p>`;
  } catch (err) {
    console.error(err);
    list.innerHTML = "";
    setFormMessage("export-message", `Gagal memuat riwayat: ${safeErr(err)}`, "error");
  }
}

function closeExportExcelModal() {
  const modal = $("export-modal");
  if (!modal) return;
  modal.hidden = true;
  modal.setAttribute("aria-hidden", "true");
}

async function handleRunExportExcel() {
  const btn = $("btn-export-run");
  const selected = $$("#export-athlete-list input[type='checkbox']:checked").map((el) => el.value);
  if (!selected.length) {
    setFormMessage("export-message", "Pilih minimal satu atlet.", "error");
    return;
  }
  setLoading(btn, true, "Menyiapkan...");
  setFormMessage("export-message", "");
  try {
    const result = await exportHistoryExcel({
      sessions: state.exportSessions,
      athletes: state.athletes,
      season: getAnalysisSeason(),
      athleteIds: selected,
    });
    toast(`Excel riwayat diekspor: ${result.sheets} sheet atlet (${result.rows} baris).`, "success");
    closeExportExcelModal();
  } catch (err) {
    console.error(err);
    setFormMessage("export-message", `Gagal export: ${safeErr(err)}`, "error");
  } finally {
    setLoading(btn, false);
  }
}

async function handleExportPeriodizationExcel() {
  const season = getSelectedSeason();
  if (!season) return;
  const btn = $("btn-export-periodization");
  setLoading(btn, true, "Menyiapkan...");
  try {
    const result = await exportPeriodizationExcel({
      season,
      weeks: state.seasonWeeks,
      phases: state.seasonPhases,
      blocks: effectiveBiomotorBlocks(),
      events: state.seasonEvents,
      items: state.planningItems,
    });
    toast(`Excel kalender diekspor: ${result.weeks} minggu, ${result.sheets} sheet.`, "success");
  } catch (err) {
    console.error(err);
    setGlobalMessage(`Gagal export kalender: ${safeErr(err)}`, "error");
  } finally {
    setLoading(btn, false);
  }
}

async function handleDeleteSession(sessionId) {
  if (!sessionId) return;
  const ok = confirmAction("Hapus 1 SESI tes ini?\n\nSemua item tes di sesi tanggal tersebut akan ikut terhapus (bukan hanya 1 baris).");
  if (!ok) return;
  try {
    await deleteSession(sessionId);
    toast("Sesi tes berhasil dihapus.", "success");
    await Promise.all([loadSessions($("analysis-athlete").value || null), loadAthletes()]);
    syncAllAthleteSelects();
    renderDashboard();
    await refreshAnalysis();
    renderReport();
  } catch (err) {
    toast(`Gagal menghapus sesi: ${safeErr(err)}`, "error");
  }
}

/* ==========================================================
   REPORT
   ========================================================== */
async function refreshReport() {
  try {
    if (!state.athletes.length) await loadAthletes();
    // muat semua sesi agar laporan bisa ganti atlet tanpa kehilangan data
    await loadSessions();
    syncAllAthleteSelects();
    renderReport();
  } catch (err) {
    setGlobalMessage(`Gagal memuat laporan: ${safeErr(err)}`, "error");
  }
}

function syncReportFilters() {
  syncCoachFilterSelect("report-coach-filter", "report-coach-filter-wrap");
  const sel = $("report-athlete");
  const prev = sel.value || state.selectedReportAthlete;
  const athletes = visibleAthletes();
  sel.innerHTML = `<option value="">Pilih atlet...</option>` + athletes.map((a) => {
    const label = isAdmin() ? `${athleteLabel(a)} — ${coachNameById(a.user_id)}` : athleteLabel(a);
    return `<option value="${a.id}">${escapeHtml(label)}</option>`;
  }).join("");
  if (prev && athletes.some((a) => a.id === prev)) sel.value = prev;
  else if (!prev && athletes[0]) sel.value = athletes[0].id;
  state.selectedReportAthlete = sel.value;
}

function renderReport() {
  syncReportFilters();
  const athleteId = $("report-athlete").value;
  const athlete = getAthleteById(athleteId);
  $("report-generated-at").textContent = `Dicetak: ${formatDateId(new Date())}`;

  if (!athlete) {
    $("report-profile").innerHTML = `<p class="muted">Pilih atlet untuk menampilkan laporan.</p>`;
    $("report-anthro").innerHTML = `<p class="muted">-</p>`;
    $("report-eval-tbody").innerHTML = `<tr><td colspan="5" class="muted center">Belum ada data.</td></tr>`;
    $("report-history-tbody").innerHTML = `<tr><td colspan="4" class="muted center">Belum ada data.</td></tr>`;
    return;
  }

  const age = calcAge(athlete.tgl_lahir);
  const bmi = calcBMI(athlete.berat_kg, athlete.tinggi_cm);
  $("report-profile").innerHTML = `
    ${reportField("Nama Atlet", athlete.nama)}
    ${reportField("Cabang Olahraga", athlete.cabang_olahraga || "-")}
    ${reportField("Jenis Kelamin", athlete.jenis_kelamin === "L" ? "Laki-laki" : athlete.jenis_kelamin === "P" ? "Perempuan" : "-")}
    ${reportField("Tanggal Lahir / Usia", `${athlete.tgl_lahir ? formatDateId(athlete.tgl_lahir) : "-"}${age !== null ? ` (${age} tahun)` : ""}`)}
    ${reportField("Tinggi Badan", athlete.tinggi_cm ? `${formatNumber(athlete.tinggi_cm, 1)} cm` : "-")}
    ${reportField("Berat Badan", athlete.berat_kg ? `${formatNumber(athlete.berat_kg, 1)} kg` : "-")}
    ${reportField("Rentang Lengan", athlete.rentang_lengan_cm ? `${formatNumber(athlete.rentang_lengan_cm, 1)} cm` : "-")}
    ${reportField("IMT", bmi ? `${formatNumber(bmi, 2)} (${bmiCategory(bmi)})` : "-")}
  `;

  // sesi untuk atlet (urut terbaru)
  const sessions = state.sessions
    .filter((s) => s.athlete_id === athleteId)
    .sort((a, b) => compareByDateAsc(b, a));

  // antropometri terakhir dari sesi terbaru yang punya data
  const latestAnthro = sessions.find((s) => s.tinggi_cm || s.berat_kg || s.imt) || null;
  if (latestAnthro) {
    const limt = latestAnthro.imt || calcBMI(latestAnthro.berat_kg, latestAnthro.tinggi_cm);
    $("report-anthro").innerHTML = `
      <span class="anthro-pill"><strong>Tanggal:</strong> ${escapeHtml(formatDateId(latestAnthro.tanggal_tes))}</span>
      <span class="anthro-pill"><strong>TB:</strong> ${latestAnthro.tinggi_cm ? `${formatNumber(latestAnthro.tinggi_cm, 1)} cm` : "-"}</span>
      <span class="anthro-pill"><strong>BB:</strong> ${latestAnthro.berat_kg ? `${formatNumber(latestAnthro.berat_kg, 1)} kg` : "-"}</span>
      <span class="anthro-pill"><strong>Rentang Lengan:</strong> ${latestAnthro.rentang_lengan_cm ? `${formatNumber(latestAnthro.rentang_lengan_cm, 1)} cm` : "-"}</span>
      <span class="anthro-pill"><strong>IMT:</strong> ${limt ? `${formatNumber(limt, 2)} (${bmiCategory(limt)})` : "-"}</span>
    `;
  } else {
    $("report-anthro").innerHTML = `<span class="muted">Belum ada data antropometri sesi.</span>`;
  }

  // kumpulkan item per test_key (kronologis)
  const byTest = new Map();
  const chronoSessions = [...sessions].sort((a, b) => compareByDateAsc(a, b));
  for (const s of chronoSessions) {
    const items = [...(s.test_items || [])].sort((a,b)=> new Date(a.created_at||0)-new Date(b.created_at||0));
    for (const it of items) {
      if (!byTest.has(it.test_key)) byTest.set(it.test_key, []);
      byTest.get(it.test_key).push({ ...it, tanggal_tes: s.tanggal_tes, session_created_at: s.created_at, catatan: s.catatan });
    }
  }

  if (byTest.size === 0) {
    $("report-eval-tbody").innerHTML = `<tr><td colspan="5" class="muted center">Belum ada data tes untuk atlet ini.</td></tr>`;
    $("report-history-tbody").innerHTML = `<tr><td colspan="4" class="muted center">Belum ada data.</td></tr>`;
    return;
  }

  // ringkasan evaluasi per test
  const evalRows = [];
  for (const [testKey, items] of byTest.entries()) {
    const meta = getOptionByTestKey(testKey);
    const label = meta?.option?.label || items[0]?.nama_tes || testKey;
    const unit = meta?.option?.unit || items[0]?.satuan || "";
    const direction = meta?.option?.direction || meta?.category?.direction || items[0]?.arah || "higher_better";
    const first = items[0];
    const last = items[items.length - 1];
    const trend = evaluateTrend(last.nilai, first.nilai, direction);
    const delta = (toNumber(last.nilai) !== null && toNumber(first.nilai) !== null) ? round(toNumber(last.nilai) - toNumber(first.nilai), 2) : null;
    evalRows.push({ label, unit, first, last, trend, delta, direction, count: items.length });
  }
  evalRows.sort((a, b) => a.label.localeCompare(b.label));

  $("report-eval-tbody").innerHTML = evalRows.map((r) => {
    const badge = r.trend.status === "membaik" ? "badge-green" : r.trend.status === "menurun" ? "badge-red" : "badge-gray";
    const deltaText = r.delta === null ? "-" : `${r.delta > 0 ? "+" : ""}${formatNumber(r.delta, 2)} ${escapeHtml(r.unit)}`;
    return `
      <tr>
        <td><strong>${escapeHtml(r.label)}</strong><div class="muted" style="font-size:11px">${r.count} pengukuran</div></td>
        <td>${formatNumber(r.first.nilai, 2)} ${escapeHtml(r.unit)}<div class="muted" style="font-size:11px">${escapeHtml(formatDateId(r.first.tanggal_tes))}</div></td>
        <td>${formatNumber(r.last.nilai, 2)} ${escapeHtml(r.unit)}<div class="muted" style="font-size:11px">${escapeHtml(formatDateId(r.last.tanggal_tes))}</div></td>
        <td>${deltaText}</td>
        <td><span class="badge ${badge}">${escapeHtml(r.trend.label)}</span></td>
      </tr>
    `;
  }).join("");

  // riwayat semua item (terbaru di atas)
  const historyRows = [];
  for (const s of sessions) {
    for (const it of (s.test_items || [])) {
      historyRows.push({
        tanggal: s.tanggal_tes,
        namaTes: it.nama_tes,
        nilai: it.nilai,
        satuan: it.satuan,
        catatan: s.catatan || "",
      });
    }
  }
  historyRows.sort((a, b) => new Date(b.tanggal) - new Date(a.tanggal));

  const historyLimit = 25;
  const showAllHistory = !!state.reportHistoryExpanded;
  const visibleHistoryRows = showAllHistory ? historyRows : historyRows.slice(0, historyLimit);
  const historyCountEl = $("report-history-count");
  const historyToggleBtn = $("btn-report-history-toggle");
  if (historyCountEl) {
    historyCountEl.textContent = historyRows.length > historyLimit
      ? `Menampilkan ${visibleHistoryRows.length} dari ${historyRows.length} data`
      : `${historyRows.length} data`;
  }
  if (historyToggleBtn) {
    historyToggleBtn.classList.toggle("hidden", historyRows.length <= historyLimit);
    historyToggleBtn.textContent = showAllHistory ? "Tampilkan lebih sedikit" : "Tampilkan semua";
  }

  $("report-history-tbody").innerHTML = visibleHistoryRows.map((r) => `
    <tr>
      <td>${escapeHtml(formatDateId(r.tanggal))}</td>
      <td>${escapeHtml(r.namaTes || "-")}</td>
      <td><strong>${formatNumber(r.nilai, 2)}</strong> ${escapeHtml(r.satuan || "")}</td>
      <td>${escapeHtml(r.catatan || "-")}</td>
    </tr>
  `).join("");
}

function reportField(label, value) {
  return `
    <div class="report-profile-item">
      <span class="label">${escapeHtml(label)}</span>
      <span class="value">${escapeHtml(value ?? "-")}</span>
    </div>
  `;
}

/* ==========================================================
   SYNC SELECTS
   ========================================================== */
function syncAllAthleteSelects() {
  // dashboard
  syncDashboardFilters();
  // session
  syncSessionAthleteOptions();
  // analysis
  syncAnalysisFilters();
  // report
  syncReportFilters();
}

/* ==========================================================
   EVENTS
   ========================================================== */
async function handleForgotPassword(e) {
  e.preventDefault();
  setAuthMessage("");
  const email = $("forgot-email").value.trim();
  const btn = $("btn-forgot");
  setLoading(btn, true, "Mengirim...");
  try {
    const redirectTo = window.location.origin + window.location.pathname;
    await requestPasswordReset(email, redirectTo);
    setAuthMessage("Link reset sandi sudah dikirim. Buka email Anda lalu klik link tersebut untuk membuat sandi baru.", "success");
  } catch (err) {
    setAuthMessage(`Gagal mengirim link reset: ${safeErr(err)}`, "error");
  } finally {
    setLoading(btn, false);
  }
}

async function handleResetPassword(e) {
  e.preventDefault();
  setAuthMessage("");
  const p1 = $("reset-password").value;
  const p2 = $("reset-password2").value;
  if (p1 !== p2) { setAuthMessage("Kata sandi baru tidak sama.", "error"); return; }
  const btn = $("btn-reset-password");
  setLoading(btn, true, "Menyimpan...");
  try {
    await updatePassword(p1);
    setAuthMessage("Kata sandi baru berhasil disimpan.", "success");
    window.history.replaceState({}, document.title, window.location.pathname);
    const session = await getSession();
    if (session?.user) await bootAppForUser(session.user);
  } catch (err) {
    setAuthMessage(`Gagal menyimpan sandi baru: ${safeErr(err)}`, "error");
  } finally {
    setLoading(btn, false);
  }
}

function showForgotForm() {
  $("login-form").classList.add("hidden");
  $("register-form").classList.add("hidden");
  $("forgot-form").classList.remove("hidden");
  $("reset-password-form")?.classList.add("hidden");
  $$(".auth-tab").forEach((b) => b.classList.remove("active"));
  setAuthMessage("");
}
function showResetPasswordForm() {
  $("login-form").classList.add("hidden");
  $("register-form").classList.add("hidden");
  $("forgot-form")?.classList.add("hidden");
  $("reset-password-form").classList.remove("hidden");
  $$(".auth-tab").forEach((b) => b.classList.remove("active"));
  setAuthMessage("Masukkan kata sandi baru Anda.", "info");
}

function bindEvents() {
  // Auth tabs
  $$(".auth-tab").forEach((btn) => btn.addEventListener("click", () => switchAuthTab(btn.dataset.authTab)));
  $("login-form").addEventListener("submit", handleLogin);
  $("register-form").addEventListener("submit", handleRegister);
  $("forgot-form")?.addEventListener("submit", handleForgotPassword);
  $("reset-password-form")?.addEventListener("submit", handleResetPassword);
  $("btn-show-forgot")?.addEventListener("click", showForgotForm);
  $("btn-back-login")?.addEventListener("click", () => switchAuthTab("login"));
  $("btn-refresh-admin")?.addEventListener("click", () => void loadAdminUsers());
  $("admin-users-tbody")?.addEventListener("click", onAdminUserAction);
  $("btn-close-coach-detail")?.addEventListener("click", () => {
    $("admin-coach-detail")?.classList.add("hidden");
    state.selectedAdminCoachId = "";
    state.adminCoachDetail = null;
    state.adminCoachDetailSeasonId = "";
  });
  $("admin-coach-detail-body")?.addEventListener("change", (e) => {
    const sel = e.target.closest("[data-coach-season]");
    if (!sel || !state.adminCoachDetail) return;
    state.adminCoachDetailSeasonId = sel.value;
    renderAdminCoachDetail();
  });
  $("admin-coach-detail-body")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-admin-zoom]");
    if (!btn || !state.adminCoachDetail) return;
    const levels = PERIOD_ZOOM_LEVELS;
    let index = levels.indexOf(state.adminCalendarWeekWidth);
    if (index < 0) index = 1;
    const action = btn.dataset.adminZoom;
    if (action === "in") index = Math.min(levels.length - 1, index + 1);
    else if (action === "out") index = Math.max(0, index - 1);
    else index = 1;
    state.adminCalendarWeekWidth = levels[index];
    renderAdminCoachDetail();
  });
  $("btn-export-coach-detail")?.addEventListener("click", () => void exportCoachDetailExcel());
  $("btn-print-coach-detail")?.addEventListener("click", () => window.print());
  ["athlete-coach-filter", "analysis-coach-filter", "report-coach-filter"].forEach((id) => {
    $(id)?.addEventListener("change", () => {
      state.selectedCoachFilterId = $(id).value;
      if (id === "athlete-coach-filter") renderAthletesTable();
      if (id === "analysis-coach-filter") { void refreshAnalysis(); renderAnalysis(); }
      if (id === "report-coach-filter") { renderReport(); }
    });
  });
  $("athlete-search")?.addEventListener("input", () => renderAthletesTable());
  $("btn-logout").addEventListener("click", handleLogout);
  $("btn-logout-mobile").addEventListener("click", handleLogout);

  // Nav
  $$(".nav-item[data-page]").forEach((btn) => btn.addEventListener("click", () => goToPage(btn.dataset.page)));
  $$(".page-tab[data-monitoring-tab]").forEach((btn) => {
    btn.addEventListener("click", () => goToPage(btn.dataset.monitoringTab));
  });
  $$(".page-tab[data-planning-tab]").forEach((btn) => {
    btn.addEventListener("click", () => setPlanningTab(btn.dataset.planningTab));
  });
  $("btn-mobile-menu").addEventListener("click", openSidebar);
  $("sidebar-overlay").addEventListener("click", closeSidebar);
  $("btn-quick-input")?.addEventListener("click", () => goToPage("input"));
  $("btn-hero-input")?.addEventListener("click", () => goToPage("input"));
  $$("[data-goto]").forEach((btn) => btn.addEventListener("click", () => {
    if (btn.dataset.goto === "planning" && btn.dataset.planningTarget) {
      state.planningTab = btn.dataset.planningTarget;
    }
    goToPage(btn.dataset.goto);
  }));

  // Athletes
  $("athlete-form").addEventListener("submit", handleSaveAthlete);
  $("btn-reset-athlete").addEventListener("click", () => { setTimeout(resetAthleteForm, 0); });
  $("btn-cancel-edit-athlete").addEventListener("click", resetAthleteForm);
  $("athlete-search").addEventListener("input", renderAthletesTable);
  $("athlete-height").addEventListener("input", updateAthleteBmiPreview);
  $("athlete-weight").addEventListener("input", updateAthleteBmiPreview);
  $("athlete-dob").addEventListener("change", () => {
    const age = calcAge($("athlete-dob").value);
    if (age !== null) $("athlete-age").value = age;
  });
  $("athlete-age").addEventListener("input", () => { /* manual override allowed */ });

  // delegate athlete table actions
  $("athletes-tbody").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const id = btn.dataset.id;
    if (btn.dataset.action === "edit-athlete") {
      const athlete = getAthleteById(id);
      if (athlete) { fillAthleteForm(athlete); window.scrollTo({ top: 0, behavior: "smooth" }); }
    }
    if (btn.dataset.action === "delete-athlete") void handleDeleteAthlete(id);
  });

  // Session form
  $("session-athlete").addEventListener("change", prefillSessionFromAthlete);
  $("btn-session-new-athlete").addEventListener("click", () => {
    goToPage("athletes");
    $("athlete-name").focus();
    toast("Isi data atlet baru, lalu kembali ke Input Sesi Tes.", "info");
  });
  $("session-height").addEventListener("input", updateSessionBmiPreview);
  $("session-weight").addEventListener("input", updateSessionBmiPreview);
  $("session-dob").addEventListener("change", updateSessionAge);
  $("session-date").addEventListener("change", updateSessionAge);
  $("btn-session-today")?.addEventListener("click", () => { $("session-date").value = fmtDateInput(new Date()); updateSessionAge(); });

  // Test picker
  $("pick-category").addEventListener("change", syncTestPickerOptions);
  $("pick-test").addEventListener("change", updatePickHint);
  $("btn-add-test-item").addEventListener("click", () => {
    const cat = $("pick-category").value;
    const testKey = $("pick-test").value;
    if (!cat || !testKey) { toast("Pilih kategori dan jenis tes dulu.", "error"); return; }
    addTestItemRow(cat, testKey);
  });
  $("test-items-container").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action='remove-test-item']");
    if (btn) removeTestItemRow(btn.dataset.rowId);
  });

  $("session-form").addEventListener("submit", handleSaveSession);
  $("btn-reset-session").addEventListener("click", () => {
    if (confirmAction("Reset form sesi tes? Item tes yang sudah ditambahkan akan dihapus dari form.")) {
      resetSessionForm();
      syncSessionAthleteOptions();
    }
  });

  // Dashboard filters
  $("dash-athlete").addEventListener("change", async () => {
    syncDashboardFilters(); // refresh test keys for athlete
    await renderDashboardChart();
  });
  $("dash-testkey").addEventListener("change", renderDashboardChart);
  $("dash-category-list")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-category-key]");
    if (!btn) return;
    const key = btn.dataset.categoryKey;
    // pindah ke analisis dan pilih kategori pertama yang ada datanya
    state.selectedAnalysisAthlete = $("dash-athlete").value || "";
    goToPage("analysis");
    // set filter atlet
    if (state.selectedAnalysisAthlete) $("analysis-athlete").value = state.selectedAnalysisAthlete;
    // pilih test key pertama dari kategori tsb yang tersedia
    const keys = getTestKeysForAthlete($("analysis-athlete").value || null);
    const inCat = keys.find((k) => (getOptionByTestKey(k.testKey)?.category?.key === key));
    syncAnalysisFilters();
    if (inCat) {
      $("analysis-testkey").value = inCat.testKey;
      state.selectedAnalysisTestKey = inCat.testKey;
    } else {
      // fallback: pilih opsi pertama kategori dari katalog (tanpa filter data)
      const cat = CATEGORY_BY_KEY[key];
      if (cat && cat.options[0]) {
        // jika tidak ada data, tetap set ke kosong; user bisa pilih manual
      }
    }
    void refreshAnalysis();
  });

  // Analysis
  $("analysis-athlete").addEventListener("change", async () => {
    syncAnalysisFilters();
    await refreshAnalysis();
  });
  $("analysis-testkey").addEventListener("change", async () => {
    state.selectedAnalysisTestKey = $("analysis-testkey").value;
    await refreshAnalysis();
  });
  $("analysis-season").addEventListener("change", () => {
    state.selectedAnalysisSeasonId = $("analysis-season").value;
    renderAnalysis();
  });
  $("btn-refresh-analysis").addEventListener("click", () => void refreshAnalysis());
  $("btn-export-csv")?.addEventListener("click", exportHistoryCsv);
  $("btn-export-excel")?.addEventListener("click", () => void openExportExcelModal());
  $("btn-export-select-all")?.addEventListener("click", () => setExportCheckboxes(true));
  $("btn-export-clear")?.addEventListener("click", () => setExportCheckboxes(false));
  $("btn-export-run")?.addEventListener("click", () => void handleRunExportExcel());
  $$("#export-modal [data-close='export']").forEach((el) => {
    el.addEventListener("click", closeExportExcelModal);
  });
  $("history-tbody").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action='delete-session']");
    if (btn) void handleDeleteSession(btn.dataset.sessionId);
  });

  // Report
  $("report-athlete").addEventListener("change", () => {
    state.selectedReportAthlete = $("report-athlete").value;
    state.reportHistoryExpanded = false;
    renderReport();
  });
  $("report-sport-filter").addEventListener("input", () => { /* no-op for now; profile already has sport */ });
  $("btn-report-history-toggle")?.addEventListener("click", () => {
    state.reportHistoryExpanded = !state.reportHistoryExpanded;
    renderReport();
  });
  $("btn-print-report").addEventListener("click", () => {
    if (!$("report-athlete").value) { toast("Pilih atlet terlebih dahulu.", "error"); return; }
    window.print();
  });

  // Planning / Bompa season
  $("planning-sport").addEventListener("change", async () => {
    state.selectedPlanningSport = $("planning-sport").value;
    state.selectedSeasonId = "";
    state.selectedTargetAthleteId = "";
    renderPlanningSeasonOptions();
    try {
      await loadSelectedSeasonData();
    } catch (err) {
      setGlobalMessage(`Gagal memuat musim: ${safeErr(err)}`, "error");
    }
  });
  $("planning-season").addEventListener("change", async () => {
    state.selectedSeasonId = $("planning-season").value;
    state.selectedTargetAthleteId = "";
    try {
      await loadSelectedSeasonData();
    } catch (err) {
      setGlobalMessage(`Gagal memuat musim: ${safeErr(err)}`, "error");
    }
  });
  $("btn-new-season").addEventListener("click", () => openSeasonForm());
  $("btn-empty-new-season").addEventListener("click", () => openSeasonForm());
  $("btn-refresh-planning").addEventListener("click", () => void refreshPlanning());
  $("season-form").addEventListener("submit", handleSaveSeason);
  $("btn-cancel-season").addEventListener("click", closeSeasonForm);
  $("btn-delete-season").addEventListener("click", () => void handleDeleteSeason());
  $("btn-edit-season").addEventListener("click", () => openSeasonForm(getSelectedSeason()));
  $("btn-generate-phases").addEventListener("click", () => void handleGeneratePhases());
  $("btn-export-periodization")?.addEventListener("click", () => void handleExportPeriodizationExcel());
  $("btn-duplicate-season")?.addEventListener("click", () => void handleDuplicateSeason());
  $("btn-print-planning")?.addEventListener("click", () => window.print());

  // Periodisasi latihan weeks (horizontal matrix + drawer)
  $("btn-sync-weeks").addEventListener("click", () => void handleSyncWeeks());
  $("period-matrix-body").addEventListener("click", handleMatrixClick);
  $("period-matrix-body").addEventListener("keydown", handleMatrixKeydown);
  $("period-matrix-scroll").addEventListener("scroll", (e) => {
    state.periodScrollLeft = e.target.scrollLeft;
  }, { passive: true });
  $$(".period-zoom-btn").forEach((btn) => {
    btn.addEventListener("click", () => zoomPeriodMatrix(btn.dataset.zoom));
  });
  $("week-form").addEventListener("submit", handleSaveWeek);
  $("btn-week-defaults").addEventListener("click", applyWeekDefaults);
  $("btn-cancel-week").addEventListener("click", closeWeekDrawer);
  $$("#week-drawer [data-close='week']").forEach((el) => {
    el.addEventListener("click", closeWeekDrawer);
  });

  // Biomotor block editor
  $("biomotor-form").addEventListener("submit", handleSaveBiomotor);
  $("biomotor-kind").addEventListener("change", () => {
    if (!state.biomotorDraft) return;
    const kind = $("biomotor-kind").value;
    state.biomotorDraft = { ...state.biomotorDraft, biomotor: kind, color: BIOMOTOR_ACCENT[kind] || state.biomotorDraft.color };
    $("biomotor-color").value = state.biomotorDraft.color;
    renderBiomotorSuggestions(kind);
    updateBiomotorPreview({ silent: true });
  });
  ["biomotor-start", "biomotor-end", "biomotor-label", "biomotor-color"].forEach((id) => {
    $(id).addEventListener("input", () => updateBiomotorPreview());
    $(id).addEventListener("change", () => updateBiomotorPreview());
  });
  $("biomotor-swatches").addEventListener("click", (e) => {
    const swatch = e.target.closest(".bm-swatch");
    if (!swatch) return;
    $("biomotor-color").value = swatch.dataset.color;
    $$("#biomotor-swatches .bm-swatch").forEach((el) => el.classList.toggle("is-active", el === swatch));
    updateBiomotorPreview();
  });
  $("btn-delete-biomotor").addEventListener("click", () => void handleDeleteBiomotor());
  $$("#biomotor-modal [data-close='biomotor']").forEach((el) => {
    el.addEventListener("click", closeBiomotorModal);
  });

  // Season event agenda editor (Tes / Try Out / Try In)
  $("event-form").addEventListener("submit", handleSaveEvent);
  $("event-type").addEventListener("change", () => {
    if (!state.seasonEventDraft) return;
    state.seasonEventDraft = { ...state.seasonEventDraft, type: $("event-type").value };
    eventResultPanel(state.seasonEventDraft);
  });
  $("btn-delete-event").addEventListener("click", () => void handleDeleteEvent());
  $("btn-event-input-result").addEventListener("click", openEventResultInput);
  $$("#event-modal [data-close='event']").forEach((el) => {
    el.addEventListener("click", closeEventModal);
  });

  // Fase 2: Program latihan & profil individu
  $("btn-new-training").addEventListener("click", () => openTrainingModal());
  $("program-athlete-filter").addEventListener("change", () => {
    state.programAthleteFilter = $("program-athlete-filter").value;
    renderProgramTab();
  });
  $("program-status-filter").addEventListener("change", () => {
    state.programStatusFilter = $("program-status-filter").value;
    renderProgramTab();
  });
  $("program-type-filter")?.addEventListener("change", () => {
    state.programTypeFilter = $("program-type-filter").value;
    renderProgramTab();
  });
  $$("[data-program-view]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.programWeekView = btn.dataset.programView === "list" ? "list" : "days";
      renderProgramTab();
    });
  });
  $("program-weeks").addEventListener("click", (e) => {
    const add = e.target.closest("[data-add-training-date]");
    if (add) {
      openTrainingModal({ weekIndex: Number(add.dataset.addTrainingWeek), date: add.dataset.addTrainingDate });
      return;
    }
    const addWeek = e.target.closest("[data-add-training-week]");
    if (addWeek) {
      openTrainingModal({ weekIndex: Number(addWeek.dataset.addTrainingWeek) });
      return;
    }
    const item = e.target.closest("[data-training-id]");
    if (item) openTrainingModal({ trainingId: item.dataset.trainingId });
  });
  $("training-form").addEventListener("submit", handleSaveTraining);
  $("training-date").addEventListener("change", syncTrainingWeekInfo);
  $("training-duration")?.addEventListener("input", syncTrainingLoadInfo);
  $("training-rpe")?.addEventListener("input", syncTrainingLoadInfo);
  $("training-athlete")?.addEventListener("change", renderTrainingCopyTargets);
  $("btn-delete-training").addEventListener("click", () => void handleDeleteTraining());
  $$("#training-modal [data-close='training']").forEach((el) => {
    el.addEventListener("click", closeTrainingModal);
  });
  $("athlete-profile-select").addEventListener("change", () => {
    state.selectedProfileAthleteId = $("athlete-profile-select").value;
    renderAthleteProfileCard();
  });
  $("btn-save-athlete-profile").addEventListener("click", () => void handleSaveAthleteProfile());
  $("btn-reset-athlete-profile").addEventListener("click", () => renderAthleteProfileCard());

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const exportModal = $("export-modal");
    if (exportModal && !exportModal.hidden) {
      closeExportExcelModal();
      return;
    }
    const trainingModal = $("training-modal");
    if (trainingModal && !trainingModal.hidden) {
      closeTrainingModal();
      return;
    }
    const eventModal = $("event-modal");
    if (eventModal && !eventModal.hidden) {
      closeEventModal();
      return;
    }
    const modal = $("biomotor-modal");
    if (modal && !modal.hidden) {
      closeBiomotorModal();
      return;
    }
    const drawer = $("week-drawer");
    if (drawer && !drawer.hidden) closeWeekDrawer();
  });

  // Progress chart mode (weekly vs per session)
  $$(".segmented-btn[data-chart-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.chartTarget;
      const mode = btn.dataset.chartMode;
      if (target === "dash") {
        state.dashChartMode = mode;
        $$(".segmented-btn[data-chart-target='dash']").forEach((b) => b.classList.toggle("active", b.dataset.chartMode === mode));
        void renderDashboardChart();
      } else if (target === "analysis") {
        state.analysisChartMode = mode;
        $$(".segmented-btn[data-chart-target='analysis']").forEach((b) => b.classList.toggle("active", b.dataset.chartMode === mode));
        void renderAnalysisChartAndEval();
      }
    });
  });

  $("btn-add-phase").addEventListener("click", () => openPhaseForm());
  $("phase-form").addEventListener("submit", handleSavePhase);
  $("btn-cancel-phase").addEventListener("click", () => {
    show($("phase-form"), false);
    resetPhaseForm();
  });
  $("phase-type").addEventListener("change", () => {
    const meta = phaseMeta($("phase-type").value);
    const knownLabels = new Set(Object.values(PHASE_META).map((item) => item.label));
    const currentName = $("phase-name").value.trim();
    if (!currentName || knownLabels.has(currentName)) $("phase-name").value = meta.label;
    if (!$("phase-volume").value) $("phase-volume").value = meta.volume;
    if (!$("phase-intensity").value) $("phase-intensity").value = meta.intensity;
  });
  $("phases-tbody").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    if (btn.dataset.action === "edit-phase") {
      const phase = state.seasonPhases.find((row) => row.id === btn.dataset.id);
      if (phase) openPhaseForm(phase);
    }
    if (btn.dataset.action === "delete-phase") void handleDeletePhase(btn.dataset.id);
  });

  $("btn-save-season-athletes").addEventListener("click", () => void handleSaveSeasonAthletes());

  $("template-form").addEventListener("submit", handleSaveTemplate);
  $("btn-cancel-template").addEventListener("click", resetTemplateForm);
  $("template-test").addEventListener("change", updateTemplateUnitHint);
  $("template-tbody").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    if (btn.dataset.action === "edit-template") {
      const target = state.seasonTemplates.find((row) => row.id === btn.dataset.id);
      if (target) fillTemplateForm(target);
    }
    if (btn.dataset.action === "delete-template") void handleDeleteTemplate(btn.dataset.id);
  });
  $("btn-apply-templates").addEventListener("click", () => void handleApplyTemplates());
  $("btn-sync-athlete-targets").addEventListener("click", () => void handleSyncAthleteTargets());
  $("athlete-target-select").addEventListener("change", () => {
    state.selectedTargetAthleteId = $("athlete-target-select").value;
    setFormMessage("athlete-targets-message", "");
    renderAthleteTargets();
  });
  $("athlete-targets-tbody").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const tr = btn.closest("tr[data-target-id]");
    if (!tr) return;
    if (btn.dataset.action === "save-athlete-target") void handleSaveAthleteTargetRow(tr);
    if (btn.dataset.action === "delete-athlete-target") void handleDeleteAthleteTargetRow(tr);
  });
  $$(".segmented-btn[data-kpi-view]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.planningKpiView = btn.dataset.kpiView;
      renderKpiView();
    });
  });
}

/* ==========================================================
   INIT
   ========================================================== */
function roleLabel(role) {
  if (role === "admin") return "Admin + Head Coach";
  if (role === "head_coach") return "Head Coach";
  return "Pelatih";
}

function formatDateTimeId(value) {
  const d = value ? new Date(value) : null;
  if (!d || Number.isNaN(d.getTime())) return "-";
  return d.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
}

async function loadMyRole() {
  try {
    state.role = await fetchMyRole(state.user?.id);
  } catch (_) {
    state.role = "coach";
  }
  applyRoleUI();
}

function setAdminMessage(msg, type = "info") {
  const el = $("admin-message");
  if (!el) return;
  el.textContent = msg || "";
  el.className = "form-message " + (type === "error" ? "is-error" : type === "success" ? "is-success" : "");
}

function renderAdminUsers() {
  const tbody = $("admin-users-tbody");
  if (!tbody) return;
  const rows = state.adminUsers || [];
  if (!rows.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="muted center">Belum ada akun.</td></tr>';
    return;
  }
  tbody.innerHTML = rows.map((u) => {
    const role = u.role || "coach";
    const status = u.status || "aktif";
    const isSelf = u.id === state.user?.id;
    const last = u.last_sign_in_at ? formatDateTimeId(u.last_sign_in_at) : "-";
    const athleteCount = u.athlete_count === null || u.athlete_count === undefined ? "-" : Number(u.athlete_count || 0);
    const email = u.email || "-";
    const canManage = !isSelf && !!u.email; // email present means came from admin function
    const actions = `<div class="admin-actions">
          <button type="button" class="btn btn-ghost btn-sm" data-admin-action="view" data-id="${escapeHtml(u.id)}" data-email="${escapeHtml(u.email || "")}">Lihat</button>
          ${canManage ? `<button type="button" class="btn btn-ghost btn-sm" data-admin-action="reset" data-id="${escapeHtml(u.id)}" data-email="${escapeHtml(u.email || "")}">Reset Sandi</button>
          <button type="button" class="btn btn-ghost btn-sm" data-admin-action="${status === "nonaktif" ? "activate" : "deactivate"}" data-id="${escapeHtml(u.id)}" data-email="${escapeHtml(u.email || "")}">${status === "nonaktif" ? "Aktifkan" : "Nonaktifkan"}</button>
          <button type="button" class="btn btn-ghost btn-sm btn-danger-ghost" data-admin-action="delete" data-id="${escapeHtml(u.id)}" data-email="${escapeHtml(u.email || "")}">Hapus</button>` : (isSelf ? '<span class="muted">Akun Anda</span>' : '<span class="muted">Lihat saja</span>')}
        </div>`;
    const nameBtn = `<button type="button" class="link-btn" data-admin-action="view" data-id="${escapeHtml(u.id)}" data-email="${escapeHtml(u.email || "")}">${escapeHtml(u.nama_pelatih || "(Belum ada nama)")}</button>`;
    return `<tr>
      <td><strong>${nameBtn}</strong></td>
      <td>${escapeHtml(email)}</td>
      <td><span class="role-badge ${escapeHtml(role)}">${escapeHtml(roleLabel(role))}</span></td>
      <td><span class="status-pill ${escapeHtml(status)}">${escapeHtml(status === "nonaktif" ? "Nonaktif" : "Aktif")}</span></td>
      <td>${athleteCount}</td>
      <td>${escapeHtml(last)}</td>
      <td>${actions}</td>
    </tr>`;
  }).join("");
}

function adminAccordion(summary, count, bodyHtml, open = false) {
  return `<details class="admin-acc" data-acc="${escapeHtml(summary)}" ${open ? "open" : ""}>
    <summary><span>${escapeHtml(summary)}</span><span class="admin-acc-count">${escapeHtml(String(count))}</span></summary>
    <div class="admin-acc-body">${bodyHtml}</div>
  </details>`;
}

function adminSeasonCalendarHtml(season, weeks, items = []) {
  if (!season) return '<p class="muted">Pilih musim terlebih dahulu.</p>';
  if (!weeks.length) return '<p class="muted">Belum ada minggu pada musim ini. Pelatih belum menjalankan "Buat/Perbarui Minggu".</p>';

  const sorted = [...weeks].sort((a, b) => a.week_index - b.week_index);
  const blocksRaw = Array.isArray(season.biomotor_blocks)
    ? season.biomotor_blocks
    : buildDefaultBiomotorBlocks(sorted);
  const blocks = normalizeBiomotorBlocks(blocksRaw, sorted.length);
  const events = normalizeSeasonEvents(season.season_events, { startDate: season.start_date, endDate: season.end_date });
  const planningItems = (items || []).map((s) => ({ tanggal_tes: s.tanggal_tes, session_id: s.id }));
  const levels = PERIOD_ZOOM_LEVELS;
  let zoomIndex = levels.indexOf(state.adminCalendarWeekWidth);
  if (zoomIndex < 0) zoomIndex = 1;
  const weekWidth = levels[zoomIndex];
  const labelWidth = 132;
  const built = buildPeriodMatrixMarkup({
    weeks: sorted,
    season,
    blocks,
    events,
    planningItems,
    weekWidth,
    labelWidth,
    readOnly: true,
  });

  const toolbar = `<div class="adm-cal-toolbar">
    <span class="adm-cal-zoom-label">Ukuran kalender</span>
    <button type="button" class="period-zoom-btn" data-admin-zoom="out" title="Perkecil kolom" ${zoomIndex <= 0 ? "disabled" : ""}>&minus;</button>
    <button type="button" class="period-zoom-btn" data-admin-zoom="reset" title="Lebar sedang" ${zoomIndex === 1 ? "disabled" : ""}>M</button>
    <button type="button" class="period-zoom-btn" data-admin-zoom="in" title="Perbesar kolom" ${zoomIndex >= levels.length - 1 ? "disabled" : ""}>+</button>
  </div>`;

  return `${toolbar}<div class="period-matrix-scroll adm-cal-embed"><table class="period-matrix" style="width:${built.width}px;--pm-label-w:${labelWidth}px"><colgroup>${built.colgroup}</colgroup><tbody>${built.body}</tbody></table></div>`;
}

function renderAdminCoachDetail() {
  const body = $("admin-coach-detail-body");
  if (!body || !state.adminCoachDetail) return;
  const openKeys = new Set(Array.from(body.querySelectorAll("details[open]")).map((d) => d.dataset.acc));
  body.innerHTML = coachDetailHtml(state.adminCoachDetail);
  openKeys.forEach((key) => {
    body.querySelector(`details[data-acc="${key}"]`)?.setAttribute("open", "");
  });
}

function coachDetailHtml(snap) {
  const seasons = snap.seasons || [];
  const selectedSeasonId = seasons.some((s) => s.id === state.adminCoachDetailSeasonId)
    ? state.adminCoachDetailSeasonId
    : (seasons[0]?.id || "");
  state.adminCoachDetailSeasonId = selectedSeasonId;
  const season = seasons.find((s) => s.id === selectedSeasonId) || null;
  const seasonPhases = (snap.phases || []).filter((p) => p.season_id === selectedSeasonId);
  const rawSeasonWeeks = (snap.weeks || []).filter((w) => w.season_id === selectedSeasonId).sort((a, b) => a.week_index - b.week_index);
  // Tabel season_weeks tidak menyimpan periode/fase; turunkan dari fase musim seperti halaman Perencanaan pelatih.
  const seasonWeeks = season
    ? buildSeasonWeeks({ season, phases: seasonPhases, existing: rawSeasonWeeks })
    : rawSeasonWeeks;
  const seasonTargets = (snap.targets || []).filter((t) => t.season_id === selectedSeasonId);
  const seasonTraining = (snap.training || []).filter((t) => t.season_id === selectedSeasonId);

  const seasonOptions = seasons.map((s) =>
    `<option value="${escapeHtml(s.id)}" ${s.id === selectedSeasonId ? "selected" : ""}>${escapeHtml(s.nama || s.name || "-")} (${escapeHtml(formatDateId(s.start_date))} - ${escapeHtml(formatDateId(s.end_date))})</option>`
  ).join("");
  const seasonPicker = seasons.length
    ? `<div class="adm-season-picker"><label for="admin-coach-season">Musim</label><select id="admin-coach-season" class="input" data-coach-season>${seasonOptions}</select></div>`
    : "";

  // Atlet
  const aRows = (snap.athletes || []).map((a) => {
    const bmi = calcBMI(a.berat_kg, a.tinggi_cm);
    return `<tr>
      <td>${escapeHtml(a.nama || "-")}</td>
      <td>${escapeHtml(a.cabang_olahraga || "-")}</td>
      <td>${escapeHtml(a.jenis_kelamin || "-")}</td>
      <td>${escapeHtml(a.tgl_lahir ? formatDateId(a.tgl_lahir) : "-")}</td>
      <td>${a.tinggi_cm ? formatNumber(a.tinggi_cm, 1) : "-"} / ${a.berat_kg ? formatNumber(a.berat_kg, 1) : "-"}</td>
      <td>${bmi ? formatNumber(bmi, 1) : "-"}</td>
    </tr>`;
  }).join("") || '<tr><td colspan="6" class="muted center">Belum ada atlet.</td></tr>';

  // Musim & Program
  const sRows = seasons.map((s) => {
    const weekCount = (snap.weeks || []).filter((w) => w.season_id === s.id).length;
    const phaseCount = (snap.phases || []).filter((p) => p.season_id === s.id).length;
    const trainCount = (snap.training || []).filter((t) => t.season_id === s.id).length;
    return `<tr>
      <td>${escapeHtml(s.nama || s.name || "-")}</td>
      <td>${escapeHtml(formatDateId(s.start_date))} s.d. ${escapeHtml(formatDateId(s.end_date))}</td>
      <td>${phaseCount}</td>
      <td>${weekCount}</td>
      <td>${trainCount}</td>
    </tr>`;
  }).join("") || '<tr><td colspan="5" class="muted center">Belum ada musim/program.</td></tr>';

  // Kalender periodisasi
  const calendar = adminSeasonCalendarHtml(season, seasonWeeks, snap.sessions || []);

  // Fase & minggu
  const phaseRows = seasonPhases.map((p) => {
    const weeksInPhase = seasonWeeks.filter((w) => w.phase_id === p.id || w.phase_type === p.phase_type).length;
    return `<tr>
      <td>${escapeHtml(p.phase_name || bompaPhaseLabel(p.phase_type) || "-")}</td>
      <td>${escapeHtml(phasePeriodLabel(p.phase_type))}</td>
      <td>${escapeHtml(formatDateId(p.start_date))} s.d. ${escapeHtml(formatDateId(p.end_date))}</td>
      <td>${weeksInPhase}</td>
      <td>${escapeHtml(p.focus_text || "-")}</td>
    </tr>`;
  }).join("") || '<tr><td colspan="5" class="muted center">Belum ada fase pada musim ini.</td></tr>';

  // Target KPI
  const targetRows = seasonTargets.map((t) => {
    const athlete = (snap.athletes || []).find((a) => a.id === t.athlete_id);
    return `<tr>
      <td>${escapeHtml(athlete?.nama || "-")}</td>
      <td>${escapeHtml(t.nama_tes || t.test_key || "-")}</td>
      <td>${escapeHtml(formatMetricValue(t.target_value, t.satuan))}</td>
      <td>${escapeHtml(t.arah || "-")}</td>
    </tr>`;
  }).join("") || '<tr><td colspan="4" class="muted center">Belum ada target KPI pada musim ini.</td></tr>';

  // Program latihan
  const tRows = (snap.training || []).slice(0, 300).map((t) => {
    const load = toNumber(t.training_load);
    return `<tr>
      <td>${escapeHtml(formatDateId(t.session_date))}</td>
      <td>${escapeHtml(seasons.find((s) => s.id === t.season_id)?.nama || "-")}</td>
      <td>${escapeHtml(t.athletes?.nama || "Tim")}</td>
      <td>${escapeHtml(t.judul || t.judul_sesi || t.title || "-")}</td>
      <td>${escapeHtml(t.status || "-")}</td>
      <td>${load ? formatNumber(load, 0) : "-"}</td>
    </tr>`;
  }).join("") || '<tr><td colspan="6" class="muted center">Belum ada sesi latihan.</td></tr>';

  // Progres tes
  const testRows = (snap.sessions || []).slice(0, 300).map((sess) => {
    const items = (sess.test_items || []).map((it) => {
      const cat = CATEGORY_BY_KEY[it.kategori];
      return `${escapeHtml(cat?.label || it.kategori || "-")}: ${escapeHtml(it.nama_tes || "-")} = ${escapeHtml(formatNumber(it.nilai, 2))} ${escapeHtml(it.satuan || "")}`;
    }).join("<br>");
    return `<tr>
      <td>${escapeHtml(formatDateId(sess.tanggal_tes))}</td>
      <td>${escapeHtml(sess.athletes?.nama || "-")}</td>
      <td>${items || "-"}</td>
      <td>${escapeHtml(sess.catatan || "-")}</td>
    </tr>`;
  }).join("") || '<tr><td colspan="4" class="muted center">Belum ada progres tes.</td></tr>';

  return `
    <div class="admin-detail-summary">
      <span class="badge">${(snap.athletes || []).length} atlet</span>
      <span class="badge">${seasons.length} musim</span>
      <span class="badge">${(snap.training || []).length} sesi latihan</span>
      <span class="badge">${(snap.sessions || []).length} sesi tes</span>
      <span class="badge">${(snap.targets || []).length} target KPI</span>
    </div>
    ${seasonPicker}
    ${adminAccordion("Atlet", (snap.athletes || []).length, `<div class="table-wrap"><table class="table compact"><thead><tr><th>Nama</th><th>Cabang</th><th>L/P</th><th>Tgl Lahir</th><th>TB / BB</th><th>IMT</th></tr></thead><tbody>${aRows}</tbody></table></div>`, true)}
    ${adminAccordion("Musim & Program", seasons.length, `<div class="table-wrap"><table class="table compact"><thead><tr><th>Musim</th><th>Rentang</th><th>Fase</th><th>Minggu</th><th>Sesi Latihan</th></tr></thead><tbody>${sRows}</tbody></table></div>`)}
    ${adminAccordion("Kalender Periodisasi", seasonWeeks.length ? `${seasonWeeks.length} minggu` : "belum ada minggu", calendar)}
    ${adminAccordion("Fase & Minggu", seasonPhases.length, `<div class="table-wrap"><table class="table compact"><thead><tr><th>Fase</th><th>Periode</th><th>Rentang</th><th>Minggu</th><th>Fokus</th></tr></thead><tbody>${phaseRows}</tbody></table></div>`)}
    ${adminAccordion("Target KPI Atlet", seasonTargets.length, `<div class="table-wrap"><table class="table compact"><thead><tr><th>Atlet</th><th>Tes</th><th>Target</th><th>Arah</th></tr></thead><tbody>${targetRows}</tbody></table></div>`)}
    ${adminAccordion("Program Latihan", (snap.training || []).length, `<div class="table-wrap"><table class="table compact"><thead><tr><th>Tanggal</th><th>Musim</th><th>Atlet/Tim</th><th>Judul</th><th>Status</th><th>Beban</th></tr></thead><tbody>${tRows}</tbody></table></div>`)}
    ${adminAccordion("Progres Tes", (snap.sessions || []).length, `<div class="table-wrap"><table class="table compact"><thead><tr><th>Tanggal</th><th>Atlet</th><th>Hasil</th><th>Catatan</th></tr></thead><tbody>${testRows}</tbody></table></div>`)}
  `;
}

async function openCoachDetail(coachId, email = "") {
  const card = $("admin-coach-detail");
  const body = $("admin-coach-detail-body");
  const title = $("admin-coach-detail-title");
  if (!card || !body || !title) return;
  if (state.selectedAdminCoachId !== coachId) state.adminCoachDetailSeasonId = "";
  card.classList.remove("hidden");
  body.innerHTML = '<p class="muted">Memuat detail pelatih...</p>';
  const profile = (state.adminUsers || []).find((u) => u.id === coachId) || (state.coachProfiles || []).find((p) => p.id === coachId);
  title.textContent = `Detail Pelatih: ${profile?.nama_pelatih || email || coachId.slice(0, 8)}`;
  state.selectedAdminCoachId = coachId;
  card.scrollIntoView({ behavior: "smooth", block: "start" });
  try {
    const snap = await listCoachSnapshot(coachId);
    state.adminCoachDetail = snap;
    body.innerHTML = coachDetailHtml(snap);
  } catch (err) {
    state.adminCoachDetail = null;
    body.innerHTML = `<p class="muted">Gagal memuat detail: ${escapeHtml(safeErr(err))}</p>`;
  }
}

async function exportCoachDetailExcel() {
  if (!isAdmin() || !state.selectedAdminCoachId || !state.adminCoachDetail) {
    toast("Buka detail pelatih terlebih dahulu.", "error");
    return;
  }
  try {
    const snapshot = state.adminCoachDetail;
    const profile = (state.adminUsers || []).find((u) => u.id === state.selectedAdminCoachId) || (state.coachProfiles || []).find((p) => p.id === state.selectedAdminCoachId);
    const ExcelJS = await loadExcelJs();
    const wb = new ExcelJS.Workbook();
    wb.creator = "SIPATRA";
    wb.created = new Date();
    const headerFill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
    const headerFont = { bold: true, color: { argb: "FFF8FAFC" } };
    const addSheet = (name, headers, rows) => {
      const ws = wb.addWorksheet(name);
      ws.addRow(headers);
      ws.getRow(1).fill = headerFill;
      ws.getRow(1).font = headerFont;
      rows.forEach((r) => ws.addRow(r));
      ws.columns.forEach((col) => { col.width = Math.max(14, String(col.header || "").length + 4); });
    };
    addSheet("Ringkasan", ["Field", "Nilai"], [
      ["Pelatih", profile?.nama_pelatih || "-"],
      ["Email", profile?.email || "-"],
      ["Jumlah Atlet", snapshot.athletes.length],
      ["Jumlah Musim", snapshot.seasons.length],
      ["Jumlah Sesi Latihan", snapshot.training.length],
      ["Jumlah Sesi Tes", snapshot.sessions.length],
      ["Diekspor", formatDateTimeId(new Date())],
    ]);
    addSheet("Atlet", ["Nama", "Cabang", "L/P", "Tgl Lahir", "TB (cm)", "BB (kg)", "IMT"], snapshot.athletes.map((a) => [
      a.nama || "-", a.cabang_olahraga || "-", a.jenis_kelamin || "-", formatDateId(a.tgl_lahir),
      toNumber(a.tinggi_cm), toNumber(a.berat_kg), round(calcBMI(a.berat_kg, a.tinggi_cm), 1),
    ]));
    addSheet("Musim & Program", ["Musim", "Mulai", "Selesai", "Fase", "Minggu", "Sesi Latihan"], snapshot.seasons.map((s) => [
      s.nama || s.name || "-", formatDateId(s.start_date), formatDateId(s.end_date),
      snapshot.phases.filter((p) => p.season_id === s.id).length,
      snapshot.weeks.filter((w) => w.season_id === s.id).length,
      snapshot.training.filter((t) => t.season_id === s.id).length,
    ]));
    addSheet("Sesi Latihan", ["Tanggal", "Musim", "Atlet/Tim", "Judul", "Status", "Beban"], snapshot.training.map((t) => [
      formatDateId(t.session_date), snapshot.seasons.find((s) => s.id === t.season_id)?.nama || "-",
      t.athletes?.nama || "Tim", t.judul || t.judul_sesi || t.title || "-", t.status || "-", toNumber(t.training_load),
    ]));
    addSheet("Progres Tes", ["Tanggal", "Atlet", "Kategori", "Nama Tes", "Nilai", "Satuan", "Catatan"],
      snapshot.sessions.flatMap((s) => (s.test_items || []).map((it) => [
        formatDateId(s.tanggal_tes), s.athletes?.nama || "-", CATEGORY_BY_KEY[it.kategori]?.label || it.kategori || "-",
        it.nama_tes || "-", toNumber(it.nilai), it.satuan || "-", s.catatan || "-",
      ])));
    addSheet("Target KPI", ["Musim", "Atlet", "Tes", "Target", "Satuan", "Arah"], (snapshot.targets || []).map((t) => [
      snapshot.seasons.find((s) => s.id === t.season_id)?.nama || "-",
      snapshot.athletes.find((a) => a.id === t.athlete_id)?.nama || "-",
      t.nama_tes || t.test_key || "-", toNumber(t.target_value), t.satuan || "-", t.arah || "-",
    ]));
    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `detail-pelatih-${sanitizeFilename(profile?.nama_pelatih || email || "pelatih", "pelatih")}.xlsx`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast("Export Excel detail pelatih selesai.", "success");
  } catch (err) {
    toast(`Gagal export Excel: ${safeErr(err)}`, "error");
  }
}

async function loadAdminUsers() {
  if (!isAdmin()) return;
  setAdminMessage("Memuat daftar akun...");
  try {
    const res = await adminAction({ action: "list" });
    state.adminUsers = res?.users || [];
    renderAdminUsers();
    setAdminMessage("");
  } catch (err) {
    console.warn("adminAction list gagal, fallback ke profiles:", err);
    try {
      const profiles = await listProfiles();
      const athletes = state.athletes?.length ? state.athletes : await listAthletes().catch(() => []);
      const counts = new Map();
      for (const a of athletes || []) counts.set(a.user_id, (counts.get(a.user_id) || 0) + 1);
      state.adminUsers = (profiles || []).map((p) => ({
        id: p.id,
        email: null,
        nama_pelatih: p.nama_pelatih || null,
        role: p.id === state.user?.id ? state.role : "coach",
        status: p.status || "aktif",
        created_at: p.created_at || null,
        last_sign_in_at: null,
        athlete_count: counts.get(p.id) || 0,
      }));
      renderAdminUsers();
      setAdminMessage("Mode fallback: daftar ditampilkan dari profil. Untuk email/reset/nonaktifkan/hapus, deploy ulang Edge Function admin-users.", "info");
    } catch (fallbackErr) {
      const msg = safeErr(err);
      setAdminMessage(`Gagal memuat akun: ${msg}. Pastikan Edge Function 'admin-users' sudah di-deploy dan SQL admin_roles.sql sudah dijalankan.`, "error");
      const tbody = $("admin-users-tbody");
      if (tbody) tbody.innerHTML = '<tr><td colspan="7" class="muted center">Gagal memuat.</td></tr>';
    }
  }
}

async function onAdminUserAction(e) {
  const btn = e.target.closest("[data-admin-action]");
  if (!btn || !isAdmin()) return;
  const action = btn.dataset.adminAction;
  const id = btn.dataset.id;
  const email = btn.dataset.email || "";
  if (!id) return;
  try {
    if (action === "view") {
      btn.disabled = true;
      await openCoachDetail(id, email);
      return;
    }
    if (action === "reset") {
      if (!confirm(`Kirim link reset sandi ke ${email}?`)) return;
      btn.disabled = true;
      await adminAction({ action: "send-reset", targetUserId: id, redirectTo: window.location.origin + window.location.pathname });
      toast("Link reset sandi dikirim.", "success");
    } else if (action === "deactivate") {
      if (!confirm(`Nonaktifkan akun ${email}? Pengguna ini tidak akan bisa login.`)) return;
      btn.disabled = true;
      await adminAction({ action: "deactivate", targetUserId: id });
      toast("Akun dinonaktifkan.", "success");
      await loadAdminUsers();
    } else if (action === "activate") {
      btn.disabled = true;
      await adminAction({ action: "activate", targetUserId: id });
      toast("Akun diaktifkan kembali.", "success");
      await loadAdminUsers();
    } else if (action === "delete") {
      const typed = prompt(`HAPUS PERMANEN akun ${email} beserta seluruh datanya?\n\nTindakan ini tidak bisa dibatalkan. Ketik email akun untuk konfirmasi:`);
      if (typed === null) return;
      if (typed.trim().toLowerCase() !== String(email).toLowerCase()) {
        toast("Email konfirmasi tidak cocok. Aksi dibatalkan.", "error");
        return;
      }
      btn.disabled = true;
      await adminAction({ action: "delete", targetUserId: id, confirmEmail: typed.trim() });
      toast("Akun dihapus.", "success");
      await loadAdminUsers();
    }
  } catch (err) {
    toast(`Aksi admin gagal: ${safeErr(err)}`, "error");
  } finally {
    btn.disabled = false;
  }
}

async function bootAppForUser(user) {
  setUserUI(user);
  showAppShell();
  setGlobalMessage("Memuat data...", "info");
  try {
    await refreshAll(); // memuat role + profil pelatih + data
    if (isAdmin()) void loadAdminUsers();
    setGlobalMessage("");
    // default page
    goToPage("dashboard");
    // init form defaults
    $("session-date").value = fmtDateInput(new Date());
    initTestPicker();
    syncSessionAthleteOptions();
    updateSessionBmiPreview();
  } catch (err) {
    console.error(err);
    setGlobalMessage(`Gagal memuat data: ${safeErr(err)}. Pastikan schema.sql sudah dijalankan di Supabase.`, "error");
  }
}

function consumeAuthCallbackMessage() {
  try {
    const url = new URL(window.location.href);
    const hash = new URLSearchParams((url.hash || "").replace(/^#/, ""));
    const pick = (...keys) => {
      for (const k of keys) {
        const v = url.searchParams.get(k) || hash.get(k);
        if (v) return v;
      }
      return "";
    };
    const err = pick("error_description", "error", "message");
    const errCode = pick("error_code");
    const type = pick("type");
    const hasCode = !!pick("code");
    const hasToken = !!hash.get("access_token");
    if (err || errCode) {
      const msg = decodeURIComponent(String(err || "").replace(/\+/g, " ")).trim() || "Link autentikasi tidak valid.";
      setAuthMessage(msg, "error");
      window.history.replaceState({}, document.title, window.location.pathname);
      return;
    }
    if (hasCode || hasToken) {
      // Jangan hapus code/token sebelum supabase-js sempat memproses callback.
      setTimeout(() => {
        const current = new URL(window.location.href);
        if (current.search || current.hash) {
          window.history.replaceState({}, document.title, current.pathname);
        }
      }, 4000);
      return;
    }
    if (type === "signup" || type === "recovery") {
      setAuthMessage(
        type === "signup"
          ? "Email berhasil dikonfirmasi. Silakan masuk."
          : "Link reset terbuka. Silakan buat kata sandi baru.",
        "success",
      );
      setTimeout(() => window.history.replaceState({}, document.title, url.pathname), 0);
      return;
    }
  } catch (_) {
    // abaikan parsing URL
  }
}

async function init() {
  bindEvents();
  initTestPicker();
  $("session-date").value = fmtDateInput(new Date());
  consumeAuthCallbackMessage();

  if (!isSupabaseConfigured()) {
    show($("auth-config-warning"), true);
    setAuthMessage("Isi konfigurasi Supabase di js/config.js terlebih dahulu.", "error");
    showAuthScreen();
    return;
  }

  show($("auth-config-warning"), false);

  // listen auth changes
  onAuthStateChange(async (session, event) => {
    const user = session?.user || null;
    if (event === "PASSWORD_RECOVERY") {
      showAuthScreen();
      showResetPasswordForm();
      if (user) { state.user = user; setUserUI(user); }
      return;
    }
    if (user) {
      // avoid double boot
      if (!state.user || state.user.id !== user.id) {
        await bootAppForUser(user);
      } else {
        setUserUI(user);
      }
    } else {
      state.user = null;
      state.role = "coach";
      state.adminUsers = [];
      state.athletes = [];
      state.sessions = [];
      state.items = [];
      state.seasons = [];
      state.selectedSeasonId = "";
      state.selectedPlanningSport = "";
      state.selectedAnalysisSeasonId = "";
      state.planningItems = [];
      state.seasonPhases = [];
      state.seasonAthletes = [];
      state.seasonTemplates = [];
      state.seasonTargets = [];
      state.seasonWeeks = [];
      state.biomotorBlocks = [];
      state.seasonEvents = [];
      state.trainingSessions = [];
      state.athleteProfiles = [];
      state.programAthleteFilter = "";
      state.programStatusFilter = "";
      state.selectedProfileAthleteId = "";
      destroyTrendChart();
      showAuthScreen();
    }
  });

  // initial session check
  try {
    const session = await getSession();
    if (session?.user) {
      // onAuthStateChange bisa lebih dulu terpicu; hindari boot ganda.
      if (!state.user || state.user.id !== session.user.id) {
        await bootAppForUser(session.user);
      }
    } else {
      showAuthScreen();
    }
  } catch (err) {
    console.error(err);
    showAuthScreen();
    setAuthMessage(`Gagal memeriksa sesi: ${safeErr(err)}`, "error");
  }
}

init();

