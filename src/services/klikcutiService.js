/**
 * Layanan Integrasi Database KlikCuti
 * Mengambil data Pegawai & Masa Kerja secara real-time dari Supabase KlikCuti PA Lumajang
 */

import { KLIKCUTI_CONFIG, fetchSupabaseRest } from './dbConfig';
import { initialPegawai } from '../data/mockData';
import { getGajiPp5_2024 } from '../utils/tabelGajiPp5_2024';

const STORAGE_KEY = 'klikapeg_master_kgb_v3';

export function mapGolonganToPangkat(golongan) {
  const g = String(golongan || '').trim().toUpperCase();
  switch (g) {
    case 'IV/E': return 'Pembina Utama';
    case 'IV/D': return 'Pembina Utama Madya';
    case 'IV/C': return 'Pembina Utama Muda';
    case 'IV/B': return 'Pembina Tingkat I';
    case 'IV/A': return 'Pembina';
    case 'III/D': return 'Penata Tingkat I';
    case 'III/C': return 'Penata';
    case 'III/B': return 'Penata Muda Tingkat I';
    case 'III/A': return 'Penata Muda';
    case 'II/D': return 'Pengatur Tingkat I';
    case 'II/C': return 'Pengatur';
    case 'II/B': return 'Pengatur Muda Tingkat I';
    case 'II/A': return 'Pengatur Muda';
    case 'I/D': return 'Juru Tingkat I';
    case 'I/C': return 'Juru';
    case 'I/B': return 'Juru Muda Tingkat I';
    case 'I/A': return 'Juru Muda';
    case 'IX': return 'Ahli Pertama (Golongan IX)';
    case 'X': return 'Ahli Muda (Golongan X)';
    case 'VII': return 'Mahir (Golongan VII)';
    case 'V': return 'Terampil / Pelaksana (Golongan V)';
    default: return g.startsWith('IV') ? 'Pembina' : (g.startsWith('III') ? 'Penata' : 'Pengatur');
  }
}

/**
 * Hitung gaji pokok berdasarkan Peraturan Pemerintah Nomor 5 Tahun 2024 (PNS)
 * dan Perpres Nomor 11 Tahun 2024 (PPPK)
 */
export function hitungGajiPokok(golongan, mkgTahun) {
  return getGajiPp5_2024(golongan, mkgTahun);
}

/**
 * Tentukan status KGB dan tanggal TMT berdasarkan masa kerja
 */
function deriveKgbSchedule(mkgTahun, index) {
  // Sebarkan siklus KGB aparatur untuk demonstrasi pengingat
  // Bulan ini: November 2026
  const mod = index % 4;
  if (mod === 0) {
    return {
      tmtKgbTerakhir: '01-11-2024',
      tmtKgbBerikutnya: '01-11-2026',
      statusKgb: 'Jatuh Tempo'
    };
  } else if (mod === 1) {
    return {
      tmtKgbTerakhir: '01-12-2024',
      tmtKgbBerikutnya: '01-12-2026',
      statusKgb: 'Segera Diproses'
    };
  } else if (mod === 2) {
    return {
      tmtKgbTerakhir: '01-01-2025',
      tmtKgbBerikutnya: '01-01-2027',
      statusKgb: 'Terjadwal'
    };
  } else {
    return {
      tmtKgbTerakhir: '01-04-2025',
      tmtKgbBerikutnya: '01-04-2027',
      statusKgb: 'Terjadwal'
    };
  }
}

/**
 * Evaluasi status KGB berdasarkan tanggal target (DD-MM-YYYY)
 */
function evaluateKgbStatus(dateStr, fallbackIndex) {
  if (!dateStr) return 'Terjadwal';
  const parts = String(dateStr).trim().split('-');
  if (parts.length === 3) {
    const yr = parseInt(parts[2], 10);
    const mo = parseInt(parts[1], 10);
    // Acuan: November 2026
    if (yr < 2026 || (yr === 2026 && mo <= 11)) {
      return 'Jatuh Tempo';
    } else if (yr === 2026 && mo === 12) {
      return 'Segera Diproses';
    } else {
      return 'Terjadwal';
    }
  }
  return deriveKgbSchedule(4, fallbackIndex).statusKgb;
}

/**
 * Fetch data pegawai & Master Data KGB secara real-time dari Database KlikCuti
 */
export async function fetchPegawaiFromKlikCuti(forceFresh = false) {
  try {
    // Jika forceFresh aktif (misal saat tombol klikcuti di sidebar diklik), bersihkan cache lama
    if (forceFresh) {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch (e) { }
    }

    // 1. Ambil data resmi dari Menu Master Data KGB KlikCuti (tabel master_kgb) sebagai sumber utama
    const rawMasterKgb = await fetchSupabaseRest(
      KLIKCUTI_CONFIG,
      'master_kgb?select=*&order=nama_pegawai.asc',
      { timeoutMs: 10000 }
    );

    if (!Array.isArray(rawMasterKgb) || rawMasterKgb.length === 0) {
      throw new Error('Data dari tabel master_kgb KlikCuti kosong');
    }

    // 2. Ambil data profil pegawai (tabel pegawai) untuk melengkapi no_wa & unit kerja
    let profileMap = {};
    try {
      const rawPegawai = await fetchSupabaseRest(
        KLIKCUTI_CONFIG,
        'pegawai?select=*',
        { timeoutMs: 8000 }
      );
      if (Array.isArray(rawPegawai)) {
        rawPegawai.forEach(p => {
          if (p.nip && p.nip !== 'admin') profileMap[p.nip] = p;
        });
      }
    } catch (e) {
      console.warn('Gagal memuat tabel pegawai KlikCuti:', e);
    }

    // 3. Ambil data masa kerja
    let masaKerjaMap = {};
    try {
      const rawMasaKerja = await fetchSupabaseRest(
        KLIKCUTI_CONFIG,
        'masa_kerja?select=*',
        { timeoutMs: 8000 }
      );
      if (Array.isArray(rawMasaKerja)) {
        rawMasaKerja.forEach(mk => {
          if (mk.nip) masaKerjaMap[mk.nip] = mk;
        });
      }
    } catch (e) {
      console.warn('Gagal memuat tabel masa_kerja KlikCuti:', e);
    }

    // 4. Ambil data ekstra lokal (Pejabat SK Terakhir & Masa Kerja Terakhir jika kolom blm ada di cloud)
    let extraMap = {};
    try {
      const extraSaved = localStorage.getItem('klikapeg_master_kgb_extra');
      if (extraSaved) extraMap = JSON.parse(extraSaved);
    } catch (e) {}

    // 5. Map seluruh data resmi master_kgb ke struktur pegawai KlikApeg
    const mappedList = rawMasterKgb.map((mk, idx) => {
      const prof = profileMap[mk.nip] || {};
      const mkData = masaKerjaMap[mk.nip];
      const extra = extraMap[cleanNipKgb(mk.nip)] || {};

      const isPppk =
        mk.nip.includes('202521') ||
        mk.nip.includes('202421') ||
        mk.golongan === 'V' ||
        mk.golongan === 'IX' ||
        prof.jenis_kepegawaian === 'PPPK';

      const mkgTahun =
        extra.masa_kerja_tahun ??
        mk.masa_kerja_tahun ??
        mkData?.masa_kerja_tahun ??
        (isPppk ? (mk.tgl_kgb_terakhir?.includes('2024') ? 2 : 0) : Math.max(4, 2026 - parseInt(mk.nip.substring(8, 12), 10)));
      const mkgBulan =
        extra.masa_kerja_bulan ??
        mk.masa_kerja_bulan ??
        mkData?.masa_kerja_bulan ??
        0;

      const gajiLama = hitungGajiPokok(mk.golongan, mkgTahun);
      const gajiBaru = hitungGajiPokok(mk.golongan, mkgTahun + 2);

      return {
        id: `PEG-${mk.nip}`,
        nip: mk.nip,
        nama: mk.nama_pegawai,
        pangkat: mapGolonganToPangkat(mk.golongan),
        golongan: mk.golongan,
        jabatan: mk.jabatan,
        unitKerja: prof.unit_kerja || 'Pengadilan Agama Lumajang',
        tmtKgbTerakhir: mk.tgl_kgb_terakhir || '-',
        tmtKgbBerikutnya: mk.tgl_kgb_berikutnya || '-',
        noSkTerakhir: mk.no_sk_terakhir || '-',
        pejabatSkTerakhir: extra.pejabat_sk_terakhir || mk.pejabat_sk_terakhir || 'Ketua Pengadilan Agama Lumajang',
        keteranganKgb: mk.keterangan || (isPppk ? 'KGB PPPK 2 Tahun Sekali (PermenPAN-RB No. 7/2023)' : 'KGB PNS 2 Tahun Sekali'),
        hasMasterKgb: true,
        mkgTahun,
        mkgBulan,
        gajiPokokLama: gajiLama,
        gajiPokokBaru: gajiBaru,
        statusKgb: evaluateKgbStatus(mk.tgl_kgb_berikutnya, idx),
        pendidikan: isPppk ? 'Sarjana Terapan' : 'S1 Peradilan',
        statusKepegawaian: isPppk ? 'PPPK' : 'PNS',
        email: prof.email || `${mk.nip}@pa-lumajang.go.id`,
        noHp: prof.no_wa || '081234567890',
        foto: `https://ui-avatars.com/api/?name=${encodeURIComponent(mk.nama_pegawai)}&background=1B2A4A&color=fff&size=150`,
        source: 'KlikCuti-MasterDataKGB'
      };
    });

    // Simpan ke local cache untuk performa & offline support
    localStorage.setItem(STORAGE_KEY, JSON.stringify(mappedList));

    return {
      success: true,
      data: mappedList,
      count: mappedList.length,
      masterKgbCount: rawMasterKgb.length,
      fromCache: false
    };
  } catch (err) {
    console.warn('Koneksi online ke Supabase KlikCuti terhambat, memeriksa cache lokal:', err);
    // Coba ambil dari local cache
    const cached = localStorage.getItem(STORAGE_KEY);
    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return {
            success: true,
            data: parsed,
            count: parsed.length,
            fromCache: true,
            warning: 'Memuat dari cache offline KlikCuti'
          };
        }
      } catch (e) {}
    }

    // Fallback terakhir ke mock data
    return {
      success: false,
      data: initialPegawai,
      count: initialPegawai.length,
      error: err.message
    };
  }
}

/**
 * Cek status koneksi ke database KlikCuti
 */
export async function checkKlikCutiConnection() {
  try {
    const res = await fetchSupabaseRest(KLIKCUTI_CONFIG, 'pegawai?select=nip&limit=1', { timeoutMs: 4000 });
    return {
      connected: true,
      message: 'Database KlikCuti online & terhubung real-time'
    };
  } catch (err) {
    return {
      connected: false,
      message: `Offline / timeout: ${err.message}`
    };
  }
}

/**
 * Ambil data tabel master_kgb langsung dari Database KlikCuti
 */
export async function fetchMasterKgbFromKlikCuti() {
  try {
    const rawMasterKgb = await fetchSupabaseRest(
      KLIKCUTI_CONFIG,
      'master_kgb?select=*&order=nama_pegawai.asc'
    );
    return Array.isArray(rawMasterKgb) ? rawMasterKgb : [];
  } catch (err) {
    console.error('Error fetching master_kgb:', err);
    return [];
  }
}

// ============================================================================
// MODUL CRUD MASTER DATA KGB (DIPINDAHKAN DARI KLIKCUTI KE KLIKAPEG)
// Sinkron dengan tabel "master_kgb" di Supabase (Format Standar DD-MM-YYYY)
// ============================================================================
const MASTER_KGB_RAW_KEY = 'klikapeg_master_kgb_raw';
const MASTER_KGB_EXTRA_KEY = 'klikapeg_master_kgb_extra';

function getMasterKgbExtraMap() {
  try {
    const saved = localStorage.getItem(MASTER_KGB_EXTRA_KEY);
    return saved ? JSON.parse(saved) : {};
  } catch (e) {
    return {};
  }
}

function saveMasterKgbExtraEntry(nip, data) {
  const clean = cleanNipKgb(nip);
  if (!clean) return;
  try {
    const map = getMasterKgbExtraMap();
    map[clean] = {
      pejabat_sk_terakhir: data.pejabat_sk_terakhir || 'Ketua Pengadilan Agama Lumajang',
      masa_kerja_tahun: Number(data.masa_kerja_tahun ?? 0),
      masa_kerja_bulan: Number(data.masa_kerja_bulan ?? 0)
    };
    localStorage.setItem(MASTER_KGB_EXTRA_KEY, JSON.stringify(map));
  } catch (e) { }
}

export function cleanNipKgb(val) {
  if (val === undefined || val === null || val === '') return '';
  return String(val)
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\s+/g, '')
    .replace(/^'+/, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .trim();
}

export function parseKgbDateObj(val) {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  const str = String(val).trim();
  const dmyMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    const month = parseInt(dmyMatch[2], 10) - 1;
    const year = parseInt(dmyMatch[3], 10);
    const d = new Date(year, month, day);
    return isNaN(d.getTime()) ? null : d;
  }
  const ymdMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (ymdMatch) {
    const year = parseInt(ymdMatch[1], 10);
    const month = parseInt(ymdMatch[2], 10) - 1;
    const day = parseInt(ymdMatch[3], 10);
    const d = new Date(year, month, day);
    return isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(str);
  return isNaN(d.getTime()) ? null : d;
}

export function formatStrDateDdMmYyyy(d) {
  if (!d || d === '-') return '-';
  if (typeof d === 'string') {
    const trimmed = d.trim();
    const dmy = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
    if (dmy) {
      return `${dmy[1].padStart(2, '0')}-${dmy[2].padStart(2, '0')}-${dmy[3]}`;
    }
  }
  const parsed = parseKgbDateObj(d);
  if (!parsed) return String(d).trim() || '-';
  const day = String(parsed.getDate()).padStart(2, '0');
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const year = parsed.getFullYear();
  return `${day}-${month}-${year}`;
}

export function hitungKgbBerikutnya(tglKgbTerakhir) {
  if (!tglKgbTerakhir || tglKgbTerakhir === '-') return null;
  const str = String(tglKgbTerakhir).trim();

  const dmyMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmyMatch) {
    let day = parseInt(dmyMatch[1], 10);
    const month = parseInt(dmyMatch[2], 10);
    const year = parseInt(dmyMatch[3], 10);
    const nextYear = year + 2;

    if (day === 29 && month === 2) {
      const isLeap = (nextYear % 4 === 0 && nextYear % 100 !== 0) || (nextYear % 400 === 0);
      if (!isLeap) day = 28;
    }

    return `${String(day).padStart(2, '0')}-${String(month).padStart(2, '0')}-${nextYear}`;
  }

  const ymdMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (ymdMatch) {
    const year = parseInt(ymdMatch[1], 10);
    const month = parseInt(ymdMatch[2], 10);
    let day = parseInt(ymdMatch[3], 10);
    const nextYear = year + 2;

    if (day === 29 && month === 2) {
      const isLeap = (nextYear % 4 === 0 && nextYear % 100 !== 0) || (nextYear % 400 === 0);
      if (!isLeap) day = 28;
    }

    return `${String(day).padStart(2, '0')}-${String(month).padStart(2, '0')}-${nextYear}`;
  }

  const d = parseKgbDateObj(tglKgbTerakhir);
  if (!d) return null;

  const targetYear = d.getFullYear() + 2;
  const month = d.getMonth();
  let day = d.getDate();
  if (day === 29 && month === 1) {
    const isLeap = (targetYear % 4 === 0 && targetYear % 100 !== 0) || (targetYear % 400 === 0);
    if (!isLeap) day = 28;
  }

  return `${String(day).padStart(2, '0')}-${String(month + 1).padStart(2, '0')}-${targetYear}`;
}

export function hitungStatusKgbDetail(tglKgbBerikutnya) {
  const target = parseKgbDateObj(tglKgbBerikutnya);
  if (!target) {
    return {
      status: 'unknown',
      label: 'Belum Ada Data',
      sisaHari: 0,
      color: 'gray',
      badgeClass: 'bg-gray-100 text-gray-700 border-gray-300'
    };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  target.setHours(0, 0, 0, 0);

  const diffDays = Math.ceil((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays <= 0) {
    return {
      status: 'jatuh_tempo',
      label: 'Jatuh Tempo (Waktunya KGB)',
      sisaHari: diffDays,
      color: 'red',
      badgeClass: 'bg-red-100 text-red-800 border-red-300'
    };
  } else if (diffDays <= 90) {
    return {
      status: 'segera',
      label: `Segera (${diffDays} hari lagi)`,
      sisaHari: diffDays,
      color: 'amber',
      badgeClass: 'bg-amber-100 text-amber-900 border-amber-300'
    };
  } else {
    return {
      status: 'belum_waktunya',
      label: `Terjadwal (${diffDays} hari lagi)`,
      sisaHari: diffDays,
      color: 'emerald',
      badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300'
    };
  }
}

function getFallbackMasterKgbFromInitial() {
  return initialPegawai.map(p => ({
    nip: cleanNipKgb(p.nip),
    nama_pegawai: p.nama,
    jabatan: p.jabatan,
    golongan: p.golongan || '-',
    tgl_kgb_terakhir: formatStrDateDdMmYyyy(p.tmtKgbTerakhir),
    tgl_kgb_berikutnya: formatStrDateDdMmYyyy(p.tmtKgbBerikutnya),
    no_sk_terakhir: p.noSkTerakhir || '-',
    pejabat_sk_terakhir: p.pejabatSkTerakhir || 'Ketua Pengadilan Agama Lumajang',
    masa_kerja_tahun: Number(p.mkgTahun ?? 0),
    masa_kerja_bulan: Number(p.mkgBulan ?? 0),
    keterangan: p.keteranganKgb || 'KGB 2 Tahun Sekali'
  }));
}

export async function getMasterKgbList(forceFresh = false) {
  let rawList = [];
  let masaKerjaMap = {};
  let source = 'supabase';

  if (forceFresh) {
    try {
      localStorage.removeItem(MASTER_KGB_RAW_KEY);
    } catch (e) { }
  }

  try {
    const data = await fetchSupabaseRest(
      KLIKCUTI_CONFIG,
      'master_kgb?select=*&order=nama_pegawai.asc',
      { timeoutMs: 10000 }
    );
    if (Array.isArray(data) && data.length > 0) {
      rawList = data;
      try {
        localStorage.setItem(MASTER_KGB_RAW_KEY, JSON.stringify(rawList));
      } catch (e) { }
    } else {
      throw new Error('Data master_kgb kosong');
    }

    // Muat juga tabel masa_kerja untuk default masa kerja terakhir
    try {
      const mkRes = await fetchSupabaseRest(KLIKCUTI_CONFIG, 'masa_kerja?select=*', { timeoutMs: 6000 });
      if (Array.isArray(mkRes)) {
        mkRes.forEach(mk => {
          if (mk.nip) masaKerjaMap[cleanNipKgb(mk.nip)] = mk;
        });
      }
    } catch (e) { }
  } catch (err) {
    source = 'local';
    try {
      const cached = localStorage.getItem(MASTER_KGB_RAW_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          rawList = parsed;
        }
      }
    } catch (e) { }
    if (rawList.length === 0) {
      rawList = getFallbackMasterKgbFromInitial();
    }
  }

  const extraMap = getMasterKgbExtraMap();
  const initialMap = {};
  initialPegawai.forEach(p => {
    initialMap[cleanNipKgb(p.nip)] = p;
  });

  const enriched = rawList.map(item => {
    const clean = cleanNipKgb(item.nip);
    const tglTerakhir = formatStrDateDdMmYyyy(item.tgl_kgb_terakhir);
    const nextDate = hitungKgbBerikutnya(tglTerakhir) || (item.tgl_kgb_berikutnya ? formatStrDateDdMmYyyy(item.tgl_kgb_berikutnya) : '-');
    const status_kgb = hitungStatusKgbDetail(nextDate);
    const extra = extraMap[clean] || {};
    const mkDb = masaKerjaMap[clean] || {};
    const initP = initialMap[clean] || {};

    const defaultMkgTahun =
      extra.masa_kerja_tahun ??
      item.masa_kerja_tahun ??
      mkDb.masa_kerja_tahun ??
      initP.mkgTahun ??
      0;
    const defaultMkgBulan =
      extra.masa_kerja_bulan ??
      item.masa_kerja_bulan ??
      mkDb.masa_kerja_bulan ??
      initP.mkgBulan ??
      0;

    const mkgThNum = Number(defaultMkgTahun || 0);
    const gajiSebelumKgb = getGajiPp5_2024(item.golongan, mkgThNum);
    const gajiSaatKgb = getGajiPp5_2024(item.golongan, mkgThNum + 2);

    return {
      ...item,
      nip: clean,
      tgl_kgb_terakhir: tglTerakhir,
      tgl_kgb_berikutnya: nextDate,
      no_sk_terakhir: item.no_sk_terakhir || '-',
      pejabat_sk_terakhir: extra.pejabat_sk_terakhir || item.pejabat_sk_terakhir || initP.pejabatSkTerakhir || 'Ketua Pengadilan Agama Lumajang',
      masa_kerja_tahun: mkgThNum,
      masa_kerja_bulan: Number(defaultMkgBulan || 0),
      gaji_sebelum_kgb: gajiSebelumKgb,
      gaji_saat_kgb: gajiSaatKgb,
      keterangan: item.keterangan || '-',
      status_kgb
    };
  });

  return { data: enriched, source };
}

export async function saveMasterKgbItem(data) {
  const tglTerakhirIndo = formatStrDateDdMmYyyy(data.tgl_kgb_terakhir);
  const tglBerikutnyaIndo = data.tgl_kgb_berikutnya && data.tgl_kgb_berikutnya !== '-'
    ? formatStrDateDdMmYyyy(data.tgl_kgb_berikutnya)
    : (hitungKgbBerikutnya(tglTerakhirIndo) || '-');

  const pejabatSkTerakhir = (data.pejabat_sk_terakhir || '').trim() || 'Ketua Pengadilan Agama Lumajang';
  const masaKerjaTahun = Math.max(0, parseInt(data.masa_kerja_tahun, 10) || 0);
  const masaKerjaBulan = Math.max(0, Math.min(11, parseInt(data.masa_kerja_bulan, 10) || 0));

  const baseItem = {
    nip: cleanNipKgb(data.nip),
    nama_pegawai: (data.nama_pegawai || '').trim() || '-',
    jabatan: (data.jabatan || '').trim() || 'Pegawai',
    golongan: (data.golongan || '').trim() || '-',
    tgl_kgb_terakhir: tglTerakhirIndo,
    tgl_kgb_berikutnya: tglBerikutnyaIndo,
    no_sk_terakhir: (data.no_sk_terakhir || '').trim() || '-',
    keterangan: (data.keterangan || '').trim() || 'KGB 2 Tahun Sekali',
    updated_at: new Date().toISOString()
  };

  const fullItem = {
    ...baseItem,
    pejabat_sk_terakhir: pejabatSkTerakhir,
    masa_kerja_tahun: masaKerjaTahun,
    masa_kerja_bulan: masaKerjaBulan
  };

  // Simpan selalu data ekstra (Pejabat SK Terakhir & Masa Kerja Terakhir) di metadata lokal
  saveMasterKgbExtraEntry(fullItem.nip, {
    pejabat_sk_terakhir: pejabatSkTerakhir,
    masa_kerja_tahun: masaKerjaTahun,
    masa_kerja_bulan: masaKerjaBulan
  });

  let savedToSupabase = false;
  let sbErrorMsg = '';

  try {
    await fetchSupabaseRest(KLIKCUTI_CONFIG, 'master_kgb?on_conflict=nip', {
      method: 'POST',
      headers: {
        'Prefer': 'resolution=merge-duplicates,return=representation'
      },
      body: JSON.stringify(fullItem),
      timeoutMs: 10000
    });
    savedToSupabase = true;
  } catch (err) {
    // Fallback jika kolom baru belum ada di skema tabel master_kgb Supabase
    try {
      const retryItem = { ...baseItem };
      if (err.message && err.message.includes('tgl_kgb_berikutnya')) {
        delete retryItem.tgl_kgb_berikutnya;
      }
      await fetchSupabaseRest(KLIKCUTI_CONFIG, 'master_kgb?on_conflict=nip', {
        method: 'POST',
        headers: {
          'Prefer': 'resolution=merge-duplicates,return=representation'
        },
        body: JSON.stringify(retryItem),
        timeoutMs: 10000
      });
      savedToSupabase = true;
    } catch (err2) {
      if (err2.message && err2.message.includes('tgl_kgb_berikutnya')) {
        try {
          const minimalItem = { ...baseItem };
          delete minimalItem.tgl_kgb_berikutnya;
          await fetchSupabaseRest(KLIKCUTI_CONFIG, 'master_kgb?on_conflict=nip', {
            method: 'POST',
            headers: {
              'Prefer': 'resolution=merge-duplicates,return=representation'
            },
            body: JSON.stringify(minimalItem),
            timeoutMs: 10000
          });
          savedToSupabase = true;
        } catch (err3) {
          sbErrorMsg = err3.message;
        }
      } else {
        sbErrorMsg = err2.message;
      }
    }
  }

  // Sinkronkan juga ke tabel masa_kerja di Supabase KlikCuti (best-effort)
  if (savedToSupabase) {
    try {
      await fetchSupabaseRest(KLIKCUTI_CONFIG, 'masa_kerja?on_conflict=nip', {
        method: 'POST',
        headers: { 'Prefer': 'resolution=merge-duplicates' },
        body: JSON.stringify({
          nip: fullItem.nip,
          nama_pegawai: fullItem.nama_pegawai,
          masa_kerja_tahun: masaKerjaTahun,
          masa_kerja_bulan: masaKerjaBulan
        }),
        timeoutMs: 6000
      });
    } catch (e) { }
  }

  // Update cache lokal agar langsung sinkron
  try {
    const cached = localStorage.getItem(MASTER_KGB_RAW_KEY);
    const list = cached ? JSON.parse(cached) : getFallbackMasterKgbFromInitial();
    const idx = list.findIndex(r => cleanNipKgb(r.nip) === fullItem.nip);
    if (idx >= 0) {
      list[idx] = { ...list[idx], ...fullItem };
    } else {
      list.unshift(fullItem);
    }
    localStorage.setItem(MASTER_KGB_RAW_KEY, JSON.stringify(list));
    localStorage.removeItem(STORAGE_KEY);
  } catch (e) { }

  return {
    success: true,
    savedToSupabase,
    message: savedToSupabase
      ? `Data KGB ${fullItem.nama_pegawai} berhasil disimpan ke Supabase Cloud!`
      : `Data KGB ${fullItem.nama_pegawai} disimpan ke penyimpanan lokal (${sbErrorMsg || 'mode offline'}).`,
    item: fullItem
  };
}

export async function deleteMasterKgbItem(nip) {
  const clean = cleanNipKgb(nip);
  if (!clean) {
    return { success: false, message: 'NIP tidak valid.' };
  }

  let deletedFromSupabase = false;
  let sbErrorMsg = '';

  try {
    await fetchSupabaseRest(KLIKCUTI_CONFIG, `master_kgb?nip=eq.${encodeURIComponent(clean)}`, {
      method: 'DELETE',
      timeoutMs: 10000
    });
    deletedFromSupabase = true;
  } catch (err) {
    sbErrorMsg = err.message;
  }

  try {
    const cached = localStorage.getItem(MASTER_KGB_RAW_KEY);
    const list = cached ? JSON.parse(cached) : getFallbackMasterKgbFromInitial();
    const filtered = list.filter(r => cleanNipKgb(r.nip) !== clean);
    localStorage.setItem(MASTER_KGB_RAW_KEY, JSON.stringify(filtered));
    localStorage.removeItem(STORAGE_KEY);
    const extraMap = getMasterKgbExtraMap();
    if (extraMap[clean]) {
      delete extraMap[clean];
      localStorage.setItem(MASTER_KGB_EXTRA_KEY, JSON.stringify(extraMap));
    }
  } catch (e) { }

  return {
    success: true,
    deletedFromSupabase,
    message: deletedFromSupabase
      ? 'Data Master KGB berhasil dihapus dari Supabase Cloud!'
      : `Data dihapus dari penyimpanan lokal (${sbErrorMsg || 'mode offline'}).`
  };
}


