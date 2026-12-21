'use client';

import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';

export type StudentSection =
  | 'student-home'
  | 'student-krs'
  | 'student-schedule'
  | 'student-billing'
  | 'student-grades'
  | 'student-profile'
  | 'student-data';

interface StudentProfile {
  nim: string;
  fullName: string;
  email: string;
  registrationNo: string | null;
  admissionPath: string | null;
  status: string;
  uktGroup: number | null;
  isKipKuliah: boolean;
  advisorExternalEmployeeId: string | null;
  advisorName?: string | null;
  advisorNidn?: string | null;
  studyProgramCode: string;
  studyProgramKey: string;
  studyProgramName: string;
  degreeLevel: string;
  facultyName: string | null;
  admissionSemesterCode: string;
  admissionSemesterName: string;
  enrolledAtIso: string;
}

interface SemesterInfo {
  code: string;
  name: string;
  type: string;
  krsStartAtIso: string | null;
  krsEndAtIso: string | null;
  isActive: boolean;
}

interface SemesterStatus {
  semesterCode: string;
  status: string;
  ips: number;
  ipk: number;
  semesterSks: number;
  cumulativeSks: number;
  maxAllowedSks: number;
}

interface ScheduleClass {
  id: string;
  courseCode: string;
  courseName: string;
  sks: number;
  lecturerEmployeeId: string;
  lecturerName?: string | null;
  lecturerNidn?: string | null;
  capacity: number;
  enrolledCount: number;
  className?: string;
  dayOfWeek?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  room?: string | null;
  selected?: boolean;
  quotaLeft?: number;
  prerequisites?: Array<{
    prerequisiteCode: string;
    prerequisiteName: string;
    minGradePoint: number;
    met: boolean;
    latestGradePoint: number | null;
  }>;
}

interface KrsInfo {
  nim: string;
  semesterCode: string;
  classIds: string[];
  totalSks: number;
  approvalStatus: 'DIAJUKAN' | 'DISETUJUI_PA';
  approvedByPosition?: string;
}

interface Clearance {
  nim: string;
  semesterCode: string;
  isCleared: boolean;
  reason: string;
  keuanganAvailable?: boolean;
}

interface OverviewData {
  profile: StudentProfile;
  semester: SemesterInfo;
  semesterStatus: SemesterStatus;
  krs: KrsInfo | null;
  clearance: Clearance;
  khs: { ips: number; ipk: number } | null;
  schedule: ScheduleClass[];
  billingSummary: {
    keuanganAvailable: boolean;
    totalInvoices: number;
    paidCount: number;
    unpaidCount: number;
    totalAmount: number;
    paidAmount: number;
    unpaidAmount: number;
  };
  semesters: SemesterInfo[];
}

interface KrsBundle {
  profile: StudentProfile;
  semester: SemesterInfo;
  krsOpen: boolean;
  maxAllowedSks: number;
  semesterStatus: SemesterStatus;
  clearance: Clearance;
  currentKrs: KrsInfo | null;
  offeredClasses: ScheduleClass[];
  totalSelectedSks: number;
  semesters: SemesterInfo[];
}

interface ScheduleSession {
  sessionNumber: number;
  sessionDate: string;
  topic: string;
  myStatus: string | null;
}

interface ScheduleData {
  semester: SemesterInfo;
  krs: KrsInfo | null;
  schedule: ScheduleClass[];
  sessionsByClass: Array<{
    classId: string;
    courseCode: string;
    courseName: string;
    sessions: ScheduleSession[];
  }>;
}

interface AttendanceClass {
  classId: string;
  courseCode: string;
  courseName: string;
  sks: number;
  dayOfWeek: string | null;
  startTime: string | null;
  endTime: string | null;
  room: string | null;
  totalSessions: number;
  attendedSessions: number;
  percentage: number;
  eligibleForExam: boolean;
  counts: Record<string, number>;
  sessions: Array<{ sessionNumber: number; sessionDate: string; topic: string; myStatus: string }>;
}

interface KhsItem {
  courseCode: string;
  courseName: string;
  sks: number;
  numericScore: number | null;
  letterGrade: string | null;
  gradePoint: number | null;
  isGradeLocked: boolean;
  attendancePercentage: number;
  eligibleForExam: boolean;
}

interface KhsReport {
  nim: string;
  fullName: string;
  studyProgramName: string;
  semesterCode: string;
  semesterName: string;
  ips: number;
  ipk: number;
  semesterSks: number;
  cumulativeSks: number;
  maxAllowedSks: number;
  items: KhsItem[];
}

interface TuitionBill {
  billNumber: string;
  invoiceNumber: string;
  nim: string;
  customerName: string;
  prodiName: string;
  semesterCode: string;
  semesterNo: number;
  grossAmount: number;
  discountAmount: number;
  netAmount: number;
  status: string;
  lines: Array<{ componentName: string; amount: number }>;
  discounts: Array<{ ruleName: string; amount: number }>;
}

interface StudentInvoice {
  invoiceNumber: string;
  nim: string;
  customerName: string;
  semesterCode: string;
  invoiceKind?: string;
  amount: number;
  paidAmount?: number;
  status: 'UNPAID' | 'PAID';
  virtualAccountNo: string | null;
  paidAtIso?: string | null;
}

interface StudentPayment {
  invoiceNumber: string;
  amount: number;
  status: string;
  channel: string;
  virtualAccountNo: string;
  externalTrxId: string | null;
  paidAtIso: string | null;
  createdAtIso: string;
}

interface BillingData {
  tuitionBills: TuitionBill[];
  invoices: StudentInvoice[];
  payments: StudentPayment[];
  keuanganAvailable: boolean;
  clearances: Clearance[];
}

interface ProfileFull {
  profile: StudentProfile;
  semesterHistory: SemesterStatus[];
  semesters: SemesterInfo[];
  activeSemesterCode: string;
}

type ProfileValue = string | number | boolean | null;

interface ProfileDataBundle {
  master: Record<string, string | null>;
  personal: { nim: string; data: Record<string, ProfileValue>; updatedAtIso: string | null; updatedBy: string | null };
  documents: ProfileDocument[];
}

interface ProfileDocument {
  id: string;
  documentType: string;
  fileName: string;
  contentType: string | null;
  fileSize: number | null;
  status: 'PENDING' | 'VERIFIED' | 'REJECTED';
  rejectionReason: string | null;
  uploadedAtIso: string;
  hasFile: boolean;
}

interface KrsSheetData {
  profile: StudentProfile;
  semester: SemesterInfo;
  krs: KrsInfo;
  courses: Array<{
    courseCode: string;
    courseName: string;
    sks: number;
    className: string | null;
    dayOfWeek: string | null;
    startTime: string | null;
    endTime: string | null;
    room: string | null;
    lecturerName: string | null;
    lecturerNidn: string | null;
  }>;
  totalSks: number;
  maxAllowedSks: number;
  institution?: { name: string; address: string | null } | null;
  facultyName?: string | null;
  programHeadName?: string | null;
  academicYearLabel?: string | null;
  semesterTypeLabel?: string | null;
  semesterNumber?: number | null;
  printedAtIso: string;
  photoDataUrl?: string | null;
}

interface Props {
  apiUrl: string;
  nim: string;
  locked: boolean;
  token: string | null;
  activeRoleFamily?: string | null;
  students: Array<{ nim: string; fullName: string }>;
  onNimChange: (nim: string) => void;
  section: StudentSection;
  onSectionChange: (section: StudentSection) => void;
  onToast: (kind: 'success' | 'error', text: string) => void;
  onSimulatePayInvoice: (invoiceNumber: string) => void | Promise<void>;
}

const DAY_NAMES = ['MINGGU', 'SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT', 'SABTU'];
const DAY_LABEL: Record<string, string> = {
  SENIN: 'Senin',
  SELASA: 'Selasa',
  RABU: 'Rabu',
  KAMIS: 'Kamis',
  JUMAT: 'Jumat',
  SABTU: 'Sabtu',
  MINGGU: 'Minggu',
};

function formatRupiah(val: number): string {
  return `Rp ${Number(val || 0).toLocaleString('id-ID')}`;
}

function fmtLongDate(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }).format(d);
}

function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
}

function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function todayDayName(): string {
  return DAY_NAMES[new Date().getDay()];
}

function DataField({
  label,
  field,
  value,
  onChange,
  type = 'text',
  placeholder,
  lockedValue,
}: {
  label: string;
  field: string;
  value: ProfileValue;
  onChange: (field: string, value: ProfileValue) => void;
  type?: string;
  placeholder?: string;
  lockedValue?: string | null;
}) {
  const display = lockedValue ?? (value == null ? '' : String(value));
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12.5 }}>
      <span style={{ color: 'var(--text-muted)' }}>{label}</span>
      {lockedValue !== undefined ? (
        <div
          style={{
            padding: '9px 10px',
            borderRadius: 8,
            background: 'var(--bg-subtle, rgba(0,0,0,0.04))',
            border: '1px solid var(--border, rgba(0,0,0,0.08))',
            minHeight: 36,
            fontWeight: 600,
          }}
        >
          {lockedValue || '-'}
        </div>
      ) : (
        <input
          className="input"
          type={type}
          value={display}
          placeholder={placeholder}
          onChange={(e) =>
            onChange(
              field,
              type === 'number'
                ? e.target.value === ''
                  ? null
                  : Number(e.target.value)
                : e.target.value,
            )
          }
        />
      )}
    </label>
  );
}

const DATA_GROUPS: Array<{
  title: string;
  desc: string;
  fields: Array<{ label: string; field: string; type?: string; locked?: boolean }>;
}> = [
  {
    title: 'A. Biodata',
    desc: 'Data identitas sesuai ijazah dan dokumen resmi.',
    fields: [
      { label: 'NIM', field: 'nim', locked: true },
      { label: 'Nama Lengkap (Sesuai Ijazah)', field: 'fullName', locked: true },
      { label: 'Nomor Kartu Keluarga (KK)', field: 'kkNumber' },
      { label: 'Nomor KTP (NIK)', field: 'nik' },
      { label: 'Jenis Kelamin', field: 'gender' },
      { label: 'Tempat Lahir (Sesuai Ijazah)', field: 'placeOfBirth' },
      { label: 'Tgl Lahir (Sesuai Ijazah)', field: 'dateOfBirth', type: 'date' },
      { label: 'Agama', field: 'religion' },
      { label: 'Nomor WA', field: 'whatsappNumber' },
      { label: 'Telpon Seluler (HP)', field: 'mobileNumber' },
      { label: 'Email', field: 'email', type: 'email' },
      { label: 'Kewarganegaraan', field: 'citizenship' },
      { label: 'Nomor BPJS/KIS', field: 'bpjsKisNumber' },
    ],
  },
  {
    title: 'B. Alamat',
    desc: 'Alamat tempat tinggal saat ini.',
    fields: [
      { label: 'Alamat (Jalan)', field: 'addressStreet' },
      { label: 'RT', field: 'rt' },
      { label: 'RW', field: 'rw' },
      { label: 'Nama Dusun', field: 'hamlet' },
      { label: 'Desa/Kelurahan', field: 'village' },
      { label: 'Kecamatan', field: 'district' },
      { label: 'Kota', field: 'city' },
      { label: 'Provinsi', field: 'province' },
      { label: 'Kode Pos', field: 'postalCode' },
      { label: 'Tempat Tinggal', field: 'residenceType' },
      { label: 'Transportasi', field: 'transportation' },
    ],
  },
  {
    title: 'C. Keluarga',
    desc: 'Data orang tua dan kontak keluarga.',
    fields: [
      { label: 'Nama Ibu Kandung', field: 'motherName' },
      { label: 'NIK Ibu Kandung', field: 'motherNik' },
      { label: 'Tgl Lahir Ibu', field: 'motherDateOfBirth', type: 'date' },
      { label: 'Pendidikan Ibu', field: 'motherEducation' },
      { label: 'Pekerjaan Ibu', field: 'motherOccupation' },
      { label: 'Penghasilan Ibu', field: 'motherIncome', type: 'number' },
      { label: 'Nama Ayah Kandung', field: 'fatherName' },
      { label: 'NIK Ayah', field: 'fatherNik' },
      { label: 'Tgl Lahir Ayah', field: 'fatherDateOfBirth', type: 'date' },
      { label: 'Pendidikan Ayah', field: 'fatherEducation' },
      { label: 'Pekerjaan Ayah', field: 'fatherOccupation' },
      { label: 'Penghasilan Ayah', field: 'fatherIncome', type: 'number' },
      { label: 'HP Keluarga yang bisa dihubungi', field: 'familyContactPhone' },
    ],
  },
  {
    title: 'D. Sekolah',
    desc: 'Data ijazah dan asal sekolah menengah.',
    fields: [
      { label: 'Nomor Induk Siswa (NISN)', field: 'nisn' },
      { label: 'Nomor Ijazah', field: 'diplomaNumber' },
      { label: 'Tgl Ijazah', field: 'diplomaDate', type: 'date' },
      { label: 'Asal Sekolah (SMA Sederajat)', field: 'highSchoolOrigin' },
    ],
  },
  {
    title: 'E. Data Pekerjaan',
    desc: 'Isi bila sudah bekerja.',
    fields: [
      { label: 'Sudah Bekerja', field: 'isWorking', locked: true },
      { label: 'Bekerja Di', field: 'workplaceName' },
      { label: 'Rata-rata pendapatan per bulan (takehome pay)', field: 'monthlyTakehomePay', type: 'number' },
    ],
  },
  {
    title: 'F. History Pendidikan',
    desc: 'Riwayat pendidikan sebelum masuk ke kampus ini.',
    fields: [
      { label: 'Perguruan Tinggi', field: 'previousUniversity' },
      { label: 'Fakultas', field: 'previousFaculty' },
      { label: 'Prodi', field: 'previousStudyProgram' },
      { label: 'Jenjang Pendidikan', field: 'previousDegreeLevel' },
      { label: 'Status Awal Masuk', field: 'previousEntryStatus' },
      { label: 'Tahun Semester Masuk', field: 'previousEntrySemester' },
      { label: 'Tanggal Masuk', field: 'previousEntryDate', type: 'date' },
      { label: 'Dosen PA', field: 'advisorName', locked: true },
      { label: 'Status PDDIKTI', field: 'pddiktiStatus', locked: true },
    ],
  },
];

export default function StudentPortal({
  apiUrl,
  nim,
  locked,
  token,
  activeRoleFamily,
  students,
  onNimChange,
  section,
  onSectionChange,
  onToast,
  onSimulatePayInvoice,
}: Props) {
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [krsBundle, setKrsBundle] = useState<KrsBundle | null>(null);
  const [scheduleData, setScheduleData] = useState<ScheduleData | null>(null);
  const [gradesData, setGradesData] = useState<{ khs: KhsReport; semesters: SemesterInfo[] } | null>(null);
  const [attendanceData, setAttendanceData] = useState<{ perClass: AttendanceClass[] } | null>(null);
  const [billing, setBilling] = useState<BillingData | null>(null);
  const [profileFull, setProfileFull] = useState<ProfileFull | null>(null);
  const [profileData, setProfileData] = useState<ProfileDataBundle | null>(null);
  const [dataForm, setDataForm] = useState<Record<string, ProfileValue>>({});
  const [savingData, setSavingData] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState<string | null>(null);
  const [krsSheet, setKrsSheet] = useState<KrsSheetData | null>(null);
  const [loadingSheet, setLoadingSheet] = useState(false);
  const [downloadingSheet, setDownloadingSheet] = useState(false);
  const [semesterCode, setSemesterCode] = useState<string>('');
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [payingInvoice, setPayingInvoice] = useState<string | null>(null);

  const headers = useCallback((): Record<string, string> => {
    return {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(token && activeRoleFamily ? { 'x-active-role-family': activeRoleFamily } : {}),
    };
  }, [token, activeRoleFamily]);

  const api = useCallback(
    async (path: string, init?: RequestInit) => {
      const res = await fetch(`${apiUrl}/api/v1/student-portal${path}`, {
        ...init,
        headers: { 'Content-Type': 'application/json', ...headers(), ...(init?.headers ?? {}) },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message ?? `Gagal memproses permintaan (${res.status}).`);
      return data;
    },
    [apiUrl, headers],
  );

  const loadProfileData = useCallback(async () => {
    if (!nim) return;
    try {
      const bundle = (await api(`/profile-data?nim=${encodeURIComponent(nim)}`)) as ProfileDataBundle;
      setProfileData(bundle);
      setDataForm(bundle.personal?.data ?? {});
    } catch (e) {
      onToast('error', e instanceof Error ? e.message : 'Gagal memuat data diri.');
    }
  }, [api, nim, onToast]);

  const loadAll = useCallback(
    async (semesterOverride?: string) => {
      if (!nim) return;
      setLoading(true);
      try {
        const sem = semesterOverride ?? semesterCode;
        const nimParam = nim ? `nim=${encodeURIComponent(nim)}` : '';
        const q = `?${[nimParam, sem ? `semesterCode=${encodeURIComponent(sem)}` : ''].filter(Boolean).join('&')}`;
        const [ov, kb, sc, gr, at, bi, pf] = await Promise.all([
          api(`/overview${q}`) as Promise<OverviewData>,
          api(`/krs${q}`) as Promise<KrsBundle>,
          api(`/schedule${q}`) as Promise<ScheduleData>,
          api(`/grades${q}`) as Promise<{ khs: KhsReport; semesters: SemesterInfo[] }>,
          api(`/attendance${q}`) as Promise<{ perClass: AttendanceClass[] }>,
          api(`/billing${nim ? `?nim=${encodeURIComponent(nim)}` : ''}`) as Promise<BillingData>,
          api(`/profile${nim ? `?nim=${encodeURIComponent(nim)}` : ''}`) as Promise<ProfileFull>,
        ]);
        setOverview(ov);
        setKrsBundle(kb);
        setScheduleData(sc);
        setGradesData(gr);
        setAttendanceData(at);
        setBilling(bi);
        setProfileFull(pf);
        const activeCode = ov.semester.code;
        if (!semesterCode || semesterOverride) setSemesterCode(activeCode);
        const currentIds = kb.currentKrs?.classIds ?? [];
        setSelectedClassIds(currentIds);
      } catch (e) {
        onToast('error', e instanceof Error ? e.message : 'Gagal memuat portal mahasiswa.');
      } finally {
        setLoading(false);
      }
    },
    // semesterCode sengaja dibaca sekali per load dari state luar
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [api, nim, onToast],
  );

  useEffect(() => {
    setSemesterCode('');
    void loadAll('');
    void loadProfileData();
  }, [nim, token]); // eslint-disable-line react-hooks/exhaustive-deps

  const profile = overview?.profile ?? profileFull?.profile ?? null;
  const semesters = useMemo(
    () => overview?.semesters ?? krsBundle?.semesters ?? profileFull?.semesters ?? [],
    [overview, krsBundle, profileFull],
  );

  const selectedSks = useMemo(() => {
    const offered = krsBundle?.offeredClasses ?? [];
    return offered
      .filter((c) => selectedClassIds.includes(c.id))
      .reduce((acc, c) => acc + c.sks, 0);
  }, [krsBundle, selectedClassIds]);

  const krsApproved = krsBundle?.currentKrs?.approvalStatus === 'DISETUJUI_PA';
  const krsLocked = !krsBundle || !krsBundle.krsOpen || krsApproved || !krsBundle.clearance.isCleared;

  async function handleSemesterChange(code: string) {
    setSemesterCode(code);
    await loadAll(code);
  }

  async function handleSubmitKrs() {
    if (!krsBundle) return;
    if (selectedClassIds.length === 0) {
      onToast('error', 'Pilih minimal satu mata kuliah dulu sebelum mengajukan KRS.');
      return;
    }
    if (
      !confirm(
        `Ajukan KRS semester ${krsBundle.semester.code} (${selectedClassIds.length} mata kuliah, ${selectedSks} SKS)?\n\nKRS akan berstatus DIAJUKAN dan menunggu persetujuan dosen PA/Kaprodi. Selama belum disetujui, pilihan masih bisa diubah.`,
      )
    ) {
      return;
    }
    setSubmitting(true);
    try {
      const created = (await api('/krs', {
        method: 'POST',
        body: JSON.stringify({ nim, semesterCode: krsBundle.semester.code, classIds: selectedClassIds }),
      })) as KrsInfo;
      onToast(
        'success',
        `KRS berhasil diajukan: ${created.totalSks} SKS, status ${created.approvalStatus}. Menunggu persetujuan dosen PA.`,
      );
      await loadAll(krsBundle.semester.code);
    } catch (e) {
      onToast('error', e instanceof Error ? e.message : 'Pengajuan KRS gagal.');
      await loadAll(krsBundle.semester.code);
    } finally {
      setSubmitting(false);
    }
  }

  function setDataField(field: string, value: ProfileValue) {
    setDataForm((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSaveProfileData() {
    setSavingData(true);
    try {
      await api('/profile-data', {
        method: 'POST',
        body: JSON.stringify({ nim, data: dataForm }),
      });
      onToast('success', 'Data diri berhasil disimpan.');
      await loadProfileData();
    } catch (e) {
      onToast('error', e instanceof Error ? e.message : 'Gagal menyimpan data diri.');
    } finally {
      setSavingData(false);
    }
  }

  function readFileAsBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
      reader.onerror = () => reject(new Error('Gagal membaca berkas.'));
      reader.readAsDataURL(file);
    });
  }

  async function handleUploadDocument(type: string, file: File) {
    setUploadingDoc(type);
    try {
      const base64 = await readFileAsBase64(file);
      await api('/documents', {
        method: 'POST',
        body: JSON.stringify({
          nim,
          documentType: type,
          fileName: file.name,
          contentType: file.type || 'application/octet-stream',
          base64,
        }),
      });
      onToast('success', `${type} berhasil diunggah dan menunggu pemeriksaan petugas.`);
      await loadProfileData();
    } catch (e) {
      onToast('error', e instanceof Error ? e.message : 'Gagal mengunggah berkas.');
    } finally {
      setUploadingDoc(null);
    }
  }

  async function handlePrintCard() {
    try {
      const card = (await api(`/student-card?nim=${encodeURIComponent(nim)}`)) as {
        master: Record<string, string | null>;
      };
      window.alert(
        `Kartu Tanda Mahasiswa siap dicetak.\n\nNama: ${card.master.fullName}\nNIM: ${card.master.nim}\nProdi: ${card.master.programStudy}\nStatus: ${card.master.entryStatus}\n\nGunakan tombol unduh pada foto profil yang sudah terverifikasi untuk hasil cetak.`,
      );
    } catch (e) {
      onToast('error', e instanceof Error ? e.message : 'Kartu belum bisa dicetak.');
    }
  }

  async function handlePrintKrs() {
    setLoadingSheet(true);
    try {
      const parts = [nim ? `nim=${encodeURIComponent(nim)}` : ''];
      if (semesterCode) parts.push(`semesterCode=${encodeURIComponent(semesterCode)}`);
      const q = `?${parts.filter(Boolean).join('&')}`;
      const sheet = (await api(`/krs-sheet${q}`)) as KrsSheetData;
      let photoDataUrl: string | null = null;
      const photoDoc = profileData?.documents.find(
        (d) => d.documentType === 'PHOTO' && d.status === 'VERIFIED',
      );
      if (photoDoc) {
        try {
          const res = await fetch(
            `${apiUrl}/api/v1/student-portal/documents/PHOTO/file?nim=${encodeURIComponent(nim)}`,
            { headers: headers() },
          );
          if (res.ok) {
            const blob = await res.blob();
            photoDataUrl = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onloadend = () => resolve(String(reader.result));
              reader.onerror = () => reject(new Error('Gagal membaca foto'));
              reader.readAsDataURL(blob);
            });
          }
        } catch {
          photoDataUrl = null;
        }
      }
      setKrsSheet({ ...sheet, photoDataUrl });
      setTimeout(() => window.print(), 200);
    } catch (e) {
      onToast('error', e instanceof Error ? e.message : 'Lembar KRS belum bisa dicetak.');
    } finally {
      setLoadingSheet(false);
    }
  }

  async function handleDownloadKrs() {
    setDownloadingSheet(true);
    try {
      const parts = [nim ? `nim=${encodeURIComponent(nim)}` : ''];
      if (semesterCode) parts.push(`semesterCode=${encodeURIComponent(semesterCode)}`);
      const q = `?${parts.filter(Boolean).join('&')}`;
      const res = await fetch(`${apiUrl}/api/v1/student-portal/krs-sheet/pdf${q}`, {
        headers: headers(),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.message ?? `Gagal mengunduh KRS (${res.status}).`);
      }
      const blob = await res.blob();
      const disposition = res.headers.get('Content-Disposition') ?? '';
      const match = /filename="?([^";]+)"?/i.exec(disposition);
      const kodeSemester = semesterCode || krsBundle?.semester.code || '';
      const fallbackName = kodeSemester ? `KRS_${nim}_${kodeSemester}.pdf` : `KRS_${nim}.pdf`;
      const fileName = match?.[1] ?? fallbackName;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      onToast('success', `KRS berhasil diunduh sebagai ${fileName}.`);
    } catch (e) {
      onToast('error', e instanceof Error ? e.message : 'KRS belum bisa diunduh.');
    } finally {
      setDownloadingSheet(false);
    }
  }

  async function handlePayInvoice(invoiceNumber: string) {
    setPayingInvoice(invoiceNumber);
    try {
      await onSimulatePayInvoice(invoiceNumber);
      await loadAll(semesterCode || undefined);
    } finally {
      setPayingInvoice(null);
    }
  }

  function toggleClass(id: string, checked: boolean) {
    setSelectedClassIds((prev) => (checked ? [...prev, id] : prev.filter((x) => x !== id)));
  }

  const todayClasses = useMemo(() => {
    const today = todayDayName();
    return (scheduleData?.schedule ?? []).filter((c) => c.dayOfWeek === today);
  }, [scheduleData]);

  if (loading && !overview) {
    return <div className="card">Memuat portal mahasiswa untuk NIM {nim}...</div>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Kepala portal mahasiswa */}
      <section className="card">
        <div className="toolbar" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="card-title" style={{ fontSize: 19 }}>
              Halo, {profile?.fullName ?? nim}
            </h2>
            <p className="page-desc" style={{ marginTop: 4 }}>
              NIM <code>{profile?.nim ?? nim}</code> · {profile?.studyProgramName ?? '-'} (
              {profile?.studyProgramCode ?? '-'}) · {profile?.degreeLevel ?? 'S1'}
              {profile ? (
                <>
                  {' '}
                  · <span className={`badge ${profile.status === 'AKTIF' ? 'badge-success' : 'badge-warning'}`}>{profile.status}</span>
                </>
              ) : null}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {!locked && students.length > 1 && (
              <select
                className="select"
                style={{ maxWidth: 300 }}
                value={nim}
                onChange={(e) => onNimChange(e.target.value)}
                aria-label="Pilih mahasiswa untuk pratinjau portal"
              >
                {students.map((s) => (
                  <option key={s.nim} value={s.nim}>
                    {s.nim} — {s.fullName}
                  </option>
                ))}
              </select>
            )}
            {semesters.length > 0 && (
              <select
                className="select"
                style={{ width: 190 }}
                value={semesterCode || overview?.semester.code || ''}
                onChange={(e) => void handleSemesterChange(e.target.value)}
                aria-label="Pilih semester"
              >
                {semesters.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.code} — {s.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
      </section>

      {section === 'student-home' && overview && (
        <>
          <section className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-label">IPK</div>
              <div className="kpi-value">{overview.semesterStatus.ipk.toFixed(2)}</div>
              <div className="kpi-sub">IPS semester ini {overview.semesterStatus.ips.toFixed(2)}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Total SKS Kumulatif</div>
              <div className="kpi-value">{overview.semesterStatus.cumulativeSks} SKS</div>
              <div className="kpi-sub">Batas izin semester ini {overview.semesterStatus.maxAllowedSks} SKS</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Status KRS</div>
              <div className="kpi-value" style={{ fontSize: 19, paddingTop: 8 }}>
                {overview.krs ? (overview.krs.approvalStatus === 'DISETUJUI_PA' ? 'Disetujui PA' : 'Menunggu PA') : 'Belum Mengisi'}
              </div>
              <div className="kpi-sub">
                {overview.krs ? `${overview.krs.totalSks} SKS semester ${overview.krs.semesterCode}` : 'Silakan isi KRS sebelum batas waktu'}
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Status Bebas Tagihan</div>
              <div className="kpi-value" style={{ fontSize: 19, paddingTop: 8 }}>
                {overview.clearance.isCleared ? 'LUNAS' : 'Belum Lunas'}
              </div>
              <div className="kpi-sub">
                {overview.clearance.reason} · Tunggakan {formatRupiah(overview.billingSummary.unpaidAmount)}
              </div>
            </div>
          </section>

          <section className="grid-2">
            <div className="card">
              <div className="card-header">
                <h2 className="card-title">Jadwal Kuliah {todayClasses.length > 0 ? `Hari Ini (${DAY_LABEL[todayDayName()]})` : 'Terdekat'}</h2>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => onSectionChange('student-schedule')}>
                  Semua Jadwal
                </button>
              </div>
              {(todayClasses.length > 0 ? todayClasses : overview.schedule).slice(0, 5).map((c) => (
                <div key={c.id} className="doc-card">
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>
                      {c.courseCode} — {c.courseName}
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-soft)', marginTop: 3 }}>
                      {c.dayOfWeek ? DAY_LABEL[c.dayOfWeek] ?? c.dayOfWeek : '-'} · {c.startTime ?? '-'}–{c.endTime ?? '-'} · {c.room ?? 'Ruang menyusul'} · {c.sks} SKS
                    </div>
                  </div>
                  <span className="badge badge-neutral">{c.className ?? '-'}</span>
                </div>
              ))}
              {(todayClasses.length > 0 ? todayClasses : overview.schedule).length === 0 && (
                <p style={{ color: 'var(--text-soft)', fontSize: 13.5, margin: 0 }}>
                  Belum ada jadwal. Jadwal muncul setelah KRS dipilih dan disetujui.
                </p>
              )}
            </div>

            <div className="card">
              <div className="card-header">
                <h2 className="card-title">Ringkasan Keuangan</h2>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => onSectionChange('student-billing')}>
                  Detail Tagihan
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13.5 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Total tagihan</span>
                  <strong>{formatRupiah(overview.billingSummary.totalAmount)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Sudah lunas ({overview.billingSummary.paidCount} tagihan)</span>
                  <strong style={{ color: 'var(--success)' }}>{formatRupiah(overview.billingSummary.paidAmount)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Belum dibayar ({overview.billingSummary.unpaidCount} tagihan)</span>
                  <strong style={{ color: overview.billingSummary.unpaidAmount > 0 ? 'var(--warning)' : undefined }}>
                    {formatRupiah(overview.billingSummary.unpaidAmount)}
                  </strong>
                </div>
                <hr style={{ border: 0, borderTop: '1px solid var(--border)', margin: '4px 0' }} />
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Status KRS semester {overview.semester.code}</span>
                  {overview.krs ? (
                    <span className={`badge ${overview.krs.approvalStatus === 'DISETUJUI_PA' ? 'badge-success' : 'badge-warning'}`}>
                      {overview.krs.approvalStatus === 'DISETUJUI_PA' ? 'DISETUJUI PA' : 'DIAJUKAN'}
                    </span>
                  ) : (
                    <span className="badge badge-neutral">BELUM MENGISI</span>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => onSectionChange('student-krs')}>
                    Isi / Ubah KRS
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => onSectionChange('student-grades')}>
                    Lihat Nilai
                  </button>
                </div>
              </div>
            </div>
          </section>
        </>
      )}

      {section === 'student-krs' && krsBundle && (
        <>
          <section className="card">
            <div className="toolbar">
              <div>
                <h2 className="card-title">Pengisian KRS Semester {krsBundle.semester.code} ({krsBundle.semester.name})</h2>
                <p className="page-desc">
                  Masa pengisian: {fmtDate(krsBundle.semester.krsStartAtIso)} s.d. {fmtDate(krsBundle.semester.krsEndAtIso)}.
                  Batas izin mengambil mata kuliah: {krsBundle.maxAllowedSks} SKS.
                </p>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <span className={`badge ${krsBundle.krsOpen ? 'badge-success' : 'badge-danger'}`}>
                  {krsBundle.krsOpen ? 'MASA KRS DIBUKA' : 'MASA KRS DITUTUP'}
                </span>
                <span className={`badge ${krsBundle.clearance.isCleared ? 'badge-success' : 'badge-warning'}`}>
                  {krsBundle.clearance.isCleared ? `BEBAS TAGIHAN (${krsBundle.clearance.reason})` : `KRS TERKUNCI: ${krsBundle.clearance.reason}`}
                </span>
                {krsBundle.currentKrs && (
                  <span className={`badge ${krsApproved ? 'badge-success' : 'badge-warning'}`}>
                    {krsApproved ? 'KRS DISETUJUI PA' : 'KRS DIAJUKAN, MENUNGGU PA'}
                  </span>
                )}
                {krsBundle.currentKrs && (
                  <>
                    <button
                      className="btn"
                      onClick={() => void handlePrintKrs()}
                      disabled={loadingSheet}
                    >
                      {loadingSheet ? 'Menyiapkan...' : 'Cetak KRS'}
                    </button>
                    <button
                      className="btn btn-primary"
                      onClick={() => void handleDownloadKrs()}
                      disabled={downloadingSheet}
                    >
                      {downloadingSheet ? 'Mengunduh...' : 'Download KRS'}
                    </button>
                  </>
                )}
              </div>
            </div>

            {!krsBundle.clearance.isCleared && (
              <div className="receipt-box" style={{ marginBottom: 14 }}>
                <strong>Gerbang keuangan KRS masih tertutup pada semester ini.</strong> Lunasi dulu tagihan kuliah di
                menu Tagihan &amp; Riwayat Bayar, atau minta dispensasi KRS ke BAUK. Pengajuan KRS akan ditolak sistem
                sampai status bebas tagihan berstatus lunas atau dispensasi aktif.
              </div>
            )}
            {krsApproved && (
              <div className="receipt-box" style={{ marginBottom: 14 }}>
                KRS semester ini sudah disetujui dosen PA/Kaprodi sehingga tidak bisa diubah lagi. Hubungi dosen PA
                bila ada kelas yang salah ambil.
              </div>
            )}

            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Pilih</th>
                    <th>Mata Kuliah</th>
                    <th>Jadwal</th>
                    <th>SKS</th>
                    <th>Kuota</th>
                  </tr>
                </thead>
                <tbody>
                  {krsBundle.offeredClasses.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <input
                          type="checkbox"
                          checked={selectedClassIds.includes(c.id)}
                          disabled={krsLocked}
                          onChange={(e) => toggleClass(c.id, e.target.checked)}
                          aria-label={`Ambil ${c.courseCode}`}
                        />
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>
                          {c.courseCode} — {c.courseName}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>
                          Kelas {c.className ?? '-'} · Dosen {c.lecturerName ?? c.lecturerEmployeeId}
                        </div>
                        {(c.prerequisites ?? []).length > 0 && (
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                            {(c.prerequisites ?? []).map((p) => (
                              <span key={p.prerequisiteCode} className={`badge ${p.met ? 'badge-success' : 'badge-danger'}`}>
                                Prasyarat {p.prerequisiteCode}: {p.met ? `lulus (${p.latestGradePoint ?? '-'})` : 'belum lulus'}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {c.dayOfWeek ? DAY_LABEL[c.dayOfWeek] ?? c.dayOfWeek : '-'} {c.startTime ?? ''}
                        {c.endTime ? `–${c.endTime}` : ''}
                        <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>{c.room ?? '-'}</div>
                      </td>
                      <td>{c.sks} SKS</td>
                      <td>
                        {c.enrolledCount} / {c.capacity}
                        <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>sisa {c.quotaLeft ?? '-'}</div>
                      </td>
                    </tr>
                  ))}
                  {krsBundle.offeredClasses.length === 0 && (
                    <tr>
                      <td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-soft)' }}>
                        Belum ada kelas yang ditawarkan untuk prodi dan semester ini.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="toolbar" style={{ marginTop: 14 }}>
              <div style={{ fontSize: 13.5 }}>
                Total dipilih: <strong>{selectedClassIds.length} mata kuliah · {selectedSks} SKS</strong> dari batas{' '}
                {krsBundle.maxAllowedSks} SKS
                {selectedSks > krsBundle.maxAllowedSks ? (
                  <span style={{ color: 'var(--danger)', fontWeight: 700 }}> (melebihi batas, kurangi pilihan)</span>
                ) : null}
              </div>
              <button
                type="button"
                className="btn btn-primary"
                disabled={submitting || krsLocked || selectedClassIds.length === 0 || selectedSks > krsBundle.maxAllowedSks}
                onClick={() => void handleSubmitKrs()}
              >
                {submitting ? 'Mengajukan...' : krsApproved ? 'KRS Sudah Disetujui PA' : 'Ajukan KRS'}
              </button>
            </div>
          </section>
        </>
      )}

      {section === 'student-schedule' && scheduleData && (
        <>
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Jadwal Kuliah Semester {scheduleData.semester.code}</h2>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => onSectionChange('student-krs')}>
                Ubah KRS
              </button>
            </div>
            {scheduleData.schedule.length === 0 ? (
              <p style={{ color: 'var(--text-soft)', fontSize: 13.5, margin: 0 }}>
                Belum ada jadwal karena KRS semester ini belum diisi atau belum disetujui. Silakan isi KRS dulu.
              </p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Hari</th>
                      <th>Jam</th>
                      <th>Mata Kuliah</th>
                      <th>Kelas</th>
                      <th>Ruang</th>
                      <th>Dosen</th>
                    </tr>
                  </thead>
                  <tbody>
                    {scheduleData.schedule.map((c) => (
                      <tr key={c.id}>
                        <td style={{ fontWeight: 600 }}>{c.dayOfWeek ? DAY_LABEL[c.dayOfWeek] ?? c.dayOfWeek : '-'}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          {c.startTime ?? '-'}–{c.endTime ?? '-'}
                        </td>
                        <td>
                          <strong>{c.courseCode}</strong> — {c.courseName} ({c.sks} SKS)
                        </td>
                        <td>{c.className ?? '-'}</td>
                        <td>{c.room ?? '-'}</td>
                        <td>
                          {c.lecturerName ?? c.lecturerEmployeeId}
                          {c.lecturerNidn ? <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>NIDN {c.lecturerNidn}</div> : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Presensi Saya per Mata Kuliah</h2>
              <span className="badge badge-neutral">Syarat ujian ≥ 75% kehadiran</span>
            </div>
            {(attendanceData?.perClass ?? []).length === 0 ? (
              <p style={{ color: 'var(--text-soft)', fontSize: 13.5, margin: 0 }}>
                Presensi akan muncul setelah dosen mencatat pertemuan kelas dari KRS Anda.
              </p>
            ) : (
              (attendanceData?.perClass ?? []).map((cls) => (
                <div key={cls.classId} style={{ marginBottom: 18 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                    <strong>
                      {cls.courseCode} — {cls.courseName}
                    </strong>
                    <span className={`badge ${cls.eligibleForExam ? 'badge-success' : 'badge-warning'}`}>
                      Kehadiran {cls.percentage}% {cls.eligibleForExam ? '(layak ujian)' : '(di bawah 75%)'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                    <span className="badge badge-success">Hadir {cls.counts.HADIR ?? 0}</span>
                    <span className="badge badge-info">Izin {cls.counts.IZIN ?? 0}</span>
                    <span className="badge badge-warning">Sakit {cls.counts.SAKIT ?? 0}</span>
                    <span className="badge badge-danger">Alpha {cls.counts.ALPHA ?? 0}</span>
                    <span className="badge badge-neutral">Total {cls.totalSessions} pertemuan</span>
                  </div>
                  {cls.sessions.length > 0 ? (
                    <div className="table-wrap">
                      <table className="table">
                        <thead>
                          <tr>
                            <th>Pertemuan</th>
                            <th>Tanggal</th>
                            <th>Topik</th>
                            <th>Status Saya</th>
                          </tr>
                        </thead>
                        <tbody>
                          {cls.sessions.map((s) => (
                            <tr key={s.sessionNumber}>
                              <td>Ke-{s.sessionNumber}</td>
                              <td>{fmtDate(s.sessionDate)}</td>
                              <td>{s.topic}</td>
                              <td>
                                <span
                                  className={`badge ${
                                    s.myStatus === 'HADIR'
                                      ? 'badge-success'
                                      : s.myStatus === 'ALPHA'
                                        ? 'badge-danger'
                                        : 'badge-warning'
                                  }`}
                                >
                                  {s.myStatus}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p style={{ color: 'var(--text-soft)', fontSize: 13, margin: 0 }}>Belum ada pertemuan tercatat.</p>
                  )}
                </div>
              ))
            )}
          </section>
        </>
      )}

      {section === 'student-billing' && billing && (
        <>
          <section className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-label">Total Tagihan</div>
              <div className="kpi-value">{billing.invoices.length}</div>
              <div className="kpi-sub">{formatRupiah(billing.invoices.reduce((a, i) => a + i.amount, 0))} nominal</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Sudah Lunas</div>
              <div className="kpi-value">{billing.invoices.filter((i) => i.status === 'PAID').length}</div>
              <div className="kpi-sub">
                {formatRupiah(billing.invoices.filter((i) => i.status === 'PAID').reduce((a, i) => a + i.amount, 0))}
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Belum Dibayar</div>
              <div className="kpi-value">{billing.invoices.filter((i) => i.status !== 'PAID').length}</div>
              <div className="kpi-sub">
                {formatRupiah(billing.invoices.filter((i) => i.status !== 'PAID').reduce((a, i) => a + i.amount, 0))} menunggu
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Pembayaran Berhasil</div>
              <div className="kpi-value">{billing.payments.filter((p) => p.status === 'SUCCESS').length}</div>
              <div className="kpi-sub">transaksi sukses tercatat</div>
            </div>
          </section>

          {!billing.keuanganAvailable && (
            <div className="card">Sistem Keuangan sedang tidak terhubung, data tagihan tidak bisa dimuat saat ini.</div>
          )}

          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Tagihan Kuliah Saya</h2>
              <span className="badge badge-neutral">
                Bebas tagihan:{' '}
                {billing.clearances.map((c) => `${c.semesterCode}=${c.isCleared ? 'LUNAS' : 'BELUM'}`).join(' · ') || '-'}
              </span>
            </div>

            {billing.tuitionBills.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 18 }}>
                {billing.tuitionBills.map((bill) => (
                  <div key={bill.billNumber} className="doc-card">
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 14 }}>
                        <code>{bill.billNumber}</code> · Semester {bill.semesterCode} (ke-{bill.semesterNo})
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--text-soft)', marginTop: 3 }}>
                        {bill.lines.map((l) => `${l.componentName}`).join(' · ')}
                        {bill.discountAmount > 0
                          ? ` · Diskon ${bill.discounts.map((d) => d.ruleName).join(', ')} (-${formatRupiah(bill.discountAmount)})`
                          : ''}
                      </div>
                      <div style={{ fontSize: 12.5, marginTop: 3 }}>
                        Sebelum diskon {formatRupiah(bill.grossAmount)} · Harus dibayar{' '}
                        <strong>{formatRupiah(bill.netAmount)}</strong>
                      </div>
                    </div>
                    <span className={`badge ${bill.status === 'PAID' ? 'badge-success' : 'badge-warning'}`}>
                      {bill.status === 'PAID' ? 'LUNAS' : 'BELUM LUNAS'}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>No. Tagihan</th>
                    <th>Jenis</th>
                    <th>Semester</th>
                    <th>Nominal</th>
                    <th>No. BRIVA</th>
                    <th>Status</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {billing.invoices.map((inv) => (
                    <tr key={inv.invoiceNumber}>
                      <td>
                        <code>{inv.invoiceNumber}</code>
                      </td>
                      <td>{inv.invoiceKind ?? 'UKT/SPP'}</td>
                      <td>{inv.semesterCode}</td>
                      <td style={{ fontWeight: 600 }}>{formatRupiah(inv.amount)}</td>
                      <td>
                        {inv.virtualAccountNo ? <code style={{ fontSize: 12.5 }}>{inv.virtualAccountNo}</code> : 'Belum terbit'}
                      </td>
                      <td>
                        <span className={`badge ${inv.status === 'PAID' ? 'badge-success' : 'badge-warning'}`}>
                          {inv.status === 'PAID' ? 'LUNAS' : 'BELUM LUNAS'}
                        </span>
                        {inv.status === 'PAID' && inv.paidAtIso ? (
                          <div style={{ fontSize: 11.5, color: 'var(--text-soft)' }}>{fmtDateTime(inv.paidAtIso)}</div>
                        ) : null}
                      </td>
                      <td>
                        {inv.status !== 'PAID' ? (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={payingInvoice === inv.invoiceNumber}
                            onClick={() => void handlePayInvoice(inv.invoiceNumber)}
                          >
                            {payingInvoice === inv.invoiceNumber ? 'Memproses...' : 'Bayar via BRIVA'}
                          </button>
                        ) : (
                          <span style={{ color: 'var(--text-soft)', fontSize: 12.5 }}>Terima kasih</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {billing.invoices.length === 0 && (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-soft)' }}>
                        Belum ada tagihan atas NIM {nim}. Tagihan diterbitkan BAUK per semester.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Riwayat Pembayaran</h2>
              <span className="badge badge-neutral">{billing.payments.length} transaksi</span>
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Tanggal</th>
                    <th>Tagihan</th>
                    <th>Via</th>
                    <th>Nominal</th>
                    <th>Status</th>
                    <th>Referensi</th>
                  </tr>
                </thead>
                <tbody>
                  {billing.payments.map((p, idx) => (
                    <tr key={`${p.invoiceNumber}-${idx}`}>
                      <td style={{ whiteSpace: 'nowrap' }}>{fmtDateTime(p.paidAtIso ?? p.createdAtIso)}</td>
                      <td>
                        <code>{p.invoiceNumber}</code>
                      </td>
                      <td>
                        {p.channel} <code style={{ fontSize: 12 }}>{p.virtualAccountNo}</code>
                      </td>
                      <td style={{ fontWeight: 600 }}>{formatRupiah(p.amount)}</td>
                      <td>
                        <span
                          className={`badge ${
                            p.status === 'SUCCESS' ? 'badge-success' : p.status === 'PENDING' ? 'badge-warning' : 'badge-danger'
                          }`}
                        >
                          {p.status === 'SUCCESS' ? 'BERHASIL' : p.status}
                        </span>
                      </td>
                      <td>
                        <code style={{ fontSize: 12 }}>{p.externalTrxId ?? '-'}</code>
                      </td>
                    </tr>
                  ))}
                  {billing.payments.length === 0 && (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-soft)' }}>
                        Belum ada transaksi pembayaran tercatat.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {section === 'student-grades' && gradesData && (
        <>
          <section className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-label">IPS Semester {gradesData.khs.semesterCode}</div>
              <div className="kpi-value">{Number(gradesData.khs.ips).toFixed(2)}</div>
              <div className="kpi-sub">SKS ditempuh {gradesData.khs.semesterSks} SKS</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">IPK</div>
              <div className="kpi-value">{Number(gradesData.khs.ipk).toFixed(2)}</div>
              <div className="kpi-sub">Kumulatif {gradesData.khs.cumulativeSks} SKS</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Batas SKS Berikutnya</div>
              <div className="kpi-value">{gradesData.khs.maxAllowedSks} SKS</div>
              <div className="kpi-sub">Sesuai IPS terakhir (SN-Dikti)</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Mata Kuliah Semester Ini</div>
              <div className="kpi-value">{gradesData.khs.items.length}</div>
              <div className="kpi-sub">{gradesData.khs.items.filter((i) => i.isGradeLocked).length} nilai terkunci</div>
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <h2 className="card-title">
                Kartu Hasil Studi — {gradesData.khs.semesterName} ({gradesData.khs.semesterCode})
              </h2>
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Kode</th>
                    <th>Mata Kuliah</th>
                    <th>SKS</th>
                    <th>Nilai Angka</th>
                    <th>Huruf</th>
                    <th>Bobot</th>
                    <th>Kehadiran</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {gradesData.khs.items.map((item) => (
                    <tr key={item.courseCode}>
                      <td>
                        <code>{item.courseCode}</code>
                      </td>
                      <td style={{ fontWeight: 600 }}>{item.courseName}</td>
                      <td>{item.sks}</td>
                      <td>{item.numericScore ?? '-'}</td>
                      <td>
                        {item.letterGrade ? <span className="badge badge-info">{item.letterGrade}</span> : '-'}
                      </td>
                      <td>{item.gradePoint ?? '-'}</td>
                      <td>
                        {item.attendancePercentage}%
                        <div style={{ fontSize: 11.5, color: 'var(--text-soft)' }}>
                          {item.eligibleForExam ? 'layak ujian' : 'di bawah 75%'}
                        </div>
                      </td>
                      <td>
                        {item.isGradeLocked ? (
                          <span className="badge badge-neutral">TERKUNCI</span>
                        ) : item.numericScore != null ? (
                          <span className="badge badge-warning">TERISI, BELUM KUNCI</span>
                        ) : (
                          <span className="badge badge-warning">BELUM DINILAI</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {gradesData.khs.items.length === 0 && (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', color: 'var(--text-soft)' }}>
                        Belum ada mata kuliah pada KHS semester ini. Baris nilai muncul dari KRS yang diambil.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <p className="page-desc" style={{ marginTop: 12 }}>
              Nilai yang tampil mengikuti input dosen pengampu dan penguncian nilai oleh Kaprodi. Bila nilai belum
              muncul, dosen belum menginput atau belum mengunci nilai semester ini.
            </p>
          </section>
        </>
      )}

      {section === 'student-profile' && profileFull && (
        <section className="grid-2">
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Biodata Mahasiswa</h2>
              <span className={`badge ${profileFull.profile.status === 'AKTIF' ? 'badge-success' : 'badge-warning'}`}>
                {profileFull.profile.status}
              </span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13.5 }}>
              {[
                ['Nama Lengkap', profileFull.profile.fullName],
                ['NIM', profileFull.profile.nim],
                ['Email Kampus', profileFull.profile.email],
                ['Program Studi', `${profileFull.profile.studyProgramName} (${profileFull.profile.degreeLevel})`],
                ['Kode Prodi PDDikti', profileFull.profile.studyProgramCode],
                ['Jalur Masuk', profileFull.profile.admissionPath ?? '-'],
                ['Kelompok UKT', profileFull.profile.uktGroup != null ? `Kelompok ${profileFull.profile.uktGroup}` : '-'],
                ['Penerima KIP-Kuliah', profileFull.profile.isKipKuliah ? 'Ya' : 'Tidak'],
                ['Dosen Pembimbing Akademik', profileFull.profile.advisorName ? `${profileFull.profile.advisorName}${profileFull.profile.advisorNidn ? ` (NIDN ${profileFull.profile.advisorNidn})` : ''}` : profileFull.profile.advisorExternalEmployeeId ?? '-'],
                ['Semester Masuk', `${profileFull.profile.admissionSemesterName} (${profileFull.profile.admissionSemesterCode})`],
                ['Tanggal Terdaftar', fmtDate(profileFull.profile.enrolledAtIso)],
                ['Nomor Registrasi PMB', profileFull.profile.registrationNo ?? '-'],
              ].map(([label, value]) => (
                <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 16 }}>
                  <span style={{ color: 'var(--text-muted)' }}>{label}</span>
                  <strong style={{ textAlign: 'right' }}>{value}</strong>
                </div>
              ))}
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Riwayat Status per Semester</h2>
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Semester</th>
                    <th>Status</th>
                    <th>IPS</th>
                    <th>IPK</th>
                    <th>SKS Sem.</th>
                    <th>Kumulatif</th>
                  </tr>
                </thead>
                <tbody>
                  {profileFull.semesterHistory.map((h) => (
                    <tr key={h.semesterCode}>
                      <td>
                        <code>{h.semesterCode}</code>
                      </td>
                      <td>
                        <span className="badge badge-success">{h.status}</span>
                      </td>
                      <td>{Number(h.ips).toFixed(2)}</td>
                      <td>{Number(h.ipk).toFixed(2)}</td>
                      <td>{h.semesterSks}</td>
                      <td>{h.cumulativeSks}</td>
                    </tr>
                  ))}
                  {profileFull.semesterHistory.length === 0 && (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-soft)' }}>
                        Belum ada riwayat status semester.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <p className="page-desc" style={{ marginTop: 12 }}>
              Hubungi BAAK bila ada data biodata yang keliru. Perubahan data induk mahasiswa dilakukan petugas
              akademik, bukan dari portal mahasiswa.
            </p>
          </div>
        </section>
      )}

      {section === 'student-data' && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {!profileData ? (
            <div className="card">Memuat data diri...</div>
          ) : (
            <>
              <div className="card">
                <div className="toolbar">
                  <div>
                    <h2 className="card-title" style={{ fontSize: 18 }}>Data Diri Mahasiswa</h2>
                    <p className="page-desc" style={{ marginTop: 4 }}>
                      Lengkapi formulir A sampai F. Data yang terkunci berasal dari data induk kampus dan hanya diubah petugas.
                    </p>
                  </div>
                  <button
                    className="btn btn-primary"
                    onClick={handleSaveProfileData}
                    disabled={savingData}
                  >
                    {savingData ? 'Menyimpan...' : 'Simpan Data Diri'}
                  </button>
                </div>
              </div>

              {DATA_GROUPS.map((group) => (
                <div className="card" key={group.title}>
                  <div className="card-header">
                    <h3 className="card-title" style={{ fontSize: 15 }}>{group.title}</h3>
                    <span className="page-desc">{group.desc}</span>
                  </div>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                      gap: 14,
                    }}
                  >
                    {group.fields.map((f) => {
                      const lockedValue = f.locked
                        ? f.field === 'isWorking'
                          ? dataForm.isWorking == null
                            ? 'Belum diisi'
                            : dataForm.isWorking
                              ? 'Ya'
                              : 'Tidak'
                          : (profileData.master?.[f.field] ?? (dataForm[f.field] == null ? '-' : String(dataForm[f.field])))
                        : undefined;
                      return (
                        <DataField
                          key={f.field}
                          label={f.label}
                          field={f.field}
                          value={dataForm[f.field] ?? null}
                          onChange={setDataField}
                          type={f.type}
                          lockedValue={lockedValue}
                        />
                      );
                    })}
                  </div>
                </div>
              ))}

              <div className="card">
                <div className="card-header">
                  <h3 className="card-title" style={{ fontSize: 15 }}>Berkas & Foto Profil</h3>
                  <span className="page-desc">JPG, PNG, atau PDF, maksimal 5 MB per berkas.</span>
                </div>
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Jenis Berkas</th>
                        <th>Nama Berkas</th>
                        <th>Status</th>
                        <th>Unggah / Ganti</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        ['PHOTO', 'Foto Profil'],
                        ['KTP', 'KTP'],
                        ['KK', 'Kartu Keluarga'],
                        ['DIPLOMA', 'Ijazah'],
                        ['KIS', 'BPJS/KIS'],
                      ].map(([type, label]) => {
                        const doc = profileData.documents?.find((d) => d.documentType === type);
                        return (
                          <tr key={type}>
                            <td>{label}</td>
                            <td>
                              {doc?.hasFile ? (
                                <a
                                  href={`${apiUrl}/api/v1/student-portal/documents/${type}/file?nim=${encodeURIComponent(nim)}`}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  {doc.fileName}
                                </a>
                              ) : (
                                '-'
                              )}
                            </td>
                            <td>
                              {doc ? (
                                <span
                                  className={`badge ${
                                    doc.status === 'VERIFIED'
                                      ? 'badge-success'
                                      : doc.status === 'REJECTED'
                                        ? 'badge-danger'
                                        : 'badge-warning'
                                  }`}
                                >
                                  {doc.status}
                                </span>
                              ) : (
                                <span className="badge">Belum diunggah</span>
                              )}
                              {doc?.rejectionReason ? (
                                <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                                  {doc.rejectionReason}
                                </div>
                              ) : null}
                            </td>
                            <td>
                              <input
                                type="file"
                                accept="image/png,image/jpeg,application/pdf"
                                disabled={uploadingDoc === type}
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  if (file) void handleUploadDocument(type, file);
                                  e.target.value = '';
                                }}
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <p className="page-desc" style={{ marginTop: 12 }}>
                  Berkas yang sudah diunggah akan diperiksa petugas. Foto yang sudah terverifikasi dipakai untuk Kartu Tanda Mahasiswa.
                </p>
              </div>

              <div className="card">
                <div className="card-header">
                  <h3 className="card-title" style={{ fontSize: 15 }}>Kartu Tanda Mahasiswa</h3>
                </div>
                <p className="page-desc">
                  Cetak KTM memakai foto profil yang sudah terverifikasi dan status mahasiswa aktif. NIK sengaja tidak ditampilkan di kartu.
                </p>
                <button className="btn" onClick={handlePrintCard}>Cetak KTM</button>
              </div>
            </>
          )}
        </section>
      )}

      {krsSheet && (() => {
        const semesterType = krsSheet.semesterTypeLabel ?? krsSheet.semester.name.split(/\s+/).pop() ?? '';
        const tahunAkademik = `${krsSheet.academicYearLabel ?? '-'} ${semesterType}`.trim();
        const labelSemester = `${krsSheet.semesterNumber ?? '-'} - ${semesterType}`;
        const prodiLabel = `${krsSheet.profile.degreeLevel.toUpperCase()} ${krsSheet.profile.studyProgramName.toUpperCase()} (${krsSheet.profile.degreeLevel.toUpperCase()})`;
        const kampus = (krsSheet.institution?.name ?? '').toUpperCase();
        const fakultas = (krsSheet.facultyName ?? '').toUpperCase();
        const cell: CSSProperties = { border: '1px solid #000', padding: '3px 5px', verticalAlign: 'top' };
        const thCell: CSSProperties = { ...cell, textAlign: 'center', fontWeight: 700, background: '#f2f2f2' };
        return (
          <>
            <style>{`
              @media print {
                @page { size: A4 landscape; margin: 10mm; }
                body * { visibility: hidden !important; }
                #krs-print-sheet, #krs-print-sheet * { visibility: visible !important; }
                #krs-print-sheet {
                  display: block !important;
                  position: absolute; left: 0; top: 0; width: 100%;
                  background: #fff; color: #000;
                  font-family: Arial, Helvetica, sans-serif;
                  -webkit-print-color-adjust: exact; print-color-adjust: exact;
                }
              }
            `}</style>
            <div id="krs-print-sheet" style={{ display: 'none', fontFamily: 'Arial, Helvetica, sans-serif', color: '#000', fontSize: 11 }}>
              {/* Kop kampus */}
              <div style={{ position: 'relative', textAlign: 'center', paddingBottom: 4, minHeight: krsSheet.photoDataUrl ? 136 : undefined }}>
                {krsSheet.photoDataUrl && (
                  <img
                    src={krsSheet.photoDataUrl}
                    alt="Foto mahasiswa"
                    style={{ position: 'absolute', right: 0, top: 0, width: '26mm', height: '34mm', objectFit: 'cover', border: '1px solid #000' }}
                  />
                )}
                {kampus && <div style={{ fontSize: 18, fontWeight: 700, letterSpacing: 0.2 }}>{kampus}</div>}
                {fakultas && <div style={{ fontSize: 16, fontWeight: 700 }}>{fakultas}</div>}
                <div style={{ fontSize: 15, fontWeight: 700, marginTop: 16, letterSpacing: 0.4 }}>KARTU RENCANA STUDI</div>
              </div>

              {/* Identitas mahasiswa */}
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 24, marginTop: 10, fontSize: 11.5 }}>
                <div style={{ flex: '1 1 55%' }}>
                  {[
                    ['Nama Mahasiswa', krsSheet.profile.fullName.toUpperCase()],
                    ['NIM', krsSheet.profile.nim],
                    ['Penasehat Akademik', (krsSheet.profile.advisorName ?? '-').toUpperCase()],
                  ].map(([label, value]) => (
                    <div key={label} style={{ display: 'flex', marginBottom: 3 }}>
                      <span style={{ width: 140, flexShrink: 0 }}>{label}</span>
                      <span style={{ width: 10, flexShrink: 0 }}>:</span>
                      <span>{value}</span>
                    </div>
                  ))}
                </div>
                <div style={{ flex: '1 1 40%' }}>
                  {[
                    ['Tahun Akademik', tahunAkademik],
                    ['Semester', labelSemester],
                    ['Prodi', prodiLabel],
                  ].map(([label, value]) => (
                    <div key={label} style={{ display: 'flex', marginBottom: 3 }}>
                      <span style={{ width: 104, flexShrink: 0 }}>{label}</span>
                      <span style={{ width: 10, flexShrink: 0 }}>:</span>
                      <span>{value}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Tabel mata kuliah */}
              <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 8, fontSize: 10.5, tableLayout: 'fixed' }}>
                <colgroup>
                  <col style={{ width: '4%' }} />
                  <col style={{ width: '10%' }} />
                  <col style={{ width: '27%' }} />
                  <col style={{ width: '4%' }} />
                  <col style={{ width: '8%' }} />
                  <col style={{ width: '29%' }} />
                  <col style={{ width: '6%' }} />
                  <col style={{ width: '6%' }} />
                  <col style={{ width: '6%' }} />
                </colgroup>
                <thead>
                  <tr>
                    <th rowSpan={2} style={thCell}>NO</th>
                    <th rowSpan={2} style={thCell}>KODE<br />MATA KULIAH</th>
                    <th rowSpan={2} style={thCell}>NAMA MATA KULIAH</th>
                    <th rowSpan={2} style={thCell}>SKS</th>
                    <th rowSpan={2} style={thCell}>PROGRAM</th>
                    <th rowSpan={2} style={thCell}>DOSEN</th>
                    <th rowSpan={2} style={thCell}>KELAS</th>
                    <th colSpan={2} style={thCell}>TGL &amp; PARAF PENGAWAS UJIAN</th>
                  </tr>
                  <tr>
                    <th style={thCell}>UMS</th>
                    <th style={thCell}>UAS</th>
                  </tr>
                </thead>
                <tbody>
                  {krsSheet.courses.map((c, i) => (
                    <tr key={`${c.courseCode}-${c.className ?? i}`}>
                      <td style={{ ...cell, textAlign: 'center' }}>{i + 1}</td>
                      <td style={{ ...cell, textAlign: 'center' }}>{c.courseCode}</td>
                      <td style={cell}>{c.courseName}</td>
                      <td style={{ ...cell, textAlign: 'center' }}>{c.sks}</td>
                      <td style={{ ...cell, textAlign: 'center' }}>{krsSheet.profile.degreeLevel}</td>
                      <td style={cell}>{c.lecturerName ? `• ${c.lecturerName}` : '-'}</td>
                      <td style={{ ...cell, textAlign: 'center' }}>{c.className ?? '-'}</td>
                      <td style={{ ...cell, height: 20 }} />
                      <td style={{ ...cell, height: 20 }} />
                    </tr>
                  ))}
                  <tr>
                    <td colSpan={3} style={{ ...cell, textAlign: 'center', fontWeight: 700 }}>TOTAL SKS</td>
                    <td style={{ ...cell, textAlign: 'center', fontWeight: 700 }}>{krsSheet.totalSks}</td>
                    <td colSpan={5} style={cell} />
                  </tr>
                </tbody>
              </table>

              {/* Tanda tangan */}
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 20, marginTop: 16, fontSize: 11 }}>
                <div style={{ flex: '1 1 0' }}>
                  <div>Mengetahui,</div>
                  <div>Ketua Program Studi,</div>
                  <div style={{ height: 62 }} />
                  <div style={{ fontWeight: 700, textDecoration: 'underline', display: 'inline-block' }}>
                    {(krsSheet.programHeadName ?? '-').toUpperCase()}
                  </div>
                </div>
                <div style={{ flex: '1 1 0' }}>
                  <div>Menyetujui,</div>
                  <div>Penasehat Akademik,</div>
                  <div style={{ height: 62 }} />
                  <div style={{ fontWeight: 700, textDecoration: 'underline', display: 'inline-block' }}>
                    {(krsSheet.profile.advisorName ?? '-').toUpperCase()}
                  </div>
                </div>
                <div style={{ flex: '1 1 0' }}>
                  <div>{fmtLongDate(krsSheet.printedAtIso)}</div>
                  <div>Mahasiswa,</div>
                  <div style={{ height: 62 }} />
                  <div style={{ fontWeight: 700, textDecoration: 'underline', display: 'inline-block' }}>
                    {krsSheet.profile.fullName.toUpperCase()}
                  </div>
                </div>
              </div>

              {/* Catatan kaki */}
              <div style={{ marginTop: 16, fontSize: 10.5 }}>
                <div style={{ display: 'flex' }}>
                  <div style={{ width: 170 }}>Dicetak 3 Rangkap --&gt; Lembaran</div>
                  <div>
                    <div>1. Bagian Akademik</div>
                    <div>2. Prodi</div>
                    <div>3. Mahasiswa</div>
                  </div>
                </div>
                <div style={{ marginTop: 10 }}>
                  Gunakan Kertas Tebal / Karton warna putih ukuran A4 landscape untuk mencetak
                </div>
              </div>
            </div>
          </>
        );
      })()}
    </div>
  );
}
