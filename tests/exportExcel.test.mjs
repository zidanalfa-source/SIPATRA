import test from "node:test";
import assert from "node:assert/strict";

import {
  buildCalendarModel,
  buildEventSheetRows,
  buildHistoryRowsByAthlete,
  buildPhaseSheetRows,
  sanitizeFilename,
  sanitizeSheetName,
} from "../js/exportExcel.js";

/* ---------- Fixtures ---------- */
const ATHLETES = [
  { id: "a1", nama: "Budi", cabang_olahraga: "Atletik" },
  { id: "a2", nama: "Ani", cabang_olahraga: "Renang" },
];

function item(nilai, overrides = {}) {
  return {
    id: `i-${nilai}`,
    test_key: "kecepatan_sprint_20m",
    kategori: "kecepatan",
    nama_tes: "Sprint 20 m",
    nilai,
    satuan: "detik",
    arah: "lower_better",
    created_at: "2026-02-10T08:01:00Z",
    ...overrides,
  };
}

function session(id, athleteId, tanggal, nilai, overrides = {}) {
  return {
    id,
    athlete_id: athleteId,
    tanggal_tes: tanggal,
    created_at: `${tanggal}T08:00:00Z`,
    catatan: "",
    athletes: ATHLETES.find((athlete) => athlete.id === athleteId) || null,
    test_items: [item(nilai)],
    ...overrides,
  };
}

const SEASON = { start_date: "2026-01-01", end_date: "2026-12-31" };

const SESSIONS = [
  session("s1", "a1", "2026-02-10", 3.6),
  session("s2", "a1", "2026-03-10", 3.4),
  session("s3", "a2", "2026-02-12", 9.1),
  session("s4", "a1", "2025-12-01", 3.9), // di luar musim
];

/* ---------- sanitizeSheetName / sanitizeFilename ---------- */
test("sanitizeSheetName membersihkan karakter terlarang dan membatasi 31 karakter", () => {
  const name = sanitizeSheetName("Riwayat - Budi [20m]: tes/awal? *");
  assert.ok(name.length <= 31);
  assert.doesNotMatch(name, /[\[\]:*?/\\]/);
});

test("sanitizeSheetName memotong nama panjang dan membuat nama duplikat unik", () => {
  const long = sanitizeSheetName("Nama Atlet Yang Sangat Panjang Sekali Untuk Sheet Excel");
  assert.ok(long.length <= 31);

  const used = new Set();
  const first = sanitizeSheetName("Riwayat - Budi", used);
  const second = sanitizeSheetName("Riwayat - Budi", used);
  assert.equal(first, "Riwayat - Budi");
  assert.notEqual(first, second);
  assert.match(second, /\(2\)$/);
});

test("sanitizeFilename mengganti karakter yang tidak valid di nama file", () => {
  assert.equal(sanitizeFilename('Musim 2026/2027: "Pra"'), "Musim 2026-2027- -Pra-");
  assert.equal(sanitizeFilename(""), "sipatra");
});

/* ---------- buildHistoryRowsByAthlete ---------- */
test("buildHistoryRowsByAthlete mengelompokkan per atlet dan menyaring musim", () => {
  const groups = buildHistoryRowsByAthlete({ sessions: SESSIONS, athletes: ATHLETES, season: SEASON });
  assert.deepEqual(groups.map((group) => group.athleteName), ["Ani", "Budi"]);

  const budi = groups.find((group) => group.athleteId === "a1");
  assert.equal(budi.rows.length, 2);
  assert.ok(budi.rows.every((row) => row.tanggal >= "2026-01-01"));
  assert.equal(budi.cabang, "Atletik");
});

test("buildHistoryRowsByAthlete menghitung tren per jenis tes", () => {
  const groups = buildHistoryRowsByAthlete({ sessions: SESSIONS, athletes: ATHLETES, season: SEASON });
  const budi = groups.find((group) => group.athleteId === "a1");
  assert.equal(budi.rows[0].trendStatus, "awal");
  assert.equal(budi.rows[1].trendStatus, "membaik"); // 3.6 -> 3.4 untuk lower_better
  assert.equal(budi.rows[1].kategoriLabel, "Kecepatan");
});

test("buildHistoryRowsByAthlete menghormati pilihan atlet", () => {
  const groups = buildHistoryRowsByAthlete({
    sessions: SESSIONS,
    athletes: ATHLETES,
    season: SEASON,
    athleteIds: ["a2"],
  });
  assert.equal(groups.length, 1);
  assert.equal(groups[0].athleteId, "a2");
});

/* ---------- buildCalendarModel ---------- */
function makeWeeks() {
  return [
    { week_index: 1, start_date: "2026-01-05", end_date: "2026-01-11", periode: "Persiapan", phase_type: "general_prep", mesocycle_label: "Meso A", default_volume: 80, default_intensity: 40 },
    { week_index: 2, start_date: "2026-01-12", end_date: "2026-01-18", periode: "Persiapan", phase_type: "general_prep", mesocycle_label: "Meso A", default_volume: 85, default_intensity: 45 },
    { week_index: 3, start_date: "2026-01-19", end_date: "2026-01-25", periode: "Persiapan", phase_type: "specific_prep", mesocycle_label: "Meso B", default_volume: 90, default_intensity: 60 },
    { week_index: 4, start_date: "2026-01-26", end_date: "2026-02-01", periode: "Transisi", phase_type: "transition", mesocycle_label: "Meso C", default_volume: 30, default_intensity: 30 },
  ];
}

test("buildCalendarModel mengelompokkan periode, fase, dan mesocycle berurutan", () => {
  const model = buildCalendarModel({ season: SEASON, weeks: makeWeeks() });
  assert.equal(model.weekCount, 4);

  assert.equal(model.periodGroups.length, 2);
  assert.equal(model.periodGroups[0].rawKey, "Persiapan");
  assert.equal(model.periodGroups[0].colspan, 3);
  assert.equal(model.periodGroups[0].startPos, 1);
  assert.equal(model.periodGroups[0].endPos, 3);

  assert.deepEqual(model.phaseGroups.map((group) => [group.rawKey, group.colspan]), [
    ["general_prep", 2],
    ["specific_prep", 1],
    ["transition", 1],
  ]);
  assert.equal(model.mesoGroups.length, 3);
});

test("buildCalendarModel menata blok biomotor sesuai posisi minggu", () => {
  const blocks = [
    { id: "b1", biomotor: "kekuatan", startWeek: 1, endWeek: 2, color: "#F59E0B", label: "AA" },
  ];
  const model = buildCalendarModel({ season: SEASON, weeks: makeWeeks(), blocks });
  const kekuatan = model.biomotorRows.find((row) => row.key === "kekuatan");
  assert.equal(kekuatan.cells[0].type, "block");
  assert.equal(kekuatan.cells[0].startPos, 1);
  assert.equal(kekuatan.cells[0].endPos, 2);
  assert.equal(kekuatan.cells[1].type, "empty");
});

test("buildCalendarModel menandai agenda dan minggu kompetisi", () => {
  const events = [
    { id: "e1", type: "tes", title: "Tes awal", startDate: "2026-01-06", endDate: "2026-01-08" },
    { id: "e2", type: "try_out", title: "Uji coba", startDate: "2026-01-20", endDate: "2026-01-21" },
  ];
  const model = buildCalendarModel({
    season: { ...SEASON, competition_date: "2026-01-22" },
    weeks: makeWeeks(),
    events,
  });

  assert.equal(model.competitionWeek, 3);
  assert.deepEqual(model.eventCells[0].markers.map((marker) => marker.text), ["T"]);
  assert.deepEqual(model.eventCells[2].markers.map((marker) => marker.text), ["TO", "★"]);
});

/* ---------- Sheet pendukung ---------- */
test("buildPhaseSheetRows merangkum fase dan jumlah minggu", () => {
  const phases = [
    { phase_type: "general_prep", name: "Persiapan Umum", start_date: "2026-01-05", end_date: "2026-01-18", volume_level: "Tinggi", intensity_level: "Rendah", focus_text: "Fondasi" },
  ];
  const rows = buildPhaseSheetRows(phases, makeWeeks());
  assert.equal(rows.length, 1);
  assert.equal(rows[0].periode, "Persiapan");
  assert.equal(rows[0].weekCount, 2);
  assert.equal(rows[0].volume, "Tinggi");
});

test("buildEventSheetRows menentukan status tes dari sesi aktual", () => {
  const events = [
    { id: "e1", type: "tes", title: "Tes awal", startDate: "2026-01-06", endDate: "2026-01-08" },
    { id: "e2", type: "try_out", title: "Uji coba", startDate: "2026-01-20", endDate: "2026-01-21" },
  ];
  const items = [{ id: "i1", session_id: "s1", tanggal_tes: "2026-01-07" }];
  const rows = buildEventSheetRows(events, items);
  assert.equal(rows[0].status, "Terlaksana");
  assert.equal(rows[0].resultCount, 1);
  assert.equal(rows[1].status, "Agenda");
});
