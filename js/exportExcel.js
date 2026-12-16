// ==========================================================
// SIPATRA - Export Excel berwarna (.xlsx)
// Dipakai untuk: Riwayat Tes (satu sheet per atlet) dan
// Kalender Periodisasi (satu musim per file).
// ExcelJS dimuat dari CDN hanya saat tombol export diklik.
// ==========================================================

import { CATEGORY_BY_KEY, getOptionByTestKey } from "./tests.js";
import { evaluateTrend } from "./calc.js";
import {
  BIOMOTOR_ROWS,
  layoutBiomotorRow,
  groupConsecutiveWeeks,
  phasePeriodLabel,
  PHASE_LABEL_MAP,
  shortMonthLabel,
  formatWeekRangeLabel,
  eventsForWeek,
  eventResultCount,
  SEASON_EVENT_LABELS,
} from "./periodization.js";

const EXCELJS_CDN = "https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js";

/* ---------- Palet Dark Navy Slate (samakan dengan UI aplikasi) ---------- */
const INK = "#0F172A";
const SLATE = "#1E293B";
const MUTED = "#94A3B8";
const LINE = "#334155";
const OFF_WHITE = "#F8FAFC";
const LIGHT_GRAY = "#F1F5F9";
const PAPER = "#FFFFFF";

export const PERIOD_COLORS = {
  "Persiapan": "#2563EB",
  "Pra-Kompetisi": "#9333EA",
  "Kompetisi": "#9333EA",
  "Transisi": "#059669",
};

export const PHASE_COLORS = {
  general_prep: "#3B82F6",
  specific_prep: "#0284C7",
  pre_competition: "#A855F7",
  taper_peaking: "#F59E0B",
  competition_main: "#E11D48",
  transition: "#10B981",
};
export const PHASE_SHORT_LABELS = {
  general_prep: "UMUM",
  specific_prep: "KHUSUS",
  pre_competition: "PRA-KOMP",
  taper_peaking: "TAPER",
  competition_main: "KOMPETISI",
  transition: "TRANSISI",
};
const TREND_STYLES = {
  membaik: { fill: "#DBEAFE", font: "#0F172A" },
  menurun: { fill: "#FEE2E2", font: "#0F172A" },
  stabil: { fill: "#F1F5F9", font: "#0F172A" },
  awal: { fill: "#F1F5F9", font: "#0F172A" },
};
const EVENT_COLORS = { tes: "#FBBF24", try_out: "#38BDF8", try_in: "#38BDF8", competition: "#FBBF24" };
const EVENT_SHORT = { tes: "T", try_out: "TO", try_in: "TI" };
const EVENT_LIGHT = { tes: INK, try_out: INK, try_in: INK };
const TRANSITION_FILL = "#065F46";
const TRANSITION_TEXT = "#6EE7B7";

// Baris biomotor: dark tinted background + teks terang senada.
const BIOMOTOR_STYLES = {
  kekuatan: { fill: "#422006", text: "#FBBF24" },
  kecepatan: { fill: "#083344", text: "#38BDF8" },
  daya_tahan: { fill: "#172554", text: "#60A5FA" },
  fleksibilitas: { fill: "#064E3B", text: "#34D399" },
  mental: { fill: "#3B0764", text: "#C084FC" },
};

// Pasangan teks eksplisit agar kontras selalu sesuai spesifikasi.
const TEXT_ON = {
  "#0F172A": "#F8FAFC",
  "#111827": "#94A3B8",
  "#172554": "#93C5FD",
  "#1D4ED8": "#FFFFFF",
  "#2563EB": "#FFFFFF",
  "#9333EA": "#FFFFFF",
  "#059669": "#FFFFFF",
  "#3B82F6": "#FFFFFF",
  "#0284C7": "#FFFFFF",
  "#A855F7": "#FFFFFF",
  "#F59E0B": "#FFFFFF",
  "#E11D48": "#FFFFFF",
  "#10B981": "#FFFFFF",
  "#38BDF8": "#0F172A",
  "#F43F5E": "#FFFFFF",
  "#9F1239": "#FFFFFF",
  "#422006": "#FBBF24",
  "#083344": "#38BDF8",
  "#064E3B": "#34D399",
  "#3B0764": "#C084FC",
  "#065F46": "#6EE7B7",
  "#F8FAFC": "#0F172A",
  "#FFFFFF": "#0F172A",
};

const HEADER_FILL = INK;
const SUBHEADER_FILL = SLATE;
const LINE_COLOR = LINE;
const EMPTY_FILL = PAPER;
const TEXT_DARK = "#0F172A";
const TEXT_LIGHT = "#FFFFFF";
const MUTED_TEXT = MUTED;

/* ==========================================================
   HELPERS UMUM
   ========================================================== */
function hexToArgb(hex, fallback = "FF0F172A") {
  const raw = String(hex || "").replace("#", "").trim();
  if (/^[0-9a-f]{6}$/i.test(raw)) return `FF${raw.toUpperCase()}`;
  if (/^[0-9a-f]{8}$/i.test(raw)) return raw.toUpperCase();
  return fallback;
}

// Campur warna dengan putih. ratio = porsi putih (0 = warna asli, 1 = putih).
function blendHex(hex, ratio = 0.8) {
  const raw = String(hex || "").replace("#", "");
  if (!/^[0-9a-f]{6}$/i.test(raw)) return "#F1F5F9";
  const channels = [0, 2, 4].map((index) => parseInt(raw.slice(index, index + 2), 16));
  const mixed = channels.map((value) => Math.round(value + (255 - value) * ratio));
  return `#${mixed.map((value) => value.toString(16).padStart(2, "0")).join("")}`;
}

function colLetter(index) {
  let number = Number(index);
  let out = "";
  while (number > 0) {
    const rem = (number - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    number = Math.floor((number - 1) / 26);
  }
  return out;
}

function contrastText(hex) {
  const raw = String(hex || "").replace("#", "");
  if (!/^[0-9a-f]{6}$/i.test(raw)) return TEXT_LIGHT;
  const r = parseInt(raw.slice(0, 2), 16) / 255;
  const g = parseInt(raw.slice(2, 4), 16) / 255;
  const b = parseInt(raw.slice(4, 6), 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.55 ? TEXT_DARK : TEXT_LIGHT;
}

function parseDateOnly(value) {
  if (!value) return null;
  const raw = String(value).slice(0, 10);
  const [y, m, d] = raw.split("-").map(Number);
  if (!y || !m || !d) return null;
  const dt = new Date(y, m - 1, d);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

export function formatDateId(value) {
  if (value instanceof Date) {
    return value.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
  }
  const dt = parseDateOnly(value);
  if (!dt) return "-";
  return dt.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
}

function todayIso() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function dateStamp() {
  return todayIso();
}

export function sanitizeFilename(name, fallback = "sipatra") {
  const cleaned = String(name || "")
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || fallback;
}

// Nama sheet Excel: maks 31 karakter, tanpa []:*?/\, dan unik.
export function sanitizeSheetName(name, used = new Set()) {
  const usedSet = used instanceof Set ? used : new Set(used || []);
  const base = String(name || "Sheet")
    .replace(/[\[\]:*?/\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 31) || "Sheet";
  let candidate = base;
  let counter = 2;
  while (usedSet.has(candidate.toLowerCase())) {
    const suffix = ` (${counter})`;
    candidate = `${base.slice(0, 31 - suffix.length)}${suffix}`;
    counter += 1;
  }
  usedSet.add(candidate.toLowerCase());
  return candidate;
}

function isCurrentWeek(week) {
  const today = todayIso();
  if (!today || !week?.start_date || !week?.end_date) return false;
  return String(week.start_date).slice(0, 10) <= today && String(week.end_date).slice(0, 10) >= today;
}

/* ==========================================================
   RIWAYAT TES - penyusun baris (pure, bisa dites)
   ========================================================== */
function compareHistoryRows(a, b) {
  const da = new Date(a.tanggal || 0).getTime();
  const db = new Date(b.tanggal || 0).getTime();
  if (da !== db) return da - db;
  const sa = new Date(a.sessionCreatedAt || a.createdAt || 0).getTime();
  const sb = new Date(b.sessionCreatedAt || b.createdAt || 0).getTime();
  if (sa !== sb) return sa - sb;
  return new Date(a.itemCreatedAt || a.createdAt || 0).getTime() - new Date(b.itemCreatedAt || b.createdAt || 0).getTime();
}

export function buildHistoryRowsByAthlete({ sessions = [], athletes = [], season = null, athleteIds = null } = {}) {
  const athleteMap = new Map((athletes || []).map((athlete) => [athlete.id, athlete]));
  const selected = athleteIds ? new Set(athleteIds) : null;
  const seasonStart = season?.start_date ? String(season.start_date).slice(0, 10) : null;
  const seasonEnd = season?.end_date ? String(season.end_date).slice(0, 10) : null;
  const byAthlete = new Map();

  for (const session of sessions || []) {
    const athleteId = session?.athlete_id;
    if (!athleteId) continue;
    if (selected && !selected.has(athleteId)) continue;
    const date = String(session.tanggal_tes || "").slice(0, 10);
    if (!date) continue;
    if (seasonStart && date < seasonStart) continue;
    if (seasonEnd && date > seasonEnd) continue;
    const athlete = session.athletes || athleteMap.get(athleteId) || null;
    const items = Array.isArray(session.test_items) ? session.test_items : [];
    if (!items.length) continue;

    let entry = byAthlete.get(athleteId);
    if (!entry) {
      entry = {
        athleteId,
        athleteName: athlete?.nama || "Atlet",
        cabang: athlete?.cabang_olahraga || "",
        rows: [],
      };
      byAthlete.set(athleteId, entry);
    }

    for (const item of items) {
      const option = getOptionByTestKey(item.test_key);
      entry.rows.push({
        sessionId: session.id,
        tanggal: date,
        createdAt: session.created_at || "",
        sessionCreatedAt: session.created_at || "",
        itemCreatedAt: item.created_at || "",
        testKey: item.test_key,
        kategoriKey: item.kategori,
        kategoriLabel: CATEGORY_BY_KEY[item.kategori]?.label || item.kategori || "-",
        namaTes: item.nama_tes || "-",
        nilai: item.nilai,
        satuan: item.satuan || "",
        arah: item.arah,
        arahLabel: option?.directionLabel
          || (item.arah === "lower_better"
            ? "Makin kecil makin baik"
            : item.arah === "higher_better"
              ? "Makin besar makin baik"
              : "-"),
        catatan: session.catatan || "",
      });
    }
  }

  const groups = [...byAthlete.values()].map((entry) => {
    entry.rows.sort(compareHistoryRows);
    const previous = new Map();
    entry.rows = entry.rows.map((row) => {
      const key = row.testKey || row.namaTes;
      const prev = previous.has(key) ? previous.get(key) : null;
      const trend = evaluateTrend(row.nilai, prev, row.arah);
      previous.set(key, row.nilai);
      return {
        ...row,
        trendStatus: trend.status,
        trendLabel: trend.label,
        delta: trend.delta,
        pct: trend.pct,
      };
    });
    return entry;
  });

  return groups.sort((a, b) => a.athleteName.localeCompare(b.athleteName, "id"));
}

/* ==========================================================
   KALENDER PERIODISASI - penyusun model (pure, bisa dites)
   ========================================================== */
function positionsOf(weeks) {
  return new Map((weeks || []).map((week, index) => [week, index + 1]));
}

function withPositions(groups, positionMap) {
  return (groups || []).map((group) => ({
    ...group,
    startPos: positionMap.get(group.weeks[0]) || 1,
    endPos: positionMap.get(group.weeks[group.weeks.length - 1]) || 1,
  }));
}

function weekForDate(weeks, date) {
  const iso = String(date || "").slice(0, 10);
  if (!iso) return null;
  return (weeks || []).find((week) => week.start_date && week.end_date && week.start_date <= iso && week.end_date >= iso) || null;
}

export function buildCalendarModel({ season = null, weeks = [], blocks = [], events = [] } = {}) {
  const list = weeks || [];
  const positionMap = positionsOf(list);
  const weekPosByIndex = new Map(list.map((week, index) => [Number(week.week_index), index + 1]));
  const competitionWeek = weekForDate(list, season?.competition_date)?.week_index || null;

  const monthGroups = withPositions(groupConsecutiveWeeks(list, (week) => String(week.start_date || "").slice(0, 7)), positionMap);
  const periodGroups = withPositions(groupConsecutiveWeeks(list, (week) => week.periode || ""), positionMap);
  const phaseGroups = withPositions(groupConsecutiveWeeks(list, (week) => week.phase_type || ""), positionMap);
  const mesoGroups = withPositions(groupConsecutiveWeeks(list, (week) => week.mesocycle_label || ""), positionMap);

  const biomotorRows = BIOMOTOR_ROWS.map((row) => ({
    key: row.key,
    label: row.label,
    accent: row.accent,
    cells: layoutBiomotorRow((blocks || []).filter((block) => block.biomotor === row.key), list.length).map((cell) => (
      cell.type === "block"
        ? { ...cell, startPos: weekPosByIndex.get(cell.startWeek) || cell.startWeek, endPos: weekPosByIndex.get(cell.endWeek) || cell.endWeek }
        : cell
    )),
  }));

  const eventCells = list.map((week) => {
    const rows = eventsForWeek(events, week);
    const counts = new Map();
    for (const event of rows) counts.set(event.type, (counts.get(event.type) || 0) + 1);
    const markers = [...counts.entries()].map(([type, count]) => ({
      type,
      count,
      text: `${EVENT_SHORT[type] || type}${count > 1 ? `×${count}` : ""}`,
    }));
    if (Number(week.week_index) === Number(competitionWeek)) markers.push({ type: "competition", count: 1, text: "★" });
    return {
      weekIndex: week.week_index,
      markers,
      events: rows,
    };
  });

  return {
    weekCount: list.length,
    weeks: list,
    competitionWeek,
    monthGroups,
    periodGroups,
    phaseGroups,
    mesoGroups,
    biomotorRows,
    eventCells,
  };
}

export function buildPhaseSheetRows(phases = [], weeks = []) {
  return (phases || []).map((phase, index) => {
    const start = String(phase.start_date || "").slice(0, 10);
    const end = String(phase.end_date || "").slice(0, 10);
    const weekCount = (weeks || []).filter((week) => week.start_date <= end && week.end_date >= start).length;
    return {
      no: index + 1,
      phaseType: phase.phase_type,
      name: phase.name || PHASE_LABEL_MAP[phase.phase_type] || phase.phase_type || "Fase",
      periode: phasePeriodLabel(phase.phase_type),
      start,
      end,
      weekCount,
      focus: phase.focus_text || "",
      volume: phase.volume_level || "",
      intensity: phase.intensity_level || "",
      notes: phase.notes || "",
    };
  });
}

export function buildEventSheetRows(events = [], items = []) {
  return (events || []).map((event) => {
    const resultCount = event.type === "tes" ? eventResultCount(event, items) : 0;
    return {
      type: event.type,
      label: SEASON_EVENT_LABELS[event.type] || event.type,
      title: event.title || "",
      start: event.startDate,
      end: event.endDate,
      status: event.type === "tes" ? (resultCount > 0 ? "Terlaksana" : "Rencana") : "Agenda",
      resultCount,
      notes: event.notes || "",
    };
  });
}

/* ==========================================================
   EXCELJS (CDN, hanya saat dipakai)
   ========================================================== */
let excelJsPromise = null;

export function loadExcelJs() {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Export Excel hanya bisa dijalankan di browser."));
  }
  if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
  if (!excelJsPromise) {
    excelJsPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = EXCELJS_CDN;
      script.async = true;
      script.onload = () => {
        if (window.ExcelJS) resolve(window.ExcelJS);
        else reject(new Error("Pustaka Excel tidak tersedia setelah dimuat."));
      };
      script.onerror = () => {
        excelJsPromise = null;
        reject(new Error("Gagal memuat pustaka Excel. Periksa koneksi internet lalu coba lagi."));
      };
      document.head.appendChild(script);
    });
  }
  return excelJsPromise;
}

/* ---------- Styling helper ---------- */
function applyStyle(cell, {
  fill = null,
  font = TEXT_DARK,
  size = 10,
  bold = false,
  italic = false,
  align = "left",
  valign = "middle",
  wrapText = false,
  numFmt = null,
  border = null,
} = {}) {
  if (fill) {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: hexToArgb(fill) } };
  }
  cell.font = {
    name: "Calibri",
    size,
    bold,
    italic,
    color: { argb: hexToArgb(font) },
  };
  cell.alignment = { horizontal: align, vertical: valign, wrapText };
  if (numFmt) cell.numFmt = numFmt;
  if (border) cell.border = border;
}

function thinBorder(color = LINE_COLOR) {
  const side = { style: "thin", color: { argb: hexToArgb(color) } };
  return { top: side, left: side, bottom: side, right: side };
}

function mergeStyled(sheet, row, left, right, value, options = {}) {
  if (right > left) sheet.mergeCells(row, left, row, right);
  for (let col = left; col <= right; col += 1) {
    applyStyle(sheet.getCell(row, col), options);
  }
  sheet.getCell(row, left).value = value;
}

function writeLabel(sheet, row, label, options = {}) {
  const cell = sheet.getCell(row, 1);
  cell.value = label;
  applyStyle(cell, {
    fill: options.fill || "#111827",
    font: options.font || "#94A3B8",
    bold: options.bold ?? true,
    size: options.size || 9,
    align: options.align || "left",
    border: thinBorder(),
  });
}

async function downloadWorkbook(workbook, filename) {
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/* ==========================================================
   EXPORT: RIWAYAT TES
   ========================================================== */
export async function exportHistoryExcel({
  sessions = [],
  athletes = [],
  season = null,
  athleteIds = null,
  filename = null,
} = {}) {
  const ExcelJS = await loadExcelJs();
  const groups = buildHistoryRowsByAthlete({ sessions, athletes, season, athleteIds });
  if (!groups.length) {
    throw new Error("Tidak ada riwayat tes untuk atlet/musim yang dipilih.");
  }

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "SIPATRA";
  workbook.created = new Date();
  const usedNames = new Set();
  const seasonLabel = season
    ? `${season.nama_musim || "Musim"} (${formatDateId(season.start_date)} - ${formatDateId(season.end_date)})`
    : "Semua musim";

  for (const group of groups) {
    const sheet = workbook.addWorksheet(sanitizeSheetName(`Riwayat - ${group.athleteName}`, usedNames), {
      views: [{ state: "frozen", ySplit: 5 }],
    });
    const totalCols = 8;
    const headers = ["Tanggal", "Kategori", "Jenis Tes", "Nilai", "Satuan", "Arah", "Tren", "Catatan"];

    mergeStyled(sheet, 1, 1, totalCols, "SIPATRA • RIWAYAT TES", {
      fill: HEADER_FILL, font: TEXT_LIGHT, size: 14, bold: true,
    });
    sheet.getRow(1).height = 26;
    mergeStyled(sheet, 2, 1, totalCols, `Atlet: ${group.athleteName}${group.cabang ? `  •  Cabang: ${group.cabang}` : ""}`, {
      fill: SUBHEADER_FILL, font: TEXT_LIGHT, size: 11, bold: true,
    });
    sheet.getRow(2).height = 20;
    mergeStyled(sheet, 3, 1, totalCols, `Musim: ${seasonLabel}  •  Diekspor: ${formatDateId(new Date())}`, {
      font: MUTED_TEXT, size: 9,
    });
    sheet.getRow(3).height = 16;
    sheet.getRow(4).height = 6;

    headers.forEach((header, index) => {
      const cell = sheet.getCell(5, index + 1);
      cell.value = header;
      applyStyle(cell, {
        fill: SUBHEADER_FILL,
        font: TEXT_LIGHT,
        bold: true,
        size: 10,
        align: index === 3 || index === 4 ? "center" : "left",
        border: thinBorder(HEADER_FILL),
      });
    });
    sheet.getRow(5).height = 22;

    group.rows.forEach((row, index) => {
      const rowNo = 6 + index;
      const values = [
        formatDateId(row.tanggal),
        row.kategoriLabel,
        row.namaTes,
        row.nilai,
        row.satuan,
        row.arahLabel,
        row.trendLabel,
        row.catatan,
      ];
      values.forEach((value, colIndex) => {
        const cell = sheet.getCell(rowNo, colIndex + 1);
        cell.value = value === null || value === undefined ? "" : value;
        if (colIndex === 3 && typeof value === "number") cell.numFmt = "0.##";
        const isCategory = colIndex === 1;
        applyStyle(cell, {
          fill: isCategory ? LIGHT_GRAY : (index % 2 ? OFF_WHITE : PAPER),
          font: TEXT_DARK,
          bold: isCategory,
          size: 9.5,
          align: colIndex === 3 || colIndex === 4 ? "center" : "left",
          wrapText: colIndex === 2 || colIndex === 5 || colIndex === 7,
          border: thinBorder(),
        });
      });
      const trendStyle = TREND_STYLES[row.trendStatus] || TREND_STYLES.awal;
      applyStyle(sheet.getCell(rowNo, 7), {
        fill: trendStyle.fill,
        font: trendStyle.font,
        bold: true,
        size: 9.5,
        align: "center",
        border: thinBorder(),
      });
      sheet.getRow(rowNo).height = 17;
    });

    const widths = [14, 16, 30, 9, 9, 22, 10, 30];
    widths.forEach((width, index) => { sheet.getColumn(index + 1).width = width; });
    sheet.autoFilter = {
      from: { row: 5, column: 1 },
      to: { row: 5 + group.rows.length, column: totalCols },
    };
  }

  const name = filename || `SIPATRA-Riwayat-Tes-${dateStamp()}.xlsx`;
  await downloadWorkbook(workbook, sanitizeFilename(name, "SIPATRA-Riwayat-Tes.xlsx"));
  return {
    sheets: groups.length,
    rows: groups.reduce((total, group) => total + group.rows.length, 0),
  };
}

/* ==========================================================
   EXPORT: KALENDER PERIODISASI
   ========================================================== */
function loadFill(value, kind = "volume") {
  if (value === null || value === undefined || value === "") return INK;
  const num = Number(value);
  if (!Number.isFinite(num)) return INK;
  if (kind === "intensity") {
    if (num >= 85) return "#E11D48";
    if (num >= 80) return "#F43F5E";
    if (num >= 50) return "#9F1239";
    return SLATE;
  }
  if (num >= 80) return "#38BDF8";
  if (num >= 50) return "#0369A1";
  return SLATE;
}

function loadTextColor(value, kind = "volume") {
  const num = Number(value);
  if (!Number.isFinite(num)) return MUTED;
  if (kind === "intensity") return num >= 50 ? "#FFFFFF" : "#FDA4AF";
  if (num >= 80) return "#0F172A";
  if (num >= 50) return "#FFFFFF";
  return "#93C5FD";
}

function textOn(fill) {
  const key = String(fill || "").toUpperCase();
  return TEXT_ON[key] || contrastText(fill);
}

export async function exportPeriodizationExcel({
  season = null,
  weeks = [],
  phases = [],
  blocks = [],
  events = [],
  items = [],
  filename = null,
} = {}) {
  const ExcelJS = await loadExcelJs();
  const model = buildCalendarModel({ season, weeks, blocks, events });
  if (!model.weekCount) {
    throw new Error("Belum ada minggu pada musim ini. Klik \"Buat/Perbarui Minggu\" terlebih dahulu.");
  }

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "SIPATRA";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Kalender", {
    views: [{ state: "frozen", xSplit: 1, showGridLines: false, zoomScale: 80 }],
  });
  const totalCols = 1 + model.weekCount;
  const seasonTitle = season
    ? `${season.nama_musim || "Musim"}  •  ${season.cabang_olahraga || "-"}  •  ${formatDateId(season.start_date)} - ${formatDateId(season.end_date)}`
    : "Musim";
  const competitionLine = season?.competition_date
    ? `  •  Kompetisi: ${formatDateId(season.competition_date)}${season.competition_name ? ` (${season.competition_name})` : ""}`
    : "";

  mergeStyled(sheet, 1, 1, totalCols, "SIPATRA • KALENDER PERIODISASI", {
    fill: INK, font: OFF_WHITE, size: 14, bold: true, border: thinBorder(),
  });
  sheet.getRow(1).height = 26;
  mergeStyled(sheet, 2, 1, totalCols, `${seasonTitle}${competitionLine}`, {
    fill: INK, font: OFF_WHITE, size: 10, bold: true, border: thinBorder(),
  });
  sheet.getRow(2).height = 20;
  mergeStyled(sheet, 3, 1, totalCols, `Diekspor: ${formatDateId(new Date())}  •  ${model.weekCount} minggu`, {
    fill: INK, font: OFF_WHITE, size: 9, border: thinBorder(),
  });
  sheet.getRow(3).height = 16;

  let row = 4;

  // Bulan
  writeLabel(sheet, row, "Bulan");
  model.monthGroups.forEach((group) => {
    mergeStyled(sheet, row, 1 + group.startPos, 1 + group.endPos, shortMonthLabel(group.rawKey), {
      fill: "#172554", font: "#93C5FD", bold: true, size: 8, align: "center", border: thinBorder(),
    });
  });
  sheet.getRow(row).height = 16;
  row += 1;

  // Minggu
  writeLabel(sheet, row, "Minggu");
  model.weeks.forEach((week, index) => {
    const cell = sheet.getCell(row, 2 + index);
    cell.value = week.week_index;
    applyStyle(cell, {
      fill: "#1D4ED8",
      font: "#FFFFFF",
      bold: true,
      size: 8,
      align: "center",
      border: thinBorder(),
    });
  });
  sheet.getRow(row).height = 15;
  row += 1;

  // Tanggal
  writeLabel(sheet, row, "Tanggal");
  model.weeks.forEach((week, index) => {
    const cell = sheet.getCell(row, 2 + index);
    cell.value = formatWeekRangeLabel(week.start_date, week.end_date);
    applyStyle(cell, {
      fill: "#1E293B",
      font: "#CBD5E1",
      size: 6.5,
      align: "center",
      wrapText: true,
      border: thinBorder(),
    });
  });
  sheet.getRow(row).height = 22;
  row += 1;

  // Periode
  writeLabel(sheet, row, "Periode");
  model.periodGroups.forEach((group) => {
    const label = group.rawKey === "__empty" ? "—" : group.rawKey;
    const fill = PERIOD_COLORS[label] || OFF_WHITE;
    mergeStyled(sheet, row, 1 + group.startPos, 1 + group.endPos, label, {
      fill,
      font: textOn(fill),
      bold: true,
      size: 8,
      align: "center",
      border: thinBorder(),
    });
  });
  sheet.getRow(row).height = 18;
  row += 1;

  // Fase
  writeLabel(sheet, row, "Fase");
  for (const group of model.phaseGroups) {
    const label = group.rawKey === "__empty" ? "—" : (PHASE_SHORT_LABELS[group.rawKey] || group.rawKey);
    const fill = PHASE_COLORS[group.rawKey] || LIGHT_GRAY;
    mergeStyled(sheet, row, 1 + group.startPos, 1 + group.endPos, label, {
      fill, font: textOn(fill), bold: true, size: 8, align: "center", border: thinBorder(),
    });
  }
  sheet.getRow(row).height = 18;
  row += 1;

  // Agenda tes & kompetisi
  writeLabel(sheet, row, "Tes & Kom");
  model.eventCells.forEach((entry, index) => {
    const cell = sheet.getCell(row, 2 + index);
    const text = entry.markers.map((marker) => marker.text).join(" ");
    cell.value = text;
    const hasTes = entry.markers.some((marker) => marker.type === "tes" || marker.type === "competition");
    const hasTry = entry.markers.some((marker) => marker.type === "try_out" || marker.type === "try_in");
    applyStyle(cell, {
      fill: INK,
      font: hasTes ? "#FBBF24" : hasTry ? "#38BDF8" : "#64748B",
      size: 7,
      bold: true,
      align: "center",
      wrapText: true,
      border: thinBorder(),
    });
    if (entry.events.length) {
      cell.note = {
        texts: [{ text: entry.events.map((event) => `${SEASON_EVENT_LABELS[event.type] || event.type}: ${event.title}`).join("\n") }],
      };
    }
  });
  sheet.getRow(row).height = 17;
  row += 1;

  // Mesocycle
  writeLabel(sheet, row, "Mesocycle");
  let mesoNo = 0;
  for (const group of model.mesoGroups) {
    if (group.rawKey === "__empty") {
      mergeStyled(sheet, row, 1 + group.startPos, 1 + group.endPos, "—", {
        fill: SLATE, font: OFF_WHITE, size: 8, align: "center", border: thinBorder(),
      });
      continue;
    }
    mesoNo += 1;
    mergeStyled(sheet, row, 1 + group.startPos, 1 + group.endPos, `MESO ${mesoNo} (${group.colspan}w)`, {
      fill: SLATE,
      font: OFF_WHITE,
      bold: true,
      size: 7,
      align: "center",
      border: thinBorder(),
    });
  }
  sheet.getRow(row).height = 16;
  row += 1;

  // Baris biomotor: pastel lembut, teks slate. Blok transisi memakai abu mist.
  const transitionWeeks = new Set(
    model.weeks
      .filter((week) => week.phase_type === "transition")
      .map((week) => Number(week.week_index)),
  );
  const isTransitionBlock = (block) => {
    const start = Number(block.startWeek);
    const end = Number(block.endWeek);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return false;
    for (let index = start; index <= end; index += 1) {
      if (!transitionWeeks.has(index)) return false;
    }
    return true;
  };

  model.biomotorRows.forEach((biomotor) => {
    const rowStyle = BIOMOTOR_STYLES[biomotor.key] || { fill: SLATE, text: OFF_WHITE };
    const labelCell = sheet.getCell(row, 1);
    labelCell.value = biomotor.label;
    applyStyle(labelCell, {
      fill: rowStyle.fill,
      font: rowStyle.text,
      bold: true,
      size: 9,
      border: thinBorder(),
    });
    for (const cell of biomotor.cells) {
      if (cell.type === "empty") {
        applyStyle(sheet.getCell(row, 1 + cell.weekIndex), {
          fill: INK,
          border: thinBorder(),
        });
        continue;
      }
      const transition = isTransitionBlock(cell.block);
      const fill = transition ? TRANSITION_FILL : rowStyle.fill;
      const font = transition ? TRANSITION_TEXT : rowStyle.text;
      const left = 1 + cell.startPos;
      const right = 1 + cell.endPos;
      if (right > left) sheet.mergeCells(row, left, row, right);
      for (let col = left; col <= right; col += 1) {
        applyStyle(sheet.getCell(row, col), {
          fill,
          font,
          bold: true,
          size: 7,
          align: "center",
          wrapText: true,
          border: thinBorder(),
        });
      }
      sheet.getCell(row, left).value = cell.block.label;
    }
    sheet.getRow(row).height = 22;
    row += 1;
  });

  // Volume & intensitas per minggu
  const loadRowIndex = {};
  for (const kind of ["volume", "intensity"]) {
    const label = kind === "volume" ? "Volume (%)" : "Intensitas (%)";
    writeLabel(sheet, row, label, kind === "volume"
      ? { fill: INK, font: "#38BDF8" }
      : { fill: INK, font: "#FB7185" });
    model.weeks.forEach((week, index) => {
      const raw = kind === "volume" ? week.default_volume : week.default_intensity;
      const cell = sheet.getCell(row, 2 + index);
      cell.value = raw === null || raw === undefined || raw === "" ? "" : Number(raw);
      const fill = loadFill(raw, kind);
      applyStyle(cell, {
        fill,
        font: loadTextColor(raw, kind),
        bold: true,
        size: 7,
        align: "center",
        border: thinBorder(),
      });
    });
    loadRowIndex[kind] = row;
    sheet.getRow(row).height = 16;
    row += 1;
  }

  // Data bar pada baris Volume/Intensitas agar terbaca seperti kurva.
  for (const [kind, rowNo] of Object.entries(loadRowIndex)) {
    const color = kind === "intensity" ? "#F43F5E" : "#38BDF8";
    try {
      sheet.addConditionalFormatting({
        ref: `B${rowNo}:${colLetter(totalCols)}${rowNo}`,
        rules: [{
          type: "dataBar",
          minLength: 0,
          maxLength: 100,
          color: { argb: hexToArgb(color) },
          showValue: true,
          gradient: true,
          border: false,
          negativeBarColorSameAsPositive: true,
          direction: "leftToRight",
          cfvo: [{ type: "min" }, { type: "max" }],
        }],
      });
    } catch (err) {
      console.warn("Data bar Excel tidak didukung:", err);
    }
  }

  // Legenda warna (harus 100% sama dengan palet di atas)
  row += 1;
  const periodLegend = [];
  model.periodGroups.forEach((group) => {
    const text = group.rawKey === "__empty" ? "Tanpa periode" : group.rawKey;
    if (periodLegend.some((entry) => entry.text === text)) return;
    periodLegend.push({ text, color: PERIOD_COLORS[text] || OFF_WHITE });
  });
  const legendBlocks = [
    { label: "Periode", entries: periodLegend },
    { label: "Fase", entries: Object.keys(PHASE_COLORS).map((key) => ({ text: PHASE_SHORT_LABELS[key], color: PHASE_COLORS[key] })) },
    { label: "Biomotor", entries: BIOMOTOR_ROWS.map((entry) => ({ text: entry.label, color: (BIOMOTOR_STYLES[entry.key] || {}).fill || SLATE })) },
  ];
  for (const block of legendBlocks) {
    writeLabel(sheet, row, block.label);
    let col = 2;
    for (const entry of block.entries) {
      if (col > totalCols) break;
      const right = Math.min(totalCols, col + 1);
      mergeStyled(sheet, row, col, right, entry.text, {
        fill: entry.color,
        font: textOn(entry.color),
        bold: true,
        size: 7,
        align: "center",
        border: thinBorder(),
      });
      col += 2;
    }
    sheet.getRow(row).height = 15;
    row += 1;
  }

  sheet.getColumn(1).width = 22;
  for (let col = 2; col <= totalCols; col += 1) sheet.getColumn(col).width = 5.2;

  // Sheet fase
  const phaseRows = buildPhaseSheetRows(phases, model.weeks);
  if (phaseRows.length) {
    const phaseSheet = workbook.addWorksheet("Fase", { views: [{ state: "frozen", ySplit: 1 }] });
    const headers = ["#", "Fase", "Periode", "Mulai", "Selesai", "Minggu", "Fokus", "Volume", "Intensitas", "Catatan"];
    headers.forEach((header, index) => {
      const cell = phaseSheet.getCell(1, index + 1);
      cell.value = header;
      applyStyle(cell, { fill: SUBHEADER_FILL, font: TEXT_LIGHT, bold: true, size: 9, border: thinBorder(HEADER_FILL) });
    });
    phaseRows.forEach((phase, index) => {
      const rowNo = 2 + index;
      const values = [phase.no, phase.name, phase.periode, formatDateId(phase.start), formatDateId(phase.end), phase.weekCount, phase.focus, phase.volume, phase.intensity, phase.notes];
      const phaseColor = PHASE_COLORS[phase.phaseType] || "#94A3B8";
      const periodColor = PERIOD_COLORS[phase.periode] || "#94A3B8";
      values.forEach((value, colIndex) => {
        const cell = phaseSheet.getCell(rowNo, colIndex + 1);
        cell.value = value;
        const isPhase = colIndex === 1;
        const isPeriod = colIndex === 2;
        const periodFill = blendHex(periodColor, 0.72);
        applyStyle(cell, {
          fill: isPhase ? phaseColor : isPeriod ? periodFill : "#FFFFFF",
          font: isPhase ? contrastText(phaseColor) : isPeriod ? contrastText(periodFill) : TEXT_DARK,
          bold: isPhase || isPeriod,
          size: 9,
          wrapText: colIndex === 6 || colIndex === 9,
          border: thinBorder(),
        });
      });
      phaseSheet.getRow(rowNo).height = 17;
    });
    [5, 26, 12, 12, 12, 8, 40, 10, 10, 30].forEach((width, index) => { phaseSheet.getColumn(index + 1).width = width; });
  }

  // Sheet agenda
  const eventRows = buildEventSheetRows(events, items);
  if (eventRows.length) {
    const eventSheet = workbook.addWorksheet("Agenda Tes & Kompetisi", { views: [{ state: "frozen", ySplit: 1 }] });
    const headers = ["Tipe", "Judul", "Mulai", "Selesai", "Status", "Hasil (sesi)", "Catatan"];
    headers.forEach((header, index) => {
      const cell = eventSheet.getCell(1, index + 1);
      cell.value = header;
      applyStyle(cell, { fill: SUBHEADER_FILL, font: TEXT_LIGHT, bold: true, size: 9, border: thinBorder(HEADER_FILL) });
    });
    eventRows.forEach((event, index) => {
      const rowNo = 2 + index;
      const values = [event.label, event.title, formatDateId(event.start), formatDateId(event.end), event.status, event.resultCount || "", event.notes];
      values.forEach((value, colIndex) => {
        const cell = eventSheet.getCell(rowNo, colIndex + 1);
        cell.value = value;
        applyStyle(cell, {
          fill: colIndex === 0 ? (EVENT_LIGHT[event.type] || "#FFFFFF") : "#FFFFFF",
          font: colIndex === 0 ? (EVENT_COLORS[event.type] || TEXT_DARK) : TEXT_DARK,
          bold: colIndex === 0,
          size: 9,
          border: thinBorder(),
        });
      });
      eventSheet.getRow(rowNo).height = 17;
    });
    [12, 34, 12, 12, 12, 10, 30].forEach((width, index) => { eventSheet.getColumn(index + 1).width = width; });
  }

  const seasonSlug = sanitizeFilename(season?.nama_musim || "Musim");
  const name = filename || `SIPATRA-Periodisasi-${seasonSlug}-${dateStamp()}.xlsx`;
  await downloadWorkbook(workbook, sanitizeFilename(name, "SIPATRA-Periodisasi.xlsx"));
  return { weeks: model.weekCount, sheets: workbook.worksheets.length };
}
