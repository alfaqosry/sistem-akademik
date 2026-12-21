'use client';

import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from 'react';
import { OrgStructureSection } from './components/OrgStructureSection';
import {
  IconAward,
  IconBook,
  IconBuilding,
  IconClose,
  IconDashboard,
  IconEdit,
  IconFileText,
  IconMenu,
  IconPlus,
  IconPrinter,
  IconSearch,
  IconShield,
  IconTrash,
  IconUpload,
  IconUsers,
  IconWallet,
} from './components/SimpegIcons';
import {
  DocVerificationStatus,
  DrawerTab,
  EmployeeCompensationDto,
  EmployeeDocType,
  EmployeeDocumentDto,
  EmployeeProfile,
  EmploymentStatus,
  NavTab,
  ORG_UNIT_TYPES,
  OrgUnitDto,
  OrgUnitType,
  POSITION_CATEGORIES,
  PositionAllowanceTariffDto,
  PositionMasterDto,
  ROLE_OPTIONS,
  ScopeType,
  ScopedRoleClaim,
  TeachingRealizationDto,
} from './types';

const HRIS_API = process.env.NEXT_PUBLIC_HRIS_API_URL ?? 'http://localhost:4002';

interface SsoUserProfile {
  sub: string;
  username: string;
  name: string;
  roles: string[];
  employeeId?: string;
}

interface SkPrintTarget {
  employee: EmployeeProfile;
  claim: ScopedRoleClaim;
}

const DOC_TYPE_OPTIONS: Array<{ code: EmployeeDocType; label: string }> = [
  { code: 'PAS_FOTO', label: 'Pas Foto Resmi Pegawai' },
  { code: 'KTP', label: 'Kartu Tanda Penduduk (KTP)' },
  { code: 'NPWP', label: 'Kartu NPWP' },
  { code: 'IJAZAH_S1', label: 'Ijazah & Transkrip S1' },
  { code: 'IJAZAH_S2', label: 'Ijazah & Transkrip S2' },
  { code: 'IJAZAH_S3', label: 'Ijazah & Transkrip S3' },
  { code: 'SERDOS', label: 'Sertifikat Pendidik (Serdos)' },
  { code: 'SK_CPNS_TETAP', label: 'SK Pengangkatan Pegawai / Dosen Tetap' },
  { code: 'SK_JABATAN', label: 'Scan SK Jabatan Struktural' },
  { code: 'BPJS', label: 'Kartu BPJS Kesehatan / Ketenagakerjaan' },
  { code: 'REKENING', label: 'Halaman Depan Buku Rekening' },
  { code: 'LAINNYA', label: 'Dokumen Pendukung Lainnya' },
];

const EMPTY_COMP_FORM = {
  baseSalary: '0', structuralAllowance: '0', functionalAllowance: '0', serdosAllowance: '0',
  familyAllowance: '0', mealTransportAllowance: '0', honorPerSksRate: '0',
  bpjsHealthDeduction: '0', bpjsEmploymentDeduction: '0', pph21RatePercent: '5', otherDeduction: '0', notes: '',
};

const STATUS_META: Record<EmploymentStatus, { label: string; badgeClass: string }> = {
  AKTIF: { label: 'Aktif', badgeClass: 'badge-success' },
  TUGAS_BELAJAR: { label: 'Tugas Belajar', badgeClass: 'badge-info' },
  CUTI: { label: 'Cuti', badgeClass: 'badge-warning' },
  PENSIUN: { label: 'Pensiun', badgeClass: 'badge-neutral' },
  NON_AKTIF: { label: 'Non-Aktif', badgeClass: 'badge-danger' },
};

const NAV_ITEMS: Array<{ id: NavTab; label: string; desc: string }> = [
  { id: 'employees', label: 'Daftar Pegawai', desc: 'Klik satu pegawai untuk membuka seluruh data: biodata, berkas, SK, gaji, dan BKD' },
  { id: 'overview', label: 'Ringkasan SDM', desc: 'Statistik pegawai, kelengkapan berkas, dan penugasan SK aktif' },
  { id: 'positions', label: 'Tupoksi & Cetak SK', desc: 'Master jabatan, manajemen tupoksi per SK, dan cetak SK resmi' },
  { id: 'org-units', label: 'Unit & Struktur Pejabat', desc: 'Rektorat, Warek, Biro, Kabag, Kasubag, Fakultas, Prodi & UPT' },
  { id: 'bkd-honor', label: 'BKD & Honorarium', desc: 'Realisasi mengajar dari SIAKAD dan pengajuan honor ke Keuangan' },
  { id: 'payroll', label: 'Gaji & Tunjangan', desc: 'Input gaji pokok, tunjangan, dan potongan per pegawai. Slip gaji diterbitkan BAUK Keuangan' },
];

function getInitials(name: string): string {
  const cleaned = name.replace(/^(Prof\.|Dr\.|Ir\.|H\.|Hj\.)\s*/gi, '').trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'PG';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function HrisPortalPage() {
  const [activeTab, setActiveTab] = useState<NavTab>('employees');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [employees, setEmployees] = useState<EmployeeProfile[]>([]);
  const [orgUnits, setOrgUnits] = useState<OrgUnitDto[]>([]);
  const [positions, setPositions] = useState<PositionMasterDto[]>([]);
  const [realizations, setRealizations] = useState<TeachingRealizationDto[]>([]);
  const [allowanceTariffs, setAllowanceTariffs] = useState<PositionAllowanceTariffDto[]>([]);
  const [compensations, setCompensations] = useState<EmployeeCompensationDto[]>([]);
  const [compEditingId, setCompEditingId] = useState<string | null>(null);
  const [compForm, setCompForm] = useState({ ...EMPTY_COMP_FORM });
  const [tariffEditingCode, setTariffEditingCode] = useState<string | null>(null);
  const [tariffForm, setTariffForm] = useState({
    baseSalarySuggestion: '0',
    structuralAllowance: '0',
    notes: '',
  });
  const [dbMode, setDbMode] = useState<string>('memeriksa...');
  const [minioEnabled, setMinioEnabled] = useState<boolean>(false);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  // Filter & Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [filterKind, setFilterKind] = useState<'ALL' | 'DOSEN' | 'TENDIK'>('ALL');
  const [filterStatus, setFilterStatus] = useState<'ALL' | EmploymentStatus>('ALL');

  // SSO Keycloak state
  const [ssoToken, setSsoToken] = useState<string | null>(null);
  const [ssoUser, setSsoUser] = useState<SsoUserProfile | null>(null);
  const [ssoModalOpen, setSsoModalOpen] = useState(false);
  const [ssoUsername, setSsoUsername] = useState('hris.admin');
  const [ssoPassword, setSsoPassword] = useState('kampus123');

  // Create Employee Modal state
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [fullNameWithTitles, setFullNameWithTitles] = useState('');
  const [email, setEmail] = useState('');
  const [nik, setNik] = useState('');
  const [nidnOrNip, setNidnOrNip] = useState('');
  const [npwp, setNpwp] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [employeeKind, setEmployeeKind] = useState<'DOSEN' | 'TENDIK'>('DOSEN');
  const [employmentType, setEmploymentType] = useState('TETAP_YAYASAN');
  const [homebaseUnitCode, setHomebaseUnitCode] = useState('prodi-ti');
  const [academicRank, setAcademicRank] = useState('Lektor');
  const [highestEducation, setHighestEducation] = useState('S2');
  const [initialBaseSalary, setInitialBaseSalary] = useState('');
  const [initialStructuralAllowance, setInitialStructuralAllowance] = useState('');
  const [initialFunctionalAllowance, setInitialFunctionalAllowance] = useState('');

  // Detail Slide-Over Drawer state
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('profil');
  const [employeeDocs, setEmployeeDocs] = useState<EmployeeDocumentDto[]>([]);
  const [docsLoading, setDocsLoading] = useState(false);

  // Profile Edit Form state (synced when selectedEmployee changes)
  const [editForm, setEditForm] = useState<Record<string, string>>({});

  // Document Upload Form state
  const [docType, setDocType] = useState<EmployeeDocType>('PAS_FOTO');
  const [docTitle, setDocTitle] = useState('Pas Foto Resmi 4x6');
  const [docNumber, setDocNumber] = useState('');
  const [docIssuer, setDocIssuer] = useState('');
  const [docIssuedDate, setDocIssuedDate] = useState('');
  const [docFileName, setDocFileName] = useState('');
  const [docContentType, setDocContentType] = useState('');
  const [docBase64, setDocBase64] = useState<string | undefined>(undefined);
  const [docUploading, setDocUploading] = useState(false);

  // Assign New Position SK state
  const [assignPosCode, setAssignPosCode] = useState('JAB_KETUA_LPM');
  const [assignRoleCode, setAssignRoleCode] = useState('LPM');
  const [assignSkNumber, setAssignSkNumber] = useState(
    `SK/REK/2026/${Math.floor(Math.random() * 800 + 100)}`,
  );
  const [assignScopeType, setAssignScopeType] = useState<ScopeType>('UNIVERSITAS');
  const [assignScopeUnitCode, setAssignScopeUnitCode] = useState('UNIV');
  const [assignStartDate, setAssignStartDate] = useState('2026-01-01');
  const [assignEndDate, setAssignEndDate] = useState('2030-01-01');
  const [assignTupoksiText, setAssignTupoksiText] = useState('');
  const [assignSignerName, setAssignSignerName] = useState('Prof. Dr. H. Ahmad Fauzi, M.Sc.');
  const [assignSignerTitle, setAssignSignerTitle] = useState('Rektor Universitas Nusantara');
  const [assignIsPrimarySalary, setAssignIsPrimarySalary] = useState(false);
  const [assignBaseSalaryAmount, setAssignBaseSalaryAmount] = useState('');
  const [assignAllowanceAmount, setAssignAllowanceAmount] = useState('');

  // Gaji per SK editor state
  const [skSalaryEditingId, setSkSalaryEditingId] = useState<string | null>(null);
  const [skSalaryIsPrimary, setSkSalaryIsPrimary] = useState(false);
  const [skSalaryBaseAmount, setSkSalaryBaseAmount] = useState('');
  const [skSalaryAllowanceAmount, setSkSalaryAllowanceAmount] = useState('');

  // Edit Tupoksi SK Modal
  const [editTupoksiTarget, setEditTupoksiTarget] = useState<{
    employeeId: string;
    claim: ScopedRoleClaim;
  } | null>(null);
  const [tupoksiEditorText, setTupoksiEditorText] = useState('');
  const [consideringEditorText, setConsideringEditorText] = useState('');
  const [legalBasisEditorText, setLegalBasisEditorText] = useState('');
  const [signerNameEditor, setSignerNameEditor] = useState('');
  const [signerTitleEditor, setSignerTitleEditor] = useState('');
  const [signerNipEditor, setSignerNipEditor] = useState('');

  // Print SK Modal
  const [printSkTarget, setPrintSkTarget] = useState<SkPrintTarget | null>(null);

  // Upsert Position Master Modal
  const [posModalOpen, setPosModalOpen] = useState(false);
  const [posCodeInput, setPosCodeInput] = useState('');
  const [posNameInput, setPosNameInput] = useState('');
  const [posIsStructural, setPosIsStructural] = useState(true);
  const [posBkdSks, setPosBkdSks] = useState('4');
  const [posCategoryInput, setPosCategoryInput] = useState('LEMBAGA_UNIT');
  const [posDefaultRoleInput, setPosDefaultRoleInput] = useState('KEPALA_UNIT');
  const [posDefaultScopeInput, setPosDefaultScopeInput] = useState<ScopeType>('UNIT');
  const [posParentInput, setPosParentInput] = useState('');
  const [posSortOrderInput, setPosSortOrderInput] = useState('55');
  const [posAuthorityInput, setPosAuthorityInput] = useState('');
  const [posTupoksiInput, setPosTupoksiInput] = useState('');

  // Upsert Org Unit Modal
  const [unitModalOpen, setUnitModalOpen] = useState(false);
  const [unitModalMode, setUnitModalMode] = useState<'create' | 'edit'>('create');
  const [unitCodeInput, setUnitCodeInput] = useState('');
  const [unitNameInput, setUnitNameInput] = useState('');
  const [unitTypeInput, setUnitTypeInput] = useState<OrgUnitType>('BIRO');
  const [unitParentCodeInput, setUnitParentCodeInput] = useState('UNIV');
  const [unitDescInput, setUnitDescInput] = useState('');
  const [unitSortOrderInput, setUnitSortOrderInput] = useState('30');

  // Auto-Generate Org Structure Modal
  const [autoGenModalOpen, setAutoGenModalOpen] = useState(false);
  const [autoGenMode, setAutoGenMode] = useState<'STANDARD_KAMPUS' | 'FAKULTAS_PRODI' | 'BIRO_BAGIAN'>('FAKULTAS_PRODI');
  const [autoGenUnivName, setAutoGenUnivName] = useState('Universitas Nusantara');
  const [autoGenFacultyCode, setAutoGenFacultyCode] = useState('FEB');
  const [autoGenFacultyName, setAutoGenFacultyName] = useState('Fakultas Ekonomi & Bisnis');
  const [autoGenProdiText, setAutoGenProdiText] = useState('Manajemen\nAkuntansi\nEkonomi Syariah');
  const [autoGenBureauCode, setAutoGenBureauCode] = useState('BKA');
  const [autoGenBureauName, setAutoGenBureauName] = useState('Biro Kerjasama & Kemahasiswaan');
  const [autoGenBagianText, setAutoGenBagianText] = useState(
    'Kerjasama Industri: MoU & Kemitraan, Mobilitas Internasional\nPusat Karier & Alumni: Tracer Study, Konseling Karier',
  );
  const [autoGenSubmitting, setAutoGenSubmitting] = useState(false);

  // Quick Assign Pejabat Modal (dari Bagan Unit / Matriks Jabatan)
  const [quickAssignOpen, setQuickAssignOpen] = useState(false);
  const [qaEmployeeId, setQaEmployeeId] = useState('');
  const [qaPosCode, setQaPosCode] = useState('JAB_KABIRO');
  const [qaRoleCode, setQaRoleCode] = useState('KABIRO');
  const [qaScopeType, setQaScopeType] = useState<ScopeType>('BIRO');
  const [qaScopeUnitCode, setQaScopeUnitCode] = useState('BAAK');
  const [qaSkNumber, setQaSkNumber] = useState('');
  const [qaStartDate, setQaStartDate] = useState('2026-01-01');
  const [qaEndDate, setQaEndDate] = useState('2030-01-01');
  const [qaSignerName, setQaSignerName] = useState('Prof. Dr. H. Ahmad Fauzi, M.Sc.');
  const [qaSignerTitle, setQaSignerTitle] = useState('Rektor Universitas Nusantara');
  const [qaTupoksiText, setQaTupoksiText] = useState('');

  // Honor submission form state
  const [honorEmployeeId, setHonorEmployeeId] = useState('emp-budi-001');
  const [honorSemester, setHonorSemester] = useState('20261');
  const [honorAmount, setHonorAmount] = useState('3500000');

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

  async function loadAllData(overrideToken?: string | null) {
    setLoading(true);
    try {
      const headers = authHeaders(overrideToken);
      const [healthRes, empRes, unitRes, posRes, realRes, tariffRes, compRes] = await Promise.all([
        fetch(`${HRIS_API}/api/v1/health`),
        fetch(`${HRIS_API}/api/v1/employees`, { headers }),
        fetch(`${HRIS_API}/api/v1/org-units`, { headers }),
        fetch(`${HRIS_API}/api/v1/positions`, { headers }),
        fetch(`${HRIS_API}/api/v1/teaching-realizations`, { headers }),
        fetch(`${HRIS_API}/api/v1/payroll/allowance-tariffs`, { headers }),
        fetch(`${HRIS_API}/api/v1/payroll/compensations`, { headers }),
      ]);

      if (healthRes.ok) {
        const h = await healthRes.json();
        setDbMode(h.databaseMode ?? 'postgresql');
        setMinioEnabled(Boolean(h.minioEnabled));
      }
      if (empRes.ok) {
        const list: EmployeeProfile[] = await empRes.json();
        setEmployees(list);
        if (list.length > 0 && !list.some((e) => e.employeeId === honorEmployeeId)) {
          setHonorEmployeeId(list[0].employeeId);
        }
      } else if (empRes.status === 401) {
        showToast('error', 'Login SSO Keycloak diperlukan untuk mengakses data pegawai.');
      }
      if (unitRes.ok) setOrgUnits(await unitRes.json());
      if (posRes.ok) {
        const posList: PositionMasterDto[] = await posRes.json();
        setPositions(posList);
        const initialMaster = posList.find((p) => p.code === assignPosCode);
        if (initialMaster && !assignTupoksiText) {
          setAssignTupoksiText((initialMaster.defaultTupoksi ?? []).join('\n'));
        }
      }
      if (realRes.ok) setRealizations(await realRes.json());
      if (tariffRes.ok) setAllowanceTariffs(await tariffRes.json());
      if (compRes.ok) setCompensations(await compRes.json());
    } catch {
      setDbMode('offline');
      showToast('error', `Gagal terhubung ke backend Manajemen Pegawai (${HRIS_API}).`);
    } finally {
      setLoading(false);
    }
  }

  async function loadEmployeeDocuments(employeeId: string, overrideToken?: string | null) {
    setDocsLoading(true);
    try {
      const res = await fetch(`${HRIS_API}/api/v1/employees/${employeeId}/documents`, {
        headers: authHeaders(overrideToken),
      });
      if (res.ok) {
        setEmployeeDocs(await res.json());
      }
    } finally {
      setDocsLoading(false);
    }
  }

  useEffect(() => {
    const savedTok =
      typeof window !== 'undefined' ? window.localStorage.getItem('hris_sso_token') : null;
    if (savedTok) {
      setSsoToken(savedTok);
      fetch(`${HRIS_API}/api/v1/auth/me`, {
        headers: { Authorization: `Bearer ${savedTok}` },
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((u) => {
          if (u) {
            setSsoUser(u);
            void loadAllData(savedTok);
          } else {
            window.localStorage.removeItem('hris_sso_token');
            setSsoToken(null);
            void loadAllData(null);
          }
        })
        .catch(() => void loadAllData(null));
    } else {
      void loadAllData(null);
    }
  }, []);

  const selectedEmployee = useMemo(
    () => employees.find((e) => e.employeeId === selectedEmployeeId) ?? null,
    [employees, selectedEmployeeId],
  );

  useEffect(() => {
    if (!selectedEmployee) return;
    setEditForm({
      fullNameWithTitles: selectedEmployee.fullNameWithTitles ?? '',
      email: selectedEmployee.email ?? '',
      nip: selectedEmployee.nip ?? '',
      nik: selectedEmployee.nik ?? '',
      nidnOrNip: selectedEmployee.nidnOrNip ?? '',
      nuptk: selectedEmployee.nuptk ?? '',
      npwp: selectedEmployee.npwp ?? '',
      phoneNumber: selectedEmployee.phoneNumber ?? '',
      placeOfBirth: selectedEmployee.placeOfBirth ?? '',
      dateOfBirth: selectedEmployee.dateOfBirth ? selectedEmployee.dateOfBirth.slice(0, 10) : '',
      gender: selectedEmployee.gender ?? 'L',
      religion: selectedEmployee.religion ?? 'Islam',
      maritalStatus: selectedEmployee.maritalStatus ?? 'Menikah',
      address: selectedEmployee.address ?? '',
      employeeKind: selectedEmployee.employeeKind ?? 'DOSEN',
      employmentType: selectedEmployee.employmentType ?? 'TETAP_YAYASAN',
      homebaseUnitCode: selectedEmployee.homebaseUnitCode ?? 'prodi-ti',
      academicRank: selectedEmployee.academicRank ?? 'Lektor',
      golonganPangkat: selectedEmployee.golonganPangkat ?? '',
      highestEducation: selectedEmployee.highestEducation ?? 'S2',
      studyField: selectedEmployee.studyField ?? '',
      serdosNumber: selectedEmployee.serdosNumber ?? '',
      bpjsKesehatan: selectedEmployee.bpjsKesehatan ?? '',
      bpjsKetenagakerjaan: selectedEmployee.bpjsKetenagakerjaan ?? '',
      bankName: selectedEmployee.bankName ?? '',
      bankAccountNumber: selectedEmployee.bankAccountNumber ?? '',
      bankAccountHolder: selectedEmployee.bankAccountHolder ?? '',
    });
    const hasPrimarySalary = selectedEmployee.activePositions.some((p) => p.isPrimarySalary);
    setAssignIsPrimarySalary(!hasPrimarySalary);
    applyDefaultSkSalary(assignPosCode, !hasPrimarySalary);
    setSkSalaryEditingId(null);
    void loadEmployeeDocuments(selectedEmployee.employeeId);
  }, [selectedEmployee?.employeeId]);

  const filteredEmployees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return employees.filter((emp) => {
      if (filterKind !== 'ALL' && (emp.employeeKind ?? 'DOSEN') !== filterKind) return false;
      if (filterStatus !== 'ALL' && emp.employmentStatus !== filterStatus) return false;
      if (!q) return true;
      return (
        emp.fullNameWithTitles.toLowerCase().includes(q) ||
        emp.nidnOrNip.toLowerCase().includes(q) ||
        (emp.npwp ?? '').toLowerCase().includes(q) ||
        emp.employeeId.toLowerCase().includes(q) ||
        (emp.homebaseUnitName ?? '').toLowerCase().includes(q) ||
        emp.activePositions.some(
          (p) => p.skNumber.toLowerCase().includes(q) || p.positionName.toLowerCase().includes(q),
        )
      );
    });
  }, [employees, searchQuery, filterKind, filterStatus]);

  const stats = useMemo(() => {
    const activeCount = employees.filter((e) => e.employmentStatus === 'AKTIF').length;
    const dosenCount = employees.filter((e) => (e.employeeKind ?? 'DOSEN') === 'DOSEN').length;
    const tendikCount = employees.filter((e) => e.employeeKind === 'TENDIK').length;
    const totalAssignments = employees.reduce((sum, e) => sum + e.activePositions.length, 0);
    const totalDocs = employees.reduce((sum, e) => sum + (e.documentCount ?? 0), 0);
    const verifiedDocs = employees.reduce((sum, e) => sum + (e.verifiedDocumentCount ?? 0), 0);
    const totalSessions = realizations.reduce((sum, r) => sum + r.sessionsCompleted, 0);
    return {
      activeCount,
      dosenCount,
      tendikCount,
      totalAssignments,
      totalDocs,
      verifiedDocs,
      totalSessions,
    };
  }, [employees, realizations]);

  const allAssignments = useMemo(() => {
    return employees.flatMap((emp) =>
      emp.activePositions.map((pos) => ({
        employee: emp,
        employeeId: emp.employeeId,
        employeeName: emp.fullNameWithTitles,
        employmentStatus: emp.employmentStatus,
        ...pos,
      })),
    );
  }, [employees]);

  async function handleSsoLogin(e: FormEvent) {
    e.preventDefault();
    const res = await fetch(`${HRIS_API}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: ssoUsername, password: ssoPassword }),
    });
    const data = await res.json();
    if (res.ok) {
      setSsoToken(data.accessToken);
      setSsoUser(data.user);
      window.localStorage.setItem('hris_sso_token', data.accessToken);
      setSsoModalOpen(false);
      showToast('success', `Masuk SSO sebagai ${data.user.name} (${data.user.roles.join(', ')}).`);
      await loadAllData(data.accessToken);
    } else {
      showToast('error', data.message ?? 'Login SSO Keycloak gagal.');
    }
  }

  async function handleSsoLogout() {
    await fetch(`${HRIS_API}/api/v1/auth/logout`, { method: 'POST' });
    window.localStorage.removeItem('hris_sso_token');
    setSsoToken(null);
    setSsoUser(null);
    showToast('success', 'Sesi Keycloak SSO berhasil keluar.');
  }

  async function handleCreateEmployee(e: FormEvent) {
    e.preventDefault();
    if (nik.trim().length !== 16) {
      showToast('error', 'NIK wajib tepat 16 digit sesuai standar PDDikti & Dukcapil.');
      return;
    }
    const res = await fetch(`${HRIS_API}/api/v1/employees`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({
        fullNameWithTitles: fullNameWithTitles.trim(),
        email: email.trim(),
        nik: nik.trim(),
        nidnOrNip: nidnOrNip.trim(),
        npwp: npwp.trim() || undefined,
        phoneNumber: phoneNumber.trim() || undefined,
        employeeKind,
        employmentType,
        homebaseUnitCode,
        academicRank,
        highestEducation,
        baseSalary: initialBaseSalary.trim() ? Number(initialBaseSalary) : undefined,
        structuralAllowance: initialStructuralAllowance.trim() ? Number(initialStructuralAllowance) : undefined,
        functionalAllowance: initialFunctionalAllowance.trim() ? Number(initialFunctionalAllowance) : undefined,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setFullNameWithTitles('');
      setEmail('');
      setNik('');
      setNidnOrNip('');
      setNpwp('');
      setPhoneNumber('');
      setInitialBaseSalary('');
      setInitialStructuralAllowance('');
      setInitialFunctionalAllowance('');
      setCreateModalOpen(false);
      showToast('success', `Pegawai ${data.fullNameWithTitles} berhasil ditambahkan.`);
      await loadAllData();
      setSelectedEmployeeId(data.employeeId);
      setDrawerTab('profil');
    } else {
      showToast('error', data.message ?? 'Gagal menyimpan data pegawai baru.');
    }
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    if (!selectedEmployee) return;
    if (editForm.nik && editForm.nik.trim().length !== 16) {
      showToast('error', 'NIK harus tepat 16 digit.');
      return;
    }
    const res = await fetch(`${HRIS_API}/api/v1/employees/${selectedEmployee.employeeId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({
        fullNameWithTitles: editForm.fullNameWithTitles.trim(),
        email: editForm.email.trim(),
        nip: editForm.nip.trim() || null,
        nik: editForm.nik.trim(),
        nidnOrNip: editForm.nidnOrNip.trim() || null,
        nuptk: editForm.nuptk.trim() || null,
        npwp: editForm.npwp.trim() || null,
        phoneNumber: editForm.phoneNumber.trim() || null,
        placeOfBirth: editForm.placeOfBirth.trim() || null,
        dateOfBirth: editForm.dateOfBirth.trim() || null,
        gender: (editForm.gender as 'L' | 'P') || null,
        religion: editForm.religion.trim() || null,
        maritalStatus: editForm.maritalStatus.trim() || null,
        address: editForm.address.trim() || null,
        employeeKind: editForm.employeeKind as 'DOSEN' | 'TENDIK',
        employmentType: editForm.employmentType || null,
        homebaseUnitCode: editForm.homebaseUnitCode || null,
        academicRank: editForm.academicRank || null,
        golonganPangkat: editForm.golonganPangkat.trim() || null,
        highestEducation: editForm.highestEducation || null,
        studyField: editForm.studyField.trim() || null,
        serdosNumber: editForm.serdosNumber.trim() || null,
        bpjsKesehatan: editForm.bpjsKesehatan.trim() || null,
        bpjsKetenagakerjaan: editForm.bpjsKetenagakerjaan.trim() || null,
        bankName: editForm.bankName.trim() || null,
        bankAccountNumber: editForm.bankAccountNumber.trim() || null,
        bankAccountHolder: editForm.bankAccountHolder.trim() || null,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      showToast('success', `Biodata & data kepegawaian ${data.fullNameWithTitles} tersimpan.`);
      await loadAllData();
    } else {
      showToast('error', data.message ?? 'Gagal memperbarui profil pegawai.');
    }
  }

  function handleDocFilePick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setDocFileName(file.name);
    setDocContentType(file.type || 'application/pdf');
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64Part = result.includes(',') ? result.split(',')[1] : result;
      setDocBase64(base64Part);
    };
    reader.readAsDataURL(file);
  }

  async function handleUploadDocument(e: FormEvent) {
    e.preventDefault();
    if (!selectedEmployee) return;
    setDocUploading(true);
    try {
      const res = await fetch(
        `${HRIS_API}/api/v1/employees/${selectedEmployee.employeeId}/documents`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders() },
          body: JSON.stringify({
            docType,
            title: docTitle.trim(),
            documentNumber: docNumber.trim() || undefined,
            issuer: docIssuer.trim() || undefined,
            issuedDate: docIssuedDate || undefined,
            fileName: docFileName || `${docType.toLowerCase()}.pdf`,
            contentType: docContentType || 'application/pdf',
            contentBase64: docBase64,
            verificationStatus: 'TERVERIFIKASI',
          }),
        },
      );
      const data = await res.json();
      if (res.ok) {
        setDocNumber('');
        setDocIssuer('');
        setDocIssuedDate('');
        setDocFileName('');
        setDocBase64(undefined);
        showToast(
          'success',
          `Berkas "${data.document.title}" disimpan (${data.storedInMinio ? 'MinIO S3' : 'Database'}).`,
        );
        await Promise.all([
          loadEmployeeDocuments(selectedEmployee.employeeId),
          loadAllData(),
        ]);
      } else {
        showToast('error', data.message ?? 'Gagal mengunggah berkas pegawai.');
      }
    } finally {
      setDocUploading(false);
    }
  }

  async function handleOpenDocumentFile(doc: EmployeeDocumentDto) {
    const res = await fetch(
      `${HRIS_API}/api/v1/employees/${doc.employeeId}/documents/${doc.id}/file`,
      { headers: authHeaders() },
    );
    if (!res.ok) {
      showToast('error', 'Gagal mengunduh file arsip.');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  async function handleVerifyDoc(
    doc: EmployeeDocumentDto,
    verificationStatus: DocVerificationStatus,
  ) {
    const res = await fetch(
      `${HRIS_API}/api/v1/employees/${doc.employeeId}/documents/${doc.id}/verify`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ verificationStatus }),
      },
    );
    if (res.ok) {
      showToast('success', `Status berkas "${doc.title}" diubah ke ${verificationStatus}.`);
      await Promise.all([loadEmployeeDocuments(doc.employeeId), loadAllData()]);
    }
  }

  async function handleDeleteDoc(doc: EmployeeDocumentDto) {
    const res = await fetch(
      `${HRIS_API}/api/v1/employees/${doc.employeeId}/documents/${doc.id}`,
      { method: 'DELETE', headers: authHeaders() },
    );
    if (res.ok) {
      showToast('success', `Berkas "${doc.title}" dihapus.`);
      await Promise.all([loadEmployeeDocuments(doc.employeeId), loadAllData()]);
    }
  }

  async function handleUpdateStatus(employeeId: string, nextStatus: EmploymentStatus) {
    const res = await fetch(`${HRIS_API}/api/v1/employees/${employeeId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ employmentStatus: nextStatus }),
    });
    const data = await res.json();
    if (res.ok) {
      showToast(
        'success',
        `Status diubah ke ${nextStatus}${data.webhookDelivered ? ' & disinkronkan ke SIAKAD.' : '.'}`,
      );
      await loadAllData();
    } else {
      showToast('error', data.message ?? 'Gagal memperbarui status pegawai.');
    }
  }

  function findDefaultUnitForScope(scope: ScopeType): string {
    const match = orgUnits.find((u) => u.unitType === scope);
    return match?.code ?? orgUnits[0]?.code ?? 'UNIV';
  }

  function applyDefaultSkSalary(posCode: string, isPrimary: boolean) {
    const tariff = allowanceTariffs.find((t) => t.positionCode === posCode);
    setAssignBaseSalaryAmount(
      isPrimary ? String(tariff?.baseSalarySuggestion ?? '') : '',
    );
    setAssignAllowanceAmount(
      String(tariff?.isStructural ? tariff.structuralAllowance : 0),
    );
  }

  function handleSelectAssignSalaryType(isPrimary: boolean) {
    setAssignIsPrimarySalary(isPrimary);
    applyDefaultSkSalary(assignPosCode, isPrimary);
  }

  function openSkSalaryEditor(claim: ScopedRoleClaim, forcePrimary = false) {
    if (!claim.assignmentId) return;
    const tariff = allowanceTariffs.find((t) => t.positionCode === claim.positionCode);
    const isPrimary = forcePrimary || Boolean(claim.isPrimarySalary);
    setSkSalaryEditingId(claim.assignmentId);
    setSkSalaryIsPrimary(isPrimary);
    setSkSalaryBaseAmount(
      isPrimary
        ? String(
            claim.effectiveBaseSalaryAmount ??
              claim.baseSalaryAmount ??
              tariff?.baseSalarySuggestion ??
              '',
          )
        : '',
    );
    setSkSalaryAllowanceAmount(
      String(
        claim.effectiveAllowanceAmount ??
          claim.allowanceAmount ??
          (tariff?.isStructural ? tariff.structuralAllowance : 0),
      ),
    );
    setDrawerTab('sk');
  }

  async function handleSaveSkSalary(e: FormEvent, claim: ScopedRoleClaim) {
    e.preventDefault();
    if (!selectedEmployee || !claim.assignmentId) return;
    if (skSalaryIsPrimary && skSalaryBaseAmount.trim() === '') {
      showToast('error', 'Gaji pokok SK utama wajib diisi.');
      return;
    }
    const res = await fetch(
      `${HRIS_API}/api/v1/employees/${selectedEmployee.employeeId}/positions/${claim.assignmentId}/salary`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          isPrimarySalary: skSalaryIsPrimary,
          baseSalaryAmount: skSalaryIsPrimary
            ? skSalaryBaseAmount.trim()
              ? Number(skSalaryBaseAmount)
              : null
            : null,
          allowanceAmount: skSalaryAllowanceAmount.trim()
            ? Number(skSalaryAllowanceAmount)
            : null,
        }),
      },
    );
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      showToast(
        'success',
        `Gaji SK ${claim.skNumber} diperbarui. Total gaji kini mengikuti seluruh SK aktif.`,
      );
      setSkSalaryEditingId(null);
      await loadAllData();
    } else {
      showToast('error', data.message ?? 'Gagal menyimpan gaji per SK.');
    }
  }

  function handleSelectAssignPosition(posCode: string) {
    setAssignPosCode(posCode);
    applyDefaultSkSalary(posCode, assignIsPrimarySalary);
    const found = positions.find((p) => p.code === posCode);
    if (found) {
      setAssignTupoksiText((found.defaultTupoksi ?? []).join('\n'));
      if (found.defaultRoleCode) setAssignRoleCode(found.defaultRoleCode);
      if (found.defaultScopeType) {
        setAssignScopeType(found.defaultScopeType);
        setAssignScopeUnitCode(findDefaultUnitForScope(found.defaultScopeType));
      }
    }
  }

  async function handleAssignPosition(e: FormEvent) {
    e.preventDefault();
    if (!selectedEmployee) return;

    const chosenPos = positions.find((p) => p.code === assignPosCode);
    const chosenUnit = orgUnits.find((u) => u.code === assignScopeUnitCode);
    const tupoksiList = assignTupoksiText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    const res = await fetch(
      `${HRIS_API}/api/v1/employees/${selectedEmployee.employeeId}/positions`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          positionCode: assignPosCode,
          positionName: chosenPos?.name ?? assignPosCode,
          roleCode: assignRoleCode,
          skNumber: assignSkNumber.trim(),
          scopeType: assignScopeType,
          scopeUnitId: chosenUnit?.code ?? null,
          scopeUnitName: chosenUnit?.name ?? 'Universitas',
          startDate: assignStartDate,
          endDate: assignEndDate.trim() ? assignEndDate.trim() : null,
          tupoksi: tupoksiList,
          signerName: assignSignerName.trim() || undefined,
          signerTitle: assignSignerTitle.trim() || undefined,
          isPrimarySalary: assignIsPrimarySalary,
          baseSalaryAmount: assignIsPrimarySalary
            ? assignBaseSalaryAmount.trim()
              ? Number(assignBaseSalaryAmount)
              : null
            : null,
          allowanceAmount: assignAllowanceAmount.trim()
            ? Number(assignAllowanceAmount)
            : null,
        }),
      },
    );
    const data = await res.json();
    if (res.ok) {
      setAssignSkNumber(`SK/REK/2026/${Math.floor(Math.random() * 800 + 100)}`);
      showToast(
        'success',
        `SK Jabatan ${chosenPos?.name ?? assignPosCode} diterbitkan${data.webhookDelivered ? ' & webhook dikirim ke SIAKAD.' : '.'}`,
      );
      await loadAllData();
    } else {
      showToast('error', data.message ?? 'Gagal menetapkan jabatan SK baru.');
    }
  }

  function openEditTupoksiModal(employeeId: string, claim: ScopedRoleClaim) {
    setEditTupoksiTarget({ employeeId, claim });
    setTupoksiEditorText((claim.tupoksi ?? []).join('\n'));
    setConsideringEditorText(
      claim.consideringNotes ??
        'Bahwa untuk kelancaran pelaksanaan tridarma perguruan tinggi dan tata kelola unit kerja dipandang perlu menetapkan penugasan jabatan ini.',
    );
    setLegalBasisEditorText(
      claim.legalBasis ??
        '1. UU No. 12 Tahun 2012 tentang Pendidikan Tinggi; 2. Permendikbudristek No. 53 Tahun 2023; 3. Statuta Universitas Nusantara.',
    );
    setSignerNameEditor(claim.signerName ?? 'Prof. Dr. H. Ahmad Fauzi, M.Sc.');
    setSignerTitleEditor(claim.signerTitle ?? 'Rektor Universitas Nusantara');
    setSignerNipEditor(claim.signerNip ?? '196805121993031002');
  }

  async function handleSaveTupoksi(e: FormEvent) {
    e.preventDefault();
    if (!editTupoksiTarget?.claim.assignmentId) return;
    const tupoksi = tupoksiEditorText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const res = await fetch(
      `${HRIS_API}/api/v1/employees/${editTupoksiTarget.employeeId}/positions/${editTupoksiTarget.claim.assignmentId}/tupoksi`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          tupoksi,
          consideringNotes: consideringEditorText.trim(),
          legalBasis: legalBasisEditorText.trim(),
          signerName: signerNameEditor.trim(),
          signerTitle: signerTitleEditor.trim(),
          signerNip: signerNipEditor.trim(),
        }),
      },
    );
    if (res.ok) {
      setEditTupoksiTarget(null);
      showToast('success', 'Tupoksi dan naskah SK berhasil diperbarui.');
      await loadAllData();
    } else {
      showToast('error', 'Gagal menyimpan pembaruan tupoksi SK.');
    }
  }

  function openPositionMasterModal(pos?: PositionMasterDto) {
    if (pos) {
      setPosCodeInput(pos.code);
      setPosNameInput(pos.name);
      setPosIsStructural(pos.isStructural);
      setPosBkdSks(String(pos.bkdSksEquivalence));
      setPosCategoryInput(pos.category ?? (pos.isStructural ? 'LEMBAGA_UNIT' : 'FUNGSIONAL'));
      setPosDefaultRoleInput(pos.defaultRoleCode ?? (pos.isStructural ? 'KEPALA_UNIT' : 'DOSEN'));
      setPosDefaultScopeInput(pos.defaultScopeType ?? 'UNIT');
      setPosParentInput(pos.parentPositionCode ?? '');
      setPosSortOrderInput(String(pos.sortOrder ?? 100));
      setPosAuthorityInput(pos.authoritySummary ?? '');
      setPosTupoksiInput((pos.defaultTupoksi ?? []).join('\n'));
    } else {
      setPosCodeInput('JAB_');
      setPosNameInput('');
      setPosIsStructural(true);
      setPosBkdSks('2');
      setPosCategoryInput('BIRO_BAGIAN');
      setPosDefaultRoleInput('KABAG');
      setPosDefaultScopeInput('BAGIAN');
      setPosParentInput('JAB_KABIRO');
      setPosSortOrderInput('36');
      setPosAuthorityInput('');
      setPosTupoksiInput('');
    }
    setPosModalOpen(true);
  }

  async function handleSavePositionMaster(e: FormEvent) {
    e.preventDefault();
    const res = await fetch(`${HRIS_API}/api/v1/positions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({
        code: posCodeInput.trim().toUpperCase(),
        name: posNameInput.trim(),
        isStructural: posIsStructural,
        bkdSksEquivalence: Number(posBkdSks),
        category: posCategoryInput,
        defaultRoleCode: posDefaultRoleInput,
        defaultScopeType: posDefaultScopeInput,
        parentPositionCode: posParentInput.trim() || null,
        sortOrder: Number(posSortOrderInput) || 100,
        authoritySummary: posAuthorityInput.trim(),
        defaultTupoksi: posTupoksiInput
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
      }),
    });
    if (res.ok) {
      setPosModalOpen(false);
      showToast('success', `Master jabatan & tupoksi ${posNameInput} berhasil disimpan.`);
      await loadAllData();
    } else {
      const err = await res.json().catch(() => ({}));
      showToast('error', err.message ?? 'Gagal menyimpan master jabatan.');
    }
  }

  async function handleDeletePositionMaster(pos: PositionMasterDto) {
    const res = await fetch(`${HRIS_API}/api/v1/positions/${encodeURIComponent(pos.code)}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      showToast('success', `Master jabatan ${pos.name} dihapus.`);
      await loadAllData();
    } else {
      showToast('error', data.message ?? 'Master jabatan tidak dapat dihapus.');
    }
  }

  function openUnitModal(mode: 'create' | 'edit', unit?: OrgUnitDto, presetParent?: OrgUnitDto) {
    setUnitModalMode(mode);
    if (mode === 'edit' && unit) {
      setUnitCodeInput(unit.code);
      setUnitNameInput(unit.name);
      setUnitTypeInput(unit.unitType);
      setUnitParentCodeInput(unit.parentCode ?? '');
      setUnitDescInput(unit.description ?? '');
      setUnitSortOrderInput(String(unit.sortOrder ?? 100));
    } else {
      const childMeta = presetParent
        ? ORG_UNIT_TYPES.find((t) => t.value === presetParent.unitType)?.suggestedChild ?? 'UNIT'
        : 'BIRO';
      setUnitCodeInput('');
      setUnitNameInput('');
      setUnitTypeInput(childMeta);
      setUnitParentCodeInput(presetParent?.code ?? 'UNIV');
      setUnitDescInput('');
      setUnitSortOrderInput(String((presetParent?.sortOrder ?? 50) + 1));
    }
    setUnitModalOpen(true);
  }

  async function handleSaveOrgUnit(e: FormEvent) {
    e.preventDefault();
    const cleanCode = unitCodeInput.trim();
    const url =
      unitModalMode === 'edit'
        ? `${HRIS_API}/api/v1/org-units/${encodeURIComponent(cleanCode)}`
        : `${HRIS_API}/api/v1/org-units`;
    const res = await fetch(url, {
      method: unitModalMode === 'edit' ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({
        code: cleanCode,
        name: unitNameInput.trim(),
        unitType: unitTypeInput,
        parentCode: unitParentCodeInput.trim() || null,
        description: unitDescInput.trim() || undefined,
        sortOrder: Number(unitSortOrderInput) || 100,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      setUnitModalOpen(false);
      showToast('success', `Unit organisasi "${data.name ?? unitNameInput}" berhasil disimpan.`);
      await loadAllData();
    } else {
      showToast('error', data.message ?? 'Gagal menyimpan unit organisasi.');
    }
  }

  async function handleAutoGenerateSubmit(e: FormEvent) {
    e.preventDefault();
    setAutoGenSubmitting(true);
    try {
      const payload: Record<string, unknown> = { mode: autoGenMode };
      if (autoGenMode === 'STANDARD_KAMPUS') {
        payload.universityName = autoGenUnivName.trim();
      } else if (autoGenMode === 'FAKULTAS_PRODI') {
        payload.facultyCode = autoGenFacultyCode.trim().toUpperCase();
        payload.facultyName = autoGenFacultyName.trim();
        payload.prodiNames = autoGenProdiText
          .split(/[\n,]+/)
          .map((s) => s.trim())
          .filter(Boolean);
      } else if (autoGenMode === 'BIRO_BAGIAN') {
        payload.bureauCode = autoGenBureauCode.trim().toUpperCase();
        payload.bureauName = autoGenBureauName.trim();
        payload.bagianList = autoGenBagianText
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean)
          .map((line) => {
            const [bagPart, subsPart] = line.split(':');
            return {
              name: bagPart.trim(),
              subbagianNames: (subsPart ?? '')
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
            };
          });
      }

      const res = await fetch(`${HRIS_API}/api/v1/org-units/auto-generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setAutoGenModalOpen(false);
        showToast(
          'success',
          `Struktur otomatis dibuat: ${data.createdCount ?? 0} unit baru ditambahkan (${data.skippedCount ?? 0} unit sudah ada tetap dipertahankan).`,
        );
        await loadAllData();
      } else {
        showToast('error', data.message ?? 'Gagal membuat struktur organisasi otomatis.');
      }
    } finally {
      setAutoGenSubmitting(false);
    }
  }

  async function handleDeleteOrgUnit(unit: OrgUnitDto) {
    const res = await fetch(`${HRIS_API}/api/v1/org-units/${encodeURIComponent(unit.code)}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      showToast('success', `Unit "${unit.name}" berhasil dihapus.`);
      await loadAllData();
    } else {
      showToast('error', data.message ?? 'Unit organisasi tidak dapat dihapus.');
    }
  }

  function handleSelectQaPosition(posCode: string, keepUnit = false) {
    setQaPosCode(posCode);
    const found = positions.find((p) => p.code === posCode);
    if (found) {
      if (found.defaultRoleCode) setQaRoleCode(found.defaultRoleCode);
      if (!keepUnit && found.defaultScopeType) {
        setQaScopeType(found.defaultScopeType);
        setQaScopeUnitCode(findDefaultUnitForScope(found.defaultScopeType));
      }
      setQaTupoksiText((found.defaultTupoksi ?? []).join('\n'));
    }
  }

  function openQuickAssignModal(opts: { unit?: OrgUnitDto; positionCode?: string }) {
    const defaultEmpId = employees[0]?.employeeId ?? '';
    setQaEmployeeId(defaultEmpId);
    const targetPosCode = opts.positionCode ?? positions[0]?.code ?? 'JAB_KABIRO';
    const foundPos = positions.find((p) => p.code === targetPosCode) ?? positions[0];

    setQaPosCode(foundPos?.code ?? targetPosCode);
    setQaRoleCode(foundPos?.defaultRoleCode ?? 'KEPALA_UNIT');
    if (opts.unit) {
      setQaScopeType(opts.unit.unitType);
      setQaScopeUnitCode(opts.unit.code);
    } else {
      const sc = foundPos?.defaultScopeType ?? 'UNIVERSITAS';
      setQaScopeType(sc);
      setQaScopeUnitCode(findDefaultUnitForScope(sc));
    }
    setQaSkNumber(`SK/REK/2026/${Math.floor(Math.random() * 800 + 100)}`);
    setQaStartDate('2026-01-01');
    setQaEndDate('2030-01-01');
    setQaSignerName('Prof. Dr. H. Ahmad Fauzi, M.Sc.');
    setQaSignerTitle('Rektor Universitas Nusantara');
    setQaTupoksiText((foundPos?.defaultTupoksi ?? []).join('\n'));
    setQuickAssignOpen(true);
  }

  async function handleQuickAssignSubmit(e: FormEvent) {
    e.preventDefault();
    if (!qaEmployeeId) {
      showToast('error', 'Pilih pegawai yang akan ditugaskan terlebih dahulu.');
      return;
    }
    const chosenPos = positions.find((p) => p.code === qaPosCode);
    const chosenUnit = orgUnits.find((u) => u.code === qaScopeUnitCode);
    const tupoksiList = qaTupoksiText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    const res = await fetch(`${HRIS_API}/api/v1/employees/${qaEmployeeId}/positions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({
        positionCode: qaPosCode,
        positionName: chosenPos?.name ?? qaPosCode,
        roleCode: qaRoleCode,
        skNumber: qaSkNumber.trim(),
        scopeType: qaScopeType,
        scopeUnitId: chosenUnit?.code ?? null,
        scopeUnitName: chosenUnit?.name ?? 'Universitas',
        startDate: qaStartDate,
        endDate: qaEndDate.trim() ? qaEndDate.trim() : null,
        tupoksi: tupoksiList,
        signerName: qaSignerName.trim() || undefined,
        signerTitle: qaSignerTitle.trim() || undefined,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      setQuickAssignOpen(false);
      showToast(
        'success',
        `Pejabat ${chosenPos?.name ?? qaPosCode} berhasil ditetapkan & SK siap dicetak${
          data.webhookDelivered ? ' (tersinkron ke SIAKAD).' : '.'
        }`,
      );
      await loadAllData();
    } else {
      showToast('error', data.message ?? 'Gagal menetapkan pejabat struktural.');
    }
  }

  async function handleRevokePosition(employeeId: string, assignmentId?: string) {
    if (!assignmentId) return;
    const res = await fetch(
      `${HRIS_API}/api/v1/employees/${employeeId}/positions/${assignmentId}/revoke`,
      { method: 'PATCH', headers: authHeaders() },
    );
    const data = await res.json();
    if (res.ok) {
      showToast(
        'success',
        `SK jabatan berhasil dicabut${data.webhookDelivered ? ' & hak akses SIAKAD diperbarui.' : '.'}`,
      );
      await loadAllData();
    } else {
      showToast('error', data.message ?? 'Gagal mencabut SK jabatan.');
    }
  }

  async function submitHonor(employeeId: string, semesterCode: string, totalAmount: number) {
    const res = await fetch(`${HRIS_API}/api/v1/employees/${employeeId}/submit-honor`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ semesterCode, totalAmount }),
    });
    const data = await res.json();
    if (res.ok) {
      showToast(
        data.submitted ? 'success' : 'error',
        data.submitted
          ? `Pengajuan honor Rp ${Number(totalAmount).toLocaleString('id-ID')} terkirim ke Keuangan.`
          : 'Pengajuan gagal diterima aplikasi Keuangan (pastikan port 4003 aktif).',
      );
    } else {
      showToast('error', data.message ?? 'Gagal mengajukan honor.');
    }
  }

  async function handleSubmitHonor(e: FormEvent) {
    e.preventDefault();
    await submitHonor(honorEmployeeId, honorSemester.trim(), Number(honorAmount));
  }

  function formatRupiah(n: number): string {
    return `Rp ${Number(n || 0).toLocaleString('id-ID')}`;
  }

  function openCompEditor(comp: EmployeeCompensationDto) {
    setCompEditingId(comp.employeeId);
    setCompForm({
      baseSalary: String(comp.baseSalary),
      structuralAllowance: String(comp.structuralAllowance),
      functionalAllowance: String(comp.functionalAllowance),
      serdosAllowance: String(comp.serdosAllowance),
      familyAllowance: String(comp.familyAllowance),
      mealTransportAllowance: String(comp.mealTransportAllowance),
      honorPerSksRate: String(comp.honorPerSksRate),
      bpjsHealthDeduction: String(comp.bpjsHealthDeduction),
      bpjsEmploymentDeduction: String(comp.bpjsEmploymentDeduction),
      pph21RatePercent: String(comp.pph21RatePercent),
      otherDeduction: String(comp.otherDeduction),
      notes: comp.notes ?? '',
    });
  }

  function openCompEditorForEmployee(emp: EmployeeProfile) {
    const comp = compensations.find((c) => c.employeeId === emp.employeeId);
    if (comp) {
      openCompEditor(comp);
      return;
    }
    setCompEditingId(emp.employeeId);
    setCompForm({ ...EMPTY_COMP_FORM });
  }

  async function handleSaveCompensation(e: FormEvent) {
    e.preventDefault();
    if (!compEditingId) return;
    const res = await fetch(`${HRIS_API}/api/v1/payroll/compensations/${compEditingId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({
        baseSalary: Number(compForm.baseSalary || 0),
        structuralAllowance: Number(compForm.structuralAllowance || 0),
        functionalAllowance: Number(compForm.functionalAllowance || 0),
        serdosAllowance: Number(compForm.serdosAllowance || 0),
        familyAllowance: Number(compForm.familyAllowance || 0),
        mealTransportAllowance: Number(compForm.mealTransportAllowance || 0),
        honorPerSksRate: Number(compForm.honorPerSksRate || 0),
        bpjsHealthDeduction: Number(compForm.bpjsHealthDeduction || 0),
        bpjsEmploymentDeduction: Number(compForm.bpjsEmploymentDeduction || 0),
        pph21RatePercent: Number(compForm.pph21RatePercent || 0),
        otherDeduction: Number(compForm.otherDeduction || 0),
        notes: compForm.notes || undefined,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      showToast('success', 'Komponen gaji pegawai berhasil disimpan.');
      setCompEditingId(null);
      await loadAllData();
    } else {
      showToast('error', data.message || 'Gagal menyimpan komponen gaji.');
    }
  }

  async function handleAutoCalculateComp(employeeId: string) {
    const res = await fetch(`${HRIS_API}/api/v1/payroll/compensations/${employeeId}/auto-calculate`, {
      method: 'POST',
      headers: authHeaders(),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      showToast('success', 'Gaji & tunjangan dihitung otomatis dari jabatan aktif dan status dosen.');
      await loadAllData();
    } else {
      showToast('error', data.message || 'Gagal menghitung otomatis.');
    }
  }

  function openTariffEditor(tariff: PositionAllowanceTariffDto) {
    setTariffEditingCode(tariff.positionCode);
    setTariffForm({
      baseSalarySuggestion: String(tariff.baseSalarySuggestion),
      structuralAllowance: String(tariff.structuralAllowance),
      notes: tariff.notes ?? '',
    });
  }

  async function handleSaveTariff(e: FormEvent) {
    e.preventDefault();
    if (!tariffEditingCode) return;
    const res = await fetch(`${HRIS_API}/api/v1/payroll/allowance-tariffs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({
        positionCode: tariffEditingCode,
        baseSalarySuggestion: Number(tariffForm.baseSalarySuggestion || 0),
        structuralAllowance: Number(tariffForm.structuralAllowance || 0),
        notes: tariffForm.notes.trim() || undefined,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      showToast('success', 'Tarif tunjangan jabatan berhasil diperbarui.');
      setTariffEditingCode(null);
      await loadAllData();
    } else {
      showToast('error', data.message || 'Gagal menyimpan tarif tunjangan jabatan.');
    }
  }

  const currentTabMeta = NAV_ITEMS.find((n) => n.id === activeTab)!;

  return (
    <div className="app-shell">
      {/* Sidebar Navigasi */}
      <aside className={`sidebar ${printSkTarget ? 'no-print' : ''} ${sidebarOpen ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-mark">SP</div>
          <div>
            <div className="brand-title">SIMPEG Kampus</div>
            <div className="brand-sub">SDM, Arsip & SK Tupoksi</div>
          </div>
        </div>

        <div className="nav-section-label">Menu Utama</div>
        <nav className="nav-list">
          <button
            type="button"
            className={`nav-item ${activeTab === 'employees' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('employees');
              setSelectedEmployeeId(null);
              setSidebarOpen(false);
            }}
          >
            <IconUsers /> Daftar Pegawai
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === 'overview' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('overview');
              setSidebarOpen(false);
            }}
          >
            <IconDashboard /> Ringkasan SDM
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === 'positions' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('positions');
              setSidebarOpen(false);
            }}
          >
            <IconAward /> Tupoksi & Cetak SK
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === 'org-units' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('org-units');
              setSidebarOpen(false);
            }}
          >
            <IconBuilding /> Unit & Struktur Pejabat
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === 'bkd-honor' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('bkd-honor');
              setSidebarOpen(false);
            }}
          >
            <IconBook /> BKD & Honorarium
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === 'payroll' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('payroll');
              setSidebarOpen(false);
            }}
          >
            <IconWallet /> Gaji & Tunjangan
          </button>
        </nav>

        <div className="sidebar-footer">
          <div className="nav-section-label" style={{ padding: '4px 4px 2px' }}>
            Ekosistem Terhubung
          </div>
          <a className="eco-link" href="http://localhost:3100">
            <span>Portal SIAKAD</span>
            <span>:3100</span>
          </a>
          <a className="eco-link" href="http://localhost:3102">
            <span>Keuangan BAUK</span>
            <span>:3102</span>
          </a>
          <a className="eco-link" href="http://localhost:3103">
            <span>Portal PMB</span>
            <span>:3103</span>
          </a>
        </div>
      </aside>

      {/* Area Konten Utama */}
      <div className={`main-area ${printSkTarget ? 'no-print' : ''}`}>
        <header className="topbar no-print">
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
              <h1 className="page-title">{currentTabMeta.label}</h1>
              <p className="page-desc">{currentTabMeta.desc}</p>
            </div>
          </div>

          <div className="topbar-right">
            <span className={`badge ${dbMode === 'postgresql' ? 'badge-success' : 'badge-warning'}`}>
              {dbMode === 'postgresql'
                ? `PostgreSQL · ${minioEnabled ? 'MinIO S3 Aktif' : 'Lokal'}`
                : `Mode: ${dbMode}`}
            </span>
            {ssoUser ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleSsoLogout}
                title="Klik untuk keluar dari sesi SSO"
              >
                <IconShield size={14} />
                <span>
                  {ssoUser.name} ({ssoUser.roles[0] ?? 'HRIS'}) · Keluar
                </span>
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setSsoModalOpen(true)}
              >
                <IconShield size={14} /> Masuk SSO
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setCreateModalOpen(true)}
            >
              <IconPlus size={15} /> Tambah Pegawai
            </button>
          </div>
        </header>

        <main className="content">
          {loading && employees.length === 0 ? (
            <div className="card">Memuat data kepegawaian, arsip berkas, dan master tupoksi...</div>
          ) : null}

          {/* TAB 1: RINGKASAN SDM */}
          {activeTab === 'overview' && (
            <>
              <section className="kpi-grid">
                <div className="kpi-card">
                  <div className="kpi-label">Total Pegawai & Dosen</div>
                  <div className="kpi-value">{employees.length}</div>
                  <div className="kpi-sub">
                    {stats.activeCount} aktif · {stats.dosenCount} dosen / {stats.tendikCount} tendik
                  </div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Penugasan SK & Tupoksi</div>
                  <div className="kpi-value">{stats.totalAssignments}</div>
                  <div className="kpi-sub">Multi-jabatan siap cetak SK resmi</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Arsip Berkas Tersimpan</div>
                  <div className="kpi-value">{stats.totalDocs}</div>
                  <div className="kpi-sub">
                    {stats.verifiedDocs} berkas terverifikasi ({minioEnabled ? 'MinIO S3' : 'Lokal'})
                  </div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Realisasi Pertemuan BKD</div>
                  <div className="kpi-value">{stats.totalSessions}</div>
                  <div className="kpi-sub">Disinkronkan otomatis dari SIAKAD</div>
                </div>
              </section>

              <section className="grid-2">
                <div className="card">
                  <div className="card-header">
                    <h2 className="card-title">Sebaran Pegawai per Unit Organisasi</h2>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setActiveTab('org-units')}
                    >
                      Lihat Unit
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {orgUnits.map((unit) => {
                      const count = employees.filter((e) => e.homebaseUnitCode === unit.code).length;
                      const pct =
                        employees.length > 0 ? Math.round((count / employees.length) * 100) : 0;
                      return (
                        <div key={unit.id}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                            <span>
                              <strong>{unit.name}</strong> ({unit.unitType})
                            </span>
                            <span>
                              {count} pegawai ({pct}%)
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
                    <h2 className="card-title">SK Jabatan Aktif & Cetak Cepat</h2>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setActiveTab('positions')}
                    >
                      Semua SK & Tupoksi
                    </button>
                  </div>
                  {allAssignments.length === 0 ? (
                    <p style={{ fontSize: 13.5, color: 'var(--text-soft)' }}>
                      Belum ada penugasan SK.
                    </p>
                  ) : (
                    <div className="table-wrap">
                      <table className="table">
                        <thead>
                          <tr>
                            <th>Pegawai</th>
                            <th>Jabatan & No. SK</th>
                            <th>Aksi</th>
                          </tr>
                        </thead>
                        <tbody>
                          {allAssignments.slice(0, 5).map((item, idx) => (
                            <tr key={`${item.assignmentId ?? item.skNumber}-${idx}`}>
                              <td>
                                <strong>{item.employeeName}</strong>
                              </td>
                              <td>
                                <div>{item.positionName}</div>
                                <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>
                                  <code>{item.skNumber}</code> · {(item.tupoksi ?? []).length} tupoksi
                                </div>
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() =>
                                    setPrintSkTarget({ employee: item.employee, claim: item })
                                  }
                                >
                                  <IconPrinter size={14} /> Cetak SK
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </section>
            </>
          )}

          {/* TAB 2: DIREKTORI PEGAWAI */}
          {activeTab === 'employees' && !selectedEmployee && (
            <div className="card">
              <div className="card-header" style={{ alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
                <div>
                  <h2 className="card-title">Daftar Seluruh Pegawai &amp; Dosen</h2>
                  <p className="card-subtitle">
                    {filteredEmployees.length} dari {employees.length} pegawai ditampilkan. Klik baris
                    pegawai untuk membuka seluruh datanya.
                  </p>
                </div>
              </div>
              <div className="toolbar">
                <div className="search-box">
                  <IconSearch />
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nama, NIDN/NIP, NPWP, homebase, atau nomor SK..."
                  />
                </div>
                <div className="filter-group">
                  <select
                    className="select"
                    value={filterKind}
                    onChange={(e) => setFilterKind(e.target.value as 'ALL' | 'DOSEN' | 'TENDIK')}
                  >
                    <option value="ALL">Semua Jenis SDM</option>
                    <option value="DOSEN">Dosen</option>
                    <option value="TENDIK">Tenaga Kependidikan</option>
                  </select>
                  <select
                    className="select"
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value as 'ALL' | EmploymentStatus)}
                  >
                    <option value="ALL">Semua Status</option>
                    <option value="AKTIF">Aktif</option>
                    <option value="TUGAS_BELAJAR">Tugas Belajar</option>
                    <option value="CUTI">Cuti</option>
                    <option value="PENSIUN">Pensiun</option>
                    <option value="NON_AKTIF">Non-Aktif</option>
                  </select>
                </div>
              </div>

              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Pegawai & Foto</th>
                      <th>NIDN / NIP / NPWP</th>
                      <th>Homebase & Jabatan</th>
                      <th>Arsip Berkas</th>
                      <th>Status</th>
                      <th>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredEmployees.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          style={{ textAlign: 'center', color: 'var(--text-soft)', padding: 24 }}
                        >
                          Tidak ada pegawai yang cocok dengan filter pencarian.
                        </td>
                      </tr>
                    ) : (
                      filteredEmployees.map((emp) => {
                        const meta = STATUS_META[emp.employmentStatus] ?? STATUS_META.AKTIF;
                        const positionChips = Array.from(
                          new Map(
                            emp.activePositions.map((p) => [
                              `${p.positionName}|${p.scopeUnitName}`,
                              p,
                            ]),
                          ).values(),
                        );
                        return (
                          <tr
                            key={emp.employeeId}
                            className="row-click"
                            onClick={() => {
                              setSelectedEmployeeId(emp.employeeId);
                              setDrawerTab('profil');
                            }}
                          >
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                                <div className="avatar-circle">
                                  {emp.photoDocumentId ? (
                                    <img
                                      src={`${HRIS_API}/api/v1/employees/${emp.employeeId}/documents/${emp.photoDocumentId}/file`}
                                      alt={emp.fullNameWithTitles}
                                    />
                                  ) : (
                                    getInitials(emp.fullNameWithTitles)
                                  )}
                                </div>
                                <div style={{ minWidth: 210 }}>
                                  <strong style={{ whiteSpace: 'nowrap' }}>{emp.fullNameWithTitles}</strong>
                                  <div style={{ fontSize: 12, color: 'var(--text-soft)', marginTop: 2 }}>
                                    <span className="badge badge-neutral">
                                      {emp.employeeKind ?? 'DOSEN'}
                                    </span>{' '}
                                    {emp.highestEducation ? `· ${emp.highestEducation}` : ''}{' '}
                                    {emp.academicRank ? `· ${emp.academicRank}` : ''}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td>
                              <div>
                                <code>{emp.nidnOrNip}</code>
                              </div>
                              <div style={{ fontSize: 12, color: 'var(--text-soft)', marginTop: 3 }}>
                                NPWP: {emp.npwp ?? 'Belum diisi'}
                              </div>
                            </td>
                            <td>
                              <div style={{ fontSize: 12.5, fontWeight: 600 }}>
                                {emp.homebaseUnitName ?? emp.homebaseUnitCode ?? 'Belum diatur'}
                              </div>
                              <div className="role-chip-list" style={{ marginTop: 4 }}>
                                {positionChips.length > 0 ? (
                                  positionChips.map((pos) => (
                                    <span
                                      key={pos.assignmentId ?? pos.skNumber}
                                      className={`badge ${pos.isPrimarySalary ? 'badge-success' : 'badge-info'}`}
                                    >
                                      {pos.positionName}
                                      {pos.isPrimarySalary ? ' • SK Utama' : ''}
                                    </span>
                                  ))
                                ) : (
                                  <span style={{ fontSize: 12, color: 'var(--text-soft)' }}>
                                    Belum ada SK
                                  </span>
                                )}
                              </div>
                            </td>
                            <td>
                              <span
                                className={`badge ${
                                  (emp.documentCount ?? 0) > 0 ? 'badge-success' : 'badge-warning'
                                }`}
                              >
                                {emp.verifiedDocumentCount ?? 0}/{emp.documentCount ?? 0} Berkas
                              </span>
                            </td>
                            <td>
                              <span className={`badge ${meta.badgeClass}`}>{meta.label}</span>
                            </td>
                            <td>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => {
                                  setSelectedEmployeeId(emp.employeeId);
                                  setDrawerTab('profil');
                                }}
                              >
                                Buka Detail →
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: TUPOKSI & CETAK SK */}
          {activeTab === 'positions' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              <section className="card">
                <div className="card-header">
                  <h2 className="card-title">Penugasan SK Jabatan, Tupoksi & Cetak Resmi</h2>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => setActiveTab('employees')}
                  >
                    Terbitkan SK via Direktori Pegawai
                  </button>
                </div>
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Pemegang Jabatan</th>
                        <th>Jabatan & No. SK</th>
                        <th>Ringkasan Tupoksi SK</th>
                        <th>Masa Berlaku</th>
                        <th>Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {allAssignments.map((item, idx) => (
                        <tr key={`${item.assignmentId ?? item.skNumber}-${idx}`}>
                          <td>
                            <strong>{item.employeeName}</strong>
                            <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>
                              {item.scopeType} · {item.scopeUnitName}
                            </div>
                          </td>
                          <td>
                            <div>
                              <strong>{item.positionName}</strong>{' '}
                              <span className="badge badge-info">{item.roleCode}</span>
                            </div>
                            <div style={{ marginTop: 3 }}>
                              <code>{item.skNumber}</code>
                            </div>
                          </td>
                          <td style={{ maxWidth: 320 }}>
                            {(item.tupoksi ?? []).length === 0 ? (
                              <span style={{ fontSize: 12.5, color: 'var(--text-soft)' }}>
                                Belum ada uraian tupoksi.
                              </span>
                            ) : (
                              <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12.5, color: 'var(--text-muted)' }}>
                                {(item.tupoksi ?? []).slice(0, 2).map((t, i) => (
                                  <li key={i}>{t}</li>
                                ))}
                                {(item.tupoksi ?? []).length > 2 && (
                                  <li>+{(item.tupoksi ?? []).length - 2} butir tupoksi lainnya</li>
                                )}
                              </ul>
                            )}
                          </td>
                          <td style={{ fontSize: 12.5 }}>
                            {item.startDate ?? '-'} s.d. {item.endDate ?? 'Berlaku Tetap'}
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() =>
                                  setPrintSkTarget({ employee: item.employee, claim: item })
                                }
                              >
                                <IconPrinter size={14} /> Cetak SK
                              </button>
                              {item.assignmentId && (
                                <>
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => openEditTupoksiModal(item.employeeId, item)}
                                  >
                                    <IconEdit size={14} /> Tupoksi
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-danger-outline btn-sm"
                                    onClick={() =>
                                      void handleRevokePosition(item.employeeId, item.assignmentId)
                                    }
                                  >
                                    Cabut
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="card">
                <div className="card-header">
                  <h2 className="card-title">Master Jabatan, Tupoksi Default & Ekuivalensi BKD</h2>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => openPositionMasterModal()}
                  >
                    <IconPlus size={14} /> Tambah Master Jabatan
                  </button>
                </div>
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Jabatan & Kode</th>
                        <th>Kategori & BKD</th>
                        <th>Tupoksi Default Jabatan</th>
                        <th>Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {positions.map((pos) => (
                        <tr key={pos.id}>
                          <td>
                            <strong>{pos.name}</strong>
                            <div style={{ marginTop: 3, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                              <code>{pos.code}</code>
                              {pos.defaultRoleCode && (
                                <span className="badge badge-info">{pos.defaultRoleCode}</span>
                              )}
                            </div>
                            {pos.parentPositionCode && (
                              <div style={{ fontSize: 11.5, color: 'var(--text-soft)', marginTop: 3 }}>
                                Lapor ke: <code>{pos.parentPositionCode}</code>
                              </div>
                            )}
                          </td>
                          <td>
                            <span className={`badge ${pos.isStructural ? 'badge-info' : 'badge-neutral'}`}>
                              {pos.isStructural ? 'Struktural' : 'Fungsional'}
                            </span>
                            <div style={{ fontSize: 12, color: 'var(--text-soft)', marginTop: 4 }}>
                              Cakupan: <strong>{pos.defaultScopeType ?? 'UNIT'}</strong>
                            </div>
                            <div style={{ fontSize: 12.5, marginTop: 2 }}>
                              {pos.bkdSksEquivalence} SKS BKD
                            </div>
                          </td>
                          <td style={{ maxWidth: 420 }}>
                            {pos.defaultTupoksi.length === 0 ? (
                              <span style={{ fontSize: 12.5, color: 'var(--text-soft)' }}>
                                Belum diatur
                              </span>
                            ) : (
                              <ol style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: 'var(--text-muted)' }}>
                                {pos.defaultTupoksi.map((t, i) => (
                                  <li key={i}>{t}</li>
                                ))}
                              </ol>
                            )}
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => openPositionMasterModal(pos)}
                              >
                                <IconEdit size={14} /> Ubah
                              </button>
                              <button
                                type="button"
                                className="btn btn-danger-outline btn-sm"
                                onClick={() => void handleDeletePositionMaster(pos)}
                                aria-label={`Hapus ${pos.name}`}
                              >
                                <IconTrash size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {/* TAB 4: UNIT ORGANISASI & STRUKTUR PEJABAT */}
          {activeTab === 'org-units' && (
            <OrgStructureSection
              orgUnits={orgUnits}
              employees={employees}
              positions={positions}
              allAssignments={allAssignments}
              hrisApiBase={HRIS_API}
              onOpenUnitModal={openUnitModal}
              onOpenAutoGenerate={() => setAutoGenModalOpen(true)}
              onDeleteUnit={(u) => void handleDeleteOrgUnit(u)}
              onOpenQuickAssign={openQuickAssignModal}
              onPrintSk={(employee, claim) => setPrintSkTarget({ employee, claim })}
              onRevokeSk={(empId, assignId) => void handleRevokePosition(empId, assignId)}
              onSelectEmployee={(empId) => {
                setActiveTab('employees');
                setSelectedEmployeeId(empId);
                setDrawerTab('sk');
              }}
            />
          )}

          {/* TAB 5: BKD & PENGAJUAN HONOR */}
          {activeTab === 'bkd-honor' && (
            <section className="grid-2">
              <div className="card">
                <div className="card-header">
                  <h2 className="card-title">Realisasi Mengajar Dosen (dari SIAKAD)</h2>
                </div>
                {realizations.length === 0 ? (
                  <p style={{ fontSize: 13.5, color: 'var(--text-soft)' }}>
                    Belum ada catatan realisasi mengajar dari SIAKAD. Catat presensi pertemuan di SIAKAD
                    untuk menyinkronkan BKD ke sini.
                  </p>
                ) : (
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>ID Pegawai</th>
                          <th>Semester</th>
                          <th>Mata Kuliah</th>
                          <th>SKS</th>
                          <th>Pertemuan</th>
                        </tr>
                      </thead>
                      <tbody>
                        {realizations.map((r, i) => (
                          <tr key={`${r.employeeId}-${r.courseCode}-${i}`}>
                            <td>
                              <code>{r.employeeId}</code>
                            </td>
                            <td>{r.semesterCode}</td>
                            <td>
                              <strong>{r.courseCode}</strong>
                            </td>
                            <td>{r.sks} SKS</td>
                            <td>{r.sessionsCompleted}x</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="card">
                <div className="card-header">
                  <h2 className="card-title">Ajukan Pencairan Honor ke Keuangan</h2>
                </div>
                <form
                  onSubmit={handleSubmitHonor}
                  style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
                >
                  <div className="field">
                    <label htmlFor="honor-emp">Pilih Dosen / Pegawai</label>
                    <select
                      id="honor-emp"
                      className="select"
                      value={honorEmployeeId}
                      onChange={(e) => setHonorEmployeeId(e.target.value)}
                    >
                      {employees.map((e) => (
                        <option key={e.employeeId} value={e.employeeId}>
                          {e.fullNameWithTitles} ({e.nidnOrNip})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-grid">
                    <div className="field">
                      <label htmlFor="honor-sem">Kode Semester</label>
                      <input
                        id="honor-sem"
                        className="input"
                        required
                        value={honorSemester}
                        onChange={(e) => setHonorSemester(e.target.value)}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="honor-amt">Nominal Honorarium (Rp)</label>
                      <input
                        id="honor-amt"
                        className="input"
                        required
                        type="number"
                        min={100000}
                        step={50000}
                        value={honorAmount}
                        onChange={(e) => setHonorAmount(e.target.value)}
                      />
                    </div>
                  </div>
                  <button type="submit" className="btn btn-primary">
                    Kirim Pengajuan Honor via REST ke Keuangan
                  </button>
                </form>
              </div>
            </section>
          )}

          {/* TAB 6: GAJI, TUNJANGAN & POTONGAN (SLIP DITERBITKAN BAUK) */}
          {activeTab === 'payroll' && (() => {
            const totalGross = compensations.reduce((a, c) => a + c.estimatedGross, 0);
            const totalNet = compensations.reduce((a, c) => a + c.estimatedNet, 0);
            const totalDed = compensations.reduce((a, c) => a + c.estimatedDeductions, 0);
            const editingEmployee = employees.find((e) => e.employeeId === compEditingId);
            const editingHasSkSalary = Boolean(editingEmployee && editingEmployee.activePositions.length > 0);
            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                <section className="kpi-grid">
                  <div className="kpi-card">
                    <div className="kpi-label">Pegawai Terdata</div>
                    <div className="kpi-value">{compensations.length}</div>
                    <div className="kpi-sub">Pegawai aktif dengan komponen gaji</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-label">Estimasi Bruto per Bulan</div>
                    <div className="kpi-value" style={{ fontSize: 23 }}>{formatRupiah(totalGross)}</div>
                    <div className="kpi-sub">Pendapatan sebelum potongan</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-label">Estimasi Potongan</div>
                    <div className="kpi-value" style={{ fontSize: 23 }}>{formatRupiah(totalDed)}</div>
                    <div className="kpi-sub">BPJS Kesehatan, BPJS TK, dan PPh21</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-label">Estimasi Gaji Bersih</div>
                    <div className="kpi-value" style={{ fontSize: 23 }}>{formatRupiah(totalNet)}</div>
                    <div className="kpi-sub">Take home pay sebelum honor SKS</div>
                  </div>
                </section>

                <div className="card" style={{ borderLeft: '4px solid var(--brand-600)', background: 'var(--surface-muted)' }}>
                  <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                    <IconWallet />
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 14 }}>SIMPEG mengelola gaji, BAUK menerbitkan slip</div>
                      <p className="card-subtitle" style={{ marginTop: 4 }}>
                        Biro Kepegawaian menginput gaji pokok, tunjangan, dan potongan saat rekrutmen atau perubahan SK.
                        Pembuatan, persetujuan, pembayaran, dan cetak slip gaji dilakukan oleh BAUK Keuangan pada portal
                        keuangan menu <strong>Slip Gaji Pegawai</strong>.
                      </p>
                    </div>
                  </div>
                </div>

                <section className="card">
                  <div className="card-header" style={{ alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
                    <div>
                      <h2 className="card-title">Komponen Gaji & Tunjangan Pegawai</h2>
                      <p className="card-subtitle">Atur gaji pokok, tunjangan struktural/fungsional/Serdos, potongan BPJS & PPh21 per pegawai. Nilai tunjangan struktural bisa dihitung otomatis dari SK jabatan aktif.</p>
                    </div>
                  </div>
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Pegawai</th>
                          <th>Gaji Pokok</th>
                          <th>Tunjangan (Strukt/Fungs/Serdos)</th>
                          <th>Potongan (BPJS+PPh21)</th>
                          <th>Estimasi Neto</th>
                          <th>Aksi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {compensations.map((c) => (
                          <tr key={c.employeeId}>
                            <td>
                              <div style={{ fontWeight: 600 }}>{c.employeeName}</div>
                              <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>{c.employeeKind} · {c.nidnOrNip}</div>
                              {c.activePositionNames.length > 0 && <div style={{ fontSize: 11.5, color: 'var(--brand-700)', marginTop: 2 }}>{Array.from(new Set(c.activePositionNames)).join(', ')}</div>}
                            </td>
                            <td style={{ whiteSpace: 'nowrap' }}>{formatRupiah(c.baseSalary)}</td>
                            <td>
                              <div style={{ fontSize: 12.5 }}>Struktural: {formatRupiah(c.structuralAllowance)}</div>
                              {c.skSalaries.length > 0 && (
                                <div style={{ fontSize: 11.5, color: 'var(--text-soft)' }}>
                                  {c.skSalaries.map((sk) => `${sk.isPrimarySalary ? 'Utama' : 'Tambahan'} ${sk.skNumber}: ${formatRupiah(sk.monthlySalaryAmount)}`).join(' · ')}
                                </div>
                              )}
                              <div style={{ fontSize: 12.5 }}>Fungsional: {formatRupiah(c.functionalAllowance)}</div>
                              <div style={{ fontSize: 12.5 }}>Serdos: {formatRupiah(c.serdosAllowance)}</div>
                              <div style={{ fontSize: 12.5, color: 'var(--text-soft)' }}>Keluarga+Transport: {formatRupiah(c.familyAllowance + c.mealTransportAllowance)}</div>
                            </td>
                            <td>
                              <div style={{ fontSize: 12.5 }}>BPJS Kes: {formatRupiah(c.bpjsHealthDeduction)}</div>
                              <div style={{ fontSize: 12.5 }}>BPJS TK: {formatRupiah(c.bpjsEmploymentDeduction)}</div>
                              <div style={{ fontSize: 12.5 }}>PPh21: {c.pph21RatePercent}%</div>
                            </td>
                            <td><strong>{formatRupiah(c.estimatedNet)}</strong><div style={{ fontSize: 11.5, color: 'var(--text-soft)' }}>Bruto {formatRupiah(c.estimatedGross)}</div></td>
                            <td>
                              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                <button type="button" className="btn btn-secondary btn-sm" onClick={() => openCompEditor(c)}><IconEdit size={14} /> Ubah</button>
                                <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleAutoCalculateComp(c.employeeId)}>Hitung Otomatis</button>
                              </div>
                            </td>
                          </tr>
                        ))}
                        {compensations.length === 0 && (
                          <tr><td colSpan={6} style={{ color: 'var(--text-soft)', fontSize: 13.5 }}>Belum ada data kompensasi. Data akan muncul setelah pegawai terdaftar.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>

                {compEditingId && (
                  <section className="card">
                    <div className="card-header">
                      <div>
                        <h2 className="card-title">Ubah Komponen Gaji</h2>
                        <p className="card-subtitle">{compensations.find((c) => c.employeeId === compEditingId)?.employeeName}</p>
                      </div>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setCompEditingId(null)}>Tutup</button>
                    </div>
                    <form onSubmit={handleSaveCompensation}>
                      <div className="form-grid">
                        <div className="field"><label>Gaji Pokok (Rp)</label><input className="input" type="number" disabled={editingHasSkSalary} value={compForm.baseSalary} onChange={(e) => setCompForm((p) => ({ ...p, baseSalary: e.target.value }))} />{editingHasSkSalary && <small style={{ color: 'var(--text-soft)' }}>Diatur per SK pada Detail Pegawai.</small>}</div>
                        <div className="field"><label>Tunjangan Struktural (Rp)</label><input className="input" type="number" disabled={editingHasSkSalary} value={compForm.structuralAllowance} onChange={(e) => setCompForm((p) => ({ ...p, structuralAllowance: e.target.value }))} />{editingHasSkSalary && <small style={{ color: 'var(--text-soft)' }}>Jumlah seluruh SK tambahan.</small>}</div>
                        <div className="field"><label>Tunjangan Fungsional/Jab. Akademik (Rp)</label><input className="input" type="number" value={compForm.functionalAllowance} onChange={(e) => setCompForm((p) => ({ ...p, functionalAllowance: e.target.value }))} /></div>
                        <div className="field"><label>Tunjangan Serdos (Rp)</label><input className="input" type="number" value={compForm.serdosAllowance} onChange={(e) => setCompForm((p) => ({ ...p, serdosAllowance: e.target.value }))} /></div>
                        <div className="field"><label>Tunjangan Keluarga (Rp)</label><input className="input" type="number" value={compForm.familyAllowance} onChange={(e) => setCompForm((p) => ({ ...p, familyAllowance: e.target.value }))} /></div>
                        <div className="field"><label>Tunjangan Makan/Transport (Rp)</label><input className="input" type="number" value={compForm.mealTransportAllowance} onChange={(e) => setCompForm((p) => ({ ...p, mealTransportAllowance: e.target.value }))} /></div>
                        <div className="field"><label>Honor per SKS Mengajar (Rp)</label><input className="input" type="number" value={compForm.honorPerSksRate} onChange={(e) => setCompForm((p) => ({ ...p, honorPerSksRate: e.target.value }))} /></div>
                        <div className="field"><label>Potongan BPJS Kesehatan (Rp)</label><input className="input" type="number" value={compForm.bpjsHealthDeduction} onChange={(e) => setCompForm((p) => ({ ...p, bpjsHealthDeduction: e.target.value }))} /></div>
                        <div className="field"><label>Potongan BPJS Ketenagakerjaan (Rp)</label><input className="input" type="number" value={compForm.bpjsEmploymentDeduction} onChange={(e) => setCompForm((p) => ({ ...p, bpjsEmploymentDeduction: e.target.value }))} /></div>
                        <div className="field"><label>PPh21 (%)</label><input className="input" type="number" step="0.1" value={compForm.pph21RatePercent} onChange={(e) => setCompForm((p) => ({ ...p, pph21RatePercent: e.target.value }))} /></div>
                        <div className="field"><label>Potongan Lainnya (Rp)</label><input className="input" type="number" value={compForm.otherDeduction} onChange={(e) => setCompForm((p) => ({ ...p, otherDeduction: e.target.value }))} /></div>
                        <div className="field full"><label>Catatan</label><input className="input" value={compForm.notes} onChange={(e) => setCompForm((p) => ({ ...p, notes: e.target.value }))} placeholder="Contoh: Penyesuaian SK struktural / kenaikan berkala" /></div>
                      </div>
                      <div style={{ marginTop: 14, display: 'flex', gap: 8 }}>
                        <button type="submit" className="btn btn-primary">Simpan Komponen Gaji</button>
                        <button type="button" className="btn btn-secondary" onClick={() => setCompEditingId(null)}>Batal</button>
                      </div>
                    </form>
                  </section>
                )}

                <section className="card">
                  <div className="card-header">
                    <div>
                      <h2 className="card-title">Referensi Standar Tunjangan Jabatan</h2>
                      <p className="card-subtitle">Acuan nominal tunjangan struktural per jabatan (dari master jabatan & tarif bawaan migrasi). Dipakai saat "Hitung Otomatis".</p>
                    </div>
                  </div>
                  <div className="table-wrap">
                    <table className="table">
                      <thead><tr><th>Jabatan</th><th>Jenis</th><th>Saran Gaji Pokok</th><th>Tunj. Struktural</th><th>Catatan</th><th>Aksi</th></tr></thead>
                      <tbody>
                        {allowanceTariffs.map((t) => (
                          <tr key={t.positionCode}>
                            <td><strong>{t.positionName}</strong><div style={{ fontSize: 11.5, color: 'var(--text-soft)' }}><code>{t.positionCode}</code></div></td>
                            <td>{t.isStructural ? <span className="badge badge-info">Struktural</span> : <span className="badge badge-neutral">Fungsional</span>}</td>
                            <td style={{ whiteSpace: 'nowrap' }}>{formatRupiah(t.baseSalarySuggestion)}</td>
                            <td style={{ whiteSpace: 'nowrap' }}>{formatRupiah(t.structuralAllowance)}</td>
                            <td style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{t.notes || '-'}</td>
                            <td>
                              <button type="button" className="btn btn-secondary btn-sm" onClick={() => openTariffEditor(t)}>
                                <IconEdit size={14} /> Ubah
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {tariffEditingCode && (
                    <form onSubmit={handleSaveTariff} style={{ marginTop: 18, paddingTop: 18, borderTop: '1px solid var(--line)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 14 }}>
                            Ubah Tarif: {allowanceTariffs.find((t) => t.positionCode === tariffEditingCode)?.positionName ?? tariffEditingCode}
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>
                            <code>{tariffEditingCode}</code>
                          </div>
                        </div>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setTariffEditingCode(null)}>Tutup</button>
                      </div>
                      <div className="form-grid">
                        <div className="field">
                          <label>Saran Gaji Pokok (Rp)</label>
                          <input className="input" type="number" min={0} value={tariffForm.baseSalarySuggestion} onChange={(e) => setTariffForm((p) => ({ ...p, baseSalarySuggestion: e.target.value }))} />
                        </div>
                        <div className="field">
                          <label>Tunjangan Struktural (Rp)</label>
                          <input className="input" type="number" min={0} value={tariffForm.structuralAllowance} onChange={(e) => setTariffForm((p) => ({ ...p, structuralAllowance: e.target.value }))} />
                        </div>
                        <div className="field full">
                          <label>Catatan</label>
                          <input className="input" value={tariffForm.notes} onChange={(e) => setTariffForm((p) => ({ ...p, notes: e.target.value }))} placeholder="Contoh: Penyesuaian tarif tunjangan jabatan 2026" />
                        </div>
                      </div>
                      <div style={{ marginTop: 12, display: 'flex', gap: 8 }}>
                        <button type="submit" className="btn btn-primary">Simpan Tarif</button>
                        <button type="button" className="btn btn-secondary" onClick={() => setTariffEditingCode(null)}>Batal</button>
                      </div>
                    </form>
                  )}
                </section>
              </div>
            );
          })()}
          {/* HALAMAN DETAIL PEGAWAI: SELURUH DATA TERKAIT SATU PEGAWAI */}
          {activeTab === 'employees' && selectedEmployee && (
            <section className="employee-detail no-print">
              <div className="detail-toolbar">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setSelectedEmployeeId(null)}
                >
                  ← Kembali ke Daftar Pegawai
                </button>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDrawerTab('profil')}>
                    <IconEdit size={14} /> Ubah Biodata
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDrawerTab('berkas')}>
                    <IconUpload size={14} /> Unggah Berkas
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDrawerTab('sk')}>
                    <IconAward size={14} /> Terbitkan SK
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDrawerTab('gaji')}>
                    <IconWallet size={14} /> Atur Gaji
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDrawerTab('bkd')}>
                    <IconBook size={14} /> BKD & Honor
                  </button>
                </div>
              </div>

              <header className="detail-hero">
                <div className="avatar-circle" style={{ width: 64, height: 64, fontSize: 20 }}>
                  {selectedEmployee.photoDocumentId ? (
                    <img
                      src={`${HRIS_API}/api/v1/employees/${selectedEmployee.employeeId}/documents/${selectedEmployee.photoDocumentId}/file`}
                      alt={selectedEmployee.fullNameWithTitles}
                    />
                  ) : (
                    getInitials(selectedEmployee.fullNameWithTitles)
                  )}
                </div>
                <div style={{ flex: 1, minWidth: 240 }}>
                  <h2 style={{ margin: 0, fontSize: 20 }}>{selectedEmployee.fullNameWithTitles}</h2>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      flexWrap: 'wrap',
                      marginTop: 6,
                    }}
                  >
                    <span className="badge badge-neutral">
                      {selectedEmployee.employeeKind ?? 'DOSEN'}
                    </span>
                    <span
                      className={`badge ${
                        (STATUS_META[selectedEmployee.employmentStatus] ?? STATUS_META.AKTIF)
                          .badgeClass
                      }`}
                    >
                      {(STATUS_META[selectedEmployee.employmentStatus] ?? STATUS_META.AKTIF).label}
                    </span>
                    <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                      NIDN/NIP <code>{selectedEmployee.nidnOrNip}</code> ·{' '}
                      {selectedEmployee.homebaseUnitName ?? 'Tanpa Homebase'}
                    </span>
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-soft)', marginTop: 4 }}>
                    {[
                      selectedEmployee.email,
                      selectedEmployee.phoneNumber,
                      selectedEmployee.employmentType,
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Kontak belum diisi'}
                  </div>
                </div>
                <div className="detail-metrics">
                  <div>
                    <strong>
                      {selectedEmployee.verifiedDocumentCount ?? 0}/
                      {selectedEmployee.documentCount ?? 0}
                    </strong>
                    <span>Berkas</span>
                  </div>
                  <div>
                    <strong>{selectedEmployee.activePositions.length}</strong>
                    <span>SK Aktif</span>
                  </div>
                  <div>
                    <strong>
                      {formatRupiah(
                        compensations.find(
                          (c) => c.employeeId === selectedEmployee.employeeId,
                        )?.estimatedNet ?? 0,
                      )}
                    </strong>
                    <span>Gaji Bersih</span>
                  </div>
                </div>
              </header>

              <div className="detail-body">
              <div className="pill-tabs">
                <button
                  type="button"
                  className={`pill-tab ${drawerTab === 'profil' ? 'active' : ''}`}
                  onClick={() => setDrawerTab('profil')}
                >
                  Biodata & Keuangan
                </button>
                <button
                  type="button"
                  className={`pill-tab ${drawerTab === 'berkas' ? 'active' : ''}`}
                  onClick={() => setDrawerTab('berkas')}
                >
                  Arsip Berkas ({employeeDocs.length})
                </button>
                <button
                  type="button"
                  className={`pill-tab ${drawerTab === 'sk' ? 'active' : ''}`}
                  onClick={() => setDrawerTab('sk')}
                >
                  SK & Tupoksi ({selectedEmployee.activePositions.length})
                </button>
                <button
                  type="button"
                  className={`pill-tab ${drawerTab === 'gaji' ? 'active' : ''}`}
                  onClick={() => setDrawerTab('gaji')}
                >
                  Gaji & Tunjangan
                </button>
                <button
                  type="button"
                  className={`pill-tab ${drawerTab === 'bkd' ? 'active' : ''}`}
                  onClick={() => setDrawerTab('bkd')}
                >
                  BKD & Honor
                </button>
              </div>

              {/* SUB-TAB 1: BIODATA LENGKAP & STATUS */}
              {drawerTab === 'profil' && (
                <>
                  <div className="card" style={{ padding: 14 }}>
                    <div
                      style={{
                        fontSize: 12.5,
                        fontWeight: 600,
                        color: 'var(--text-muted)',
                        marginBottom: 8,
                      }}
                    >
                      Status Kepegawaian (Otomatis Sinkron ke SIAKAD)
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {(Object.keys(STATUS_META) as EmploymentStatus[]).map((st) => (
                        <button
                          key={st}
                          type="button"
                          className={`btn btn-sm ${
                            selectedEmployee.employmentStatus === st
                              ? 'btn-primary'
                              : 'btn-secondary'
                          }`}
                          onClick={() => void handleUpdateStatus(selectedEmployee.employeeId, st)}
                        >
                          {STATUS_META[st].label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <form onSubmit={handleSaveProfile} className="card" style={{ padding: 16 }}>
                    <h3 style={{ margin: '0 0 12px', fontSize: 15 }}>
                      Biodata Lengkap, Kepangkatan, NPWP, BPJS & Rekening
                    </h3>
                    <div className="form-grid">
                      <div className="field full">
                        <label>Nama Lengkap & Gelar</label>
                        <input
                          className="input"
                          required
                          value={editForm.fullNameWithTitles ?? ''}
                          onChange={(e) =>
                            setEditForm({ ...editForm, fullNameWithTitles: e.target.value })
                          }
                        />
                      </div>
                      <div className="field">
                        <label>Email Kampus</label>
                        <input
                          type="email"
                          className="input"
                          required
                          value={editForm.email ?? ''}
                          onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                        />
                      </div>
                      <div className="field">
                        <label>No. HP / WhatsApp</label>
                        <input
                          className="input"
                          placeholder="081234567890"
                          value={editForm.phoneNumber ?? ''}
                          onChange={(e) =>
                            setEditForm({ ...editForm, phoneNumber: e.target.value })
                          }
                        />
                      </div>
                      <div className="field">
                        <label>NIK KTP (16 Digit)</label>
                        <input
                          className="input"
                          required
                          minLength={16}
                          maxLength={16}
                          value={editForm.nik ?? ''}
                          onChange={(e) => setEditForm({ ...editForm, nik: e.target.value })}
                        />
                      </div>
                      <div className="field">
                        <label>NPWP</label>
                        <input
                          className="input"
                          placeholder="09.254.294.3-424.000"
                          value={editForm.npwp ?? ''}
                          onChange={(e) => setEditForm({ ...editForm, npwp: e.target.value })}
                        />
                      </div>
                      <div className="field">
                        <label>NIDN / NIDK</label>
                        <input
                          className="input"
                          value={editForm.nidnOrNip ?? ''}
                          onChange={(e) => setEditForm({ ...editForm, nidnOrNip: e.target.value })}
                        />
                      </div>
                      <div className="field">
                        <label>NIP / NUPTK</label>
                        <input
                          className="input"
                          placeholder="198501012015041001"
                          value={editForm.nip ?? ''}
                          onChange={(e) => setEditForm({ ...editForm, nip: e.target.value })}
                        />
                      </div>
                      <div className="field">
                        <label>Tempat Lahir</label>
                        <input
                          className="input"
                          value={editForm.placeOfBirth ?? ''}
                          onChange={(e) =>
                            setEditForm({ ...editForm, placeOfBirth: e.target.value })
                          }
                        />
                      </div>
                      <div className="field">
                        <label>Tanggal Lahir</label>
                        <input
                          type="date"
                          className="input"
                          value={editForm.dateOfBirth ?? ''}
                          onChange={(e) =>
                            setEditForm({ ...editForm, dateOfBirth: e.target.value })
                          }
                        />
                      </div>
                      <div className="field">
                        <label>Jenis Kelamin</label>
                        <select
                          className="select"
                          value={editForm.gender ?? 'L'}
                          onChange={(e) => setEditForm({ ...editForm, gender: e.target.value })}
                        >
                          <option value="L">Laki-laki</option>
                          <option value="P">Perempuan</option>
                        </select>
                      </div>
                      <div className="field">
                        <label>Agama</label>
                        <input
                          className="input"
                          value={editForm.religion ?? ''}
                          onChange={(e) => setEditForm({ ...editForm, religion: e.target.value })}
                        />
                      </div>
                      <div className="field">
                        <label>Kategori SDM</label>
                        <select
                          className="select"
                          value={editForm.employeeKind ?? 'DOSEN'}
                          onChange={(e) =>
                            setEditForm({ ...editForm, employeeKind: e.target.value })
                          }
                        >
                          <option value="DOSEN">Dosen</option>
                          <option value="TENDIK">Tenaga Kependidikan</option>
                        </select>
                      </div>
                      <div className="field">
                        <label>Ikatan Kerja</label>
                        <select
                          className="select"
                          value={editForm.employmentType ?? 'TETAP_YAYASAN'}
                          onChange={(e) =>
                            setEditForm({ ...editForm, employmentType: e.target.value })
                          }
                        >
                          <option value="PNS">PNS / DPK</option>
                          <option value="PPPK">PPPK</option>
                          <option value="TETAP_YAYASAN">Dosen / Pegawai Tetap Yayasan</option>
                          <option value="KONTRAK">Kontrak / LB</option>
                        </select>
                      </div>
                      <div className="field">
                        <label>Unit Homebase</label>
                        <select
                          className="select"
                          value={editForm.homebaseUnitCode ?? 'prodi-ti'}
                          onChange={(e) =>
                            setEditForm({ ...editForm, homebaseUnitCode: e.target.value })
                          }
                        >
                          {orgUnits.map((u) => (
                            <option key={u.id} value={u.code}>
                              {u.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="field">
                        <label>Jabatan Fungsional</label>
                        <select
                          className="select"
                          value={editForm.academicRank ?? 'Lektor'}
                          onChange={(e) =>
                            setEditForm({ ...editForm, academicRank: e.target.value })
                          }
                        >
                          <option value="Tenaga Pengajar">Tenaga Pengajar</option>
                          <option value="Asisten Ahli">Asisten Ahli</option>
                          <option value="Lektor">Lektor</option>
                          <option value="Lektor Kepala">Lektor Kepala</option>
                          <option value="Guru Besar">Guru Besar</option>
                          <option value="Tenaga Administrasi">Tenaga Administrasi</option>
                        </select>
                      </div>
                      <div className="field">
                        <label>Pangkat / Golongan</label>
                        <input
                          className="input"
                          placeholder="III/c - Penata"
                          value={editForm.golonganPangkat ?? ''}
                          onChange={(e) =>
                            setEditForm({ ...editForm, golonganPangkat: e.target.value })
                          }
                        />
                      </div>
                      <div className="field">
                        <label>Pendidikan Tertinggi</label>
                        <select
                          className="select"
                          value={editForm.highestEducation ?? 'S2'}
                          onChange={(e) =>
                            setEditForm({ ...editForm, highestEducation: e.target.value })
                          }
                        >
                          <option value="S3">S3 / Doktor</option>
                          <option value="S2">S2 / Magister</option>
                          <option value="Profesi">Profesi / Spesialis</option>
                          <option value="S1">S1 / Sarjana</option>
                          <option value="D3">D3 / Diploma</option>
                          <option value="SMA">SMA / SMK</option>
                        </select>
                      </div>
                      <div className="field">
                        <label>Bidang Keilmuan</label>
                        <input
                          className="input"
                          placeholder="Ilmu Komputer"
                          value={editForm.studyField ?? ''}
                          onChange={(e) =>
                            setEditForm({ ...editForm, studyField: e.target.value })
                          }
                        />
                      </div>
                      <div className="field">
                        <label>No. Sertifikat Pendidik (Serdos)</label>
                        <input
                          className="input"
                          value={editForm.serdosNumber ?? ''}
                          onChange={(e) =>
                            setEditForm({ ...editForm, serdosNumber: e.target.value })
                          }
                        />
                      </div>
                      <div className="field">
                        <label>No. BPJS Kesehatan</label>
                        <input
                          className="input"
                          value={editForm.bpjsKesehatan ?? ''}
                          onChange={(e) =>
                            setEditForm({ ...editForm, bpjsKesehatan: e.target.value })
                          }
                        />
                      </div>
                      <div className="field">
                        <label>No. BPJS Ketenagakerjaan</label>
                        <input
                          className="input"
                          value={editForm.bpjsKetenagakerjaan ?? ''}
                          onChange={(e) =>
                            setEditForm({ ...editForm, bpjsKetenagakerjaan: e.target.value })
                          }
                        />
                      </div>
                      <div className="field">
                        <label>Nama Bank Gaji / Honor</label>
                        <input
                          className="input"
                          placeholder="BRI / BNI / Mandiri / BSI"
                          value={editForm.bankName ?? ''}
                          onChange={(e) => setEditForm({ ...editForm, bankName: e.target.value })}
                        />
                      </div>
                      <div className="field">
                        <label>Nomor Rekening</label>
                        <input
                          className="input"
                          value={editForm.bankAccountNumber ?? ''}
                          onChange={(e) =>
                            setEditForm({ ...editForm, bankAccountNumber: e.target.value })
                          }
                        />
                      </div>
                      <div className="field full">
                        <label>Alamat Domisili Lengkap</label>
                        <textarea
                          className="textarea"
                          value={editForm.address ?? ''}
                          onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                        />
                      </div>
                      <div className="field full">
                        <button type="submit" className="btn btn-primary">
                          Simpan Perubahan Biodata Pegawai
                        </button>
                      </div>
                    </div>
                  </form>
                </>
              )}

              {/* SUB-TAB 2: ARSIP BERKAS PEGAWAI (FOTO, KTP, NPWP, IJAZAH, SERDOS, SK) */}
              {drawerTab === 'berkas' && (
                <>
                  <form onSubmit={handleUploadDocument} className="card" style={{ padding: 16 }}>
                    <h3 style={{ margin: '0 0 12px', fontSize: 15 }}>
                      Unggah Berkas Pegawai (Foto, KTP, NPWP, Ijazah, Serdos, SK)
                    </h3>
                    <div className="form-grid">
                      <div className="field">
                        <label>Jenis Berkas</label>
                        <select
                          className="select"
                          value={docType}
                          onChange={(e) => {
                            const nextType = e.target.value as EmployeeDocType;
                            setDocType(nextType);
                            const found = DOC_TYPE_OPTIONS.find((d) => d.code === nextType);
                            if (found) setDocTitle(found.label);
                          }}
                        >
                          {DOC_TYPE_OPTIONS.map((opt) => (
                            <option key={opt.code} value={opt.code}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="field">
                        <label>Judul / Keterangan Dokumen</label>
                        <input
                          className="input"
                          required
                          value={docTitle}
                          onChange={(e) => setDocTitle(e.target.value)}
                          placeholder="Contoh: Ijazah S3 ITB"
                        />
                      </div>
                      <div className="field">
                        <label>Nomor Dokumen (NIK / NPWP / No. Ijazah)</label>
                        <input
                          className="input"
                          value={docNumber}
                          onChange={(e) => setDocNumber(e.target.value)}
                          placeholder="Opsional"
                        />
                      </div>
                      <div className="field">
                        <label>Instansi Penerbit</label>
                        <input
                          className="input"
                          value={docIssuer}
                          onChange={(e) => setDocIssuer(e.target.value)}
                          placeholder="Contoh: Kemendikbud / KPP / ITB"
                        />
                      </div>
                      <div className="field">
                        <label>Tanggal Terbit Dokumen</label>
                        <input
                          type="date"
                          className="input"
                          value={docIssuedDate}
                          onChange={(e) => setDocIssuedDate(e.target.value)}
                        />
                      </div>
                      <div className="field">
                        <label>Pilih File (JPG / PNG / PDF maks. 10MB)</label>
                        <input
                          type="file"
                          className="input"
                          accept="image/*,.pdf"
                          onChange={handleDocFilePick}
                        />
                        {docFileName && (
                          <small style={{ color: 'var(--text-soft)' }}>
                            Dipilih: {docFileName}
                          </small>
                        )}
                      </div>
                      <div className="field full">
                        <button type="submit" className="btn btn-primary" disabled={docUploading}>
                          <IconUpload size={15} />
                          <span>{docUploading ? 'Mengunggah...' : 'Simpan Berkas ke Arsip MinIO'}</span>
                        </button>
                      </div>
                    </div>
                  </form>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <h3 style={{ margin: 0, fontSize: 15 }}>Daftar Arsip Berkas Pegawai</h3>
                    {docsLoading ? (
                      <p style={{ fontSize: 13, color: 'var(--text-soft)' }}>Memuat arsip berkas...</p>
                    ) : employeeDocs.length === 0 ? (
                      <p style={{ fontSize: 13, color: 'var(--text-soft)' }}>
                        Belum ada berkas tersimpan. Unggah Pas Foto, KTP, NPWP, dan Ijazah di formulir atas.
                      </p>
                    ) : (
                      employeeDocs.map((doc) => (
                        <div key={doc.id} className="doc-card">
                          <div style={{ minWidth: 220, flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <span className="badge badge-info">{doc.docType}</span>
                              <strong>{doc.title}</strong>
                              <span
                                className={`badge ${
                                  doc.verificationStatus === 'TERVERIFIKASI'
                                    ? 'badge-success'
                                    : doc.verificationStatus === 'DITOLAK'
                                      ? 'badge-danger'
                                      : 'badge-warning'
                                }`}
                              >
                                {doc.verificationStatus}
                              </span>
                            </div>
                            <div style={{ fontSize: 12, color: 'var(--text-soft)', marginTop: 4 }}>
                              {doc.fileName} ({formatBytes(doc.fileSize)})
                              {doc.documentNumber ? ` · No: ${doc.documentNumber}` : ''}
                              {doc.issuer ? ` · Penerbit: ${doc.issuer}` : ''}
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => void handleOpenDocumentFile(doc)}
                            >
                              <IconFileText size={14} /> Buka File
                            </button>
                            {doc.verificationStatus !== 'TERVERIFIKASI' && (
                              <button
                                type="button"
                                className="btn btn-success btn-sm"
                                onClick={() => void handleVerifyDoc(doc, 'TERVERIFIKASI')}
                              >
                                Verifikasi
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-danger-outline btn-sm"
                              onClick={() => void handleDeleteDoc(doc)}
                              aria-label="Hapus Berkas"
                            >
                              <IconTrash size={14} />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}

              {/* SUB-TAB 3: TUPOKSI & CETAK SK JABATAN */}
              {drawerTab === 'sk' && (
                <>
                  <div>
                    <h3 style={{ margin: '0 0 10px', fontSize: 15 }}>Daftar SK Jabatan & Tupoksi Aktif</h3>
                    {selectedEmployee.activePositions.length === 0 ? (
                      <p style={{ fontSize: 13, color: 'var(--text-soft)' }}>
                        Belum memiliki penugasan SK aktif.
                      </p>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {selectedEmployee.activePositions.map((pos) => (
                          <div key={pos.assignmentId ?? pos.skNumber} className="card" style={{ padding: 14 }}>
                            <div
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'flex-start',
                                gap: 10,
                                flexWrap: 'wrap',
                              }}
                            >
                              <div>
                                <div style={{ fontWeight: 700, fontSize: 14 }}>
                                  {pos.positionName}{' '}
                                  <span className="badge badge-info">{pos.roleCode}</span>
                                </div>
                                <div style={{ fontSize: 12.5, color: 'var(--text-soft)', marginTop: 3 }}>
                                  SK: <code>{pos.skNumber}</code> · {pos.scopeType} ({pos.scopeUnitName}) ·{' '}
                                  {pos.startDate ?? '-'} s.d. {pos.endDate ?? 'Tetap'}
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                                  {pos.isPrimarySalary ? (
                                    <span className="badge badge-success">SK Utama • Gaji Pokok</span>
                                  ) : (
                                    <span className="badge badge-info">SK Tambahan • Tunjangan</span>
                                  )}
                                  <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                                    Gaji dari SK ini:{' '}
                                    <strong style={{ color: 'var(--text-main)' }}>
                                      {formatRupiah(pos.effectiveMonthlySalaryAmount ?? 0)}
                                    </strong>
                                    {pos.baseSalaryAmount == null && pos.allowanceAmount == null
                                      ? ' (dari tarif jabatan)'
                                      : ' (input manual)'}
                                  </span>
                                </div>
                                {pos.isPrimarySalary && (
                                  <div style={{ fontSize: 12, color: 'var(--text-soft)', marginTop: 3 }}>
                                    Gaji pokok {formatRupiah(pos.effectiveBaseSalaryAmount ?? 0)} •
                                    Tunjangan jabatan {formatRupiah(pos.effectiveAllowanceAmount ?? 0)}
                                  </div>
                                )}
                              </div>
                              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  onClick={() =>
                                    setPrintSkTarget({ employee: selectedEmployee, claim: pos })
                                  }
                                >
                                  <IconPrinter size={14} /> Cetak SK
                                </button>
                                {pos.assignmentId && (
                                  <>
                                    <button
                                      type="button"
                                      className="btn btn-secondary btn-sm"
                                      onClick={() => openSkSalaryEditor(pos)}
                                    >
                                      <IconWallet size={14} /> Ubah Gaji SK
                                    </button>
                                    {!pos.isPrimarySalary && (
                                      <button
                                        type="button"
                                        className="btn btn-secondary btn-sm"
                                        onClick={() => openSkSalaryEditor(pos, true)}
                                      >
                                        Jadikan SK Utama
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      className="btn btn-secondary btn-sm"
                                      onClick={() =>
                                        openEditTupoksiModal(selectedEmployee.employeeId, pos)
                                      }
                                    >
                                      <IconEdit size={14} /> Edit Tupoksi
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-danger-outline btn-sm"
                                      onClick={() =>
                                        void handleRevokePosition(
                                          selectedEmployee.employeeId,
                                          pos.assignmentId,
                                        )
                                      }
                                    >
                                      Cabut SK
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                            {(pos.tupoksi ?? []).length > 0 && (
                              <div
                                style={{
                                  marginTop: 10,
                                  paddingTop: 10,
                                  borderTop: '1px dashed var(--border)',
                                  fontSize: 12.5,
                                  color: 'var(--text-muted)',
                                }}
                              >
                                <strong>Tupoksi SK:</strong>
                                <ol style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                                  {(pos.tupoksi ?? []).map((t, idx) => (
                                    <li key={idx}>{t}</li>
                                  ))}
                                </ol>
                              </div>
                            )}
                            {pos.assignmentId && skSalaryEditingId === pos.assignmentId && (
                              <form
                                onSubmit={(e) => void handleSaveSkSalary(e, pos)}
                                style={{ marginTop: 12, paddingTop: 12, borderTop: '1px dashed var(--border)' }}
                              >
                                <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 10 }}>
                                  Ubah Gaji SK — {pos.skNumber}
                                </div>
                                <div className="form-grid">
                                  <div className="field">
                                    <label>Jenis Gaji dari SK</label>
                                    <select
                                      className="select"
                                      value={skSalaryIsPrimary ? 'PRIMARY' : 'ADDITIONAL'}
                                      onChange={(e) => {
                                        const nextPrimary = e.target.value === 'PRIMARY';
                                        setSkSalaryIsPrimary(nextPrimary);
                                        if (nextPrimary && !skSalaryBaseAmount) {
                                          const tariff = allowanceTariffs.find(
                                            (t) => t.positionCode === pos.positionCode,
                                          );
                                          if (tariff) {
                                            setSkSalaryBaseAmount(
                                              String(tariff.baseSalarySuggestion),
                                            );
                                          }
                                        }
                                      }}
                                    >
                                      <option value="PRIMARY">SK Utama — Gaji Pokok</option>
                                      <option value="ADDITIONAL" disabled={Boolean(pos.isPrimarySalary)}>
                                        SK Tambahan — Tunjangan
                                      </option>
                                    </select>
                                    {pos.isPrimarySalary && (
                                      <small style={{ color: 'var(--text-soft)' }}>
                                        SK utama hanya bisa diganti dengan menetapkan SK lain sebagai utama.
                                      </small>
                                    )}
                                  </div>
                                  {skSalaryIsPrimary && (
                                    <div className="field">
                                      <label>Gaji Pokok dari SK Ini (Rp)</label>
                                      <input
                                        className="input"
                                        type="number"
                                        min={0}
                                        required
                                        value={skSalaryBaseAmount}
                                        onChange={(e) => setSkSalaryBaseAmount(e.target.value)}
                                      />
                                    </div>
                                  )}
                                  <div className="field">
                                    <label>
                                      {skSalaryIsPrimary
                                        ? 'Tunjangan Jabatan dari SK Ini (Rp)'
                                        : 'Tunjangan dari SK Tambahan Ini (Rp)'}
                                    </label>
                                    <input
                                      className="input"
                                      type="number"
                                      min={0}
                                      value={skSalaryAllowanceAmount}
                                      onChange={(e) => setSkSalaryAllowanceAmount(e.target.value)}
                                    />
                                  </div>
                                </div>
                                <div style={{ marginTop: 12, display: 'flex', gap: 8 }}>
                                  <button type="submit" className="btn btn-primary btn-sm">
                                    Simpan Gaji SK
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => setSkSalaryEditingId(null)}
                                  >
                                    Batal
                                  </button>
                                </div>
                              </form>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="card" style={{ padding: 16 }}>
                    <h3 style={{ margin: '0 0 12px', fontSize: 15 }}>
                      Terbitkan SK Jabatan & Tupoksi Baru
                    </h3>
                    <form onSubmit={handleAssignPosition} className="form-grid">
                      <div className="field full">
                        <label>Jabatan Struktural / Fungsional</label>
                        <select
                          className="select"
                          value={assignPosCode}
                          onChange={(e) => handleSelectAssignPosition(e.target.value)}
                        >
                          {positions.map((p) => (
                            <option key={p.id} value={p.code}>
                              {p.name} ({p.bkdSksEquivalence} SKS BKD)
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="field">
                        <label>Peran Sistem (RBAC)</label>
                        <select
                          className="select"
                          value={assignRoleCode}
                          onChange={(e) => setAssignRoleCode(e.target.value)}
                        >
                          {ROLE_OPTIONS.map((r) => (
                            <option key={r.code} value={r.code}>
                              {r.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="field">
                        <label>Nomor SK Resmi</label>
                        <input
                          className="input"
                          required
                          value={assignSkNumber}
                          onChange={(e) => setAssignSkNumber(e.target.value)}
                        />
                      </div>

                      <div className="field">
                        <label>Tingkat Cakupan</label>
                        <select
                          className="select"
                          value={assignScopeType}
                          onChange={(e) => setAssignScopeType(e.target.value as ScopeType)}
                        >
                          {ORG_UNIT_TYPES.map((t) => (
                            <option key={t.value} value={t.value}>
                              {t.value}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="field">
                        <label>Unit Organisasi Cakupan</label>
                        <select
                          className="select"
                          value={assignScopeUnitCode}
                          onChange={(e) => setAssignScopeUnitCode(e.target.value)}
                        >
                          {orgUnits.map((u) => (
                            <option key={u.id} value={u.code}>
                              {u.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="field">
                        <label>Tanggal Mulai SK</label>
                        <input
                          type="date"
                          className="input"
                          required
                          value={assignStartDate}
                          onChange={(e) => setAssignStartDate(e.target.value)}
                        />
                      </div>

                      <div className="field">
                        <label>Tanggal Berakhir (Opsional)</label>
                        <input
                          type="date"
                          className="input"
                          value={assignEndDate}
                          onChange={(e) => setAssignEndDate(e.target.value)}
                        />
                      </div>

                      <div className="field">
                        <label>Pejabat Penandatangan SK</label>
                        <input
                          className="input"
                          value={assignSignerName}
                          onChange={(e) => setAssignSignerName(e.target.value)}
                        />
                      </div>

                      <div className="field">
                        <label>Jabatan Penandatangan</label>
                        <input
                          className="input"
                          value={assignSignerTitle}
                          onChange={(e) => setAssignSignerTitle(e.target.value)}
                        />
                      </div>

                      <div className="field">
                        <label>Jenis Gaji dari SK</label>
                        <select
                          className="select"
                          value={assignIsPrimarySalary ? 'PRIMARY' : 'ADDITIONAL'}
                          onChange={(e) =>
                            handleSelectAssignSalaryType(e.target.value === 'PRIMARY')
                          }
                        >
                          <option value="PRIMARY">SK Utama — Gaji Pokok</option>
                          <option value="ADDITIONAL">SK Tambahan — Tunjangan</option>
                        </select>
                        <small style={{ color: 'var(--text-soft)' }}>
                          {assignIsPrimarySalary
                            ? 'Gaji pokok pegawai diambil dari SK ini. SK utama sebelumnya menjadi SK tambahan.'
                            : 'Nominal ini menambah tunjangan di luar gaji pokok SK utama.'}
                        </small>
                      </div>

                      {assignIsPrimarySalary && (
                        <div className="field">
                          <label>Gaji Pokok SK Utama (Rp)</label>
                          <input
                            className="input"
                            type="number"
                            min={0}
                            value={assignBaseSalaryAmount}
                            onChange={(e) => setAssignBaseSalaryAmount(e.target.value)}
                            placeholder="Dari tarif jabatan"
                          />
                        </div>
                      )}

                      <div className="field">
                        <label>
                          {assignIsPrimarySalary
                            ? 'Tunjangan Jabatan dari SK Ini (Rp)'
                            : 'Tunjangan dari SK Tambahan Ini (Rp)'}
                        </label>
                        <input
                          className="input"
                          type="number"
                          min={0}
                          value={assignAllowanceAmount}
                          onChange={(e) => setAssignAllowanceAmount(e.target.value)}
                          placeholder="Dari tarif jabatan"
                        />
                      </div>

                      <div className="field full">
                        <label>Uraian Tupoksi Jabatan (1 baris = 1 butir tugas pokok)</label>
                        <textarea
                          className="textarea"
                          value={assignTupoksiText}
                          onChange={(e) => setAssignTupoksiText(e.target.value)}
                          placeholder="Tulis rincian tugas pokok dan fungsi..."
                        />
                      </div>

                      <div className="field full">
                        <button type="submit" className="btn btn-primary">
                          Terbitkan SK & Sinkronkan ke SIAKAD
                        </button>
                      </div>
                    </form>
                  </div>
                </>
              )}

              {/* SUB-TAB 4: GAJI & TUNJANGAN PEGAWAI */}
              {drawerTab === 'gaji' && (() => {
                const comp =
                  compensations.find((c) => c.employeeId === selectedEmployee.employeeId) ?? null;
                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <div className="detail-note">
                      <IconWallet size={16} />
                      <span>
                        Komponen gaji diinput di SIMPEG. Penerbitan slip, persetujuan, pembayaran transfer
                        BRI, dan cetak slip dilakukan BAUK Keuangan pada menu <strong>Slip Gaji Pegawai</strong>.
                      </span>
                    </div>

                    <div className="card" style={{ padding: 18 }}>
                      <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>Gaji per SK</h3>
                      <p className="card-subtitle" style={{ marginTop: 0, marginBottom: 12 }}>
                        SK utama menjadi gaji pokok. Setiap SK tambahan menambah tunjangannya sendiri,
                        jadi total gaji bertambah mengikuti SK aktif.
                      </p>
                      {selectedEmployee.activePositions.length === 0 ? (
                        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-soft)' }}>
                          Belum ada SK aktif. Terbitkan SK utama di tab SK & Tupoksi untuk menetapkan gaji pokok.
                        </p>
                      ) : (
                        <div className="table-wrap">
                          <table className="table">
                            <thead>
                              <tr>
                                <th>SK & Jabatan</th>
                                <th>Jenis</th>
                                <th>Rincian per Bulan</th>
                                <th>Total dari SK Ini</th>
                                <th>Aksi</th>
                              </tr>
                            </thead>
                            <tbody>
                              {selectedEmployee.activePositions.map((pos) => {
                                const salaryRow = comp?.skSalaries.find(
                                  (row) =>
                                    (pos.assignmentId && row.assignmentId === pos.assignmentId) ||
                                    row.skNumber === pos.skNumber,
                                );
                                const baseAmount =
                                  salaryRow?.effectiveBaseSalaryAmount ??
                                  pos.effectiveBaseSalaryAmount ??
                                  0;
                                const allowanceAmount =
                                  salaryRow?.effectiveAllowanceAmount ??
                                  pos.effectiveAllowanceAmount ??
                                  0;
                                const totalAmount =
                                  salaryRow?.monthlySalaryAmount ??
                                  pos.effectiveMonthlySalaryAmount ??
                                  baseAmount + allowanceAmount;
                                return (
                                  <tr key={pos.assignmentId ?? pos.skNumber}>
                                    <td>
                                      <strong>{pos.positionName}</strong>
                                      <div style={{ fontSize: 12, color: 'var(--text-soft)', marginTop: 2 }}>
                                        <code>{pos.skNumber}</code> · {pos.scopeUnitName}
                                      </div>
                                    </td>
                                    <td>
                                      {pos.isPrimarySalary ? (
                                        <span className="badge badge-success">SK Utama • Gaji Pokok</span>
                                      ) : (
                                        <span className="badge badge-info">SK Tambahan • Tunjangan</span>
                                      )}
                                    </td>
                                    <td style={{ fontSize: 12.5 }}>
                                      <div>Gaji pokok: {formatRupiah(baseAmount)}</div>
                                      <div>Tunjangan: {formatRupiah(allowanceAmount)}</div>
                                    </td>
                                    <td style={{ whiteSpace: 'nowrap' }}>
                                      <strong>{formatRupiah(totalAmount)}</strong>
                                    </td>
                                    <td>
                                      <button
                                        type="button"
                                        className="btn btn-secondary btn-sm"
                                        onClick={() => openSkSalaryEditor(pos)}
                                      >
                                        <IconEdit size={14} /> Ubah Gaji SK
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })}
                              <tr>
                                <td colSpan={3} style={{ fontWeight: 700 }}>
                                  Total dari seluruh SK aktif
                                </td>
                                <td style={{ whiteSpace: 'nowrap', fontWeight: 700 }}>
                                  {formatRupiah(
                                    (comp?.baseSalary ?? 0) + (comp?.structuralAllowance ?? 0),
                                  )}
                                </td>
                                <td />
                              </tr>
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>

                    {!comp ? (
                      <div className="card" style={{ padding: 18 }}>
                        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-soft)' }}>
                          Belum ada komponen gaji untuk pegawai ini. Klik <strong>Hitung Otomatis</strong> untuk
                          mengisi dari tarif jabatan aktif, atau isi manual lewat tombol Ubah Komponen Gaji.
                        </p>
                      </div>
                    ) : (
                      <>
                        <section className="kpi-grid" style={{ marginBottom: 0 }}>
                          <div className="kpi-card">
                            <div className="kpi-label">Bruto per Bulan</div>
                            <div className="kpi-value" style={{ fontSize: 21 }}>
                              {formatRupiah(comp.estimatedGross)}
                            </div>
                          </div>
                          <div className="kpi-card">
                            <div className="kpi-label">Potongan</div>
                            <div className="kpi-value" style={{ fontSize: 21 }}>
                              {formatRupiah(comp.estimatedDeductions)}
                            </div>
                          </div>
                          <div className="kpi-card">
                            <div className="kpi-label">Gaji Bersih</div>
                            <div className="kpi-value" style={{ fontSize: 21 }}>
                              {formatRupiah(comp.estimatedNet)}
                            </div>
                          </div>
                        </section>

                        <div className="card" style={{ padding: 18 }}>
                          <h3 style={{ margin: '0 0 10px', fontSize: 15 }}>Rincian Komponen Gaji</h3>
                          <div className="table-wrap">
                            <table className="table">
                              <tbody>
                                <tr><td>Gaji Pokok</td><td style={{ whiteSpace: 'nowrap' }}>{formatRupiah(comp.baseSalary)}</td></tr>
                                <tr><td>Tunjangan Struktural</td><td style={{ whiteSpace: 'nowrap' }}>{formatRupiah(comp.structuralAllowance)}</td></tr>
                                <tr><td>Tunjangan Fungsional / Jabatan Akademik</td><td style={{ whiteSpace: 'nowrap' }}>{formatRupiah(comp.functionalAllowance)}</td></tr>
                                <tr><td>Tunjangan Serdos</td><td style={{ whiteSpace: 'nowrap' }}>{formatRupiah(comp.serdosAllowance)}</td></tr>
                                <tr><td>Tunjangan Keluarga</td><td style={{ whiteSpace: 'nowrap' }}>{formatRupiah(comp.familyAllowance)}</td></tr>
                                <tr><td>Tunjangan Makan / Transport</td><td style={{ whiteSpace: 'nowrap' }}>{formatRupiah(comp.mealTransportAllowance)}</td></tr>
                                <tr><td>Honor per SKS Mengajar</td><td style={{ whiteSpace: 'nowrap' }}>{formatRupiah(comp.honorPerSksRate)}</td></tr>
                                <tr><td>Potongan BPJS Kesehatan</td><td style={{ whiteSpace: 'nowrap' }}>- {formatRupiah(comp.bpjsHealthDeduction)}</td></tr>
                                <tr><td>Potongan BPJS Ketenagakerjaan</td><td style={{ whiteSpace: 'nowrap' }}>- {formatRupiah(comp.bpjsEmploymentDeduction)}</td></tr>
                                <tr><td>PPh21 ({comp.pph21RatePercent}%)</td><td style={{ whiteSpace: 'nowrap' }}>termasuk dalam total potongan</td></tr>
                                <tr><td>Potongan Lainnya</td><td style={{ whiteSpace: 'nowrap' }}>- {formatRupiah(comp.otherDeduction)}</td></tr>
                                <tr>
                                  <td style={{ fontWeight: 700 }}>Total Potongan</td>
                                  <td style={{ whiteSpace: 'nowrap', fontWeight: 700 }}>- {formatRupiah(comp.estimatedDeductions)}</td>
                                </tr>
                                <tr>
                                  <td style={{ fontWeight: 700 }}>Gaji Bersih (Take Home Pay)</td>
                                  <td style={{ whiteSpace: 'nowrap', fontWeight: 700 }}>{formatRupiah(comp.estimatedNet)}</td>
                                </tr>
                              </tbody>
                            </table>
                          </div>
                          {comp.notes && (
                            <p style={{ margin: '10px 0 0', fontSize: 12.5, color: 'var(--text-muted)' }}>
                              Catatan: {comp.notes}
                            </p>
                          )}
                          <div style={{ fontSize: 12, color: 'var(--text-soft)', marginTop: 8 }}>
                            Terakhir diperbarui{' '}
                            {new Date(comp.updatedAtIso).toLocaleDateString('id-ID', {
                              day: 'numeric',
                              month: 'long',
                              year: 'numeric',
                            })}
                          </div>
                        </div>
                      </>
                    )}

                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => openCompEditorForEmployee(selectedEmployee)}
                      >
                        <IconEdit size={14} /> {comp ? 'Ubah Komponen Gaji' : 'Isi Komponen Gaji'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => void handleAutoCalculateComp(selectedEmployee.employeeId)}
                      >
                        <IconShield size={14} /> Hitung Otomatis dari SK Jabatan
                      </button>
                    </div>

                    {compEditingId === selectedEmployee.employeeId && (
                      <div className="card" style={{ padding: 18 }}>
                        <div className="card-header" style={{ marginBottom: 12 }}>
                          <div>
                            <h3 style={{ margin: 0, fontSize: 15 }}>Ubah Komponen Gaji</h3>
                            <p className="card-subtitle">{selectedEmployee.fullNameWithTitles}</p>
                          </div>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => setCompEditingId(null)}
                          >
                            Tutup
                          </button>
                        </div>
                        <form onSubmit={handleSaveCompensation}>
                          <div className="form-grid">
                            <div className="field full">
                              <label>Gaji Pokok & Tunjangan Struktural</label>
                              <div className="detail-note" style={{ margin: 0 }}>
                                <IconWallet size={16} />
                                <span>
                                  Nilai ini dihitung otomatis dari gaji per SK: SK utama menjadi gaji pokok
                                  sebesar <strong>{formatRupiah(comp?.baseSalary ?? 0)}</strong> dan seluruh
                                  SK tambahan menjadi tunjangan sebesar{' '}
                                  <strong>{formatRupiah(comp?.structuralAllowance ?? 0)}</strong>. Ubah nominalnya
                                  lewat tombol <strong>Ubah Gaji SK</strong> pada tabel Gaji per SK di atas.
                                </span>
                              </div>
                            </div>
                            <div className="field"><label>Tunjangan Fungsional/Jab. Akademik (Rp)</label><input className="input" type="number" value={compForm.functionalAllowance} onChange={(e) => setCompForm((p) => ({ ...p, functionalAllowance: e.target.value }))} /></div>
                            <div className="field"><label>Tunjangan Serdos (Rp)</label><input className="input" type="number" value={compForm.serdosAllowance} onChange={(e) => setCompForm((p) => ({ ...p, serdosAllowance: e.target.value }))} /></div>
                            <div className="field"><label>Tunjangan Keluarga (Rp)</label><input className="input" type="number" value={compForm.familyAllowance} onChange={(e) => setCompForm((p) => ({ ...p, familyAllowance: e.target.value }))} /></div>
                            <div className="field"><label>Tunjangan Makan/Transport (Rp)</label><input className="input" type="number" value={compForm.mealTransportAllowance} onChange={(e) => setCompForm((p) => ({ ...p, mealTransportAllowance: e.target.value }))} /></div>
                            <div className="field"><label>Honor per SKS Mengajar (Rp)</label><input className="input" type="number" value={compForm.honorPerSksRate} onChange={(e) => setCompForm((p) => ({ ...p, honorPerSksRate: e.target.value }))} /></div>
                            <div className="field"><label>Potongan BPJS Kesehatan (Rp)</label><input className="input" type="number" value={compForm.bpjsHealthDeduction} onChange={(e) => setCompForm((p) => ({ ...p, bpjsHealthDeduction: e.target.value }))} /></div>
                            <div className="field"><label>Potongan BPJS Ketenagakerjaan (Rp)</label><input className="input" type="number" value={compForm.bpjsEmploymentDeduction} onChange={(e) => setCompForm((p) => ({ ...p, bpjsEmploymentDeduction: e.target.value }))} /></div>
                            <div className="field"><label>PPh21 (%)</label><input className="input" type="number" step="0.1" value={compForm.pph21RatePercent} onChange={(e) => setCompForm((p) => ({ ...p, pph21RatePercent: e.target.value }))} /></div>
                            <div className="field"><label>Potongan Lainnya (Rp)</label><input className="input" type="number" value={compForm.otherDeduction} onChange={(e) => setCompForm((p) => ({ ...p, otherDeduction: e.target.value }))} /></div>
                            <div className="field full"><label>Catatan</label><input className="input" value={compForm.notes} onChange={(e) => setCompForm((p) => ({ ...p, notes: e.target.value }))} placeholder="Contoh: Penyesuaian SK struktural / kenaikan berkala" /></div>
                          </div>
                          <div style={{ marginTop: 14, display: 'flex', gap: 8 }}>
                            <button type="submit" className="btn btn-primary">Simpan Komponen Gaji</button>
                            <button type="button" className="btn btn-secondary" onClick={() => setCompEditingId(null)}>Batal</button>
                          </div>
                        </form>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* SUB-TAB 5: BKD & HONORARIUM PEGAWAI */}
              {drawerTab === 'bkd' && (() => {
                const rows = realizations.filter(
                  (r) => r.employeeId === selectedEmployee.employeeId,
                );
                const totalSks = rows.reduce((a, r) => a + r.sks, 0);
                const totalSessions = rows.reduce((a, r) => a + r.sessionsCompleted, 0);
                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <section className="kpi-grid" style={{ marginBottom: 0 }}>
                      <div className="kpi-card">
                        <div className="kpi-label">Mata Kuliah Tercatat</div>
                        <div className="kpi-value">{rows.length}</div>
                      </div>
                      <div className="kpi-card">
                        <div className="kpi-label">Total SKS</div>
                        <div className="kpi-value">{totalSks}</div>
                      </div>
                      <div className="kpi-card">
                        <div className="kpi-label">Pertemuan Tercatat</div>
                        <div className="kpi-value">{totalSessions}</div>
                      </div>
                    </section>

                    <div className="card" style={{ padding: 18 }}>
                      <h3 style={{ margin: '0 0 10px', fontSize: 15 }}>
                        Realisasi Mengajar (BKD) dari SIAKAD
                      </h3>
                      {rows.length === 0 ? (
                        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-soft)' }}>
                          Belum ada realisasi mengajar. Catat presensi pertemuan di SIAKAD agar BKD
                          tersinkron ke sini.
                        </p>
                      ) : (
                        <div className="table-wrap">
                          <table className="table">
                            <thead>
                              <tr><th>Semester</th><th>Mata Kuliah</th><th>SKS</th><th>Pertemuan</th></tr>
                            </thead>
                            <tbody>
                              {rows.map((r, i) => (
                                <tr key={`${r.semesterCode}-${r.courseCode}-${i}`}>
                                  <td>{r.semesterCode}</td>
                                  <td><strong>{r.courseCode}</strong></td>
                                  <td>{r.sks} SKS</td>
                                  <td>{r.sessionsCompleted}x</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>

                    <div className="card" style={{ padding: 18 }}>
                      <h3 style={{ margin: '0 0 10px', fontSize: 15 }}>
                        Ajukan Honorarium ke BAUK Keuangan
                      </h3>
                      <p className="card-subtitle" style={{ marginTop: 0, marginBottom: 12 }}>
                        Pengajuan dikirim ke aplikasi Keuangan untuk diterbitkan sebagai honor mengajar.
                      </p>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void submitHonor(
                            selectedEmployee.employeeId,
                            honorSemester.trim(),
                            Number(honorAmount),
                          );
                        }}
                        style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
                      >
                        <div className="form-grid">
                          <div className="field">
                            <label>Kode Semester</label>
                            <input
                              className="input"
                              required
                              value={honorSemester}
                              onChange={(e) => setHonorSemester(e.target.value)}
                            />
                          </div>
                          <div className="field">
                            <label>Nominal Honorarium (Rp)</label>
                            <input
                              className="input"
                              required
                              type="number"
                              min={100000}
                              step={50000}
                              value={honorAmount}
                              onChange={(e) => setHonorAmount(e.target.value)}
                            />
                          </div>
                        </div>
                        <button type="submit" className="btn btn-primary">
                          Kirim Pengajuan Honor ke Keuangan
                        </button>
                      </form>
                    </div>
                  </div>
                );
              })()}
</div>
            </section>
          )}
        </main>
      </div>

      {/* MODAL EDIT TUPOKSI & NASKAH SK */}
      {editTupoksiTarget && (
        <div
          className="overlay-center no-print"
          onClick={() => setEditTupoksiTarget(null)}
        >
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="card-header">
              <h2 className="card-title">
                Kelola Tupoksi & Naskah SK — {editTupoksiTarget.claim.skNumber}
              </h2>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setEditTupoksiTarget(null)}
              >
                <IconClose size={16} />
              </button>
            </div>
            <form onSubmit={handleSaveTupoksi} className="form-grid">
              <div className="field full">
                <label>Daftar Tugas Pokok dan Fungsi (1 baris = 1 poin tupoksi)</label>
                <textarea
                  className="textarea"
                  style={{ minHeight: 110 }}
                  required
                  value={tupoksiEditorText}
                  onChange={(e) => setTupoksiEditorText(e.target.value)}
                />
              </div>
              <div className="field full">
                <label>Menimbang (Dasar Pertimbangan SK)</label>
                <textarea
                  className="textarea"
                  value={consideringEditorText}
                  onChange={(e) => setConsideringEditorText(e.target.value)}
                />
              </div>
              <div className="field full">
                <label>Mengingat (Dasar Hukum & Statuta)</label>
                <textarea
                  className="textarea"
                  value={legalBasisEditorText}
                  onChange={(e) => setLegalBasisEditorText(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Pejabat Penandatangan</label>
                <input
                  className="input"
                  value={signerNameEditor}
                  onChange={(e) => setSignerNameEditor(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Jabatan Penandatangan</label>
                <input
                  className="input"
                  value={signerTitleEditor}
                  onChange={(e) => setSignerTitleEditor(e.target.value)}
                />
              </div>
              <div className="field full">
                <label>NIP Penandatangan</label>
                <input
                  className="input"
                  value={signerNipEditor}
                  onChange={(e) => setSignerNipEditor(e.target.value)}
                />
              </div>
              <div className="field full" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setEditTupoksiTarget(null)}
                >
                  Batal
                </button>
                <button type="submit" className="btn btn-primary">
                  Simpan Tupoksi SK
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL PRATINJAU & CETAK SK RESMI (HANYA SK SAJA SAAT PRINT) */}
      {printSkTarget && (
        <div className="overlay-center" onClick={() => setPrintSkTarget(null)}>
          <div
            className="modal"
            style={{ width: 'min(820px, 100%)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="card-header no-print">
              <h2 className="card-title">Pratinjau Cetak Surat Keputusan (SK) Resmi</h2>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => window.print()}
                >
                  <IconPrinter size={15} /> Cetak SK / Simpan PDF
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setPrintSkTarget(null)}
                >
                  <IconClose size={16} />
                </button>
              </div>
            </div>

            <article className="sk-document">
              <div
                style={{
                  textAlign: 'center',
                  borderBottom: '3px double #0f172a',
                  paddingBottom: 12,
                  marginBottom: 18,
                }}
              >
                <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: '0.06em' }}>
                  YAYASAN PENDIDIKAN TINGGI NUSANTARA
                </div>
                <div style={{ fontSize: 18, fontWeight: 800, marginTop: 2 }}>
                  UNIVERSITAS NUSANTARA
                </div>
                <div style={{ fontSize: 11.5, color: '#334155', marginTop: 2 }}>
                  Jl. Pendidikan Tinggi No. 1 · Telp. (022) 555-0199 · Laman: https://kampus.ac.id
                </div>
              </div>

              <div style={{ textAlign: 'center', marginBottom: 18 }}>
                <div style={{ fontWeight: 700, fontSize: 14.5, textDecoration: 'underline' }}>
                  KEPUTUSAN REKTOR UNIVERSITAS NUSANTARA
                </div>
                <div style={{ fontSize: 13.5, fontWeight: 700, marginTop: 3 }}>
                  NOMOR: {printSkTarget.claim.skNumber}
                </div>
                <div style={{ fontSize: 12.5, fontWeight: 700, marginTop: 8 }}>TENTANG</div>
                <div style={{ fontSize: 13, fontWeight: 700, textTransform: 'uppercase' }}>
                  PENGANGKATAN / PENUGASAN DALAM JABATAN {printSkTarget.claim.positionName}
                </div>
                <div style={{ fontSize: 12.5 }}>
                  UNIT {printSkTarget.claim.scopeUnitName.toUpperCase()}
                </div>
              </div>

              <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 14 }}>
                <tbody>
                  <tr>
                    <td style={{ width: 115, verticalAlign: 'top', fontWeight: 700, paddingBottom: 8 }}>
                      Menimbang
                    </td>
                    <td style={{ width: 16, verticalAlign: 'top', paddingBottom: 8 }}>:</td>
                    <td style={{ verticalAlign: 'top', paddingBottom: 8, textAlign: 'justify' }}>
                      {printSkTarget.claim.consideringNotes ??
                        'Bahwa untuk kelancaran pelaksanaan tridarma perguruan tinggi dan tata kelola unit kerja di lingkungan Universitas Nusantara dipandang perlu menetapkan penugasan jabatan yang dimaksud.'}
                    </td>
                  </tr>
                  <tr>
                    <td style={{ verticalAlign: 'top', fontWeight: 700, paddingBottom: 8 }}>
                      Mengingat
                    </td>
                    <td style={{ verticalAlign: 'top', paddingBottom: 8 }}>:</td>
                    <td style={{ verticalAlign: 'top', paddingBottom: 8, textAlign: 'justify' }}>
                      {printSkTarget.claim.legalBasis ??
                        '1. Undang-Undang Nomor 12 Tahun 2012 tentang Pendidikan Tinggi; 2. Permendikbudristek Nomor 53 Tahun 2023 tentang Penjaminan Mutu Pendidikan Tinggi; 3. Statuta Universitas Nusantara.'}
                    </td>
                  </tr>
                </tbody>
              </table>

              <div style={{ textAlign: 'center', fontWeight: 700, margin: '12px 0' }}>
                MEMUTUSKAN
              </div>

              <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 14 }}>
                <tbody>
                  <tr>
                    <td style={{ width: 115, verticalAlign: 'top', fontWeight: 700, paddingBottom: 8 }}>
                      Menetapkan
                    </td>
                    <td style={{ width: 16, verticalAlign: 'top', paddingBottom: 8 }}>:</td>
                    <td style={{ verticalAlign: 'top', paddingBottom: 8 }} />
                  </tr>
                  <tr>
                    <td style={{ verticalAlign: 'top', fontWeight: 700, paddingBottom: 8 }}>
                      KESATU
                    </td>
                    <td style={{ verticalAlign: 'top', paddingBottom: 8 }}>:</td>
                    <td style={{ verticalAlign: 'top', paddingBottom: 8 }}>
                      Menugaskan pegawai / dosen berikut ini:
                      <table style={{ width: '100%', marginTop: 6, marginLeft: 4 }}>
                        <tbody>
                          <tr>
                            <td style={{ width: 150 }}>Nama & Gelar</td>
                            <td style={{ width: 12 }}>:</td>
                            <td>
                              <strong>{printSkTarget.employee.fullNameWithTitles}</strong>
                            </td>
                          </tr>
                          <tr>
                            <td>NIDN / NIP</td>
                            <td>:</td>
                            <td>{printSkTarget.employee.nidnOrNip}</td>
                          </tr>
                          <tr>
                            <td>Pangkat / Golongan</td>
                            <td>:</td>
                            <td>
                              {printSkTarget.employee.academicRank ?? '-'}{' '}
                              {printSkTarget.employee.golonganPangkat
                                ? `(${printSkTarget.employee.golonganPangkat})`
                                : ''}
                            </td>
                          </tr>
                          <tr>
                            <td>Jabatan Ditugaskan</td>
                            <td>:</td>
                            <td>
                              <strong>{printSkTarget.claim.positionName}</strong> (
                              {printSkTarget.claim.scopeType} · {printSkTarget.claim.scopeUnitName})
                            </td>
                          </tr>
                          <tr>
                            <td>Masa Berlaku SK</td>
                            <td>:</td>
                            <td>
                              {printSkTarget.claim.startDate ?? '-'} s.d.{' '}
                              {printSkTarget.claim.endDate ?? 'Seterusnya hingga dicabut'}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </td>
                  </tr>
                  <tr>
                    <td style={{ verticalAlign: 'top', fontWeight: 700, paddingBottom: 8 }}>
                      KEDUA
                    </td>
                    <td style={{ verticalAlign: 'top', paddingBottom: 8 }}>:</td>
                    <td style={{ verticalAlign: 'top', paddingBottom: 8 }}>
                      Pemegang jabatan sebagaimana dimaksud dalam Diktum KESATU melaksanakan Tugas Pokok
                      dan Fungsi (Tupoksi) sebagai berikut:
                      {(printSkTarget.claim.tupoksi ?? []).length > 0 ? (
                        <ol style={{ margin: '6px 0 0', paddingLeft: 20 }}>
                          {(printSkTarget.claim.tupoksi ?? []).map((item, i) => (
                            <li key={i} style={{ marginBottom: 3 }}>
                              {item}
                            </li>
                          ))}
                        </ol>
                      ) : (
                        <div style={{ marginTop: 4 }}>
                          Melaksanakan tugas jabatan sesuai peraturan akademik dan statuta universitas.
                        </div>
                      )}
                    </td>
                  </tr>
                  <tr>
                    <td style={{ verticalAlign: 'top', fontWeight: 700, paddingBottom: 8 }}>
                      KETIGA
                    </td>
                    <td style={{ verticalAlign: 'top', paddingBottom: 8 }}>:</td>
                    <td style={{ verticalAlign: 'top', paddingBottom: 8, textAlign: 'justify' }}>
                      Keputusan ini berlaku sejak tanggal ditetapkan dengan ketentuan apabila di
                      kemudian hari terdapat kekeliruan akan diadakan perbaikan sebagaimana mestinya.
                    </td>
                  </tr>
                </tbody>
              </table>

              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 28 }}>
                <div style={{ minWidth: 260 }}>
                  <div>Ditetapkan di: Bandung</div>
                  <div>
                    Pada tanggal: {printSkTarget.claim.startDate ?? new Date().toISOString().slice(0, 10)}
                  </div>
                  <div style={{ marginTop: 6, fontWeight: 700 }}>
                    {printSkTarget.claim.signerTitle ?? 'Rektor Universitas Nusantara'}
                  </div>
                  <div style={{ height: 56 }} />
                  <div style={{ fontWeight: 700, textDecoration: 'underline' }}>
                    {printSkTarget.claim.signerName ?? 'Prof. Dr. H. Ahmad Fauzi, M.Sc.'}
                  </div>
                  <div style={{ fontSize: 12 }}>
                    NIP. {printSkTarget.claim.signerNip ?? '196805121993031002'}
                  </div>
                </div>
              </div>
            </article>
          </div>
        </div>
      )}

      {/* MODAL MASTER JABATAN & TUPOKSI */}
      {posModalOpen && (
        <div className="overlay-center no-print" onClick={() => setPosModalOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="card-header">
              <h2 className="card-title">Master Jabatan & Tupoksi Default</h2>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setPosModalOpen(false)}
              >
                <IconClose size={16} />
              </button>
            </div>
            <form onSubmit={handleSavePositionMaster} className="form-grid">
              <div className="field">
                <label>Kode Jabatan</label>
                <input
                  className="input"
                  required
                  value={posCodeInput}
                  onChange={(e) => setPosCodeInput(e.target.value)}
                  placeholder="JAB_WAKIL_DEKAN"
                />
              </div>
              <div className="field">
                <label>Nama Jabatan</label>
                <input
                  className="input"
                  required
                  value={posNameInput}
                  onChange={(e) => setPosNameInput(e.target.value)}
                  placeholder="Wakil Dekan I Bidang Akademik"
                />
              </div>
              <div className="field">
                <label>Jenis Jabatan</label>
                <select
                  className="select"
                  value={posIsStructural ? 'true' : 'false'}
                  onChange={(e) => setPosIsStructural(e.target.value === 'true')}
                >
                  <option value="true">Jabatan Struktural</option>
                  <option value="false">Jabatan Fungsional</option>
                </select>
              </div>
              <div className="field">
                <label>Ekuivalensi SKS BKD</label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  className="input"
                  required
                  value={posBkdSks}
                  onChange={(e) => setPosBkdSks(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Kategori Jabatan</label>
                <select
                  className="select"
                  value={posCategoryInput}
                  onChange={(e) => setPosCategoryInput(e.target.value)}
                >
                  {POSITION_CATEGORIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Peran RBAC Default</label>
                <select
                  className="select"
                  value={posDefaultRoleInput}
                  onChange={(e) => setPosDefaultRoleInput(e.target.value)}
                >
                  {ROLE_OPTIONS.map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Tingkat Cakupan Default</label>
                <select
                  className="select"
                  value={posDefaultScopeInput}
                  onChange={(e) => setPosDefaultScopeInput(e.target.value as ScopeType)}
                >
                  {ORG_UNIT_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.value}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Atasan Langsung (Opsional)</label>
                <select
                  className="select"
                  value={posParentInput}
                  onChange={(e) => setPosParentInput(e.target.value)}
                >
                  <option value="">— Puncak / Tidak Ada —</option>
                  {positions
                    .filter((p) => p.code !== posCodeInput)
                    .map((p) => (
                      <option key={p.id} value={p.code}>
                        {p.name} ({p.code})
                      </option>
                    ))}
                </select>
              </div>
              <div className="field">
                <label>Urutan Hirarki</label>
                <input
                  type="number"
                  min={1}
                  className="input"
                  value={posSortOrderInput}
                  onChange={(e) => setPosSortOrderInput(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Ringkasan Wewenang</label>
                <input
                  className="input"
                  value={posAuthorityInput}
                  onChange={(e) => setPosAuthorityInput(e.target.value)}
                  placeholder="Wewenang utama pemegang jabatan"
                />
              </div>
              <div className="field full">
                <label>Daftar Tupoksi Default (1 baris = 1 butir tugas)</label>
                <textarea
                  className="textarea"
                  style={{ minHeight: 110 }}
                  required
                  value={posTupoksiInput}
                  onChange={(e) => setPosTupoksiInput(e.target.value)}
                />
              </div>
              <div className="field full" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setPosModalOpen(false)}
                >
                  Batal
                </button>
                <button type="submit" className="btn btn-primary">
                  Simpan Master Jabatan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL TAMBAH / EDIT UNIT ORGANISASI */}
      {unitModalOpen && (
        <div className="overlay-center no-print" onClick={() => setUnitModalOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="card-header">
              <h2 className="card-title">
                {unitModalMode === 'edit'
                  ? `Ubah Unit Organisasi — ${unitCodeInput}`
                  : 'Tambah Unit / Biro / Bagian / Subbagian / Prodi'}
              </h2>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setUnitModalOpen(false)}
              >
                <IconClose size={16} />
              </button>
            </div>
            <form onSubmit={handleSaveOrgUnit} className="form-grid">
              <div className="field">
                <label>Kode Unit</label>
                <input
                  className="input"
                  required
                  disabled={unitModalMode === 'edit'}
                  placeholder="Contoh: BAG-HKM, SUB-ARSIP, UPT-BAHASA"
                  value={unitCodeInput}
                  onChange={(e) => setUnitCodeInput(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Tingkat / Tipe Unit</label>
                <select
                  className="select"
                  value={unitTypeInput}
                  onChange={(e) => setUnitTypeInput(e.target.value as OrgUnitType)}
                >
                  {ORG_UNIT_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field full">
                <label>Nama Unit Organisasi</label>
                <input
                  className="input"
                  required
                  placeholder="Contoh: Bagian Hukum & Tata Laksana"
                  value={unitNameInput}
                  onChange={(e) => setUnitNameInput(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Unit Induk (Atasan)</label>
                <select
                  className="select"
                  value={unitParentCodeInput}
                  onChange={(e) => setUnitParentCodeInput(e.target.value)}
                >
                  <option value="">— Unit Puncak (Universitas) —</option>
                  {orgUnits
                    .filter((u) => u.code !== unitCodeInput)
                    .map((u) => (
                      <option key={u.id} value={u.code}>
                        [{u.unitType}] {u.name}
                      </option>
                    ))}
                </select>
              </div>
              <div className="field">
                <label>Urutan Tampil</label>
                <input
                  type="number"
                  min={1}
                  className="input"
                  value={unitSortOrderInput}
                  onChange={(e) => setUnitSortOrderInput(e.target.value)}
                />
              </div>
              <div className="field full">
                <label>Deskripsi Tugas & Fungsi Unit</label>
                <textarea
                  className="textarea"
                  placeholder="Ringkasan fungsi utama unit/biro/bagian/subbagian ini..."
                  value={unitDescInput}
                  onChange={(e) => setUnitDescInput(e.target.value)}
                />
              </div>
              <div className="field full" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setUnitModalOpen(false)}
                >
                  Batal
                </button>
                <button type="submit" className="btn btn-primary">
                  Simpan Unit Organisasi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL BUAT STRUKTUR ORGANISASI OTOMATIS */}
      {autoGenModalOpen && (
        <div className="overlay-center no-print" onClick={() => setAutoGenModalOpen(false)}>
          <div className="modal" style={{ width: 'min(640px, 100%)' }} onClick={(e) => e.stopPropagation()}>
            <div className="card-header">
              <div>
                <h2 className="card-title">Buat Struktur Organisasi Otomatis</h2>
                <p style={{ margin: '2px 0 0', fontSize: 12.5, color: 'var(--text-soft)' }}>
                  Bentuk seluruh cabang unit dan sub-unit secara otomatis tanpa input satu per satu.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setAutoGenModalOpen(false)}
              >
                <IconClose size={16} />
              </button>
            </div>

            <div className="pill-tabs" style={{ marginBottom: 14 }}>
              <button
                type="button"
                className={`pill-tab ${autoGenMode === 'FAKULTAS_PRODI' ? 'active' : ''}`}
                onClick={() => setAutoGenMode('FAKULTAS_PRODI')}
              >
                Paket Fakultas + Prodi
              </button>
              <button
                type="button"
                className={`pill-tab ${autoGenMode === 'BIRO_BAGIAN' ? 'active' : ''}`}
                onClick={() => setAutoGenMode('BIRO_BAGIAN')}
              >
                Paket Biro + Bagian + Subbagian
              </button>
              <button
                type="button"
                className={`pill-tab ${autoGenMode === 'STANDARD_KAMPUS' ? 'active' : ''}`}
                onClick={() => setAutoGenMode('STANDARD_KAMPUS')}
              >
                Lengkapi Standar Kampus
              </button>
            </div>

            <form onSubmit={handleAutoGenerateSubmit} className="form-grid">
              {autoGenMode === 'STANDARD_KAMPUS' && (
                <>
                  <div className="field full">
                    <label>Nama Perguruan Tinggi / Universitas Induk</label>
                    <input
                      className="input"
                      required
                      value={autoGenUnivName}
                      onChange={(e) => setAutoGenUnivName(e.target.value)}
                    />
                  </div>
                  <div
                    className="field full"
                    style={{
                      background: '#f8fafc',
                      border: '1px solid var(--border)',
                      borderRadius: 10,
                      padding: 12,
                      fontSize: 12.5,
                      color: 'var(--text-muted)',
                    }}
                  >
                    <strong>Struktur Standar yang Dilengkapi Otomatis:</strong>
                    <ul style={{ margin: '6px 0 0 18px', padding: 0 }}>
                      <li>Rektorat (Rektor, Wakil Rektor I–III)</li>
                      <li>Biro BAAK → Bagian Akademik &amp; Kemahasiswaan → Subbagian Registrasi &amp; Evaluasi</li>
                      <li>Biro BAUK → Bagian SDM &amp; Keuangan → Subbagian Karier/SK &amp; UKT/Honor</li>
                      <li>Lembaga LPM &amp; LPPM, UPT TIK, UPT Perpustakaan, Unit PMB, dan Fakultas Teknik</li>
                    </ul>
                    <div style={{ marginTop: 6, color: 'var(--text-soft)' }}>
                      Unit yang sudah ada dan pejabat SK aktif tidak akan tertimpa atau hilang.
                    </div>
                  </div>
                </>
              )}

              {autoGenMode === 'FAKULTAS_PRODI' && (
                <>
                  <div className="field">
                    <label>Kode Fakultas</label>
                    <input
                      className="input"
                      required
                      placeholder="FEB"
                      value={autoGenFacultyCode}
                      onChange={(e) => setAutoGenFacultyCode(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>Nama Fakultas</label>
                    <input
                      className="input"
                      required
                      placeholder="Fakultas Ekonomi & Bisnis"
                      value={autoGenFacultyName}
                      onChange={(e) => setAutoGenFacultyName(e.target.value)}
                    />
                  </div>
                  <div className="field full">
                    <label>Daftar Program Studi di Bawah Fakultas (1 baris = 1 Prodi)</label>
                    <textarea
                      className="textarea"
                      required
                      style={{ minHeight: 110 }}
                      value={autoGenProdiText}
                      onChange={(e) => setAutoGenProdiText(e.target.value)}
                      placeholder={'Manajemen\nAkuntansi\nBisnis Digital'}
                    />
                  </div>
                </>
              )}

              {autoGenMode === 'BIRO_BAGIAN' && (
                <>
                  <div className="field">
                    <label>Kode Biro</label>
                    <input
                      className="input"
                      required
                      placeholder="BKA"
                      value={autoGenBureauCode}
                      onChange={(e) => setAutoGenBureauCode(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>Nama Biro</label>
                    <input
                      className="input"
                      required
                      placeholder="Biro Kerjasama & Kemahasiswaan"
                      value={autoGenBureauName}
                      onChange={(e) => setAutoGenBureauName(e.target.value)}
                    />
                  </div>
                  <div className="field full">
                    <label>Format Bagian &amp; Subbagian (`Nama Bagian: Subbagian 1, Subbagian 2`)</label>
                    <textarea
                      className="textarea"
                      required
                      style={{ minHeight: 110 }}
                      value={autoGenBagianText}
                      onChange={(e) => setAutoGenBagianText(e.target.value)}
                    />
                  </div>
                </>
              )}

              <div className="field full" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setAutoGenModalOpen(false)}
                >
                  Batal
                </button>
                <button type="submit" className="btn btn-primary" disabled={autoGenSubmitting}>
                  {autoGenSubmitting ? 'Membentuk Struktur...' : 'Bentuk Struktur Sekarang'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL TUGASKAN PEJABAT STRUKTURAL KE UNIT */}
      {quickAssignOpen && (
        <div className="overlay-center no-print" onClick={() => setQuickAssignOpen(false)}>
          <div className="modal" style={{ width: 'min(640px, 100%)' }} onClick={(e) => e.stopPropagation()}>
            <div className="card-header">
              <h2 className="card-title">Penugasan Pejabat Struktural & Penerbitan SK</h2>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setQuickAssignOpen(false)}
              >
                <IconClose size={16} />
              </button>
            </div>
            <form onSubmit={handleQuickAssignSubmit} className="form-grid">
              <div className="field full">
                <label>Pegawai / Dosen yang Ditugaskan</label>
                <select
                  className="select"
                  required
                  value={qaEmployeeId}
                  onChange={(e) => setQaEmployeeId(e.target.value)}
                >
                  {employees.map((emp) => (
                    <option key={emp.employeeId} value={emp.employeeId}>
                      {emp.fullNameWithTitles} ({emp.employeeKind ?? 'DOSEN'} · {emp.nidnOrNip})
                    </option>
                  ))}
                </select>
              </div>
              <div className="field full">
                <label>Jabatan Struktural</label>
                <select
                  className="select"
                  value={qaPosCode}
                  onChange={(e) => handleSelectQaPosition(e.target.value)}
                >
                  {positions.map((p) => (
                    <option key={p.id} value={p.code}>
                      {p.name} ({p.defaultRoleCode ?? 'ALL'} · {p.bkdSksEquivalence} SKS BKD)
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Peran Sistem (RBAC)</label>
                <select
                  className="select"
                  value={qaRoleCode}
                  onChange={(e) => setQaRoleCode(e.target.value)}
                >
                  {ROLE_OPTIONS.map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Nomor SK Pengangkatan</label>
                <input
                  className="input"
                  required
                  value={qaSkNumber}
                  onChange={(e) => setQaSkNumber(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Tingkat Cakupan</label>
                <select
                  className="select"
                  value={qaScopeType}
                  onChange={(e) => setQaScopeType(e.target.value as ScopeType)}
                >
                  {ORG_UNIT_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.value}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Unit Organisasi yang Dipimpin</label>
                <select
                  className="select"
                  value={qaScopeUnitCode}
                  onChange={(e) => setQaScopeUnitCode(e.target.value)}
                >
                  {orgUnits.map((u) => (
                    <option key={u.id} value={u.code}>
                      [{u.unitType}] {u.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Tanggal Berlaku SK</label>
                <input
                  type="date"
                  className="input"
                  required
                  value={qaStartDate}
                  onChange={(e) => setQaStartDate(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Tanggal Berakhir (Opsional)</label>
                <input
                  type="date"
                  className="input"
                  value={qaEndDate}
                  onChange={(e) => setQaEndDate(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Pejabat Penandatangan</label>
                <input
                  className="input"
                  value={qaSignerName}
                  onChange={(e) => setQaSignerName(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Jabatan Penandatangan</label>
                <input
                  className="input"
                  value={qaSignerTitle}
                  onChange={(e) => setQaSignerTitle(e.target.value)}
                />
              </div>
              <div className="field full">
                <label>Uraian Tupoksi Jabatan (1 baris = 1 poin)</label>
                <textarea
                  className="textarea"
                  value={qaTupoksiText}
                  onChange={(e) => setQaTupoksiText(e.target.value)}
                />
              </div>
              <div className="field full" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setQuickAssignOpen(false)}
                >
                  Batal
                </button>
                <button type="submit" className="btn btn-primary">
                  Tetapkan Pejabat & Terbitkan SK
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL TAMBAH PEGAWAI BARU */}
      {createModalOpen && (
        <div className="overlay-center no-print" onClick={() => setCreateModalOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h2 style={{ margin: 0, fontSize: 18 }}>Tambah Dosen / Pegawai Baru</h2>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setCreateModalOpen(false)}
              >
                <IconClose />
              </button>
            </div>
            <form onSubmit={handleCreateEmployee} className="form-grid">
              <div className="field full">
                <label>Nama Lengkap & Gelar Akademik</label>
                <input
                  className="input"
                  required
                  placeholder="Contoh: Dr. Ratna Kusuma, M.T."
                  value={fullNameWithTitles}
                  onChange={(e) => setFullNameWithTitles(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Email Resmi Kampus</label>
                <input
                  className="input"
                  required
                  type="email"
                  placeholder="ratna@kampus.ac.id"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div className="field">
                <label>No. HP / WhatsApp</label>
                <input
                  className="input"
                  placeholder="081234567890"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                />
              </div>
              <div className="field">
                <label>NIK KTP (Wajib 16 Digit)</label>
                <input
                  className="input"
                  required
                  minLength={16}
                  maxLength={16}
                  placeholder="3201012345670001"
                  value={nik}
                  onChange={(e) => setNik(e.target.value)}
                />
              </div>
              <div className="field">
                <label>NPWP</label>
                <input
                  className="input"
                  placeholder="09.254.294.3-424.000"
                  value={npwp}
                  onChange={(e) => setNpwp(e.target.value)}
                />
              </div>
              <div className="field">
                <label>NIDN / NIDK / NIP</label>
                <input
                  className="input"
                  required
                  placeholder="0415088902"
                  value={nidnOrNip}
                  onChange={(e) => setNidnOrNip(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Kategori SDM</label>
                <select
                  className="select"
                  value={employeeKind}
                  onChange={(e) => setEmployeeKind(e.target.value as 'DOSEN' | 'TENDIK')}
                >
                  <option value="DOSEN">Dosen</option>
                  <option value="TENDIK">Tenaga Kependidikan (Tendik)</option>
                </select>
              </div>
              <div className="field">
                <label>Ikatan Kerja</label>
                <select
                  className="select"
                  value={employmentType}
                  onChange={(e) => setEmploymentType(e.target.value)}
                >
                  <option value="TETAP_YAYASAN">Tetap Yayasan</option>
                  <option value="PNS">PNS / DPK</option>
                  <option value="PPPK">PPPK</option>
                  <option value="KONTRAK">Kontrak</option>
                </select>
              </div>
              <div className="field">
                <label>Unit Homebase</label>
                <select
                  className="select"
                  value={homebaseUnitCode}
                  onChange={(e) => setHomebaseUnitCode(e.target.value)}
                >
                  {orgUnits.map((u) => (
                    <option key={u.id} value={u.code}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Jabatan Fungsional</label>
                <select
                  className="select"
                  value={academicRank}
                  onChange={(e) => setAcademicRank(e.target.value)}
                >
                  <option value="Tenaga Pengajar">Tenaga Pengajar</option>
                  <option value="Asisten Ahli">Asisten Ahli</option>
                  <option value="Lektor">Lektor</option>
                  <option value="Lektor Kepala">Lektor Kepala</option>
                  <option value="Guru Besar">Guru Besar</option>
                  <option value="Tenaga Administrasi">Tenaga Administrasi</option>
                </select>
              </div>
              <div className="field">
                <label>Pendidikan Tertinggi</label>
                <select
                  className="select"
                  value={highestEducation}
                  onChange={(e) => setHighestEducation(e.target.value)}
                >
                  <option value="S3">S3 / Doktor</option>
                  <option value="S2">S2 / Magister</option>
                  <option value="S1">S1 / Sarjana</option>
                  <option value="D3">D3 / Diploma</option>
                </select>
              </div>
              <div className="field full" style={{ marginTop: 6 }}>
                <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 6 }}>Gaji Awal Saat Rekrutmen (Opsional)</div>
                <p className="card-subtitle" style={{ margin: 0 }}>
                  Diinput oleh Biro Kepegawaian. Nilai tunjangan lain dan potongan diisi otomatis dari jabatan aktif,
                  lalu bisa disesuaikan di tab Gaji & Tunjangan. Slip gaji diterbitkan BAUK Keuangan.
                </p>
              </div>
              <div className="field">
                <label>Gaji Pokok (Rp)</label>
                <input
                  className="input"
                  type="number"
                  min={0}
                  placeholder="Kosongkan untuk hitung otomatis"
                  value={initialBaseSalary}
                  onChange={(e) => setInitialBaseSalary(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Tunjangan Struktural (Rp)</label>
                <input
                  className="input"
                  type="number"
                  min={0}
                  placeholder="Kosongkan untuk hitung otomatis"
                  value={initialStructuralAllowance}
                  onChange={(e) => setInitialStructuralAllowance(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Tunjangan Fungsional (Rp)</label>
                <input
                  className="input"
                  type="number"
                  min={0}
                  placeholder="Kosongkan untuk hitung otomatis"
                  value={initialFunctionalAllowance}
                  onChange={(e) => setInitialFunctionalAllowance(e.target.value)}
                />
              </div>
              <div className="field full" style={{ marginTop: 6 }}>
                <button type="submit" className="btn btn-primary">
                  Simpan & Lanjutkan ke Unggah Berkas
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL LOGIN KEYCLOAK SSO */}
      {ssoModalOpen && (
        <div className="overlay-center no-print" onClick={() => setSsoModalOpen(false)}>
          <div className="modal" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h2 style={{ margin: 0, fontSize: 18 }}>Masuk Keycloak SSO (Realm `kampus`)</h2>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setSsoModalOpen(false)}
              >
                <IconClose />
              </button>
            </div>
            <form onSubmit={handleSsoLogin} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="field">
                <label>Nama Pengguna SSO</label>
                <input
                  className="input"
                  required
                  value={ssoUsername}
                  onChange={(e) => setSsoUsername(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Kata Sandi</label>
                <input
                  className="input"
                  type="password"
                  required
                  value={ssoPassword}
                  onChange={(e) => setSsoPassword(e.target.value)}
                />
              </div>
              <p style={{ margin: 0, fontSize: 12, color: 'var(--text-soft)' }}>
                Akun uji kepegawaian: <code>hris.admin</code> atau <code>admin.akademik</code> (sandi:{' '}
                <code>kampus123</code>).
              </p>
              <button type="submit" className="btn btn-primary">
                Masuk ke SIMPEG
              </button>
            </form>
          </div>
        </div>
      )}

      {/* NOTIFIKASI TOAST */}
      {toast && (
        <div className={`toast no-print ${toast.kind === 'success' ? 'toast-success' : 'toast-error'}`}>
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            style={{ background: 'transparent', border: 0, color: '#fff', cursor: 'pointer', padding: 2 }}
            aria-label="Tutup notifikasi"
          >
            <IconClose size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
