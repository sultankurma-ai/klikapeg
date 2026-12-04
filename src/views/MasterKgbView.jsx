import React, { useState, useEffect, useMemo } from 'react';
import {
  getMasterKgbList,
  saveMasterKgbItem,
  deleteMasterKgbItem,
  hitungKgbBerikutnya,
  formatStrDateDdMmYyyy,
  cleanNipKgb
} from '../services/klikcutiService';
import { hitungGajiSebelumDanSaatKgb, getAturanById } from '../utils/aturanGaji';
import { formatRupiah } from '../utils/formatters';

const GOLONGAN_OPTIONS = [
  'IV/e', 'IV/d', 'IV/c', 'IV/b', 'IV/a',
  'III/d', 'III/c', 'III/b', 'III/a',
  'II/d', 'II/c', 'II/b', 'II/a',
  'I/d', 'I/c', 'I/b', 'I/a',
  'X', 'IX', 'VII', 'V'
];

export default function MasterKgbView({
  pegawaiList = [],
  onRefreshData,
  onSelectPegawaiForKgb,
  onNavigate,
  activeAturanGajiId = 'pp-5-2024'
}) {
  const activeAturan = getAturanById(activeAturanGajiId);
  const [dataList, setDataList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dataSource, setDataSource] = useState('supabase');
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('all'); // 'all' | 'jatuh_tempo' | 'segera' | 'belum_waktunya'
  const [filterJenis, setFilterJenis] = useState('all'); // 'all' | 'PNS' | 'PPPK'
  const [toastMsg, setToastMsg] = useState('');

  // Modal Add / Edit State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState('add'); // 'add' | 'edit'
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState({
    nip: '',
    nama_pegawai: '',
    jabatan: '',
    golongan: 'III/a',
    tgl_kgb_terakhir: '',
    tgl_kgb_berikutnya: '',
    no_sk_terakhir: '',
    pejabat_sk_terakhir: 'Ketua Pengadilan Agama Lumajang',
    masa_kerja_tahun: 0,
    masa_kerja_bulan: 0,
    keterangan: 'KGB PNS 2 Tahun Sekali'
  });

  // Modal Delete State
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 4000);
  };

  const loadData = async (forceFresh = false) => {
    setLoading(true);
    try {
      const res = await getMasterKgbList(forceFresh);
      setDataList(res.data || []);
      setDataSource(res.source || 'supabase');
    } catch (err) {
      console.error('Gagal memuat Master Data KGB:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(false);
  }, []);

  const isPppkItem = (item) => {
    const gol = String(item?.golongan || '').toUpperCase().trim();
    const nip = String(item?.nip || '');
    return ['IX', 'V', 'VII', 'X'].includes(gol) || nip.includes('202521') || nip.includes('202421');
  };

  // KPI Statistics
  const stats = useMemo(() => {
    const total = dataList.length;
    const totalPns = dataList.filter(i => !isPppkItem(i)).length;
    const totalPppk = dataList.filter(i => isPppkItem(i)).length;
    const jatuhTempo = dataList.filter(i => i.status_kgb?.status === 'jatuh_tempo').length;
    const segera = dataList.filter(i => i.status_kgb?.status === 'segera').length;
    const terjadwal = dataList.filter(i => i.status_kgb?.status === 'belum_waktunya').length;
    return { total, totalPns, totalPppk, jatuhTempo, segera, terjadwal };
  }, [dataList]);

  // Filtered Data
  const filteredData = useMemo(() => {
    return dataList.filter(item => {
      const q = search.trim().toLowerCase();
      if (q) {
        const match =
          (item.nama_pegawai || '').toLowerCase().includes(q) ||
          (item.nip || '').toLowerCase().includes(q) ||
          (item.jabatan || '').toLowerCase().includes(q) ||
          (item.golongan || '').toLowerCase().includes(q) ||
          (item.no_sk_terakhir || '').toLowerCase().includes(q) ||
          (item.pejabat_sk_terakhir || '').toLowerCase().includes(q);
        if (!match) return false;
      }

      if (filterJenis === 'PNS' && isPppkItem(item)) return false;
      if (filterJenis === 'PPPK' && !isPppkItem(item)) return false;

      if (filterStatus !== 'all' && item.status_kgb?.status !== filterStatus) return false;

      return true;
    });
  }, [dataList, search, filterJenis, filterStatus]);

  // Open Add Modal
  const handleOpenAdd = () => {
    setModalMode('add');
    setFormData({
      nip: '',
      nama_pegawai: '',
      jabatan: '',
      golongan: 'III/a',
      tgl_kgb_terakhir: '',
      tgl_kgb_berikutnya: '',
      no_sk_terakhir: '',
      pejabat_sk_terakhir: 'Ketua Pengadilan Agama Lumajang',
      masa_kerja_tahun: 0,
      masa_kerja_bulan: 0,
      keterangan: 'KGB PNS 2 Tahun Sekali'
    });
    setIsModalOpen(true);
  };

  // Open Edit Modal
  const handleOpenEdit = (item) => {
    setModalMode('edit');
    const tglTerakhir = formatStrDateDdMmYyyy(item.tgl_kgb_terakhir);
    const tglBerikutnya = hitungKgbBerikutnya(tglTerakhir) || item.tgl_kgb_berikutnya || '';
    const matchedPeg = pegawaiList.find(p => cleanNipKgb(p.nip) === cleanNipKgb(item.nip));
    const mkgTh = item.masa_kerja_tahun ?? matchedPeg?.mkgTahun ?? 0;
    const mkgBl = item.masa_kerja_bulan ?? matchedPeg?.mkgBulan ?? 0;

    setFormData({
      nip: item.nip || '',
      nama_pegawai: item.nama_pegawai || '',
      jabatan: item.jabatan || '',
      golongan: item.golongan || 'III/a',
      tgl_kgb_terakhir: tglTerakhir === '-' ? '' : tglTerakhir,
      tgl_kgb_berikutnya: tglBerikutnya === '-' ? '' : tglBerikutnya,
      no_sk_terakhir: item.no_sk_terakhir === '-' ? '' : (item.no_sk_terakhir || ''),
      pejabat_sk_terakhir: item.pejabat_sk_terakhir || matchedPeg?.pejabatSkTerakhir || 'Ketua Pengadilan Agama Lumajang',
      masa_kerja_tahun: Number(mkgTh || 0),
      masa_kerja_bulan: Number(mkgBl || 0),
      keterangan: item.keterangan === '-' ? '' : (item.keterangan || '')
    });
    setIsModalOpen(true);
  };

  // Handle change Tgl KGB Terakhir -> auto compute +2 years
  const handleTglTerakhirChange = (val) => {
    const nextDate = hitungKgbBerikutnya(val) || '';
    setFormData(prev => ({
      ...prev,
      tgl_kgb_terakhir: val,
      tgl_kgb_berikutnya: nextDate
    }));
  };

  // Helper date picker -> DD-MM-YYYY
  const handleDatePickerChange = (isoDate) => {
    if (!isoDate) return;
    const parts = isoDate.split('-');
    if (parts.length === 3) {
      const dmy = `${parts[2]}-${parts[1]}-${parts[0]}`;
      handleTglTerakhirChange(dmy);
    }
  };

  // Quick fill from Pegawai dropdown in Add mode
  const handleQuickSelectPegawai = (selectedNip) => {
    if (!selectedNip) return;
    const p = pegawaiList.find(item => cleanNipKgb(item.nip) === cleanNipKgb(selectedNip));
    if (!p) return;
    const tglTerakhir = p.tmtKgbTerakhir && p.tmtKgbTerakhir !== '-' ? p.tmtKgbTerakhir : '01-03-2025';
    const isPppk = isPppkItem({ golongan: p.golongan, nip: p.nip });
    setFormData({
      nip: cleanNipKgb(p.nip),
      nama_pegawai: p.nama || '',
      jabatan: p.jabatan || '',
      golongan: p.golongan || 'III/a',
      tgl_kgb_terakhir: tglTerakhir,
      tgl_kgb_berikutnya: hitungKgbBerikutnya(tglTerakhir) || '',
      no_sk_terakhir: p.noSkTerakhir && p.noSkTerakhir !== '-' ? p.noSkTerakhir : '',
      pejabat_sk_terakhir: p.pejabatSkTerakhir || 'Ketua Pengadilan Agama Lumajang',
      masa_kerja_tahun: Number(p.mkgTahun ?? 0),
      masa_kerja_bulan: Number(p.mkgBulan ?? 0),
      keterangan: p.keteranganKgb || (isPppk ? 'KGB PPPK 2 Tahun Sekali (PermenPAN-RB No. 7/2023)' : 'KGB PNS 2 Tahun Sekali')
    });
  };

  // Save Add / Edit
  const handleSave = async (e) => {
    e.preventDefault();
    if (!cleanNipKgb(formData.nip)) {
      alert('NIP Pegawai wajib diisi!');
      return;
    }
    if (!formData.nama_pegawai.trim()) {
      alert('Nama Pegawai wajib diisi!');
      return;
    }
    if (!formData.tgl_kgb_terakhir.trim()) {
      alert('Tanggal KGB Terakhir wajib diisi (format DD-MM-YYYY)!');
      return;
    }

    setSaving(true);
    try {
      const res = await saveMasterKgbItem(formData);
      if (res.success) {
        setIsModalOpen(false);
        showToast(res.message);
        await loadData(false);
        if (onRefreshData) {
          await onRefreshData();
        }
      } else {
        alert(res.message || 'Gagal menyimpan data.');
      }
    } catch (err) {
      alert(`Terjadi kesalahan: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  // Confirm Delete
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await deleteMasterKgbItem(deleteTarget.nip);
      setDeleteTarget(null);
      showToast(res.message);
      await loadData(false);
      if (onRefreshData) {
        await onRefreshData();
      }
    } catch (err) {
      alert(`Gagal menghapus data: ${err.message}`);
    } finally {
      setDeleting(false);
    }
  };

  // Jump to Layanan KGB with selected row
  const handleJumpToLayananKgb = (item) => {
    if (!onSelectPegawaiForKgb) return;
    const matched = pegawaiList.find(p => cleanNipKgb(p.nip) === cleanNipKgb(item.nip));
    if (matched) {
      onSelectPegawaiForKgb(matched);
    } else {
      onSelectPegawaiForKgb({
        id: `PEG-${item.nip}`,
        nip: item.nip,
        nama: item.nama_pegawai,
        jabatan: item.jabatan,
        golongan: item.golongan,
        tmtKgbTerakhir: item.tgl_kgb_terakhir,
        tmtKgbBerikutnya: item.tgl_kgb_berikutnya,
        noSkTerakhir: item.no_sk_terakhir,
        keteranganKgb: item.keterangan,
        statusKepegawaian: isPppkItem(item) ? 'PPPK' : 'PNS'
      });
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn pb-8">
      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed bottom-6 right-6 z-50 p-4 rounded-2xl bg-[#1B2A4A] text-white shadow-2xl border border-amber-400/50 flex items-center gap-3 animate-slideUp text-xs font-semibold max-w-md">
          <span className="material-symbols-outlined text-amber-300 text-[20px]">check_circle</span>
          <span>{toastMsg}</span>
        </div>
      )}

      {/* 1. Header Banner */}
      <div className="p-6 rounded-3xl bg-gradient-to-br from-[#1B2A4A] via-[#243761] to-[#111D35] text-white shadow-xl relative overflow-hidden border border-amber-400/30">
        <div className="absolute -right-8 -top-8 w-44 h-44 bg-amber-400/10 rounded-full blur-2xl pointer-events-none"></div>
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-bold text-amber-300">
              <span className="material-symbols-outlined text-[15px]">dataset</span>
              <span>Master Data KGB (PNS & PPPK)</span>
              <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-[9.5px]">
                {dataSource === 'supabase' ? 'Cloud Sinkron' : 'Mode Lokal'}
              </span>
            </div>
            <h1 className="font-display font-extrabold text-xl sm:text-2xl text-white">
              Master Data Kenaikan Gaji Berkala (KGB)
            </h1>
            <p className="text-xs text-gray-300 max-w-2xl leading-relaxed">
              Menu Master Data KGB kini dikelola terpusat di <strong>KlikApeg</strong>. Perubahan jadwal KGB, Nomor SK Terakhir, maupun data aparatur otomatis tersinkronisasi ke tabel <code className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-amber-200">master_kgb</code> dan langsung memperbarui Layanan KGB PA Lumajang.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 self-start md:self-center">
            <button
              type="button"
              onClick={() => loadData(true)}
              disabled={loading}
              className="px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold border border-white/15 transition flex items-center gap-1.5 cursor-pointer"
            >
              <span className={`material-symbols-outlined text-[18px] ${loading ? 'animate-spin' : ''}`}>sync</span>
              <span>Segarkan Data</span>
            </button>
            <button
              type="button"
              onClick={handleOpenAdd}
              className="px-4 py-2.5 rounded-xl bg-[#D4A017] hover:bg-[#c29112] text-[#041534] text-xs font-extrabold shadow-lg transition flex items-center gap-1.5 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">add_circle</span>
              <span>Tambah Data KGB</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div
          onClick={() => { setFilterStatus('all'); setFilterJenis('all'); }}
          className="p-4 rounded-2xl bg-surface-container-lowest border border-outline-variant/60 shadow-xs hover:shadow-md transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-outline font-bold">
            <span>TOTAL MASTER KGB</span>
            <span className="material-symbols-outlined text-primary text-[20px]">groups</span>
          </div>
          <div className="mt-2 font-display font-extrabold text-2xl text-primary">
            {stats.total} <span className="text-xs font-semibold text-outline">Aparatur</span>
          </div>
          <p className="text-[11px] text-outline mt-1">
            {stats.totalPns} PNS &bull; {stats.totalPppk} PPPK
          </p>
        </div>

        <div
          onClick={() => setFilterStatus('jatuh_tempo')}
          className="p-4 rounded-2xl bg-red-50/70 border border-red-200 shadow-xs hover:shadow-md transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-red-800 font-bold">
            <span>JATUH TEMPO</span>
            <span className="material-symbols-outlined text-red-600 text-[20px]">warning</span>
          </div>
          <div className="mt-2 font-display font-extrabold text-2xl text-red-700">
            {stats.jatuhTempo} <span className="text-xs font-semibold">Pegawai</span>
          </div>
          <p className="text-[11px] text-red-700/80 mt-1">Waktunya penerbitan KGB</p>
        </div>

        <div
          onClick={() => setFilterStatus('segera')}
          className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 shadow-xs hover:shadow-md transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-amber-900 font-bold">
            <span>SEGERA (&le; 90 HARI)</span>
            <span className="material-symbols-outlined text-amber-600 text-[20px]">schedule</span>
          </div>
          <div className="mt-2 font-display font-extrabold text-2xl text-amber-800">
            {stats.segera} <span className="text-xs font-semibold">Pegawai</span>
          </div>
          <p className="text-[11px] text-amber-800/80 mt-1">Mendekati jatuh tempo KGB</p>
        </div>

        <div
          onClick={() => setFilterStatus('belum_waktunya')}
          className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 shadow-xs hover:shadow-md transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-emerald-900 font-bold">
            <span>TERJADWAL AMAN</span>
            <span className="material-symbols-outlined text-emerald-600 text-[20px]">event_available</span>
          </div>
          <div className="mt-2 font-display font-extrabold text-2xl text-emerald-800">
            {stats.terjadwal} <span className="text-xs font-semibold">Pegawai</span>
          </div>
          <p className="text-[11px] text-emerald-800/80 mt-1">&gt; 90 hari menuju jadwal KGB</p>
        </div>
      </div>

      {/* 3. Filter & Table Card */}
      <div className="bg-surface-container-lowest rounded-3xl border border-outline-variant/60 shadow-sm overflow-hidden">
        {/* Toolbar */}
        <div className="p-4 sm:p-5 border-b border-outline-variant/50 bg-surface-container-low/50 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Search */}
            <div className="relative flex-1 max-w-md">
              <span className="material-symbols-outlined text-[18px] text-outline absolute left-3 top-2.5">search</span>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari NIP, Nama, Jabatan, Golongan, atau No. SK..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-outline-variant bg-white text-xs text-primary focus:ring-2 focus:ring-primary focus:outline-none"
              />
            </div>

            {/* Filters */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="inline-flex p-1 rounded-xl bg-surface-container border border-outline-variant/40">
                {[
                  { id: 'all', label: 'Semua' },
                  { id: 'PNS', label: `PNS (${stats.totalPns})` },
                  { id: 'PPPK', label: `PPPK (${stats.totalPppk})` }
                ].map(tab => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterJenis(tab.id)}
                    className={`px-3 py-1 rounded-lg font-bold transition cursor-pointer ${
                      filterJenis === tab.id ? 'bg-[#1B2A4A] text-white shadow-xs' : 'text-outline hover:text-primary'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="px-3 py-2 rounded-xl border border-outline-variant bg-white text-xs font-bold text-primary focus:ring-2 focus:ring-primary focus:outline-none"
              >
                <option value="all">Semua Status KGB</option>
                <option value="jatuh_tempo">Jatuh Tempo (Waktunya KGB)</option>
                <option value="segera">Segera (&le; 90 Hari)</option>
                <option value="belum_waktunya">Terjadwal (&gt; 90 Hari)</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] text-outline">
            <span>
              Menampilkan <strong>{filteredData.length}</strong> dari <strong>{dataList.length}</strong> data Master KGB
            </span>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('kgb')}
                className="text-primary font-bold hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Buka Layanan Penerbitan SK KGB</span>
                <span className="material-symbols-outlined text-[15px]">arrow_forward</span>
              </button>
            )}
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto max-h-[65vh] overflow-y-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-surface-container text-primary font-display font-bold uppercase tracking-wider text-[10.5px] border-b border-outline-variant/60 sticky top-0 z-10">
              <tr>
                <th className="py-3 px-3 text-center w-10">No</th>
                <th className="py-3 px-3 text-center">Aksi</th>
                <th className="py-3 px-3">NIP & Nama Pegawai</th>
                <th className="py-3 px-3">Jabatan & Golongan</th>
                <th className="py-3 px-3 whitespace-nowrap">Tgl KGB Terakhir</th>
                <th className="py-3 px-3 whitespace-nowrap">Tgl KGB Berikutnya</th>
                <th className="py-3 px-3">Status KGB</th>
                <th className="py-3 px-3">No. SK Terakhir</th>
                <th className="py-3 px-3 whitespace-nowrap">Pejabat Penerbit SK</th>
                <th className="py-3 px-3 whitespace-nowrap">Masa Kerja Terakhir</th>
                <th className="py-3 px-3 whitespace-nowrap">Gaji Sebelum KGB</th>
                <th className="py-3 px-3 whitespace-nowrap">Gaji Saat KGB (+2 Th)</th>
                <th className="py-3 px-3">Keterangan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/40">
              {loading ? (
                <tr>
                  <td colSpan="13" className="py-12 text-center text-outline">
                    <span className="material-symbols-outlined text-[28px] animate-spin text-primary block mx-auto mb-2">
                      sync
                    </span>
                    Memuat Master Data KGB...
                  </td>
                </tr>
              ) : filteredData.length === 0 ? (
                <tr>
                  <td colSpan="13" className="py-12 text-center text-outline">
                    Tidak ada data Master KGB yang sesuai filter pencarian.
                  </td>
                </tr>
              ) : (
                filteredData.map((item, idx) => {
                  const pppk = isPppkItem(item);
                  const gajiCalc = hitungGajiSebelumDanSaatKgb(
                    item.golongan,
                    item.masa_kerja_tahun ?? 0,
                    activeAturanGajiId
                  );
                  return (
                    <tr key={item.nip || idx} className="hover:bg-primary/5 transition-colors">
                      <td className="py-3 px-3 text-center text-outline font-mono">{idx + 1}</td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(item)}
                            title="Edit Master KGB"
                            className="p-1.5 rounded-lg bg-amber-100 text-amber-900 hover:bg-amber-200 transition cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[15px]">edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            title="Hapus Data KGB"
                            className="p-1.5 rounded-lg bg-red-100 text-red-700 hover:bg-red-200 transition cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[15px]">delete</span>
                          </button>
                          {onSelectPegawaiForKgb && (
                            <button
                              type="button"
                              onClick={() => handleJumpToLayananKgb(item)}
                              title={pppk ? 'Kontrol KGB PPPK' : 'Proses KGB di Layanan KGB'}
                              className="px-2 py-1 rounded-lg bg-[#1B2A4A] text-white text-[10px] font-bold hover:bg-primary-container transition cursor-pointer flex items-center gap-0.5"
                            >
                              <span>{pppk ? 'Kontrol' : 'Proses'}</span>
                              <span className="material-symbols-outlined text-[13px]">arrow_forward</span>
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-primary">{item.nama_pegawai}</span>
                          <span
                            className={`px-1.5 py-0.2 rounded text-[9px] font-extrabold border ${
                              pppk
                                ? 'bg-amber-100 text-amber-900 border-amber-300'
                                : 'bg-sky-100 text-sky-900 border-sky-300'
                            }`}
                          >
                            {pppk ? 'PPPK' : 'PNS'}
                          </span>
                        </div>
                        <div className="font-mono text-[10.5px] text-outline mt-0.5">{item.nip}</div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-medium text-on-surface">{item.jabatan}</div>
                        <div className="text-[10.5px] font-bold text-primary mt-0.5">Gol. {item.golongan || '-'}</div>
                      </td>
                      <td className="py-3 px-3 font-mono text-on-surface whitespace-nowrap">
                        {item.tgl_kgb_terakhir || '-'}
                      </td>
                      <td className="py-3 px-3 font-mono font-bold text-primary whitespace-nowrap">
                        {item.tgl_kgb_berikutnya || '-'}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                            item.status_kgb?.badgeClass || 'bg-gray-100 text-gray-700 border-gray-300'
                          }`}
                        >
                          {item.status_kgb?.label || '-'}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px] text-primary max-w-[200px] truncate" title={item.no_sk_terakhir}>
                        {item.no_sk_terakhir || '-'}
                      </td>
                      <td className="py-3 px-3 text-[11px] text-on-surface max-w-[200px] truncate" title={item.pejabat_sk_terakhir}>
                        {item.pejabat_sk_terakhir || 'Ketua Pengadilan Agama Lumajang'}
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px] font-bold text-primary whitespace-nowrap">
                        {item.masa_kerja_tahun ?? 0} Th {item.masa_kerja_bulan ?? 0} Bln
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px] font-semibold text-on-surface whitespace-nowrap">
                        {formatRupiah(gajiCalc.gajiSebelumKgb)}
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px] font-bold text-emerald-700 whitespace-nowrap">
                        <div>{formatRupiah(gajiCalc.gajiSaatKgb)}</div>
                        <div className="text-[9.5px] font-normal text-outline">
                          MKG {gajiCalc.mkgSaatKgb} Th
                        </div>
                      </td>
                      <td className="py-3 px-3 text-[11px] text-outline max-w-[220px] truncate" title={item.keterangan}>
                        {item.keterangan || '-'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. MODAL TAMBAH / EDIT MASTER DATA KGB */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs p-4 flex justify-center items-center animate-fadeIn"
          onClick={() => setIsModalOpen(false)}
        >
          <div
            className="bg-surface-container-lowest text-on-surface rounded-3xl max-w-xl w-full p-6 shadow-2xl border border-outline-variant/80 relative my-6 max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3.5 border-b border-outline-variant/50 shrink-0">
              <div>
                <h3 className="font-display font-bold text-base text-primary flex items-center gap-2">
                  <span className="material-symbols-outlined text-amber-600">
                    {modalMode === 'add' ? 'person_add' : 'edit_square'}
                  </span>
                  <span>
                    {modalMode === 'add' ? 'Tambah Master Data KGB Baru' : 'Edit Master Data KGB'}
                  </span>
                </h3>
                <p className="text-xs text-outline mt-0.5">
                  Format tanggal standar Indonesia: <strong>DD-MM-YYYY</strong> (otomatis +2 tahun)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-xl text-outline hover:text-primary hover:bg-surface-container transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4 pt-4 text-xs overflow-y-auto pr-1 flex-1">
              {/* Quick Fill in Add Mode */}
              {modalMode === 'add' && pegawaiList.length > 0 && (
                <div className="p-3 rounded-2xl bg-amber-50/80 border border-amber-200 space-y-1.5">
                  <label className="block font-bold text-amber-950 text-[11px]">
                    Isi Cepat dari Daftar Aparatur (Opsional):
                  </label>
                  <select
                    defaultValue=""
                    onChange={(e) => handleQuickSelectPegawai(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-primary font-semibold text-xs focus:ring-2 focus:ring-primary focus:outline-none"
                  >
                    <option value="">-- Pilih Aparatur untuk Auto-Fill --</option>
                    {pegawaiList.map(p => (
                      <option key={p.nip} value={p.nip}>
                        {p.nama} ({p.golongan}) - NIP. {p.nip}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-bold text-primary uppercase tracking-wider text-[11px] mb-1">
                    NIP <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    readOnly={modalMode === 'edit'}
                    value={formData.nip}
                    onChange={(e) => setFormData({ ...formData, nip: e.target.value })}
                    placeholder="Contoh: 197011061994032004"
                    className={`w-full px-3 py-2 rounded-xl border font-mono font-bold text-xs focus:ring-2 focus:ring-primary focus:outline-none ${
                      modalMode === 'edit'
                        ? 'bg-surface-container text-outline border-outline-variant cursor-not-allowed'
                        : 'bg-surface-container-low text-primary border-outline-variant'
                    }`}
                  />
                </div>

                <div>
                  <label className="block font-bold text-primary uppercase tracking-wider text-[11px] mb-1">
                    Golongan <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={GOLONGAN_OPTIONS.includes(formData.golongan) ? formData.golongan : 'CUSTOM'}
                    onChange={(e) => {
                      if (e.target.value !== 'CUSTOM') {
                        setFormData({ ...formData, golongan: e.target.value });
                      }
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface-container-low font-bold text-primary text-xs focus:ring-2 focus:ring-primary focus:outline-none"
                  >
                    {GOLONGAN_OPTIONS.map(g => (
                      <option key={g} value={g}>
                        {['X', 'IX', 'VII', 'V'].includes(g) ? `Golongan ${g} (PPPK)` : `Golongan ${g} (PNS)`}
                      </option>
                    ))}
                    {!GOLONGAN_OPTIONS.includes(formData.golongan) && (
                      <option value="CUSTOM">{formData.golongan}</option>
                    )}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-primary uppercase tracking-wider text-[11px] mb-1">
                  Nama Pegawai <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formData.nama_pegawai}
                  onChange={(e) => setFormData({ ...formData, nama_pegawai: e.target.value })}
                  placeholder="Nama lengkap beserta gelar"
                  className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface-container-low font-semibold text-primary text-xs focus:ring-2 focus:ring-primary focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-primary uppercase tracking-wider text-[11px] mb-1">
                  Jabatan
                </label>
                <input
                  type="text"
                  value={formData.jabatan}
                  onChange={(e) => setFormData({ ...formData, jabatan: e.target.value })}
                  placeholder="Contoh: Kepala Sub Bagian Kepegawaian"
                  className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface-container-low text-primary text-xs focus:ring-2 focus:ring-primary focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-bold text-primary uppercase tracking-wider text-[11px]">
                      Tgl KGB Terakhir <span className="text-red-500">*</span>
                    </label>
                    <span className="text-[10px] text-outline">DD-MM-YYYY</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      required
                      value={formData.tgl_kgb_terakhir}
                      onChange={(e) => handleTglTerakhirChange(e.target.value)}
                      placeholder="01-03-2025"
                      className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface-container-low font-mono font-bold text-primary text-xs focus:ring-2 focus:ring-primary focus:outline-none"
                    />
                    <input
                      type="date"
                      title="Pilih tanggal dari kalender"
                      onChange={(e) => handleDatePickerChange(e.target.value)}
                      className="w-9 px-1 py-1.5 rounded-xl border border-outline-variant bg-white text-xs cursor-pointer"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-bold text-primary uppercase tracking-wider text-[11px]">
                      Tgl KGB Berikutnya
                    </label>
                    <span className="text-[10px] text-emerald-700 font-bold">Otomatis +2 Thn</span>
                  </div>
                  <input
                    type="text"
                    readOnly
                    value={formData.tgl_kgb_berikutnya || '-'}
                    className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface-container text-primary font-mono font-bold text-xs cursor-not-allowed"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-primary uppercase tracking-wider text-[11px] mb-1">
                  Nomor SK KGB Terakhir
                </label>
                <input
                  type="text"
                  value={formData.no_sk_terakhir}
                  onChange={(e) => setFormData({ ...formData, no_sk_terakhir: e.target.value })}
                  placeholder="Contoh: W13-A8/289/KP.04.1/X/2024"
                  className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface-container-low font-mono text-primary text-xs focus:ring-2 focus:ring-primary focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-primary uppercase tracking-wider text-[11px] mb-1">
                  Pejabat Penerbit SK Terakhir
                </label>
                <input
                  type="text"
                  list="pejabat-penerbit-sk-options"
                  value={formData.pejabat_sk_terakhir}
                  onChange={(e) => setFormData({ ...formData, pejabat_sk_terakhir: e.target.value })}
                  placeholder="Contoh: Ketua Pengadilan Agama Lumajang"
                  className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface-container-low text-primary text-xs focus:ring-2 focus:ring-primary focus:outline-none"
                />
                <datalist id="pejabat-penerbit-sk-options">
                  <option value="Ketua Pengadilan Agama Lumajang" />
                  <option value="Sekretaris Mahkamah Agung RI" />
                  <option value="Ketua Pengadilan Tinggi Agama Surabaya" />
                  <option value="Biro Kepegawaian Mahkamah Agung RI" />
                </datalist>
              </div>

              <div>
                <label className="block font-bold text-primary uppercase tracking-wider text-[11px] mb-1">
                  Masa Kerja Terakhir
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <div className="relative">
                    <input
                      type="number"
                      min="0"
                      max="60"
                      value={formData.masa_kerja_tahun}
                      onChange={(e) => setFormData({ ...formData, masa_kerja_tahun: e.target.value })}
                      className="w-full pl-3 pr-14 py-2 rounded-xl border border-outline-variant bg-surface-container-low font-mono font-bold text-primary text-xs focus:ring-2 focus:ring-primary focus:outline-none"
                    />
                    <span className="absolute right-3 top-2 text-outline font-bold text-[11px]">Tahun</span>
                  </div>
                  <div className="relative">
                    <input
                      type="number"
                      min="0"
                      max="11"
                      value={formData.masa_kerja_bulan}
                      onChange={(e) => setFormData({ ...formData, masa_kerja_bulan: e.target.value })}
                      className="w-full pl-3 pr-14 py-2 rounded-xl border border-outline-variant bg-surface-container-low font-mono font-bold text-primary text-xs focus:ring-2 focus:ring-primary focus:outline-none"
                    />
                    <span className="absolute right-3 top-2 text-outline font-bold text-[11px]">Bulan</span>
                  </div>
                </div>
              </div>

              {/* Pratinjau Otomatis Gaji Sebelum KGB & Pada Saat KGB (PP No. 5 Tahun 2024) */}
              {(() => {
                const modalGaji = hitungGajiSebelumDanSaatKgb(
                  formData.golongan,
                  formData.masa_kerja_tahun,
                  activeAturanGajiId
                );
                return (
                  <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-2">
                    <div className="flex items-center justify-between text-[10.5px] font-bold text-emerald-900">
                      <span className="flex items-center gap-1">
                        <span className="material-symbols-outlined text-[15px]">payments</span>
                        <span>Dasar Gaji ({activeAturan.namaSingkat})</span>
                      </span>
                      <span className="px-2 py-0.5 rounded bg-white border border-emerald-200 text-[9.5px] text-primary">
                        Gol. {formData.golongan}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-3 text-[11px]">
                      <div className="p-2.5 rounded-xl bg-white border border-outline-variant/50">
                        <span className="text-[10px] text-outline block">
                          Gaji Sebelum KGB (MKG {modalGaji.mkgSebelum} Th)
                        </span>
                        <span className="font-mono font-bold text-primary text-xs">
                          {formatRupiah(modalGaji.gajiSebelumKgb)}
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-white border border-emerald-300">
                        <span className="text-[10px] text-emerald-800 block">
                          Gaji Saat KGB (MKG {modalGaji.mkgSaatKgb} Th)
                        </span>
                        <span className="font-mono font-extrabold text-emerald-800 text-xs">
                          {formatRupiah(modalGaji.gajiSaatKgb)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })()}

              <div>
                <label className="block font-bold text-primary uppercase tracking-wider text-[11px] mb-1">
                  Keterangan
                </label>
                <input
                  type="text"
                  value={formData.keterangan}
                  onChange={(e) => setFormData({ ...formData, keterangan: e.target.value })}
                  placeholder="Contoh: KGB PNS 2 Tahun Sekali"
                  className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface-container-low text-primary text-xs focus:ring-2 focus:ring-primary focus:outline-none"
                />
              </div>

              <div className="pt-3 border-t border-outline-variant/40 flex items-center justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-outline-variant text-xs font-semibold text-outline hover:bg-surface-container transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-[#1B2A4A] text-white text-xs font-bold hover:bg-primary-container transition-all shadow-md flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <span className="material-symbols-outlined text-[16px]">save</span>
                  <span>{saving ? 'Menyimpan...' : 'Simpan Master KGB'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 5. MODAL KONFIRMASI HAPUS */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs p-4 flex justify-center items-center animate-fadeIn"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            className="bg-surface-container-lowest rounded-3xl max-w-md w-full p-6 shadow-2xl border border-red-200 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-100 text-red-600 flex items-center justify-center flex-shrink-0">
                <span className="material-symbols-outlined text-[22px]">delete_forever</span>
              </div>
              <div>
                <h3 className="font-display font-bold text-base text-red-800">
                  Hapus Data Master KGB?
                </h3>
                <p className="text-xs text-outline mt-1 leading-relaxed">
                  Data Master KGB untuk <strong>{deleteTarget.nama_pegawai}</strong> (NIP.{' '}
                  <span className="font-mono">{deleteTarget.nip}</span>) akan dihapus dari tabel{' '}
                  <code>master_kgb</code>.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-outline-variant/30">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-outline-variant text-xs font-semibold text-outline hover:bg-surface-container cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-sm cursor-pointer disabled:opacity-60"
              >
                {deleting ? 'Menghapus...' : 'Ya, Hapus Permanen'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
