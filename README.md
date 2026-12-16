# SIPATRA
**Sistem Informasi Pemantauan Performa Atlet** (Sport Performance Monitoring)

SIPATRA adalah web app statis (HTML/CSS/JavaScript) untuk pelatih mencatat profil atlet, menjalankan sesi tes fisik, memantau tren performa, dan membuat laporan siap cetak/PDF. Data disimpan aman per akun pelatih menggunakan **Supabase Auth + Postgres (RLS)**.

## Fitur utama
- **Login pelatih** (email + password, Supabase Auth).
- **5 menu utama:** Dashboard, Data Atlet, **Monitoring Tes** (tab Catat Sesi Tes + Riwayat & Grafik), Laporan Atlet, dan **Perencanaan Musim** (tab Kalender Musim + Program Latihan + Atlet & Target + Pengaturan Fase).
- **Program latihan terintegrasi:** sesi latihan harian yang menempel pada minggu/fase musim, bisa untuk tim atau atlet tertentu, lengkap dengan status rencana/terlaksana/dilewati, volume-intensitas, dan filter atlet/status.
- **Dashboard aksi cepat:** ringkasan atlet, sesi, progres, **agenda terdekat** dari kalender musim, daftar **atlet yang perlu tes** (belum pernah tes atau >30 hari), dan **musim yang sedang berjalan**.
- **Data Atlet:** profil + antropometri (nama, Tgl lahir/usia, L/P, cabang olahraga, TB, BB, rentang lengan, IMT otomatis).
- **Monitoring Tes — Catat Sesi Tes:** pilih atlet + tanggal (default hari ini, tombol **Hari ini**; jika dikosongkan tetap tersimpan sebagai hari ini), input antropometri sesi, tambah item tes dinamis (multi-item dalam 1 sesi).
- **Monitoring Tes — Riwayat & Grafik:** filter per atlet, jenis tes spesifik (`test_key`), dan **musim** (rentang tanggal), grafik tren layar penuh dengan mode **Per Minggu** (rata-rata + rentang min-maks) atau **Per Sesi**, evaluasi awal vs terakhir (naik/turun sesuai arah tes), export CSV, dan **Export Excel berwarna** (pilih atlet via checkbox; satu sheet per atlet). Dashboard memakai toggle yang sama.
- **Laporan Atlet:** profil, antropometri terakhir, ringkasan evaluasi per jenis tes, riwayat sesi, tombol **Cetak / Simpan PDF**.
- **Perencanaan Musim (Bompa MVP 1 + Fase 1):** musim per cabang olahraga (macrocycle), fase Bompa monocycle (Persiapan Umum, Persiapan Khusus, Pra-Kompetisi, Tapering/Peaking, Kompetisi Utama, Transisi), timeline/Gantt, serta **matriks Kalender Periodisasi horizontal** (1 minggu = 1 kolom, label kiri sticky, scroll horizontal, zoom 40/52/68/88px). Baris matriks: Bulan, Minggu, Tanggal, Periode, Fase, Tes & Kom, Mesocycle, lima baris biomotor (Kekuatan, Kecepatan, Daya Tahan, Fleksibilitas, Mental), dan kurva volume vs intensitas SVG yang sejajar kolom. Blok sub-fase biomotor bisa diatur sebagai rentang berwarna, diedit lewat modal, dan dipakai untuk menandai tahapan (AA → MAX STRENGTH → POWER, dan seterusnya). Agenda **Tes / Try Out / Try In** bisa direncanakan langsung dari baris Tes & Kom (rentang tanggal); agenda Tes bisa ditandai terlaksana otomatis bila hasil tes sudah diinput pada rentang tanggalnya. Assign atlet, target standar cabor, target per atlet, serta aktual/status yang dihitung otomatis dari data tes pada periode musim.
- **Isolasi data:** setiap pelatih hanya melihat data miliknya (RLS `user_id = auth.uid()`).
- **UI:** Executive Dark Sport Tech, responsif desktop/tablet/mobile.

## Struktur proyek
```text
SIPATRA/
  index.html
  favicon.svg
  css/style.css
  js/
    config.js          # isi SUPABASE_URL + SUPABASE_ANON_KEY
    supabaseClient.js
    auth.js
    storage.js
    tests.js           # katalog kategori/jenis tes
    calc.js            # IMT, VO2max, tren
    charts.js          # Chart.js tren + kurva SVG volume/intensitas matriks
    periodization.js   # helper minggu musim, fase dominan, blok biomotor, geometri kurva
    exportExcel.js     # export XLSX berwarna (riwayat tes & kalender periodisasi)
    app.js             # UI/orchestrator
  supabase/
    schema.sql         # tabel + RLS + GRANT
    planning_mvp1.sql  # blok MVP 1 Perencanaan Musim (bisa dijalankan terpisah)
    annual_plan.sql    # blok Fase 1 Periodisasi Latihan mingguan (jalankan setelah planning_mvp1.sql)
    biomotor_blocks.sql # kolom JSONB blok sub-fase biomotor (Fase 1.1)
    season_events.sql  # kolom JSONB agenda Tes/Try Out/Try In (Fase 1.2)
    training_program.sql # tabel sesi latihan + profil individu atlet (Fase 2)
  README.md
```

## Setup Supabase
1. Buat project di Supabase.
2. Buka **SQL Editor** lalu jalankan isi `supabase/schema.sql`.
   - Jika database sudah berisi data 5 menu lama dan hanya ingin menambah modul Perencanaan Musim, cukup jalankan `supabase/planning_mvp1.sql`.
   - Untuk mengaktifkan **Periodisasi Latihan mingguan + kurva volume/intensitas**, jalankan `supabase/annual_plan.sql` setelah `planning_mvp1.sql`.
   - Untuk mengaktifkan **blok sub-fase biomotor** pada matriks Kalender Periodisasi, jalankan `supabase/biomotor_blocks.sql` setelah `annual_plan.sql`.
   - Untuk mengaktifkan **agenda Tes / Try Out / Try In**, jalankan `supabase/season_events.sql` setelah `annual_plan.sql`.
   - Untuk mengaktifkan **Program Latihan harian + fokus/override beban individu atlet**, jalankan `supabase/training_program.sql` setelah `annual_plan.sql`.
3. Buka **Authentication > Providers > Email**.
   - Untuk pengujian lokal cepat: nonaktifkan konfirmasi email (opsional), supaya akun bisa langsung login setelah daftar.
   - Jika konfirmasi email aktif: cek inbox/spam lalu konfirmasi dulu sebelum login.
4. Ambil kredensial di **Project Settings > API**:
   - **Project URL** -> `SUPABASE_URL`
   - **Publishable/anon key** -> `SUPABASE_ANON_KEY` (aman untuk frontend dengan RLS)
   - **JANGAN** memakai `service_role` / secret key di frontend.

## Konfigurasi aplikasi
Edit `js/config.js`:
```js
export const SUPABASE_URL = "https://YOUR_PROJECT.supabase.co";
export const SUPABASE_ANON_KEY = "YOUR_PUBLISHABLE_OR_ANON_KEY";
```

## Menjalankan lokal
Karena app memakai ES Modules (`type="module"`), jalankan lewat web server lokal (bukan double-click `index.html`).

Contoh:
```bash
python -m http.server 5500
```
Lalu buka `http://localhost:5500/` (atau gunakan VS Code Live Server).

## Cara pakai singkat
1. Daftar akun pelatih, lalu masuk.
2. Tambah atlet di menu **Data Atlet**.
3. Buka **Monitoring Tes → Catat Sesi Tes**: pilih atlet, cek tanggal (otomatis hari ini / klik **Hari ini**), isi antropometri, tambah satu/lebih item tes, lalu simpan.
4. Lihat grafik & tren di **Dashboard** atau tab **Riwayat & Grafik** pada menu Monitoring Tes. Gunakan filter **Musim** untuk membatasi riwayat/grafik ke satu periode musim.
5. Cetak atau simpan PDF di **Laporan Atlet**.
6. Buka **Perencanaan Musim**. Halaman ini dibagi empat tab:
   - **Kalender Musim:** timeline fase Bompa dan matriks Kalender Periodisasi.
   - **Program Latihan:** sesi latihan harian per minggu, bisa untuk tim atau atlet tertentu. Filter berdasarkan atlet/status; klik sesi untuk edit, atau **+ Sesi** pada minggu untuk menambah.
   - **Atlet & Target:** atlet yang ikut musim ini, target standar cabor, target per atlet, rekap tim, serta **Fokus & Beban Individu**.
   - **Pengaturan Fase:** daftar fase/mesocycle yang bisa ditambah atau diedit.
   - Klik **+ Buat Musim**, pilih cabang olahraga, periode, dan kompetisi utama.
   - Sistem otomatis membuat fase Bompa monocycle. Fase bisa diedit/ditambah atau digenerate ulang (termasuk label mesocycle dan fokus biomotor).
   - Klik **Buat/Perbarui Minggu** untuk memecah musim menjadi minggu Senin-Minggu. Fase dominan, mesocycle, fokus, dan beban default diwarisi otomatis.
   - Matriks **Kalender Periodisasi** menampilkan satu kolom per minggu. Geser horizontal untuk melihat seluruh musim; label kiri tetap terlihat. Gunakan tombol **− / M / +** untuk mengatur lebar kolom minggu.
   - Klik kolom minggu (baris Minggu/Tanggal/Periode/Fase/Mesocycle atau area kurva) untuk membuka panel edit di kanan. Nilai yang sudah dikustom tidak tertimpa saat sinkron ulang; gunakan **Isi dari Fase** untuk kembali ke nilai default.
   - Klik blok berwarna pada baris biomotor (atau sel kosongnya) untuk menambah/mengubah sub-fase: pilih baris biomotor, minggu mulai/selesai, label, dan warna. Pratinjau langsung mengikuti perubahan; blok yang bertabrakan ditolak dan ditandai merah. Blok disimpan di kolom JSONB `sport_seasons.biomotor_blocks` (tanpa tabel baru).
   - Klik tombol **+** kecil di sel **Tes & Kom** untuk menambah agenda (Tes / Try Out / Try In) dengan rentang tanggal. Klik badge agenda untuk edit/hapus. Agenda rentang beberapa hari tampil di setiap minggu yang terlewati. Agenda Tes menampilkan status rencana/terlaksana (otomatis bila ada sesi tes aktual pada rentang tanggalnya) dan tombol **Input Hasil** yang membuka *Monitoring Tes → Catat Sesi Tes* dengan tanggal terisi; Try Out/Try In hanya agenda (tanpa input hasil). Menghapus agenda tidak menghapus data tes.
   - Pilih atlet dari cabang tersebut, lalu simpan. Target cabor otomatis disalin ke target individu jika sudah ada.
   - Tambahkan **Target Cabor** (parameter tes, nilai target, fase/deadline, prioritas).
   - Buka tab **Per Atlet** untuk baseline, target, aktual, capaian, dan status; tab **Rekap Tim** untuk agregat cabor.
   - Aktual dihitung dari `test_items` pada rentang tanggal musim; target tidak menduplikasi data tes.
   - Pada tab **Atlet & Target**, bagian **Fokus & Beban Individu** menyimpan fokus/catatan atlet dan override volume-intensitas mingguan. Override hanya berlaku untuk atlet tersebut dan tidak mengubah kalender master bersama.

## Katalog tes (termasuk 47 tes tambahan)
Kategori:
- Antropometri
- Kecepatan
- Daya Ledak (Power)
- Kekuatan
- Daya Tahan Otot
- Kelincahan
- Kelentukan
- Daya Tahan Kardiovaskular (VO2max)
- Keseimbangan / Koordinasi
- Anaerobik

Termasuk (contoh): RAST, Margaria-Kalamen, Vertical Jump seri, Broad/Triple/Hop, Medicine Ball (cm) & Seated Medicine Ball Throw (m), 1RM/dynamometer, squat/jump test, plank/hold, COD/505/Illinois/T-test/hexagon/shuttle, sit & reach seri, Cooper, balke, lari 1.5/2.4/1600m, MFT, Yo-Yo, step test/Astrand, renang 12 menit (jarak meter), Wingate, sprint anaerobik, dll. Tes lama tetap tersedia.

## Rumus & catatan perhitungan
- **IMT/BMI:** `BB / (TB(m)^2)`.
- **Cooper 12 menit:** `VO2max = (jarakMeter - 504.9) / 44.73`.
- **Lari 2.400 m (1,5 mile):** `VO2max = (483 / waktuMenit) + 3.5`.
- **Lari 1.600 m (1 mile), estimasi ACSM:** `VO2max = (0.2 * (1609.344 / waktuMenit)) + 3.5`.
- **MFT (Multistage Fitness Test):** tabel Léger & Lambert (1982), level + balikan (interpolasi).
- **Yo-Yo IR1:** `VO2max = (jarakMeter * 0.0084) + 36.4` (Bangsbo 2008).
- **Astrand-Ryhming:** input manual hasil VO2max (ml/kg/min).
- **Renang 12 menit:** disimpan sebagai jarak tempuh (meter) saja (tanpa konversi VO2max) untuk menjaga akurasi.
- **Waktu (mm:ss / menit+detik):** disimpan sebagai total detik untuk analisis tren yang konsisten (contoh: lari 400 m, 300 m, sprint, shuttle, dll).
- **Tes waktu (makin kecil makin baik):** termasuk sprint, lari halang, RAST fatigue index, Cooper agility, 505, side step, Illinois, T-test, hexagon, shuttle run, lari 300 m, dsb.
- **Bridge Test:** waktu bertahan, **makin kecil makin baik** (sesuai konfigurasi katalog).
- **Tren:** membandingkan nilai awal vs terakhir/terbaru sesuai arah indikator (`lebih kecil lebih baik` atau `lebih besar lebih baik`).
- **Urutan kronologis tanggal sama:** diurutkan stabil dengan tie-breaker `created_at` sesi/item (mencegah hasil awal/akhir tertukar saat tanggal sama).

> Catatan: semua VO2max adalah *estimasi tes lapangan*, bukan pengukuran laboratorium.

## Troubleshooting
- **`Invalid path specified in request URL`**: `SUPABASE_URL` salah/kosong. Pastikan format `https://xxxx.supabase.co`.
- **`Email not confirmed`**: konfirmasi email dulu, atau matikan konfirmasi email di Supabase Auth (untuk testing).
- **`For security purposes, you can only request this after X seconds`**: rate limit auth; tunggu sebentar lalu coba lagi.
- **`permission denied for table ...` (mis. `athletes`)**:
  1. Pastikan sudah menjalankan `supabase/schema.sql` terbaru (sudah termasuk GRANT).
  2. Jalankan ulang bagian GRANT di SQL Editor:
     ```sql
     grant usage on schema public to anon, authenticated;
     grant select, insert, update, delete on public.profiles to authenticated;
     grant select, insert, update, delete on public.athletes to authenticated;
     grant select, insert, update, delete on public.test_sessions to authenticated;
     grant select, insert, update, delete on public.test_items to authenticated;
     grant select, insert, update, delete on public.sport_seasons to authenticated;
     grant select, insert, update, delete on public.season_phases to authenticated;
     grant select, insert, update, delete on public.season_athletes to authenticated;
     grant select, insert, update, delete on public.season_target_templates to authenticated;
     grant select, insert, update, delete on public.season_athlete_targets to authenticated;
     grant select, insert, update, delete on public.season_weeks to authenticated;
     ```
  3. Refresh halaman app (hard refresh) lalu login ulang.
- **`relation "sport_seasons" does not exist` / menu Perencanaan Musim error**: jalankan `supabase/planning_mvp1.sql` di SQL Editor, lalu hard refresh.
- **`relation "season_weeks" does not exist` / tombol Buat/Perbarui Minggu error**: jalankan `supabase/annual_plan.sql`, lalu hard refresh.
- **Blok biomotor gagal disimpan / `column "biomotor_blocks" does not exist`**: jalankan `supabase/biomotor_blocks.sql` di SQL Editor, lalu hard refresh.
- **Agenda Tes/Try Out/Try In gagal disimpan / `column "season_events" does not exist`**: jalankan `supabase/season_events.sql` di SQL Editor, lalu hard refresh.
- **Program Latihan / Fokus Individu belum aktif / `relation "training_sessions"` atau `"season_athlete_profiles" does not exist`**: jalankan `supabase/training_program.sql` di SQL Editor, lalu muat ulang halaman. Aplikasi tetap berjalan tanpa tab Program Latihan sampai migrasi ini dijalankan.
- **Data tidak muncul setelah login:** pastikan login dengan akun yang sama, dan cek RLS/policies sudah terpasang.
- **Chart tidak tampil:** pastikan koneksi internet aktif (Chart.js dimuat dari CDN).

## Admin & Head Coach (single-club)
- Role disimpan di `public.user_roles` (bukan `profiles`) agar tidak bisa diubah sendiri dari aplikasi. Akun `admin` otomatis dianggap `head_coach`.
- Jalankan `supabase/admin_roles.sql`, lalu daftarkan pemilik sebagai admin:
  ```sql
  insert into public.user_roles (user_id, role)
  select id, 'admin' from auth.users
  where email = 'EMAIL_PEMILIK'
  on conflict (user_id) do update set role = excluded.role;
  ```
- Deploy Edge Function `admin-users` agar admin bisa melihat akun, kirim link reset sandi, menonaktifkan/mengaktifkan, dan menghapus akun. Hapus permanen meminta konfirmasi email; default aman adalah **Nonaktifkan**.
- Menu **Admin** hanya muncul untuk admin. Di halaman Admin, tombol **Lihat Pelatih** membuka detail read-only: atlet, musim & program, sesi latihan, dan progres tes. Tombol **Export Excel** / **Cetak / PDF** tersedia untuk detail tersebut.
- Filter **Pelatih** juga tersedia di Data Atlet, Riwayat & Grafik, dan Laporan Atlet (khusus admin) untuk mempermudah monitoring tanpa pindah halaman.
- RLS tetap pengaman utama: admin/head coach hanya mendapat SELECT lintas pelatih; semua insert/update/delete tetap hanya untuk pemilik data (`user_id = auth.uid()`). UI menyembunyikan tombol edit/hapus pada data pelatih lain.
- Lupa sandi: form **Lupa kata sandi?** mengirim link reset Supabase; setelah klik link, aplikasi menampilkan form sandi baru. Pastikan Site URL/Redirect URL di Supabase Auth sudah sesuai (produksi + `http://localhost:5500`).

## Keamanan
- Frontend hanya memakai `SUPABASE_URL` + publishable/anon key.
- RLS aktif di semua tabel data; policy pemilik membatasi akses tulis ke `auth.uid() = user_id`; admin/head coach mendapat policy SELECT tambahan.
- Jangan pernah menaruh `service_role` key di file frontend. Service role hanya dipakai Edge Function `admin-users` di server.

## Catatan pengembangan
- UI bertema **Executive Dark Sport Tech**, responsif desktop/tablet/mobile.
- Laporan tetap dibuat print-safe (background putih saat cetak/simpan PDF).
- Aplikasi ini berbasis Supabase (bukan localStorage) agar data aman dan bisa dipakai lintas perangkat.
- Modul **Perencanaan Musim / Periodisasi Latihan & Kalender Periodisasi** memakai model Bompa Monocycle (satu puncak kompetisi). Tabel: `sport_seasons`, `season_phases`, `season_athletes`, `season_target_templates`, `season_athlete_targets`, `season_weeks` (semua dengan RLS + GRANT). Rencana mingguan disimpan di `season_weeks`; minggu yang diedit pelatih ditandai `is_customized` agar tidak tertimpa saat sinkron ulang.
- **Fase 1B (UI terintegrasi, tanpa skema baru):** navigasi diringkas menjadi 5 menu; Monitoring Tes menggabungkan tab Catat Sesi Tes + Riwayat & Grafik; Perencanaan Musim dibagi tab Kalender Musim / Atlet & Target / Pengaturan Fase; Dashboard menampilkan agenda terdekat, atlet yang perlu tes, dan musim aktif; filter Musim ditambahkan ke Riwayat & Grafik.
- Blok sub-fase biomotor disimpan sebagai array JSON di kolom `sport_seasons.biomotor_blocks` (bukan tabel baru): `{ id, biomotor, startWeek, endWeek, label, color }`. Nilai `null` berarti aplikasi memakai blok default dari fase Bompa; `[]` berarti pelatih sengaja mengosongkan seluruh blok.
- **Fase 2/3 (Program Latihan & Individualisasi):** tab **Program Latihan** ditambahkan ke Perencanaan Musim; tab Atlet & Target mendapat kartu **Fokus & Beban Individu**. Sesi latihan harian disimpan di tabel `training_sessions` (`athlete_id` kosong = sesi tim, terisi = sesi atlet tertentu) dengan `rpe` dan `training_load` (durasi × RPE) untuk rekap beban. Kalender musim tetap master bersama; individualisasi disimpan di `season_athlete_profiles` (`focus_text`, `notes`, `weekly_overrides` JSONB berisi `{ "minggu": { volume_pct, intensity_pct } }`). Override individu tidak pernah menimpa `season_weeks`. Semua tabel baru memakai RLS `user_id = auth.uid()` dan migrasinya idempotent (`supabase/training_program.sql`, aman dijalankan ulang untuk DB Fase 2 lama).
- **Fase 4 (Perencanaan lanjutan):** tombol **Duplikasi Musim** menyalin musim/fase/target template, biomotor, agenda, dan opsional atlet + profil/override + sesi latihan ke rentang tanggal baru (ID di-remap; data tes/hasil tidak disalin). Tab Fase menampilkan **Checkpoint Tes per Fase** (agenda tes terencana vs sesi aktual). Tombol **Cetak / PDF** menyiapkan ringkasan rencana musim untuk print/PDF. Tombol **Export Excel** di Kalender Musim menghasilkan file `.xlsx` berwarna untuk musim yang dipilih (sheet Kalender dengan matrix minggu + merge per fase, sheet Fase, dan sheet Agenda Tes & Kompetisi). Export memakai pustaka ExcelJS dari CDN dan tidak menambah tabel/SQL baru.
- Aktual target KPI tidak disimpan terpisah; nilainya dihitung saat halaman dimuat dari `test_items` pada periode musim, sehingga selalu sinkron dengan data tes.
- Pengembangan lanjutan yang direncanakan: mode Bicycle/Tri-cycle dan perluasan export rencana yang lebih detail.
