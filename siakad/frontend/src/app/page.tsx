'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  IconAward,
  IconBookOpen,
  IconClipboardCheck,
  IconClose,
  IconDashboard,
  IconDatabaseSync,
  IconGraduation,
  IconMenu,
  IconPrinter,
  IconSearch,
  IconShield,
} from './components/SiakadIcons';
import CampusProfileSection from './components/CampusProfileSection';
import MasterDataSection from './components/MasterDataSection';
import SemesterSection from './components/SemesterSection';
import LecturerPortal, { LecturerSection } from './components/LecturerPortal';
import StudentPortal, { StudentSection } from './components/StudentPortal';

const SIAKAD_API = process.env.NEXT_PUBLIC_SIAKAD_API_URL ?? 'http://localhost:4001';
const HRIS_API = process.env.NEXT_PUBLIC_HRIS_API_URL ?? 'http://localhost:4002';
const KEUANGAN_API = process.env.NEXT_PUBLIC_KEUANGAN_API_URL ?? 'http://localhost:4003';

type NavTab =
  | 'overview'
  | 'campus-profile'
  | 'master-data'
  | 'semester'
  | 'students'
  | 'attendance'
  | 'grading'
  | 'graduation'
  | 'lecturer-home'
  | 'lecturer-schedule'
  | 'lecturer-classes'
  | 'lecturer-advisees'
  | 'lecturer-profile'
  | 'student-home'
  | 'student-krs'
  | 'student-schedule'
  | 'student-billing'
  | 'student-grades'
  | 'student-profile'
  | 'student-data';

const STUDENT_TABS: NavTab[] = [
  'student-home',
  'student-krs',
  'student-schedule',
  'student-billing',
  'student-grades',
  'student-profile',
  'student-data',
];

interface ScopedRoleClaim {
  roleCode: string;
  positionCode: string;
  positionName: string;
  skNumber: string;
  scopeType: string;
  scopeUnitId: string | null;
  scopeUnitName: string;
}

interface EmployeeProfile {
  employeeId: string;
  fullNameWithTitles: string;
  nidnOrNip: string;
  photoDocumentId?: string | null;
  activePositions: ScopedRoleClaim[];
}

interface Invoice {
  invoiceNumber: string;
  nim: string;
  customerName: string;
  semesterCode: string;
  amount: number;
  status: 'UNPAID' | 'PAID';
  virtualAccountNo: string | null;
}

interface Student {
  nim: string;
  fullName: string;
  studyProgramCode: string;
  studyProgramName: string;
  admissionPath: string;
  status: string;
}

interface ClassOffering {
  id: string;
  courseCode: string;
  courseName: string;
  sks: number;
  capacity: number;
  enrolledCount: number;
  lecturerEmployeeId?: string;
  lecturerName?: string | null;
  lecturerNidn?: string | null;
}

interface LecturerOpt { employeeId: string; fullName: string; nidnOrNip: string | null }

interface KrsRecord {
  nim: string;
  studyProgramId: string;
  semesterCode: string;
  classIds: string[];
  totalSks: number;
  approvalStatus: 'DIAJUKAN' | 'DISETUJUI_PA';
  approvedByPosition?: string;
  lmsEnrollments?: Array<{ classId: string; courseCode: string; provider: string; externalId?: string }>;
}

interface SsoUserProfile {
  sub: string;
  username: string;
  name: string;
  email?: string;
  roles: string[];
  employeeId?: string;
  nim?: string;
}

type RoleFamily =
  | 'SUPER_ADMIN'
  | 'AKADEMIK'
  | 'PRODI'
  | 'DOSEN'
  | 'MAHASISWA'
  | 'DEKAN'
  | 'REKTORAT'
  | 'LPM'
  | 'KEUANGAN';

interface RoleGrant {
  family: RoleFamily;
  label: string;
  sourceRoles: string[];
  scopeUnitIds: string[];
  scopeUnitNames: string[];
}

const ROLE_FAMILY_LABEL: Record<string, string> = {
  SUPER_ADMIN: 'Super Admin',
  AKADEMIK: 'Akademik (BAAK)',
  PRODI: 'Prodi',
  DOSEN: 'Dosen',
  MAHASISWA: 'Mahasiswa',
  DEKAN: 'Dekan',
  REKTORAT: 'Rektorat',
  LPM: 'LPM',
  KEUANGAN: 'Keuangan',
};

const ROLE_PRIORITY: RoleFamily[] = [
  'SUPER_ADMIN',
  'AKADEMIK',
  'PRODI',
  'DOSEN',
  'MAHASISWA',
  'DEKAN',
  'REKTORAT',
  'LPM',
  'KEUANGAN',
];

function familyForRoleCode(role: string): RoleFamily | null {
  const r = role.toUpperCase();
  if (r === 'SUPER_ADMIN') return 'SUPER_ADMIN';
  if (['ADMIN_AKADEMIK', 'KABIRO', 'KABAG', 'KASUBAG'].includes(r)) return 'AKADEMIK';
  if (['KAPRODI', 'SEKPRODI', 'STAF_PRODI'].includes(r)) return 'PRODI';
  if (r === 'DOSEN') return 'DOSEN';
  if (r === 'MAHASISWA') return 'MAHASISWA';
  if (r === 'DEKAN' || r === 'WADEK') return 'DEKAN';
  if (r === 'REKTORAT') return 'REKTORAT';
  if (r === 'LPM') return 'LPM';
  if (r === 'KEUANGAN') return 'KEUANGAN';
  return null;
}

function buildLocalGrants(
  user: SsoUserProfile | null,
  emp: EmployeeProfile | null,
): RoleGrant[] {
  if (!user) return [];
  const byFamily = new Map<RoleFamily, RoleGrant>();
  const add = (family: RoleFamily, sourceRole: string, scopeId?: string | null, scopeName?: string | null) => {
    const existing = byFamily.get(family);
    if (existing) {
      if (!existing.sourceRoles.includes(sourceRole)) existing.sourceRoles.push(sourceRole);
      if (scopeId && !existing.scopeUnitIds.includes(scopeId)) existing.scopeUnitIds.push(scopeId);
      if (scopeName && !existing.scopeUnitNames.includes(scopeName)) existing.scopeUnitNames.push(scopeName);
      return;
    }
    byFamily.set(family, {
      family,
      label: ROLE_FAMILY_LABEL[family] ?? family,
      sourceRoles: [sourceRole],
      scopeUnitIds: scopeId ? [scopeId] : [],
      scopeUnitNames: scopeName ? [scopeName] : [],
    });
  };
  for (const role of user.roles ?? []) {
    const family = familyForRoleCode(role);
    if (family) add(family, role.toUpperCase());
  }
  for (const pos of emp?.activePositions ?? []) {
    const family = familyForRoleCode(pos.roleCode);
    if (family) {
      add(family, pos.roleCode.toUpperCase(), pos.scopeUnitId, pos.scopeUnitName);
      if (family === 'PRODI') {
        const grant = byFamily.get('PRODI')!;
        grant.label = `Prodi — ${pos.scopeUnitName}`;
      }
    }
  }
  if (user.nim && !byFamily.has('MAHASISWA')) add('MAHASISWA', 'MAHASISWA', user.nim, user.nim);
  return [...byFamily.values()];
}

function landingTabForFamily(family: string | null | undefined): NavTab {
  switch (family) {
    case 'MAHASISWA':
      return 'student-home';
    case 'DOSEN':
      return 'lecturer-home';
    case 'PRODI':
      return 'master-data';
    default:
      return 'overview';
  }
}

interface ClassSessionRecord {
  id: string;
  sessionNumber: number;
  sessionDate: string;
  topic: string;
  lecturerEmployeeId: string;
  syncedToHris: boolean;
  attendances: Array<{ nim: string; fullName: string; status: string }>;
}

interface KhsReport {
  nim: string;
  fullName: string;
  studyProgramName: string;
  semesterCode: string;
  ips: number;
  ipk: number;
  semesterSks: number;
  cumulativeSks: number;
  maxAllowedSks: number;
  items: Array<{
    classId: string;
    courseCode: string;
    courseName: string;
    sks: number;
    numericScore: number | null;
    letterGrade: string | null;
    gradePoint: number | null;
    isGradeLocked: boolean;
    attendancePercentage: number;
    eligibleForExam: boolean;
  }>;
}

interface GradeComponentRow {
  code: string;
  name: string;
  weightPercent: number;
  score: number | null;
}

interface GradeRevision {
  id: string;
  nim: string;
  fullName: string;
  courseCode: string;
  courseName: string;
  semesterCode: string;
  requestedByEmployeeId: string;
  reason: string;
  oldNumericScore: number | null;
  oldLetterGrade: string | null;
  newNumericScore: number;
  status: string;
  decidedByEmployeeId: string | null;
  decisionNote: string | null;
  createdAtIso: string;
}

interface GraduationRecord {
  id: string;
  nim: string;
  fullName: string;
  yudisiumDecreeNumber: string;
  yudisiumDate: string;
  finalIpk: number;
  totalSks: number;
  pisnNumber: string;
  isSlimsCleared: boolean;
  isFinanceCleared: boolean;
}

interface PddiktiQueueItem {
  id: string;
  semesterCode: string;
  entityType: string;
  checkpoint: 1 | 2;
  syncStatus: string;
  errorMessage: string | null;
  lastSyncedAtIso: string | null;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string; desc: string }> = [
  {
    id: 'overview',
    label: 'Dashboard',
    desc: 'Ringkasan kegiatan akademik kampus dalam satu layar',
  },
  {
    id: 'campus-profile',
    label: 'Profil Kampus',
    desc: 'Identitas kampus: nama, kode PT, rektor, kontak, dan alamat. Hanya Super Admin yang dapat mengubahnya',
  },
  {
    id: 'master-data',
    label: 'Kurikulum & Data Induk',
    desc: 'Data fakultas, program studi, kurikulum, mata kuliah, dan skala nilai',
  },
  {
    id: 'semester',
    label: 'Kelas, Jadwal & Evaluasi',
    desc: 'Kelas yang dibuka, jadwal kuliah, setelan semester, dan evaluasi hasil studi',
  },
  {
    id: 'students',
    label: 'Mahasiswa & KRS',
    desc: 'Cari mahasiswa, kelola KRS, dan pantau status pembayaran kuliah',
  },
  {
    id: 'attendance',
    label: 'Presensi & Perkuliahan',
    desc: 'Catat kehadiran mahasiswa dan kirim realisasi mengajar ke SIMPEG',
  },
  {
    id: 'grading',
    label: 'Nilai & KHS (SN-Dikti)',
    desc: 'Masukkan nilai, kunci nilai, lihat IPS/IPK, dan cetak KHS',
  },
  {
    id: 'lecturer-home',
    label: 'Dashboard',
    desc: 'Kelas ampu, tugas presensi dan nilai, KRS anak bimbingan, serta jadwal mengajar hari ini',
  },
  {
    id: 'lecturer-schedule',
    label: 'Jadwal Mengajar',
    desc: 'Seluruh kelas yang diampu pada semester berjalan, terurut hari dan jam',
  },
  {
    id: 'lecturer-classes',
    label: 'Kelas Saya',
    desc: 'Daftar mahasiswa peserta per kelas ampu, kehadiran, dan status nilai',
  },
  {
    id: 'lecturer-advisees',
    label: 'Bimbingan PA',
    desc: 'Anak bimbingan dosen wali dan persetujuan KRS yang menunggu',
  },
  {
    id: 'lecturer-profile',
    label: 'Profil Dosen',
    desc: 'Biodata dan jabatan dari SIMPEG, foto profil SIMPEG, dan realisasi BKD tersinkron',
  },
  {
    id: 'graduation',
    label: 'Yudisium & PDDikti',
    desc: 'Cek bebas pustaka, sahkan yudisium, dan sinkronkan data ke PDDikti',
  },
  {
    id: 'student-home',
    label: 'Portal Mahasiswa',
    desc: 'Pratinjau tampilan mahasiswa: beranda, KRS, jadwal, tagihan, nilai, dan profil akademik',
  },
];

const STUDENT_NAV_ITEMS: Array<{ id: NavTab; label: string; desc: string }> = [
  { id: 'student-home', label: 'Dashboard', desc: 'Ringkasan IPK, KRS, jadwal hari ini, dan status tagihan' },
  { id: 'student-krs', label: 'Pengisian KRS', desc: 'Ambil mata kuliah, cek batas SKS dan gerbang bebas tagihan' },
  { id: 'student-schedule', label: 'Jadwal Kuliah', desc: 'Jadwal mingguan dari KRS dan presensi saya per mata kuliah' },
  { id: 'student-billing', label: 'Tagihan & Riwayat Bayar', desc: 'Tagihan kuliah, nomor BRIVA, bayar simulasi, dan riwayat transaksi' },
  { id: 'student-grades', label: 'Nilai & KHS', desc: 'IPS, IPK, nilai per mata kuliah, dan status penguncian nilai' },
  { id: 'student-profile', label: 'Profil Akademik', desc: 'Biodata mahasiswa dan riwayat status per semester' },
  { id: 'student-data', label: 'Data Diri', desc: 'Formulir A-F, berkas, foto profil, dan cetak KTM' },
];

function formatRupiah(val: number): string {
  return `Rp ${Number(val || 0).toLocaleString('id-ID')}`;
}

export default function SiakadPortalPage() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [dbMode, setDbMode] = useState('memeriksa...');
  const [lmsMode, setLmsMode] = useState('GOOGLE_CLASSROOM');
  const [slimsMode, setSlimsMode] = useState('MOCK');
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const [employee, setEmployee] = useState<EmployeeProfile | null>(null);
  const [activePositionIdx, setActivePositionIdx] = useState(0);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<ClassOffering[]>([]);
  const [lecturerOptions, setLecturerOptions] = useState<LecturerOpt[]>([]);
  const [selectedNim, setSelectedNim] = useState('2026101001');
  const [selectedClassId, setSelectedClassId] = useState('cls-if101-a');
  const [currentKrs, setCurrentKrs] = useState<KrsRecord | null>(null);

  // Filter Mahasiswa
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'AKTIF' | 'LULUS'>('ALL');
  const [drawerStudentNim, setDrawerStudentNim] = useState<string | null>(null);

  // Keycloak SSO state
  const [ssoModalOpen, setSsoModalOpen] = useState(false);
  const [ssoUsername, setSsoUsername] = useState('budi.santoso');
  const [ssoPassword, setSsoPassword] = useState('kampus123');
  const [ssoToken, setSsoToken] = useState<string | null>(null);
  const [ssoUser, setSsoUser] = useState<SsoUserProfile | null>(null);
  const [roleGrants, setRoleGrants] = useState<RoleGrant[]>([]);
  const [activeRoleFamily, setActiveRoleFamily] = useState<string | null>(null);
  const [dosenPendingCount, setDosenPendingCount] = useState(0);
  // Roster kelas ampu untuk konteks Dosen (dropdown presensi/nilai dibatasi peserta kelas).
  const [lecturerRosterByClass, setLecturerRosterByClass] = useState<
    Record<string, Array<{ nim: string; fullName: string }>>
  >({});

  // Presensi state
  const [sessionNumber, setSessionNumber] = useState(1);
  const [sessionTopic, setSessionTopic] = useState('Pengantar Algoritma & Struktur Data');
  const [attendanceStatus, setAttendanceStatus] = useState<'HADIR' | 'IZIN' | 'SAKIT' | 'ALPHA'>('HADIR');
  const [sessions, setSessions] = useState<ClassSessionRecord[]>([]);

  // Nilai & KHS state
  const [numericScore, setNumericScore] = useState(88);
  const [khs, setKhs] = useState<KhsReport | null>(null);
  const [componentsModalOpen, setComponentsModalOpen] = useState(false);
  const [gradeComponents, setGradeComponents] = useState<GradeComponentRow[]>([
    { code: 'TUGAS', name: 'Tugas', weightPercent: 30, score: null },
    { code: 'UTS', name: 'Ujian Tengah Semester', weightPercent: 30, score: null },
    { code: 'UAS', name: 'Ujian Akhir Semester', weightPercent: 40, score: null },
  ]);
  const [revisionModalOpen, setRevisionModalOpen] = useState(false);
  const [revisionScore, setRevisionScore] = useState(90);
  const [revisionReason, setRevisionReason] = useState('');
  const [gradeRevisions, setGradeRevisions] = useState<GradeRevision[]>([]);

  // Yudisium & SLiMS state
  const [slimsStatus, setSlimsStatus] = useState<string>('Belum dicek');
  const [yudisiumDecree, setYudisiumDecree] = useState('SK/YUD/2026/001');
  const [minTotalSks, setMinTotalSks] = useState(6);
  const [graduations, setGraduations] = useState<GraduationRecord[]>([]);

  // PDDikti queue state
  const [pddiktiQueue, setPddiktiQueue] = useState<PddiktiQueueItem[]>([]);

  function showToast(kind: 'success' | 'error', text: string) {
    setToast({ kind, text });
  }

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  function authHeaders(
    overrideToken?: string | null,
    familyOverride?: string | null,
  ): Record<string, string> {
    const tok = overrideToken !== undefined ? overrideToken : ssoToken;
    const fam = familyOverride !== undefined ? familyOverride : activeRoleFamily;
    return {
      ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
      ...(tok && fam ? { 'x-active-role-family': fam } : {}),
    };
  }

  async function loadLifecycleData(nim: string, classId: string, overrideToken?: string | null, familyOverride?: string | null) {
    try {
      const headers = authHeaders(overrideToken, familyOverride);
      const [sessRes, khsRes, gradRes, pddRes, krsRes] = await Promise.all([
        fetch(`${SIAKAD_API}/api/v1/academic/classes/${classId}/sessions`, { headers }),
        fetch(`${SIAKAD_API}/api/v1/academic/khs?nim=${encodeURIComponent(nim)}&semesterCode=20261`, {
          headers,
        }),
        fetch(`${SIAKAD_API}/api/v1/academic/graduations`, { headers }),
        fetch(`${SIAKAD_API}/api/v1/academic/pddikti/queue?semesterCode=20261`, { headers }),
        fetch(`${SIAKAD_API}/api/v1/academic/krs/${encodeURIComponent(nim)}`, { headers }),
      ]);
      if (sessRes.ok) setSessions(await sessRes.json());
      if (khsRes.ok) setKhs(await khsRes.json());
      else setKhs(null);
      if (gradRes.ok) setGraduations(await gradRes.json());
      if (pddRes.ok) setPddiktiQueue(await pddRes.json());
      if (krsRes.ok) {
        const txt = await krsRes.text();
        setCurrentKrs(txt ? (JSON.parse(txt) as KrsRecord) : null);
      } else {
        setCurrentKrs(null);
      }
    } catch {
      // Abaikan jika backend belum aktif
    }
  }

  async function loadInitialData(
    overrideToken?: string | null,
    familyOverride?: string | null,
    applyLanding = false,
  ) {
    setLoading(true);
    try {
      const headers = authHeaders(overrideToken, familyOverride);
      // Profil jabatan diambil dari SIMPEG untuk pegawai yang login SSO
      // (bukan pegawai contoh). Fallback emp-budi-001 hanya untuk mode tanpa login.
      let loginEmployeeId: string | undefined;
      let loginUser: SsoUserProfile | null = null;
      try {
        loginUser = JSON.parse(
          window.sessionStorage.getItem('siakad_sso_user') ?? 'null',
        ) as SsoUserProfile | null;
        loginEmployeeId = loginUser?.employeeId;
      } catch {
        loginEmployeeId = undefined;
      }
      const profileEmployeeId = loginUser ? (loginUser.employeeId ?? '') : 'emp-budi-001';
      const [healthRes, empRes, invRes, stuRes, clsRes, lectRes] = await Promise.all([
        fetch(`${SIAKAD_API}/api/v1/health`).catch(() => null),
        profileEmployeeId
          ? fetch(`${HRIS_API}/api/v1/employees/${encodeURIComponent(profileEmployeeId)}/roles`, { headers }).catch(() => null)
          : Promise.resolve(null),
        fetch(`${KEUANGAN_API}/api/v1/invoices`, { headers }).catch(() => null),
        fetch(`${SIAKAD_API}/api/v1/students`, { headers }).catch(() => null),
        fetch(`${SIAKAD_API}/api/v1/academic/classes`, { headers }).catch(() => null),
        fetch(`${SIAKAD_API}/api/v1/academic/lecturers`, { headers }).catch(() => null),
      ]);
      if (lectRes?.ok) setLecturerOptions(await lectRes.json());

      if (healthRes?.ok) {
        const h = await healthRes.json();
        setDbMode(h.databaseMode ?? 'postgresql');
        setLmsMode(h.modes?.lms ?? 'GOOGLE_CLASSROOM');
        setSlimsMode(h.modes?.slims ?? 'MOCK');
      }
      let empProfile: EmployeeProfile | null = null;
      if (empRes?.ok) {
        empProfile = (await empRes.json()) as EmployeeProfile;
        setEmployee(empProfile);
      }
      if (invRes?.ok) setInvoices(await invRes.json());

      // Konteks peran: dari endpoint /auth/contexts (SSO + SIMPEG),
      // digabung dengan jabatan SIMPEG yang baru diambil sebagai cadangan.
      let selectedFamily: string | null = familyOverride ?? null;
      const effectiveToken = overrideToken !== undefined ? overrideToken : ssoToken;
      if (effectiveToken && loginUser) {
        let endpointGrants: RoleGrant[] = [];
        try {
          const ctxRes = await fetch(`${SIAKAD_API}/api/v1/auth/contexts`, {
            headers: { Authorization: `Bearer ${effectiveToken}` },
          });
          if (ctxRes.ok) {
            const ctxData = await ctxRes.json();
            endpointGrants = (ctxData.grants ?? []) as RoleGrant[];
          }
        } catch {
          // abaikan, cadangan lokal di bawah tetap dipakai
        }
        const localGrants = buildLocalGrants(loginUser, empProfile);
        const merged = new Map<string, RoleGrant>();
        for (const grant of [...endpointGrants, ...localGrants]) {
          const existing = merged.get(grant.family);
          if (!existing) {
            merged.set(grant.family, { ...grant });
          } else {
            existing.sourceRoles = [...new Set([...existing.sourceRoles, ...grant.sourceRoles])];
            existing.scopeUnitIds = [...new Set([...existing.scopeUnitIds, ...grant.scopeUnitIds])];
            existing.scopeUnitNames = [...new Set([...existing.scopeUnitNames, ...grant.scopeUnitNames])];
            if (grant.family === 'PRODI' && grant.label.includes('—')) existing.label = grant.label;
          }
        }
        const grants = [...merged.values()];
        if (grants.length > 0) {
          setRoleGrants(grants);
          const storageKey = `siakad_active_role:${loginUser.sub || loginUser.username}`;
          const savedFamily = window.localStorage.getItem(storageKey);
          selectedFamily =
            familyOverride ??
            (savedFamily && grants.some((g) => g.family === savedFamily) ? savedFamily : null) ??
            activeRoleFamily ??
            ROLE_PRIORITY.find((f) => grants.some((g) => g.family === f)) ??
            grants[0].family;
          setActiveRoleFamily(selectedFamily);
          if (applyLanding) setActiveTab(landingTabForFamily(selectedFamily));
        }
      }

      let activeNim = selectedNim;
      if (stuRes?.ok) {
        const list: Student[] = await stuRes.json();
        setStudents(list);
        if (list.length > 0 && !list.some((s) => s.nim === activeNim)) {
          activeNim = list[0].nim;
          setSelectedNim(activeNim);
        }
      } else if (stuRes?.status === 401) {
        showToast('error', 'Login SSO Keycloak diperlukan untuk mengakses data SIAKAD.');
      }

      let activeClass = selectedClassId;
      let loadedClasses: ClassOffering[] = [];
      if (clsRes?.ok) {
        const clsList: ClassOffering[] = await clsRes.json();
        loadedClasses = clsList;
        setClasses(clsList);
        if (clsList.length > 0 && !clsList.some((c) => c.id === activeClass)) {
          activeClass = clsList[0].id;
          setSelectedClassId(activeClass);
        }
      }
      await loadLifecycleData(activeNim, activeClass, overrideToken, selectedFamily);

      // Penanda tugas peran Dosen: kelas ampu yang belum mempunyai presensi sama sekali.
      try {
        const taught = loadedClasses.filter(
          (c) => c.lecturerEmployeeId === profileEmployeeId,
        );
        if (taught.length > 0 && effectiveToken) {
          const sessionLists = await Promise.all(
            taught.map((c) =>
              fetch(`${SIAKAD_API}/api/v1/academic/classes/${c.id}/sessions`, {
                headers: authHeaders(overrideToken, selectedFamily),
              })
                .then(async (r) => (r.ok ? ((await r.json()) as unknown[]) : []))
                .catch(() => []),
            ),
          );
          setDosenPendingCount(sessionLists.filter((list) => list.length === 0).length);
        } else {
          setDosenPendingCount(0);
        }
      } catch {
        // abaikan
      }
    } catch {
      setDbMode('offline');
      showToast('error', `Gagal terhubung ke SIAKAD (${SIAKAD_API}).`);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const savedToken =
      typeof window !== 'undefined' ? window.sessionStorage.getItem('siakad_sso_token') : null;
    const savedUser =
      typeof window !== 'undefined' ? window.sessionStorage.getItem('siakad_sso_user') : null;
    if (savedToken && savedUser) {
      setSsoToken(savedToken);
      try {
        const parsed = JSON.parse(savedUser) as SsoUserProfile;
        setSsoUser(parsed);
        if (parsed.roles.includes('MAHASISWA')) {
          if (parsed.nim) setSelectedNim(parsed.nim);
          setActiveTab('student-home');
        }
      } catch {
        // abaikan
      }
      void loadInitialData(savedToken, null, true);
    } else {
      if (typeof window !== "undefined") window.location.replace("/login");
      return;
    }

    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      const channel = new BroadcastChannel('siakad_sso_auth');
      channel.onmessage = async (event) => {
        const msg = event.data;
        if (msg?.type === 'SSO_LOGIN_SUCCESS' && msg.accessToken && msg.user) {
          setSsoToken(msg.accessToken);
          setSsoUser(msg.user);
          window.sessionStorage.setItem('siakad_sso_token', msg.accessToken);
          window.sessionStorage.setItem('siakad_sso_user', JSON.stringify(msg.user));
          if (msg.user.nim) setSelectedNim(msg.user.nim);
          if (msg.user.roles?.includes('MAHASISWA')) {
            setActiveTab('student-home');
          } else {
            setActiveTab('overview');
          }
          showToast(
            'success',
            `Login SSO berhasil sebagai ${msg.user.name} (${msg.user.roles.join(', ')}).`,
          );
          await loadInitialData(msg.accessToken, null, true);
        }
      };
      return () => channel.close();
    }
  }, []);

  useEffect(() => {
    void loadLifecycleData(selectedNim, selectedClassId, null, activeRoleFamily);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedNim, selectedClassId, activeRoleFamily]);

  const activeClaim = employee?.activePositions[activePositionIdx];
  const activeEmployeeId = ssoUser
    ? (ssoUser.employeeId ?? employee?.employeeId ?? '')
    : (employee?.employeeId ?? 'emp-budi-001');
  // Hak akses prodi mengikuti jabatan Kaprodi/Sekretaris Prodi di SIMPEG.
  // Tanpa login SSO (mode demo) atau Admin Akademik = tidak dibatasi prodi.
  const prodiPositions = (employee?.activePositions ?? []).filter((p) =>
    ['KAPRODI', 'SEKPRODI', 'STAF_PRODI'].includes(p.roleCode),
  );
  const prodiGrant = roleGrants.find((g) => g.family === 'PRODI');
  const programAccess = {
    unrestricted:
      !ssoUser ||
      (activeRoleFamily
        ? ['SUPER_ADMIN', 'AKADEMIK'].includes(activeRoleFamily) ||
          (activeRoleFamily === 'PRODI' && prodiPositions.some((p) => !p.scopeUnitId))
        : ssoUser.roles.some((r) => familyForRoleCode(r) === 'AKADEMIK' || r === 'SUPER_ADMIN') ||
          prodiPositions.some((p) => !p.scopeUnitId)),
    programs:
      activeRoleFamily === 'PRODI'
        ? [
            ...new Set([
              ...(prodiGrant?.scopeUnitIds ?? []),
              ...(prodiPositions.map((p) => p.scopeUnitId).filter(Boolean) as string[]),
            ]),
          ]
        : activeRoleFamily
          ? []
          : (prodiPositions.map((p) => p.scopeUnitId).filter(Boolean) as string[]),
    scopes:
      activeRoleFamily === 'PRODI' || !activeRoleFamily
        ? prodiPositions.map((p) => `${p.roleCode} — ${p.scopeUnitName}`)
        : [],
  };
  const lecturerNameOf = (employeeId: string | null | undefined): string => {
    if (!employeeId) return '-';
    return (
      classes.find((c) => c.lecturerEmployeeId === employeeId)?.lecturerName ??
      lecturerOptions.find((l) => l.employeeId === employeeId)?.fullName ??
      (employee?.employeeId === employeeId ? employee.fullNameWithTitles : employeeId)
    );
  };
  const isStudentUser = ssoUser
    ? activeRoleFamily
      ? activeRoleFamily === 'MAHASISWA'
      : Boolean(ssoUser.roles.includes('MAHASISWA'))
    : false;
  // Super Admin aktif hanya bila konteks aktifnya Super Admin. Mode demo
  // tanpa login bukan Super Admin, jadi profil kampus hanya tampil.
  const isSuperAdmin = ssoUser
    ? activeRoleFamily
      ? activeRoleFamily === 'SUPER_ADMIN'
      : Boolean(
          ssoUser.roles.includes('SUPER_ADMIN') ||
            (employee?.activePositions ?? []).some((p) => p.roleCode === 'SUPER_ADMIN'),
        )
    : false;
  const currentUserLabel = isSuperAdmin
    ? `${ssoUser?.name ?? employee?.fullNameWithTitles ?? 'Super Admin'} (Super Admin)`
    : ssoUser
      ? `${ssoUser.name} (${ssoUser.roles.join(', ') || 'SSO'})`
      : 'mode demo tanpa login SSO';
  const lockedStudentNim = isStudentUser && ssoUser?.nim ? ssoUser.nim : null;

  const isLecturerContext = Boolean(ssoUser) && activeRoleFamily === 'DOSEN';
  // Dropdown kelas untuk dosen hanya menampilkan kelas ampu sendiri; server
  // juga menolak presensi/nilai untuk kelas orang lain.
  const classOptionsForUser = isLecturerContext
    ? classes.filter((c) => c.lecturerEmployeeId === activeEmployeeId)
    : classes;
  const participantOptionsForSelectedClass = isLecturerContext
    ? lecturerRosterByClass[selectedClassId] ?? []
    : [];
  const studentOptionsForLecturer =
    isLecturerContext && participantOptionsForSelectedClass.length > 0
      ? participantOptionsForSelectedClass
      : students;

  useEffect(() => {
    if (!isLecturerContext || !ssoToken) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `${SIAKAD_API}/api/v1/lecturer-portal/classes?employeeId=${encodeURIComponent(activeEmployeeId)}&semesterCode=20261`,
          { headers: authHeaders() },
        );
        if (!res.ok || cancelled) return;
        const data = await res.json();
        const map: Record<string, Array<{ nim: string; fullName: string }>> = {};
        for (const cls of data.classes ?? []) {
          map[cls.id] = (cls.participants ?? []).map(
            (p: { nim: string; fullName: string }) => ({ nim: p.nim, fullName: p.fullName }),
          );
        }
        if (!cancelled) setLecturerRosterByClass(map);
      } catch {
        // Portal Dosen akan menampilkan pesan galatnya sendiri bila dibuka.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeRoleFamily, ssoToken]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((s) => {
      if (filterStatus !== 'ALL' && s.status !== filterStatus) return false;
      if (!q) return true;
      return (
        s.nim.toLowerCase().includes(q) ||
        s.fullName.toLowerCase().includes(q) ||
        s.studyProgramName.toLowerCase().includes(q) ||
        s.admissionPath.toLowerCase().includes(q)
      );
    });
  }, [students, searchQuery, filterStatus]);

  const stats = useMemo(() => ({
    activeStudents: students.filter((s) => s.status === 'ACTIVE').length,
    graduatedStudents: students.filter((s) => s.status === 'GRADUATED').length,
    unpaidInvoices: invoices.filter((i) => i.status === 'UNPAID').length,
    paidInvoices: invoices.filter((i) => i.status === 'PAID').length,
    totalEnrolled: classes.reduce((sum, c) => sum + (c.enrolledCount ?? 0), 0),
    totalCapacity: classes.reduce((sum, c) => sum + (c.capacity ?? 0), 0),
    syncedCount: pddiktiQueue.filter((q) => q.syncStatus === 'SYNCED').length,
    pendingOrError: pddiktiQueue.filter((q) => q.syncStatus !== 'SYNCED').length,
  }), [students, invoices, classes, pddiktiQueue]);

  const selectedStudent = useMemo(
    () => students.find((s) => s.nim === selectedNim) ?? null,
    [students, selectedNim],
  );

  const drawerStudent = useMemo(
    () => students.find((s) => s.nim === drawerStudentNim) ?? null,
    [students, drawerStudentNim],
  );

  const selectedStudentInvoices = useMemo(
    () => invoices.filter((i) => i.nim === selectedNim),
    [invoices, selectedNim],
  );

  async function handleKeycloakLogin(e: FormEvent) {
    e.preventDefault();
    const res = await fetch(`${SIAKAD_API}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: ssoUsername, password: ssoPassword }),
    });
    const data = await res.json();
    if (res.ok) {
      setSsoToken(data.accessToken);
      setSsoUser(data.user);
      window.sessionStorage.setItem('siakad_sso_token', data.accessToken);
      window.sessionStorage.setItem('siakad_sso_user', JSON.stringify(data.user));
      if (data.user.nim) setSelectedNim(data.user.nim);
      if (data.user.roles.includes('MAHASISWA')) {
        setActiveTab('student-home');
      }
      setSsoModalOpen(false);
      showToast(
        'success',
        `Login SSO berhasil sebagai ${data.user.name} (${data.user.roles.join(', ')}).`,
      );
      await loadInitialData(data.accessToken, null, true);
    } else {
      showToast('error', `Login SSO gagal: ${data.message ?? 'periksa username/sandi Keycloak'}`);
    }
  }

  async function handleKeycloakLogout() {
    await fetch(`${SIAKAD_API}/api/v1/auth/logout`, { method: 'POST' }).catch(() => {});
    setSsoToken(null);
    setSsoUser(null);
    setRoleGrants([]);
    setActiveRoleFamily(null);
    setDosenPendingCount(0);
    window.sessionStorage.removeItem('siakad_sso_token');
    window.sessionStorage.removeItem('siakad_sso_user');
    setActiveTab('overview');
    if (typeof window !== "undefined") window.location.replace("/login");
  }

  async function handleSimulateBriva(invoiceNumber: string) {
    await fetch(`${KEUANGAN_API}/api/v1/invoices/${invoiceNumber}/briva`, {
      method: 'POST',
      headers: authHeaders(),
    });
    const payRes = await fetch(`${KEUANGAN_API}/api/v1/mock/pay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({
        invoiceNumber,
        idempotencyKey: `siakad-ui-${invoiceNumber}-${Date.now()}`,
      }),
    });
    if (payRes.ok) {
      showToast('success', `Tagihan ${invoiceNumber} dilunasi via BRIVA MOCK & webhook dikirim ke SIAKAD.`);
      await loadInitialData();
    } else {
      showToast('error', `Gagal mensimulasikan pembayaran BRIVA untuk ${invoiceNumber}.`);
    }
  }

  async function handleSubmitKrs() {
    if (classes.length === 0) return;
    const res = await fetch(`${SIAKAD_API}/api/v1/academic/krs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({
        nim: selectedNim,
        studyProgramId: 'prodi-ti',
        semesterCode: '20261',
        classIds: classes.map((c) => c.id),
      }),
    });
    const data = await res.json();
    if (res.ok) {
      showToast('success', `KRS NIM ${selectedNim} (${data.totalSks} SKS) berhasil diajukan.`);
      await loadInitialData();
    } else {
      showToast('error', `KRS ditolak: ${data.message ?? 'cek status tagihan UKT di Keuangan'}`);
    }
  }

  async function handleApproveKrs() {
    const res = await fetch(`${SIAKAD_API}/api/v1/academic/krs/${selectedNim}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ approverEmployeeId: activeEmployeeId }),
    });
    const data = await res.json();
    if (res.ok) {
      showToast(
        'success',
        `KRS NIM ${selectedNim} disetujui (${data.approvedByPosition}), disinkronkan ke LMS (${data.lmsEnrollments?.length ?? 0} kelas) & antrean PDDikti.`,
      );
      await loadInitialData();
    } else {
      showToast('error', `Persetujuan KRS gagal: ${data.message ?? 'error'}`);
    }
  }

  async function handleRecordSession(e?: FormEvent) {
    if (e) e.preventDefault();
    const res = await fetch(`${SIAKAD_API}/api/v1/academic/classes/${selectedClassId}/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({
        sessionNumber: Number(sessionNumber),
        topic: sessionTopic,
        lecturerEmployeeId: activeEmployeeId,
        attendances: [{ nim: selectedNim, status: attendanceStatus }],
        syncToHris: true,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setSessionNumber((prev) => prev + 1);
      showToast(
        'success',
        `Pertemuan ke-${data.session.sessionNumber} tersimpan (${data.totalCompletedSessions} pertemuan) · HRIS: ${data.hrisSynced ? 'TERKIRIM' : 'BELUM'}.`,
      );
      await loadLifecycleData(selectedNim, selectedClassId);
    } else {
      showToast('error', `Simpan presensi gagal: ${data.message ?? 'error'}`);
    }
  }

  async function handleInputGrade(e?: FormEvent) {
    if (e) e.preventDefault();
    const res = await fetch(`${SIAKAD_API}/api/v1/academic/grades`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({
        nim: selectedNim,
        semesterCode: '20261',
        classId: selectedClassId,
        numericScore: Number(numericScore),
        lecturerEmployeeId: activeEmployeeId,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      showToast(
        'success',
        `Nilai ${data.courseCode} untuk ${selectedNim} disimpan: ${data.numericScore} (${data.letterGrade}, bobot ${data.gradePoint}).`,
      );
      await loadLifecycleData(selectedNim, selectedClassId);
    } else {
      showToast('error', `Input nilai ditolak: ${data.message ?? 'error'}`);
    }
  }

  async function handleLockGrades() {
    const res = await fetch(`${SIAKAD_API}/api/v1/academic/grades/lock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({
        nim: selectedNim,
        semesterCode: '20261',
        approverEmployeeId: activeEmployeeId,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setKhs(data);
      showToast(
        'success',
        `Nilai dikunci! IPS: ${data.ips}, IPK: ${data.ipk}, Maks SKS berikutnya: ${data.maxAllowedSks}. Antrean PDDikti dibuat.`,
      );
      await loadLifecycleData(selectedNim, selectedClassId);
    } else {
      showToast('error', `Kunci nilai gagal: ${data.message ?? 'error'}`);
    }
  }

  async function loadGradeRevisions() {
    try {
      const res = await fetch(`${SIAKAD_API}/api/v1/academic/grades/revisions?semesterCode=20261`, {
        headers: authHeaders(),
      });
      if (res.ok) setGradeRevisions(await res.json());
    } catch {
      // Abaikan bila backend belum aktif
    }
  }

  useEffect(() => {
    if (activeTab === 'grading') void loadGradeRevisions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  async function openComponentsModal() {
    try {
      const res = await fetch(
        `${SIAKAD_API}/api/v1/academic/grades/components?nim=${encodeURIComponent(selectedNim)}&semesterCode=20261&classId=${encodeURIComponent(selectedClassId)}`,
        { headers: authHeaders() },
      );
      if (res.ok) {
        const list: GradeComponentRow[] = await res.json();
        if (list.length > 0) setGradeComponents(list);
      }
    } catch {
      // Pakai komponen bawaan bila belum ada data tersimpan
    }
    setComponentsModalOpen(true);
  }

  async function handleSaveComponents(e: FormEvent) {
    e.preventDefault();
    const res = await fetch(`${SIAKAD_API}/api/v1/academic/grades/components`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({
        nim: selectedNim,
        semesterCode: '20261',
        classId: selectedClassId,
        lecturerEmployeeId: activeEmployeeId,
        components: gradeComponents.map((c) => ({
          code: c.code,
          name: c.name,
          weightPercent: Number(c.weightPercent),
          score: c.score === null || c.score === undefined ? null : Number(c.score),
        })),
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setComponentsModalOpen(false);
      showToast(
        'success',
        data.finalScore !== null && data.finalScore !== undefined
          ? `Nilai komponen disimpan. Nilai akhir ${data.finalScore} (${data.letterGrade}, bobot ${data.gradePoint}).`
          : 'Komponen nilai disimpan (belum semua terisi, nilai akhir belum dihitung).',
      );
      await loadLifecycleData(selectedNim, selectedClassId);
    } else {
      showToast('error', `Simpan komponen gagal: ${data.message ?? 'error'}`);
    }
  }

  async function handleCreateRevision(e: FormEvent) {
    e.preventDefault();
    const res = await fetch(`${SIAKAD_API}/api/v1/academic/grades/revisions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({
        nim: selectedNim,
        semesterCode: '20261',
        classId: selectedClassId,
        lecturerEmployeeId: activeEmployeeId,
        newNumericScore: Number(revisionScore),
        reason: revisionReason,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setRevisionModalOpen(false);
      setRevisionReason('');
      showToast('success', 'Pengajuan revisi nilai dibuat. Menunggu keputusan Kaprodi.');
      await loadGradeRevisions();
    } else {
      showToast('error', `Pengajuan revisi gagal: ${data.message ?? 'error'}`);
    }
  }

  async function handleDecideRevision(revision: GradeRevision, approve: boolean) {
    const res = await fetch(`${SIAKAD_API}/api/v1/academic/grades/revisions/${revision.id}/decide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({
        approverEmployeeId: activeEmployeeId,
        approve,
        semesterCode: '20261',
      }),
    });
    const data = await res.json();
    if (res.ok) {
      showToast('success', `Revisi nilai ${revision.courseCode} ${approve ? 'disetujui dan diterapkan' : 'ditolak'}.`);
      await loadGradeRevisions();
      await loadLifecycleData(selectedNim, selectedClassId);
    } else {
      showToast('error', `Keputusan revisi gagal: ${data.message ?? 'error'}`);
    }
  }

  async function handleCheckSlims() {
    const res = await fetch(
      `${SIAKAD_API}/api/v1/academic/slims/clearance?nim=${encodeURIComponent(selectedNim)}&purpose=YUDISIUM`,
      { headers: authHeaders() },
    );
    const data = await res.json();
    if (res.ok) {
      setSlimsStatus(
        data.isCleared
          ? `BEBAS PUSTAKA (${data.mode})`
          : `TERTUNDA: ${data.unreturnedBooksCount} buku, denda ${formatRupiah(data.unpaidFinesAmount)}`,
      );
      showToast(
        data.isCleared ? 'success' : 'error',
        `Cek SLiMS NIM ${selectedNim}: ${data.isCleared ? 'Bebas Pustaka' : 'Belum Bebas Pustaka'}.`,
      );
    }
  }

  async function handleProcessYudisium(e?: FormEvent) {
    if (e) e.preventDefault();
    const res = await fetch(`${SIAKAD_API}/api/v1/academic/graduations/yudisium`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({
        nim: selectedNim,
        semesterCode: '20261',
        yudisiumDecreeNumber: yudisiumDecree,
        approverEmployeeId: activeEmployeeId,
        minTotalSks: Number(minTotalSks),
      }),
    });
    const data = await res.json();
    if (res.ok) {
      showToast(
        'success',
        `Yudisium ${data.nim} disahkan! No. PISN: ${data.pisnNumber}, IPK Akhir: ${data.finalIpk}.`,
      );
      await loadInitialData();
    } else {
      showToast('error', `Yudisium ditolak: ${data.message ?? 'error'}`);
    }
  }

  async function handleSyncPddikti() {
    const res = await fetch(`${SIAKAD_API}/api/v1/academic/pddikti/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ operatorEmployeeId: activeEmployeeId, semesterCode: '20261' }),
    });
    const data = await res.json();
    if (res.ok) {
      setPddiktiQueue(data.items);
      showToast(
        data.errorCount === 0 ? 'success' : 'error',
        `Sinkronisasi PDDikti selesai: ${data.syncedCount} berhasil, ${data.errorCount} perlu perbaikan.`,
      );
    } else {
      showToast('error', `Sinkronisasi PDDikti gagal: ${data.message ?? 'error'}`);
    }
  }

  const visibleNavItems = ((): typeof NAV_ITEMS => {
    if (!ssoUser) return NAV_ITEMS; // mode demo: semua menu seperti sebelumnya
    if (isStudentUser) return STUDENT_NAV_ITEMS;
    // Urutan menu mengikuti daftar ids apa adanya, supaya Beranda selalu
    // menjadi menu pertama di paling atas untuk perannya.
    const pick = (ids: NavTab[]) =>
      ids
        .map((id) => NAV_ITEMS.find((n) => n.id === id))
        .filter((n): n is (typeof NAV_ITEMS)[number] => Boolean(n));
    switch (activeRoleFamily) {
      case 'SUPER_ADMIN':
        return NAV_ITEMS;
      case 'AKADEMIK':
      case 'PRODI':
        return pick([
          'overview',
          'campus-profile',
          'master-data',
          'semester',
          'students',
          'grading',
          'graduation',
        ]);
      case 'DOSEN':
        return pick([
          'lecturer-home',
          'lecturer-schedule',
          'lecturer-classes',
          'attendance',
          'grading',
          'lecturer-advisees',
          'lecturer-profile',
        ]);
      case 'DEKAN':
      case 'REKTORAT':
      case 'LPM':
        return pick(['overview', 'campus-profile', 'master-data', 'grading']);
      case 'KEUANGAN':
        return pick(['overview', 'campus-profile']);
      default:
        return NAV_ITEMS;
    }
  })();

  useEffect(() => {
    if (!ssoUser || !activeRoleFamily) return;
    const allowed = visibleNavItems.map((n) => n.id);
    if (!allowed.includes(activeTab)) {
      setActiveTab(landingTabForFamily(activeRoleFamily));
    }
    // visibleNavItems diturunkan dari konteks aktif; cukup dipicu perubahan konteks/tab.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRoleFamily, ssoUser, activeTab]);

  async function handleRoleSwitch(family: string) {
    if (!family || family === activeRoleFamily) return;
    setActiveRoleFamily(family);
    if (ssoUser) {
      window.localStorage.setItem(`siakad_active_role:${ssoUser.sub || ssoUser.username}`, family);
    }
    const posIdx = (employee?.activePositions ?? []).findIndex(
      (pos) => familyForRoleCode(pos.roleCode) === family,
    );
    if (posIdx >= 0) setActivePositionIdx(posIdx);
    setActiveTab(landingTabForFamily(family));
    const grant = roleGrants.find((g) => g.family === family);
    showToast('success', `Masuk sebagai ${grant?.label ?? ROLE_FAMILY_LABEL[family] ?? family}.`);
    await loadInitialData(ssoToken, family, false);
  }

  const currentNav =
    [...visibleNavItems, ...STUDENT_NAV_ITEMS, ...NAV_ITEMS].find((n) => n.id === activeTab) ??
    visibleNavItems[0] ??
    NAV_ITEMS[0];

  const quickActions = (
    [
      { id: 'students' as NavTab, label: 'Mahasiswa & KRS', icon: IconGraduation },
      { id: 'semester' as NavTab, label: 'Kelas & Jadwal', icon: IconBookOpen },
      { id: 'grading' as NavTab, label: 'Nilai & KHS', icon: IconClipboardCheck },
      { id: 'graduation' as NavTab, label: 'Yudisium', icon: IconAward },
      { id: 'campus-profile' as NavTab, label: 'Profil Kampus', icon: IconShield },
    ] as Array<{ id: NavTab; label: string; icon: typeof IconGraduation }>
  ).filter((action) => visibleNavItems.some((item) => item.id === action.id));

  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-mark">SK</div>
          <div>
            <div className="brand-title">SIAKAD Kampus</div>
            <div className="brand-sub">Sistem Informasi Akademik</div>
          </div>
        </div>

        <div className="nav-section-label">Menu Utama</div>
        <nav className="nav-list">
          {visibleNavItems.map((item) => {
            const Icon =
              item.id === 'campus-profile' || item.id === 'lecturer-profile'
                ? IconShield
                : item.id === 'overview' ||
                    item.id === 'student-home' ||
                    item.id === 'lecturer-home'
                  ? IconDashboard
                  : item.id === 'students' ||
                      item.id === 'student-profile' ||
                      item.id === 'lecturer-advisees'
                    ? IconGraduation
                    : item.id === 'attendance' ||
                        item.id === 'student-schedule' ||
                        item.id === 'lecturer-schedule' ||
                        item.id === 'lecturer-classes'
                      ? IconBookOpen
                      : item.id === 'grading' || item.id === 'student-krs'
                        ? IconClipboardCheck
                        : item.id === 'student-billing'
                          ? IconDatabaseSync
                          : IconAward;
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
                <span>
                  {item.id === 'lecturer-home' && activeRoleFamily !== 'DOSEN'
                    ? 'Beranda Dosen'
                    : item.label}
                </span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="nav-section-label" style={{ paddingLeft: 2 }}>
            Portal Ekosistem
          </div>
          <a className="eco-link" href="http://localhost:3101">
            <span>SIMPEG · Kepegawaian</span>
            <span className="eco-port">:3101</span>
          </a>
          <a className="eco-link" href="http://localhost:3102">
            <span>BAUK · Keuangan</span>
            <span className="eco-port">:3102</span>
          </a>
          <a className="eco-link" href="http://localhost:3103">
            <span>PMB · Pendaftaran</span>
            <span className="eco-port">:3103</span>
          </a>
        </div>
      </aside>

      <div className="main-area">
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
            <span
              className={`badge ${dbMode === 'postgresql' ? 'badge-success' : 'badge-warning'}`}
              title={dbMode === 'postgresql' ? `PostgreSQL · LMS ${lmsMode}` : `Mode ${dbMode}`}
            >
              {dbMode === 'postgresql' ? 'Database tersambung' : `Mode: ${dbMode}`}
            </span>

            {roleGrants.length > 1 ? (
              <select
                aria-label="Masuk sebagai peran"
                title="Pilih konteks peran aktif. Menu, beranda, dan wewenang mengikuti peran ini."
                className="select"
                style={{
                  padding: '6px 10px',
                  fontSize: 12.5,
                  maxWidth: 320,
                  ...(activeRoleFamily === 'SUPER_ADMIN'
                    ? { borderColor: 'var(--warning)', fontWeight: 700 }
                    : {}),
                }}
                value={activeRoleFamily ?? ''}
                onChange={(e) => void handleRoleSwitch(e.target.value)}
              >
                {roleGrants.map((grant) => {
                  const scopeText =
                    grant.scopeUnitNames.length > 0 ? ` — ${grant.scopeUnitNames.join(', ')}` : '';
                  const pendingText =
                    grant.family === 'DOSEN' && dosenPendingCount > 0
                      ? ` • ${dosenPendingCount} kelas belum ada presensi`
                      : '';
                  return (
                    <option key={grant.family} value={grant.family}>
                      Masuk sebagai: {grant.label}
                      {grant.family === 'PRODI' ? '' : scopeText}
                      {pendingText}
                    </option>
                  );
                })}
              </select>
            ) : roleGrants.length === 1 ? (
              <span
                className={`badge ${roleGrants[0].family === 'SUPER_ADMIN' ? 'badge-warning' : 'badge-info'}`}
                title="Konteks peran aktif"
              >
                {roleGrants[0].label}
                {roleGrants[0].scopeUnitNames.length > 0 && roleGrants[0].family !== 'PRODI'
                  ? ` — ${roleGrants[0].scopeUnitNames.join(', ')}`
                  : ''}
              </span>
            ) : (
              employee &&
              employee.activePositions.length > 1 && (
                <select
                  aria-label="Konteks Jabatan HRIS"
                  className="select"
                  style={{ padding: '6px 10px', fontSize: 12.5, maxWidth: 230 }}
                  value={activePositionIdx}
                  onChange={(e) => setActivePositionIdx(Number(e.target.value))}
                >
                  {employee.activePositions.map((pos, idx) => (
                    <option key={pos.skNumber} value={idx}>
                      {pos.roleCode}: {pos.positionName}
                    </option>
                  ))}
                </select>
              )
            )}

            {ssoUser ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleKeycloakLogout}
                title="Klik untuk keluar sesi Keycloak SSO"
              >
                {employee?.photoDocumentId ? (
                  // Foto profil pegawai dibaca dari SIMPEG (sumber tunggal).
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={`${HRIS_API}/api/v1/employees/${encodeURIComponent(employee.employeeId)}/documents/${encodeURIComponent(employee.photoDocumentId)}/file`}
                    alt=""
                    style={{ width: 20, height: 20, borderRadius: '50%', objectFit: 'cover' }}
                  />
                ) : (
                  <IconShield size={15} />
                )}
                <span>
                  {ssoUser.name} ({ssoUser.roles[0] ?? 'SSO'}) · Keluar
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

            {!isStudentUser && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setActiveTab('students')}
              >
                <IconGraduation size={15} />
                <span>NIM: {selectedNim}</span>
              </button>
            )}
          </div>
        </header>

        <main className="content">
          {loading && students.length === 0 ? (
            <div className="card">Memuat data mahasiswa, kelas, HRIS, Keuangan, dan PDDikti...</div>
          ) : null}

          {/* PORTAL DOSEN (konteks Dosen, Tahap 3) */}
          {(['lecturer-home', 'lecturer-schedule', 'lecturer-classes', 'lecturer-advisees', 'lecturer-profile'] as NavTab[]).includes(activeTab) && (
            <LecturerPortal
              apiUrl={SIAKAD_API}
              employeeId={activeEmployeeId}
              token={ssoToken}
              activeRoleFamily={activeRoleFamily}
              section={activeTab as LecturerSection}
              onSectionChange={(sec) => setActiveTab(sec)}
              onOpenAttendance={(classId, nim) => {
                setSelectedClassId(classId);
                if (nim) setSelectedNim(nim);
                setActiveTab('attendance');
              }}
              onOpenGrading={(classId, nim) => {
                setSelectedClassId(classId);
                if (nim) setSelectedNim(nim);
                setActiveTab('grading');
              }}
              onToast={showToast}
            />
          )}

          {/* PORTAL MAHASISWA (role MAHASISWA, juga bisa dipratinjau admin) */}
          {STUDENT_TABS.includes(activeTab) && (
            <StudentPortal
              apiUrl={SIAKAD_API}
              nim={lockedStudentNim ?? selectedNim}
              locked={Boolean(lockedStudentNim)}
              token={ssoToken}
              activeRoleFamily={activeRoleFamily}
              students={students}
              onNimChange={(nim) => setSelectedNim(nim)}
              section={activeTab as StudentSection}
              onSectionChange={(sec) => setActiveTab(sec)}
              onToast={showToast}
              onSimulatePayInvoice={(invoiceNumber) => handleSimulateBriva(invoiceNumber)}
            />
          )}

          {/* PROFIL KAMPUS: informasi umum, hanya Super Admin yang mengubah */}
          {activeTab === 'campus-profile' && (
            <CampusProfileSection
              token={ssoToken}
              activeRoleFamily={activeRoleFamily}
              onToast={showToast}
              isSuperAdmin={isSuperAdmin}
              currentUserLabel={currentUserLabel}
            />
          )}

          {/* FASE 1: KURIKULUM & DATA INDUK (BAAK) */}
          {activeTab === 'master-data' && (
            <MasterDataSection token={ssoToken} activeRoleFamily={activeRoleFamily} onToast={showToast} programAccess={programAccess} />
          )}

          {/* FASE 2: KELAS, JADWAL & EVALUASI (BAAK) */}
          {activeTab === 'semester' && (
            <SemesterSection token={ssoToken} activeRoleFamily={activeRoleFamily} onToast={showToast} programAccess={programAccess} />
          )}

          {/* TAB 1: RINGKASAN AKADEMIK */}
          {activeTab === 'overview' && (
            <>
              <section className="welcome-card">
                <div>
                  <h2 className="welcome-title">Selamat datang di SIAKAD</h2>
                  <p className="welcome-text">
                    Semua kegiatan akademik ada di satu tempat. Pilih menu di kiri atau mulai dari
                    pintasan berikut.
                  </p>
                </div>
                {quickActions.length > 0 && (
                  <div className="quick-actions">
                    {quickActions.map((action) => {
                      const ActionIcon = action.icon;
                      

  return (
                        <button
                          key={action.id}
                          type="button"
                          className="quick-btn"
                          onClick={() => setActiveTab(action.id)}
                        >
                          <ActionIcon size={17} />
                          <span>{action.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="kpi-grid">
                <div className="kpi-card">
                  <div className="kpi-head">
                    <span className="kpi-icon">
                      <IconGraduation size={19} />
                    </span>
                    <div className="kpi-label">Mahasiswa</div>
                  </div>
                  <div className="kpi-value">{students.length}</div>
                  <div className="kpi-sub">
                    {stats.activeStudents} aktif · {stats.graduatedStudents} lulus
                  </div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-head">
                    <span className="kpi-icon">
                      <IconBookOpen size={19} />
                    </span>
                    <div className="kpi-label">Kursi Kelas Terisi</div>
                  </div>
                  <div className="kpi-value">
                    {stats.totalEnrolled} / {stats.totalCapacity}
                  </div>
                  <div className="kpi-sub">{classes.length} kelas aktif semester 20261</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-head">
                    <span className="kpi-icon">
                      <IconAward size={19} />
                    </span>
                    <div className="kpi-label">Yudisium</div>
                  </div>
                  <div className="kpi-value">{graduations.length}</div>
                  <div className="kpi-sub">PISN terbit · bebas pustaka</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-head">
                    <span className="kpi-icon">
                      <IconDatabaseSync size={19} />
                    </span>
                    <div className="kpi-label">Sinkronisasi PDDikti</div>
                  </div>
                  <div className="kpi-value">
                    {stats.syncedCount} / {pddiktiQueue.length}
                  </div>
                  <div className="kpi-sub">
                    {stats.pendingOrError === 0
                      ? 'Semua antrean sudah tersinkron'
                      : `${stats.pendingOrError} antrean perlu dicek`}
                  </div>
                </div>
              </section>

              <section className="grid-2">
                <div className="card">
                  <div className="card-header">
                    <div>
                      <h2 className="card-title">Jabatan Dosen Aktif</h2>
                      <p className="card-subtitle">Data kepegawaian dari SIMPEG</p>
                    </div>
                    <a className="btn btn-secondary btn-sm" href="http://localhost:3101">
                      Buka SIMPEG
                    </a>
                  </div>
                  {employee ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      <div
                        style={{
                          padding: 14,
                          borderRadius: 12,
                          background: 'var(--bg-subtle)',
                          border: '1px solid var(--border)',
                        }}
                      >
                        <div style={{ fontWeight: 700, fontSize: 15 }}>
                          {employee.fullNameWithTitles}
                        </div>
                        <div style={{ fontSize: 12.5, color: 'var(--text-soft)', marginTop: 3 }}>
                          NIDN/NIP: <code>{employee.nidnOrNip}</code> · Peran Konteks:{' '}
                          <span className="badge badge-info">
                            {activeClaim?.roleCode} · {activeClaim?.scopeUnitName}
                          </span>
                        </div>
                      </div>
                      <div className="table-wrap">
                        <table className="table">
                          <thead>
                            <tr>
                              <th>Jabatan</th>
                              <th>Unit Cakupan</th>
                              <th>No. SK</th>
                            </tr>
                          </thead>
                          <tbody>
                            {employee.activePositions.map((pos) => (
                              <tr key={pos.skNumber}>
                                <td>
                                  <strong>{pos.positionName}</strong>
                                </td>
                                <td>
                                  {pos.scopeType} · {pos.scopeUnitName}
                                </td>
                                <td>
                                  <code>{pos.skNumber}</code>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : (
                    <p style={{ fontSize: 13.5, color: 'var(--text-soft)' }}>
                      Data jabatan belum tersedia dari SIMPEG.
                    </p>
                  )}
                </div>

                <div className="card">
                  <div className="card-header">
                    <div>
                      <h2 className="card-title">Tagihan Kuliah Mahasiswa</h2>
                      <p className="card-subtitle">Data tagihan dari BAUK Keuangan</p>
                    </div>
                    <span className="badge badge-info">
                      {stats.paidInvoices} / {invoices.length} Lunas
                    </span>
                  </div>
                  {invoices.length === 0 ? (
                    <p style={{ fontSize: 13.5, color: 'var(--text-soft)' }}>
                      Belum ada tagihan dari BAUK Keuangan.
                    </p>
                  ) : (
                    <div className="table-wrap">
                      <table className="table">
                        <thead>
                          <tr>
                            <th>Tagihan & Mahasiswa</th>
                            <th>Nominal</th>
                            <th>Status</th>
                            <th>Aksi</th>
                          </tr>
                        </thead>
                        <tbody>
                          {invoices.slice(0, 6).map((inv) => (
                            <tr key={inv.invoiceNumber}>
                              <td>
                                <strong>{inv.customerName}</strong>
                                <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>
                                  <code>{inv.invoiceNumber}</code> · NIM <code>{inv.nim}</code>
                                </div>
                              </td>
                              <td>
                                <strong>{formatRupiah(inv.amount)}</strong>
                              </td>
                              <td>
                                <span
                                  className={`badge ${
                                    inv.status === 'PAID' ? 'badge-success' : 'badge-warning'
                                  }`}
                                >
                                  {inv.status}
                                </span>
                              </td>
                              <td>
                                {inv.status === 'PAID' ? (
                                  <span style={{ fontSize: 12, color: 'var(--success)', fontWeight: 600 }}>
                                    KRS Terbuka
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    className="btn btn-primary btn-sm"
                                    onClick={() => void handleSimulateBriva(inv.invoiceNumber)}
                                  >
                                    Bayar BRIVA
                                  </button>
                                )}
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

          {/* TAB 2: MAHASISWA & KRS */}
          {activeTab === 'students' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              <section className="card">
                <div className="toolbar">
                  <div className="search-box">
                    <IconSearch />
                    <input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari NIM, nama mahasiswa, program studi, atau jalur masuk..."
                    />
                  </div>
                  <div className="filter-group">
                    <select
                      className="select"
                      value={filterStatus}
                      onChange={(e) => setFilterStatus(e.target.value as 'ALL' | 'AKTIF' | 'LULUS')}
                    >
                      <option value="ALL">Semua Status Akademik</option>
                      <option value="AKTIF">Aktif</option>
                      <option value="LULUS">Lulus Yudisium</option>
                    </select>
                  </div>
                </div>

                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>NIM</th>
                        <th>Nama Mahasiswa</th>
                        <th>Program Studi</th>
                        <th>Jalur Masuk</th>
                        <th>Status</th>
                        <th>Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredStudents.length === 0 ? (
                        <tr>
                          <td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-soft)', padding: 24 }}>
                            Belum ada mahasiswa yang cocok dengan pencarian.
                          </td>
                        </tr>
                      ) : (
                        filteredStudents.map((s) => (
                          <tr key={s.nim}>
                            <td>
                              <code>{s.nim}</code>
                            </td>
                            <td>
                              <strong>{s.fullName}</strong>
                            </td>
                            <td>
                              {s.studyProgramName}{' '}
                              <span style={{ fontSize: 12, color: 'var(--text-soft)' }}>
                                ({s.studyProgramCode})
                              </span>
                            </td>
                            <td>
                              <span className="badge badge-neutral">{s.admissionPath}</span>
                            </td>
                            <td>
                              <span
                                className={`badge ${s.status === 'LULUS' ? 'badge-info' : 'badge-success'}`}
                              >
                                {s.status}
                              </span>
                            </td>
                            <td>
                              <div style={{ display: 'flex', gap: 6 }}>
                                <button
                                  type="button"
                                  className={`btn btn-sm ${
                                    selectedNim === s.nim ? 'btn-primary' : 'btn-secondary'
                                  }`}
                                  onClick={() => setSelectedNim(s.nim)}
                                >
                                  {selectedNim === s.nim ? 'Terpilih' : 'Pilih NIM'}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => {
                                    setSelectedNim(s.nim);
                                    setDrawerStudentNim(s.nim);
                                  }}
                                >
                                  Detail & KRS
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="grid-2">
                <div className="card">
                  <div className="card-header">
                    <h2 className="card-title">
                      Gerbang KRS & Persetujuan PA/Kaprodi ({selectedNim})
                    </h2>
                    {currentKrs && (
                      <span
                        className={`badge ${
                          currentKrs.approvalStatus === 'DISETUJUI_PA'
                            ? 'badge-success'
                            : 'badge-warning'
                        }`}
                      >
                        {currentKrs.approvalStatus === 'DISETUJUI_PA'
                          ? 'Disetujui PA/Kaprodi'
                          : 'Menunggu Persetujuan'}
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div className="field">
                      <label>Mahasiswa Aktif</label>
                      <select
                        className="select"
                        value={selectedNim}
                        onChange={(e) => setSelectedNim(e.target.value)}
                      >
                        {students.map((s) => (
                          <option key={s.nim} value={s.nim}>
                            {s.nim} — {s.fullName} ({s.studyProgramName})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="table-wrap">
                      <table className="table">
                        <thead>
                          <tr>
                            <th>Kode</th>
                            <th>Mata Kuliah</th>
                            <th>SKS</th>
                            <th>Kuota</th>
                          </tr>
                        </thead>
                        <tbody>
                          {classes.map((c) => (
                            <tr key={c.id}>
                              <td>
                                <code>{c.courseCode}</code>
                              </td>
                              <td>
                                <strong>{c.courseName}</strong>
                              </td>
                              <td>{c.sks} SKS</td>
                              <td>
                                {c.enrolledCount} / {c.capacity}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                      <button type="button" className="btn btn-primary" onClick={() => void handleSubmitKrs()}>
                        Ajukan KRS (Cek Bebas UKT)
                      </button>
                      <button type="button" className="btn btn-success" onClick={() => void handleApproveKrs()}>
                        Setujui KRS PA/Kaprodi (Cek HRIS & LMS)
                      </button>
                    </div>
                  </div>
                </div>

                <div className="card">
                  <div className="card-header">
                    <h2 className="card-title">Status Tagihan & Sinkronisasi LMS ({selectedNim})</h2>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {selectedStudentInvoices.length === 0 ? (
                      <p style={{ fontSize: 13.5, color: 'var(--text-soft)', margin: 0 }}>
                        Tidak ada tagihan terdaftar atas NIM <code>{selectedNim}</code>.
                      </p>
                    ) : (
                      selectedStudentInvoices.map((inv) => (
                        <div key={inv.invoiceNumber} className="doc-card">
                          <div>
                            <div style={{ fontWeight: 700, fontSize: 14 }}>
                              <code>{inv.invoiceNumber}</code> · {formatRupiah(inv.amount)}
                            </div>
                            <div style={{ fontSize: 12.5, color: 'var(--text-soft)', marginTop: 3 }}>
                              Semester {inv.semesterCode} · BRIVA:{' '}
                              <code>{inv.virtualAccountNo ?? 'Belum dibuat'}</code>
                            </div>
                          </div>
                          {inv.status === 'PAID' ? (
                            <span className="badge badge-success">LUNAS</span>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => void handleSimulateBriva(inv.invoiceNumber)}
                            >
                              Simulasi Bayar BRIVA
                            </button>
                          )}
                        </div>
                      ))
                    )}

                    {currentKrs && (
                      <div className="receipt-box">
                        <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 6 }}>
                          Status KRS Semester {currentKrs.semesterCode}
                        </div>
                        <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                          Total SKS Diambil: <strong>{currentKrs.totalSks} SKS</strong> · Disetujui oleh:{' '}
                          <strong>{currentKrs.approvedByPosition ?? 'Menunggu PA'}</strong>
                        </div>
                        {currentKrs.lmsEnrollments && currentKrs.lmsEnrollments.length > 0 && (
                          <div style={{ fontSize: 12.5, color: 'var(--text-soft)', marginTop: 6 }}>
                            LMS Terhubung: {currentKrs.lmsEnrollments.map((l) => l.courseCode).join(', ')} (
                            {currentKrs.lmsEnrollments[0].provider})
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* TAB 3: PRESENSI & PERKULIAHAN */}
          {activeTab === 'attendance' && (
            <section className="grid-2">
              <div className="card">
                <div className="card-header">
                  <h2 className="card-title">Catat Pertemuan & Presensi Mahasiswa</h2>
                </div>
                <form onSubmit={handleRecordSession} className="form-grid">
                  <div className="field full">
                    <label>Kelas Mata Kuliah</label>
                    <select
                      className="select"
                      value={selectedClassId}
                      onChange={(e) => setSelectedClassId(e.target.value)}
                    >
                      {classOptionsForUser.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.courseCode} — {c.courseName} ({c.sks} SKS)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Mahasiswa (NIM)</label>
                    <select
                      className="select"
                      value={selectedNim}
                      onChange={(e) => setSelectedNim(e.target.value)}
                    >
                      {studentOptionsForLecturer.map((s) => (
                        <option key={s.nim} value={s.nim}>
                          {s.nim} — {s.fullName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Status Kehadiran</label>
                    <select
                      className="select"
                      value={attendanceStatus}
                      onChange={(e) =>
                        setAttendanceStatus(e.target.value as 'HADIR' | 'IZIN' | 'SAKIT' | 'ALPHA')
                      }
                    >
                      <option value="HADIR">HADIR</option>
                      <option value="IZIN">IZIN</option>
                      <option value="SAKIT">SAKIT</option>
                      <option value="ALPHA">ALPHA</option>
                    </select>
                  </div>
                  <div className="field">
                    <label>Pertemuan Ke-</label>
                    <input
                      type="number"
                      min={1}
                      className="input"
                      required
                      value={sessionNumber}
                      onChange={(e) => setSessionNumber(Number(e.target.value))}
                    />
                  </div>
                  <div className="field">
                    <label>Dosen Pengampu (Konteks HRIS)</label>
                    <input className="input" disabled value={employee?.fullNameWithTitles ?? lecturerNameOf(activeEmployeeId)} />
                  </div>
                  <div className="field full">
                    <label>Topik Materi Perkuliahan</label>
                    <input
                      className="input"
                      required
                      value={sessionTopic}
                      onChange={(e) => setSessionTopic(e.target.value)}
                      placeholder="Masukkan pokok bahasan pertemuan..."
                    />
                  </div>
                  <div className="field full">
                    <button type="submit" className="btn btn-primary">
                      Simpan Presensi & Kirim Realisasi BKD ke HRIS
                    </button>
                  </div>
                </form>
              </div>

              <div className="card">
                <div className="card-header">
                  <h2 className="card-title">Riwayat Pertemuan Kelas</h2>
                  <span className="badge badge-info">{sessions.length} Pertemuan</span>
                </div>
                {sessions.length === 0 ? (
                  <p style={{ fontSize: 13.5, color: 'var(--text-soft)' }}>
                    Belum ada pertemuan tercatat untuk kelas ini. Catat pertemuan pertama di formulir kiri.
                  </p>
                ) : (
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Ke-</th>
                          <th>Topik & Tanggal</th>
                          <th>Kehadiran</th>
                          <th>Sinkron HRIS</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sessions.map((s) => (
                          <tr key={s.id}>
                            <td>
                              <strong>#{s.sessionNumber}</strong>
                            </td>
                            <td>
                              <strong>{s.topic}</strong>
                              <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>{s.sessionDate}</div>
                            </td>
                            <td>
                              {s.attendances.map((a) => (
                                <span
                                  key={`${s.id}-${a.nim}`}
                                  className={`badge ${
                                    a.status === 'HADIR' ? 'badge-success' : 'badge-warning'
                                  }`}
                                >
                                  {a.nim}: {a.status}
                                </span>
                              ))}
                            </td>
                            <td>
                              <span
                                className={`badge ${s.syncedToHris ? 'badge-success' : 'badge-neutral'}`}
                              >
                                {s.syncedToHris ? 'Terkirim' : 'Lokal'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* TAB 4: NILAI & KHS SN-DIKTI */}
          {activeTab === 'grading' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              <section className="card no-print">
                <div className="card-header">
                  <h2 className="card-title">Input & Penguncian Nilai (Aturan SN-Dikti)</h2>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => window.print()}
                  >
                    <IconPrinter size={15} />
                    <span>Cetak KHS / PDF</span>
                  </button>
                </div>
                <form onSubmit={handleInputGrade} className="form-grid">
                  <div className="field">
                    <label>Mahasiswa (NIM)</label>
                    <select
                      className="select"
                      value={selectedNim}
                      onChange={(e) => setSelectedNim(e.target.value)}
                    >
                      {studentOptionsForLecturer.map((s) => (
                        <option key={s.nim} value={s.nim}>
                          {s.nim} — {s.fullName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Kelas Mata Kuliah</label>
                    <select
                      className="select"
                      value={selectedClassId}
                      onChange={(e) => setSelectedClassId(e.target.value)}
                    >
                      {classOptionsForUser.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.courseCode} — {c.courseName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Nilai Angka (0 – 100, Syarat Hadir ≥ 75%)</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      className="input"
                      required
                      value={numericScore}
                      onChange={(e) => setNumericScore(Number(e.target.value))}
                    />
                  </div>
                  <div className="field" style={{ justifyContent: 'flex-end' }}>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button type="submit" className="btn btn-primary">
                        Simpan Nilai Kelas
                      </button>
                      <button
                        type="button"
                        className="btn btn-success"
                        onClick={() => void handleLockGrades()}
                      >
                        Kunci Nilai & Hitung KHS
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => void openComponentsModal()}
                      >
                        Nilai per Komponen
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => setRevisionModalOpen(true)}
                      >
                        Ajukan Revisi Nilai
                      </button>
                    </div>
                  </div>
                </form>
              </section>

              <section className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">Kartu Hasil Studi (KHS) — Semester 20261</h2>
                    <div style={{ fontSize: 12.5, color: 'var(--text-soft)', marginTop: 3 }}>
                      {selectedStudent
                        ? `${selectedStudent.fullName} (${selectedStudent.nim}) · ${selectedStudent.studyProgramName}`
                        : `NIM ${selectedNim}`}
                    </div>
                  </div>
                  {khs && (
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <span className="badge badge-info">IPS: {khs.ips}</span>
                      <span className="badge badge-success">IPK: {khs.ipk}</span>
                      <span className="badge badge-neutral">
                        Maks SKS Berikutnya: {khs.maxAllowedSks} SKS
                      </span>
                    </div>
                  )}
                </div>

                {khs ? (
                  <>
                    <div className="kpi-grid" style={{ marginBottom: 16 }}>
                      <div className="kpi-card" style={{ padding: 14 }}>
                        <div className="kpi-label">IPS Semester</div>
                        <div className="kpi-value" style={{ fontSize: 22 }}>
                          {khs.ips}
                        </div>
                      </div>
                      <div className="kpi-card" style={{ padding: 14 }}>
                        <div className="kpi-label">IPK Kumulatif</div>
                        <div className="kpi-value" style={{ fontSize: 22 }}>
                          {khs.ipk}
                        </div>
                      </div>
                      <div className="kpi-card" style={{ padding: 14 }}>
                        <div className="kpi-label">SKS Semester / Kumulatif</div>
                        <div className="kpi-value" style={{ fontSize: 22 }}>
                          {khs.semesterSks} / {khs.cumulativeSks}
                        </div>
                      </div>
                      <div className="kpi-card" style={{ padding: 14 }}>
                        <div className="kpi-label">Hak SKS Semester Depan</div>
                        <div className="kpi-value" style={{ fontSize: 22 }}>
                          {khs.maxAllowedSks} SKS
                        </div>
                      </div>
                    </div>

                    <div className="table-wrap">
                      <table className="table">
                        <thead>
                          <tr>
                            <th>Kode MK</th>
                            <th>Mata Kuliah</th>
                            <th>SKS</th>
                            <th>Kehadiran</th>
                            <th>Angka</th>
                            <th>Huruf</th>
                            <th>Bobot</th>
                            <th>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {khs.items.map((item) => (
                            <tr key={item.classId}>
                              <td>
                                <code>{item.courseCode}</code>
                              </td>
                              <td>
                                <strong>{item.courseName}</strong>
                              </td>
                              <td>{item.sks}</td>
                              <td>
                                <span
                                  className={`badge ${
                                    item.eligibleForExam ? 'badge-success' : 'badge-danger'
                                  }`}
                                >
                                  {item.attendancePercentage}%
                                </span>
                              </td>
                              <td>{item.numericScore ?? '-'}</td>
                              <td>
                                <strong>{item.letterGrade ?? '-'}</strong>
                              </td>
                              <td>{item.gradePoint ?? '-'}</td>
                              <td>
                                <span
                                  className={`badge ${
                                    item.isGradeLocked ? 'badge-info' : 'badge-warning'
                                  }`}
                                >
                                  {item.isGradeLocked ? 'Terkunci' : 'Terbuka'}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : (
                  <p style={{ fontSize: 13.5, color: 'var(--text-soft)' }}>
                    Belum ada KRS atau nilai pada semester 20261 untuk NIM <code>{selectedNim}</code>.
                  </p>
                )}
              </section>

              <section className="card no-print">
                <div className="card-header">
                  <h2 className="card-title">Revisi Nilai (Berita Acara, Keputusan Kaprodi)</h2>
                  <span className="badge badge-info">{gradeRevisions.length} pengajuan</span>
                </div>
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Mahasiswa</th>
                        <th>Mata Kuliah</th>
                        <th>Nilai Lama</th>
                        <th>Nilai Baru</th>
                        <th>Alasan</th>
                        <th>Status</th>
                        <th>Keputusan</th>
                      </tr>
                    </thead>
                    <tbody>
                      {gradeRevisions.map((r) => (
                        <tr key={r.id}>
                          <td>{r.fullName}<div style={{ fontSize: 12, color: 'var(--text-soft)' }}>{r.nim}</div></td>
                          <td><code>{r.courseCode}</code> - {r.courseName}</td>
                          <td>{r.oldNumericScore ?? '-'} {r.oldLetterGrade ? `(${r.oldLetterGrade})` : ''}</td>
                          <td><strong>{r.newNumericScore}</strong></td>
                          <td style={{ fontSize: 13 }}>{r.reason}</td>
                          <td>
                            <span className={`badge ${r.status === 'DISETUJUI' ? 'badge-success' : r.status === 'DITOLAK' ? 'badge-danger' : 'badge-warning'}`}>
                              {r.status}
                            </span>
                          </td>
                          <td>
                            {r.status === 'DIAJUKAN' ? (
                              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                <button type="button" className="btn btn-success btn-sm" onClick={() => void handleDecideRevision(r, true)}>Setujui</button>
                                <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => void handleDecideRevision(r, false)}>Tolak</button>
                              </div>
                            ) : (
                              <span style={{ fontSize: 13 }}>{r.decidedByEmployeeId ? lecturerNameOf(r.decidedByEmployeeId) : '-'}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                      {gradeRevisions.length === 0 && (
                        <tr><td colSpan={7}>Belum ada pengajuan revisi nilai semester ini.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {/* TAB 5: YUDISIUM & PDDIKTI */}
          {activeTab === 'graduation' && (
            <section className="grid-2">
              <div className="card">
                <div className="card-header">
                  <h2 className="card-title">Yudisium, SLiMS & Penerbitan PISN</h2>
                  <span className="badge badge-info">SLiMS: {slimsStatus}</span>
                </div>

                <form onSubmit={handleProcessYudisium} className="form-grid" style={{ marginBottom: 18 }}>
                  <div className="field">
                    <label>Mahasiswa (NIM)</label>
                    <select
                      className="select"
                      value={selectedNim}
                      onChange={(e) => setSelectedNim(e.target.value)}
                    >
                      {students.map((s) => (
                        <option key={s.nim} value={s.nim}>
                          {s.nim} — {s.fullName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Minimal SKS Kelulusan</label>
                    <input
                      type="number"
                      min={1}
                      className="input"
                      required
                      value={minTotalSks}
                      onChange={(e) => setMinTotalSks(Number(e.target.value))}
                    />
                  </div>
                  <div className="field full">
                    <label>Nomor SK Yudisium</label>
                    <input
                      className="input"
                      required
                      value={yudisiumDecree}
                      onChange={(e) => setYudisiumDecree(e.target.value)}
                    />
                  </div>
                  <div className="field full">
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => void handleCheckSlims()}
                      >
                        Cek Bebas Pustaka SLiMS
                      </button>
                      <button type="submit" className="btn btn-primary">
                        Sahkan Yudisium & Terbit PISN
                      </button>
                    </div>
                  </div>
                </form>

                <h3 style={{ margin: '0 0 10px', fontSize: 14.5 }}>Daftar Lulusan Yudisium</h3>
                {graduations.length === 0 ? (
                  <p style={{ fontSize: 13.5, color: 'var(--text-soft)', margin: 0 }}>
                    Belum ada lulusan yang disahkan pada database.
                  </p>
                ) : (
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Mahasiswa</th>
                          <th>No. PISN</th>
                          <th>IPK & SKS</th>
                        </tr>
                      </thead>
                      <tbody>
                        {graduations.map((g) => (
                          <tr key={g.id}>
                            <td>
                              <strong>{g.fullName}</strong>
                              <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>
                                NIM <code>{g.nim}</code> · SK <code>{g.yudisiumDecreeNumber}</code>
                              </div>
                            </td>
                            <td>
                              <code>{g.pisnNumber}</code>
                            </td>
                            <td>
                              <strong>{g.finalIpk}</strong> ({g.totalSks} SKS)
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="card">
                <div className="card-header">
                  <h2 className="card-title">Antrean Neo Feeder PDDikti (20261)</h2>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => void handleSyncPddikti()}
                  >
                    <IconDatabaseSync size={15} />
                    <span>Validasi & Sinkronkan</span>
                  </button>
                </div>

                {pddiktiQueue.length === 0 ? (
                  <p style={{ fontSize: 13.5, color: 'var(--text-soft)' }}>
                    Antrean PDDikti terisi otomatis saat KRS disetujui (Checkpoint 1) dan saat nilai dikunci atau
                    yudisium disahkan (Checkpoint 2).
                  </p>
                ) : (
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Tahap</th>
                          <th>Entitas</th>
                          <th>Status</th>
                          <th>Catatan</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pddiktiQueue.map((item) => (
                          <tr key={item.id}>
                            <td>
                              <span className="badge badge-neutral">CP {item.checkpoint}</span>
                            </td>
                            <td>
                              <strong>{item.entityType}</strong>
                            </td>
                            <td>
                              <span
                                className={`badge ${
                                  item.syncStatus === 'SYNCED'
                                    ? 'badge-success'
                                    : item.syncStatus === 'ERROR'
                                      ? 'badge-danger'
                                      : 'badge-warning'
                                }`}
                              >
                                {item.syncStatus}
                              </span>
                            </td>
                            <td style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                              {item.errorMessage ?? (item.lastSyncedAtIso ? 'Tersinkron Neo Feeder' : 'Menunggu')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          )}
        </main>
      </div>

      {/* SLIDE-OVER DRAWER: DETAIL MAHASISWA */}
      {drawerStudent && (
        <div className="overlay" onClick={() => setDrawerStudentNim(null)}>
          <aside className="drawer" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <div>
                <h2 style={{ margin: 0, fontSize: 18 }}>{drawerStudent.fullName}</h2>
                <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-soft)' }}>
                  NIM: <code>{drawerStudent.nim}</code> · {drawerStudent.studyProgramName} (
                  {drawerStudent.admissionPath})
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setDrawerStudentNim(null)}
              >
                <IconClose />
              </button>
            </div>
            <div className="drawer-body">
              <div className="receipt-box">
                <div style={{ fontSize: 12.5, color: 'var(--text-soft)', fontWeight: 600 }}>
                  Status Akademik Mahasiswa
                </div>
                <div style={{ marginTop: 6, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span
                    className={`badge ${
                      drawerStudent.status === 'LULUS' ? 'badge-info' : 'badge-success'
                    }`}
                  >
                    {drawerStudent.status}
                  </span>
                  <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                    Program Studi: {drawerStudent.studyProgramName}
                  </span>
                </div>
              </div>

              <div>
                <h3 style={{ margin: '0 0 10px', fontSize: 15 }}>Aksi Cepat Siklus Akademik</h3>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      setSelectedNim(drawerStudent.nim);
                      setDrawerStudentNim(null);
                      void handleSubmitKrs();
                    }}
                  >
                    Ajukan KRS
                  </button>
                  <button
                    type="button"
                    className="btn btn-success btn-sm"
                    onClick={() => {
                      setSelectedNim(drawerStudent.nim);
                      setDrawerStudentNim(null);
                      void handleApproveKrs();
                    }}
                  >
                    Setujui KRS
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setSelectedNim(drawerStudent.nim);
                      setDrawerStudentNim(null);
                      setActiveTab('grading');
                    }}
                  >
                    Lihat Nilai & KHS
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setSelectedNim(drawerStudent.nim);
                      setDrawerStudentNim(null);
                      setActiveTab('graduation');
                    }}
                  >
                    Yudisium & SLiMS
                  </button>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* MODAL LOGIN KEYCLOAK SSO */}
      {componentsModalOpen && (
        <div className="overlay-center" onClick={() => setComponentsModalOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="card-header">
              <h2 className="card-title">Nilai per Komponen - {selectedNim}</h2>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setComponentsModalOpen(false)}>Tutup</button>
            </div>
            <form onSubmit={handleSaveComponents}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {gradeComponents.map((c, idx) => (
                  <div key={idx} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'end' }}>
                    <div className="field" style={{ flex: '1 1 90px' }}>
                      <label>Kode</label>
                      <input className="input" value={c.code} onChange={(e) => setGradeComponents((prev) => prev.map((x, i) => i === idx ? { ...x, code: e.target.value } : x))} required />
                    </div>
                    <div className="field" style={{ flex: '2 1 150px' }}>
                      <label>Nama komponen</label>
                      <input className="input" value={c.name} onChange={(e) => setGradeComponents((prev) => prev.map((x, i) => i === idx ? { ...x, name: e.target.value } : x))} required />
                    </div>
                    <div className="field" style={{ flex: '1 1 90px' }}>
                      <label>Bobot (%)</label>
                      <input className="input" type="number" min={0} max={100} value={c.weightPercent} onChange={(e) => setGradeComponents((prev) => prev.map((x, i) => i === idx ? { ...x, weightPercent: Number(e.target.value) } : x))} required />
                    </div>
                    <div className="field" style={{ flex: '1 1 100px' }}>
                      <label>Nilai (0-100)</label>
                      <input className="input" type="number" min={0} max={100} value={c.score ?? ''} onChange={(e) => setGradeComponents((prev) => prev.map((x, i) => i === idx ? { ...x, score: e.target.value === '' ? null : Number(e.target.value) } : x))} />
                    </div>
                    <button
                      type="button"
                      className="btn btn-danger-outline btn-sm"
                      onClick={() => setGradeComponents((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      Hapus
                    </button>
                  </div>
                ))}
              </div>
              <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 10 }}>
                Total bobot sekarang: <strong>{gradeComponents.reduce((a, c) => a + Number(c.weightPercent || 0), 0)}%</strong>.
                Bila semua komponen terisi, total bobot wajib 100% dan nilai akhir dihitung otomatis memakai skala nilai kampus.
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 18, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setGradeComponents((prev) => [...prev, { code: '', name: '', weightPercent: 0, score: null }])}
                >
                  Tambah Komponen
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setComponentsModalOpen(false)}>Batal</button>
                <button type="submit" className="btn btn-primary">Simpan Komponen</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {revisionModalOpen && (
        <div className="overlay-center" onClick={() => setRevisionModalOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="card-header">
              <h2 className="card-title">Ajukan Revisi Nilai (Berita Acara)</h2>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRevisionModalOpen(false)}>Tutup</button>
            </div>
            <form onSubmit={handleCreateRevision}>
              <div className="form-grid">
                <div className="field full" style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>
                  Untuk {selectedNim} pada kelas terpilih. Pengajuan ini menunggu keputusan Kaprodi di tabel Revisi Nilai. Nilai yang sudah terkunci hanya berubah bila pengajuan disetujui.
                </div>
                <div className="field">
                  <label>Nilai angka baru (0-100)</label>
                  <input className="input" type="number" min={0} max={100} required value={revisionScore} onChange={(e) => setRevisionScore(Number(e.target.value))} />
                </div>
                <div className="field full">
                  <label>Alasan revisi</label>
                  <textarea className="input" rows={3} required value={revisionReason} onChange={(e) => setRevisionReason(e.target.value)} placeholder="mis. Salah input angka dari berita acara ujian" />
                </div>
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 18 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setRevisionModalOpen(false)}>Batal</button>
                <button type="submit" className="btn btn-primary">Ajukan Revisi</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {ssoModalOpen && (
        <div className="overlay-center" onClick={() => setSsoModalOpen(false)}>
          <div className="modal" style={{ maxWidth: 430 }} onClick={(e) => e.stopPropagation()}>
            <div className="card-header">
              <h2 className="card-title">Masuk Keycloak SSO (Realm `kampus`)</h2>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setSsoModalOpen(false)}
              >
                <IconClose size={16} />
              </button>
            </div>
            <form onSubmit={handleKeycloakLogin} className="form-grid">
              <div className="field full">
                <label>Username SSO</label>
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
                  Akun uji: <code>super.uji</code> (Super Admin), <code>rina.akademik</code> (Akademik),{' '}
                  <code>budi.santoso</code> (Kaprodi + Dosen), <code>dewi.stafprodi</code> (Staf Prodi),{' '}
                  <code>andi.pratama</code> (Dosen), <code>siti.aminah</code> (Mahasiswa) — sandi:{' '}
                  <code>kampus123</code>.
                </small>
              </div>
              <div className="field full" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setSsoModalOpen(false)}>
                  Batal
                </button>
                <button type="submit" className="btn btn-primary">
                  Masuk ke SIAKAD
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* NOTIFIKASI TOAST */}
      {toast && (
        <div className={`toast ${toast.kind === 'success' ? 'toast-success' : 'toast-error'}`}>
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
