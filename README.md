# Survei Internal – Survei Kepuasan Karyawan (HR · GA · IT) + Penilaian 360°

**Frontend** = GitHub Pages (folder ini) · **Backend & database** = Google Sheets + Google Apps Script (`backend/Code.gs`).

---

## A. Pasang Backend (Google Sheets) – ±10 menit, sekali saja

1. Buka **Google Drive** → **Baru → Google Spreadsheet**. Beri nama misalnya `Database Survei Internal`.
2. Di spreadsheet itu klik menu **Ekstensi → Apps Script**.
3. Hapus semua isi `Code.gs` bawaan, lalu **tempel seluruh isi file `backend/Code.gs`** dari repo ini. Klik **💾 Simpan**.
4. Di toolbar atas, pilih fungsi **`setup`** lalu klik **▶ Jalankan**.
   - Pertama kali akan muncul **izin akses** → pilih akun Google → *Advanced / Lanjutan* → *Go to ... (unsafe)* → **Allow / Izinkan**.
   - Setelah selesai, di spreadsheet akan muncul sheet: `Users, Modules, Questions, Periods, Responses, Assignments, Responses360, Settings`.
5. Klik **Terapkan (Deploy) → Deployment baru**.
   - Klik ikon ⚙ di sebelah "Pilih jenis" → **Aplikasi web (Web app)**.
   - **Jalankan sebagai: Saya (Me)**.
   - **Yang memiliki akses: Siapa saja (Anyone)**.
   - Klik **Terapkan**, lalu **salin URL Aplikasi web** (berakhiran `/exec`).

> ⚠️ Setiap kali `Code.gs` diubah, lakukan **Deploy → Kelola deployment → ✏ Edit → Versi: Baru → Terapkan** supaya perubahan aktif (URL tetap sama).

## B. Pasang Frontend (GitHub Pages)

1. Di repo GitHub ini, buka file **`config.js`** → klik ✏ (Edit).
2. Ganti `PASTE_URL_WEB_APP_DI_SINI` dengan URL dari langkah A.5. **Commit**.
3. Buka **Settings → Pages** → *Source*: **Deploy from a branch** → Branch: **main** / **(root)** → **Save**.
4. Tunggu ±1 menit, alamat web muncul di halaman itu (contoh `https://hrisgranostic.github.io/Survei-Internal/`).

## C. Login pertama

- **Admin**: username `admin`, password `admin123` → langsung diminta ganti password.
- **Karyawan**: username = **NIK**, password awal = **NIK** → wajib ganti saat login pertama.

## D. Alur pakai (admin)

1. **Data Karyawan** → **Template Excel** → isi (NIK, nama, departemen, jabatan, level, NIK atasan) → **Import Excel**.
2. **Modul & Pertanyaan** → cek/ubah pertanyaan HR. **GA & IT** sudah ada wadahnya: isi pertanyaan, centang *Aktif*, simpan.
3. **Periode Survei** → buat periode (misal "Semester 1 2027"), pilih modul, centang Penilaian 360°.
   Penugasan 360° (bawahan menilai atasan level Supervisor ke atas) dibuat otomatis dari kolom "NIK Atasan".
4. Bagikan link web ke karyawan. Pantau di **Dashboard** & **Status Pengisian** (siapa sudah/belum, bisa download Excel).
5. **Laporan 360°** → lihat interpretasi otomatis / **Download PDF** per atasan, atau **Rekap 360 (Excel)**.

## Catatan

- Semua data tersimpan di Google Sheet milik Anda. Identitas penilai 360° **tidak** disimpan di sheet `Responses360` (anonim).
- Jangan ubah nama sheet / judul kolom baris pertama.
- Laporan PDF & file Excel dibuat langsung di browser admin (tidak butuh server tambahan).

## Struktur

| File | Isi |
|---|---|
| `backend/Code.gs` | Backend API (Apps Script) |
| `index.html`, `app.js`, `style.css` | Tampilan web |
| `config.js` | URL backend |
| `js/instrument360.js` | Formulir 360° (30 butir, 6 dimensi + 3 pertanyaan terbuka) & kamus interpretasi |
| `js/interpret360.js` | Mesin interpretasi otomatis |
| `js/pdf360.js` | Pembuat PDF *Executive 360 Leadership Report* |
| `vendor/` | Library Chart.js, jsPDF, SheetJS |
