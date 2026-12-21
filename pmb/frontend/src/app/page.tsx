'use client';

import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from 'react';
import {
  IconCalendar,
  IconClose,
  IconDashboard,
  IconFileCheck,
  IconMenu,
  IconPlus,
  IconPrinter,
  IconSearch,
  IconShield,
  IconUserCheck,
} from './components/PmbIcons';

const PMB_API = process.env.NEXT_PUBLIC_PMB_API_URL ?? 'http://localhost:4004';

type NavTab = 'overview' | 'applicants' | 'verification' | 'waves';
type AdmissionPath = 'SNBP' | 'SNBT' | 'MANDIRI' | 'RPL' | 'PINDAHAN';
type SelectionStatus =
  | 'PENDAFTAR'
  | 'LULUS_SELEKSI'
  | 'MENUNGGU_DAFTAR_ULANG'
  | 'TERDAFTAR_NIM'
  | 'TIDAK_LULUS';
type DocumentType = 'KTP' | 'KK' | 'IJAZAH_SKL' | 'RAPOR' | 'PAS_FOTO' | 'PORTOFOLIO_RPL';
type VerificationStatus = 'MENUNGGU' | 'VALID' | 'DITOLAK';

interface AdmissionWave {
  id: string;
  code: string;
  name: string;
  academicSemesterCode: string;
  registrationFee: number;
  reregistrationFee: number;
  openAtIso: string;
  closeAtIso: string;
  isActive: boolean;
}

interface ApplicantDoc {
  id: string;
  docType: DocumentType;
  objectStorageKey?: string;
  verificationStatus: VerificationStatus;
  uploadedAtIso?: string;
}

interface Applicant {
  registrationNo: string;
  waveCode: string;
  academicSemesterCode?: string;
  admissionPath: AdmissionPath;
  targetProdiCode: string;
  targetProdiName: string;
  fullName: string;
  email?: string;
  nik: string;
  nisn?: string;
  motherMaidenName: string;
  selectionStatus: SelectionStatus;
  formInvoiceNumber: string | null;
  formFeePaid: boolean;
  reregistrationInvoiceNumber: string | null;
  reregistrationFeePaid: boolean;
  assignedNim: string | null;
  documents: ApplicantDoc[];
}

interface SsoUserProfile {
  sub: string;
  username: string;
  name: string;
  roles: string[];
}

const STATUS_META: Record<SelectionStatus, { label: string; badgeClass: string }> = {
  PENDAFTAR: { label: 'Pendaftar Baru', badgeClass: 'badge-neutral' },
  LULUS_SELEKSI: { label: 'Lulus Seleksi', badgeClass: 'badge-info' },
  MENUNGGU_DAFTAR_ULANG: { label: 'Menunggu Daftar Ulang', badgeClass: 'badge-warning' },
  TERDAFTAR_NIM: { label: 'Terdaftar NIM SIAKAD', badgeClass: 'badge-success' },
  TIDAK_LULUS: { label: 'Tidak Lulus', badgeClass: 'badge-danger' },
};

const DOC_TYPES: Array<{ code: DocumentType; label: string }> = [
  { code: 'IJAZAH_SKL', label: 'Ijazah / SKL' },
  { code: 'KTP', label: 'KTP / Identitas' },
  { code: 'KK', label: 'Kartu Keluarga' },
  { code: 'RAPOR', label: 'Rapor / Transkrip' },
  { code: 'PAS_FOTO', label: 'Pas Foto Resmi' },
  { code: 'PORTOFOLIO_RPL', label: 'Portofolio RPL' },
];

const NAV_ITEMS: Array<{ id: NavTab; label: string; desc: string }> = [
  { id: 'overview', label: 'Ringkasan PMB', desc: 'Statistik pendaftar, jalur masuk, kelulusan, dan konversi NIM' },
  { id: 'applicants', label: 'Pendaftar & Seleksi', desc: 'Direktori calon mahasiswa, seleksi, tagihan daftar ulang, & NIM SIAKAD' },
  { id: 'verification', label: 'Verifikasi Berkas', desc: 'Unggah ke MinIO S3 dan validasi dokumen syarat pendaftaran' },
  { id: 'waves', label: 'Gelombang & Tarif', desc: 'Jadwal gelombang PMB, tarif formulir, dan biaya daftar ulang' },
];

export default function PmbPortalPage() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [applicants, setApplicants] = useState<Applicant[]>([]);
  const [waves, setWaves] = useState<AdmissionWave[]>([]);
  const [dbMode, setDbMode] = useState('memeriksa...');
  const [minioEnabled, setMinioEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  // SSO Keycloak
  const [ssoToken, setSsoToken] = useState<string | null>(null);
  const [ssoUser, setSsoUser] = useState<SsoUserProfile | null>(null);
  const [ssoModalOpen, setSsoModalOpen] = useState(false);
  const [ssoUsername, setSsoUsername] = useState('pmb.panitia');
  const [ssoPassword, setSsoPassword] = useState('kampus123');

  // Filter & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [filterPath, setFilterPath] = useState<'ALL' | AdmissionPath>('ALL');
  const [filterStatus, setFilterStatus] = useState<'ALL' | SelectionStatus>('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  // Slide-over detail
  const [selectedRegNo, setSelectedRegNo] = useState<string | null>(null);
  const [uploadDocType, setUploadDocType] = useState<DocumentType>('IJAZAH_SKL');
  const [uploadVerifyStatus, setUploadVerifyStatus] = useState<VerificationStatus>('VALID');
  const [uploadFileBase64, setUploadFileBase64] = useState<string | undefined>(undefined);
  const [uploadFileContentType, setUploadFileContentType] = useState<string | undefined>(undefined);
  const [uploadFileName, setUploadFileName] = useState<string>('');

  // Modal Pendaftaran Camaba
  const [registerModalOpen, setRegisterModalOpen] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [nik, setNik] = useState('');
  const [nisn, setNisn] = useState('');
  const [motherMaidenName, setMotherMaidenName] = useState('');
  const [admissionPath, setAdmissionPath] = useState<AdmissionPath>('MANDIRI');
  const [prodi, setProdi] = useState('55201|Teknik Informatika');
  const [waveCode, setWaveCode] = useState('');

  // Form gelombang baru
  const [newWaveCode, setNewWaveCode] = useState('');
  const [newWaveName, setNewWaveName] = useState('');
  const [newWaveSemester, setNewWaveSemester] = useState('20261');
  const [newWaveRegFee, setNewWaveRegFee] = useState('250000');
  const [newWaveReregFee, setNewWaveReregFee] = useState('4500000');

  function showToast(kind: 'success' | 'error', text: string) {
    setToast({ kind, text });
  }

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  function authHeaders(overrideToken?: string | null): Record<string, string> {
    const tok = overrideToken !== undefined ? overrideToken : ssoToken;
    return tok ? { Authorization: `Bearer ${tok}` } : {};
  }

  async function loadAll(overrideToken?: string | null) {
    setLoading(true);
    try {
      const headers = authHeaders(overrideToken);
      const [healthRes, appRes, waveRes] = await Promise.all([
        fetch(`${PMB_API}/api/v1/health`),
        fetch(`${PMB_API}/api/v1/pmb/applicants`, { headers }),
        fetch(`${PMB_API}/api/v1/pmb/waves`, { headers }),
      ]);
      if (healthRes.ok) {
        const h = await healthRes.json();
        setDbMode(h.databaseMode ?? 'postgresql');
        setMinioEnabled(Boolean(h.minioEnabled));
      }
      if (appRes.ok) {
        setApplicants(await appRes.json());
      } else if (appRes.status === 401) {
        showToast('error', 'Login SSO Keycloak diperlukan untuk memuat data pendaftar PMB.');
      }
      if (waveRes.ok) {
        const wList: AdmissionWave[] = await waveRes.json();
        setWaves(wList);
        if (wList.length > 0 && !waveCode) setWaveCode(wList[0].code);
      }
    } catch {
      setDbMode('offline');
      showToast('error', `Gagal terhubung ke REST API PMB (${PMB_API}).`);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const savedTok =
      typeof window !== 'undefined' ? window.localStorage.getItem('pmb_sso_token') : null;
    if (savedTok) {
      setSsoToken(savedTok);
      fetch(`${PMB_API}/api/v1/auth/me`, {
        headers: { Authorization: `Bearer ${savedTok}` },
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((u) => {
          if (u) {
            setSsoUser(u);
            void loadAll(savedTok);
          } else {
            window.localStorage.removeItem('pmb_sso_token');
            setSsoToken(null);
            void loadAll(null);
          }
        })
        .catch(() => void loadAll(null));
    } else {
      void loadAll(null);
    }
  }, []);

  const selectedApplicant = useMemo(
    () => applicants.find((a) => a.registrationNo === selectedRegNo) ?? null,
    [applicants, selectedRegNo],
  );

  const filteredApplicants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return applicants.filter((app) => {
      if (filterPath !== 'ALL' && app.admissionPath !== filterPath) return false;
      if (filterStatus !== 'ALL' && app.selectionStatus !== filterStatus) return false;
      if (!q) return true;
      return (
        app.registrationNo.toLowerCase().includes(q) ||
        app.fullName.toLowerCase().includes(q) ||
        app.nik.toLowerCase().includes(q) ||
        app.targetProdiName.toLowerCase().includes(q) ||
        (app.assignedNim ?? '').toLowerCase().includes(q)
      );
    });
  }, [applicants, searchQuery, filterPath, filterStatus]);

  const totalPages = Math.max(1, Math.ceil(filteredApplicants.length / pageSize));
  const paginatedApplicants = useMemo(
    () => filteredApplicants.slice((page - 1) * pageSize, page * pageSize),
    [filteredApplicants, page],
  );

  const stats = useMemo(() => {
    const total = applicants.length;
    const passed = applicants.filter(
      (a) =>
        a.selectionStatus === 'LULUS_SELEKSI' ||
        a.selectionStatus === 'MENUNGGU_DAFTAR_ULANG' ||
        a.selectionStatus === 'TERDAFTAR_NIM',
    ).length;
    const enrolledNim = applicants.filter((a) => a.selectionStatus === 'TERDAFTAR_NIM').length;
    const validDocsTotal = applicants.filter((a) =>
      a.documents.some((d) => d.verificationStatus === 'VALID'),
    ).length;

    const byPath = (['SNBP', 'SNBT', 'MANDIRI', 'RPL', 'PINDAHAN'] as AdmissionPath[]).map((p) => ({
      path: p,
      count: applicants.filter((a) => a.admissionPath === p).length,
    }));

    const prodiMap = new Map<string, number>();
    for (const a of applicants) {
      const key = `${a.targetProdiCode} — ${a.targetProdiName}`;
      prodiMap.set(key, (prodiMap.get(key) ?? 0) + 1);
    }

    return {
      total,
      passed,
      enrolledNim,
      validDocsTotal,
      byPath,
      prodiBreakdown: Array.from(prodiMap.entries()),
    };
  }, [applicants]);

  async function handleSsoLogin(e: FormEvent) {
    e.preventDefault();
    const res = await fetch(`${PMB_API}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: ssoUsername, password: ssoPassword }),
    });
    const data = await res.json();
    if (res.ok) {
      setSsoToken(data.accessToken);
      setSsoUser(data.user);
      window.localStorage.setItem('pmb_sso_token', data.accessToken);
      setSsoModalOpen(false);
      showToast('success', `Login SSO berhasil sebagai ${data.user.name} (${data.user.roles.join(', ')}).`);
      await loadAll(data.accessToken);
    } else {
      showToast('error', data.message ?? 'Login SSO gagal, periksa kredensial Keycloak.');
    }
  }

  async function handleSsoLogout() {
    await fetch(`${PMB_API}/api/v1/auth/logout`, { method: 'POST' });
    window.localStorage.removeItem('pmb_sso_token');
    setSsoToken(null);
    setSsoUser(null);
    showToast('success', 'Sesi SSO Keycloak ditutup.');
  }

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    const [targetProdiCode, targetProdiName] = prodi.split('|');
    const res = await fetch(`${PMB_API}/api/v1/pmb/applicants`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({
        waveCode: waveCode || undefined,
        admissionPath,
        targetProdiCode,
        targetProdiName,
        nik: nik.trim(),
        nisn: nisn.trim() || undefined,
        fullName: fullName.trim(),
        email: email.trim(),
        motherMaidenName: motherMaidenName.trim(),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast('error', data.message ?? 'Pendaftaran gagal, periksa isian NIK 16 digit.');
      return;
    }

    setRegisterModalOpen(false);
    setFullName('');
    setEmail('');
    setNik('');
    setNisn('');
    setMotherMaidenName('');
    setSelectedRegNo(data.applicant.registrationNo);
    showToast(
      'success',
      `Pendaftar ${data.applicant.registrationNo} tersimpan${
        data.financeInvoice?.synced
          ? ` & tagihan ${data.financeInvoice.invoiceNumber} dibuat di Keuangan.`
          : '.'
      }`,
    );
    await loadAll();
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) {
      setUploadFileBase64(undefined);
      setUploadFileContentType(undefined);
      setUploadFileName('');
      return;
    }
    setUploadFileName(file.name);
    setUploadFileContentType(file.type || 'application/octet-stream');
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      setUploadFileBase64(base64);
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmitDocument(
    registrationNo: string,
    docType: DocumentType,
    verificationStatus: VerificationStatus,
    useUploadedBytes = false,
  ) {
    const res = await fetch(`${PMB_API}/api/v1/pmb/applicants/${registrationNo}/documents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({
        docType,
        verificationStatus,
        contentBase64: useUploadedBytes ? uploadFileBase64 : undefined,
        contentType: useUploadedBytes ? uploadFileContentType : undefined,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      if (useUploadedBytes) {
        setUploadFileBase64(undefined);
        setUploadFileName('');
      }
      showToast(
        'success',
        `Berkas ${docType} (${registrationNo}) ditandai ${verificationStatus}${
          data.storedInMinio ? ' & tersimpan di MinIO S3.' : '.'
        }`,
      );
      await loadAll();
    } else {
      showToast('error', data.message ?? 'Gagal memverifikasi dokumen.');
    }
  }

  async function handleSelection(registrationNo: string, decision: 'LULUS_SELEKSI' | 'TIDAK_LULUS') {
    const res = await fetch(`${PMB_API}/api/v1/pmb/applicants/${registrationNo}/selection`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ decision }),
    });
    const data = await res.json();
    if (res.ok) {
      showToast(
        'success',
        decision === 'LULUS_SELEKSI'
          ? `${registrationNo} dinyatakan LULUS. Tagihan daftar ulang ${data.applicant?.reregistrationInvoiceNumber ?? ''} dibuat di Keuangan.`
          : `${registrationNo} ditandai TIDAK LULUS.`,
      );
      await loadAll();
    } else {
      showToast('error', data.message ?? 'Gagal memproses hasil seleksi.');
    }
  }

  async function handleFinalizeNim(registrationNo: string) {
    const res = await fetch(`${PMB_API}/api/v1/pmb/applicants/${registrationNo}/finalize-nim`, {
      method: 'POST',
      headers: authHeaders(),
    });
    const data = await res.json();
    if (res.ok) {
      showToast('success', `NIM ${data.siakadResult.nim} resmi diterbitkan oleh SIAKAD.`);
      await loadAll();
    } else {
      showToast('error', data.message ?? 'Finalisasi NIM ditolak (cek lunas daftar ulang & berkas valid).');
    }
  }

  async function handleCreateWave(e: FormEvent) {
    e.preventDefault();
    const res = await fetch(`${PMB_API}/api/v1/pmb/waves`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({
        code: newWaveCode.trim().toUpperCase(),
        name: newWaveName.trim(),
        academicSemesterCode: newWaveSemester.trim(),
        registrationFee: Number(newWaveRegFee),
        reregistrationFee: Number(newWaveReregFee),
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setNewWaveCode('');
      setNewWaveName('');
      showToast('success', `Gelombang ${data.code} berhasil ditambahkan.`);
      await loadAll();
    } else {
      showToast('error', data.message ?? 'Gagal menambahkan gelombang PMB.');
    }
  }

  const currentNav = NAV_ITEMS.find((n) => n.id === activeTab)!;

  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-mark">PMB</div>
          <div>
            <div className="brand-title">PMB Kampus</div>
            <div className="brand-sub">Admisi, Berkas & Konversi NIM</div>
          </div>
        </div>

        <div className="nav-section-label">Menu Penerimaan</div>
        <nav className="nav-list">
          {NAV_ITEMS.map((item) => {
            const Icon =
              item.id === 'overview'
                ? IconDashboard
                : item.id === 'applicants'
                  ? IconUserCheck
                  : item.id === 'verification'
                    ? IconFileCheck
                    : IconCalendar;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${activeTab === item.id ? 'active' : ''}`}
                onClick={() => {
                  setActiveTab(item.id);
                  setSidebarOpen(false);
                }}
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="nav-section-label" style={{ paddingLeft: 2 }}>
            Portal Ekosistem
          </div>
          <a className="eco-link" href="http://localhost:3100">
            <span>Portal SIAKAD</span>
            <span>:3100</span>
          </a>
          <a className="eco-link" href="http://localhost:3101">
            <span>SIMPEG Pegawai</span>
            <span>:3101</span>
          </a>
          <a className="eco-link" href="http://localhost:3102">
            <span>BAUK Keuangan</span>
            <span>:3102</span>
          </a>
        </div>
      </aside>

      <div className={`main-area ${selectedApplicant ? 'no-print' : ''}`}>
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="btn btn-secondary btn-sm mobile-menu-btn"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label="Toggle Menu"
            >
              <IconMenu />
            </button>
            <div>
              <h1 className="page-title">{currentNav.label}</h1>
              <p className="page-desc">{currentNav.desc}</p>
            </div>
          </div>

          <div className="topbar-right">
            <span className={`badge ${dbMode === 'postgresql' ? 'badge-success' : 'badge-warning'}`}>
              {dbMode === 'postgresql'
                ? `PostgreSQL · ${minioEnabled ? 'MinIO S3 Aktif' : 'Storage Lokal'}`
                : `Mode: ${dbMode}`}
            </span>

            {ssoUser ? (
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleSsoLogout}>
                <IconShield size={15} />
                <span>
                  {ssoUser.name} ({ssoUser.roles[0] ?? 'PMB'}) · Keluar
                </span>
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setSsoModalOpen(true)}
              >
                <IconShield size={15} />
                <span>Masuk SSO</span>
              </button>
            )}

            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setRegisterModalOpen(true)}
            >
              <IconPlus size={15} />
              <span>Daftar Camaba</span>
            </button>
          </div>
        </header>

        <main className="content">
          {loading && applicants.length === 0 ? (
            <div className="card">Memuat data gelombang dan calon mahasiswa baru...</div>
          ) : null}

          {activeTab === 'overview' && (
            <>
              <section className="kpi-grid">
                <div className="kpi-card">
                  <div className="kpi-label">Total Pendaftar PMB</div>
                  <div className="kpi-value">{stats.total}</div>
                  <div className="kpi-sub">Gelombang aktif: {waves.filter((w) => w.isActive).length}</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Berkas Terverifikasi Valid</div>
                  <div className="kpi-value">{stats.validDocsTotal}</div>
                  <div className="kpi-sub">Tersimpan dengan integrasi MinIO S3</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Lulus Seleksi</div>
                  <div className="kpi-value">{stats.passed}</div>
                  <div className="kpi-sub">Menunggu atau selesai daftar ulang</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Resmi Jadi Mahasiswa (NIM)</div>
                  <div className="kpi-value">{stats.enrolledNim}</div>
                  <div className="kpi-sub">Sudah disinkronkan ke SIAKAD</div>
                </div>
              </section>

              <section className="grid-2">
                <div className="card">
                  <div className="card-header">
                    <h2 className="card-title">Sebaran Jalur Masuk</h2>
                    <span className="badge badge-neutral">Standar SNBP / SNBT / Mandiri</span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    {stats.byPath.map((item) => {
                      const pct = stats.total > 0 ? Math.round((item.count / stats.total) * 100) : 0;
                      return (
                        <div key={item.path}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                            <span style={{ fontWeight: 600 }}>{item.path}</span>
                            <span style={{ color: 'var(--text-muted)' }}>
                              {item.count} pendaftar ({pct}%)
                            </span>
                          </div>
                          <div className="progress-track">
                            <div className="progress-fill" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="card">
                  <div className="card-header">
                    <h2 className="card-title">Pendaftar Terbaru</h2>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setActiveTab('applicants')}
                    >
                      Lihat Direktori
                    </button>
                  </div>
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>No. Daftar & Nama</th>
                          <th>Prodi</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {applicants.slice(0, 5).map((app) => {
                          const meta = STATUS_META[app.selectionStatus] ?? STATUS_META.PENDAFTAR;
                          return (
                            <tr
                              key={app.registrationNo}
                              style={{ cursor: 'pointer' }}
                              onClick={() => setSelectedRegNo(app.registrationNo)}
                            >
                              <td>
                                <div style={{ fontWeight: 600 }}>{app.fullName}</div>
                                <div style={{ fontSize: 11.5, color: 'var(--text-soft)' }}>
                                  {app.registrationNo} · {app.admissionPath}
                                </div>
                              </td>
                              <td>
                                <div>{app.targetProdiName}</div>
                                <div style={{ fontSize: 11.5, color: 'var(--text-soft)' }}>
                                  {app.assignedNim ? `NIM: ${app.assignedNim}` : 'Belum NIM'}
                                </div>
                              </td>
                              <td>
                                <span className={`badge ${meta.badgeClass}`}>{meta.label}</span>
                              </td>
                            </tr>
                          );
                        })}
                        {applicants.length === 0 && (
                          <tr>
                            <td colSpan={3} style={{ textAlign: 'center', color: 'var(--text-soft)' }}>
                              Belum ada pendaftar baru. Klik Daftar Camaba untuk memulai.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>
            </>
          )}

          {activeTab === 'applicants' && (
            <section className="card">
              <div className="toolbar">
                <div className="search-box">
                  <IconSearch />
                  <input
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Cari no. pendaftaran, nama, NIK, prodi, atau NIM..."
                  />
                </div>

                <div className="filter-group">
                  <select
                    className="select"
                    value={filterPath}
                    onChange={(e) => {
                      setFilterPath(e.target.value as 'ALL' | AdmissionPath);
                      setPage(1);
                    }}
                  >
                    <option value="ALL">Semua Jalur</option>
                    <option value="SNBP">SNBP</option>
                    <option value="SNBT">SNBT</option>
                    <option value="MANDIRI">Mandiri</option>
                    <option value="RPL">RPL</option>
                    <option value="PINDAHAN">Pindahan</option>
                  </select>

                  <select
                    className="select"
                    value={filterStatus}
                    onChange={(e) => {
                      setFilterStatus(e.target.value as 'ALL' | SelectionStatus);
                      setPage(1);
                    }}
                  >
                    <option value="ALL">Semua Status</option>
                    {Object.entries(STATUS_META).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>No. Pendaftaran & Camaba</th>
                      <th>Jalur & Prodi Tujuan</th>
                      <th>Berkas Valid</th>
                      <th>Tagihan Keuangan</th>
                      <th>Status & NIM</th>
                      <th>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedApplicants.map((app) => {
                      const meta = STATUS_META[app.selectionStatus] ?? STATUS_META.PENDAFTAR;
                      const validCount = app.documents.filter((d) => d.verificationStatus === 'VALID').length;
                      return (
                        <tr key={app.registrationNo}>
                          <td>
                            <div style={{ fontWeight: 600 }}>{app.fullName}</div>
                            <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>
                              {app.registrationNo} · NIK {app.nik}
                            </div>
                          </td>
                          <td>
                            <span className="badge badge-neutral">{app.admissionPath}</span>
                            <div style={{ fontSize: 12.5, marginTop: 4 }}>
                              {app.targetProdiCode} — {app.targetProdiName}
                            </div>
                          </td>
                          <td>
                            <span className={`badge ${validCount > 0 ? 'badge-success' : 'badge-warning'}`}>
                              {validCount} berkas valid
                            </span>
                          </td>
                          <td style={{ fontSize: 12.5 }}>
                            <div>
                              Formulir:{' '}
                              <strong>{app.formFeePaid ? 'Lunas' : 'Belum'}</strong>
                            </div>
                            <div>
                              Daftar Ulang:{' '}
                              <strong>{app.reregistrationFeePaid ? 'Lunas' : 'Belum'}</strong>
                            </div>
                          </td>
                          <td>
                            <span className={`badge ${meta.badgeClass}`}>{meta.label}</span>
                            {app.assignedNim && (
                              <div style={{ fontSize: 12, fontWeight: 700, marginTop: 4 }}>
                                NIM: {app.assignedNim}
                              </div>
                            )}
                          </td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => setSelectedRegNo(app.registrationNo)}
                            >
                              Kelola & Detail
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                    {paginatedApplicants.length === 0 && (
                      <tr>
                        <td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-soft)' }}>
                          Tidak ada pendaftar sesuai filter.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginTop: 14,
                  fontSize: 13,
                  color: 'var(--text-muted)',
                }}
              >
                <span>
                  Menampilkan {paginatedApplicants.length} dari {filteredApplicants.length} pendaftar
                </span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Sebelumnya
                  </button>
                  <span style={{ alignSelf: 'center' }}>
                    Hal {page} / {totalPages}
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    Berikutnya
                  </button>
                </div>
              </div>
            </section>
          )}

          {activeTab === 'verification' && (
            <section className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Antrean Verifikasi Berkas Calon Mahasiswa</h2>
                  <p className="page-desc">
                    Verifikasi Ijazah/SKL atau buka detail pendaftar untuk mengunggah dokumen nyata ke MinIO S3.
                  </p>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {applicants.map((app) => (
                  <div key={app.registrationNo} className="doc-card">
                    <div>
                      <div style={{ fontWeight: 700 }}>
                        {app.registrationNo} — {app.fullName}
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--text-soft)', marginTop: 2 }}>
                        Ibu Kandung: {app.motherMaidenName} · Prodi: {app.targetProdiName}
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                        {app.documents.length === 0 ? (
                          <span className="badge badge-warning">Belum ada berkas terverifikasi</span>
                        ) : (
                          app.documents.map((d) => (
                            <span
                              key={d.id}
                              className={`badge ${
                                d.verificationStatus === 'VALID'
                                  ? 'badge-success'
                                  : d.verificationStatus === 'DITOLAK'
                                    ? 'badge-danger'
                                    : 'badge-warning'
                              }`}
                            >
                              {d.docType}: {d.verificationStatus}
                            </span>
                          ))
                        )}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => void handleSubmitDocument(app.registrationNo, 'IJAZAH_SKL', 'VALID')}
                      >
                        Sahkan IJAZAH_SKL
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setSelectedRegNo(app.registrationNo)}
                      >
                        Unggah / Detail
                      </button>
                    </div>
                  </div>
                ))}
                {applicants.length === 0 && (
                  <div style={{ color: 'var(--text-soft)' }}>Belum ada pendaftar untuk diverifikasi.</div>
                )}
              </div>
            </section>
          )}

          {activeTab === 'waves' && (
            <section className="grid-2">
              <div className="card">
                <div className="card-header">
                  <h2 className="card-title">Daftar Gelombang PMB Aktif</h2>
                  <span className="badge badge-neutral">{waves.length} gelombang</span>
                </div>
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Kode & Nama</th>
                        <th>Semester</th>
                        <th>Biaya Formulir</th>
                        <th>Daftar Ulang</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {waves.map((w) => (
                        <tr key={w.id}>
                          <td>
                            <div style={{ fontWeight: 600 }}>{w.name}</div>
                            <code style={{ fontSize: 12 }}>{w.code}</code>
                          </td>
                          <td>{w.academicSemesterCode}</td>
                          <td>Rp {w.registrationFee.toLocaleString('id-ID')}</td>
                          <td>Rp {w.reregistrationFee.toLocaleString('id-ID')}</td>
                          <td>
                            <span className={`badge ${w.isActive ? 'badge-success' : 'badge-neutral'}`}>
                              {w.isActive ? 'Aktif' : 'Tutup'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="card">
                <div className="card-header">
                  <h2 className="card-title">Buat Gelombang Pendaftaran Baru</h2>
                </div>
                <form onSubmit={handleCreateWave} className="form-grid">
                  <div className="field">
                    <label>Kode Gelombang</label>
                    <input
                      className="input"
                      required
                      value={newWaveCode}
                      onChange={(e) => setNewWaveCode(e.target.value)}
                      placeholder="GEL-2026-2"
                    />
                  </div>
                  <div className="field">
                    <label>Semester Akademik</label>
                    <input
                      className="input"
                      required
                      value={newWaveSemester}
                      onChange={(e) => setNewWaveSemester(e.target.value)}
                    />
                  </div>
                  <div className="field full">
                    <label>Nama Gelombang</label>
                    <input
                      className="input"
                      required
                      value={newWaveName}
                      onChange={(e) => setNewWaveName(e.target.value)}
                      placeholder="Gelombang 2 Jalur Mandiri 2026"
                    />
                  </div>
                  <div className="field">
                    <label>Biaya Formulir (Rp)</label>
                    <input
                      type="number"
                      min={0}
                      className="input"
                      required
                      value={newWaveRegFee}
                      onChange={(e) => setNewWaveRegFee(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>Biaya Daftar Ulang (Rp)</label>
                    <input
                      type="number"
                      min={0}
                      className="input"
                      required
                      value={newWaveReregFee}
                      onChange={(e) => setNewWaveReregFee(e.target.value)}
                    />
                  </div>
                  <div className="field full">
                    <button type="submit" className="btn btn-primary">
                      Simpan Gelombang Baru
                    </button>
                  </div>
                </form>
              </div>
            </section>
          )}
        </main>
      </div>

      {/* Slide-Over Detail Camaba */}
      {selectedApplicant && (
        <div className="overlay" onClick={() => setSelectedRegNo(null)}>
          <div className="drawer" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head no-print">
              <div>
                <h2 style={{ margin: 0, fontSize: 17 }}>{selectedApplicant.fullName}</h2>
                <p className="page-desc">
                  {selectedApplicant.registrationNo} · {selectedApplicant.admissionPath} ·{' '}
                  {selectedApplicant.targetProdiName}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm no-print"
                onClick={() => setSelectedRegNo(null)}
              >
                <IconClose size={16} />
              </button>
            </div>

            <div className="drawer-body">
              <div className="card" style={{ padding: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <strong>Biodata & Status Pembayaran (Standar PDDikti)</strong>
                  <span
                    className={`badge ${
                      (STATUS_META[selectedApplicant.selectionStatus] ?? STATUS_META.PENDAFTAR).badgeClass
                    }`}
                  >
                    {(STATUS_META[selectedApplicant.selectionStatus] ?? STATUS_META.PENDAFTAR).label}
                  </span>
                </div>
                <div style={{ fontSize: 13, display: 'grid', gap: 4 }}>
                  <div>
                    NIK: <code>{selectedApplicant.nik}</code> {selectedApplicant.nisn ? `· NISN: ${selectedApplicant.nisn}` : ''}
                  </div>
                  <div>
                    Nama Ibu Kandung: <strong>{selectedApplicant.motherMaidenName}</strong>
                  </div>
                  <div>
                    Tagihan Formulir: <code>{selectedApplicant.formInvoiceNumber ?? '-'}</code> (
                    <strong>{selectedApplicant.formFeePaid ? 'LUNAS' : 'BELUM LUNAS'}</strong>)
                  </div>
                  <div>
                    Tagihan Daftar Ulang: <code>{selectedApplicant.reregistrationInvoiceNumber ?? '-'}</code> (
                    <strong>{selectedApplicant.reregistrationFeePaid ? 'LUNAS' : 'BELUM LUNAS'}</strong>)
                  </div>
                  {selectedApplicant.assignedNim && (
                    <div style={{ color: 'var(--success)', fontWeight: 700, marginTop: 4 }}>
                      NIM SIAKAD Resmi: {selectedApplicant.assignedNim}
                    </div>
                  )}
                </div>
              </div>

              <div className="card no-print" style={{ padding: 14 }}>
                <strong style={{ display: 'block', marginBottom: 10 }}>
                  1. Unggah & Verifikasi Berkas (MinIO S3)
                </strong>
                <div className="form-grid" style={{ marginBottom: 10 }}>
                  <div className="field">
                    <label>Jenis Dokumen</label>
                    <select
                      className="select"
                      value={uploadDocType}
                      onChange={(e) => setUploadDocType(e.target.value as DocumentType)}
                    >
                      {DOC_TYPES.map((d) => (
                        <option key={d.code} value={d.code}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Status Verifikasi</label>
                    <select
                      className="select"
                      value={uploadVerifyStatus}
                      onChange={(e) => setUploadVerifyStatus(e.target.value as VerificationStatus)}
                    >
                      <option value="VALID">VALID</option>
                      <option value="MENUNGGU">MENUNGGU</option>
                      <option value="DITOLAK">DITOLAK</option>
                    </select>
                  </div>
                  <div className="field full">
                    <label>Pilih File (opsional untuk unggah byte ke MinIO)</label>
                    <input type="file" className="input" onChange={handleFileChange} />
                    {uploadFileName && (
                      <small style={{ color: 'var(--text-soft)' }}>Siap diunggah: {uploadFileName}</small>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    void handleSubmitDocument(
                      selectedApplicant.registrationNo,
                      uploadDocType,
                      uploadVerifyStatus,
                      Boolean(uploadFileBase64),
                    )
                  }
                >
                  Simpan Verifikasi Berkas
                </button>

                {selectedApplicant.documents.length > 0 && (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
                    {selectedApplicant.documents.map((d) => (
                      <span
                        key={d.id}
                        className={`badge ${
                          d.verificationStatus === 'VALID' ? 'badge-success' : 'badge-warning'
                        }`}
                      >
                        {d.docType}: {d.verificationStatus}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="card no-print" style={{ padding: 14 }}>
                <strong style={{ display: 'block', marginBottom: 10 }}>
                  2. Keputusan Seleksi & Penerbitan NIM SIAKAD
                </strong>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() =>
                      void handleSelection(selectedApplicant.registrationNo, 'LULUS_SELEKSI')
                    }
                  >
                    Luluskan & Buat Tagihan Daftar Ulang
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger-outline btn-sm"
                    onClick={() =>
                      void handleSelection(selectedApplicant.registrationNo, 'TIDAK_LULUS')
                    }
                  >
                    Tandai Tidak Lulus
                  </button>
                  <button
                    type="button"
                    className="btn btn-success btn-sm"
                    onClick={() => void handleFinalizeNim(selectedApplicant.registrationNo)}
                  >
                    Finalisasi & Terbitkan NIM di SIAKAD
                  </button>
                </div>
              </div>

              <div className="no-print" style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => window.print()}>
                  <IconPrinter size={16} />
                  <span>Cetak Kartu Pendaftaran / Kelulusan</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Daftar Camaba Baru */}
      {registerModalOpen && (
        <div className="overlay-center" onClick={() => setRegisterModalOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="card-header">
              <h2 className="card-title">Pendaftaran Calon Mahasiswa Baru (Standar PDDikti)</h2>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setRegisterModalOpen(false)}
              >
                <IconClose size={16} />
              </button>
            </div>
            <form onSubmit={handleRegister} className="form-grid">
              <div className="field">
                <label>Nama Lengkap (Sesuai Ijazah)</label>
                <input
                  className="input"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Rani Kusuma"
                />
              </div>
              <div className="field">
                <label>Email Aktif</label>
                <input
                  type="email"
                  className="input"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="rani@kampus.ac.id"
                />
              </div>
              <div className="field">
                <label>NIK (16 Digit Wajib PDDikti)</label>
                <input
                  className="input"
                  required
                  minLength={16}
                  maxLength={16}
                  value={nik}
                  onChange={(e) => setNik(e.target.value)}
                  placeholder="3201234567890001"
                />
              </div>
              <div className="field">
                <label>NISN (Opsional)</label>
                <input
                  className="input"
                  value={nisn}
                  onChange={(e) => setNisn(e.target.value)}
                  placeholder="0081234567"
                />
              </div>
              <div className="field full">
                <label>Nama Ibu Kandung (Wajib PDDikti)</label>
                <input
                  className="input"
                  required
                  value={motherMaidenName}
                  onChange={(e) => setMotherMaidenName(e.target.value)}
                  placeholder="Ratna Sari"
                />
              </div>
              <div className="field">
                <label>Jalur Masuk</label>
                <select
                  className="select"
                  value={admissionPath}
                  onChange={(e) => setAdmissionPath(e.target.value as AdmissionPath)}
                >
                  <option value="MANDIRI">Jalur Mandiri</option>
                  <option value="SNBP">SNBP</option>
                  <option value="SNBT">SNBT</option>
                  <option value="RPL">RPL</option>
                  <option value="PINDAHAN">Pindahan</option>
                </select>
              </div>
              <div className="field">
                <label>Program Studi Tujuan</label>
                <select className="select" value={prodi} onChange={(e) => setProdi(e.target.value)}>
                  <option value="55201|Teknik Informatika">55201 — Teknik Informatika</option>
                  <option value="57201|Sistem Informasi">57201 — Sistem Informasi</option>
                </select>
              </div>
              {waves.length > 0 && (
                <div className="field full">
                  <label>Gelombang Pendaftaran</label>
                  <select
                    className="select"
                    value={waveCode}
                    onChange={(e) => setWaveCode(e.target.value)}
                  >
                    {waves.map((w) => (
                      <option key={w.id} value={w.code}>
                        {w.code} — {w.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="field full" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setRegisterModalOpen(false)}
                >
                  Batal
                </button>
                <button type="submit" className="btn btn-primary">
                  Daftar & Terbitkan Tagihan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Login SSO Keycloak */}
      {ssoModalOpen && (
        <div className="overlay-center" onClick={() => setSsoModalOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="card-header">
              <h2 className="card-title">Login Tunggal Kampus (Keycloak SSO)</h2>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setSsoModalOpen(false)}
              >
                <IconClose size={16} />
              </button>
            </div>
            <form onSubmit={handleSsoLogin} className="form-grid">
              <div className="field full">
                <label>Username SSO (Realm kampus)</label>
                <input
                  className="input"
                  required
                  value={ssoUsername}
                  onChange={(e) => setSsoUsername(e.target.value)}
                />
              </div>
              <div className="field full">
                <label>Kata Sandi</label>
                <input
                  type="password"
                  className="input"
                  required
                  value={ssoPassword}
                  onChange={(e) => setSsoPassword(e.target.value)}
                />
              </div>
              <div className="field full">
                <small style={{ color: 'var(--text-soft)' }}>
                  Akun uji Panitia PMB: <code>pmb.panitia</code> / <code>kampus123</code>
                </small>
              </div>
              <div className="field full" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setSsoModalOpen(false)}>
                  Batal
                </button>
                <button type="submit" className="btn btn-primary">
                  Masuk via Keycloak
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {toast && (
        <div className={`toast ${toast.kind === 'success' ? 'toast-success' : 'toast-error'}`}>
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  );
}
