import test from "node:test";
import assert from "node:assert/strict";

import {
  buildCurveAreaPath,
  buildCurvePolyline,
  buildDefaultBiomotorBlocks,
  buildLoadCurveGeometry,
  buildSeasonWeeks,
  buildWeeklySeries,
  calcTrainingLoad,
  defaultWeekLoad,
  detectBiomotorConflict,
  dominantPhaseForRange,
  effectiveWeekLoad,
  eventOverlapsWeek,
  eventResultCount,
  eventsForWeek,
  findWeekForDate,
  formatWeekRangeLabel,
  groupConsecutiveWeeks,
  groupTrainingSessionsByWeek,
  layoutBiomotorRow,
  normalizeBiomotorBlocks,
  normalizeSeasonEvents,
  normalizeTrainingSessions,
  normalizeWeeklyOverrides,
  phaseMesocycleLabel,
  phasePeriodLabel,
  sessionLoadValue,
  shortMonthLabel,
  startOfWeekMonday,
  summarizeEventBadges,
  toISODate,
  weeklyLoadSpike,
  weeklyTrainingLoad,
} from "../js/periodization.js";

function makeWeeks(types) {
  return types.map((phaseType, index) => ({
    week_index: index + 1,
    phase_type: phaseType,
    start_date: `2026-01-${String(5 + index * 7).padStart(2, "0")}`,
    end_date: `2026-01-${String(11 + index * 7).padStart(2, "0")}`,
  }));
}

test("membagi musim menjadi minggu Senin-Minggu yang berurutan", () => {
  const weeks = buildSeasonWeeks({
    season: { id: "s1", start_date: "2026-01-05", end_date: "2026-01-25" },
    phases: [],
  });
  assert.equal(weeks.length, 3);
  assert.deepEqual(
    weeks.map((w) => [w.week_index, w.start_date, w.end_date]),
    [
      [1, "2026-01-05", "2026-01-11"],
      [2, "2026-01-12", "2026-01-18"],
      [3, "2026-01-19", "2026-01-25"],
    ],
  );
});

test("memotong minggu pertama dan terakhir agar tetap di dalam musim", () => {
  const weeks = buildSeasonWeeks({
    season: { id: "s1", start_date: "2026-01-07", end_date: "2026-01-20" },
    phases: [],
  });
  assert.deepEqual(
    weeks.map((w) => [w.week_index, w.start_date, w.end_date]),
    [
      [1, "2026-01-07", "2026-01-11"],
      [2, "2026-01-12", "2026-01-18"],
      [3, "2026-01-19", "2026-01-20"],
    ],
  );
});

test("tidak membuat minggu jika periode musim tidak valid", () => {
  assert.deepEqual(buildSeasonWeeks({ season: {}, phases: [] }), []);
  assert.deepEqual(buildSeasonWeeks({ season: { start_date: "2026-02-01", end_date: "2026-01-01" } }), []);
});

test("startOfWeekMonday selalu menghasilkan hari Senin", () => {
  // 2026-01-11 is a Sunday; Monday should be 2026-01-05.
  assert.equal(toISODate(startOfWeekMonday(new Date(2026, 0, 11))), "2026-01-05");
  // 2026-01-12 is a Monday; should stay the same day.
  assert.equal(toISODate(startOfWeekMonday(new Date(2026, 0, 12))), "2026-01-12");
});

test("fase dominan dipilih berdasarkan jumlah hari overlap", () => {
  const phases = [
    { id: "p1", phase_type: "general_prep", name: "Umum", order_index: 1, start_date: "2026-01-01", end_date: "2026-01-09" },
    { id: "p2", phase_type: "specific_prep", name: "Khusus", order_index: 2, start_date: "2026-01-10", end_date: "2026-01-31" },
  ];
  const result = dominantPhaseForRange(phases, "2026-01-05", "2026-01-11");
  assert.equal(result.phase.id, "p1");
  assert.deepEqual(result.overlaps.map((o) => [o.phase.id, o.days]), [["p1", 5], ["p2", 2]]);
});

test("minggu yang melewati batas fase ditandai crosses_phase_boundary", () => {
  const phases = [
    { id: "p1", phase_type: "general_prep", name: "Umum", order_index: 1, start_date: "2026-01-05", end_date: "2026-01-08" },
    { id: "p2", phase_type: "specific_prep", name: "Khusus", order_index: 2, start_date: "2026-01-09", end_date: "2026-01-18" },
  ];
  const weeks = buildSeasonWeeks({
    season: { id: "s1", start_date: "2026-01-05", end_date: "2026-01-11" },
    phases,
  });
  assert.equal(weeks.length, 1);
  assert.equal(weeks[0].crosses_phase_boundary, true);
  assert.equal(weeks[0].overlaps.length, 2);
  assert.equal(weeks[0].phase_id, "p1"); // 4 hari vs 3 hari
  assert.equal(weeks[0].periode, "Persiapan");
});

test("label periode dan mesocycle mengikuti tipe fase", () => {
  assert.equal(phasePeriodLabel("pre_competition"), "Kompetisi");
  assert.equal(phasePeriodLabel("taper_peaking"), "Kompetisi");
  assert.equal(phasePeriodLabel("transition"), "Transisi");
  assert.equal(phaseMesocycleLabel({ phase_type: "competition_main" }), "Mesocycle Kompetisi Utama");
  assert.equal(
    phaseMesocycleLabel({ phase_type: "competition_main", mesocycle_label: "Blok Puncak" }),
    "Blok Puncak",
  );
});

test("kurva default berada di 0-100 dan intensitas taper lebih tinggi dari volume", () => {
  const prep = defaultWeekLoad("general_prep", 1, 6);
  const taper = defaultWeekLoad("taper_peaking", 1, 3);
  for (const load of [prep, taper]) {
    assert.ok(load.volume >= 0 && load.volume <= 100);
    assert.ok(load.intensity >= 0 && load.intensity <= 100);
  }
  assert.ok(prep.volume > prep.intensity);
  assert.ok(taper.intensity > taper.volume);
});

test("nilai minggu yang sudah dikustomisasi dipertahankan saat generate ulang", () => {
  const phases = [
    { id: "p1", phase_type: "general_prep", name: "Umum", order_index: 1, start_date: "2026-01-05", end_date: "2026-01-18" },
  ];
  const existing = [
    {
      id: "w1",
      week_index: 1,
      volume_pct: 12,
      intensity_pct: 88,
      focus_text: "Fokus custom",
      mesocycle_label: "Blok Custom",
      notes: "Catatan custom",
      is_customized: true,
    },
  ];
  const weeks = buildSeasonWeeks({
    season: { id: "s1", start_date: "2026-01-05", end_date: "2026-01-11" },
    phases,
    existing,
  });
  assert.equal(weeks[0].id, "w1");
  assert.equal(weeks[0].volume_pct, 12);
  assert.equal(weeks[0].intensity_pct, 88);
  assert.equal(weeks[0].focus_text, "Fokus custom");
  assert.equal(weeks[0].mesocycle_label, "Blok Custom");
  assert.equal(weeks[0].notes, "Catatan custom");
  assert.equal(weeks[0].is_customized, true);
});

test("baris yang belum dikustomisasi dihitung ulang dari fase", () => {
  const phases = [
    { id: "p1", phase_type: "taper_peaking", name: "Taper", order_index: 1, start_date: "2026-01-05", end_date: "2026-01-11" },
  ];
  const existing = [
    { id: "w1", week_index: 1, volume_pct: 0, intensity_pct: 0, is_customized: false },
  ];
  const weeks = buildSeasonWeeks({
    season: { id: "s1", start_date: "2026-01-05", end_date: "2026-01-11" },
    phases,
    existing,
  });
  assert.equal(weeks[0].id, "w1");
  assert.ok(weeks[0].volume_pct > 0);
  assert.ok(weeks[0].intensity_pct > weeks[0].volume_pct);
  assert.equal(weeks[0].is_customized, false);
});

test("minggu tanpa fase memakai beban 0 dan label kosong", () => {
  const weeks = buildSeasonWeeks({
    season: { id: "s1", start_date: "2026-01-05", end_date: "2026-01-11" },
    phases: [],
  });
  assert.equal(weeks.length, 1);
  assert.equal(weeks[0].phase_id, null);
  assert.equal(weeks[0].periode, "-");
  assert.equal(weeks[0].volume_pct, 0);
  assert.equal(weeks[0].intensity_pct, 0);
});

test("buildWeeklySeries mengelompokkan data per minggu Senin-Minggu", () => {
  const series = buildWeeklySeries([
    { tanggal_tes: "2026-01-06", nilai: 10 },
    { tanggal_tes: "2026-01-08", nilai: 14 },
    { tanggal_tes: "2026-01-13", nilai: 20 },
    { tanggal_tes: "2026-01-14", nilai: 22 },
    { tanggal_tes: "2026-01-15", nilai: 24 },
  ]);
  assert.equal(series.length, 2);
  assert.deepEqual(
    series.map((s) => [s.weekStart, s.weekEnd, s.count, s.min, s.max, s.avg]),
    [
      ["2026-01-05", "2026-01-11", 2, 10, 14, 12],
      ["2026-01-12", "2026-01-18", 3, 20, 24, 22],
    ],
  );
});

test("buildWeeklySeries mengabaikan tanggal/nilai tidak valid", () => {
  const series = buildWeeklySeries([
    { tanggal_tes: null, nilai: 10 },
    { tanggal_tes: "2026-01-06", nilai: "abc" },
    { tanggal_tes: "2026-01-06", nilai: 12 },
  ]);
  assert.equal(series.length, 1);
  assert.equal(series[0].count, 1);
  assert.equal(series[0].avg, 12);
});

/* ==========================================================
   BIOMOTOR BLOCKS
   ========================================================== */

test("blok biomotor default mengikuti fase dan menyambung sampai kompetisi", () => {
  const weeks = makeWeeks([
    "general_prep", "general_prep",
    "specific_prep", "specific_prep",
    "pre_competition", "pre_competition",
    "taper_peaking", "competition_main",
    "transition",
  ]);
  const blocks = buildDefaultBiomotorBlocks(weeks);
  const row = (kind) => blocks
    .filter((block) => block.biomotor === kind)
    .map((block) => [block.label, block.startWeek, block.endWeek]);

  assert.deepEqual(row("kekuatan"), [
    ["AA", 1, 2],
    ["MAX STRENGTH", 3, 4],
    ["POWER & SPESIFIK STRENGTH", 5, 8],
  ]);
  assert.deepEqual(row("daya_tahan"), [
    ["AEROBIC", 1, 2],
    ["ANAEROBIC & SPESIFIK ENDURANCE", 3, 8],
  ]);
  assert.deepEqual(row("kecepatan"), [
    ["DASAR KECEPATAN", 1, 2],
    ["KECEPATAN", 3, 4],
    ["S.A.Q & SPESIFIK SPEED", 5, 8],
  ]);
  assert.deepEqual(row("fleksibilitas"), [
    ["DINAMIS, PNF", 1, 4],
    ["RAMP PROTOCOL, PNF", 5, 8],
  ]);
  assert.deepEqual(row("mental"), []);
});

test("blok biomotor default kosong bila tidak ada fase", () => {
  assert.deepEqual(buildDefaultBiomotorBlocks(makeWeeks([null, null])), []);
  assert.deepEqual(buildDefaultBiomotorBlocks([]), []);
});

test("normalizeBiomotorBlocks membatasi rentang, membuang data invalid, dan mengurutkan", () => {
  const blocks = normalizeBiomotorBlocks([
    { id: "b2", biomotor: "kecepatan", startWeek: 9, endWeek: 99, label: " Sprint ", color: "#0ea5e9" },
    { id: "b1", biomotor: "kekuatan", startWeek: 5, endWeek: 2, label: "MAX", color: "not-a-color" },
    { id: "b3", biomotor: "tidak_ada", startWeek: 1, endWeek: 2, label: "X", color: "#fff" },
    { id: "b4", biomotor: "mental", startWeek: 1, endWeek: 2, label: "", color: "#fff" },
  ], 8);

  assert.equal(blocks.length, 2);
  assert.deepEqual(blocks.map((b) => b.id), ["b1", "b2"]);
  assert.deepEqual([blocks[0].startWeek, blocks[0].endWeek], [2, 5]);
  assert.equal(blocks[0].color, "#F59E0B"); // fallback aksen kekuatan
  assert.equal(blocks[1].label, "Sprint");
  assert.deepEqual([blocks[1].startWeek, blocks[1].endWeek], [8, 8]);
  assert.equal(blocks[1].color, "#0EA5E9");
});

test("detectBiomotorConflict hanya menandai baris biomotor yang sama", () => {
  const blocks = [
    { id: "a", biomotor: "kekuatan", startWeek: 1, endWeek: 4, label: "AA" },
    { id: "b", biomotor: "kecepatan", startWeek: 5, endWeek: 8, label: "SPRINT" },
  ];
  assert.equal(
    detectBiomotorConflict(blocks, { id: "x", biomotor: "kekuatan", startWeek: 4, endWeek: 6 }).id,
    "a",
  );
  assert.equal(
    detectBiomotorConflict(blocks, { id: "x", biomotor: "kekuatan", startWeek: 5, endWeek: 6 }),
    null,
  );
  assert.equal(
    detectBiomotorConflict(blocks, { id: "x", biomotor: "mental", startWeek: 1, endWeek: 8 }),
    null,
  );
  assert.equal(
    detectBiomotorConflict(blocks, { id: "a", biomotor: "kekuatan", startWeek: 1, endWeek: 8 }),
    null,
  );
});

test("layoutBiomotorRow menghasilkan colspan blok dan sel kosong per minggu", () => {
  const cells = layoutBiomotorRow([
    { id: "s1", biomotor: "kekuatan", startWeek: 2, endWeek: 3, label: "AA" },
    { id: "s2", biomotor: "kekuatan", startWeek: 6, endWeek: 8, label: "MAX" },
  ], 8);

  assert.deepEqual(
    cells.map((cell) => (
      cell.type === "block"
        ? ["block", cell.block.id, cell.startWeek, cell.endWeek, cell.colspan]
        : ["empty", cell.weekIndex]
    )),
    [
      ["empty", 1],
      ["block", "s1", 2, 3, 2],
      ["empty", 4],
      ["empty", 5],
      ["block", "s2", 6, 8, 3],
    ],
  );
});

test("layoutBiomotorRow memotong blok yang bertumpuk agar tetap valid", () => {
  const cells = layoutBiomotorRow([
    { id: "a", biomotor: "kekuatan", startWeek: 1, endWeek: 5, label: "A" },
    { id: "b", biomotor: "kekuatan", startWeek: 3, endWeek: 6, label: "B" },
  ], 6);
  assert.deepEqual(
    cells.filter((cell) => cell.type === "block").map((cell) => [cell.block.id, cell.startWeek, cell.endWeek]),
    [["a", 1, 5], ["b", 6, 6]],
  );
});

test("groupConsecutiveWeeks menggabungkan minggu berurutan dengan kunci sama", () => {
  const weeks = [
    { week_index: 1, start_date: "2026-01-05" },
    { week_index: 2, start_date: "2026-01-12" },
    { week_index: 3, start_date: "2026-02-02" },
    { week_index: 4, start_date: "2026-02-09" },
    { week_index: 5, start_date: "2026-03-02" },
  ];
  const groups = groupConsecutiveWeeks(weeks, (week) => week.start_date.slice(0, 7));
  assert.deepEqual(
    groups.map((group) => [group.rawKey, group.startWeek, group.endWeek, group.colspan]),
    [
      ["2026-01", 1, 2, 2],
      ["2026-02", 3, 4, 2],
      ["2026-03", 5, 5, 1],
    ],
  );
  assert.equal(shortMonthLabel("2026-02"), "Feb 2026");
});

test("formatWeekRangeLabel ringkas di bulan yang sama dan lintas bulan", () => {
  assert.equal(formatWeekRangeLabel("2026-01-05", "2026-01-11"), "5-11");
  assert.equal(formatWeekRangeLabel("2025-12-29", "2026-01-04"), "29/12-4/1");
  assert.equal(formatWeekRangeLabel(null, "2026-01-04"), "-");
});

test("geometri kurva menempatkan titik di tengah kolom minggu", () => {
  const weeks = [
    { week_index: 1, volume_pct: 100, intensity_pct: 0 },
    { week_index: 2, volume_pct: 0, intensity_pct: 100 },
  ];
  const geo = buildLoadCurveGeometry(weeks, 50, { height: 150, padding: 10 });
  assert.equal(geo.width, 100);
  assert.deepEqual(geo.points.map((p) => p.x), [25, 75]);
  assert.equal(geo.points[0].volumeY, 10);
  assert.equal(geo.points[0].intensityY, 140);
  assert.equal(geo.points[1].volumeY, 140);
  assert.equal(geo.points[1].intensityY, 10);

  assert.equal(buildCurvePolyline(geo.points, "volumeY"), "25.00,10.00 75.00,140.00");
  assert.equal(
    buildCurveAreaPath(geo.points, "volumeY", geo.baseY),
    "M 25.00,140.00 L 25.00,10.00 L 75.00,140.00 L 75.00,140.00 Z",
  );
});

/* ==========================================================
   SEASON EVENTS (Tes / Try Out / Try In)
   ========================================================== */

test("normalizeSeasonEvents memvalidasi tipe/tanggal, menukar rentang, dan memotong ke musim", () => {
  const events = normalizeSeasonEvents([
    { id: "e1", type: "try_out", title: " Try Out Kabupaten ", startDate: "2026-02-10", endDate: "2026-02-12", notes: "  " },
    { id: "e2", type: "tes", title: "", startDate: "2026-03-10", endDate: "2026-03-09" },
    { id: "e3", type: "try_in", title: "Try In Internal", startDate: "2025-12-20", endDate: "2026-01-10" },
    { id: "e4", type: "lainnya", title: "Drop", startDate: "2026-02-01", endDate: "2026-02-02" },
    { id: "e5", type: "tes", title: "Tanpa tanggal" },
    { id: "e6", type: "try_out", title: "Di luar musim", startDate: "2027-01-01", endDate: "2027-01-02" },
  ], { startDate: "2026-01-05", endDate: "2026-05-24" });

  assert.deepEqual(events.map((e) => e.id), ["e3", "e1", "e2"]);
  assert.deepEqual([events[0].startDate, events[0].endDate], ["2026-01-05", "2026-01-10"]);
  assert.equal(events[1].title, "Try Out Kabupaten");
  assert.equal(events[1].notes, "");
  assert.deepEqual([events[2].startDate, events[2].endDate], ["2026-03-09", "2026-03-10"]);
  assert.equal(events[2].title, "Tes");
});

test("eventOverlapsWeek/eventsForWeek memetakan agenda ke minggu yang terlewati", () => {
  const week = { week_index: 5, start_date: "2026-02-02", end_date: "2026-02-08" };
  const events = [
    { id: "a", type: "tes", title: "Tes", startDate: "2026-01-26", endDate: "2026-02-03" },
    { id: "b", type: "try_out", title: "TO", startDate: "2026-02-08", endDate: "2026-02-10" },
    { id: "c", type: "try_in", title: "TI", startDate: "2026-02-09", endDate: "2026-02-12" },
  ];
  assert.equal(eventOverlapsWeek(events[0], week), true);
  assert.equal(eventOverlapsWeek(events[1], week), true);
  assert.equal(eventOverlapsWeek(events[2], week), false);
  assert.deepEqual(eventsForWeek(events, week).map((e) => e.id), ["a", "b"]);
});

test("eventResultCount hanya menghitung sesi tes unik di rentang agenda Tes", () => {
  const items = [
    { id: "i1", session_id: "s1", tanggal_tes: "2026-03-10" },
    { id: "i2", session_id: "s1", tanggal_tes: "2026-03-10" },
    { id: "i3", session_id: "s2", tanggal_tes: "2026-03-11" },
    { id: "i4", session_id: "s3", tanggal_tes: "2026-03-13" },
  ];
  const tes = { type: "tes", startDate: "2026-03-10", endDate: "2026-03-12" };
  const tryOut = { type: "try_out", startDate: "2026-03-10", endDate: "2026-03-12" };
  assert.equal(eventResultCount(tes, items), 2);
  assert.equal(eventResultCount(tryOut, items), 0);
  assert.equal(eventResultCount(tes, []), 0);
});

test("normalizeWeeklyOverrides membatasi minggu dan persentase", () => {
  const overrides = normalizeWeeklyOverrides({
    "1": { volume_pct: 120, intensity_pct: -5 },
    "2": { volume_pct: 55 },
    "0": { volume_pct: 30 },
    abc: { volume_pct: 30 },
    "3": {},
  }, 2);
  assert.deepEqual(overrides, {
    1: { volume_pct: 100, intensity_pct: 0 },
    2: { volume_pct: 55 },
  });
});

test("effectiveWeekLoad memakai override individu tanpa mengubah master", () => {
  const week = { week_index: 2, volume_pct: 60, intensity_pct: 70 };
  assert.deepEqual(effectiveWeekLoad(week), {
    volume_pct: 60,
    intensity_pct: 70,
    is_override: false,
  });
  assert.deepEqual(effectiveWeekLoad(week, { 2: { volume_pct: 40 } }), {
    volume_pct: 40,
    intensity_pct: 70,
    is_override: true,
  });
  assert.equal(week.volume_pct, 60);
  assert.equal(week.intensity_pct, 70);
});

test("findWeekForDate mencocokkan tanggal ke minggu musim", () => {
  const weeks = [
    { week_index: 1, start_date: "2026-01-05", end_date: "2026-01-11" },
    { week_index: 2, start_date: "2026-01-12", end_date: "2026-01-18" },
  ];
  assert.equal(findWeekForDate(weeks, "2026-01-13").week_index, 2);
  assert.equal(findWeekForDate(weeks, "2026-01-05").week_index, 1);
  assert.equal(findWeekForDate(weeks, "2026-02-01"), null);
  assert.equal(findWeekForDate(weeks, "bukan-tanggal"), null);
});

test("normalizeTrainingSessions membuang sesi di luar musim dan data invalid", () => {
  const sessions = normalizeTrainingSessions([
    { id: "b", session_date: "2026-01-13", title: "Sesi B", session_type: "kekuatan", status: "done", start_time: "09:30:00" },
    { id: "a", session_date: "2026-01-13", title: "Sesi A", session_type: "tidak-ada", status: "aneh", start_time: "07:00" },
    { id: "c", session_date: "2026-02-13", title: "Di luar musim" },
    { id: "d", session_date: "invalid", title: "Tanggal invalid" },
    { id: "e", session_date: "2026-01-14", title: "" },
  ], { startDate: "2026-01-05", endDate: "2026-01-31" });

  assert.deepEqual(sessions.map((row) => row.id), ["a", "b", "e"]);
  assert.equal(sessions[0].session_type, "latihan");
  assert.equal(sessions[0].status, "planned");
  assert.equal(sessions[0].start_time, "07:00");
  assert.equal(sessions[1].start_time, "09:30");
  assert.equal(sessions[2].title, "Latihan Umum");
});

test("groupTrainingSessionsByWeek memakai tanggal sebagai sumber kebenaran", () => {
  const weeks = [
    { week_index: 1, start_date: "2026-01-05", end_date: "2026-01-11" },
    { week_index: 2, start_date: "2026-01-12", end_date: "2026-01-18" },
    { week_index: 3, start_date: "2026-01-19", end_date: "2026-01-25" },
  ];
  const sessions = [
    { id: "s1", session_date: "2026-01-13", week_index: 1, title: "Salah minggu" },
    { id: "s2", session_date: "2026-01-06", title: "Minggu satu" },
    { id: "s3", session_date: "2026-01-21", title: "Minggu tiga" },
    { id: "s4", session_date: "2026-02-01", title: "Di luar" },
  ];
  const groups = groupTrainingSessionsByWeek(weeks, sessions);
  assert.deepEqual(groups.map((group) => group.week.week_index), [1, 2, 3]);
  assert.deepEqual(groups[0].sessions.map((row) => row.id), ["s2"]);
  assert.deepEqual(groups[1].sessions.map((row) => row.id), ["s1"]);
  assert.deepEqual(groups[2].sessions.map((row) => row.id), ["s3"]);
});

test("calcTrainingLoad menghitung beban durasi x RPE", () => {
  assert.equal(calcTrainingLoad(90, 7), 630);
  assert.equal(calcTrainingLoad("45", "5"), 225);
  assert.equal(calcTrainingLoad(90, 0), null);
  assert.equal(calcTrainingLoad(90, 11), null);
  assert.equal(calcTrainingLoad(null, 7), null);
});

test("normalizeTrainingSessions menyimpan RPE dan beban latihan", () => {
  const rows = normalizeTrainingSessions([
    {
      id: "s1",
      session_date: "2026-01-05",
      title: "Sesi A",
      duration_min: 60,
      rpe: 8,
      training_load: null,
    },
  ]);
  assert.equal(rows[0].rpe, 8);
  assert.equal(rows[0].training_load, 480);
});

test("weeklyTrainingLoad menjumlahkan beban tim + atlet sesuai konteks", () => {
  const sessions = [
    { id: "team", athlete_id: null, duration_min: 60, rpe: 6 },
    { id: "a1", athlete_id: "a1", duration_min: 30, rpe: 4 },
    { id: "a2", athlete_id: "a2", duration_min: 45, rpe: 9 },
  ];
  assert.deepEqual(weeklyTrainingLoad(sessions), { total: 885, counted: 3 });
  assert.deepEqual(weeklyTrainingLoad(sessions, "team"), { total: 360, counted: 1 });
  assert.deepEqual(weeklyTrainingLoad(sessions, "a1"), { total: 480, counted: 2 });
});

test("weeklyLoadSpike memberi peringatan saat lonjakan lebih dari 30%", () => {
  assert.deepEqual(weeklyLoadSpike(130, 100), { spike: false, pct: 30 });
  assert.deepEqual(weeklyLoadSpike(131, 100), { spike: true, pct: 31 });
  assert.deepEqual(weeklyLoadSpike(90, 100), { spike: false, pct: -10 });
  assert.deepEqual(weeklyLoadSpike(200, 0), { spike: false, pct: null });
});

test("summarizeEventBadges membatasi badge dan menandai agenda Tes yang terlaksana", () => {
  const week = { week_index: 3, start_date: "2026-01-19", end_date: "2026-01-25" };
  const events = [
    { id: "a", type: "tes", title: "Tes Awal", startDate: "2026-01-20", endDate: "2026-01-21" },
    { id: "b", type: "try_out", title: "Try Out", startDate: "2026-01-22", endDate: "2026-01-23" },
    { id: "c", type: "try_in", title: "Try In", startDate: "2026-01-24", endDate: "2026-01-25" },
  ];
  const summary = summarizeEventBadges(events, week, [{ session_id: "s1", tanggal_tes: "2026-01-20" }], 2);
  assert.equal(summary.all.length, 3);
  assert.deepEqual(summary.visible.map((e) => e.id), ["a", "b"]);
  assert.equal(summary.overflow, 1);
  assert.equal(summary.visible[0].done, true);
  assert.equal(summary.visible[0].resultCount, 1);
  assert.equal(summary.visible[1].done, false);
});

