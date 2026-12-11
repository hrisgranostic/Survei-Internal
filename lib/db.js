// Penyimpanan data sederhana berbasis file JSON (tanpa instalasi database).
// File: data/database.json  — cukup backup file ini untuk mencadangkan semua data.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { HR_QUESTIONS } = require('./modulesSeed');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const FILE = path.join(DATA_DIR, 'database.json');

const LEVELS = ['Staff', 'Supervisor', 'Manager', 'Direktur'];

let data;

function id() { return crypto.randomUUID(); }

function defaults() {
  return {
    settings: {
      company: 'PT. Persada Medika Utama (Granostic Center)',
      minEvaluators: 3,
      minLevel360: 'Supervisor',
      thresholds: [
        { min: 4.2, label: 'Sangat Baik' },
        { min: 3.6, label: 'Baik' },
        { min: 3.0, label: 'Cukup' },
        { min: 2.5, label: 'Perlu Perhatian' },
        { min: 0, label: 'Prioritas' },
      ],
    },
    users: [{
      id: id(), nik: 'admin', name: 'Administrator HR', nickname: 'Admin', department: 'HRGA-IT', position: 'Admin Sistem',
      level: 'Staff', managerId: null, role: 'admin', passwordHash: bcrypt.hashSync('admin123', 10), mustChange: true, active: true,
    }],
    modules: [
      { id: 'HR', name: 'Survei Kepuasan Layanan HR', short: 'HR', description: 'Penilaian kepuasan karyawan terhadap layanan Human Resources.', active: true, questions: HR_QUESTIONS },
      { id: 'GA', name: 'Survei Kepuasan Layanan GA', short: 'GA', description: 'Penilaian kepuasan karyawan terhadap layanan General Affairs (fasilitas, kebersihan, kendaraan, ATK, dll).', active: false, questions: [] },
      { id: 'IT', name: 'Survei Kepuasan Layanan IT', short: 'IT', description: 'Penilaian kepuasan karyawan terhadap layanan Information Technology (perangkat, jaringan, aplikasi, helpdesk).', active: false, questions: [] },
    ],
    periods: [],
    responses: [],
    assignments: [],
    responses360: [],
  };
}

function load() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(FILE)) {
    data = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    const d = defaults();
    for (const k of Object.keys(d)) if (data[k] === undefined) data[k] = d[k];
  } else {
    data = defaults();
    save();
  }
  return data;
}

function save() {
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 1));
  fs.renameSync(tmp, FILE);
}

module.exports = { load, save, id, get data() { return data; }, LEVELS, FILE };
