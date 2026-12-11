# Aplikasi Survei Kepuasan Karyawan (HR · GA · IT + Penilaian 360°)

## Cara menjalankan (komputer/server kantor)
1. Install **Node.js versi 18 ke atas** (https://nodejs.org, pilih LTS).
2. Ekstrak folder ini, buka Terminal / Command Prompt di dalam folder ini.
3. Jalankan sekali: `npm install`
4. Jalankan aplikasi: `npm start`
5. Buka browser: **http://localhost:3000**
   (karyawan lain di jaringan kantor buka `http://IP-komputer-ini:3000`)

Ganti port: `PORT=8080 npm start` (Windows PowerShell: `$env:PORT=8080; npm start`).

## Login pertama
- Admin: username **admin**, password **admin123** → langsung diminta ganti password.
- Karyawan: username = **NIK**, password awal = **NIK** → wajib ganti saat login pertama.

## Alur pakai (admin)
1. **Data Karyawan** → download Template Excel → isi (NIK, nama, departemen, jabatan, level, NIK atasan) → Import.
2. **Modul & Pertanyaan** → cek/ubah pertanyaan HR. GA & IT sudah ada wadahnya: isi pertanyaan lalu centang "Aktif".
3. **Periode Survei** → buat periode (misal "Semester 1 2027"), pilih modul, centang Penilaian 360°.
   Penugasan 360° (bawahan menilai atasan level Supervisor ke atas) dibuat otomatis dari data "NIK Atasan".
4. Karyawan login & mengisi. Pantau di **Dashboard** dan **Status Pengisian** (siapa sudah/belum, bisa download Excel).
5. **Laporan 360°** → lihat interpretasi otomatis / **Download PDF** per atasan, atau Rekap 360 (Excel).

## Data & backup
Semua data tersimpan di `data/database.json`. Cukup salin file itu untuk backup.

## Struktur
- `server.js` – backend (Express)
- `lib/instrument360.js` – formulir 360° hasil rekonstruksi (30 butir, 6 dimensi, 3 pertanyaan terbuka) + kamus interpretasi
- `lib/interpret360.js` – mesin interpretasi otomatis (summary, dashboard, DNA, risk, potential, voice, development plan)
- `lib/pdf360.js` – pembuat PDF "Executive 360 Leadership Report"
- `lib/modulesSeed.js` – draft pertanyaan survei HR
- `public/` – frontend
