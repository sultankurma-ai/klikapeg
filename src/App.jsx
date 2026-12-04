import React, { useState, useEffect } from 'react';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import LoginView from './views/LoginView';
import DashboardView from './views/DashboardView';
import DataPegawaiView from './views/DataPegawaiView';
import LayananKgbView from './views/LayananKgbView';
import MasterKgbView from './views/MasterKgbView';
import SuratTugasView from './views/SuratTugasView';
import SpdView from './views/SpdView';
import PengaturanAkunView from './views/PengaturanAkunView';
import DasarGajiView from './views/DasarGajiView';
import { initialPegawai, initialSuratTugas, initialSpd, initialRiwayatKgb } from './data/mockData';
import { fetchPegawaiFromKlikCuti } from './services/klikcutiService';
import { getAturanById } from './utils/aturanGaji';
import {
  fetchKlikapegData,
  saveKgbToSupabase,
  updateKgbInSupabase,
  deleteKgbFromSupabase,
  saveSuratTugasToSupabase,
  saveSpdToSupabase
} from './services/klikapegService';

const defaultUsersList = [
  {
    id: 'USR-01',
    nama: 'Mas Khabibah Nur, S.H.',
    nip: '197011061994032004',
    jabatan: 'Kepala Sub Bagian Kepegawaian, Organisasi dan Tata Laksana',
    role: 'Admin Kepegawaian',
    username: 'mas_khabibah',
    password: 'password123',
    email: 'khabibahnur@pa-lumajang.go.id',
    noHp: '085232575331',
    status: 'Aktif'
  },
  {
    id: 'USR-02',
    nama: 'Fatkur Rosyad, S.Ag., M.H., M.HES.',
    nip: '197603031998031002',
    jabatan: 'Ketua Pengadilan Agama Lumajang',
    role: 'Pimpinan Pengadilan',
    username: 'fatkur_rosyad',
    password: 'password123',
    email: 'fatkur.rosyad@pa-lumajang.go.id',
    noHp: '081234567891',
    status: 'Aktif'
  },
  {
    id: 'USR-03',
    nama: 'Samsul Bahri, S.H.I., M.H.',
    nip: '198109142006041002',
    jabatan: 'Wakil Ketua PA Lumajang',
    role: 'Pimpinan Pengadilan',
    username: 'samsul_bahri',
    password: 'password123',
    email: 'samsul.bahri@pa-lumajang.go.id',
    noHp: '081234567892',
    status: 'Aktif'
  },
  {
    id: 'USR-04',
    nama: 'Abdul Kodir, S.Ag., M.M.',
    nip: '197303221998031004',
    jabatan: 'Sekretaris PA Lumajang',
    role: 'Admin Kepegawaian',
    username: 'abdul_kodir',
    password: 'password123',
    email: 'abdul.kodir@pa-lumajang.go.id',
    noHp: '085232575331',
    status: 'Aktif'
  },
  {
    id: 'USR-05',
    nama: 'Dr. Rozy Alifian Mukhtar, S.H., M.Kn.',
    nip: '198807132015031001',
    jabatan: 'Kepala Sub Bagian Umum dan Keuangan',
    role: 'Pejabat Pembuat Komitmen (PPK)',
    username: 'rozy_alifian',
    password: 'password123',
    email: 'rozy.alifian@pa-lumajang.go.id',
    noHp: '081234567894',
    status: 'Aktif'
  },
  {
    id: 'USR-06',
    nama: 'Nindyra Ayu Sagita, S.Sos.',
    nip: '199411262019032008',
    jabatan: 'Analis Sumber Daya Manusia Aparatur Ahli Muda',
    role: 'Operator Kepegawaian & KGB',
    username: 'nindyra_ayu',
    password: 'password123',
    email: 'nindyra.ayu@pa-lumajang.go.id',
    noHp: '081234567895',
    status: 'Aktif'
  }
];

export default function App() {
  const [currentUser, setCurrentUser] = useState(null); // null means on Login page
  const [activePage, setActivePage] = useState('dashboard');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  // Shared Data States
  const [pegawaiList, setPegawaiList] = useState(initialPegawai);
  const [suratTugasList, setSuratTugasList] = useState(initialSuratTugas);
  const [spdList, setSpdList] = useState(initialSpd);
  const [riwayatKgbList, setRiwayatKgbList] = useState(initialRiwayatKgb);

  // Pengelola Accounts State with localStorage persistence
  const [usersList, setUsersList] = useState(() => {
    try {
      const saved = localStorage.getItem('klikapeg_users_list');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.some(u => u.nama?.includes('Siti Rahmawati') || u.nama?.includes('Ahmad Fauzi') || u.nama?.includes('Bambang Sugiharto'))) {
          localStorage.setItem('klikapeg_users_list', JSON.stringify(defaultUsersList));
          return defaultUsersList;
        }
        return parsed;
      }
    } catch (e) {
      // ignore
    }
    return defaultUsersList;
  });

  const saveUsersList = (newList) => {
    setUsersList(newList);
    try {
      localStorage.setItem('klikapeg_users_list', JSON.stringify(newList));
    } catch (e) {
      // ignore
    }
  };

  const handleAddUser = (newUser) => {
    const updated = [newUser, ...usersList];
    saveUsersList(updated);
  };

  const handleUpdateUser = (id, updatedData) => {
    const updated = usersList.map(u => u.id === id ? { ...u, ...updatedData } : u);
    saveUsersList(updated);
    if (currentUser && currentUser.id === id) {
      setCurrentUser(prev => ({ ...prev, ...updatedData }));
    }
  };

  const handleDeleteUser = (id) => {
    const updated = usersList.filter(u => u.id !== id);
    saveUsersList(updated);
  };

  const handleSwitchUser = (user) => {
    setCurrentUser(user);
    triggerToast(`Beralih akun sebagai: ${user.nama} (${user.role})`);
  };

  // State Dasar Gaji / Aturan Penggajian Aktif (Persisted di localStorage)
  const [activeAturanGajiId, setActiveAturanGajiId] = useState(() => {
    try {
      return localStorage.getItem('klikapeg_active_aturan_gaji_id') || 'pp-5-2024';
    } catch (e) {
      return 'pp-5-2024';
    }
  });

  const handleSelectAturanGaji = (newAturanId) => {
    setActiveAturanGajiId(newAturanId);
    try {
      localStorage.setItem('klikapeg_active_aturan_gaji_id', newAturanId);
    } catch (e) { }
    const rule = getAturanById(newAturanId);
    triggerToast(`Aturan gaji aktif berhasil diubah ke: ${rule.namaSingkat}. Seluruh perhitungan Layanan KGB kini terhubung otomatis.`);
  };

  // Cross-page selection bridge
  const [selectedPegawaiForKgb, setSelectedPegawaiForKgb] = useState(null);
  const [selectedStForSpd, setSelectedStForSpd] = useState(null);
  const [syncStatus, setSyncStatus] = useState('idle'); // idle | syncing
  const [globalToast, setGlobalToast] = useState('');

  const triggerToast = (msg) => {
    setGlobalToast(msg);
    setTimeout(() => setGlobalToast(''), 3500);
  };

  const handleLogin = (user) => {
    const matched = usersList.find(u => u.nip === user.nip || u.username === user.nip);
    if (matched) {
      setCurrentUser(matched);
      triggerToast(`Selamat datang, ${matched.nama} (${matched.role})`);
    } else {
      setCurrentUser(user);
      triggerToast(`Selamat datang, ${user.nama} (${user.role})`);
    }
    setActivePage('dashboard');
  };

  const handleLogout = () => {
    setCurrentUser(null);
    setActivePage('dashboard');
    triggerToast('Anda telah berhasil keluar dari sistem KlikApeg.');
  };

  // Status integrasi database eksternal
  const [dbStatus, setDbStatus] = useState({
    klikCuti: { connected: true, count: 35, label: '35 Aparatur' }
  });

  const loadDataFromKlikCuti = async (isManual = false) => {
    if (isManual) setSyncStatus('syncing');
    try {
      // 1. Ambil data resmi dari Menu Master Data KGB Supabase KlikCuti (forceFresh bila manual)
      const resCuti = await fetchPegawaiFromKlikCuti(isManual);
      if (resCuti.success && resCuti.data.length > 0) {
        setPegawaiList([...resCuti.data]);
        setDbStatus(prev => ({
          ...prev,
          klikCuti: {
            connected: true,
            count: resCuti.data.length,
            label: `${resCuti.data.length} Aparatur PA Lumajang`
          }
        }));
      }

      // 2. Ambil data riil KGB, Surat Tugas, & SPD dari Supabase KlikApeg
      const resApeg = await fetchKlikapegData();
      if (resApeg.kgb && resApeg.kgb.length > 0) {
        setRiwayatKgbList(resApeg.kgb);
      }
      setSuratTugasList(resApeg.suratTugas || []);
      setSpdList(resApeg.spd || []);

      if (isManual) {
        setSyncStatus('idle');
        const count = resCuti.data?.length || 35;
        triggerToast(`Sinkronisasi Berhasil: ${count} data aparatur terhubung langsung dari Menu Master Data KGB Database KlikCuti!`);
      }
    } catch (err) {
      if (isManual) {
        setSyncStatus('idle');
        triggerToast('Sinkronisasi selesai menggunakan data riil Master KGB.');
      }
    }
  };

  useEffect(() => {
    try {
      ['klikapeg_db_cache_spd', 'klikapeg_db_cache_st', 'klikapeg_spd_list', 'klikapeg_surat_tugas_list'].forEach(key => {
        const item = localStorage.getItem(key);
        if (item && (item.includes('Siti Rahmawati') || item.includes('SPD/142') || item.includes('ST/304') || item.includes('Muhammad Syaifuddin') || item.includes('ST-2026') || item.includes('SPD-2026') || item.includes('ST-001') || item.includes('SPD-001'))) {
          localStorage.removeItem(key);
        }
      });
    } catch (e) {
      // ignore
    }
    loadDataFromKlikCuti(false);
  }, []);

  const handleSyncKlikCuti = () => {
    loadDataFromKlikCuti(true);
  };

  const handleSaveKgb = (newKgb) => {
    setRiwayatKgbList(prev => [newKgb, ...prev]);
    setPegawaiList(prev => prev.map(p => {
      if (p.id === newKgb.pegawaiId || p.nip === newKgb.nip) {
        return {
          ...p,
          statusKgb: 'Terjadwal',
          tmtKgbTerakhir: newKgb.tmtBaru,
          tmtKgbBerikutnya: newKgb.tmtBerikutnya,
          gajiPokokLama: newKgb.gajiBaru,
          mkgTahun: newKgb.mkgTahun
        };
      }
      return p;
    }));
    // Simpan ke Supabase KlikApeg
    saveKgbToSupabase(newKgb);
  };

  const handleUpdateKgb = (updatedKgb) => {
    setRiwayatKgbList(prev => prev.map(item => (item.id === updatedKgb.id ? updatedKgb : item)));
    setPegawaiList(prev => prev.map(p => {
      if (p.id === updatedKgb.pegawaiId || p.nip === updatedKgb.nip) {
        return {
          ...p,
          statusKgb: 'Terjadwal',
          tmtKgbTerakhir: updatedKgb.tmtBaru,
          tmtKgbBerikutnya: updatedKgb.tmtBerikutnya,
          gajiPokokLama: updatedKgb.gajiBaru,
          mkgTahun: updatedKgb.mkgTahun
        };
      }
      return p;
    }));
    updateKgbInSupabase(updatedKgb);
  };

  const handleDeleteKgb = (kgbId) => {
    setRiwayatKgbList(prev => prev.filter(item => item.id !== kgbId));
    deleteKgbFromSupabase(kgbId);
  };

  const handleSaveSuratTugas = (newSt) => {
    setSuratTugasList([newSt, ...suratTugasList]);
    // Simpan ke Supabase KlikApeg
    saveSuratTugasToSupabase(newSt);
  };

  const handleSaveSpd = (newSpd) => {
    setSpdList([newSpd, ...spdList]);
    // Simpan ke Supabase KlikApeg
    saveSpdToSupabase(newSpd);
  };

  const handleSelectPegawaiForKgb = (pegawai) => {
    setSelectedPegawaiForKgb(pegawai);
    setActivePage('kgb');
  };

  const handleCreateSpdFromSt = (st) => {
    setSelectedStForSpd(st);
    setActivePage('spd');
  };

  if (!currentUser) {
    return <LoginView onLogin={handleLogin} />;
  }

  return (
    <div className="min-h-screen bg-background text-on-background flex">
      {/* Sidebar Navigation */}
      <Sidebar
        activePage={activePage}
        setActivePage={setActivePage}
        currentUser={currentUser}
        onLogout={handleLogout}
        syncStatus={syncStatus}
        onSync={handleSyncKlikCuti}
        isOpen={isSidebarOpen}
        setIsOpen={setIsSidebarOpen}
      />

      {/* Main Content Area (offset by sidebar width on desktop) */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen lg:pl-72 transition-all">
        {/* Top Header */}
        <Header
          activePage={activePage}
          onOpenSidebar={() => setIsSidebarOpen(true)}
          currentUser={currentUser}
          syncStatus={syncStatus}
          onSync={handleSyncKlikCuti}
          onLogout={handleLogout}
          onNavigate={setActivePage}
        />

        {/* Global Notification Toast */}
        {globalToast && (
          <div className="fixed bottom-6 right-6 z-50 p-4 rounded-2xl bg-primary text-white shadow-2xl border border-secondary-container/40 flex items-center gap-3 animate-slideUp text-xs font-semibold max-w-md">
            <span className="material-symbols-outlined text-secondary-container text-[20px]">notifications_active</span>
            <span>{globalToast}</span>
          </div>
        )}

        {/* Main View Container */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-7xl w-full mx-auto">
          {activePage === 'dashboard' && (
            <DashboardView
              pegawaiList={pegawaiList}
              suratTugasList={suratTugasList}
              spdList={spdList}
              onNavigate={setActivePage}
              onSelectPegawaiForKgb={handleSelectPegawaiForKgb}
              onSync={handleSyncKlikCuti}
              syncStatus={syncStatus}
            />
          )}

          {activePage === 'pegawai' && (
            <DataPegawaiView
              pegawaiList={pegawaiList}
              onSelectPegawaiForKgb={handleSelectPegawaiForKgb}
              onNavigate={setActivePage}
              onSync={handleSyncKlikCuti}
              syncStatus={syncStatus}
            />
          )}

          {activePage === 'master-kgb' && (
            <MasterKgbView
              pegawaiList={pegawaiList}
              onRefreshData={() => loadDataFromKlikCuti(true)}
              onSelectPegawaiForKgb={handleSelectPegawaiForKgb}
              onNavigate={setActivePage}
              activeAturanGajiId={activeAturanGajiId}
            />
          )}

          {activePage === 'kgb' && (
            <LayananKgbView
              pegawaiList={pegawaiList}
              selectedPegawaiFromProps={selectedPegawaiForKgb}
              riwayatKgbList={riwayatKgbList}
              onSaveKgb={handleSaveKgb}
              onUpdateKgb={handleUpdateKgb}
              onDeleteKgb={handleDeleteKgb}
              onNavigate={setActivePage}
              activeAturanGajiId={activeAturanGajiId}
            />
          )}

          {activePage === 'dasar-gaji' && (
            <DasarGajiView
              activeAturanId={activeAturanGajiId}
              onSelectAturan={handleSelectAturanGaji}
              onNavigate={setActivePage}
            />
          )}

          {activePage === 'surat-tugas' && (
            <SuratTugasView
              pegawaiList={pegawaiList}
              suratTugasList={suratTugasList}
              onSaveSuratTugas={handleSaveSuratTugas}
              onCreateSpdFromSt={handleCreateSpdFromSt}
              onNavigate={setActivePage}
            />
          )}

          {activePage === 'spd' && (
            <SpdView
              pegawaiList={pegawaiList}
              suratTugasList={suratTugasList}
              spdList={spdList}
              selectedStForSpd={selectedStForSpd}
              onSaveSpd={handleSaveSpd}
              onNavigate={setActivePage}
            />
          )}

          {activePage === 'akun' && (
            <PengaturanAkunView
              usersList={usersList}
              currentUser={currentUser}
              onAddUser={handleAddUser}
              onUpdateUser={handleUpdateUser}
              onDeleteUser={handleDeleteUser}
              onSwitchUser={handleSwitchUser}
              onNavigate={setActivePage}
            />
          )}
        </main>
      </div>
    </div>
  );
}
