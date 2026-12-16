// Katalog tes biomotor (dinamis).
// - testKey = identitas unik per varian tes (dipakai untuk pisah riwayat/grafik)
// - arah: lower_better = makin kecil makin baik, higher_better = makin besar makin baik
// - fields: definisi input yang ditampilkan saat item tes dipilih

export const TEST_CATEGORIES = [
  {
    key: "antropometri",
    label: "Antropometri",
    direction: "lower_better",
    directionLabel: "Gabungan (lihat tiap tes)",
    options: [
      { testKey: "antropometri_body_fat_pct", label: "Persentase Lemak Tubuh (Body Fat)", unit: "%", direction: "lower_better", directionLabel: "Makin kecil makin baik", fields: [{ name: "nilai", label: "Body Fat", unit: "%", type: "number", min: 0, max: 100, step: "0.1", placeholder: "contoh: 18.5" }] },
      { testKey: "antropometri_whr", label: "Rasio Lingkar Pinggang-Pinggul (WHR)", unit: "rasio", direction: "lower_better", directionLabel: "Makin kecil makin baik", fields: [{ name: "nilai", label: "WHR", unit: "rasio", type: "number", min: 0, max: 3, step: "0.01", placeholder: "contoh: 0.85" }] },
      { testKey: "antropometri_vital_capacity", label: "Kapasitas Vital Paru (Spirometri)", unit: "ml", direction: "higher_better", directionLabel: "Makin besar makin baik", fields: [{ name: "nilai", label: "Kapasitas Vital", unit: "ml", type: "number", min: 0, step: "1", placeholder: "contoh: 3500" }] },
    ],
  },
  {
    key: "kecepatan",
    label: "Kecepatan",
    direction: "lower_better",
    directionLabel: "Makin kecil makin baik",
    options: [
      { testKey: "kecepatan_sprint_10m", label: "Sprint 10m (Akselerasi Awal)", unit: "detik", fields: [{ name: "waktu", label: "Waktu", unit: "detik", type: "number", min: 0, step: "0.01", placeholder: "contoh: 1.85" }] },
      { testKey: "kecepatan_sprint_20m", label: "Sprint 20 m", unit: "detik", fields: [{ name: "waktu", label: "Waktu", unit: "detik", type: "number", min: 0, step: "0.01", placeholder: "contoh: 3.45" }] },
      { testKey: "kecepatan_sprint_30m", label: "Sprint 30 m", unit: "detik", fields: [{ name: "waktu", label: "Waktu", unit: "detik", type: "number", min: 0, step: "0.01", placeholder: "contoh: 4.80" }] },
      { testKey: "kecepatan_sprint_40m", label: "Sprint 40 m", unit: "detik", fields: [{ name: "waktu", label: "Waktu", unit: "detik", type: "number", min: 0, step: "0.01", placeholder: "contoh: 6.10" }] },
      { testKey: "kecepatan_sprint_50m", label: "Sprint 50 m", unit: "detik", fields: [{ name: "waktu", label: "Waktu", unit: "detik", type: "number", min: 0, step: "0.01", placeholder: "contoh: 7.20" }] },
      { testKey: "kecepatan_sprint_60m", label: "Sprint 60 m", unit: "detik", fields: [{ name: "waktu", label: "Waktu", unit: "detik", type: "number", min: 0, step: "0.01", placeholder: "contoh: 8.40" }] },
      { testKey: "kecepatan_sprint_100m", label: "Sprint 100m (Kecepatan Maksimal)", unit: "detik", fields: [{ name: "waktu", label: "Waktu", unit: "detik", type: "number", min: 0, step: "0.01", placeholder: "contoh: 13.50" }] },
      { testKey: "kecepatan_flying_sprint_20m", label: "Flying Sprint 20m", unit: "detik", fields: [{ name: "waktu", label: "Waktu", unit: "detik", type: "number", min: 0, step: "0.01", placeholder: "contoh: 2.60" }] },
    ],
  },
  {
    key: "daya_ledak",
    label: "Daya Ledak",
    direction: "higher_better",
    directionLabel: "Makin besar makin baik",
    options: [
      { testKey: "daya_ledak_vertical_jump", label: "Vertical Jump", unit: "cm", fields: [{ name: "jarak", label: "Tinggi lompatan", unit: "cm", type: "number", min: 0, step: "0.1", placeholder: "contoh: 45" }] },
      { testKey: "daya_ledak_standing_broad_jump", label: "Standing Broad Jump", unit: "cm", fields: [{ name: "jarak", label: "Jarak lompatan", unit: "cm", type: "number", min: 0, step: "0.1", placeholder: "contoh: 220" }] },
      { testKey: "daya_ledak_medicine_ball_throw", label: "Medicine Ball Throw", unit: "cm", fields: [{ name: "jarak", label: "Jarak lemparan", unit: "cm", type: "number", min: 0, step: "0.1", placeholder: "contoh: 450" }] },
      { testKey: "daya_ledak_cmj", label: "Countermovement Jump (CMJ)", unit: "cm", fields: [{ name: "jarak", label: "Tinggi lompatan", unit: "cm", type: "number", min: 0, step: "0.1", placeholder: "contoh: 42" }] },
      { testKey: "daya_ledak_squat_jump", label: "Squat Jump (SJ - Non-Countermovement)", unit: "cm", fields: [{ name: "jarak", label: "Tinggi lompatan", unit: "cm", type: "number", min: 0, step: "0.1", placeholder: "contoh: 38" }] },
      { testKey: "daya_ledak_triple_hop_jump", label: "Triple Hop Jump", unit: "meter", fields: [{ name: "jarak", label: "Jarak total", unit: "meter", type: "number", min: 0, step: "0.01", placeholder: "contoh: 6.50" }] },
      { testKey: "daya_ledak_single_leg_hop", label: "Single Leg Hop Test (Rata-rata Kanan/Kiri)", unit: "meter", fields: [{ name: "jarak", label: "Jarak rata-rata", unit: "meter", type: "number", min: 0, step: "0.01", placeholder: "contoh: 1.80" }] },
      { testKey: "daya_ledak_drop_jump_rsi", label: "Drop Jump (Reactive Strength Index / RSI)", unit: "indeks", fields: [{ name: "nilai", label: "RSI", unit: "indeks", type: "number", min: 0, step: "0.01", placeholder: "contoh: 1.25" }] },
      { testKey: "daya_ledak_seated_med_ball_throw", label: "Seated Medicine Ball Throw (Tolak Bola Duduk)", unit: "meter", fields: [{ name: "jarak", label: "Jarak lemparan", unit: "meter", type: "number", min: 0, step: "0.01", placeholder: "contoh: 4.20" }] },
      { testKey: "daya_ledak_power_clean_1rm", label: "Power Clean 1RM", unit: "kg", fields: [{ name: "beban", label: "Beban maksimal", unit: "kg", type: "number", min: 0, step: "0.1", placeholder: "contoh: 60" }] },
    ],
  },
  {
    key: "kekuatan",
    label: "Kekuatan",
    direction: "higher_better",
    directionLabel: "Makin besar makin baik",
    options: [
      { testKey: "kekuatan_push_up_30s", label: "Push-up (30 detik)", unit: "repetisi", fields: [{ name: "repetisi", label: "Jumlah repetisi", unit: "repetisi", type: "number", min: 0, step: "1", placeholder: "contoh: 25" }] },
      { testKey: "kekuatan_sit_up_30s", label: "Sit-up (30 detik)", unit: "repetisi", fields: [{ name: "repetisi", label: "Jumlah repetisi", unit: "repetisi", type: "number", min: 0, step: "1", placeholder: "contoh: 28" }] },
      { testKey: "kekuatan_pull_up_30s", label: "Pull-up (30 detik)", unit: "repetisi", fields: [{ name: "repetisi", label: "Jumlah repetisi", unit: "repetisi", type: "number", min: 0, step: "1", placeholder: "contoh: 10" }] },
      { testKey: "kekuatan_back_up_30s", label: "Back-up (30 detik)", unit: "repetisi", fields: [{ name: "repetisi", label: "Jumlah repetisi", unit: "repetisi", type: "number", min: 0, step: "1", placeholder: "contoh: 20" }] },
      { testKey: "kekuatan_handgrip", label: "Handgrip", unit: "kg", fields: [{ name: "kg", label: "Kekuatan genggam", unit: "kg", type: "number", min: 0, step: "0.1", placeholder: "contoh: 38.5" }] },
      { testKey: "kekuatan_leg_back_dynamometer", label: "Leg & Back Dynamometer", unit: "kg", fields: [{ name: "kg", label: "Kekuatan tarik", unit: "kg", type: "number", min: 0, step: "0.1", placeholder: "contoh: 120" }] },
      { testKey: "kekuatan_back_squat_1rm", label: "Back Squat 1RM", unit: "kg", fields: [{ name: "kg", label: "Beban maksimal", unit: "kg", type: "number", min: 0, step: "0.1", placeholder: "contoh: 100" }] },
      { testKey: "kekuatan_bench_press_1rm", label: "Bench Press 1RM", unit: "kg", fields: [{ name: "kg", label: "Beban maksimal", unit: "kg", type: "number", min: 0, step: "0.1", placeholder: "contoh: 70" }] },
      { testKey: "kekuatan_deadlift_1rm", label: "Deadlift 1RM", unit: "kg", fields: [{ name: "kg", label: "Beban maksimal", unit: "kg", type: "number", min: 0, step: "0.1", placeholder: "contoh: 140" }] },
      { testKey: "kekuatan_overhead_press_1rm", label: "Overhead / Shoulder Press 1RM", unit: "kg", fields: [{ name: "kg", label: "Beban maksimal", unit: "kg", type: "number", min: 0, step: "0.1", placeholder: "contoh: 45" }] },
      { testKey: "kekuatan_barbell_row_1rm", label: "Barbell Row / Bent-Over Row 1RM", unit: "kg", fields: [{ name: "kg", label: "Beban maksimal", unit: "kg", type: "number", min: 0, step: "0.1", placeholder: "contoh: 65" }] },
    ],
  },
  {
    key: "daya_tahan_otot",
    label: "Daya Tahan Otot",
    direction: "higher_better",
    directionLabel: "Makin besar makin baik",
    options: [
      { testKey: "daya_tahan_otot_push_up_60s", label: "Push-up (60 detik)", unit: "repetisi", fields: [{ name: "repetisi", label: "Jumlah repetisi", unit: "repetisi", type: "number", min: 0, step: "1", placeholder: "contoh: 40" }] },
      { testKey: "daya_tahan_otot_sit_up_60s", label: "Sit-up (60 detik)", unit: "repetisi", fields: [{ name: "repetisi", label: "Jumlah repetisi", unit: "repetisi", type: "number", min: 0, step: "1", placeholder: "contoh: 45" }] },
      { testKey: "daya_tahan_otot_pull_up_60s", label: "Pull-up (60 detik)", unit: "repetisi", fields: [{ name: "repetisi", label: "Jumlah repetisi", unit: "repetisi", type: "number", min: 0, step: "1", placeholder: "contoh: 12" }] },
      { testKey: "daya_tahan_otot_back_up_60s", label: "Back-up (60 detik)", unit: "repetisi", fields: [{ name: "repetisi", label: "Jumlah repetisi", unit: "repetisi", type: "number", min: 0, step: "1", placeholder: "contoh: 35" }] },
      { testKey: "daya_tahan_otot_wall_sit", label: "Wall Sit", unit: "detik", fields: [{ name: "waktu", label: "Waktu bertahan", unit: "detik", type: "number", min: 0, step: "1", placeholder: "contoh: 90" }] },
      { testKey: "daya_tahan_otot_squat_jump_60s", label: "Squat Jump (60 Detik)", unit: "repetisi", fields: [{ name: "repetisi", label: "Jumlah repetisi", unit: "repetisi", type: "number", min: 0, step: "1", placeholder: "contoh: 50" }] },
      { testKey: "daya_tahan_otot_chin_up_60s", label: "Chin-up (60 Detik)", unit: "repetisi", fields: [{ name: "repetisi", label: "Jumlah repetisi", unit: "repetisi", type: "number", min: 0, step: "1", placeholder: "contoh: 10" }] },
      { testKey: "daya_tahan_otot_dips_60s", label: "Dips (60 Detik)", unit: "repetisi", fields: [{ name: "repetisi", label: "Jumlah repetisi", unit: "repetisi", type: "number", min: 0, step: "1", placeholder: "contoh: 20" }] },
      { testKey: "daya_tahan_otot_plank", label: "Plank Test (Core Endurance)", unit: "detik", fields: [{ name: "waktu", label: "Waktu bertahan", unit: "detik", type: "number", min: 0, step: "1", placeholder: "contoh: 120" }] },
      { testKey: "daya_tahan_otot_side_plank_avg", label: "Side Plank Test (Kanan/Kiri Rata-rata)", unit: "detik", fields: [{ name: "waktu", label: "Waktu rata-rata", unit: "detik", type: "number", min: 0, step: "1", placeholder: "contoh: 60" }] },
      { testKey: "daya_tahan_otot_flexed_arm_hang", label: "Flexed Arm Hang (Gantung Siku Tekuk)", unit: "detik", fields: [{ name: "waktu", label: "Waktu bertahan", unit: "detik", type: "number", min: 0, step: "0.1", placeholder: "contoh: 35.5" }] },
    ],
  },
  {
    key: "kelincahan",
    label: "Kelincahan",
    direction: "lower_better",
    directionLabel: "Makin kecil makin baik",
    options: [
      { testKey: "kelincahan_shuttle_4x10m", label: "Shuttle Run 4 x 10 m", unit: "detik", fields: [{ name: "waktu", label: "Waktu", unit: "detik", type: "number", min: 0, step: "0.01", placeholder: "contoh: 10.2" }] },
      { testKey: "kelincahan_illinois", label: "Illinois Agility Run", unit: "detik", fields: [{ name: "waktu", label: "Waktu", unit: "detik", type: "number", min: 0, step: "0.01", placeholder: "contoh: 17.5" }] },
      { testKey: "kelincahan_t_test", label: "T-Test", unit: "detik", fields: [{ name: "waktu", label: "Waktu", unit: "detik", type: "number", min: 0, step: "0.01", placeholder: "contoh: 10.8" }] },
      { testKey: "kelincahan_hexagon", label: "Hexagon Test", unit: "detik", fields: [{ name: "waktu", label: "Waktu", unit: "detik", type: "number", min: 0, step: "0.01", placeholder: "contoh: 12.4" }] },
      { testKey: "kelincahan_arrowhead", label: "Arrowhead Agility Test", unit: "detik", fields: [{ name: "waktu", label: "Waktu", unit: "detik", type: "number", min: 0, step: "0.01", placeholder: "contoh: 17.20" }] },
      { testKey: "kelincahan_505", label: "505 Agility Test", unit: "detik", fields: [{ name: "waktu", label: "Waktu", unit: "detik", type: "number", min: 0, step: "0.01", placeholder: "contoh: 2.45" }] },
      { testKey: "kelincahan_pro_agility_5_10_5", label: "Pro Agility Test (5-10-5 Shuttle)", unit: "detik", fields: [{ name: "waktu", label: "Waktu", unit: "detik", type: "number", min: 0, step: "0.01", placeholder: "contoh: 5.10" }] },
      { testKey: "kelincahan_zig_zag_run", label: "Zig-Zag Run Test", unit: "detik", fields: [{ name: "waktu", label: "Waktu", unit: "detik", type: "number", min: 0, step: "0.01", placeholder: "contoh: 24.50" }] },
      { testKey: "kelincahan_edgren_side_step", label: "Edgren Side-Step Test", unit: "meter", direction: "higher_better", directionLabel: "Makin besar makin baik", fields: [{ name: "jarak", label: "Jarak/Skor", unit: "meter", type: "number", min: 0, step: "1", placeholder: "contoh: 18" }] },
    ],
  },
  {
    key: "kelentukan",
    label: "Kelentukan",
    direction: "higher_better",
    directionLabel: "Makin besar makin baik",
    options: [
      { testKey: "kelentukan_sit_and_reach", label: "Sit and Reach", unit: "cm", fields: [{ name: "jarak", label: "Jangkauan", unit: "cm", type: "number", step: "0.1", placeholder: "contoh: 15 (boleh minus)" }] },
      { testKey: "kelentukan_standing_trunk_flexion", label: "Standing Trunk Flexion", unit: "cm", fields: [{ name: "jarak", label: "Jangkauan", unit: "cm", type: "number", step: "0.1", placeholder: "contoh: 5 (boleh minus)" }] },
      { testKey: "kelentukan_shoulder_elevation", label: "Shoulder Elevation / Flexion Test (Kelentukan Bahu)", unit: "cm", fields: [{ name: "jarak", label: "Jangkauan", unit: "cm", type: "number", min: 0, step: "0.1", placeholder: "contoh: 40" }] },
      { testKey: "kelentukan_bridge_test", label: "Bridge Test (Kelentukan Punggung/Kayang)", unit: "cm", direction: "lower_better", directionLabel: "Makin kecil makin baik", fields: [{ name: "jarak", label: "Jarak", unit: "cm", type: "number", min: 0, step: "0.1", placeholder: "contoh: 25" }] },
      { testKey: "kelentukan_ankle_dorsiflexion", label: "Ankle Dorsiflexion (Knee-to-Wall Test)", unit: "cm", fields: [{ name: "jarak", label: "Jarak", unit: "cm", type: "number", min: 0, step: "0.1", placeholder: "contoh: 10" }] },
    ],
  },
  {
    key: "kardiovaskular",
    label: "Daya Tahan Kardiovaskular",
    direction: "higher_better",
    directionLabel: "Makin besar makin baik (VO2max)",
    options: [
      {
        testKey: "kardio_mft",
        label: "Bleep Test / MFT (Level & Balikan)",
        unit: "ml/kg/menit",
        kind: "mft",
        fields: [
          { name: "level", label: "Level", unit: "level", type: "number", min: 1, step: "1", placeholder: "contoh: 7" },
          { name: "balikan", label: "Balikan (shuttle)", unit: "balikan", type: "number", min: 1, step: "1", placeholder: "contoh: 4" },
        ],
      },
      {
        testKey: "kardio_cooper_12min",
        label: "Tes Lari 12 Menit (Cooper Test)",
        unit: "ml/kg/menit",
        kind: "cooper",
        fields: [
          { name: "jarak_meter", label: "Jarak tempuh", unit: "meter", type: "number", min: 0, step: "1", placeholder: "contoh: 2400" },
        ],
      },
      {
        testKey: "kardio_lari_2400m",
        label: "Tes Lari 2.400 Meter",
        unit: "ml/kg/menit",
        kind: "run2400",
        fields: [
          { name: "menit", label: "Menit", unit: "menit", type: "number", min: 0, step: "1", placeholder: "contoh: 12" },
          { name: "detik", label: "Detik", unit: "detik", type: "number", min: 0, max: 59.99, step: "0.01", placeholder: "contoh: 30" },
        ],
      },
      {
        testKey: "kardio_yoyo_ir1",
        label: "Yo-Yo Intermittent Recovery Test (Level 1)",
        unit: "ml/kg/menit",
        kind: "yoyo_ir1",
        fields: [
          { name: "jarak_meter", label: "Total jarak", unit: "meter", type: "number", min: 0, step: "1", placeholder: "contoh: 1200" },
        ],
      },
      { testKey: "kardio_harvard_step", label: "Harvard Step Test (Indeks Kebugaran)", unit: "skor", fields: [{ name: "nilai", label: "Skor indeks", unit: "skor", type: "number", min: 0, step: "0.1", placeholder: "contoh: 75.5" }] },
      { testKey: "kardio_cooper_swim_12min", label: "Tes Renang 12 Menit (Cooper Swim)", unit: "meter", direction: "higher_better", directionLabel: "Makin besar makin baik", fields: [{ name: "jarak", label: "Jarak tempuh", unit: "meter", type: "number", min: 0, step: "1", placeholder: "contoh: 500" }] },
      {
        testKey: "kardio_lari_1600m",
        label: "Lari 1.600 Meter (1 Mile Run)",
        unit: "ml/kg/menit",
        kind: "run1600",
        fields: [
          { name: "menit", label: "Menit", unit: "menit", type: "number", min: 0, step: "1", placeholder: "contoh: 8" },
          { name: "detik", label: "Detik", unit: "detik", type: "number", min: 0, max: 59.99, step: "0.01", placeholder: "contoh: 30" },
        ],
      },
      { testKey: "kardio_astrand_ryhming", label: "Astrand-Ryhming Cycle Ergometer Test (Sepeda Statis)", unit: "ml/kg/menit", fields: [{ name: "vo2max", label: "VO2max", unit: "ml/kg/menit", type: "number", min: 0, step: "0.1", placeholder: "contoh: 42.5" }] },
    ],
  },
  {
    key: "keseimbangan_koordinasi",
    label: "Keseimbangan & Koordinasi",
    direction: "higher_better",
    directionLabel: "Makin besar makin baik",
    options: [
      { testKey: "keseimbangan_stork_stand", label: "Stork Stand (Berdiri Satu Kaki)", unit: "detik", fields: [{ name: "waktu", label: "Waktu bertahan", unit: "detik", type: "number", min: 0, step: "0.01", placeholder: "contoh: 30" }] },
      { testKey: "koordinasi_wall_toss_30s", label: "Wall Toss Test (30 detik)", unit: "repetisi", fields: [{ name: "repetisi", label: "Jumlah tangkapan", unit: "repetisi", type: "number", min: 0, step: "1", placeholder: "contoh: 25" }] },
      { testKey: "keseimbangan_y_balance", label: "Y-Balance Test (Keseimbangan Dinamis)", unit: "cm", fields: [{ name: "jarak", label: "Jangkauan rata-rata", unit: "cm", type: "number", min: 0, step: "0.1", placeholder: "contoh: 85.5" }] },
      { testKey: "koordinasi_ruler_drop", label: "Ruler Drop Test (Kecepatan Reaksi)", unit: "cm", direction: "lower_better", directionLabel: "Makin kecil makin baik", fields: [{ name: "jarak", label: "Jarak tangkap", unit: "cm", type: "number", min: 0, step: "0.1", placeholder: "contoh: 12.5" }] },
      { testKey: "koordinasi_soda_pop", label: "Soda Pop Test (Koordinasi Mata-Tangan)", unit: "detik", direction: "lower_better", directionLabel: "Makin kecil makin baik", fields: [{ name: "waktu", label: "Waktu", unit: "detik", type: "number", min: 0, step: "0.01", placeholder: "contoh: 9.50" }] },
    ],
  },
  {
    key: "anaerobik",
    label: "Anaerobik",
    direction: "higher_better",
    directionLabel: "Gabungan (lihat tiap tes)",
    options: [
      { testKey: "anaerobik_rast_rata_rata", label: "RAST (Running-based Anaerobic Sprint Test) - Rata-rata", unit: "detik", direction: "lower_better", directionLabel: "Makin kecil makin baik", fields: [{ name: "waktu", label: "Waktu rata-rata", unit: "detik", type: "number", min: 0, step: "0.01", placeholder: "contoh: 6.50" }] },
      { testKey: "anaerobik_wingate_peak_power", label: "Wingate Anaerobic Test 30s (Peak Power)", unit: "watt/kg", direction: "higher_better", directionLabel: "Makin besar makin baik", fields: [{ name: "nilai", label: "Peak Power", unit: "watt/kg", type: "number", min: 0, step: "0.1", placeholder: "contoh: 10.5" }] },
      { testKey: "anaerobik_lari_300m", label: "Lari 300 Meter (Anaerobic Capacity)", unit: "detik", direction: "lower_better", directionLabel: "Makin kecil makin baik", fields: [{ name: "waktu", label: "Waktu", unit: "detik", type: "number", min: 0, step: "0.01", placeholder: "contoh: 48.50" }] },
      {
        testKey: "anaerobik_lari_400m",
        label: "Lari 400 Meter (Speed Endurance / Lactate Tolerance)",
        unit: "detik",
        kind: "time_min_sec",
        direction: "lower_better",
        directionLabel: "Makin kecil makin baik",
        fields: [
          { name: "menit", label: "Menit", unit: "menit", type: "number", min: 0, step: "1", placeholder: "contoh: 1" },
          { name: "detik", label: "Detik", unit: "detik", type: "number", min: 0, max: 59.99, step: "0.01", placeholder: "contoh: 15.20" },
        ],
      },
      { testKey: "anaerobik_suicide_run", label: "Suicide Run / Line Drill Test (17m-28m)", unit: "detik", direction: "lower_better", directionLabel: "Makin kecil makin baik", fields: [{ name: "waktu", label: "Waktu", unit: "detik", type: "number", min: 0, step: "0.01", placeholder: "contoh: 28.50" }] },
      { testKey: "anaerobik_cunningham_faulkner", label: "Cunningham & Faulkner Treadmill Test", unit: "detik", direction: "higher_better", directionLabel: "Makin besar makin baik", fields: [{ name: "waktu", label: "Waktu bertahan", unit: "detik", type: "number", min: 0, step: "1", placeholder: "contoh: 60" }] },
    ],
  },
];

export const CATEGORY_BY_KEY = Object.fromEntries(
  TEST_CATEGORIES.map((category) => [category.key, category])
);

export function getOption(categoryKey, testKey) {
  const category = CATEGORY_BY_KEY[categoryKey];
  if (!category) return null;
  return category.options.find((option) => option.testKey === testKey) || null;
}

export function getOptionByTestKey(testKey) {
  for (const category of TEST_CATEGORIES) {
    const option = category.options.find((item) => item.testKey === testKey);
    if (option) return { category, option };
  }
  return null;
}

export function allTestOptions() {
  return TEST_CATEGORIES.flatMap((category) =>
    category.options.map((option) => ({
      ...option,
      categoryKey: category.key,
      categoryLabel: category.label,
      direction: option.direction || category.direction,
      directionLabel: option.directionLabel || category.directionLabel,
    }))
  );
}
