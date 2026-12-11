// Draft pertanyaan Survei Kepuasan Layanan HR.
// Google Form asli sudah ditutup sehingga butir aslinya tidak terbaca;
// semua pertanyaan di bawah bisa diubah/ditambah/dihapus dari menu Admin > Modul & Pertanyaan.
let n = 0;
const q = (category, text, type = 'likert') => ({ id: 'HR' + String(++n).padStart(2, '0'), category, text, type, required: type === 'likert' });

const HR_QUESTIONS = [
  q('Rekrutmen & Onboarding', 'Proses rekrutmen dan seleksi berjalan transparan dan profesional.'),
  q('Rekrutmen & Onboarding', 'Program orientasi/onboarding membantu saya memahami pekerjaan dan budaya perusahaan.'),
  q('Rekrutmen & Onboarding', 'Kebutuhan tenaga kerja di unit saya dipenuhi HR tepat waktu.'),

  q('Administrasi Kepegawaian', 'Pengurusan administrasi kepegawaian (surat keterangan, kontrak, data karyawan) cepat dan akurat.'),
  q('Administrasi Kepegawaian', 'Pengelolaan absensi, cuti, dan izin mudah dan jelas.'),
  q('Administrasi Kepegawaian', 'Data kepegawaian saya dikelola dengan aman dan terjaga kerahasiaannya.'),

  q('Payroll & Benefit', 'Gaji dibayarkan tepat waktu dan perhitungannya akurat.'),
  q('Payroll & Benefit', 'Rincian slip gaji (tunjangan, lembur, potongan) jelas dan mudah dipahami.'),
  q('Payroll & Benefit', 'Pengurusan BPJS Kesehatan/Ketenagakerjaan dan benefit lain dibantu dengan baik.'),
  q('Payroll & Benefit', 'Sistem remunerasi dan benefit yang diberikan sudah adil.'),

  q('Pelatihan & Pengembangan', 'Saya mendapat pelatihan yang sesuai dengan kebutuhan pekerjaan saya.'),
  q('Pelatihan & Pengembangan', 'Perusahaan memberikan kesempatan pengembangan karir yang jelas.'),
  q('Pelatihan & Pengembangan', 'Program pelatihan yang diadakan HR bermanfaat dan berkualitas.'),

  q('Penilaian Kinerja', 'Sistem penilaian kinerja dijalankan secara objektif dan transparan.'),
  q('Penilaian Kinerja', 'Hasil penilaian kinerja disampaikan dan ditindaklanjuti dengan baik.'),

  q('Kebijakan & Peraturan', 'Kebijakan dan peraturan perusahaan disosialisasikan dengan jelas.'),
  q('Kebijakan & Peraturan', 'Kebijakan perusahaan diterapkan secara adil dan konsisten kepada semua karyawan.'),
  q('Kebijakan & Peraturan', 'HR menangani keluhan dan permasalahan hubungan industrial secara adil.'),

  q('Lingkungan & Hubungan Kerja', 'Lingkungan kerja saya nyaman dan mendukung produktivitas.'),
  q('Lingkungan & Hubungan Kerja', 'Hubungan saya dengan rekan kerja terjalin dengan baik.'),
  q('Lingkungan & Hubungan Kerja', 'Hubungan saya dengan atasan terjalin dengan baik.'),
  q('Lingkungan & Hubungan Kerja', 'Program engagement (gathering, apresiasi, kegiatan karyawan) dijalankan dengan baik.'),

  q('Layanan Tim HR', 'Tim HR mudah dihubungi saat saya membutuhkan bantuan.'),
  q('Layanan Tim HR', 'Tim HR merespons pertanyaan/permintaan saya dengan cepat.'),
  q('Layanan Tim HR', 'Tim HR melayani dengan ramah, sopan, dan profesional.'),
  q('Layanan Tim HR', 'Informasi yang diberikan tim HR jelas dan akurat.'),

  q('Kepuasan Umum', 'Secara keseluruhan, saya puas dengan layanan HR.'),
  q('Kepuasan Umum', 'Hal apa yang paling Anda hargai dari layanan HR?', 'text'),
  q('Kepuasan Umum', 'Saran dan masukan Anda untuk perbaikan layanan HR ke depan:', 'text'),
];

module.exports = { HR_QUESTIONS };
