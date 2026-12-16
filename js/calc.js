// Perhitungan SIPATRA
// - IMT (BMI)
// - VO2max: Cooper 12 menit, Lari 2.400m (1.5 mile), MFT (Léger & Lambert 1982)
// - VO2max tambahan: Yo-Yo IR1 (Bangsbo 2008), Lari 1.600m (ACSM running estimate)
// - Utilitas tren/format
//
// Catatan: rumus VO2max adalah estimasi tes lapangan (bukan pengukuran lab).
// Referensi:
// - Cooper, K.H. (1968). VO2max = (meter - 504.9) / 44.73 (tes 12 menit)
// - Cooper 1.5 mile run (2.4 km): VO2max = (483 / waktuMenit) + 3.5
// - Léger, L.A. & Lambert, J. (1982). Tabel Level+Balikan -> VO2max
// - Bangsbo, Iaia & Krustrup (2008). Yo-Yo IR1: VO2max = (jarak(m) * 0.0084) + 36.4
// - ACSM running equation (estimate): VO2 = 0.2*speed(m/min) + 3.5
//   untuk 1600m (1 mile): VO2max ~= (0.2 * (1609.344 / waktuMenit)) + 3.5
// =====================================================

export function toNumber(value) {
  if (value === "" || value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function round(value, decimals = 2) {
  if (!Number.isFinite(value)) return null;
  const f = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * f) / f;
}

export function formatNumber(value, decimals = 2) {
  if (value === null || value === undefined || value === "") return "-";
  const n = Number(value);
  if (!Number.isFinite(n)) return "-";
  const fixed = n.toFixed(decimals);
  return fixed
    .replace(/\.0+$/, "")
    .replace(/(\.\d*?)0+$/, "$1")
    .replace(".", ",");
}

export function formatDateId(dateStr) {
  if (!dateStr) return "-";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return String(dateStr);
  return d.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
}

export function calcAge(dateOfBirth, onDate = new Date()) {
  if (!dateOfBirth) return null;
  const dob = new Date(dateOfBirth);
  const ref = new Date(onDate);
  if (Number.isNaN(dob.getTime()) || Number.isNaN(ref.getTime())) return null;
  let age = ref.getFullYear() - dob.getFullYear();
  const m = ref.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && ref.getDate() < dob.getDate())) age -= 1;
  return age >= 0 ? age : null;
}

export function calcBMI(weightKg, heightCm) {
  const w = toNumber(weightKg);
  const h = toNumber(heightCm);
  if (!w || !h || w <= 0 || h <= 0) return null;
  const hm = h / 100;
  return round(w / (hm * hm), 2);
}

export function bmiCategory(bmi) {
  if (!Number.isFinite(bmi)) return "-";
  if (bmi < 18.5) return "Kurus";
  if (bmi < 25) return "Normal";
  if (bmi < 30) return "Berlebih";
  return "Obesitas";
}

// ---------------- VO2MAX ----------------
export function vo2maxCooper(distanceMeters) {
  const d = toNumber(distanceMeters);
  if (d === null || d <= 0) return null;
  const result = (d - 504.9) / 44.73;
  return result > 0 ? round(result, 2) : null;
}

export function vo2maxRun2400(minutes, seconds = 0) {
  const m = toNumber(minutes) ?? 0;
  const s = toNumber(seconds) ?? 0;
  const totalMinutes = m + s / 60;
  if (totalMinutes <= 0) return null;
  const result = 483 / totalMinutes + 3.5;
  return result > 0 ? round(result, 2) : null;
}

// 1 mile (1609.344 m) - ACSM running estimate (tanpa grade)
export function vo2maxRun1600(minutes, seconds = 0) {
  const m = toNumber(minutes) ?? 0;
  const s = toNumber(seconds) ?? 0;
  const totalMinutes = m + s / 60;
  if (totalMinutes <= 0) return null;
  const speedMPerMin = 1609.344 / totalMinutes;
  const result = 0.2 * speedMPerMin + 3.5;
  return result > 0 ? round(result, 2) : null;
}

// Yo-Yo Intermittent Recovery Test Level 1 (Bangsbo, Iaia & Krustrup, 2008)
export function vo2maxYoYoIR1(distanceMeters) {
  const d = toNumber(distanceMeters);
  if (d === null || d <= 0) return null;
  const result = d * 0.0084 + 36.4;
  return result > 0 ? round(result, 2) : null;
}

// Léger & Lambert (1982) - tabel Level -> VO2max
const MFT_VO2MAX_BY_LEVEL = {
  1: 25.8,
  2: 29.5,
  3: 32.4,
  4: 35.2,
  5: 38.1,
  6: 40.9,
  7: 43.5,
  8: 46.3,
  9: 49.1,
  10: 51.9,
  11: 54.7,
  12: 57.1,
  13: 59.8,
  14: 62.6,
  15: 65.2,
  16: 67.8,
  17: 70.5,
  18: 73.3,
};

// Shuttle (balikan) per level (20m shuttle). Dipakai untuk interpolasi balikan.
// Level 1: 7, L2:8, ..., L18:24 (umum dipakai pada protokol Léger).
function shuttlesInLevel(level) {
  const l = Math.trunc(toNumber(level));
  if (!Number.isFinite(l) || l < 1) return null;
  if (l >= 1 && l <= 18) return l + 6;
  return l + 6; // fallback untuk level di luar tabel
}

export function vo2maxMFTLégerLambert(level, shuttle) {
  const l = Math.trunc(toNumber(level));
  const s = Math.trunc(toNumber(shuttle));
  if (!Number.isFinite(l) || !Number.isFinite(s) || l < 1 || s < 1) return null;

  const base = MFT_VO2MAX_BY_LEVEL[l];
  if (!base) {
    // fallback aman jika level di luar tabel: gunakan level terdekat yang ada
    const levels = Object.keys(MFT_VO2MAX_BY_LEVEL).map(Number).sort((a, b) => a - b);
    const nearest = levels.reduce((prev, curr) => (Math.abs(curr - l) < Math.abs(prev - l) ? curr : prev), levels[0]);
    const baseNearest = MFT_VO2MAX_BY_LEVEL[nearest];
    return baseNearest ? round(baseNearest, 2) : null;
  }

  const maxShuttles = shuttlesInLevel(l) || s;
  const clampedShuttle = Math.min(Math.max(s, 1), maxShuttles);
  const next = MFT_VO2MAX_BY_LEVEL[l + 1];

  if (!next) return round(base, 2);

  // Interpolasi linear antar level berdasarkan posisi balikan.
  const fraction = (clampedShuttle - 1) / maxShuttles; // 0..<(1)
  const value = base + (next - base) * fraction;
  return round(value, 2);
}

// ---------------- Hasil tes ----------------
export function computeTestResult(option, rawValues = {}) {
  if (!option) return { nilai: null, input: rawValues, note: "Tes tidak dikenali" };

  const kind = option.kind || "single";
  const input = {};

  if (kind === "mft") {
    const level = toNumber(rawValues.level);
    const balikan = toNumber(rawValues.balikan);
    input.level = level;
    input.balikan = balikan;
    const nilai = vo2maxMFTLégerLambert(level, balikan);
    return { nilai, input, note: nilai ? "VO2max estimasi (Léger & Lambert, 1982)" : "Level/Balikan belum valid", display: nilai ? `${formatNumber(nilai, 2)} ml/kg/min` : "-" };
  }

  if (kind === "cooper") {
    const jarak = toNumber(rawValues.jarak_meter);
    input.jarak_meter = jarak;
    const nilai = vo2maxCooper(jarak);
    return { nilai, input, note: nilai ? "VO2max estimasi (Cooper, 12 menit)" : "Jarak belum valid", display: nilai ? `${formatNumber(nilai, 2)} ml/kg/min` : "-" };
  }

  if (kind === "run2400") {
    const menit = toNumber(rawValues.menit);
    const detik = toNumber(rawValues.detik);
    input.menit = menit;
    input.detik = detik;
    const nilai = vo2maxRun2400(menit, detik);
    return { nilai, input, note: nilai ? "VO2max estimasi (lari 2,4 km / 1,5 mil)" : "Waktu belum valid", display: nilai ? `${formatNumber(nilai, 2)} ml/kg/min` : "-" };
  }

  if (kind === "run1600") {
    const menit = toNumber(rawValues.menit);
    const detik = toNumber(rawValues.detik);
    input.menit = menit;
    input.detik = detik;
    const nilai = vo2maxRun1600(menit, detik);
    return { nilai, input, note: nilai ? "VO2max estimasi (ACSM, 1 mile / 1.600 m)" : "Waktu belum valid", display: nilai ? `${formatNumber(nilai, 2)} ml/kg/min` : "-" };
  }

  if (kind === "yoyo_ir1") {
    const jarak = toNumber(rawValues.jarak_meter);
    input.jarak_meter = jarak;
    const nilai = vo2maxYoYoIR1(jarak);
    return { nilai, input, note: nilai ? "VO2max estimasi (Yo-Yo IR1, Bangsbo 2008)" : "Jarak belum valid", display: nilai ? `${formatNumber(nilai, 2)} ml/kg/min` : "-" };
  }

  if (kind === "time_min_sec") {
    const menit = toNumber(rawValues.menit);
    const detik = toNumber(rawValues.detik);
    input.menit = menit;
    input.detik = detik;
    if (menit === null && detik === null) return { nilai: null, input, note: "Waktu belum diisi" };
    const total = (menit ?? 0) * 60 + (detik ?? 0);
    if (total <= 0) return { nilai: null, input, note: "Waktu belum valid" };
    const totalSec = round(total, 2);
    return { nilai: totalSec, input, note: "Total detik", display: totalSec !== null ? `${formatNumber(totalSec, 2)} detik` : "-" };
  }

  // single numeric field (default)
  const fields = option.fields || [];
  if (fields.length === 1) {
    const f = fields[0];
    const val = toNumber(rawValues[f.name]);
    input[f.name] = val;
    return { nilai: val, input, note: null };
  }

  // generic multi-field (fallback): simpan angka sebagai-is, nilai utama null
  for (const f of fields) {
    input[f.name] = toNumber(rawValues[f.name]);
  }
  return { nilai: null, input, note: "Format nilai belum didukung" };
}

// ---------------- Tren ----------------
export function evaluateTrend(currentValue, previousValue, direction) {
  const curr = toNumber(currentValue);
  const prev = toNumber(previousValue);

  if (curr === null || prev === null) {
    return { status: "awal", label: "Data awal", icon: "●", className: "trend-neutral", delta: null, pct: null };
  }

  const delta = round(curr - prev, 2);
  const pct = prev !== 0 ? round((delta / Math.abs(prev)) * 100, 2) : null;

  if (delta === 0) {
    return { status: "stabil", label: "Stabil", icon: "→", className: "trend-neutral", delta, pct };
  }

  const isImproved = direction === "lower_better" ? delta < 0 : delta > 0;

  if (isImproved) {
    return { status: "membaik", label: "Membaik", icon: "▲", className: "trend-up", delta, pct };
  }
  return { status: "menurun", label: "Menurun", icon: "▼", className: "trend-down", delta, pct };
}

export function trendText(trend, unit = "") {
  if (!trend) return "-";
  if (trend.status === "awal") return "Belum ada pembanding (data awal).";

  const sign = trend.delta > 0 ? "+" : "";
  const deltaText = `${sign}${formatNumber(trend.delta, 2)}${unit ? " " + unit : ""}`;
  const pctText = trend.pct === null ? "" : ` (${sign}${formatNumber(trend.pct, 2)}%)`;
  return `${trend.label} ${deltaText}${pctText}`;
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

// Sort helper: tanggal_tes ASC lalu created_at ASC (penting saat tanggal sama)
export function compareByDateAsc(a, b) {
  const da = new Date(a?.tanggal_tes || a?.tanggal || a?.created_at || 0).getTime();
  const db = new Date(b?.tanggal_tes || b?.tanggal || b?.created_at || 0).getTime();
  if (da !== db) return da - db;
  const ca = new Date(a?.created_at || 0).getTime();
  const cb = new Date(b?.created_at || 0).getTime();
  return ca - cb;
}
