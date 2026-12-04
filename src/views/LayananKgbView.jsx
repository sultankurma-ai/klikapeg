import React, { useState, useEffect, useRef } from 'react';
import OfficialKopSurat from '../components/OfficialKopSurat';
import { terbilang, formatRupiah, formatTanggalIndo } from '../utils/formatters';
import { getGajiByAturan, getAturanById, hitungTmtBerikutnya } from '../utils/aturanGaji';

/**
 * Helper untuk menentukan apakah seorang pegawai adalah PPPK atau PNS
 */
export const isPppkPegawai = (p) => {
  if (!p) return false;
  return (
    p.statusKepegawaian === 'PPPK' ||
    p.golongan === 'V' ||
    p.golongan === 'IX' ||
    (typeof p.nip === 'string' && (p.nip.includes('202521') || p.nip.includes('202421')))
  );
};

/**
 * Helper untuk mengurai tanggal TMT KGB (format DD-MM-YYYY atau YYYY-MM-DD) menjadi timestamp
 */
export const parseKgbDateToTime = (dateStr) => {
  if (!dateStr || typeof dateStr !== 'string') return Infinity;
  const clean = dateStr.trim();
  // Format DD-MM-YYYY (contoh: 01-03-2027)
  if (/^\d{2}-\d{2}-\d{4}$/.test(clean)) {
    const parts = clean.split('-');
    const d = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10) - 1;
    const y = parseInt(parts[2], 10);
    return new Date(y, m, d).getTime();
  }
  // Format YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    const parts = clean.split('-');
    const y = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10) - 1;
    const d = parseInt(parts[2], 10);
    return new Date(y, m, d).getTime();
  }
  const parsed = Date.parse(clean);
  return isNaN(parsed) ? Infinity : parsed;
};

/**
 * Comparator untuk mengurutkan aparatur berdasarkan kedekatan jadwal KGB terdekat di urutan teratas:
 * 1. Status 'Jatuh Tempo' atau 'Segera Diproses' prioritas paling atas
 * 2. TMT KGB Berikutnya paling awal (kronologis: 2026/2027 sebelum 2028, bulan lebih awal duluan)
 * 3. Fallback nama secara alfabetis
 */
export const sortPegawaiByKgbCloseness = (a, b) => {
  const getStatusRank = (p) => {
    if (p.statusKgb === 'Jatuh Tempo') return 0;
    if (p.statusKgb === 'Segera Diproses') return 1;
    return 2;
  };
  const rankA = getStatusRank(a);
  const rankB = getStatusRank(b);
  if (rankA !== rankB) return rankA - rankB;

  const dateA = a.tmtKgbBerikutnya || a.tmtKgbPertama || a.tmtSkMa || '';
  const dateB = b.tmtKgbBerikutnya || b.tmtKgbPertama || b.tmtSkMa || '';
  const timeA = parseKgbDateToTime(dateA);
  const timeB = parseKgbDateToTime(dateB);

  if (timeA !== timeB) return timeA - timeB;
  return (a.nama || '').localeCompare(b.nama || '');
};

export default function LayananKgbView({
  pegawaiList,
  selectedPegawaiFromProps,
  riwayatKgbList,
  onSaveKgb,
  onUpdateKgb,
  onDeleteKgb,
  onNavigate,
  activeAturanGajiId = 'pp-5-2024'
}) {
  const activeAturan = getAturanById(activeAturanGajiId);
  // 1. Aparatur PNS (23 orang resmi tercatat di tabel master_kgb Database KlikCuti) - Diurutkan KGB terdekat di paling atas
  const pnsList = (pegawaiList || [])
    .filter(p => !isPppkPegawai(p))
    .map(p => ({ ...p, isPppk: false }))
    .sort(sortPegawaiByKgbCloseness);

  // 2. Aparatur PPPK (12 orang resmi PA Lumajang)
  const rawPppkList = (pegawaiList || []).filter(p => isPppkPegawai(p));

  // Local storage untuk pencatatan nomor SK Mahkamah Agung untuk PPPK
  const [pppkSkRecords, setPppkSkRecords] = useState(() => {
    try {
      const saved = localStorage.getItem('klikapeg_pppk_sk_records');
      if (saved) return JSON.parse(saved);
    } catch (e) { }
    return {};
  });

  // Mapped List PPPK dengan data kontrol berkala DARI DATABASE KLIKCUTI MASTER_KGB - Diurutkan KGB terdekat di paling atas
  const pppkList = rawPppkList.map(p => {
    const isGol9 = p.golongan === 'IX';
    // Gunakan data riil langsung dari database master_kgb KlikCuti
    const tmtKgbTerakhir = p.tmtKgbTerakhir || (isGol9 ? '01-09-2025' : '01-09-2024');
    const tmtKgbBerikutnya = p.tmtKgbBerikutnya || (isGol9 ? '01-09-2027' : '01-09-2026');
    const noSkTerakhir = p.noSkTerakhir || 'SK-PPPK/W13-A8/VI/2025';
    const keteranganKgb = p.keteranganKgb || 'KGB PPPK 2 Tahun Sekali (PermenPAN-RB No. 7/2023)';
    const mkgTahun = p.mkgTahun ?? (tmtKgbTerakhir.includes('2024') ? 2 : 0);
    const mkgBaru = mkgTahun + 2;
    const gajiLama = getGajiByAturan(activeAturanGajiId, p.golongan, mkgTahun);
    const gajiBaru = getGajiByAturan(activeAturanGajiId, p.golongan, mkgBaru);
    const skRecord = pppkSkRecords[p.nip];

    return {
      ...p,
      isPppk: true,
      tmtKgbTerakhir,
      tmtKgbBerikutnya,
      noSkTerakhir,
      keteranganKgb,
      gajiPokokLama: gajiLama,
      gajiPokokBaru: gajiBaru,
      mkgTahun,
      mkgBaru,
      noSkMa: skRecord?.noSkMa || '',
      tanggalSkMa: skRecord?.tanggalSkMa || '',
      tmtSkMa: skRecord?.tmtSkMa || tmtKgbBerikutnya,
      tanggalDiterima: skRecord?.tanggalDiterima || '',
      catatanMa: skRecord?.catatan || '',
      statusKontrol: skRecord?.noSkMa ? 'SK MA Diterima' : 'Menunggu Terbit MA RI'
    };
  }).sort(sortPegawaiByKgbCloseness);

  // ==========================================
  // STATE DAFTAR & SELEKSI PEGAWAI
  // ==========================================
  // 'PNS' | 'PPPK' -> memisahkan daftar kontrol KGB
  const [activeDaftarTab, setActiveDaftarTab] = useState(() => {
    if (selectedPegawaiFromProps && isPppkPegawai(selectedPegawaiFromProps)) {
      return 'PPPK';
    }
    return 'PNS';
  });

  // Pegawai yang sedang aktif dipilih di kolom kiri
  const [selectedPegawai, setSelectedPegawai] = useState(() => {
    if (selectedPegawaiFromProps) {
      if (isPppkPegawai(selectedPegawaiFromProps)) {
        return pppkList.find(p => p.nip === selectedPegawaiFromProps.nip) || selectedPegawaiFromProps;
      }
      return pnsList.find(p => p.nip === selectedPegawaiFromProps.nip) || selectedPegawaiFromProps;
    }
    return pnsList[0] || null;
  });

  // Search & Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterPnsYear, setFilterPnsYear] = useState('ALL'); // 'ALL' | '2027' | '2028' | 'JATUH_TEMPO'
  const [filterPppkGolongan, setFilterPppkGolongan] = useState('ALL'); // 'ALL' | 'IX' | 'V'
  const [filterPppkStatus, setFilterPppkStatus] = useState('ALL'); // 'ALL' | 'MENUNGGU' | 'SUDAH_SK'

  // Tab Arsip di bagian bawah
  const [arsipTab, setArsipTab] = useState('PNS'); // 'PNS' | 'PPPK'

  // ==========================================
  // FORM STATE KHUSUS PNS (Diterbitkan PA Lumajang)
  // ==========================================
  const firstPns = selectedPegawai && !isPppkPegawai(selectedPegawai) ? selectedPegawai : pnsList[0];
  const initialBaseMkgTh = Number(firstPns?.mkgTahun ?? 18);
  const initialBaseMkgBl = Number(firstPns?.mkgBulan ?? 0);
  const initialNewMkgTh = initialBaseMkgTh + 2;
  const initialTmtBaru = firstPns?.tmtKgbBerikutnya || '01-11-2026';
  const initialGajiLama = firstPns ? getGajiByAturan(activeAturanGajiId, firstPns.golongan, initialBaseMkgTh) : 3824500;
  const initialGajiBaru = firstPns ? getGajiByAturan(activeAturanGajiId, firstPns.golongan, initialNewMkgTh) : 3945300;

  const [nomorSk, setNomorSk] = useState('453/KPA.W13-A8/KP2.1/XI/2026');
  const [tanggalSk, setTanggalSk] = useState('16-11-2026');
  const [tmtBaru, setTmtBaru] = useState(initialTmtBaru);
  const [mkgLamaTahun, setMkgLamaTahun] = useState(initialBaseMkgTh);
  const [mkgTahun, setMkgTahun] = useState(initialNewMkgTh);
  const [mkgBulan, setMkgBulan] = useState(initialBaseMkgBl);
  const [gajiLama, setGajiLama] = useState(initialGajiLama);
  const [gajiBaru, setGajiBaru] = useState(initialGajiBaru);
  const [penandatangan, setPenandatangan] = useState('FATKUR ROSYAD (Ketua Pengadilan Agama Lumajang)');

  // Efek sinkronisasi otomatis saat aturan gaji aktif diubah di Menu Dasar Gaji
  useEffect(() => {
    if (selectedPegawai && !isPppkPegawai(selectedPegawai)) {
      setGajiLama(getGajiByAturan(activeAturanGajiId, selectedPegawai.golongan, Number(mkgLamaTahun)));
      setGajiBaru(getGajiByAturan(activeAturanGajiId, selectedPegawai.golongan, Number(mkgTahun)));
    }
  }, [activeAturanGajiId]);

  // Modal, Edit Arsip & Toast State
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [activeDocForPreview, setActiveDocForPreview] = useState(null);
  const [successToast, setSuccessToast] = useState('');
  const [editingArsipItem, setEditingArsipItem] = useState(null);
  const [deleteArsipTarget, setDeleteArsipTarget] = useState(null);
  const formPanelRef = useRef(null);
  const skipNextSkSyncRef = useRef(false);

  // Modal Catat SK Mahkamah Agung untuk PPPK
  const [showPppkModal, setShowPppkModal] = useState(false);
  const [selectedPppkForModal, setSelectedPppkForModal] = useState(null);
  const [pppkModalForm, setPppkModalForm] = useState({
    noSkMa: '',
    tanggalSkMa: '',
    tmtSkMa: '01-02-2027',
    tanggalDiterima: '',
    catatan: ''
  });

  // ==========================================
  // STATE & HANDLER CRUD SK TERAKHIR (DASAR KGB)
  // ==========================================
  const [skTerakhirRecords, setSkTerakhirRecords] = useState(() => {
    try {
      const saved = localStorage.getItem('klikapeg_sk_terakhir_records');
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error('Gagal membaca klikapeg_sk_terakhir_records dari localStorage', e);
    }
    return [];
  });

  const [activeSkId, setActiveSkId] = useState(null);
  const [showSkModal, setShowSkModal] = useState(false);
  const [skModalMode, setSkModalMode] = useState('add'); // 'add' | 'edit'
  const [skFormData, setSkFormData] = useState({
    id: '',
    nip: '',
    pegawaiNama: '',
    jenisSk: 'Kenaikan Gaji Berkala (KGB)',
    nomorSk: '',
    tanggalSk: '',
    tmtSk: '',
    pejabatPenetap: 'Ketua Pengadilan Agama Lumajang',
    gajiPokok: 0,
    mkgTahun: 0,
    mkgBulan: 0,
    keterangan: ''
  });
  const [showAllSkModal, setShowAllSkModal] = useState(false);

  // Daftar SK untuk pegawai yang sedang aktif dipilih
  const currentPegawaiSkList = selectedPegawai
    ? skTerakhirRecords.filter(r => r.nip === selectedPegawai.nip)
    : [];

  const activeSk = currentPegawaiSkList.find(s => s.id === activeSkId) || currentPegawaiSkList[0] || null;

  // Inisialisasi default record SK Terakhir untuk pegawai terpilih jika belum pernah disimpan di localStorage
  useEffect(() => {
    if (selectedPegawai) {
      const baseTh = Math.max(0, Number(selectedPegawai.mkgTahun ?? 0));
      const baseBl = Number(selectedPegawai.mkgBulan ?? 0);
      const autoSalary = getGajiByAturan(activeAturanGajiId, selectedPegawai.golongan, baseTh);
      const existing = skTerakhirRecords.filter(r => r.nip === selectedPegawai.nip);
      if (existing.length === 0) {
        const defaultSk = {
          id: 'SK-INIT-' + selectedPegawai.nip + '-' + Date.now(),
          nip: selectedPegawai.nip,
          pegawaiNama: selectedPegawai.nama,
          jenisSk: 'Kenaikan Gaji Berkala (KGB)',
          nomorSk: selectedPegawai.noSkTerakhir || 'W13-A8/289/KP.04.1/X/2024',
          tanggalSk: '25 Oktober 2024',
          tmtSk: selectedPegawai.tmtKgbTerakhir || '01-11-2024',
          pejabatPenetap: selectedPegawai.pejabatSkTerakhir || 'Ketua Pengadilan Agama Lumajang',
          gajiPokok: autoSalary || 3824500,
          mkgTahun: baseTh,
          mkgBulan: baseBl,
          keterangan: 'SK Terakhir Terdaftar di Sistem',
          isEdited: false
        };
        const updated = [defaultSk, ...skTerakhirRecords];
        setSkTerakhirRecords(updated);
        try {
          localStorage.setItem('klikapeg_sk_terakhir_records', JSON.stringify(updated));
        } catch (e) { }
        setActiveSkId(defaultSk.id);
      } else {
        // Perbarui SK-INIT otomatis yang belum diedit manual agar mengikuti PP 5/2024 dan masa kerja terbaru
        const needsSync = existing.some(
          s => String(s.id).startsWith('SK-INIT-') && !s.isEdited && (s.mkgTahun !== baseTh || s.gajiPokok !== autoSalary)
        );
        if (needsSync) {
          const updated = skTerakhirRecords.map(s => {
            if (s.nip === selectedPegawai.nip && String(s.id).startsWith('SK-INIT-') && !s.isEdited) {
              return {
                ...s,
                mkgTahun: baseTh,
                mkgBulan: baseBl,
                gajiPokok: autoSalary || s.gajiPokok,
                pejabatPenetap: selectedPegawai.pejabatSkTerakhir || s.pejabatPenetap
              };
            }
            return s;
          });
          setSkTerakhirRecords(updated);
          try {
            localStorage.setItem('klikapeg_sk_terakhir_records', JSON.stringify(updated));
          } catch (e) { }
        }
        if (!activeSkId || !existing.some(s => s.id === activeSkId)) {
          setActiveSkId(existing[0].id);
        }
      }
    }
  }, [selectedPegawai?.nip, selectedPegawai?.mkgTahun, activeAturanGajiId]);

  // Sinkronisasi form gaji sebelum & saat KGB ketika SK aktif berganti
  useEffect(() => {
    if (skipNextSkSyncRef.current) {
      skipNextSkSyncRef.current = false;
      return;
    }
    if (activeSk && selectedPegawai && !isPppkPegawai(selectedPegawai)) {
      const skMkg = Number(activeSk.mkgTahun ?? selectedPegawai.mkgTahun ?? 0);
      const newMkg = skMkg + 2;
      setMkgLamaTahun(skMkg);
      setMkgTahun(newMkg);
      setGajiLama(
        activeSk.isEdited && activeSk.gajiPokok
          ? activeSk.gajiPokok
          : getGajiByAturan(activeAturanGajiId, selectedPegawai.golongan, skMkg)
      );
      setGajiBaru(getGajiByAturan(activeAturanGajiId, selectedPegawai.golongan, newMkg));
    }
  }, [activeSk?.id, activeSk?.gajiPokok, activeSk?.mkgTahun]);

  // Handler CRUD SK
  const handleSelectSkRecord = (skId) => {
    setActiveSkId(skId);
    const found = currentPegawaiSkList.find(s => s.id === skId);
    if (found && selectedPegawai) {
      const skMkg = Number(found.mkgTahun ?? selectedPegawai.mkgTahun ?? 0);
      const newMkg = skMkg + 2;
      setMkgLamaTahun(skMkg);
      setMkgTahun(newMkg);
      setGajiLama(
        found.isEdited && found.gajiPokok
          ? found.gajiPokok
          : getGajiByAturan(activeAturanGajiId, selectedPegawai.golongan, skMkg)
      );
      setGajiBaru(getGajiByAturan(activeAturanGajiId, selectedPegawai.golongan, newMkg));
    }
  };

  const handleOpenAddSkModal = () => {
    if (!selectedPegawai) return;
    const baseTh = Math.max(0, Number(selectedPegawai.mkgTahun ?? 0));
    const autoSalary = getGajiByAturan(activeAturanGajiId, selectedPegawai.golongan, baseTh);
    setSkModalMode('add');
    setSkFormData({
      id: '',
      nip: selectedPegawai.nip,
      pegawaiNama: selectedPegawai.nama,
      jenisSk: 'Kenaikan Gaji Berkala (KGB)',
      nomorSk: '',
      tanggalSk: new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' }),
      tmtSk: selectedPegawai.tmtKgbTerakhir || '01-11-2024',
      pejabatPenetap: selectedPegawai.pejabatSkTerakhir || 'Ketua Pengadilan Agama Lumajang',
      gajiPokok: autoSalary || 3824500,
      mkgTahun: baseTh,
      mkgBulan: Number(selectedPegawai.mkgBulan || 0),
      keterangan: ''
    });
    setShowSkModal(true);
  };

  const handleOpenEditSkModal = (skItem) => {
    if (!skItem) return;
    setSkModalMode('edit');
    setSkFormData({
      id: skItem.id,
      nip: skItem.nip,
      pegawaiNama: skItem.pegawaiNama || selectedPegawai?.nama || '',
      jenisSk: skItem.jenisSk || 'Kenaikan Gaji Berkala (KGB)',
      nomorSk: skItem.nomorSk || '',
      tanggalSk: skItem.tanggalSk || '',
      tmtSk: skItem.tmtSk || '',
      pejabatPenetap: skItem.pejabatPenetap || 'Ketua Pengadilan Agama Lumajang',
      gajiPokok: skItem.gajiPokok || 0,
      mkgTahun: skItem.mkgTahun ?? 0,
      mkgBulan: skItem.mkgBulan ?? 0,
      keterangan: skItem.keterangan || ''
    });
    setShowSkModal(true);
  };

  const handleSaveSkForm = (e) => {
    e.preventDefault();
    if (!skFormData.nomorSk.trim()) {
      alert('Nomor SK tidak boleh kosong!');
      return;
    }
    if (!skFormData.tanggalSk.trim()) {
      alert('Tanggal penetapan SK tidak boleh kosong!');
      return;
    }
    if (!skFormData.tmtSk.trim()) {
      alert('TMT SK tidak boleh kosong!');
      return;
    }

    let updatedList = [];
    if (skModalMode === 'add') {
      const newRecord = {
        ...skFormData,
        id: 'SK-' + Date.now(),
        nip: selectedPegawai.nip,
        pegawaiNama: selectedPegawai.nama,
        gajiPokok: Number(skFormData.gajiPokok || 0),
        mkgTahun: Number(skFormData.mkgTahun || 0),
        mkgBulan: Number(skFormData.mkgBulan || 0)
      };
      updatedList = [newRecord, ...skTerakhirRecords];
      setSkTerakhirRecords(updatedList);
      setActiveSkId(newRecord.id);
      setGajiLama(newRecord.gajiPokok);
      setSuccessToast(`SK Terakhir Nomor ${newRecord.nomorSk} berhasil ditambahkan.`);
    } else {
      updatedList = skTerakhirRecords.map(item => {
        if (item.id === skFormData.id) {
          return {
            ...skFormData,
            gajiPokok: Number(skFormData.gajiPokok || 0),
            mkgTahun: Number(skFormData.mkgTahun || 0),
            mkgBulan: Number(skFormData.mkgBulan || 0),
            isEdited: true
          };
        }
        return item;
      });
      setSkTerakhirRecords(updatedList);
      if (activeSkId === skFormData.id) {
        setGajiLama(Number(skFormData.gajiPokok || 0));
      }
      setSuccessToast(`SK Terakhir Nomor ${skFormData.nomorSk} berhasil diperbarui.`);
    }

    try {
      localStorage.setItem('klikapeg_sk_terakhir_records', JSON.stringify(updatedList));
    } catch (err) {
      console.error('Gagal menyimpan SK record', err);
    }

    setShowSkModal(false);
    setTimeout(() => setSuccessToast(''), 4000);
  };

  const handleDeleteSk = (skId) => {
    if (!skId) return;
    const toDelete = skTerakhirRecords.find(s => s.id === skId);
    const confirmMsg = `Hapus data SK "${toDelete?.nomorSk || skId}" dari riwayat?`;
    if (!window.confirm(confirmMsg)) return;

    const updatedList = skTerakhirRecords.filter(s => s.id !== skId);
    setSkTerakhirRecords(updatedList);
    try {
      localStorage.setItem('klikapeg_sk_terakhir_records', JSON.stringify(updatedList));
    } catch (err) {
      console.error('Gagal menghapus data SK', err);
    }

    if (activeSkId === skId) {
      const remaining = updatedList.filter(s => s.nip === selectedPegawai?.nip);
      setActiveSkId(remaining[0]?.id || null);
    }

    setSuccessToast(`Data SK berhasil dihapus.`);
    setTimeout(() => setSuccessToast(''), 4000);
  };

  // Sinkronisasi pilihan pegawai dari props luar (misal dari Data Pegawai atau Dashboard)
  useEffect(() => {
    if (selectedPegawaiFromProps) {
      if (isPppkPegawai(selectedPegawaiFromProps)) {
        setActiveDaftarTab('PPPK');
        const found = pppkList.find(p => p.nip === selectedPegawaiFromProps.nip) || selectedPegawaiFromProps;
        setSelectedPegawai(found);
      } else {
        setActiveDaftarTab('PNS');
        const found = pnsList.find(p => p.nip === selectedPegawaiFromProps.nip) || selectedPegawaiFromProps;
        handleSelectPegawai(found);
      }
    }
  }, [selectedPegawaiFromProps]);

  // Sinkronisasi selectedPegawai saat pegawaiList diperbarui dari Database KlikCuti
  useEffect(() => {
    if (pegawaiList && pegawaiList.length > 0) {
      if (selectedPegawai) {
        const updated = pegawaiList.find(p => p.nip === selectedPegawai.nip);
        if (updated) {
          setSelectedPegawai(updated);
          if (!isPppkPegawai(updated)) {
            const baseTh = Number(updated.mkgTahun ?? 0);
            const baseBl = Number(updated.mkgBulan ?? 0);
            const newTh = baseTh + 2;
            setMkgLamaTahun(baseTh);
            setMkgTahun(newTh);
            setMkgBulan(baseBl);
            setTmtBaru(updated.tmtKgbBerikutnya || '01-11-2026');
            setGajiLama(getGajiByAturan(activeAturanGajiId, updated.golongan, baseTh));
            setGajiBaru(getGajiByAturan(activeAturanGajiId, updated.golongan, newTh));
          }
        }
      } else {
        const firstPnsItem = pnsList[0];
        if (firstPnsItem) handleSelectPegawai(firstPnsItem);
      }
    }
  }, [pegawaiList, activeAturanGajiId]);

  // Handler saat memilih pegawai di daftar
  const handleSelectPegawai = (p) => {
    if (!p) return;
    setEditingArsipItem(null);
    setSelectedPegawai(p);

    // Jika pegawai yang diklik adalah PNS -> isi data form pembaharuan KGB otomatis
    if (!isPppkPegawai(p)) {
      const baseTh = Number(p.mkgTahun ?? 0);
      const baseBl = Number(p.mkgBulan ?? 0);
      const newTh = baseTh + 2;
      setMkgLamaTahun(baseTh);
      setMkgTahun(newTh);
      setMkgBulan(baseBl);
      setTmtBaru(p.tmtKgbBerikutnya || '01-11-2026');
      setGajiLama(getGajiByAturan(activeAturanGajiId, p.golongan, baseTh));
      setGajiBaru(getGajiByAturan(activeAturanGajiId, p.golongan, newTh));
    }
  };

  // Handler perubahan manual MKG Sebelum KGB di formulir input
  const handleMkgLamaChange = (newVal) => {
    const val = Math.max(0, parseInt(newVal, 10) || 0);
    setMkgLamaTahun(val);
    if (selectedPegawai && !isPppkPegawai(selectedPegawai)) {
      setGajiLama(getGajiByAturan(activeAturanGajiId, selectedPegawai.golongan, val));
    }
  };

  // Handler perubahan manual MKG Baru (Saat KGB) di formulir input
  const handleMkgChange = (newVal) => {
    const val = Math.max(0, parseInt(newVal, 10) || 0);
    setMkgTahun(val);
    if (selectedPegawai && !isPppkPegawai(selectedPegawai)) {
      setGajiBaru(getGajiByAturan(activeAturanGajiId, selectedPegawai.golongan, val));
    }
  };

  // Helper terpusat membangun payload KGB dari state form aktif
  const buildKgbPayload = (customId = null) => {
    const currentSk = activeSk;
    const baseId = customId || editingArsipItem?.id || 'KGB-' + Date.now();
    return {
      id: baseId,
      nomorSk,
      pegawaiId: selectedPegawai.id,
      nama: selectedPegawai.nama,
      nip: selectedPegawai.nip,
      pangkatGolongan: `${selectedPegawai.pangkat} (${selectedPegawai.golongan})`,
      jabatan: selectedPegawai.jabatan,
      gajiLama: Number(gajiLama),
      gajiBaru: Number(gajiBaru),
      tmtBaru,
      tmtBerikutnya: hitungTmtBerikutnya(tmtBaru),
      mkgTahun: Number(mkgTahun),
      mkgLamaTahun: Number(mkgLamaTahun),
      mkgBulan: Number(mkgBulan || 0),
      skLamaNomor: currentSk ? currentSk.nomorSk : (editingArsipItem?.skLamaNomor || selectedPegawai.noSkTerakhir || 'W13-A8/289/KP.04.1/X/2024'),
      skLamaTanggal: currentSk ? currentSk.tanggalSk : (editingArsipItem?.skLamaTanggal || '25 Oktober 2024'),
      skLamaTmt: currentSk ? currentSk.tmtSk : (editingArsipItem?.skLamaTmt || selectedPegawai.tmtKgbTerakhir || '01 Maret 2025'),
      skLamaPejabat: currentSk ? currentSk.pejabatPenetap : (editingArsipItem?.skLamaPejabat || 'Ketua Pengadilan Agama Lumajang'),
      tanggalSk,
      penandatangan,
      dasarHukumSk: activeAturan.dasarHukumSk,
      aturanGajiId: activeAturanGajiId,
      aturanGajiNama: activeAturan.namaSingkat
    };
  };

  // Catat SK yang diterbitkan ke riwayat SK lokal pegawai jika belum ada
  const recordNewSkToHistory = (kgbPayload) => {
    const alreadyExists = skTerakhirRecords.some(
      s => s.nip === selectedPegawai.nip && s.nomorSk === kgbPayload.nomorSk && s.tmtSk === kgbPayload.tmtBaru
    );
    if (alreadyExists) return;

    const newSkHistoryItem = {
      id: 'SK-' + Date.now(),
      nip: selectedPegawai.nip,
      pegawaiNama: selectedPegawai.nama,
      jenisSk: 'Kenaikan Gaji Berkala (KGB)',
      nomorSk: kgbPayload.nomorSk,
      tanggalSk: kgbPayload.tanggalSk,
      tmtSk: kgbPayload.tmtBaru,
      pejabatPenetap: kgbPayload.penandatangan?.includes('S.Ag')
        ? 'Ketua Pengadilan Agama Lumajang'
        : 'Wakil Ketua Pengadilan Agama Lumajang',
      gajiPokok: Number(kgbPayload.gajiBaru),
      mkgTahun: Number(kgbPayload.mkgTahun),
      mkgBulan: Number(kgbPayload.mkgBulan || 0),
      keterangan: `Diterbitkan PA Lumajang (${kgbPayload.tanggalSk})`
    };
    const updatedWithNewKgb = [newSkHistoryItem, ...skTerakhirRecords];
    setSkTerakhirRecords(updatedWithNewKgb);
    try {
      localStorage.setItem('klikapeg_sk_terakhir_records', JSON.stringify(updatedWithNewKgb));
    } catch (err) { }
  };

  // Mulai edit arsip KGB dari tabel Arsip & Riwayat KGB
  const handleStartEditArsip = (arsipItem) => {
    if (!arsipItem) return;
    const matchedPegawai =
      pnsList.find(p => p.nip === arsipItem.nip || p.id === arsipItem.pegawaiId) ||
      pegawaiList.find(p => p.nip === arsipItem.nip || p.id === arsipItem.pegawaiId);

    setActiveDaftarTab('PNS');
    skipNextSkSyncRef.current = true;
    setEditingArsipItem(arsipItem);

    if (matchedPegawai) {
      setSelectedPegawai(matchedPegawai);
    }

    const mkgBaruVal = Number(arsipItem.mkgTahun ?? matchedPegawai?.mkgTahun ?? 0);
    const mkgLamaVal =
      arsipItem.mkgLamaTahun !== undefined
        ? Number(arsipItem.mkgLamaTahun)
        : Math.max(0, mkgBaruVal - 2);

    setNomorSk(arsipItem.nomorSk || '');
    setTanggalSk(arsipItem.tanggalSk || '');
    setTmtBaru(arsipItem.tmtBaru || '');
    setMkgLamaTahun(mkgLamaVal);
    setMkgTahun(mkgBaruVal);
    setMkgBulan(Number(arsipItem.mkgBulan ?? matchedPegawai?.mkgBulan ?? 0));
    setGajiLama(Number(arsipItem.gajiLama || 0));
    setGajiBaru(Number(arsipItem.gajiBaru || 0));
    if (arsipItem.penandatangan) {
      setPenandatangan(
        arsipItem.penandatangan.includes('Samsul') || arsipItem.penandatangan.includes('Wakil')
          ? 'SAMSUL BAHRI (Wakil Ketua Pengadilan Agama Lumajang)'
          : 'FATKUR ROSYAD (Ketua Pengadilan Agama Lumajang)'
      );
    }

    // Pilih SK lama yang cocok bila tersedia
    if (arsipItem.skLamaNomor && matchedPegawai) {
      const matchingSk = skTerakhirRecords.find(
        s => s.nip === matchedPegawai.nip && s.nomorSk === arsipItem.skLamaNomor
      );
      if (matchingSk) {
        setActiveSkId(matchingSk.id);
      }
    }

    setSuccessToast(`Mode Edit Arsip aktif untuk SK Nomor ${arsipItem.nomorSk}. Silakan perbaiki data lalu klik Simpan.`);
    setTimeout(() => setSuccessToast(''), 4500);

    setTimeout(() => {
      formPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  };

  const handleCancelEditArsip = () => {
    setEditingArsipItem(null);
    if (selectedPegawai) {
      handleSelectPegawai(selectedPegawai);
    }
  };

  // Simpan Data / Simpan Perubahan TANPA langsung membuka modal cetak
  const handleSimpanKgbSaja = () => {
    if (!selectedPegawai || isPppkPegawai(selectedPegawai)) return;
    if (!nomorSk.trim()) {
      alert('Nomor Surat KGB wajib diisi!');
      return;
    }
    if (!tanggalSk.trim()) {
      alert('Tanggal Surat KGB wajib diisi!');
      return;
    }

    const payload = buildKgbPayload();
    if (editingArsipItem && onUpdateKgb) {
      onUpdateKgb(payload);
      setEditingArsipItem(null);
      setSuccessToast(`Perubahan Arsip SK KGB Nomor ${payload.nomorSk} berhasil disimpan.`);
    } else {
      recordNewSkToHistory(payload);
      onSaveKgb(payload);
      setSuccessToast(`Data KGB Nomor ${payload.nomorSk} berhasil disimpan ke Arsip & Riwayat KGB.`);
    }
    setTimeout(() => setSuccessToast(''), 4500);
  };

  // Handler Terbitkan & Cetak SK KGB PNS (atau Simpan Perubahan & Cetak saat edit arsip)
  const handleProsesDanTerbitkan = (e) => {
    e.preventDefault();
    if (!selectedPegawai || isPppkPegawai(selectedPegawai)) return;

    const payload = buildKgbPayload();
    if (editingArsipItem && onUpdateKgb) {
      onUpdateKgb(payload);
      setEditingArsipItem(null);
      setSuccessToast(`Arsip SK KGB Nomor ${payload.nomorSk} berhasil diperbarui & siap dicetak.`);
    } else {
      recordNewSkToHistory(payload);
      onSaveKgb(payload);
      setSuccessToast(`Surat Pemberitahuan KGB Nomor ${payload.nomorSk} berhasil diterbitkan PA Lumajang.`);
    }

    setActiveDocForPreview(payload);
    setShowPreviewModal(true);
    setTimeout(() => setSuccessToast(''), 4500);
  };

  const handleOpenExistingDoc = (kgbItem) => {
    setActiveDocForPreview(kgbItem);
    setShowPreviewModal(true);
  };

  // PPPK Modal Handlers
  const handleOpenPppkModal = (pppkItem) => {
    setSelectedPppkForModal(pppkItem);
    const existing = pppkSkRecords[pppkItem.nip];
    setPppkModalForm({
      noSkMa: existing?.noSkMa || '',
      tanggalSkMa: existing?.tanggalSkMa || '',
      tmtSkMa: existing?.tmtSkMa || pppkItem.tmtKgbPertama || '01-02-2027',
      tanggalDiterima: existing?.tanggalDiterima || new Date().toISOString().split('T')[0],
      catatan: existing?.catatan || ''
    });
    setShowPppkModal(true);
  };

  const handleSavePppkSk = (e) => {
    e.preventDefault();
    if (!selectedPppkForModal) return;

    const updated = {
      ...pppkSkRecords,
      [selectedPppkForModal.nip]: {
        noSkMa: pppkModalForm.noSkMa,
        tanggalSkMa: pppkModalForm.tanggalSkMa,
        tmtSkMa: pppkModalForm.tmtSkMa,
        tanggalDiterima: pppkModalForm.tanggalDiterima,
        catatan: pppkModalForm.catatan,
        updatedAt: new Date().toISOString()
      }
    };

    setPppkSkRecords(updated);
    try {
      localStorage.setItem('klikapeg_pppk_sk_records', JSON.stringify(updated));
    } catch (err) { }

    // Update state selectedPegawai jika sama
    if (selectedPegawai?.nip === selectedPppkForModal.nip) {
      setSelectedPegawai({
        ...selectedPegawai,
        noSkMa: pppkModalForm.noSkMa,
        tanggalSkMa: pppkModalForm.tanggalSkMa,
        tmtSkMa: pppkModalForm.tmtSkMa,
        tanggalDiterima: pppkModalForm.tanggalDiterima,
        catatanMa: pppkModalForm.catatan,
        statusKontrol: pppkModalForm.noSkMa ? 'SK MA Diterima' : 'Menunggu Terbit MA RI'
      });
    }

    setShowPppkModal(false);
    setSuccessToast(`Data kontrol nomor SK Mahkamah Agung untuk ${selectedPppkForModal.nama} berhasil disimpan.`);
    setTimeout(() => setSuccessToast(''), 4500);
  };

  // ==========================================
  // FILTERING DAFTAR (Tetap diurutkan KGB terdekat di paling atas)
  // ==========================================
  // Filter PNS List
  const filteredPnsList = pnsList.filter(p => {
    const matchSearch =
      (p.nama || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (p.nip || '').includes(searchQuery);

    if (filterPnsYear === 'ALL') return matchSearch;
    if (filterPnsYear === '2027') return matchSearch && (p.tmtKgbBerikutnya || '').includes('2027');
    if (filterPnsYear === '2028') return matchSearch && (p.tmtKgbBerikutnya || '').includes('2028');
    if (filterPnsYear === 'JATUH_TEMPO') return matchSearch && p.statusKgb === 'Jatuh Tempo';
    return matchSearch;
  }).sort(sortPegawaiByKgbCloseness);

  // Filter PPPK List
  const filteredPppkList = pppkList.filter(p => {
    const matchSearch =
      (p.nama || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (p.nip || '').includes(searchQuery) ||
      (p.jabatan || '').toLowerCase().includes(searchQuery.toLowerCase());

    const matchGol = filterPppkGolongan === 'ALL' ? true : p.golongan === filterPppkGolongan;
    const matchStatus =
      filterPppkStatus === 'ALL'
        ? true
        : filterPppkStatus === 'SUDAH_SK'
          ? !!p.noSkMa
          : !p.noSkMa;

    return matchSearch && matchGol && matchStatus;
  }).sort(sortPegawaiByKgbCloseness);

  // Identifikasi status aktif pegawai terpilih
  const isSelectedPppk = isPppkPegawai(selectedPegawai);

  return (
    <div className="space-y-6 pb-12 animate-fadeIn">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-outline-variant/50">
        <div>
          <div className="flex items-center gap-2 text-xs text-outline mb-1">
            <span className="hover:text-primary cursor-pointer" onClick={() => onNavigate('dashboard')}>Beranda</span>
            <span>/</span>
            <span className="font-semibold text-primary">Layanan KGB</span>
          </div>
          <h1 className="font-display font-extrabold text-2xl text-primary">
            Layanan Kenaikan Gaji Berkala (KGB)
          </h1>
          <p className="text-xs text-on-surface-variant font-medium mt-0.5">
            Pemisahan kewenangan resmi: Penerbitan SK KGB PNS oleh PA Lumajang & Kontrol Monitoring KGB PPPK Mahkamah Agung RI.
          </p>
        </div>
      </div>

      {successToast && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2 shadow-sm animate-fadeIn">
          <span className="material-symbols-outlined text-emerald-600">check_circle</span>
          <span>{successToast}</span>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MAIN TWO-COLUMN WORKFLOW:                                                 */}
      {/* KOLOM KIRI : TABEL KONTROL JADWAL KGB (DIPISAHKAN PNS & PPPK)            */}
      {/* KOLOM KANAN: JIKA PNS -> DATA PEMBAHARUAN & SK KGB                       */}
      {/*              JIKA PPPK -> PENJELASAN KEWENANGAN MA & MONITORING          */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* ======================================================================= */}
        {/* KOLOM KIRI (lg:col-span-5): DAFTAR KONTROL JADWAL KGB                   */}
        {/* ======================================================================= */}
        <div className="lg:col-span-5 bg-surface-container-lowest rounded-3xl border border-outline-variant/60 shadow-sm p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display font-bold text-base text-primary">
                  Tabel Kontrol Jadwal KGB
                </h2>
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 shadow-2xs">
                  <span className="material-symbols-outlined text-[13px]">schedule</span>
                  Urut: KGB Terdekat
                </span>
              </div>
              <p className="text-[11px] text-outline mt-0.5">
                {activeDaftarTab === 'PNS'
                  ? 'Pilih pegawai PNS untuk menerbitkan SK KGB Satker'
                  : 'Pilih pegawai PPPK untuk monitoring jadwal MA'}
              </p>
            </div>
            <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border shadow-2xs ${activeDaftarTab === 'PNS'
              ? 'text-sky-900 bg-sky-100 border-sky-300'
              : 'text-amber-900 bg-amber-100 border-amber-300'
              }`}>
              {activeDaftarTab === 'PNS' ? `${pnsList.length} PNS` : `${pppkList.length} PPPK`}
            </span>
          </div>

          {/* TAB PEMISAH DAFTAR KGB: PNS vs PPPK */}
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-surface-container rounded-2xl border border-outline-variant/60">
            <button
              type="button"
              onClick={() => {
                setActiveDaftarTab('PNS');
                // Otomatis pilih PNS pertama jika sebelumnya memilih PPPK
                if (isSelectedPppk || !selectedPegawai) {
                  const firstPns = pnsList[0];
                  if (firstPns) handleSelectPegawai(firstPns);
                }
              }}
              className={`flex items-center justify-center gap-2 py-2 px-3 rounded-xl font-bold text-xs transition-all ${activeDaftarTab === 'PNS'
                ? 'bg-[#1B2A4A] text-white shadow-md'
                : 'text-on-surface-variant hover:bg-surface-container-highest hover:text-primary'
                }`}
            >
              <span className="material-symbols-outlined text-[18px]">badge</span>
              <span>KGB PNS ({pnsList.length})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveDaftarTab('PPPK');
                // Otomatis pilih PPPK pertama jika sebelumnya memilih PNS
                if (!isSelectedPppk || !selectedPegawai) {
                  const firstPppk = pppkList[0];
                  if (firstPppk) handleSelectPegawai(firstPppk);
                }
              }}
              className={`flex items-center justify-center gap-2 py-2 px-3 rounded-xl font-bold text-xs transition-all ${activeDaftarTab === 'PPPK'
                ? 'bg-[#1B2A4A] text-white shadow-md'
                : 'text-on-surface-variant hover:bg-surface-container-highest hover:text-primary'
                }`}
            >
              <span className="material-symbols-outlined text-[18px]">policy</span>
              <span>KGB PPPK ({pppkList.length})</span>
            </button>
          </div>

          {/* Search Bar */}
          <div className="relative">
            <span className="material-symbols-outlined absolute left-3 top-2.5 text-[18px] text-outline">search</span>
            <input
              type="text"
              placeholder={activeDaftarTab === 'PNS' ? 'Cari nama atau NIP PNS...' : 'Cari nama atau NIP PPPK...'}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3.5 py-2 rounded-xl border border-outline-variant bg-surface-container-low text-xs text-primary focus:ring-2 focus:ring-primary focus:outline-none"
            />
          </div>

          {/* Filter Pills Khusus PNS */}
          {activeDaftarTab === 'PNS' && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-[11px]">
              <button
                type="button"
                onClick={() => setFilterPnsYear('ALL')}
                className={`px-3 py-1 rounded-lg font-bold transition-colors whitespace-nowrap ${filterPnsYear === 'ALL'
                  ? 'bg-primary text-white shadow-xs'
                  : 'bg-surface-container-low text-outline hover:text-primary'
                  }`}
              >
                Semua ({pnsList.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterPnsYear('2027')}
                className={`px-3 py-1 rounded-lg font-bold transition-colors whitespace-nowrap ${filterPnsYear === '2027'
                  ? 'bg-primary text-white shadow-xs'
                  : 'bg-surface-container-low text-outline hover:text-primary'
                  }`}
              >
                Tahun 2027 ({pnsList.filter(p => (p.tmtKgbBerikutnya || '').includes('2027')).length})
              </button>
              <button
                type="button"
                onClick={() => setFilterPnsYear('2028')}
                className={`px-3 py-1 rounded-lg font-bold transition-colors whitespace-nowrap ${filterPnsYear === '2028'
                  ? 'bg-primary text-white shadow-xs'
                  : 'bg-surface-container-low text-outline hover:text-primary'
                  }`}
              >
                Tahun 2028 ({pnsList.filter(p => (p.tmtKgbBerikutnya || '').includes('2028')).length})
              </button>
              <button
                type="button"
                onClick={() => setFilterPnsYear('JATUH_TEMPO')}
                className={`px-3 py-1 rounded-lg font-bold transition-colors whitespace-nowrap ${filterPnsYear === 'JATUH_TEMPO'
                  ? 'bg-red-600 text-white shadow-xs'
                  : 'bg-surface-container-low text-red-700 hover:text-red-900'
                  }`}
              >
                Jatuh Tempo ({pnsList.filter(p => p.statusKgb === 'Jatuh Tempo').length})
              </button>
            </div>
          )}

          {/* Filter Pills Khusus PPPK */}
          {activeDaftarTab === 'PPPK' && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-[11px]">
              <button
                type="button"
                onClick={() => setFilterPppkGolongan('ALL')}
                className={`px-3 py-1 rounded-lg font-bold transition-colors whitespace-nowrap ${filterPppkGolongan === 'ALL'
                  ? 'bg-primary text-white shadow-xs'
                  : 'bg-surface-container-low text-outline hover:text-primary'
                  }`}
              >
                Semua ({pppkList.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterPppkGolongan('IX')}
                className={`px-3 py-1 rounded-lg font-bold transition-colors whitespace-nowrap ${filterPppkGolongan === 'IX'
                  ? 'bg-primary text-white shadow-xs'
                  : 'bg-surface-container-low text-outline hover:text-primary'
                  }`}
              >
                Golongan IX (7)
              </button>
              <button
                type="button"
                onClick={() => setFilterPppkGolongan('V')}
                className={`px-3 py-1 rounded-lg font-bold transition-colors whitespace-nowrap ${filterPppkGolongan === 'V'
                  ? 'bg-primary text-white shadow-xs'
                  : 'bg-surface-container-low text-outline hover:text-primary'
                  }`}
              >
                Golongan V (5)
              </button>
            </div>
          )}

          {/* DAFTAR PEGAWAI SCROLLABLE */}
          <div className="max-h-[580px] overflow-y-auto space-y-2.5 pr-1">
            {/* 1. TAMPILKAN DAFTAR PNS */}
            {activeDaftarTab === 'PNS' && (
              filteredPnsList.length === 0 ? (
                <div className="py-8 text-center text-outline text-xs">
                  Tidak ada data pegawai PNS yang sesuai pencarian.
                </div>
              ) : (
                filteredPnsList.map((pegawai) => {
                  const isSelected = selectedPegawai?.nip === pegawai.nip;
                  return (
                    <div
                      key={pegawai.id || pegawai.nip}
                      onClick={() => handleSelectPegawai(pegawai)}
                      className={`p-3.5 rounded-2xl border transition-all cursor-pointer text-xs ${isSelected
                        ? 'border-primary bg-primary/5 ring-2 ring-primary/20 shadow-sm'
                        : 'border-outline-variant/60 bg-surface-container-lowest hover:border-primary/50 hover:bg-surface-container-low'
                        }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold text-xs flex-shrink-0 ${isSelected ? 'bg-primary text-white' : 'bg-primary/10 text-primary'
                            }`}>
                            {pegawai.nama.split(' ').map(n => n[0]).slice(0, 2).join('')}
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-primary truncate leading-snug">{pegawai.nama}</p>
                            <p className="text-[10.5px] text-outline font-mono truncate">
                              {pegawai.golongan} • NIP. {pegawai.nip}
                            </p>
                          </div>
                        </div>

                        {pegawai.statusKgb === 'Jatuh Tempo' ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-red-100 text-red-800 border border-red-300 flex-shrink-0 animate-pulse">
                            Jatuh Tempo
                          </span>
                        ) : (pegawai.tmtKgbBerikutnya || '').includes('2027') ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300 flex-shrink-0 flex items-center gap-1 shadow-2xs">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-600"></span>
                            Tahun 2027 (Mendekati)
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-surface-container text-outline flex-shrink-0">
                            {pegawai.tmtKgbBerikutnya ? `Tahun ${pegawai.tmtKgbBerikutnya.split('-')[2] || '2028'}` : 'PNS'}
                          </span>
                        )}
                      </div>

                      <div className="mt-2.5 pt-2 border-t border-outline-variant/30 flex items-center justify-between text-[11px]">
                        <div>
                          <span className="text-outline">TMT Berikutnya: </span>
                          <span className="font-bold text-primary font-mono">{pegawai.tmtKgbBerikutnya || '-'}</span>
                        </div>
                        <div className="text-right">
                          <span className="font-bold text-emerald-700">
                            {formatRupiah(getGajiByAturan(activeAturanGajiId, pegawai.golongan, (pegawai.mkgTahun ?? 0) + 2))}
                          </span>
                        </div>
                      </div>

                      <div className="mt-1 flex items-center justify-between text-[10px] text-outline">
                        <span className="truncate text-primary/80 font-medium">MK KlikCuti: {pegawai.mkgTahun ?? 0} Th {pegawai.mkgBulan ?? 0} Bln</span>
                        <span className="text-sky-700 font-semibold flex-shrink-0">Diterbitkan PA Lmj</span>
                      </div>
                    </div>
                  );
                })
              )
            )}

            {/* 2. TAMPILKAN DAFTAR PPPK */}
            {activeDaftarTab === 'PPPK' && (
              filteredPppkList.length === 0 ? (
                <div className="py-8 text-center text-outline text-xs">
                  Tidak ada data aparatur PPPK yang sesuai pencarian.
                </div>
              ) : (
                filteredPppkList.map((pppk) => {
                  const isSelected = selectedPegawai?.nip === pppk.nip;
                  return (
                    <div
                      key={pppk.id || pppk.nip}
                      onClick={() => handleSelectPegawai(pppk)}
                      className={`p-3.5 rounded-2xl border transition-all cursor-pointer text-xs ${isSelected
                        ? 'border-amber-500 bg-amber-500/10 ring-2 ring-amber-500/30 shadow-sm'
                        : 'border-outline-variant/60 bg-surface-container-lowest hover:border-amber-500/50 hover:bg-surface-container-low'
                        }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <img
                            src={pppk.foto}
                            alt={pppk.nama}
                            className="w-9 h-9 rounded-xl object-cover ring-1 ring-outline-variant/60 flex-shrink-0"
                            onError={(e) => {
                              e.target.src = 'https://ui-avatars.com/api/?name=' + encodeURIComponent(pppk.nama) + '&background=D4A017&color=000';
                            }}
                          />
                          <div className="min-w-0">
                            <p className="font-bold text-primary truncate leading-snug">{pppk.nama}</p>
                            <p className="text-[10.5px] text-outline font-mono truncate">
                              Gol. {pppk.golongan} (PPPK) • NIP. {pppk.nip}
                            </p>
                          </div>
                        </div>

                        {pppk.noSkMa ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 flex-shrink-0">
                            SK MA Ada
                          </span>
                        ) : (pppk.tmtKgbBerikutnya || '').includes('2026') ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-red-100 text-red-800 border border-red-300 flex-shrink-0 animate-pulse">
                            Jatuh Tempo (2026)
                          </span>
                        ) : (pppk.tmtKgbBerikutnya || '').includes('2027') ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300 flex-shrink-0 flex items-center gap-1 shadow-2xs">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-600"></span>
                            Tahun 2027 (Mendekati)
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-surface-container text-primary flex-shrink-0">
                            {pppk.tmtKgbBerikutnya ? `Tahun ${pppk.tmtKgbBerikutnya.split('-')[2] || '2026'}` : 'PPPK'}
                          </span>
                        )}
                      </div>

                      <div className="mt-2.5 pt-2 border-t border-outline-variant/30 flex items-center justify-between text-[11px]">
                        <div>
                          <span className="text-outline">TMT Berikutnya: </span>
                          <span className="font-bold text-primary font-mono">{pppk.tmtKgbBerikutnya}</span>
                        </div>
                        <div className="text-right">
                          <span className="font-bold text-emerald-700">{formatRupiah(pppk.gajiPokokBaru)}</span>
                        </div>
                      </div>

                      <div className="mt-1 flex items-center justify-between text-[10px] text-outline">
                        <span className="truncate">SK: {pppk.noSkTerakhir}</span>
                        <span className="text-amber-800 font-semibold flex-shrink-0">Kewenangan MA RI</span>
                      </div>
                    </div>
                  );
                })
              )
            )}
          </div>
        </div>

        {/* ======================================================================= */}
        {/* KOLOM KANAN (lg:col-span-7): KOLOM SEBELAHNYA                           */}
        {/* JIKA PEGAWAI PNS  -> MUNCUL DATA PEMBAHARUAN KGB & PENERBITAN SK PA LMJ */}
        {/* JIKA PEGAWAI PPPK -> TIDAK MUNCULKAN FORM, KARENA KEWENANGAN MA         */}
        {/* ======================================================================= */}
        <div className="lg:col-span-7 space-y-6">
          {/* ===================================================================== */}
          {/* KONDISI 1: PEGAWAI YANG DIKLIK ADALAH PNS                             */}
          {/* MUNCUL DATA PEMBAHARUAN KGB & PENERBITAN SK SATKER PA LUMAJANG        */}
          {/* ===================================================================== */}
          {!isSelectedPppk && selectedPegawai && (
            <div
              ref={formPanelRef}
              className={`bg-surface-container-lowest rounded-3xl border shadow-sm p-6 space-y-5 animate-fadeIn ${
                editingArsipItem ? 'border-amber-400 ring-2 ring-amber-300/50' : 'border-outline-variant/60'
              }`}
            >
              {/* Banner Mode Edit Arsip KGB */}
              {editingArsipItem && (
                <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div className="flex items-start gap-2.5">
                    <span className="material-symbols-outlined text-amber-700 text-[20px] mt-0.5">edit_note</span>
                    <div>
                      <p className="font-bold text-amber-950">
                        Mode Perbaikan Arsip KGB: <span className="font-mono">{editingArsipItem.nomorSk}</span>
                      </p>
                      <p className="text-[11px] text-amber-800">
                        Mengedit arsip atas nama <strong>{editingArsipItem.nama}</strong>. Klik <strong>Simpan Perubahan</strong> setelah memperbarui data.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleCancelEditArsip}
                    className="self-start sm:self-center px-3 py-1.5 rounded-xl bg-white border border-amber-300 text-amber-900 font-bold text-[11px] hover:bg-amber-100 transition cursor-pointer flex-shrink-0"
                  >
                    Batal Edit
                  </button>
                </div>
              )}
              {/* Header Box Kolom PNS */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-outline-variant/50">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="font-display font-extrabold text-lg text-primary">
                      Pembaruan Gaji Berkala & Penerbitan SK KGB
                    </h2>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300 flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-600"></span>
                      Acuan: {activeAturan.namaSingkat}
                    </span>
                  </div>
                  <p className="text-xs text-outline mt-0.5">
                    Nominal gaji terhitung otomatis sesuai <strong>{activeAturan.nama}</strong>.{' '}
                    <button
                      type="button"
                      onClick={() => onNavigate && onNavigate('dasar-gaji')}
                      className="text-primary font-bold underline hover:text-primary-container"
                    >
                      Ubah Dasar Gaji
                    </button>
                  </p>
                </div>
                <span className="self-start sm:self-center px-3 py-1 rounded-xl text-[11px] font-bold bg-amber-400 text-black shadow-xs flex-shrink-0 border border-amber-500/30">
                  Format SK Mahkamah Agung
                </span>
              </div>

              {/* Card Profil Pegawai PNS Terpilih */}
              <div className="p-4 rounded-2xl bg-primary/5 border border-primary/20 flex items-start gap-4 text-xs">
                <div className="w-12 h-12 rounded-2xl bg-primary text-white flex items-center justify-center font-bold text-sm flex-shrink-0 shadow-xs">
                  {selectedPegawai.nama.split(' ').map(n => n[0]).slice(0, 2).join('')}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-primary text-white">
                      {selectedPegawai.golongan}
                    </span>
                    <span className="text-outline text-[11px] font-semibold">{selectedPegawai.pangkat}</span>
                    <span className="text-[10px] font-bold text-sky-800 bg-sky-100 px-2 py-0.5 rounded-md border border-sky-300">
                      Master Data KGB
                    </span>
                    <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-md border border-emerald-300">
                      Masa Kerja Basis: {selectedPegawai.mkgTahun ?? 0} Th {selectedPegawai.mkgBulan ?? 0} Bln (Database KlikCuti)
                    </span>
                  </div>
                  <h3 className="font-display font-bold text-base text-primary truncate">
                    {selectedPegawai.nama}
                  </h3>
                  <p className="text-outline text-[11px] font-mono">
                    NIP. {selectedPegawai.nip}
                  </p>
                  <p className="text-on-surface-variant text-[11.5px] font-medium">
                    {selectedPegawai.jabatan}
                  </p>
                  <p className="text-[10.5px] text-outline pt-1">
                    SK Terakhir: <strong>{activeSk ? activeSk.nomorSk : (selectedPegawai.noSkTerakhir || 'W13-A8/289/KP.04.1/X/2024')}</strong> (TMT: {activeSk ? activeSk.tmtSk : (selectedPegawai.tmtKgbTerakhir || '01-11-2024')})
                  </p>
                </div>
              </div>

              {/* Formulir Pembaruan & Penerbitan SK KGB Resmi PA Lumajang */}
              <form onSubmit={handleProsesDanTerbitkan} className="space-y-4 text-xs">
                {/* ========================================================================= */}
                {/* 1. SECTION CRUD DASAR SK TERAKHIR (SK LAMA YANG MENJADI ACUAN KGB)        */}
                {/* ========================================================================= */}
                <div className="p-4 rounded-2xl bg-surface-container-low border border-primary/20 space-y-3.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-outline-variant/40">
                    <div className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-primary text-[22px]">history_edu</span>
                      <div>
                        <h4 className="font-display font-bold text-xs text-primary uppercase tracking-wider flex items-center gap-1.5">
                          <span>Dasar SK Terakhir (Acuan Penetapan KGB)</span>
                          <span className="px-1.5 py-0.5 rounded text-[9.5px] font-bold bg-primary/10 text-primary border border-primary/20">
                            CRUD Sistem
                          </span>
                        </h4>
                        <p className="text-[10.5px] text-outline">
                          SK terakhir tentang gaji / pangkat yang menjadi dasar kenaikan gaji berkala resmi
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 self-start sm:self-center flex-wrap">
                      <button
                        type="button"
                        onClick={handleOpenAddSkModal}
                        className="px-3 py-1.5 rounded-xl bg-primary text-white text-[11px] font-bold hover:bg-primary-container transition-all flex items-center gap-1 shadow-2xs cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[15px]">add_circle</span>
                        <span>Tambah SK Baru</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowAllSkModal(true)}
                        className="px-2.5 py-1.5 rounded-xl border border-outline-variant bg-white text-primary text-[11px] font-bold hover:bg-surface-container transition-all flex items-center gap-1 shadow-2xs cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[15px]">folder_managed</span>
                        <span>Riwayat SK ({currentPegawaiSkList.length})</span>
                      </button>
                    </div>
                  </div>

                  {/* Konten Pemilihan & Tampilan Detail SK Terpilih */}
                  {currentPegawaiSkList.length > 0 ? (
                    <div className="space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <label className="text-[11px] font-bold text-primary flex items-center gap-1">
                          <span>Pilih SK Terakhir yang Digunakan:</span>
                          <span className="text-[10px] text-outline font-normal">({currentPegawaiSkList.length} SK terdaftar)</span>
                        </label>
                        <div className="flex items-center gap-1.5 flex-1 max-w-lg">
                          <select
                            value={activeSkId || ''}
                            onChange={(e) => handleSelectSkRecord(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-white text-primary font-mono text-xs font-semibold focus:ring-2 focus:ring-primary focus:outline-none"
                          >
                            {currentPegawaiSkList.map((sk) => (
                              <option key={sk.id} value={sk.id}>
                                [{sk.jenisSk || 'KGB'}] {sk.nomorSk} — TMT: {sk.tmtSk} ({formatRupiah(sk.gajiPokok)})
                              </option>
                            ))}
                          </select>

                          {activeSk && (
                            <div className="flex items-center gap-1 flex-shrink-0">
                              <button
                                type="button"
                                onClick={() => handleOpenEditSkModal(activeSk)}
                                title="Ubah data SK ini"
                                className="p-2 rounded-xl border border-outline-variant bg-white text-primary hover:bg-primary/5 hover:border-primary transition-colors flex items-center justify-center cursor-pointer shadow-2xs"
                              >
                                <span className="material-symbols-outlined text-[17px]">edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteSk(activeSk.id)}
                                title="Hapus SK ini dari riwayat"
                                className="p-2 rounded-xl border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 transition-colors flex items-center justify-center cursor-pointer shadow-2xs"
                              >
                                <span className="material-symbols-outlined text-[17px]">delete</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Kartu Ringkasan Data SK Terpilih */}
                      {activeSk && (
                        <div className="p-3.5 rounded-xl bg-white border border-outline-variant/70 shadow-2xs space-y-2">
                          <div className="flex items-center justify-between border-b border-outline-variant/30 pb-2">
                            <div className="flex items-center gap-2">
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                                {activeSk.jenisSk || 'KGB Terakhir'}
                              </span>
                              <span className="font-mono font-bold text-xs text-primary">{activeSk.nomorSk}</span>
                            </div>
                            <span className="text-[10px] text-emerald-800 font-bold bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 flex items-center gap-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-600"></span>
                              SK Acuan Aktif
                            </span>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[11px] pt-0.5">
                            <div>
                              <span className="text-outline block text-[9.5px]">Tanggal SK:</span>
                              <span className="font-mono font-semibold text-primary">{activeSk.tanggalSk || '-'}</span>
                            </div>
                            <div>
                              <span className="text-outline block text-[9.5px]">TMT Gaji Lama:</span>
                              <span className="font-mono font-bold text-primary">{activeSk.tmtSk || '-'}</span>
                            </div>
                            <div>
                              <span className="text-outline block text-[9.5px]">Gaji Pokok Lama:</span>
                              <span className="font-mono font-extrabold text-emerald-800">{formatRupiah(activeSk.gajiPokok)}</span>
                            </div>
                            <div>
                              <span className="text-outline block text-[9.5px]">Masa Kerja Lama:</span>
                              <span className="font-semibold text-on-surface">{activeSk.mkgTahun ?? 0} Th {activeSk.mkgBulan ?? 0} Bln</span>
                            </div>
                          </div>

                          <div className="pt-1.5 border-t border-outline-variant/20 flex items-center justify-between text-[10.5px]">
                            <div className="truncate">
                              <span className="text-outline">Pejabat Penetap: </span>
                              <span className="font-medium text-primary">{activeSk.pejabatPenetap || 'Ketua Pengadilan Agama Lumajang'}</span>
                            </div>
                            {activeSk.keterangan && (
                              <span className="text-outline italic text-[10px] flex-shrink-0 ml-2">
                                Ket: {activeSk.keterangan}
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-center space-y-2">
                      <p className="font-medium text-xs">Belum ada data SK Terakhir untuk pegawai ini.</p>
                      <button
                        type="button"
                        onClick={handleOpenAddSkModal}
                        className="px-3.5 py-1.5 rounded-lg bg-primary text-white text-xs font-bold shadow-xs cursor-pointer"
                      >
                        + Tambah Data SK Terakhir
                      </button>
                    </div>
                  )}
                </div>

                {/* Nomor Surat KGB (Input Manual) */}
                <div>
                  <label className="block font-bold text-primary uppercase tracking-wider text-[11px] mb-1.5">
                    NOMOR SURAT PEMBERITAHUAN KGB RESMI
                  </label>
                  <input
                    type="text"
                    required
                    value={nomorSk}
                    onChange={(e) => setNomorSk(e.target.value)}
                    placeholder="Contoh: 453/KPA.W13-A8/KP2.1/XI/2026"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface-container-low font-mono font-bold text-primary text-xs focus:ring-2 focus:ring-primary focus:outline-none"
                  />
                  <p className="text-[10px] text-outline mt-1">
                    Nomor surat diisi secara manual sesuai buku agenda persuratan dinas.
                  </p>
                </div>

                {/* Tanggal SK & TMT Baru */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-bold text-primary uppercase tracking-wider text-[11px] mb-1.5">
                      TANGGAL SURAT KGB
                    </label>
                    <input
                      type="text"
                      required
                      value={tanggalSk}
                      onChange={(e) => setTanggalSk(e.target.value)}
                      placeholder="Contoh: 16-11-2026"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface-container-low font-mono text-primary text-xs focus:ring-2 focus:ring-primary focus:outline-none"
                    />
                    <p className="text-[10px] text-outline mt-1">
                      Format tanggal: DD-MM-YYYY (Contoh: 16-11-2026)
                    </p>
                  </div>

                  <div>
                    <label className="block font-bold text-primary uppercase tracking-wider text-[11px] mb-1.5">
                      TERHITUNG MULAI TANGGAL (TMT BARU)
                    </label>
                    <input
                      type="text"
                      value={tmtBaru}
                      onChange={(e) => setTmtBaru(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface-container-low font-mono font-bold text-primary text-xs focus:ring-2 focus:ring-primary focus:outline-none"
                    />
                  </div>
                </div>

                {/* Masa Kerja Sebelum KGB & Pada Saat KGB */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-bold text-primary uppercase tracking-wider text-[11px] mb-1.5">
                      MASA KERJA SEBELUM KGB (MKG LAMA)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min="0"
                        value={mkgLamaTahun}
                        onChange={(e) => handleMkgLamaChange(e.target.value)}
                        className="w-24 px-3 py-2 rounded-xl border border-outline-variant bg-surface-container-low font-bold text-primary text-xs focus:ring-2 focus:ring-primary focus:outline-none"
                      />
                      <span className="text-outline font-semibold">Tahun {mkgBulan} Bulan</span>
                    </div>
                    {selectedPegawai && (
                      <p className="text-[10px] text-outline mt-1">
                        Dasar gaji sebelum KGB ({selectedPegawai.golongan} • MKG {mkgLamaTahun} Th)
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block font-bold text-primary uppercase tracking-wider text-[11px] mb-1.5">
                      MASA KERJA PADA SAAT KGB (MKG BARU)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min="0"
                        value={mkgTahun}
                        onChange={(e) => handleMkgChange(e.target.value)}
                        className="w-24 px-3 py-2 rounded-xl border border-emerald-300 bg-emerald-50/40 font-bold text-emerald-900 text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                      />
                      <span className="text-outline font-semibold">Tahun {mkgBulan} Bulan</span>
                    </div>
                    {selectedPegawai && (
                      <p className="text-[10px] text-emerald-800 mt-1 font-medium">
                        Dasar gaji saat KGB ({selectedPegawai.golongan} • MKG {mkgTahun} Th)
                      </p>
                    )}
                  </div>
                </div>

                {/* Gaji Pokok Sebelum KGB & Pada Saat KGB */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block font-bold text-primary uppercase tracking-wider text-[11px]">
                        GAJI SEBELUM KGB ({activeAturan.namaSingkat.toUpperCase()})
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          if (selectedPegawai) {
                            setGajiLama(getGajiByAturan(activeAturanGajiId, selectedPegawai.golongan, Number(mkgLamaTahun)));
                          }
                        }}
                        className="text-[10px] text-primary font-bold hover:underline cursor-pointer"
                      >
                        Sesuaikan PP 5/2024
                      </button>
                    </div>
                    <div className="relative">
                      <span className="absolute left-3.5 top-2.5 text-outline font-bold">Rp</span>
                      <input
                        type="number"
                        value={gajiLama}
                        onChange={(e) => setGajiLama(e.target.value)}
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface-container-low font-mono font-bold text-primary text-xs focus:ring-2 focus:ring-primary focus:outline-none"
                      />
                    </div>
                    <p className="text-[10px] text-outline mt-1">
                      Terbilang: {terbilang(Number(gajiLama))} Rupiah
                    </p>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block font-bold text-primary uppercase tracking-wider text-[11px]">
                        GAJI PADA SAAT KGB ({activeAturan.namaSingkat.toUpperCase()})
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          if (selectedPegawai) {
                            setGajiBaru(getGajiByAturan(activeAturanGajiId, selectedPegawai.golongan, Number(mkgTahun)));
                          }
                        }}
                        className="text-[10px] text-emerald-800 font-bold hover:underline cursor-pointer"
                      >
                        Sesuaikan PP 5/2024
                      </button>
                    </div>
                    <div className="relative">
                      <span className="absolute left-3.5 top-2.5 text-emerald-800 font-bold">Rp</span>
                      <input
                        type="number"
                        value={gajiBaru}
                        onChange={(e) => setGajiBaru(e.target.value)}
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-emerald-300 bg-emerald-50/50 font-mono font-bold text-emerald-900 text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                      />
                    </div>
                    <p className="text-[10px] text-emerald-700 mt-1 font-semibold">
                      Terbilang: {terbilang(Number(gajiBaru))} Rupiah
                    </p>
                  </div>
                </div>

                {/* TMT KGB Berikutnya */}
                <div>
                  <label className="block font-bold text-primary uppercase tracking-wider text-[11px] mb-1.5">
                    TMT KGB BERIKUTNYA (+2 TAHUN)
                  </label>
                  <div className="px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface-container-low font-mono font-bold text-primary text-xs">
                    {hitungTmtBerikutnya(tmtBaru)}
                  </div>
                  <p className="text-[10px] text-outline mt-1">
                    Dihitung otomatis 2 tahun dari TMT Baru ({formatTanggalIndo(hitungTmtBerikutnya(tmtBaru))})
                  </p>
                </div>

                {/* Pejabat Penandatangan */}
                <div>
                  <label className="block font-bold text-primary uppercase tracking-wider text-[11px] mb-1.5">
                    PEJABAT PENANDATANGAN SURAT KGB (PA LUMAJANG)
                  </label>
                  <select
                    value={penandatangan}
                    onChange={(e) => setPenandatangan(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface-container-low text-primary text-xs font-semibold focus:ring-2 focus:ring-primary focus:outline-none"
                  >
                    <option value="FATKUR ROSYAD (Ketua Pengadilan Agama Lumajang)">
                      Fatkur Rosyad, S.Ag., M.H., M.HES. (Ketua Pengadilan Agama Lumajang)
                    </option>
                    <option value="SAMSUL BAHRI (Wakil Ketua Pengadilan Agama Lumajang)">
                      Samsul Bahri, S.H.I., M.H. (Wakil Ketua Pengadilan Agama Lumajang - Plh.)
                    </option>
                  </select>
                </div>

                {/* Tombol Aksi Penerbitan & Penyimpanan PNS */}
                <div className="pt-3 border-t border-outline-variant/40 flex flex-col sm:flex-row items-center justify-end gap-2.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => {
                      const tempKgb = buildKgbPayload('PREVIEW-' + Date.now());
                      setActiveDocForPreview(tempKgb);
                      setShowPreviewModal(true);
                    }}
                    className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-primary text-primary font-bold hover:bg-primary/5 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]">visibility</span>
                    <span>Pratinjau Draft SK</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleSimpanKgbSaja}
                    className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold transition-all shadow-md flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]">save</span>
                    <span>{editingArsipItem ? 'Simpan Perubahan' : 'Simpan Data KGB'}</span>
                  </button>

                  <button
                    type="submit"
                    className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-primary text-white font-bold hover:bg-primary-container transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px] text-amber-300">print</span>
                    <span>{editingArsipItem ? 'Simpan & Cetak SK KGB' : 'Terbitkan & Cetak SK KGB'}</span>
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* ===================================================================== */}
          {/* KONDISI 2: PEGAWAI YANG DIKLIK ADALAH PPPK                            */}
          {/* TIDAK MEMUNCULKAN DATA PEMBAHARUAN KGB KARENA KEWENANGAN MA           */}
          {/* ===================================================================== */}
          {isSelectedPppk && selectedPegawai && (
            <div className="bg-surface-container-lowest rounded-3xl border border-amber-500/40 shadow-sm p-6 space-y-6 animate-fadeIn">
              {/* Header Box Kolom PPPK */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-outline-variant/50">
                <div>
                  <h2 className="font-display font-extrabold text-lg text-primary flex items-center gap-2">
                    <span>Monitoring Kontrol KGB PPPK</span>
                  </h2>
                  <p className="text-xs text-outline mt-0.5">
                    Pengadilan Agama Lumajang TIDAK Menerbitkan Surat KGB untuk PPPK.
                  </p>
                </div>
                <span className="self-start sm:self-center px-3.5 py-1.5 rounded-xl text-xs font-bold bg-[#1B2A4A] text-white shadow-xs flex items-center gap-1.5 border border-amber-400/40">
                  <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse"></span>
                  <span>Kewenangan Mahkamah Agung RI</span>
                </span>
              </div>

              {/* BANNER TEGAS KEWENANGAN MAHKAMAH AGUNG (TIDAK MEMUNCULKAN PEMBAHARUAN) */}
              <div className="p-4 rounded-2xl bg-amber-500/10 border-2 border-amber-500/40 text-xs space-y-2">
                <div className="flex items-center gap-2.5 text-amber-900 font-bold text-sm">
                  <span className="material-symbols-outlined text-amber-700 text-[24px]">gavel</span>
                  <span>Kewenangan Penerbitan Surat KGB Berada Pada Mahkamah Agung RI</span>
                </div>
                <div className="text-on-surface-variant leading-relaxed text-[11.5px] space-y-1.5">
                  <p>
                    Berdasarkan <strong>PermenPAN-RB No. 7 Tahun 2023</strong> dan Petunjuk Teknis Mahkamah Agung RI, Surat Keputusan Kenaikan Gaji Berkala (KGB) untuk Pegawai Pemerintah dengan Perjanjian Kerja (PPPK) dibuat dan diterbitkan langsung secara terpusat oleh <strong>Pejabat Pembina Kepegawaian (PPK) Mahkamah Agung RI</strong> di Jakarta.
                  </p>
                  <p className="font-semibold text-primary">
                    • Pengadilan Agama Lumajang TIDAK menerbitkan surat KGB untuk PPPK.<br />
                    • Kolom ini tidak memunculkan formulir pembaharuan gaji ataupun penomoran surat satker karena seluruh penetapan SK merupakan kewenangan mutlak Mahkamah Agung RI.<br />
                    • Satker PA Lumajang hanya bertindak untuk kontrol jadwal, pemantauan estimasi hak gaji baru, dan pencatatan nomor SK setelah surat resmi MA diterima.
                  </p>
                </div>
              </div>

              {/* Card Profil Aparatur PPPK Terpilih */}
              <div className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant/60 flex items-start gap-4 text-xs">
                <img
                  src={selectedPegawai.foto}
                  alt={selectedPegawai.nama}
                  className="w-14 h-14 rounded-2xl object-cover ring-2 ring-amber-400/60 flex-shrink-0 shadow-xs"
                  onError={(e) => {
                    e.target.src = 'https://ui-avatars.com/api/?name=' + encodeURIComponent(selectedPegawai.nama) + '&background=D4A017&color=000';
                  }}
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2.5 py-0.5 rounded-md text-[10.5px] font-bold bg-[#1B2A4A] text-white">
                      Golongan {selectedPegawai.golongan} (PPPK)
                    </span>
                    <span className="text-[10px] font-bold text-amber-900 bg-amber-100 px-2 py-0.5 rounded-md border border-amber-300">
                      Aparatur PPPK PA Lumajang
                    </span>
                  </div>
                  <h3 className="font-display font-bold text-base text-primary truncate">
                    {selectedPegawai.nama}
                  </h3>
                  <p className="text-outline text-[11px] font-mono">
                    NIP. {selectedPegawai.nip}
                  </p>
                  <p className="text-on-surface-variant text-[11.5px] font-medium">
                    {selectedPegawai.jabatan}
                  </p>
                  <div className="pt-2 mt-1 border-t border-outline-variant/30 grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                    <div>
                      <span className="text-outline">TMT KGB Terakhir: </span>
                      <strong className="text-primary font-mono">{selectedPegawai.tmtKgbTerakhir || '-'}</strong>
                    </div>
                    <div>
                      <span className="text-outline">TMT KGB Berikutnya: </span>
                      <strong className="text-amber-900 font-mono">{selectedPegawai.tmtKgbBerikutnya || '-'}</strong>
                    </div>
                  </div>
                  <div className="pt-1 text-[10.5px] text-outline">
                    <span>SK Terakhir: </span>
                    <strong className="font-mono text-primary">{selectedPegawai.noSkTerakhir || 'SK-PPPK/W13-A8/VI/2025'}</strong>
                    <span className="ml-2 font-medium text-amber-800">({selectedPegawai.keteranganKgb || 'KGB PPPK 2 Tahun Sekali'})</span>
                  </div>
                </div>
              </div>

              {/* Komparasi Estimasi Hak Gaji Baru Berdasarkan Perpres No. 11 Tahun 2024 */}
              <div className="space-y-2">
                <h4 className="font-display font-bold text-xs text-primary uppercase tracking-wider flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[16px] text-amber-600">payments</span>
                  <span>Estimasi Hak Gaji Berkala (Perpres No. 11 Tahun 2024)</span>
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-3.5 rounded-2xl bg-surface-container-low border border-outline-variant/50">
                    <p className="text-[10.5px] text-outline font-medium">Gaji Pokok Awal (MKG 0 Th)</p>
                    <p className="font-display font-extrabold text-sm text-gray-700 mt-1">
                      {formatRupiah(selectedPegawai.gajiPokokLama)}
                    </p>
                    <p className="text-[9.5px] text-outline mt-0.5">Sesuai SK Pengangkatan</p>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200">
                    <p className="text-[10.5px] text-emerald-800 font-medium">Estimasi Gaji Baru (MKG 2 Th)</p>
                    <p className="font-display font-extrabold text-sm text-emerald-900 mt-1">
                      {formatRupiah(selectedPegawai.gajiPokokBaru)}
                    </p>
                    <p className="text-[9.5px] text-emerald-700 mt-0.5">Hak Siklus 01-02-2027</p>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-sky-50 border border-sky-200">
                    <p className="text-[10.5px] text-sky-800 font-medium">Estimasi Kenaikan Hak</p>
                    <p className="font-display font-extrabold text-sm text-sky-900 mt-1">
                      +{formatRupiah(selectedPegawai.gajiPokokBaru - selectedPegawai.gajiPokokLama)}
                    </p>
                    <p className="text-[9.5px] text-sky-700 mt-0.5">Sesuai Tabel Perpres 11/2024</p>
                  </div>
                </div>
                <p className="text-[10.5px] text-outline italic">
                  * Catatan: Penyesuaian hak gaji pada slip/payroll satker baru dapat diproses setelah SK asli atau petikan digital diterbitkan resmi oleh Mahkamah Agung RI.
                </p>
              </div>

              {/* Status Dokumen SK Mahkamah Agung */}
              <div className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant/60 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-primary uppercase tracking-wider text-[11px]">
                    Status Dokumen SK Mahkamah Agung
                  </span>
                  {selectedPegawai.noSkMa ? (
                    <span className="px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                      SK MA Diterima
                    </span>
                  ) : (
                    <span className="px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                      Menunggu Terbit MA RI
                    </span>
                  )}
                </div>

                {selectedPegawai.noSkMa ? (
                  <div className="space-y-1.5 p-3 rounded-xl bg-white border border-emerald-200">
                    <div className="flex justify-between">
                      <span className="text-outline">Nomor SK MA:</span>
                      <span className="font-mono font-bold text-primary">{selectedPegawai.noSkMa}</span>
                    </div>
                    {selectedPegawai.tanggalSkMa && (
                      <div className="flex justify-between">
                        <span className="text-outline">Tanggal SK MA:</span>
                        <span className="font-mono">{selectedPegawai.tanggalSkMa}</span>
                      </div>
                    )}
                    {selectedPegawai.tanggalDiterima && (
                      <div className="flex justify-between">
                        <span className="text-outline">Tanggal Diterima di PA Lmj:</span>
                        <span>{selectedPegawai.tanggalDiterima}</span>
                      </div>
                    )}
                    {selectedPegawai.catatanMa && (
                      <div className="pt-1 text-[11px] text-gray-600 border-t border-gray-100">
                        Catatan: {selectedPegawai.catatanMa}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-surface-container-lowest border border-outline-variant/40 text-[11px] text-outline">
                    Belum ada nomor SK yang dicatat. SK KGB akan diterbitkan secara terpusat oleh Biro Kepegawaian Mahkamah Agung RI menjelang siklus berkala Februari 2027.
                  </div>
                )}

                {/* Tombol Catat Nomor SK MA untuk Arsip Satker */}
                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={() => handleOpenPppkModal(selectedPegawai)}
                    className="px-4 py-2 rounded-xl bg-[#1B2A4A] text-white font-bold hover:bg-primary-container transition-all shadow-xs flex items-center gap-1.5 text-xs"
                  >
                    <span className="material-symbols-outlined text-[16px] text-amber-300">edit_document</span>
                    <span>{selectedPegawai.noSkMa ? 'Edit Catatan SK MA' : 'Catat Nomor SK Mahkamah Agung'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* ARSIP DIGITAL SK KGB SATKER PA LUMAJANG & DAFTAR KONTROL PPPK            */}
      {/* ========================================================================= */}
      <div className="bg-surface-container-lowest rounded-3xl border border-outline-variant/60 shadow-sm p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-extrabold text-base text-primary">
              Arsip & Riwayat KGB Satuan Kerja PA Lumajang
            </h2>
            <p className="text-xs text-outline mt-0.5">
              Riwayat dokumen SK KGB PNS terbitan PA Lumajang dan monitoring kontrol KGB PPPK Mahkamah Agung
            </p>
          </div>

          <div className="flex items-center gap-1.5 p-1 bg-surface-container rounded-xl text-xs">
            <button
              type="button"
              onClick={() => setArsipTab('PNS')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all ${arsipTab === 'PNS' ? 'bg-[#1B2A4A] text-white shadow-xs' : 'text-outline hover:text-primary'
                }`}
            >
              Arsip SK KGB PNS ({riwayatKgbList.length})
            </button>
            <button
              type="button"
              onClick={() => setArsipTab('PPPK')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all ${arsipTab === 'PPPK' ? 'bg-[#1B2A4A] text-white shadow-xs' : 'text-outline hover:text-primary'
                }`}
            >
              Monitoring Kontrol PPPK ({pppkList.length})
            </button>
          </div>
        </div>

        {/* 1. ARSIP SK KGB PNS (TERBITAN PA LUMAJANG) */}
        {arsipTab === 'PNS' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-container text-primary font-display font-bold uppercase tracking-wider text-[11px] border-b border-outline-variant/60">
                <tr>
                  <th className="py-3 px-4">Nomor SK KGB</th>
                  <th className="py-3 px-4">Nama Pegawai & NIP</th>
                  <th className="py-3 px-4">Pangkat / Golongan</th>
                  <th className="py-3 px-4">TMT KGB Baru</th>
                  <th className="py-3 px-4">Gaji Pokok Baru</th>
                  <th className="py-3 px-4">Tanggal SK</th>
                  <th className="py-3 px-4 text-center">Aksi Dokumen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/40">
                {riwayatKgbList.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="py-8 text-center text-outline">
                      Belum ada arsip SK KGB PNS yang diterbitkan. Silakan proses melalui formulir di atas.
                    </td>
                  </tr>
                ) : (
                  riwayatKgbList.map((item) => {
                    const isBeingEdited = editingArsipItem?.id === item.id;
                    return (
                      <tr
                        key={item.id}
                        className={`transition-colors ${
                          isBeingEdited ? 'bg-amber-50/80 ring-1 ring-inset ring-amber-300' : 'hover:bg-surface-container-low'
                        }`}
                      >
                        <td className="py-3 px-4 font-bold text-primary font-mono text-[11px]">
                          <div>{item.nomorSk}</div>
                          {isBeingEdited && (
                            <span className="inline-block mt-1 px-1.5 py-0.2 rounded text-[9.5px] font-bold bg-amber-200 text-amber-950">
                              Sedang Diedit
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-bold text-primary">{item.nama}</p>
                          <p className="text-[11px] text-outline font-mono">NIP. {item.nip}</p>
                        </td>
                        <td className="py-3 px-4 text-on-surface-variant font-medium">
                          {item.pangkatGolongan}
                        </td>
                        <td className="py-3 px-4 font-bold text-primary">
                          {item.tmtBaru}
                        </td>
                        <td className="py-3 px-4 font-bold text-emerald-700">
                          {formatRupiah(item.gajiBaru)}
                        </td>
                        <td className="py-3 px-4 text-outline">
                          {item.tanggalSk}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <div className="inline-flex items-center justify-center gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => handleOpenExistingDoc(item)}
                              title="Cetak Ulang SK"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-surface-container-low text-primary hover:bg-primary hover:text-white transition-colors cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-[15px]">print</span>
                              <span>Cetak Ulang</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleStartEditArsip(item)}
                              title="Edit / Perbaiki Arsip KGB"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-amber-100 text-amber-900 hover:bg-amber-200 border border-amber-300/70 transition-colors cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-[15px]">edit</span>
                              <span>Edit</span>
                            </button>
                            {onDeleteKgb && (
                              <button
                                type="button"
                                onClick={() => setDeleteArsipTarget(item)}
                                title="Hapus Arsip KGB"
                                className="inline-flex items-center justify-center p-1.5 rounded-lg text-xs font-bold bg-red-50 text-red-600 hover:bg-red-100 border border-red-200 transition-colors cursor-pointer"
                              >
                                <span className="material-symbols-outlined text-[15px]">delete</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* 2. ARSIP MONITORING KONTROL PPPK (MAHKAMAH AGUNG RI) */}
        {arsipTab === 'PPPK' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-container text-primary font-display font-bold uppercase tracking-wider text-[11px] border-b border-outline-variant/60">
                <tr>
                  <th className="py-3 px-3 text-center">No</th>
                  <th className="py-3 px-4">Nama Pegawai & NIP</th>
                  <th className="py-3 px-4">Formasi & Golongan</th>
                  <th className="py-3 px-4">TMT Angkat</th>
                  <th className="py-3 px-4">TMT KGB I</th>
                  <th className="py-3 px-4">Estimasi Gaji Baru</th>
                  <th className="py-3 px-4">Status SK Mahkamah Agung</th>
                  <th className="py-3 px-4 text-center">Pencatatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/40">
                {pppkList.map((pppk, idx) => (
                  <tr key={pppk.id} className="hover:bg-surface-container-low transition-colors">
                    <td className="py-3 px-3 text-center text-outline font-semibold">
                      {idx + 1}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-bold text-primary">{pppk.nama}</p>
                      <p className="text-[10.5px] text-outline font-mono">NIP. {pppk.nip}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-primary">{pppk.jabatan}</p>
                      <span className="inline-block mt-0.5 px-2 py-0.2 rounded-md text-[10px] font-bold bg-primary/10 text-primary">
                        Golongan {pppk.golongan} (PPPK)
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono font-medium text-gray-700">
                      {pppk.tmtPengangkatan}
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-primary">
                      {pppk.tmtKgbPertama}
                    </td>
                    <td className="py-3 px-4 font-bold text-emerald-700">
                      {formatRupiah(pppk.gajiPokokBaru)}
                    </td>
                    <td className="py-3 px-4">
                      {pppk.noSkMa ? (
                        <div>
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-600"></span>
                            <span>SK MA Ada</span>
                          </span>
                          <p className="font-mono text-[10.5px] text-primary truncate font-bold mt-0.5">{pppk.noSkMa}</p>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-600"></span>
                          <span>Menunggu Terbit MA RI</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <button
                        type="button"
                        onClick={() => handleOpenPppkModal(pppk)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-surface-container-low text-primary hover:bg-[#1B2A4A] hover:text-white transition-colors"
                      >
                        <span className="material-symbols-outlined text-[15px]">edit_note</span>
                        <span>Catat SK</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* MODAL CATAT NOMOR SK MAHKAMAH AGUNG UNTUK PPPK                           */}
      {/* ========================================================================= */}
      {showPppkModal && selectedPppkForModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-fadeIn">
          <div className="bg-surface-container-lowest rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-outline-variant/60 animate-scaleUp">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-outline-variant/40">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-amber-500 text-[24px]">verified</span>
                <div>
                  <h3 className="font-display font-extrabold text-base text-primary">
                    Pencatatan SK Mahkamah Agung
                  </h3>
                  <p className="text-[11px] text-outline">
                    Kontrol nomor SK KGB PPPK yang diterbitkan Mahkamah Agung RI
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowPppkModal(false)}
                className="w-8 h-8 rounded-full hover:bg-surface-container flex items-center justify-center text-outline transition-colors"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            {/* Info PPPK Terpilih */}
            <div className="p-3.5 rounded-2xl bg-surface-container-low border border-outline-variant/50 mb-4 text-xs space-y-1">
              <p className="font-display font-bold text-primary text-sm">{selectedPppkForModal.nama}</p>
              <p className="text-outline text-[11px]">NIP. {selectedPppkForModal.nip} • Golongan {selectedPppkForModal.golongan} (PPPK)</p>
              <p className="text-[11px] text-on-surface-variant">{selectedPppkForModal.jabatan}</p>
              <div className="pt-2 mt-2 border-t border-outline-variant/30 flex justify-between items-center text-[11px]">
                <span className="text-outline">TMT KGB I: <strong>{selectedPppkForModal.tmtKgbPertama}</strong></span>
                <span className="text-emerald-700 font-bold">Gaji Baru: {formatRupiah(selectedPppkForModal.gajiPokokBaru)}</span>
              </div>
            </div>

            <form onSubmit={handleSavePppkSk} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-xs font-bold text-primary uppercase tracking-wider mb-1">
                  Nomor Surat Keputusan (SK) Mahkamah Agung RI
                </label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: 142/SEK/SK.KP2.1/I/2027"
                  value={pppkModalForm.noSkMa}
                  onChange={(e) => setPppkModalForm({ ...pppkModalForm, noSkMa: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface-container-lowest text-xs font-bold text-primary focus:ring-2 focus:ring-primary focus:outline-none"
                />
                <p className="text-[10.5px] text-outline mt-1">
                  Nomor petikan SK resmi yang diterbitkan oleh Mahkamah Agung RI
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-primary uppercase tracking-wider mb-1">
                    Tanggal SK MA
                  </label>
                  <input
                    type="text"
                    placeholder="DD-MM-YYYY"
                    value={pppkModalForm.tanggalSkMa}
                    onChange={(e) => setPppkModalForm({ ...pppkModalForm, tanggalSkMa: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface-container-lowest text-xs font-medium text-primary focus:ring-2 focus:ring-primary focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-primary uppercase tracking-wider mb-1">
                    TMT Berlaku Baru
                  </label>
                  <input
                    type="text"
                    placeholder="DD-MM-YYYY"
                    value={pppkModalForm.tmtSkMa}
                    onChange={(e) => setPppkModalForm({ ...pppkModalForm, tmtSkMa: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface-container-lowest text-xs font-bold text-primary focus:ring-2 focus:ring-primary focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-primary uppercase tracking-wider mb-1">
                  Tanggal Surat Diterima di PA Lumajang
                </label>
                <input
                  type="date"
                  value={pppkModalForm.tanggalDiterima}
                  onChange={(e) => setPppkModalForm({ ...pppkModalForm, tanggalDiterima: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface-container-lowest text-xs font-medium text-primary focus:ring-2 focus:ring-primary focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-primary uppercase tracking-wider mb-1">
                  Catatan / Keterangan Kontrol
                </label>
                <textarea
                  rows="2"
                  placeholder="Catatan verifikasi atau nomor agenda surat masuk MA..."
                  value={pppkModalForm.catatan}
                  onChange={(e) => setPppkModalForm({ ...pppkModalForm, catatan: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface-container-lowest text-xs text-primary focus:ring-2 focus:ring-primary focus:outline-none"
                ></textarea>
              </div>

              <div className="pt-3 border-t border-outline-variant/40 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowPppkModal(false)}
                  className="px-4 py-2 rounded-xl border border-outline-variant text-xs font-semibold text-outline hover:bg-surface-container transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-primary text-white text-xs font-bold hover:bg-primary-container transition-all shadow-md flex items-center gap-1.5"
                >
                  <span className="material-symbols-outlined text-[16px]">save</span>
                  <span>Simpan Data Kontrol SK MA</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL FORM TAMBAH / EDIT SK TERAKHIR (CRUD)                              */}
      {/* ========================================================================= */}
      {showSkModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs p-4 flex justify-center items-center animate-fadeIn">
          <div className="bg-surface-container-lowest text-on-surface rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-outline-variant/80 relative my-6">
            <div className="flex items-center justify-between pb-3.5 border-b border-outline-variant/50">
              <div>
                <h3 className="font-display font-bold text-base text-primary flex items-center gap-2">
                  <span className="material-symbols-outlined text-amber-600">
                    {skModalMode === 'add' ? 'note_add' : 'edit_document'}
                  </span>
                  <span>{skModalMode === 'add' ? 'Tambah Data SK Terakhir' : 'Ubah Data SK Terakhir'}</span>
                </h3>
                <p className="text-xs text-outline mt-0.5">
                  Pegawai: <strong>{selectedPegawai?.nama}</strong> (NIP. {selectedPegawai?.nip})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSkModal(false)}
                className="p-1.5 rounded-xl text-outline hover:text-primary hover:bg-surface-container transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <form onSubmit={handleSaveSkForm} className="space-y-4 pt-4 text-xs">
              <div>
                <label className="block font-bold text-primary uppercase tracking-wider text-[11px] mb-1">
                  Jenis Surat Keputusan
                </label>
                <select
                  value={skFormData.jenisSk}
                  onChange={(e) => setSkFormData({ ...skFormData, jenisSk: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface-container-low text-primary text-xs font-semibold focus:ring-2 focus:ring-primary focus:outline-none"
                >
                  <option value="Kenaikan Gaji Berkala (KGB)">Kenaikan Gaji Berkala (KGB)</option>
                  <option value="Kenaikan Pangkat (KP)">Kenaikan Pangkat (KP)</option>
                  <option value="Pengangkatan CPNS">Pengangkatan CPNS</option>
                  <option value="Pengangkatan PNS">Pengangkatan PNS</option>
                  <option value="Penyesuaian Masa Kerja / Ijazah">Penyesuaian Masa Kerja / Ijazah</option>
                  <option value="Lainnya">Lainnya</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-primary uppercase tracking-wider text-[11px] mb-1">
                  Nomor Surat Keputusan (SK) <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={skFormData.nomorSk}
                  onChange={(e) => setSkFormData({ ...skFormData, nomorSk: e.target.value })}
                  placeholder="Contoh: W13-A8/289/KP.04.1/X/2024"
                  className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface-container-low font-mono font-bold text-primary text-xs focus:ring-2 focus:ring-primary focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-primary uppercase tracking-wider text-[11px] mb-1">
                    Tanggal Penetapan SK <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={skFormData.tanggalSk}
                    onChange={(e) => setSkFormData({ ...skFormData, tanggalSk: e.target.value })}
                    placeholder="Contoh: 25 Oktober 2024 atau 25-10-2024"
                    className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface-container-low font-mono text-primary text-xs focus:ring-2 focus:ring-primary focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-bold text-primary uppercase tracking-wider text-[11px] mb-1">
                    TMT Berlakunya SK <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={skFormData.tmtSk}
                    onChange={(e) => setSkFormData({ ...skFormData, tmtSk: e.target.value })}
                    placeholder="Contoh: 01-11-2024"
                    className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface-container-low font-mono font-bold text-primary text-xs focus:ring-2 focus:ring-primary focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-primary uppercase tracking-wider text-[11px] mb-1">
                  Pejabat yang Menetapkan <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={skFormData.pejabatPenetap}
                  onChange={(e) => setSkFormData({ ...skFormData, pejabatPenetap: e.target.value })}
                  placeholder="Contoh: Ketua Pengadilan Agama Lumajang"
                  className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface-container-low text-primary text-xs focus:ring-2 focus:ring-primary focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-bold text-primary uppercase tracking-wider text-[11px]">
                      Gaji Pokok pada SK (Rp)
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedPegawai) {
                          const autoGaji = getGajiByAturan(activeAturanGajiId, selectedPegawai.golongan, Number(skFormData.mkgTahun || 0));
                          setSkFormData(prev => ({ ...prev, gajiPokok: autoGaji }));
                        }
                      }}
                      className="text-[10px] text-primary font-bold hover:underline cursor-pointer"
                    >
                      Hitung Otomatis
                    </button>
                  </div>
                  <div className="relative">
                    <span className="absolute left-3 top-2 text-outline font-bold">Rp</span>
                    <input
                      type="number"
                      value={skFormData.gajiPokok}
                      onChange={(e) => setSkFormData({ ...skFormData, gajiPokok: e.target.value })}
                      className="w-full pl-9 pr-3 py-2 rounded-xl border border-outline-variant bg-surface-container-low font-mono font-bold text-primary text-xs focus:ring-2 focus:ring-primary focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-primary uppercase tracking-wider text-[11px] mb-1">
                    Masa Kerja Golongan (MKG)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      value={skFormData.mkgTahun}
                      onChange={(e) => {
                        const newMkg = e.target.value;
                        const autoGaji = selectedPegawai
                          ? getGajiByAturan(activeAturanGajiId, selectedPegawai.golongan, Math.max(0, parseInt(newMkg, 10) || 0))
                          : skFormData.gajiPokok;
                        setSkFormData({ ...skFormData, mkgTahun: newMkg, gajiPokok: autoGaji });
                      }}
                      className="w-20 px-3 py-2 rounded-xl border border-outline-variant bg-surface-container-low font-bold text-primary text-xs focus:ring-2 focus:ring-primary focus:outline-none"
                    />
                    <span className="text-outline font-semibold">Th</span>
                    <input
                      type="number"
                      value={skFormData.mkgBulan}
                      onChange={(e) => setSkFormData({ ...skFormData, mkgBulan: e.target.value })}
                      className="w-16 px-3 py-2 rounded-xl border border-outline-variant bg-surface-container-low font-bold text-primary text-xs focus:ring-2 focus:ring-primary focus:outline-none"
                    />
                    <span className="text-outline font-semibold">Bln</span>
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-bold text-primary uppercase tracking-wider text-[11px] mb-1">
                  Keterangan / Catatan Tambahan (Opsional)
                </label>
                <input
                  type="text"
                  value={skFormData.keterangan || ''}
                  onChange={(e) => setSkFormData({ ...skFormData, keterangan: e.target.value })}
                  placeholder="Contoh: SK Kenaikan Pangkat Golongan III/d"
                  className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface-container-low text-primary text-xs focus:ring-2 focus:ring-primary focus:outline-none"
                />
              </div>

              <div className="pt-3 border-t border-outline-variant/40 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowSkModal(false)}
                  className="px-4 py-2 rounded-xl border border-outline-variant text-xs font-semibold text-outline hover:bg-surface-container transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-primary text-white text-xs font-bold hover:bg-primary-container transition-all shadow-md flex items-center gap-1.5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px]">save</span>
                  <span>{skModalMode === 'add' ? 'Simpan SK Baru' : 'Perbarui Data SK'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL KELOLA SEMUA RIWAYAT SK PEGAWAI (CRUD LIST)                         */}
      {/* ========================================================================= */}
      {showAllSkModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs p-4 flex justify-center items-center animate-fadeIn">
          <div className="bg-surface-container-lowest text-on-surface rounded-3xl max-w-3xl w-full p-6 shadow-2xl border border-outline-variant/80 relative my-6">
            <div className="flex items-center justify-between pb-3.5 border-b border-outline-variant/50">
              <div>
                <h3 className="font-display font-bold text-base text-primary flex items-center gap-2">
                  <span className="material-symbols-outlined text-primary">folder_managed</span>
                  <span>Riwayat Lengkap SK Terakhir Pegawai</span>
                </h3>
                <p className="text-xs text-outline mt-0.5">
                  Daftar seluruh SK riwayat untuk <strong>{selectedPegawai?.nama}</strong> (NIP. {selectedPegawai?.nip})
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    handleOpenAddSkModal();
                  }}
                  className="px-3 py-1.5 rounded-xl bg-primary text-white text-xs font-bold flex items-center gap-1 shadow-2xs hover:bg-primary-container transition-all cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px]">add</span>
                  <span>Tambah SK</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowAllSkModal(false)}
                  className="p-1.5 rounded-xl text-outline hover:text-primary hover:bg-surface-container transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[20px]">close</span>
                </button>
              </div>
            </div>

            <div className="pt-4 space-y-4">
              {currentPegawaiSkList.length === 0 ? (
                <div className="py-8 text-center text-outline text-xs">
                  Belum ada data riwayat SK untuk pegawai ini.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-surface-container text-primary font-display font-bold uppercase tracking-wider text-[10.5px] border-b border-outline-variant/60">
                      <tr>
                        <th className="py-2.5 px-3">Jenis SK</th>
                        <th className="py-2.5 px-3">Nomor SK</th>
                        <th className="py-2.5 px-3">Tanggal / TMT</th>
                        <th className="py-2.5 px-3">Gaji Pokok</th>
                        <th className="py-2.5 px-3">MKG</th>
                        <th className="py-2.5 px-3 text-center">Status Acuan</th>
                        <th className="py-2.5 px-3 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant/40">
                      {currentPegawaiSkList.map((sk) => {
                        const isCurrentActive = sk.id === activeSk?.id;
                        return (
                          <tr key={sk.id} className={`hover:bg-primary/5 transition-colors ${isCurrentActive ? 'bg-primary/5 font-semibold' : ''}`}>
                            <td className="py-2.5 px-3">
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                                {sk.jenisSk || 'KGB'}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 font-mono font-bold text-primary">
                              {sk.nomorSk}
                            </td>
                            <td className="py-2.5 px-3">
                              <div>{sk.tanggalSk}</div>
                              <div className="text-[10px] text-outline font-mono">TMT: {sk.tmtSk}</div>
                            </td>
                            <td className="py-2.5 px-3 font-mono text-emerald-800 font-bold">
                              {formatRupiah(sk.gajiPokok)}
                            </td>
                            <td className="py-2.5 px-3">
                              {sk.mkgTahun ?? 0} Th {sk.mkgBulan ?? 0} Bln
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              {isCurrentActive ? (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 inline-flex items-center gap-1">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600"></span>
                                  Digunakan
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    handleSelectSkRecord(sk.id);
                                    setShowAllSkModal(false);
                                  }}
                                  className="px-2 py-0.5 rounded-full text-[10px] font-medium border border-outline-variant hover:border-primary text-outline hover:text-primary transition-all cursor-pointer"
                                >
                                  Pilih Acuan
                                </button>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    handleOpenEditSkModal(sk);
                                  }}
                                  className="p-1 rounded-lg text-primary hover:bg-primary/10 transition-colors cursor-pointer"
                                  title="Edit SK"
                                >
                                  <span className="material-symbols-outlined text-[16px]">edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    handleDeleteSk(sk.id);
                                  }}
                                  className="p-1 rounded-lg text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                                  title="Hapus SK"
                                >
                                  <span className="material-symbols-outlined text-[16px]">delete</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="pt-3 border-t border-outline-variant/40 flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowAllSkModal(false)}
                  className="px-4 py-2 rounded-xl bg-[#1B2A4A] text-white text-xs font-bold hover:bg-primary-container transition-all cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL KONFIRMASI HAPUS ARSIP SK KGB                                       */}
      {/* ========================================================================= */}
      {deleteArsipTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs p-4 flex justify-center items-center animate-fadeIn"
          onClick={() => setDeleteArsipTarget(null)}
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
                  Hapus Arsip SK KGB?
                </h3>
                <p className="text-xs text-outline mt-1 leading-relaxed">
                  Arsip SK Nomor <strong className="font-mono">{deleteArsipTarget.nomorSk}</strong> atas nama{' '}
                  <strong>{deleteArsipTarget.nama}</strong> akan dihapus dari daftar arsip.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-outline-variant/30">
              <button
                type="button"
                onClick={() => setDeleteArsipTarget(null)}
                className="px-4 py-2 rounded-xl border border-outline-variant text-xs font-semibold text-outline hover:bg-surface-container cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = deleteArsipTarget;
                  if (editingArsipItem?.id === target.id) {
                    setEditingArsipItem(null);
                  }
                  if (onDeleteKgb) onDeleteKgb(target.id);
                  setDeleteArsipTarget(null);
                  setSuccessToast(`Arsip SK Nomor ${target.nomorSk} berhasil dihapus.`);
                  setTimeout(() => setSuccessToast(''), 4000);
                }}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-sm cursor-pointer"
              >
                Ya, Hapus Arsip
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL PRATINJAU DOKUMEN RESMI KGB PNS SESUAI SURAT EDARAN MAHKAMAH AGUNG  */}
      {/* ========================================================================= */}
      {showPreviewModal && activeDocForPreview && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/70 backdrop-blur-sm p-3 sm:p-6 flex justify-center items-start animate-fadeIn">
          <div className="bg-white text-black rounded-2xl max-w-4xl w-full p-6 sm:p-8 shadow-2xl relative my-4 sm:my-6 print:p-0 print:m-0 print:shadow-none print:max-w-none">
            {/* Modal Controls (Hidden in Print) */}
            <div className="no-print sticky top-0 bg-white/95 backdrop-blur z-20 flex flex-wrap items-center justify-between pb-3.5 mb-5 border-b border-gray-200 gap-3">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-600"></span>
                <span className="font-bold text-xs sm:text-sm text-gray-800">Pratinjau SK KGB PNS (Format Standar Mahkamah Agung RI)</span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-white text-xs font-bold hover:bg-primary-container transition-all shadow-sm"
                >
                  <span className="material-symbols-outlined text-[18px] text-amber-300">print</span>
                  <span>Cetak Dokumen Resmi</span>
                </button>
                <button
                  onClick={() => setShowPreviewModal(false)}
                  className="p-2 rounded-xl text-gray-500 hover:text-black hover:bg-gray-100 transition-colors"
                  title="Tutup Pratinjau"
                >
                  <span className="material-symbols-outlined text-[20px]">close</span>
                </button>
              </div>
            </div>

            {/* AREA DOKUMEN CETAK RESMI (STANDAR FORM-KGB.DOCX) */}
            <div
              id="printable-kgb-doc"
              className="font-bookman text-[12.5px] leading-relaxed text-black max-w-3xl mx-auto space-y-3"
              style={{ fontFamily: "'Bookman Old Style', 'Bookman', 'URW Bookman L', serif" }}
            >
              {/* Kop Surat Resmi PA Lumajang */}
              <OfficialKopSurat />

              {/* Blok Rujukan Nomor, Tanggal, & Alamat Tujuan KPPN */}
              <div className="pt-1 text-[12px]">
                <table className="w-full border-collapse" style={{ fontFamily: "'Bookman Old Style', 'Bookman', 'URW Bookman L', serif" }}>
                  <tbody>
                    {/* Baris 1: Nomor Surat sejajar dengan Tempat & Tanggal Surat */}
                    <tr>
                      <td className="w-16 align-top">Nomor</td>
                      <td className="w-3 align-top">:</td>
                      <td className="align-top font-bold w-[46%] pr-2">
                        {activeDocForPreview.nomorSk}
                      </td>
                      <td className="align-top text-left pl-6">
                        Lumajang, {activeDocForPreview.tanggalSk || '16 November 2026'}
                      </td>
                    </tr>

                    {/* Baris 2: Lampiran */}
                    <tr>
                      <td className="align-top">Lampiran</td>
                      <td className="align-top">:</td>
                      <td className="align-top pr-2">
                        1 (satu) Berkas
                      </td>
                      <td className="align-top pl-6"></td>
                    </tr>

                    {/* Baris 3: Perihal sejajar dengan Kepada Yth. */}
                    <tr>
                      <td className="align-top">Perihal</td>
                      <td className="align-top">:</td>
                      <td className="align-top font-bold underline pr-2">
                        Kenaikan Gaji Berkala
                      </td>
                      <td className="align-top text-left pl-6 leading-snug">
                        <p>Kepada Yth.</p>
                        <p className="font-bold">Kepala Kantor Pelayanan Perbendaharaan</p>
                        <p className="font-bold">Negara (KPPN) Jember</p>
                        <p>di -</p>
                        <p className="pl-4 font-semibold">JEMBER</p>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Paragraf Pembuka Surat */}
              <p className="text-justify pt-2">
                Dengan ini diberitahukan bahwa berhubung dengan telah dipenuhinya masa kerja dan syarat-syarat lainnya kepada:
              </p>

              {/* Data Pegawai Penerima KGB (Poin 1 s/d 6) */}
              <div className="pl-2">
                <table className="w-full text-[12px]">
                  <tbody>
                    <tr>
                      <td className="w-6 align-top">1.</td>
                      <td className="w-48 align-top">Nama</td>
                      <td className="w-3 align-top">:</td>
                      <td className="align-top font-bold text-sm tracking-wide">{activeDocForPreview.nama}</td>
                    </tr>
                    <tr>
                      <td className="align-top">2.</td>
                      <td className="align-top">N I P</td>
                      <td className="align-top">:</td>
                      <td className="align-top font-mono font-semibold">{activeDocForPreview.nip}</td>
                    </tr>
                    <tr>
                      <td className="align-top">3.</td>
                      <td className="align-top">Pangkat / Golongan ruang</td>
                      <td className="align-top">:</td>
                      <td className="align-top font-semibold">{activeDocForPreview.pangkatGolongan}</td>
                    </tr>
                    <tr>
                      <td className="align-top">4.</td>
                      <td className="align-top">Jabatan</td>
                      <td className="align-top">:</td>
                      <td className="align-top">{activeDocForPreview.jabatan}</td>
                    </tr>
                    <tr>
                      <td className="align-top">5.</td>
                      <td className="align-top">Satuan kerja</td>
                      <td className="align-top">:</td>
                      <td className="align-top font-semibold">Pengadilan Agama Lumajang</td>
                    </tr>
                    <tr>
                      <td className="align-top">6.</td>
                      <td className="align-top">Gaji pokok lama</td>
                      <td className="align-top">:</td>
                      <td className="align-top font-mono font-bold">
                        {formatRupiah(activeDocForPreview.gajiLama)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Paragraf Dasar SK Lama */}
              <div className="pl-6 text-[12px] space-y-0.5 pt-1 text-justify">
                <p>atas dasar Surat Keputusan Terakhir tentang gaji / pangkat yang ditetapkan:</p>
                <div className="pl-3">
                  <table className="w-full text-[11.5px]">
                    <tbody>
                      <tr>
                        <td className="w-52 whitespace-nowrap align-top">a. Oleh Pejabat</td>
                        <td className="w-3 align-top">:</td>
                        <td className="align-top">{activeDocForPreview.skLamaPejabat || 'Ketua Pengadilan Agama Lumajang'}</td>
                      </tr>
                      <tr>
                        <td className="align-top whitespace-nowrap">b. Tanggal / Nomor</td>
                        <td className="align-top">:</td>
                        <td className="align-top font-mono">{activeDocForPreview.skLamaTanggal} / {activeDocForPreview.skLamaNomor}</td>
                      </tr>
                      <tr>
                        <td className="align-top whitespace-nowrap">c. Tgl. berlakunya gaji</td>
                        <td className="align-top">:</td>
                        <td className="align-top font-mono">{formatTanggalIndo(activeDocForPreview.skLamaTmt) || activeDocForPreview.skLamaTmt}</td>
                      </tr>
                      <tr>
                        <td className="align-top whitespace-nowrap">d. Masa kerja golongan</td>
                        <td className="align-top">:</td>
                        <td className="align-top">{activeDocForPreview.mkgLamaTahun ?? 0} Tahun {activeDocForPreview.mkgBulan || 0} Bulan</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Paragraf Ketetapan Gaji Baru (DIBERIKAN KENAIKAN GAJI BERKALA) */}
              <div className="pt-2 text-[12px] space-y-1">
                <p className="font-semibold underline">DIBERIKAN KENAIKAN GAJI BERKALA HINGGA MEMPEROLEH:</p>
                <div className="pl-2">
                  <table className="w-full text-[12px]">
                    <tbody>
                      <tr>
                        <td className="w-6 align-top">7.</td>
                        <td className="w-48 align-top font-bold">Gaji pokok baru</td>
                        <td className="w-3 align-top">:</td>
                        <td className="align-top font-bold font-mono text-sm text-primary">
                          {formatRupiah(activeDocForPreview.gajiBaru)}
                        </td>
                      </tr>
                      <tr>
                        <td className="align-top">8.</td>
                        <td className="align-top">Berdasarkan masa kerja</td>
                        <td className="align-top">:</td>
                        <td className="align-top font-semibold">{activeDocForPreview.mkgTahun ?? 0} Tahun {activeDocForPreview.mkgBulan || 0} Bulan</td>
                      </tr>
                      <tr>
                        <td className="align-top">9.</td>
                        <td className="align-top">Dalam golongan ruang</td>
                        <td className="align-top">:</td>
                        <td className="align-top font-semibold">{activeDocForPreview.pangkatGolongan}</td>
                      </tr>
                      <tr>
                        <td className="align-top">10.</td>
                        <td className="align-top font-bold">Terhitung mulai tanggal</td>
                        <td className="align-top">:</td>
                        <td className="align-top font-bold font-mono">{formatTanggalIndo(activeDocForPreview.tmtBaru) || activeDocForPreview.tmtBaru}</td>
                      </tr>
                      <tr>
                        <td className="align-top">11.</td>
                        <td className="align-top font-bold">Kenaikan gaji berikutnya</td>
                        <td className="align-top">:</td>
                        <td className="align-top font-bold font-mono">{formatTanggalIndo(activeDocForPreview.tmtBerikutnya) || activeDocForPreview.tmtBerikutnya || '1 November 2028'}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Paragraf Penutup Surat */}
              <p className="text-justify pt-1">
                Diharapkan agar sesuai dengan {activeDocForPreview.dasarHukumSk || activeAturan.dasarHukumSk} kepada pegawai tersebut dapat dibayarkan penghasilan berdasarkan gaji pokok yang baru.
              </p>

              {/* Blok Tanda Tangan Elektronik Resmi (Sesuai Format BSrE Mahkamah Agung RI) */}
              <div className="pt-4 pb-2 flex justify-end">
                <div className="border border-dashed border-gray-400 bg-white p-2.5 flex items-center gap-3 text-left">
                  {/* Logo Instansi */}
                  <img
                    src="/assets/logo-instansi.png"
                    alt="Logo Pengadilan Agama Lumajang"
                    className="w-16 h-16 object-contain flex-shrink-0"
                  />
                  {/* Garis Pembatas Hijau Vertikal */}
                  <div className="w-[3px] self-stretch bg-[#7ca82b] flex-shrink-0 my-0.5"></div>
                  {/* Teks Identitas TTE */}
                  <div className="font-sans text-[11px] leading-tight text-black space-y-0.5 pr-2">
                    <p className="text-[10.5px] text-black">Ditandatangani secara elektronik oleh:</p>
                    <p className="font-bold uppercase tracking-wide text-[11px]">KETUA</p>
                    <p className="font-bold uppercase tracking-wide text-[11px]">PENGADILAN AGAMA LUMAJANG</p>
                    <p className="font-bold uppercase tracking-wide text-[11px] pt-0.5">
                      {activeDocForPreview.penandatangan?.includes('S.Ag')
                        ? activeDocForPreview.penandatangan.split('(')[0].trim()
                        : 'FATKUR ROSYAD, S.Ag., M.H., M.HES.'}
                    </p>
                    <p className="font-mono text-[10.5px]">NIP. 197603031998031002</p>
                  </div>
                </div>
              </div>

              {/* Blok Tembusan Surat */}
              <div className="pt-2 text-[10.5px] border-t border-gray-300">
                <p className="font-bold">Tembusan disampaikan Kepada Yth.:</p>
                <ol className="list-decimal list-inside space-y-0.5 text-gray-800 pl-1">
                  <li>Ketua Pengadilan Tinggi Agama Surabaya di Surabaya;</li>
                  <li>Petugas Pengelola Anggaran Belanja Pegawai Pengadilan Agama Lumajang;</li>
                  <li>Pegawai yang bersangkutan;</li>
                  <li>Arsip.</li>
                </ol>
              </div>

              {/* Bottom Action Bar (Hidden in Print) */}
              <div className="no-print pt-6 mt-6 border-t border-gray-300 flex flex-wrap items-center justify-between gap-3">
                <button
                  onClick={() => setShowPreviewModal(false)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-gray-300 bg-gray-50 text-gray-700 text-xs font-bold hover:bg-gray-100 hover:text-black transition-colors shadow-sm"
                >
                  <span className="material-symbols-outlined text-[18px]">arrow_back</span>
                  <span>Kembali ke Halaman Layanan KGB</span>
                </button>
                <button
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-white text-xs font-bold hover:bg-primary-container transition-all shadow-md hover:shadow-lg"
                >
                  <span className="material-symbols-outlined text-[18px] text-amber-300">print</span>
                  <span>Cetak Dokumen Resmi (Print / PDF)</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
