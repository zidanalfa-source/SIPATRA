// ==========================================================
// SIPATRA - Periodization helpers
// Pure functions for the Annual Plan (season_weeks) and
// weekly aggregation used by the progress charts.
// ==========================================================

const MS_DAY = 86400000;

// Periode (macro grouping) derived from the 6 Bompa phase types.
export const PHASE_PERIOD_MAP = {
  general_prep: "Persiapan",
  specific_prep: "Persiapan",
  pre_competition: "Kompetisi",
  taper_peaking: "Kompetisi",
  competition_main: "Kompetisi",
  transition: "Transisi",
};

export const PHASE_LABEL_MAP = {
  general_prep: "Persiapan Umum",
  specific_prep: "Persiapan Khusus",
  pre_competition: "Pra-Kompetisi",
  taper_peaking: "Tapering / Peaking",
  competition_main: "Kompetisi Utama",
  transition: "Transisi",
};

export const PHASE_FOCUS_MAP = {
  general_prep: "Fondasi aerobik, kekuatan umum, dan teknik dasar",
  specific_prep: "Latihan spesifik cabor, intensitas mulai naik",
  pre_competition: "Uji coba, poles strategi, dan simulasi kompetisi",
  taper_peaking: "Volume turun, intensitas spesifik dipertahankan",
  competition_main: "Puncak performa dan maintenance menjelang lomba",
  transition: "Recovery aktif dan regenerasi psikologis",
};

// Default mesocycle labels (manual per phase, inherited by weeks).
export const PHASE_MESOCYCLE_MAP = {
  general_prep: "Mesocycle Persiapan Umum",
  specific_prep: "Mesocycle Persiapan Khusus",
  pre_competition: "Mesocycle Pra-Kompetisi",
  taper_peaking: "Mesocycle Tapering & Peaking",
  competition_main: "Mesocycle Kompetisi Utama",
  transition: "Mesocycle Transisi",
};

// Baseline loads per phase (0-100 relative scale).
export const PHASE_CURVE_BASE = {
  general_prep: { volume: 82, intensity: 38 },
  specific_prep: { volume: 88, intensity: 58 },
  pre_competition: { volume: 70, intensity: 78 },
  taper_peaking: { volume: 48, intensity: 90 },
  competition_main: { volume: 38, intensity: 95 },
  transition: { volume: 28, intensity: 30 },
};

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function parseISODate(value) {
  if (!value) return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  }
  const raw = String(value).slice(0, 10);
  const [y, m, d] = raw.split("-").map(Number);
  if (!y || !m || !d) return null;
  const dt = new Date(y, m - 1, d);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

export function toISODate(date) {
  if (!date) return null;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function addDays(date, amount) {
  const next = new Date(date.getTime());
  next.setDate(next.getDate() + amount);
  return next;
}

export function startOfWeekMonday(date) {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const weekday = day.getDay(); // 0 = Sunday
  const diff = weekday === 0 ? -6 : 1 - weekday;
  return addDays(day, diff);
}

export function endOfWeekSunday(date) {
  return addDays(startOfWeekMonday(date), 6);
}

export function phasePeriodLabel(phaseType) {
  return PHASE_PERIOD_MAP[phaseType] || "-";
}

export function phaseLabel(phaseType) {
  return PHASE_LABEL_MAP[phaseType] || phaseType || "-";
}

export function defaultMesocycleLabel(phaseType) {
  return PHASE_MESOCYCLE_MAP[phaseType] || null;
}

export function phaseMesocycleLabel(phase) {
  if (!phase) return null;
  const custom = String(phase.mesocycle_label || "").trim();
  if (custom) return custom;
  return defaultMesocycleLabel(phase.phase_type);
}

export function phaseFocusText(phase) {
  if (!phase) return null;
  const custom = String(phase.focus_text || "").trim();
  if (custom) return custom;
  return PHASE_FOCUS_MAP[phase.phase_type] || null;
}

// Default weekly load curve: gradual ramp inside a phase with a small
// deload every 4th week so the chart reads like a real periodization plan.
export function defaultWeekLoad(phaseType, position = 0, total = 0) {
  const base = PHASE_CURVE_BASE[phaseType] || { volume: 55, intensity: 55 };
  const ratio = total > 1 ? clamp(position / (total - 1), 0, 1) : 0;
  let volume = base.volume - 6 + ratio * 12;
  let intensity = base.intensity - 6 + ratio * 12;
  const weekNo = position + 1;
  const isDeload = total >= 5 && weekNo % 4 === 0 && weekNo < total;
  if (isDeload) {
    volume -= 16;
    intensity -= 6;
  }
  return {
    volume: Math.round(clamp(volume, 10, 100)),
    intensity: Math.round(clamp(intensity, 10, 100)),
  };
}

// Find the phase with the largest overlap on a date range.
export function dominantPhaseForRange(phases, rangeStart, rangeEnd) {
  const start = parseISODate(rangeStart);
  const end = parseISODate(rangeEnd);
  if (!start || !end || end < start) return { phase: null, overlaps: [] };

  const overlaps = (phases || [])
    .map((phase) => {
      const phaseStart = parseISODate(phase.start_date);
      const phaseEnd = parseISODate(phase.end_date);
      if (!phaseStart || !phaseEnd || phaseEnd < start || phaseStart > end) return null;
      const overlapStart = phaseStart > start ? phaseStart : start;
      const overlapEnd = phaseEnd < end ? phaseEnd : end;
      const days = Math.round((overlapEnd.getTime() - overlapStart.getTime()) / MS_DAY) + 1;
      if (days <= 0) return null;
      return { phase, days, overlapStart, overlapEnd };
    })
    .filter(Boolean)
    .sort((a, b) => {
      if (b.days !== a.days) return b.days - a.days;
      const orderA = Number(a.phase.order_index) || 0;
      const orderB = Number(b.phase.order_index) || 0;
      if (orderA !== orderB) return orderA - orderB;
      return (parseISODate(a.phase.start_date)?.getTime() || 0) - (parseISODate(b.phase.start_date)?.getTime() || 0);
    });

  return { phase: overlaps[0]?.phase || null, overlaps };
}

// Build weekly rows (Mon-Sun, clipped to the season) with dominant phase,
// inherited mesocycle/focus, and default volume/intensity. Rows already
// customised by the coach keep their manual values.
export function buildSeasonWeeks({ season, phases = [], existing = [] } = {}) {
  const seasonStart = parseISODate(season?.start_date);
  const seasonEnd = parseISODate(season?.end_date);
  if (!seasonStart || !seasonEnd || seasonEnd < seasonStart) return [];

  const existingByIndex = new Map();
  for (const row of existing || []) {
    const idx = Number(row.week_index);
    if (Number.isFinite(idx)) existingByIndex.set(idx, row);
  }

  const weekRanges = [];
  let cursor = new Date(seasonStart.getTime());
  let weekIndex = 1;
  while (cursor <= seasonEnd) {
    const weekEnd = endOfWeekSunday(cursor);
    const clippedEnd = weekEnd > seasonEnd ? seasonEnd : weekEnd;
    weekRanges.push({ week_index: weekIndex, start: new Date(cursor.getTime()), end: clippedEnd });
    cursor = addDays(clippedEnd, 1);
    weekIndex += 1;
  }

  const analyzed = weekRanges.map((range) => {
    const { phase, overlaps } = dominantPhaseForRange(phases, range.start, range.end);
    const distinctTypes = new Set(overlaps.map((o) => o.phase.phase_type));
    return {
      ...range,
      dominant: phase,
      overlaps,
      crosses: distinctTypes.size > 1,
    };
  });

  const positionsByPhase = new Map();
  analyzed.forEach((week, idx) => {
    const id = week.dominant?.id;
    if (!id) return;
    if (!positionsByPhase.has(id)) positionsByPhase.set(id, []);
    positionsByPhase.get(id).push(idx);
  });

  return analyzed.map((week, idx) => {
    const existingRow = existingByIndex.get(week.week_index) || null;
    const dominant = week.dominant;
    const phaseType = dominant?.phase_type || null;
    const positions = dominant ? positionsByPhase.get(dominant.id) || [] : [];
    const position = positions.indexOf(idx);
    const total = positions.length;
    const defaults = phaseType ? defaultWeekLoad(phaseType, Math.max(0, position), total) : { volume: 0, intensity: 0 };
    const isCustomized = existingRow?.is_customized === true;

    const pickNumber = (value, fallback) => {
      const n = Number(value);
      return Number.isFinite(n) ? clamp(Math.round(n), 0, 100) : fallback;
    };
    const volume = isCustomized ? pickNumber(existingRow.volume_pct, defaults.volume) : defaults.volume;
    const intensity = isCustomized ? pickNumber(existingRow.intensity_pct, defaults.intensity) : defaults.intensity;

    const customText = (value) => String(value || "").trim();
    const focus = isCustomized && customText(existingRow.focus_text)
      ? existingRow.focus_text
      : phaseFocusText(dominant);
    const mesocycle = isCustomized && customText(existingRow.mesocycle_label)
      ? existingRow.mesocycle_label
      : phaseMesocycleLabel(dominant);
    const notes = isCustomized ? (existingRow.notes || null) : null;

    return {
      id: existingRow?.id || null,
      season_id: season?.id || null,
      week_index: week.week_index,
      start_date: toISODate(week.start),
      end_date: toISODate(week.end),
      phase_id: dominant?.id || null,
      phase_type: phaseType,
      phase_name: dominant?.name || phaseLabel(phaseType),
      periode: phasePeriodLabel(phaseType),
      mesocycle_label: mesocycle,
      focus_text: focus,
      volume_pct: volume,
      intensity_pct: intensity,
      notes,
      is_customized: isCustomized,
      default_volume: defaults.volume,
      default_intensity: defaults.intensity,
      default_focus: phaseFocusText(dominant),
      default_mesocycle: phaseMesocycleLabel(dominant),
      crosses_phase_boundary: week.crosses,
      overlaps: week.overlaps.map((o) => ({
        phase_id: o.phase.id,
        phase_type: o.phase.phase_type,
        name: o.phase.name,
        days: o.days,
      })),
    };
  });
}

// ==========================================================
// BIOMOTOR BLOCKS (sub-phase ranges inside the weekly matrix)
// ==========================================================

export const BIOMOTOR_ROWS = [
  { key: "kekuatan", label: "Kekuatan", accent: "#F59E0B" },
  { key: "kecepatan", label: "Kecepatan", accent: "#38BDF8" },
  { key: "daya_tahan", label: "Daya Tahan", accent: "#3B82F6" },
  { key: "fleksibilitas", label: "Fleksibilitas", accent: "#10B981" },
  { key: "mental", label: "Mental", accent: "#A855F7" },
];

export const BIOMOTOR_LABELS = Object.fromEntries(BIOMOTOR_ROWS.map((row) => [row.key, row.label]));
export const BIOMOTOR_ACCENT = Object.fromEntries(BIOMOTOR_ROWS.map((row) => [row.key, row.accent]));

export const BIOMOTOR_SUGGESTIONS = {
  kekuatan: ["AA", "MAX STRENGTH", "POWER & SPESIFIK STRENGTH", "HYPERTROPHY", "MAINTENANCE"],
  kecepatan: ["DASAR KECEPATAN", "KECEPATAN", "S.A.Q & SPESIFIK SPEED", "AKSELERASI", "MAX SPEED"],
  daya_tahan: ["AEROBIC", "ANAEROBIC & SPESIFIK ENDURANCE", "AEROBIC POWER", "RECOVERY"],
  fleksibilitas: ["DINAMIS, PNF", "RAMP PROTOCOL, PNF", "STATIS, PNF", "MOBILITY"],
  mental: ["FOKUS", "KEPERCAYAAN DIRI", "REGULASI EMOSI", "VISUALISASI"],
};

// Default sub-phase stages per Bompa phase. The same label/colour on
// consecutive phases merges into one long block (e.g. POWER & SPESIFIK
// STRENGTH from Pra-Kompetisi through Kompetisi Utama).
const DEFAULT_PHASE_STAGES = {
  general_prep: [
    { biomotor: "kekuatan", label: "AA", color: "#D97706" },
    { biomotor: "daya_tahan", label: "AEROBIC", color: "#1D4ED8" },
    { biomotor: "kecepatan", label: "DASAR KECEPATAN", color: "#0284C7" },
    { biomotor: "fleksibilitas", label: "DINAMIS, PNF", color: "#047857" },
  ],
  specific_prep: [
    { biomotor: "kekuatan", label: "MAX STRENGTH", color: "#F59E0B" },
    { biomotor: "daya_tahan", label: "ANAEROBIC & SPESIFIK ENDURANCE", color: "#3B82F6" },
    { biomotor: "kecepatan", label: "KECEPATAN", color: "#0EA5E9" },
    { biomotor: "fleksibilitas", label: "DINAMIS, PNF", color: "#047857" },
  ],
  pre_competition: [
    { biomotor: "kekuatan", label: "POWER & SPESIFIK STRENGTH", color: "#FBBF24" },
    { biomotor: "daya_tahan", label: "ANAEROBIC & SPESIFIK ENDURANCE", color: "#3B82F6" },
    { biomotor: "kecepatan", label: "S.A.Q & SPESIFIK SPEED", color: "#38BDF8" },
    { biomotor: "fleksibilitas", label: "RAMP PROTOCOL, PNF", color: "#10B981" },
  ],
  taper_peaking: [
    { biomotor: "kekuatan", label: "POWER & SPESIFIK STRENGTH", color: "#FBBF24" },
    { biomotor: "daya_tahan", label: "ANAEROBIC & SPESIFIK ENDURANCE", color: "#3B82F6" },
    { biomotor: "kecepatan", label: "S.A.Q & SPESIFIK SPEED", color: "#38BDF8" },
    { biomotor: "fleksibilitas", label: "RAMP PROTOCOL, PNF", color: "#10B981" },
  ],
  competition_main: [
    { biomotor: "kekuatan", label: "POWER & SPESIFIK STRENGTH", color: "#FBBF24" },
    { biomotor: "daya_tahan", label: "ANAEROBIC & SPESIFIK ENDURANCE", color: "#3B82F6" },
    { biomotor: "kecepatan", label: "S.A.Q & SPESIFIK SPEED", color: "#38BDF8" },
    { biomotor: "fleksibilitas", label: "RAMP PROTOCOL, PNF", color: "#10B981" },
  ],
  transition: [],
};

const HEX_COLOR_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const BIOMOTOR_ORDER = new Map(BIOMOTOR_ROWS.map((row, idx) => [row.key, idx]));

function normalizeHexColor(value) {
  const raw = String(value || "").trim();
  if (!HEX_COLOR_RE.test(raw)) return null;
  if (raw.length === 4) {
    return `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`.toUpperCase();
  }
  return raw.toUpperCase();
}

function sortBlocks(blocks) {
  return [...blocks].sort((a, b) => {
    const oa = BIOMOTOR_ORDER.get(a.biomotor) ?? 99;
    const ob = BIOMOTOR_ORDER.get(b.biomotor) ?? 99;
    if (oa !== ob) return oa - ob;
    if (a.startWeek !== b.startWeek) return a.startWeek - b.startWeek;
    return a.endWeek - b.endWeek;
  });
}

// Merge consecutive blocks that share biomotor + label + colour.
export function mergeBiomotorBlocks(blocks) {
  const merged = [];
  for (const block of sortBlocks((blocks || []).filter((row) => row && BIOMOTOR_LABELS[row.biomotor]))) {
    const prev = merged[merged.length - 1];
    if (
      prev
      && prev.biomotor === block.biomotor
      && prev.label === block.label
      && prev.color === block.color
      && prev.endWeek + 1 === block.startWeek
    ) {
      prev.endWeek = Math.max(prev.endWeek, block.endWeek);
    } else {
      merged.push({ ...block });
    }
  }
  return merged;
}

function groupWeeksByPhase(weeks) {
  const groups = [];
  for (const week of weeks || []) {
    const type = week?.phase_type;
    const index = Number(week?.week_index);
    if (!type || !Number.isFinite(index)) continue;
    const last = groups[groups.length - 1];
    if (!last || last.type !== type) {
      groups.push({ type, startWeek: index, endWeek: index });
    } else {
      last.endWeek = index;
    }
  }
  return groups;
}

// Build the default biomotor blocks from the week sequence.
export function buildDefaultBiomotorBlocks(weeks) {
  const blocks = [];
  for (const group of groupWeeksByPhase(weeks)) {
    const stages = DEFAULT_PHASE_STAGES[group.type] || [];
    for (const stage of stages) {
      blocks.push({
        id: `bm-${group.type}-${stage.biomotor}-${group.startWeek}`,
        biomotor: stage.biomotor,
        startWeek: group.startWeek,
        endWeek: group.endWeek,
        label: stage.label,
        color: stage.color,
      });
    }
  }
  return mergeBiomotorBlocks(blocks);
}

// Validate + clamp stored blocks against the current number of weeks.
export function normalizeBiomotorBlocks(blocks, weekCount) {
  const total = Math.max(1, Number(weekCount) || 1);
  const rows = [];
  for (const raw of blocks || []) {
    if (!raw || typeof raw !== "object") continue;
    const biomotor = String(raw.biomotor || "").trim();
    if (!BIOMOTOR_LABELS[biomotor]) continue;
    let start = Math.round(Number(raw.startWeek));
    let end = Math.round(Number(raw.endWeek));
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
    if (start > end) [start, end] = [end, start];
    const label = String(raw.label || "").trim();
    if (!label) continue;
    rows.push({
      id: String(raw.id || `bm-${biomotor}-${start}-${end}-${rows.length}`),
      biomotor,
      startWeek: clamp(start, 1, total),
      endWeek: clamp(end, 1, total),
      label,
      color: normalizeHexColor(raw.color) || BIOMOTOR_ACCENT[biomotor],
    });
  }
  return sortBlocks(rows);
}

// Return the first block on the same biomotor row that overlaps a candidate.
export function detectBiomotorConflict(blocks, candidate) {
  if (!candidate || !BIOMOTOR_LABELS[candidate.biomotor]) return null;
  for (const block of blocks || []) {
    if (block.id === candidate.id) continue;
    if (block.biomotor !== candidate.biomotor) continue;
    if (candidate.startWeek <= block.endWeek && candidate.endWeek >= block.startWeek) return block;
  }
  return null;
}

// Split a biomotor row into block cells (colspan) and empty single cells.
export function layoutBiomotorRow(blocks, weekCount) {
  const total = Math.max(1, Number(weekCount) || 1);
  const sorted = [...(blocks || [])]
    .filter((block) => block && BIOMOTOR_LABELS[block.biomotor])
    .sort((a, b) => a.startWeek - b.startWeek);
  const cells = [];
  let cursor = 1;

  for (const block of sorted) {
    const start = clamp(block.startWeek, 1, total);
    const end = clamp(block.endWeek, 1, total);
    if (end < cursor) continue;
    const from = Math.max(start, cursor);
    while (cursor < from) {
      cells.push({ type: "empty", weekIndex: cursor, colspan: 1 });
      cursor += 1;
    }
    cells.push({ type: "block", block, startWeek: from, endWeek: end, colspan: end - from + 1 });
    cursor = end + 1;
  }
  while (cursor <= total) {
    cells.push({ type: "empty", weekIndex: cursor, colspan: 1 });
    cursor += 1;
  }
  return cells;
}

// Group consecutive weeks that share a key (month, period, phase, mesocycle).
export function groupConsecutiveWeeks(weeks, getKey) {
  const groups = [];
  for (const week of weeks || []) {
    const key = typeof getKey === "function" ? getKey(week) : week?.[getKey];
    const safeKey = key === null || key === undefined || key === "" ? "__empty" : String(key);
    const last = groups[groups.length - 1];
    if (!last || last.rawKey !== safeKey) {
      groups.push({ rawKey: safeKey, weeks: [week] });
    } else {
      last.weeks.push(week);
    }
  }
  return groups.map((group, index) => {
    const startWeek = Number(group.weeks[0]?.week_index) || 1;
    const endWeek = Number(group.weeks[group.weeks.length - 1]?.week_index) || startWeek;
    return {
      index,
      rawKey: group.rawKey,
      weeks: group.weeks,
      startWeek,
      endWeek,
      colspan: group.weeks.length,
    };
  });
}

const MONTH_SHORT_ID = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

export function shortMonthLabel(key) {
  const [year, month] = String(key || "").split("-").map(Number);
  if (!year || !month) return "-";
  return `${MONTH_SHORT_ID[month - 1] || month} ${year}`;
}

// Compact week range: "1-7" inside a month, "29/12-4/1" across months.
export function formatWeekRangeLabel(startDate, endDate) {
  const start = parseISODate(startDate);
  const end = parseISODate(endDate);
  if (!start || !end) return "-";
  const sameMonth = start.getFullYear() === end.getFullYear() && start.getMonth() === end.getMonth();
  if (sameMonth) return `${start.getDate()}-${end.getDate()}`;
  return `${start.getDate()}/${start.getMonth() + 1}-${end.getDate()}/${end.getMonth() + 1}`;
}

// Geometry for the inline SVG load curve: one point per week column.
export function buildLoadCurveGeometry(weeks, weekWidth, { height = 170, padding = 16 } = {}) {
  const width = Math.max(1, (weeks || []).length) * weekWidth;
  const usable = Math.max(1, height - padding * 2);
  const points = (weeks || []).map((week, index) => {
    const volume = clamp(Number(week?.volume_pct) || 0, 0, 100);
    const intensity = clamp(Number(week?.intensity_pct) || 0, 0, 100);
    return {
      weekIndex: Number(week?.week_index) || index + 1,
      x: (index + 0.5) * weekWidth,
      volume,
      intensity,
      volumeY: padding + (1 - volume / 100) * usable,
      intensityY: padding + (1 - intensity / 100) * usable,
    };
  });
  return { width, height, padding, weekWidth, points, baseY: height - padding };
}

export function buildCurvePolyline(points, yKey) {
  return (points || [])
    .map((point) => `${point.x.toFixed(2)},${Number(point[yKey]).toFixed(2)}`)
    .join(" ");
}

export function buildCurveAreaPath(points, yKey, baseY) {
  if (!points || !points.length) return "";
  const head = `M ${points[0].x.toFixed(2)},${baseY.toFixed(2)}`;
  const body = points.map((point) => `L ${point.x.toFixed(2)},${Number(point[yKey]).toFixed(2)}`).join(" ");
  const tail = `L ${points[points.length - 1].x.toFixed(2)},${baseY.toFixed(2)} Z`;
  return `${head} ${body} ${tail}`;
}

// ==========================================================
// SEASON EVENTS (Tes / Try Out / Try In agenda)
// ==========================================================

export const SEASON_EVENT_TYPES = [
  { key: "tes", label: "Tes", short: "TES" },
  { key: "try_out", label: "Try Out", short: "TRY OUT" },
  { key: "try_in", label: "Try In", short: "TRY IN" },
];

export const SEASON_EVENT_LABELS = Object.fromEntries(SEASON_EVENT_TYPES.map((type) => [type.key, type.label]));
const EVENT_TYPE_ORDER = new Map(SEASON_EVENT_TYPES.map((type, index) => [type.key, index]));
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function normalizeEventDate(value) {
  const raw = String(value || "").slice(0, 10);
  return ISO_DATE_RE.test(raw) ? raw : null;
}

// Validate, clamp to the season range, and sort planned events.
export function normalizeSeasonEvents(events, { startDate = null, endDate = null } = {}) {
  const seasonStart = normalizeEventDate(startDate);
  const seasonEnd = normalizeEventDate(endDate);
  const rows = [];

  for (const raw of events || []) {
    if (!raw || typeof raw !== "object") continue;
    const type = String(raw.type || "").trim();
    if (!SEASON_EVENT_LABELS[type]) continue;
    let start = normalizeEventDate(raw.startDate || raw.start_date);
    let end = normalizeEventDate(raw.endDate || raw.end_date) || start;
    if (!start) continue;
    if (start > end) [start, end] = [end, start];
    if (seasonStart && start < seasonStart) start = seasonStart;
    if (seasonEnd && end > seasonEnd) end = seasonEnd;
    if (seasonStart && end < seasonStart) continue;
    if (seasonEnd && start > seasonEnd) continue;
    const title = String(raw.title || "").trim() || SEASON_EVENT_LABELS[type];
    rows.push({
      id: String(raw.id || `ev-${type}-${start}-${rows.length}`),
      type,
      title,
      startDate: start,
      endDate: end,
      notes: String(raw.notes || "").trim(),
    });
  }

  return rows.sort((a, b) => {
    if (a.startDate !== b.startDate) return a.startDate < b.startDate ? -1 : 1;
    const ta = EVENT_TYPE_ORDER.get(a.type) ?? 99;
    const tb = EVENT_TYPE_ORDER.get(b.type) ?? 99;
    return ta - tb;
  });
}

export function eventOverlapsWeek(event, week) {
  if (!event?.startDate || !event?.endDate || !week?.start_date || !week?.end_date) return false;
  return event.startDate <= week.end_date && event.endDate >= week.start_date;
}

export function eventsForWeek(events, week) {
  return (events || []).filter((event) => eventOverlapsWeek(event, week));
}

// A "tes" event is considered done when at least one test session was
// recorded inside its date range. Try out / try in never expect results.
export function eventResultCount(event, items = []) {
  if (!event || event.type !== "tes" || !event.startDate || !event.endDate) return 0;
  const sessions = new Set();
  for (const item of items || []) {
    const date = String(item?.tanggal_tes || "").slice(0, 10);
    if (!date || date < event.startDate || date > event.endDate) continue;
    sessions.add(item.session_id || item.id || date);
  }
  return sessions.size;
}

// Build display badges for one week (max `limit`, remainder as overflow).
export function summarizeEventBadges(events, week, items = [], limit = 2) {
  const rows = eventsForWeek(events, week).map((event) => {
    const resultCount = eventResultCount(event, items);
    return {
      ...event,
      resultCount,
      done: event.type === "tes" && resultCount > 0,
    };
  });
  return {
    all: rows,
    visible: rows.slice(0, Math.max(0, limit)),
    overflow: Math.max(0, rows.length - Math.max(0, limit)),
  };
}


// ==========================================================
// FASE 2: PROGRAM LATIHAN & INDIVIDUALISASI ATLET
// ==========================================================

export const TRAINING_SESSION_TYPES = [
  { key: "latihan", label: "Latihan Umum", short: "LATIHAN" },
  { key: "kekuatan", label: "Kekuatan", short: "KEKUATAN" },
  { key: "kecepatan", label: "Kecepatan", short: "KECEPATAN" },
  { key: "daya_tahan", label: "Daya Tahan", short: "DAYA TAHAN" },
  { key: "teknik", label: "Teknik", short: "TEKNIK" },
  { key: "taktik", label: "Taktik", short: "TAKTIK" },
  { key: "pemulihan", label: "Pemulihan", short: "PEMULIHAN" },
  { key: "uji_coba", label: "Uji Coba", short: "UJI COBA" },
];

export const TRAINING_SESSION_TYPE_LABELS = Object.fromEntries(
  TRAINING_SESSION_TYPES.map((type) => [type.key, type.label]),
);
const TRAINING_TYPE_ORDER = new Map(TRAINING_SESSION_TYPES.map((type, index) => [type.key, index]));

export const TRAINING_STATUS_LABELS = {
  planned: "Rencana",
  done: "Terlaksana",
  skipped: "Dilewati",
};

function clampPercent(value) {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function positiveIntOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num);
}

function clampRpe(value) {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  const rounded = Math.round(num);
  if (rounded < 1 || rounded > 10) return null;
  return rounded;
}

export function calcTrainingLoad(durationMin, rpe) {
  const duration = positiveIntOrNull(durationMin);
  const r = clampRpe(rpe);
  if (duration === null || r === null) return null;
  return duration * r;
}

// Accept the JSONB shape { "3": { volume_pct, intensity_pct } } and keep only
// valid, in-range weeks. Overrides are always keyed by week_index.
export function normalizeWeeklyOverrides(value, weekCount = 0) {
  const result = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return result;
  const maxWeek = Number.isFinite(Number(weekCount)) ? Math.max(0, Math.round(Number(weekCount))) : 0;

  for (const [key, raw] of Object.entries(value)) {
    const weekIndex = Number(key);
    if (!Number.isInteger(weekIndex) || weekIndex < 1) continue;
    if (maxWeek > 0 && weekIndex > maxWeek) continue;
    if (!raw || typeof raw !== "object") continue;

    const entry = {};
    const volume = clampPercent(raw.volume_pct ?? raw.volume);
    const intensity = clampPercent(raw.intensity_pct ?? raw.intensity);
    if (volume !== null) entry.volume_pct = volume;
    if (intensity !== null) entry.intensity_pct = intensity;
    if (Object.keys(entry).length) result[weekIndex] = entry;
  }

  return result;
}

// Master week load + optional per-athlete override. Never mutates the master.
export function effectiveWeekLoad(week, overrides = {}) {
  const normalized = normalizeWeeklyOverrides(overrides);
  const entry = normalized[Number(week?.week_index)] || {};
  return {
    volume_pct: entry.volume_pct !== undefined ? entry.volume_pct : clampPercent(week?.volume_pct),
    intensity_pct: entry.intensity_pct !== undefined ? entry.intensity_pct : clampPercent(week?.intensity_pct),
    is_override: entry.volume_pct !== undefined || entry.intensity_pct !== undefined,
  };
}

export function findWeekForDate(weeks, date) {
  const iso = normalizeEventDate(date);
  if (!iso) return null;
  return (weeks || []).find((week) => (
    week?.start_date && week?.end_date && week.start_date <= iso && week.end_date >= iso
  )) || null;
}

// Canonical training rows for rendering (storage already validates via SQL,
// but this keeps the UI safe against legacy/imported JSON).
export function normalizeTrainingSessions(rows, { startDate = null, endDate = null } = {}) {
  const seasonStart = normalizeEventDate(startDate);
  const seasonEnd = normalizeEventDate(endDate);
  const result = [];

  for (const raw of rows || []) {
    if (!raw || typeof raw !== "object") continue;
    const date = normalizeEventDate(raw.session_date || raw.date);
    if (!date) continue;
    if (seasonStart && date < seasonStart) continue;
    if (seasonEnd && date > seasonEnd) continue;

    const type = TRAINING_SESSION_TYPE_LABELS[raw.session_type] ? raw.session_type : "latihan";
    const status = TRAINING_STATUS_LABELS[raw.status] ? raw.status : "planned";
    const weekIndex = Number(raw.week_index);
    const title = String(raw.title || "").trim() || TRAINING_SESSION_TYPE_LABELS[type];

    const durationMin = positiveIntOrNull(raw.duration_min);
    const rpe = clampRpe(raw.rpe);
    const storedLoad = positiveIntOrNull(raw.training_load);
    const computedLoad = calcTrainingLoad(durationMin, rpe);

    result.push({
      id: String(raw.id || `tr-${date}-${result.length}`),
      session_date: date,
      week_index: Number.isInteger(weekIndex) && weekIndex >= 1 ? weekIndex : null,
      athlete_id: raw.athlete_id || null,
      athlete_name: raw.athlete_name || raw.athletes?.nama || "",
      phase_id: raw.phase_id || null,
      title,
      session_type: type,
      status,
      start_time: raw.start_time ? String(raw.start_time).slice(0, 5) : null,
      duration_min: durationMin,
      rpe,
      training_load: storedLoad ?? computedLoad,
      volume_pct: clampPercent(raw.volume_pct),
      intensity_pct: clampPercent(raw.intensity_pct),
      focus: String(raw.focus || "").trim(),
      location: String(raw.location || "").trim(),
      notes: String(raw.notes || "").trim(),
      created_at: raw.created_at || null,
      updated_at: raw.updated_at || null,
    });
  }

  return result.sort((a, b) => {
    if (a.session_date !== b.session_date) return a.session_date < b.session_date ? -1 : 1;
    const timeA = a.start_time || "99:99";
    const timeB = b.start_time || "99:99";
    if (timeA !== timeB) return timeA < timeB ? -1 : 1;
    const typeA = TRAINING_TYPE_ORDER.get(a.session_type) ?? 99;
    const typeB = TRAINING_TYPE_ORDER.get(b.session_type) ?? 99;
    if (typeA !== typeB) return typeA - typeB;
    return a.title.localeCompare(b.title, "id");
  });
}

// Attach sessions to their season week (date-based, ignores stale week_index).
export function groupTrainingSessionsByWeek(weeks, sessions) {
  const groups = new Map();
  for (const week of weeks || []) {
    const index = Number(week?.week_index);
    if (!Number.isInteger(index) || index < 1) continue;
    groups.set(index, { week, sessions: [] });
  }

  for (const session of sessions || []) {
    const match = findWeekForDate(weeks, session?.session_date);
    const fallback = Number(session?.week_index);
    const index = match ? Number(match.week_index) : (Number.isInteger(fallback) ? fallback : null);
    if (!index || !groups.has(index)) continue;
    groups.get(index).sessions.push(session);
  }

  return Array.from(groups.values())
    .sort((a, b) => Number(a.week.week_index) - Number(b.week.week_index))
    .map((group) => ({
      ...group,
      sessions: group.sessions
        .slice()
        .sort((a, b) => (
          String(a.session_date).localeCompare(String(b.session_date))
          || String(a.start_time || "99:99").localeCompare(String(b.start_time || "99:99"))
          || String(a.title).localeCompare(String(b.title), "id")
        )),
    }));
}

export function sessionLoadValue(session) {
  const stored = Number(session?.training_load);
  if (Number.isFinite(stored) && stored >= 0 && session?.training_load !== null && session?.training_load !== "") {
    return Math.round(stored);
  }
  return calcTrainingLoad(session?.duration_min, session?.rpe);
}

function sessionAppliesToAthlete(session, athleteId = "") {
  if (!athleteId) return true;
  if (athleteId === "team") return !session?.athlete_id;
  return !session?.athlete_id || session.athlete_id === athleteId;
}

// Weekly total load for the selected athlete context.
// athleteId="" => all sessions; "team" => team-only; specific id => team + that athlete.
export function weeklyTrainingLoad(sessions, athleteId = "") {
  let total = 0;
  let counted = 0;
  for (const session of sessions || []) {
    if (!sessionAppliesToAthlete(session, athleteId)) continue;
    const load = sessionLoadValue(session);
    if (load === null) continue;
    total += load;
    counted += 1;
  }
  return { total, counted };
}

export function weeklyLoadSpike(currentTotal, previousTotal, threshold = 0.3) {
  const current = Number(currentTotal);
  const previous = Number(previousTotal);
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous <= 0) {
    return { spike: false, pct: null };
  }
  const pct = ((current - previous) / previous) * 100;
  return { spike: pct > threshold * 100, pct: Math.round(pct) };
}

// Aggregate chronological test items into Mon-Sun weeks.
export function buildWeeklySeries(items, { dateKey = "tanggal_tes", valueKey = "nilai" } = {}) {
  const groups = new Map();

  for (const item of items || []) {
    const date = parseISODate(item?.[dateKey]);
    const value = Number(item?.[valueKey]);
    if (!date || !Number.isFinite(value)) continue;

    const weekStart = startOfWeekMonday(date);
    const key = toISODate(weekStart);
    if (!groups.has(key)) {
      groups.set(key, { weekStart, weekEnd: addDays(weekStart, 6), entries: [] });
    }
    groups.get(key).entries.push({ date, value });
  }

  return Array.from(groups.values())
    .sort((a, b) => a.weekStart.getTime() - b.weekStart.getTime())
    .map((group) => {
      const entries = group.entries
        .slice()
        .sort((a, b) => a.date.getTime() - b.date.getTime());
      const values = entries.map((entry) => entry.value);
      const sum = values.reduce((acc, value) => acc + value, 0);
      return {
        weekStart: toISODate(group.weekStart),
        weekEnd: toISODate(group.weekEnd),
        count: values.length,
        avg: sum / values.length,
        min: Math.min(...values),
        max: Math.max(...values),
        first: values[0],
        last: values[values.length - 1],
      };
    });
}
