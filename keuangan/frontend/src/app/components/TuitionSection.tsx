'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { IconClose, IconPlus, IconSearch } from './BaukIcons';

interface TuitionProgram {
  id: string;
  prodiCode: string;
  prodiName: string;
  facultyName: string | null;
  degreeLevel: string;
  packageName: string;
  admissionYear: number | null;
  validFromSemester: string | null;
  validToSemester: string | null;
  isActive: boolean;
  notes: string | null;
}

interface TuitionComponent {
  id: string;
  programId: string;
  code: string;
  name: string;
  category: string;
  chargeType: string;
  amount: number;
  isMandatory: boolean;
  isActive: boolean;
  minSemesterNo: number | null;
  maxSemesterNo: number | null;
  sortOrder: number;
  notes: string | null;
}

interface TuitionRule {
  id: string;
  programId: string | null;
  code: string;
  name: string;
  discountType: 'PERCENT' | 'FIXED';
  discountValue: number;
  appliesToType: 'ALL' | 'CATEGORY' | 'COMPONENT';
  appliesToValue: string | null;
  conditionType: string;
  conditionValue: string | null;
  minGpa: number | null;
  isStackable: boolean;
  isActive: boolean;
  validFromSemester: string | null;
  validToSemester: string | null;
  notes: string | null;
}

interface BillLine {
  componentCode: string;
  componentName: string;
  category: string;
  chargeType: string;
  qty: number;
  unitAmount: number;
  amount: number;
}

interface BillDiscount {
  id?: string;
  ruleId: string | null;
  ruleCode: string;
  ruleName: string;
  discountType: string;
  discountValue: number;
  appliesToType: string;
  appliesToValue: string | null;
  baseAmount: number;
  amount: number;
}

interface TuitionBill {
  id: string;
  billNumber: string;
  invoiceNumber: string;
  nim: string;
  customerName: string;
  prodiCode: string;
  prodiName: string;
  programId: string | null;
  programName: string | null;
  semesterCode: string;
  semesterNo: number;
  admissionYear: number | null;
  sksTaken: number;
  admissionPath: string | null;
  uktGroup: number | null;
  gpa: number | null;
  grossAmount: number;
  discountAmount: number;
  netAmount: number;
  status: 'UNPAID' | 'PAID' | 'CANCELLED';
  invoiceStatus: string | null;
  lines: BillLine[];
  discounts: BillDiscount[];
}

interface PreviewResult {
  program: TuitionProgram;
  lines: BillLine[];
  grossAmount: number;
  discounts: BillDiscount[];
  discountAmount: number;
  netAmount: number;
}

interface Props {
  apiUrl: string;
  token: string | null;
  onToast: (kind: 'success' | 'error', text: string) => void;
  onRefreshInvoices: () => void | Promise<void>;
  onSimulatePayInvoice: (invoiceNumber: string) => void | Promise<void>;
}

const KNOWN_PRODIS = [
  { code: '55201', name: 'Teknik Informatika', facultyName: 'Fakultas Ilmu Komputer' },
  { code: '57201', name: 'Sistem Informasi', facultyName: 'Fakultas Ilmu Komputer' },
];

const CATEGORY_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'UKT', label: 'UKT / SPP' },
  { value: 'PEMBANGUNAN', label: 'Uang Pembangunan' },
  { value: 'PRAKTIKUM', label: 'Praktikum' },
  { value: 'UJIAN', label: 'Ujian' },
  { value: 'LAYANAN', label: 'Layanan / Kemahasiswaan' },
  { value: 'WISUDA', label: 'Wisuda' },
  { value: 'LAINNYA', label: 'Lainnya (nama bebas)' },
];

const COMPONENT_PRESETS = [
  { label: 'UKT / SPP', code: 'UKT', name: 'Uang Kuliah Tunggal (UKT)', category: 'UKT', chargeType: 'PER_SEMESTER' },
  { label: 'Uang Pembangunan', code: 'PEMBANGUNAN', name: 'Uang Pembangunan', category: 'PEMBANGUNAN', chargeType: 'ONE_TIME' },
  { label: 'Praktikum', code: 'PRAKTIKUM', name: 'Biaya Praktikum', category: 'PRAKTIKUM', chargeType: 'PER_SEMESTER' },
  { label: 'Biaya Ujian', code: 'UJIAN', name: 'Biaya Ujian (UTS/UAS)', category: 'UJIAN', chargeType: 'PER_SEMESTER' },
  { label: 'Per SKS', code: 'SKS', name: 'Biaya per SKS', category: 'LAINNYA', chargeType: 'PER_SKS' },
  { label: 'Wisuda', code: 'WISUDA', name: 'Biaya Wisuda dan Ijazah', category: 'WISUDA', chargeType: 'PER_SEMESTER' },
];

const ADMISSION_PATHS = ['', 'SNBT', 'SBMPTN', 'PMB Mandiri', 'Prestasi', 'Bidikmisi / KIP-K', 'Alih Jenjang'];

function formatRupiah(val: number): string {
  return `Rp ${Number(val || 0).toLocaleString('id-ID')}`;
}

function chargeLabel(c: TuitionComponent): string {
  const base =
    c.chargeType === 'PER_SKS' ? 'per SKS' : c.chargeType === 'ONE_TIME' ? 'satu kali (sem. 1)' : 'per semester';
  let range = '';
  if (c.minSemesterNo != null && c.maxSemesterNo != null) range = ` · semester ${c.minSemesterNo}–${c.maxSemesterNo}`;
  else if (c.minSemesterNo != null) range = ` · mulai semester ke-${c.minSemesterNo}`;
  else if (c.maxSemesterNo != null) range = ` · sampai semester ke-${c.maxSemesterNo}`;
  return base + range;
}

function conditionLabel(r: TuitionRule): string {
  switch (r.conditionType) {
    case 'GPA_MIN':
      return `Otomatis · IPK ≥ ${r.minGpa ?? '-'}`;
    case 'ADMISSION_PATH':
      return `Otomatis · jalur ${r.conditionValue ?? '-'}`;
    case 'UKT_GROUP':
      return `Otomatis · kelompok UKT ${r.conditionValue ?? '-'}`;
    case 'ADMISSION_YEAR':
      return `Otomatis · angkatan ${r.conditionValue ?? '-'}`;
    default:
      return 'Manual · dipilih BAUK per mahasiswa';
  }
}

function appliesLabel(r: { appliesToType: string; appliesToValue: string | null }): string {
  if (r.appliesToType === 'CATEGORY') {
    const found = CATEGORY_OPTIONS.find((o) => o.value === r.appliesToValue);
    return `hanya ${found?.label ?? r.appliesToValue ?? '-'}`;
  }
  if (r.appliesToType === 'COMPONENT') return `hanya komponen ${r.appliesToValue ?? '-'}`;
  return 'semua biaya';
}

function ModalShell({
  title,
  onClose,
  wide,
  children,
}: {
  title: string;
  onClose: () => void;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="overlay-center" onClick={onClose}>
      <div
        className="modal"
        style={wide ? { width: 'min(920px, 100%)' } : undefined}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="card-header">
          <h2 className="card-title">{title}</h2>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose} aria-label="Tutup modal">
            <IconClose size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}


export default function TuitionSection({ apiUrl, token, onToast, onRefreshInvoices, onSimulatePayInvoice }: Props) {
  const [programs, setPrograms] = useState<TuitionProgram[]>([]);
  const [components, setComponents] = useState<TuitionComponent[]>([]);
  const [rules, setRules] = useState<TuitionRule[]>([]);
  const [bills, setBills] = useState<TuitionBill[]>([]);
  const [selectedProgramId, setSelectedProgramId] = useState<string | null>(null);
  const [expandedBillId, setExpandedBillId] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [billSearch, setBillSearch] = useState('');
  const [billSemesterFilter, setBillSemesterFilter] = useState('');

  // Form paket prodi baru
  const [activeModal, setActiveModal] = useState<
    'package' | 'component' | 'rule' | 'bill' | 'manualDiscount' | null
  >(null);
  const [pkgProdiChoice, setPkgProdiChoice] = useState('55201');
  const [pkgProdiCode, setPkgProdiCode] = useState('55201');
  const [pkgProdiName, setPkgProdiName] = useState('Teknik Informatika');
  const [pkgFaculty, setPkgFaculty] = useState('Fakultas Ilmu Komputer');
  const [pkgDegree, setPkgDegree] = useState('S1');
  const [pkgName, setPkgName] = useState('');
  const [pkgAdmissionYear, setPkgAdmissionYear] = useState('2026');
  const [pkgValidFrom, setPkgValidFrom] = useState('20261');
  const [pkgValidTo, setPkgValidTo] = useState('');

  // Form komponen
  const [editingComponentId, setEditingComponentId] = useState<string | null>(null);
  const [compCode, setCompCode] = useState('');
  const [compName, setCompName] = useState('');
  const [compCategory, setCompCategory] = useState('UKT');
  const [compChargeType, setCompChargeType] = useState('PER_SEMESTER');
  const [compAmount, setCompAmount] = useState('4500000');
  const [compMandatory, setCompMandatory] = useState(true);
  const [compMinSemester, setCompMinSemester] = useState('');
  const [compMaxSemester, setCompMaxSemester] = useState('');

  // Form aturan diskon
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [ruleCode, setRuleCode] = useState('');
  const [ruleName, setRuleName] = useState('');
  const [ruleType, setRuleType] = useState<'PERCENT' | 'FIXED'>('PERCENT');
  const [ruleValue, setRuleValue] = useState('25');
  const [ruleAppliesType, setRuleAppliesType] = useState<'ALL' | 'CATEGORY' | 'COMPONENT'>('CATEGORY');
  const [ruleAppliesValue, setRuleAppliesValue] = useState('UKT');
  const [ruleConditionType, setRuleConditionType] = useState('MANUAL');
  const [ruleConditionValue, setRuleConditionValue] = useState('');
  const [ruleMinGpa, setRuleMinGpa] = useState('3.50');
  const [ruleStackable, setRuleStackable] = useState(false);

  // Form tagihan mahasiswa / simulasi
  const [billNim, setBillNim] = useState('');
  const [billName, setBillName] = useState('');
  const [billSemesterCode, setBillSemesterCode] = useState('20261');
  const [billSemesterNo, setBillSemesterNo] = useState('1');
  const [billSks, setBillSks] = useState('20');
  const [billAdmissionYear, setBillAdmissionYear] = useState('');
  const [billAdmissionPath, setBillAdmissionPath] = useState('');
  const [billUktGroup, setBillUktGroup] = useState('');
  const [billGpa, setBillGpa] = useState('');
  const [selectedOptionalCodes, setSelectedOptionalCodes] = useState<string[]>([]);
  const [selectedManualRuleIds, setSelectedManualRuleIds] = useState<string[]>([]);
  const [manualRuleForBill, setManualRuleForBill] = useState<Record<string, string>>({});

  const headers = useCallback((): Record<string, string> => {
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, [token]);

  const api = useCallback(
    async (path: string, init?: RequestInit) => {
      const res = await fetch(`${apiUrl}/api/v1/tuition${path}`, {
        ...init,
        headers: { 'Content-Type': 'application/json', ...headers(), ...(init?.headers ?? {}) },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message ?? `Gagal memproses permintaan (${res.status}).`);
      return data;
    },
    [apiUrl, headers],
  );

  const loadBills = useCallback(async () => {
    try {
      const data = (await api('/bills')) as TuitionBill[];
      setBills(Array.isArray(data) ? data : []);
    } catch (e) {
      onToast('error', e instanceof Error ? e.message : 'Gagal memuat tagihan kuliah.');
    }
  }, [api, onToast]);

  const loadComponentsAndRules = useCallback(
    async (programId: string) => {
      try {
        const [comps, rls] = await Promise.all([
          api(`/programs/${programId}/components`) as Promise<TuitionComponent[]>,
          api(`/discount-rules?programId=${encodeURIComponent(programId)}`) as Promise<TuitionRule[]>,
        ]);
        setComponents(Array.isArray(comps) ? comps : []);
        setRules(Array.isArray(rls) ? rls : []);
      } catch (e) {
        onToast('error', e instanceof Error ? e.message : 'Gagal memuat komponen biaya.');
      }
    },
    [api, onToast],
  );

  const loadPrograms = useCallback(async () => {
    try {
      const data = (await api('/programs')) as TuitionProgram[];
      const list = Array.isArray(data) ? data : [];
      setPrograms(list);
      setSelectedProgramId((prev) => {
        if (prev && list.some((p) => p.id === prev)) return prev;
        return list[0]?.id ?? null;
      });
    } catch (e) {
      onToast('error', e instanceof Error ? e.message : 'Gagal memuat paket biaya prodi.');
    }
  }, [api, onToast]);

  useEffect(() => {
    void loadPrograms();
    void loadBills();
  }, [loadPrograms, loadBills]);

  const selectedProgram = useMemo(
    () => programs.find((p) => p.id === selectedProgramId) ?? null,
    [programs, selectedProgramId],
  );

  useEffect(() => {
    if (selectedProgramId) {
      void loadComponentsAndRules(selectedProgramId);
    } else {
      setComponents([]);
      setRules([]);
    }
    setPreview(null);
    setSelectedOptionalCodes([]);
    setSelectedManualRuleIds([]);
    setEditingComponentId(null);
    setEditingRuleId(null);
    if (selectedProgram) {
      setBillAdmissionYear(selectedProgram.admissionYear ? String(selectedProgram.admissionYear) : '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProgramId]);

  const knownProdiChoices = useMemo(() => {
    const map = new Map<string, { code: string; name: string; facultyName: string }>();
    for (const k of KNOWN_PRODIS) map.set(k.code, { code: k.code, name: k.name, facultyName: k.facultyName });
    for (const p of programs) {
      if (!map.has(p.prodiCode)) {
        map.set(p.prodiCode, { code: p.prodiCode, name: p.prodiName, facultyName: p.facultyName ?? '' });
      }
    }
    return Array.from(map.values());
  }, [programs]);

  const mandatoryPerSemester = useMemo(
    () =>
      components
        .filter((c) => c.isActive && c.isMandatory && c.chargeType === 'PER_SEMESTER' && c.minSemesterNo == null)
        .reduce((acc, c) => acc + c.amount, 0),
    [components],
  );

  const filteredBills = useMemo(
    () =>
      bills.filter((b) => {
        if (billSemesterFilter && b.semesterCode !== billSemesterFilter.trim()) return false;
        if (!billSearch.trim()) return true;
        const q = billSearch.trim().toLowerCase();
        return (
          b.nim.toLowerCase().includes(q) ||
          b.customerName.toLowerCase().includes(q) ||
          b.billNumber.toLowerCase().includes(q) ||
          b.invoiceNumber.toLowerCase().includes(q)
        );
      }),
    [bills, billSearch, billSemesterFilter],
  );

  const expandedBill = useMemo(
    () => bills.find((b) => b.id === expandedBillId) ?? null,
    [bills, expandedBillId],
  );

  const tuitionStats = useMemo(
    () => ({
      totalBills: bills.filter((b) => b.status !== 'CANCELLED').length,
      totalNet: bills.filter((b) => b.status !== 'CANCELLED').reduce((a, b) => a + b.netAmount, 0),
      totalDiscount: bills.reduce((a, b) => a + b.discountAmount, 0),
      paidCount: bills.filter((b) => b.status === 'PAID').length,
    }),
    [bills],
  );

  // ---------- paket ----------
  function handleProdiChoice(code: string) {
    setPkgProdiChoice(code);
    if (code === 'CUSTOM') {
      setPkgProdiCode('');
      setPkgProdiName('');
      return;
    }
    const found = knownProdiChoices.find((k) => k.code === code);
    if (found) {
      setPkgProdiCode(found.code);
      setPkgProdiName(found.name);
      setPkgFaculty(found.facultyName);
      if (!pkgName) setPkgName(`${found.name.split(' ')[0]} Angkatan ${pkgAdmissionYear || '2026'}`);
    }
  }

  async function handleSavePackage(e: FormEvent) {
    e.preventDefault();
    try {
      const created = (await api('/programs', {
        method: 'POST',
        body: JSON.stringify({
          prodiCode: pkgProdiCode.trim(),
          prodiName: pkgProdiName.trim(),
          facultyName: pkgFaculty.trim() || null,
          degreeLevel: pkgDegree,
          packageName: pkgName.trim(),
          admissionYear: pkgAdmissionYear ? Number(pkgAdmissionYear) : null,
          validFromSemester: pkgValidFrom.trim() || null,
          validToSemester: pkgValidTo.trim() || null,
          isActive: true,
        }),
      })) as TuitionProgram;
      onToast('success', `Paket biaya "${created.packageName}" (${created.prodiName}) tersimpan. Sekarang tambahkan komponen tagihannya.`);
      setActiveModal(null);
      setPkgName('');
      await loadPrograms();
      setSelectedProgramId(created.id);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal menyimpan paket biaya.');
    }
  }

  async function handleToggleProgramActive(program: TuitionProgram) {
    try {
      await api(`/programs/${program.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !program.isActive }),
      });
      onToast('success', `Paket "${program.packageName}" ${!program.isActive ? 'diaktifkan' : 'dinonaktifkan'}.`);
      await loadPrograms();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal mengubah status paket.');
    }
  }

  async function handleDeleteProgram(program: TuitionProgram) {
    if (!confirm(`Hapus paket biaya "${program.packageName}"? Seluruh komponen dan aturan diskonnya ikut terhapus. Tagihan yang sudah terbit tetap tersimpan.`)) return;
    try {
      await api(`/programs/${program.id}`, { method: 'DELETE' });
      onToast('success', `Paket "${program.packageName}" dihapus.`);
      setSelectedProgramId(null);
      await loadPrograms();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal menghapus paket biaya.');
    }
  }

  // ---------- komponen ----------
  function resetComponentForm() {
    setEditingComponentId(null);
    setCompCode('');
    setCompName('');
    setCompCategory('UKT');
    setCompChargeType('PER_SEMESTER');
    setCompAmount('4500000');
    setCompMandatory(true);
    setCompMinSemester('');
    setCompMaxSemester('');
  }

  function applyPreset(code: string, name: string, category: string, chargeType: string) {
    setEditingComponentId(null);
    setCompCode(code);
    setCompName(name);
    setCompCategory(category);
    setCompChargeType(chargeType);
  }

  function handleEditComponent(c: TuitionComponent) {
    setEditingComponentId(c.id);
    setCompCode(c.code);
    setCompName(c.name);
    setCompCategory(c.category);
    setCompChargeType(c.chargeType);
    setCompAmount(String(c.amount));
    setCompMandatory(c.isMandatory);
    setCompMinSemester(c.minSemesterNo != null ? String(c.minSemesterNo) : '');
    setCompMaxSemester(c.maxSemesterNo != null ? String(c.maxSemesterNo) : '');
  }

  async function handleSaveComponent(e: FormEvent) {
    e.preventDefault();
    if (!selectedProgramId) return;
    const payload = {
      code: compCode.trim().toUpperCase(),
      name: compName.trim(),
      category: compCategory,
      chargeType: compChargeType,
      amount: Number(compAmount),
      isMandatory: compMandatory,
      minSemesterNo: compMinSemester ? Number(compMinSemester) : null,
      maxSemesterNo: compMaxSemester ? Number(compMaxSemester) : null,
    };
    try {
      if (editingComponentId) {
        await api(`/components/${editingComponentId}`, { method: 'PATCH', body: JSON.stringify(payload) });
        onToast('success', `Komponen "${payload.name}" diperbarui.`);
      } else {
        await api(`/programs/${selectedProgramId}/components`, { method: 'POST', body: JSON.stringify(payload) });
        onToast('success', `Komponen "${payload.name}" ditambahkan ke paket ${selectedProgram?.packageName ?? ''}.`);
      }
      resetComponentForm();
      setActiveModal(null);
      setPreview(null);
      await loadComponentsAndRules(selectedProgramId);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal menyimpan komponen tagihan.');
    }
  }

  async function handleToggleComponentActive(c: TuitionComponent) {
    try {
      await api(`/components/${c.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: !c.isActive }) });
      if (selectedProgramId) await loadComponentsAndRules(selectedProgramId);
      setPreview(null);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal mengubah komponen.');
    }
  }

  async function handleDeleteComponent(c: TuitionComponent) {
    if (!confirm(`Hapus komponen "${c.name}" dari paket ini?`)) return;
    try {
      await api(`/components/${c.id}`, { method: 'DELETE' });
      onToast('success', `Komponen "${c.name}" dihapus.`);
      if (selectedProgramId) await loadComponentsAndRules(selectedProgramId);
      setPreview(null);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal menghapus komponen.');
    }
  }

  // ---------- diskon ----------
  function resetRuleForm() {
    setEditingRuleId(null);
    setRuleCode('');
    setRuleName('');
    setRuleType('PERCENT');
    setRuleValue('25');
    setRuleAppliesType('CATEGORY');
    setRuleAppliesValue('UKT');
    setRuleConditionType('MANUAL');
    setRuleConditionValue('');
    setRuleMinGpa('3.50');
    setRuleStackable(false);
  }

  function handleEditRule(r: TuitionRule) {
    setEditingRuleId(r.id);
    setRuleCode(r.code);
    setRuleName(r.name);
    setRuleType(r.discountType);
    setRuleValue(String(r.discountValue));
    setRuleAppliesType(r.appliesToType);
    setRuleAppliesValue(r.appliesToValue ?? '');
    setRuleConditionType(r.conditionType);
    setRuleConditionValue(r.conditionValue ?? '');
    setRuleMinGpa(r.minGpa != null ? String(r.minGpa) : '');
    setRuleStackable(r.isStackable);
  }

  async function handleSaveRule(e: FormEvent) {
    e.preventDefault();
    if (!selectedProgramId) return;
    const payload = {
      programId: selectedProgramId,
      code: ruleCode.trim().toUpperCase(),
      name: ruleName.trim(),
      discountType: ruleType,
      discountValue: Number(ruleValue),
      appliesToType: ruleAppliesType,
      appliesToValue: ruleAppliesType === 'ALL' ? null : ruleAppliesValue.trim().toUpperCase() || null,
      conditionType: ruleConditionType,
      conditionValue:
        ruleConditionType === 'GPA_MIN' ? null : ruleConditionValue.trim() || null,
      minGpa: ruleConditionType === 'GPA_MIN' ? Number(ruleMinGpa) : null,
      isStackable: ruleStackable,
      isActive: true,
    };
    try {
      if (editingRuleId) {
        await api(`/discount-rules/${editingRuleId}`, { method: 'PATCH', body: JSON.stringify(payload) });
        onToast('success', `Aturan diskon "${payload.name}" diperbarui.`);
      } else {
        await api('/discount-rules', { method: 'POST', body: JSON.stringify(payload) });
        onToast('success', `Aturan diskon "${payload.name}" ditambahkan.`);
      }
      resetRuleForm();
      setActiveModal(null);
      setPreview(null);
      await loadComponentsAndRules(selectedProgramId);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal menyimpan aturan diskon.');
    }
  }

  async function handleDeleteRule(r: TuitionRule) {
    if (!confirm(`Hapus aturan diskon "${r.name}"?`)) return;
    try {
      await api(`/discount-rules/${r.id}`, { method: 'DELETE' });
      onToast('success', `Aturan diskon "${r.name}" dihapus.`);
      if (selectedProgramId) await loadComponentsAndRules(selectedProgramId);
      setPreview(null);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal menghapus aturan diskon.');
    }
  }

  // ---------- simulasi & terbitkan ----------
  function buildBillPayload() {
    return {
      programId: selectedProgramId ?? undefined,
      nim: billNim.trim(),
      customerName: billName.trim(),
      semesterCode: billSemesterCode.trim(),
      semesterNo: Number(billSemesterNo),
      sksTaken: billSks ? Number(billSks) : 0,
      admissionYear: billAdmissionYear ? Number(billAdmissionYear) : null,
      admissionPath: billAdmissionPath || null,
      uktGroup: billUktGroup ? Number(billUktGroup) : null,
      gpa: billGpa ? Number(String(billGpa).replace(',', '.')) : null,
      selectedComponentCodes: selectedOptionalCodes,
      manualDiscountRuleIds: selectedManualRuleIds,
    };
  }

  async function handlePreview() {
    if (!selectedProgramId) {
      onToast('error', 'Pilih paket prodi dulu.');
      return;
    }
    try {
      const data = (await api('/preview', {
        method: 'POST',
        body: JSON.stringify(buildBillPayload()),
      })) as PreviewResult;
      setPreview(data);
      onToast('success', `Simulasi dihitung: harus dibayar ${formatRupiah(data.netAmount)} setelah potongan ${formatRupiah(data.discountAmount)}.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal menghitung simulasi.');
    }
  }

  async function handleCreateBill() {
    if (!selectedProgramId) {
      onToast('error', 'Pilih paket prodi dulu.');
      return;
    }
    if (!billNim.trim() || !billName.trim()) {
      onToast('error', 'NIM dan nama mahasiswa wajib diisi untuk menerbitkan tagihan.');
      return;
    }
    const amountText = preview ? ` Total yang harus dibayar: ${formatRupiah(preview.netAmount)} (setelah diskon ${formatRupiah(preview.discountAmount)}).` : '';
    if (!confirm(`Terbitkan tagihan kuliah untuk ${billName.trim()} (${billNim.trim()}) semester ${billSemesterCode.trim()} dari paket "${selectedProgram?.packageName}"?${amountText}\n\nTagihan ini sekaligus menjadi tagihan BRIVA (UKT/SPP) yang bisa dilunaskan dari menu Tagihan & BRIVA.`)) {
      return;
    }
    try {
      const created = (await api('/bills', {
        method: 'POST',
        body: JSON.stringify(buildBillPayload()),
      })) as TuitionBill;
      onToast(
        'success',
        `Tagihan ${created.billNumber} terbit untuk ${created.customerName}: harus dibayar ${formatRupiah(created.netAmount)} (No. BRIVA ${created.invoiceNumber}).`,
      );
      setPreview(null);
      setActiveModal(null);
      await loadBills();
      await onRefreshInvoices();
      setExpandedBillId(created.id);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal menerbitkan tagihan kuliah.');
    }
  }

  async function handleAddManualDiscount(bill: TuitionBill) {
    const ruleId = manualRuleForBill[bill.id];
    if (!ruleId) {
      onToast('error', 'Pilih dulu aturan diskon yang mau diberikan ke mahasiswa ini.');
      return;
    }
    try {
      const updated = (await api(`/bills/${bill.id}/manual-discounts`, {
        method: 'POST',
        body: JSON.stringify({ ruleId, notes: 'Diberikan manual oleh BAUK dari menu Biaya Kuliah Prodi' }),
      })) as TuitionBill;
      onToast('success', `Diskon ditambahkan. ${updated.customerName} sekarang harus membayar ${formatRupiah(updated.netAmount)}.`);
      setActiveModal(null);
      await loadBills();
      await onRefreshInvoices();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal menambahkan diskon manual.');
    }
  }

  async function handleRemoveDiscount(bill: TuitionBill, discount: BillDiscount) {
    if (!discount.id) return;
    if (!confirm(`Cabut potongan "${discount.ruleName}" (${formatRupiah(discount.amount)}) dari tagihan ${bill.billNumber}?`)) return;
    try {
      await api(`/bills/${bill.id}/discounts/${discount.id}`, { method: 'DELETE' });
      onToast('success', 'Potongan diskon dicabut, total tagihan diperbarui.');
      await loadBills();
      await onRefreshInvoices();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal mencabut diskon.');
    }
  }

  async function handleCancelBill(bill: TuitionBill) {
    if (!confirm(`Batalkan tagihan kuliah ${bill.billNumber} untuk ${bill.customerName}? Tagihan BRIVA terkait juga dibatalkan.`)) return;
    try {
      await api(`/bills/${bill.id}/cancel`, { method: 'POST', body: JSON.stringify({}) });
      onToast('success', `Tagihan ${bill.billNumber} dibatalkan.`);
      await loadBills();
      await onRefreshInvoices();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal membatalkan tagihan.');
    }
  }

  async function handlePayBill(bill: TuitionBill) {
    await onSimulatePayInvoice(bill.invoiceNumber);
    await loadBills();
  }

  const optionalComponents = components.filter((c) => c.isActive && !c.isMandatory);
  const manualRules = rules.filter((r) => r.isActive && r.conditionType === 'MANUAL');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <section className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Paket Biaya Prodi</div>
          <div className="kpi-value">{programs.filter((p) => p.isActive).length}</div>
          <div className="kpi-sub">dari {programs.length} paket terdaftar</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Tagihan Kuliah Terbit</div>
          <div className="kpi-value">{tuitionStats.totalBills}</div>
          <div className="kpi-sub">{tuitionStats.paidCount} sudah lunas</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Total Harus Dibayar</div>
          <div className="kpi-value">{formatRupiah(tuitionStats.totalNet)}</div>
          <div className="kpi-sub">Setelah semua diskon</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Total Diskon Diberikan</div>
          <div className="kpi-value">{formatRupiah(tuitionStats.totalDiscount)}</div>
          <div className="kpi-sub">Beasiswa & potongan mahasiswa</div>
        </div>
      </section>

      {/* ---------- Pilih paket prodi ---------- */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Paket Biaya per Prodi</h2>
            <p className="page-desc">
              Setiap prodi punya paketnya sendiri dan bisa beda per angkatan. Di dalam paket diatur komponen
              tagihan (UKT, uang pembangunan, praktikum, ujian, dll) dan aturan diskonnya. Klik paket untuk mengatur.
            </p>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setActiveModal('package')}>
            <IconPlus size={15} /> <span>Paket Prodi Baru</span>
          </button>
        </div>

        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Prodi</th>
                <th>Paket</th>
                <th>Angkatan</th>
                <th>Berlaku</th>
                <th>Status</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {programs.map((p) => (
                <tr
                  key={p.id}
                  style={{ cursor: 'pointer', background: selectedProgramId === p.id ? 'var(--surface-muted)' : undefined }}
                  onClick={() => setSelectedProgramId(p.id)}
                >
                  <td>
                    <div style={{ fontWeight: 600 }}>{p.prodiName}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>
                      {p.prodiCode} · {p.degreeLevel}
                      {p.facultyName ? ` · ${p.facultyName}` : ''}
                    </div>
                  </td>
                  <td style={{ fontWeight: 600 }}>{p.packageName}</td>
                  <td>{p.admissionYear ?? 'Semua'}</td>
                  <td>
                    {p.validFromSemester ?? '-'}
                    {p.validToSemester ? ` s.d. ${p.validToSemester}` : ''}
                  </td>
                  <td>
                    <span className={`badge ${p.isActive ? 'badge-success' : 'badge-warning'}`}>
                      {p.isActive ? 'AKTIF' : 'NONAKTIF'}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} onClick={(e) => e.stopPropagation()}>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleToggleProgramActive(p)}>
                        {p.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleDeleteProgram(p)}>
                        Hapus
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {programs.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-soft)' }}>
                    Belum ada paket biaya. Klik "Paket Prodi Baru" untuk membuat paket pertama.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>


      </section>

      {selectedProgram && (
        <>
          {/* ---------- Komponen tagihan ---------- */}
          <section className="card">
            
              <div className="card-header">
                <div>
                  <h2 className="card-title">Komponen Tagihan — {selectedProgram.packageName}</h2>
                  <p className="page-desc">
                    Bebas ditambah seperlunya. Estimasi wajib per semester (di luar uang pembangunan yang satu kali):{' '}
                    <strong>{formatRupiah(mandatoryPerSemester)}</strong>
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <span className="badge badge-neutral">{components.length} komponen</span>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => { resetComponentForm(); setActiveModal('component'); }}
                  >
                    <IconPlus size={15} /> Komponen Baru
                  </button>
                </div>
              </div>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Komponen</th>
                      <th>Hitung</th>
                      <th>Nominal</th>
                      <th>Sifat</th>
                      <th>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {components.map((c) => (
                      <tr key={c.id} style={!c.isActive ? { opacity: 0.55 } : undefined}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{c.name}</div>
                          <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>
                            <code>{c.code}</code> · {CATEGORY_OPTIONS.find((o) => o.value === c.category)?.label ?? c.category}
                          </div>
                        </td>
                        <td style={{ fontSize: 12.5 }}>{chargeLabel(c)}</td>
                        <td style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{formatRupiah(c.amount)}</td>
                        <td>
                          <span className={`badge ${c.isMandatory ? 'badge-info' : 'badge-neutral'}`}>
                            {c.isMandatory ? 'WAJIB' : 'OPSIONAL'}
                          </span>
                          {!c.isActive && <span className="badge badge-warning" style={{ marginLeft: 4 }}>NONAKTIF</span>}
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => { handleEditComponent(c); setActiveModal('component'); }}>Ubah</button>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleToggleComponentActive(c)}>
                              {c.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                            </button>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleDeleteComponent(c)}>Hapus</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {components.length === 0 && (
                      <tr>
                        <td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-soft)' }}>
                          Belum ada komponen. Tambahkan UKT, uang pembangunan, praktikum, ujian, atau nama bebas lainnya lewat tombol Komponen Baru.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
          </section>

          {/* ---------- Diskon & potongan ---------- */}
          <section className="card">
            
              <div className="card-header">
                <div>
                  <h2 className="card-title">Aturan Diskon & Potongan</h2>
                  <p className="page-desc">
                    Diskon otomatis berlaku sendiri (IPK, jalur masuk, kelompok UKT, angkatan). Diskon manual
                    dipilih BAUK per mahasiswa. Jika beberapa diskon tidak bisa digabung (non-stackable), yang
                    paling besar yang dipakai.
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <span className="badge badge-neutral">{rules.length} aturan</span>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => { resetRuleForm(); setActiveModal('rule'); }}
                  >
                    <IconPlus size={15} /> Aturan Diskon Baru
                  </button>
                </div>
              </div>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Diskon</th>
                      <th>Besarnya</th>
                      <th>Syarat</th>
                      <th>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rules.map((r) => (
                      <tr key={r.id} style={!r.isActive ? { opacity: 0.55 } : undefined}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{r.name}</div>
                          <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>
                            <code>{r.code}</code> · {appliesLabel(r)}
                            {r.programId ? '' : ' · semua prodi (global)'}
                          </div>
                        </td>
                        <td style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
                          {r.discountType === 'PERCENT' ? `${r.discountValue}%` : formatRupiah(r.discountValue)}
                          <div style={{ fontSize: 11.5, color: 'var(--text-soft)', fontWeight: 400 }}>
                            {r.isStackable ? 'bisa digabung' : 'tidak digabung'}
                          </div>
                        </td>
                        <td style={{ fontSize: 12.5 }}>{conditionLabel(r)}</td>
                        <td>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => { handleEditRule(r); setActiveModal('rule'); }}>Ubah</button>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleDeleteRule(r)}>Hapus</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {rules.length === 0 && (
                      <tr>
                        <td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-soft)' }}>
                          Belum ada aturan diskon pada paket ini.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
          </section>

          {/* ---------- Simulasi & terbitkan tagihan ---------- */}
          <section className="card">
            <div className="toolbar">
              <div>
                <h2 className="card-title">Terbitkan Tagihan Mahasiswa</h2>
                <p className="page-desc">
                  Isi data mahasiswa dan lihat simulasinya dulu di dalam modal, baru terbitkan. Tagihan yang terbit
                  langsung menjadi tagihan BRIVA di menu Tagihan & BRIVA.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => { setPreview(null); setActiveModal('bill'); }}
              >
                <IconPlus size={15} /> Terbitkan Tagihan Mahasiswa
              </button>
            </div>
          </section>
        </>
      )}

      {/* ---------- Daftar tagihan kuliah ---------- */}
      <section className="card">
        <div className="toolbar">
          <div>
            <h2 className="card-title">Daftar Tagihan Kuliah Mahasiswa</h2>
            <p className="page-desc">Klik Detail untuk melihat rincian komponen dan diskonnya, menambah potongan manual, atau melunaskan via BRIVA.</p>
          </div>
          <div className="filter-group">
            <div className="search-box">
              <IconSearch />
              <input value={billSearch} onChange={(e) => setBillSearch(e.target.value)} placeholder="Cari NIM, nama, atau nomor tagihan..." />
            </div>
            <input
              className="input"
              style={{ width: 140 }}
              value={billSemesterFilter}
              onChange={(e) => setBillSemesterFilter(e.target.value)}
              placeholder="Semester: 20261"
            />
          </div>
        </div>

        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>No. Tagihan</th>
                <th>Mahasiswa</th>
                <th>Semester</th>
                <th>Sebelum Diskon</th>
                <th>Diskon</th>
                <th>Harus Dibayar</th>
                <th>Status</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filteredBills.map((b) => (
                <tr key={b.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{b.billNumber}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>BRIVA: {b.invoiceNumber}</div>
                  </td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{b.customerName}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>
                      {b.nim} · {b.prodiName}
                    </div>
                  </td>
                  <td>
                    {b.semesterCode}
                    <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>Semester ke-{b.semesterNo}</div>
                  </td>
                  <td>{formatRupiah(b.grossAmount)}</td>
                  <td style={{ color: b.discountAmount > 0 ? 'var(--success)' : undefined }}>
                    {b.discountAmount > 0 ? `-${formatRupiah(b.discountAmount)}` : '—'}
                  </td>
                  <td style={{ fontWeight: 700 }}>{formatRupiah(b.netAmount)}</td>
                  <td>
                    <span
                      className={`badge ${
                        b.status === 'PAID' ? 'badge-success' : b.status === 'CANCELLED' ? 'badge-danger' : 'badge-warning'
                      }`}
                    >
                      {b.status === 'PAID' ? 'LUNAS' : b.status === 'CANCELLED' ? 'DIBATALKAN' : 'BELUM LUNAS'}
                    </span>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setExpandedBillId((prev) => (prev === b.id ? null : b.id))}
                    >
                      {expandedBillId === b.id ? 'Tutup Detail' : 'Detail'}
                    </button>
                  </td>
                </tr>
              ))}
              {filteredBills.length === 0 && (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', color: 'var(--text-soft)' }}>
                    Belum ada tagihan kuliah yang cocok. Tagihan dibuat lewat tombol Terbitkan Tagihan Mahasiswa di atas.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {expandedBill && (
          <div style={{ marginTop: 18, borderTop: '1px solid var(--border)', paddingTop: 16 }}>
            <div className="toolbar">
              <div>
                <h3 className="card-title">
                  Rincian {expandedBill.billNumber} — {expandedBill.customerName} ({expandedBill.nim})
                </h3>
                <p className="page-desc">
                  {expandedBill.prodiName} · Semester {expandedBill.semesterCode} (ke-{expandedBill.semesterNo})
                  {expandedBill.programName ? ` · Paket ${expandedBill.programName}` : ''}
                  {expandedBill.sksTaken ? ` · ${expandedBill.sksTaken} SKS` : ''}
                  {expandedBill.admissionPath ? ` · Jalur ${expandedBill.admissionPath}` : ''}
                  {expandedBill.gpa != null ? ` · IPK ${expandedBill.gpa}` : ''}
                </p>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {expandedBill.status === 'UNPAID' && (
                  <>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => void handlePayBill(expandedBill)}>
                      Lunaskan via BRIVA (simulasi)
                    </button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleCancelBill(expandedBill)}>
                      Batalkan Tagihan
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="table-wrap" style={{ marginBottom: 14 }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Komponen</th>
                    <th>Hitungan</th>
                    <th>Jumlah</th>
                  </tr>
                </thead>
                <tbody>
                  {expandedBill.lines.map((l, idx) => (
                    <tr key={`${l.componentCode}-${idx}`}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{l.componentName}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>
                          <code>{l.componentCode}</code> · {l.category}
                        </div>
                      </td>
                      <td style={{ fontSize: 12.5 }}>
                        {l.qty} × {formatRupiah(l.unitAmount)}
                      </td>
                      <td style={{ fontWeight: 600 }}>{formatRupiah(l.amount)}</td>
                    </tr>
                  ))}
                  <tr>
                    <td colSpan={2} style={{ fontWeight: 600 }}>Total sebelum diskon</td>
                    <td style={{ fontWeight: 600 }}>{formatRupiah(expandedBill.grossAmount)}</td>
                  </tr>
                  {expandedBill.discounts.map((d, idx) => (
                    <tr key={d.id ?? `disc-${idx}`}>
                      <td>
                        <span style={{ color: 'var(--success)' }}>Diskon: {d.ruleName}</span>
                        <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>
                          <code>{d.ruleCode}</code> · dasar {formatRupiah(d.baseAmount)}
                        </div>
                      </td>
                      <td style={{ fontSize: 12.5 }}>
                        {d.discountType === 'PERCENT' ? `${d.discountValue}%` : formatRupiah(d.discountValue)}
                      </td>
                      <td>
                        <span style={{ color: 'var(--success)', fontWeight: 600 }}>-{formatRupiah(d.amount)}</span>
                        {expandedBill.status === 'UNPAID' && d.id && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ marginLeft: 8 }}
                            onClick={() => void handleRemoveDiscount(expandedBill, d)}
                          >
                            Cabut
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  <tr>
                    <td colSpan={2} style={{ fontWeight: 700, fontSize: 15 }}>Harus dibayar</td>
                    <td style={{ fontWeight: 700, fontSize: 15 }}>{formatRupiah(expandedBill.netAmount)}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {expandedBill.status === 'UNPAID' && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setActiveModal('manualDiscount')}
              >
                Tambah Diskon Manual
              </button>
            )}
            {expandedBill.status !== 'UNPAID' && (
              <p style={{ color: 'var(--text-soft)', fontSize: 13.5 }}>
                Diskon tidak bisa diubah lagi karena tagihan ini sudah {expandedBill.status === 'PAID' ? 'lunas' : 'dibatalkan'}.
              </p>
            )}
          </div>
        )}
      </section>
      {/* ---------- Modal: Paket Prodi Baru ---------- */}
      {activeModal === 'package' && (
        <ModalShell title="Paket Biaya Prodi Baru" onClose={() => setActiveModal(null)}>
<form onSubmit={(e) => void handleSavePackage(e)} className="form-grid" style={{ marginTop: 16 }}>
            <div className="field">
              <label>Program Studi</label>
              <select
                className="select"
                value={pkgProdiChoice}
                onChange={(e) => handleProdiChoice(e.target.value)}
              >
                {knownProdiChoices.map((k) => (
                  <option key={k.code} value={k.code}>
                    {k.name} ({k.code})
                  </option>
                ))}
                <option value="CUSTOM">Prodi lain (isi manual)...</option>
              </select>
            </div>
            {pkgProdiChoice === 'CUSTOM' && (
              <>
                <div className="field">
                  <label>Kode Prodi (PDDikti)</label>
                  <input className="input" value={pkgProdiCode} onChange={(e) => setPkgProdiCode(e.target.value)} placeholder="mis. 61201" required />
                </div>
                <div className="field">
                  <label>Nama Prodi</label>
                  <input className="input" value={pkgProdiName} onChange={(e) => setPkgProdiName(e.target.value)} placeholder="mis. Manajemen" required />
                </div>
              </>
            )}
            <div className="field">
              <label>Jenjang</label>
              <select className="select" value={pkgDegree} onChange={(e) => setPkgDegree(e.target.value)}>
                <option value="S1">S1</option>
                <option value="D3">D3</option>
                <option value="S2">S2</option>
                <option value="Profesi">Profesi</option>
              </select>
            </div>
            <div className="field">
              <label>Fakultas</label>
              <input className="input" value={pkgFaculty} onChange={(e) => setPkgFaculty(e.target.value)} placeholder="Nama fakultas (boleh kosong)" />
            </div>
            <div className="field">
              <label>Nama Paket Biaya</label>
              <input className="input" value={pkgName} onChange={(e) => setPkgName(e.target.value)} placeholder="mis. TI Angkatan 2026" required />
            </div>
            <div className="field">
              <label>Angkatan (kosongkan = semua)</label>
              <input type="number" className="input" value={pkgAdmissionYear} onChange={(e) => setPkgAdmissionYear(e.target.value)} placeholder="2026" />
            </div>
            <div className="field">
              <label>Berlaku Mulai Semester</label>
              <input className="input" value={pkgValidFrom} onChange={(e) => setPkgValidFrom(e.target.value)} placeholder="20261" />
            </div>
            <div className="field">
              <label>Berlaku Sampai (kosongkan = seterusnya)</label>
              <input className="input" value={pkgValidTo} onChange={(e) => setPkgValidTo(e.target.value)} placeholder="kosongkan" />
            </div>
            <div className="field full" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setActiveModal(null)}>
                Batal
              </button>
              <button type="submit" className="btn btn-primary">Simpan Paket Prodi</button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* ---------- Modal: Tambah / Ubah Komponen ---------- */}
      {activeModal === 'component' && selectedProgram && (
        <ModalShell
          title={editingComponentId ? 'Ubah Komponen Tagihan' : 'Tambah Komponen Tagihan'}
          onClose={() => { setActiveModal(null); resetComponentForm(); }}
          wide
        >
<div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
                {COMPONENT_PRESETS.map((preset) => (
                  <button
                    key={preset.code}
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => applyPreset(preset.code, preset.name, preset.category, preset.chargeType)}
                  >
                    + {preset.label}
                  </button>
                ))}
              </div>
              <form onSubmit={(e) => void handleSaveComponent(e)} className="form-grid">
                <div className="field full">
                  <label>Nama Komponen (bebas, bisa apa saja)</label>
                  <input className="input" value={compName} onChange={(e) => setCompName(e.target.value)} placeholder="mis. Uang Pembangunan / Biaya Praktikum Lab / Biaya Ujian" required />
                </div>
                <div className="field">
                  <label>Kode Komponen</label>
                  <input className="input" value={compCode} onChange={(e) => setCompCode(e.target.value.toUpperCase())} placeholder="PEMBANGUNAN" required />
                </div>
                <div className="field">
                  <label>Kategori</label>
                  <select className="select" value={compCategory} onChange={(e) => setCompCategory(e.target.value)}>
                    {CATEGORY_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Nominal (Rp)</label>
                  <input type="number" min={0} className="input" value={compAmount} onChange={(e) => setCompAmount(e.target.value)} required />
                </div>
                <div className="field">
                  <label>Cara Menghitung</label>
                  <select className="select" value={compChargeType} onChange={(e) => setCompChargeType(e.target.value)}>
                    <option value="PER_SEMESTER">Per semester (flat)</option>
                    <option value="PER_SKS">Per SKS (nominal × jumlah SKS)</option>
                    <option value="ONE_TIME">Satu kali di awal (semester 1 saja)</option>
                  </select>
                </div>
                <div className="field">
                  <label>Sifat Tagihan</label>
                  <select className="select" value={compMandatory ? 'WAJIB' : 'OPSIONAL'} onChange={(e) => setCompMandatory(e.target.value === 'WAJIB')}>
                    <option value="WAJIB">Wajib (semua mahasiswa)</option>
                    <option value="OPSIONAL">Opsional (dicentang saat terbitkan tagihan)</option>
                  </select>
                </div>
                <div className="field">
                  <label>Mulai Semester Ke- (kosongkan = dari awal)</label>
                  <input type="number" min={1} max={14} className="input" value={compMinSemester} onChange={(e) => setCompMinSemester(e.target.value)} placeholder="mis. 3 untuk praktikum" />
                </div>
                <div className="field">
                  <label>Sampai Semester Ke- (kosongkan = seterusnya)</label>
                  <input type="number" min={1} max={14} className="input" value={compMaxSemester} onChange={(e) => setCompMaxSemester(e.target.value)} placeholder="kosongkan" />
                </div>
                <div className="field full" style={{ display: 'flex', gap: 8 }}>
                  <button type="submit" className="btn btn-primary">
                    {editingComponentId ? 'Simpan Perubahan Komponen' : 'Tambah Komponen'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => { resetComponentForm(); setActiveModal(null); }}
                  >
                    Batal
                  </button>
                </div>
              </form>
        </ModalShell>
      )}

      {/* ---------- Modal: Tambah / Ubah Aturan Diskon ---------- */}
      {activeModal === 'rule' && selectedProgram && (
        <ModalShell
          title={editingRuleId ? 'Ubah Aturan Diskon' : 'Tambah Aturan Diskon'}
          onClose={() => { setActiveModal(null); resetRuleForm(); }}
          wide
        >
<form onSubmit={(e) => void handleSaveRule(e)} className="form-grid">
                <div className="field full">
                  <label>Nama Diskon / Potongan</label>
                  <input className="input" value={ruleName} onChange={(e) => setRuleName(e.target.value)} placeholder="mis. Beasiswa Prestasi / Potongan Saudara Kandung" required />
                </div>
                <div className="field">
                  <label>Kode Diskon</label>
                  <input className="input" value={ruleCode} onChange={(e) => setRuleCode(e.target.value.toUpperCase())} placeholder="PRESTASI_IPK" required />
                </div>
                <div className="field">
                  <label>Jenis Potongan</label>
                  <select className="select" value={ruleType} onChange={(e) => setRuleType(e.target.value as 'PERCENT' | 'FIXED')}>
                    <option value="PERCENT">Persen (%)</option>
                    <option value="FIXED">Nominal tetap (Rp)</option>
                  </select>
                </div>
                <div className="field">
                  <label>Besarnya {ruleType === 'PERCENT' ? '(%)' : '(Rp)'}</label>
                  <input type="number" min={0} step="any" className="input" value={ruleValue} onChange={(e) => setRuleValue(e.target.value)} required />
                </div>
                <div className="field">
                  <label>Berlaku Untuk</label>
                  <select className="select" value={ruleAppliesType} onChange={(e) => setRuleAppliesType(e.target.value as 'ALL' | 'CATEGORY' | 'COMPONENT')}>
                    <option value="ALL">Semua biaya</option>
                    <option value="CATEGORY">Kategori tertentu (mis. hanya UKT)</option>
                    <option value="COMPONENT">Komponen tertentu</option>
                  </select>
                </div>
                {ruleAppliesType === 'CATEGORY' && (
                  <div className="field">
                    <label>Kategori yang Dipotong</label>
                    <select className="select" value={ruleAppliesValue} onChange={(e) => setRuleAppliesValue(e.target.value)}>
                      {CATEGORY_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                  </div>
                )}
                {ruleAppliesType === 'COMPONENT' && (
                  <div className="field">
                    <label>Kode Komponen yang Dipotong</label>
                    <input className="input" value={ruleAppliesValue} onChange={(e) => setRuleAppliesValue(e.target.value.toUpperCase())} placeholder="UKT / PRAKTIKUM / ..." />
                  </div>
                )}
                <div className="field">
                  <label>Syarat Dapat Diskon</label>
                  <select className="select" value={ruleConditionType} onChange={(e) => setRuleConditionType(e.target.value)}>
                    <option value="MANUAL">Manual — dipilih BAUK per mahasiswa</option>
                    <option value="GPA_MIN">Otomatis — IPK minimum</option>
                    <option value="ADMISSION_PATH">Otomatis — jalur masuk tertentu</option>
                    <option value="UKT_GROUP">Otomatis — kelompok UKT tertentu</option>
                    <option value="ADMISSION_YEAR">Otomatis — angkatan tertentu</option>
                  </select>
                </div>
                {ruleConditionType === 'GPA_MIN' && (
                  <div className="field">
                    <label>IPK Minimum</label>
                    <input type="number" step="0.01" min={0} max={4} className="input" value={ruleMinGpa} onChange={(e) => setRuleMinGpa(e.target.value)} />
                  </div>
                )}
                {ruleConditionType === 'ADMISSION_PATH' && (
                  <div className="field">
                    <label>Jalur Masuk</label>
                    <select className="select" value={ruleConditionValue} onChange={(e) => setRuleConditionValue(e.target.value)}>
                      <option value="">-- Pilih jalur --</option>
                      {ADMISSION_PATHS.filter(Boolean).map((p) => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </select>
                  </div>
                )}
                {ruleConditionType === 'UKT_GROUP' && (
                  <div className="field">
                    <label>Kelompok UKT</label>
                    <input type="number" min={1} className="input" value={ruleConditionValue} onChange={(e) => setRuleConditionValue(e.target.value)} placeholder="mis. 1" />
                  </div>
                )}
                {ruleConditionType === 'ADMISSION_YEAR' && (
                  <div className="field">
                    <label>Angkatan</label>
                    <input type="number" className="input" value={ruleConditionValue} onChange={(e) => setRuleConditionValue(e.target.value)} placeholder="2026" />
                  </div>
                )}
                <div className="field">
                  <label>Bisa Digabung Diskon Lain?</label>
                  <select className="select" value={ruleStackable ? 'YA' : 'TIDAK'} onChange={(e) => setRuleStackable(e.target.value === 'YA')}>
                    <option value="TIDAK">Tidak — hanya yang paling besar dipakai</option>
                    <option value="YA">Ya — boleh ditumpuk</option>
                  </select>
                </div>
                <div className="field full" style={{ display: 'flex', gap: 8 }}>
                  <button type="submit" className="btn btn-primary">
                    {editingRuleId ? 'Simpan Perubahan Diskon' : 'Tambah Aturan Diskon'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => { resetRuleForm(); setActiveModal(null); }}
                  >
                    Batal
                  </button>
                </div>
              </form>
        </ModalShell>
      )}

      {/* ---------- Modal: Simulasi & Terbitkan Tagihan ---------- */}
      {activeModal === 'bill' && selectedProgram && (
        <ModalShell
          title={`Simulasi & Terbitkan Tagihan: ${selectedProgram.packageName}`}
          onClose={() => setActiveModal(null)}
          wide
        >
            <form
              className="form-grid"
              onSubmit={(e) => {
                e.preventDefault();
                void handleCreateBill();
              }}
            >
              <div className="field">
                <label>NIM Mahasiswa</label>
                <input className="input" value={billNim} onChange={(e) => setBillNim(e.target.value)} placeholder="2026101001" />
              </div>
              <div className="field">
                <label>Nama Mahasiswa</label>
                <input className="input" value={billName} onChange={(e) => setBillName(e.target.value)} placeholder="Nama lengkap" />
              </div>
              <div className="field">
                <label>Kode Semester</label>
                <input className="input" value={billSemesterCode} onChange={(e) => setBillSemesterCode(e.target.value)} placeholder="20261" required />
              </div>
              <div className="field">
                <label>Semester Ke-</label>
                <input type="number" min={1} max={14} className="input" value={billSemesterNo} onChange={(e) => setBillSemesterNo(e.target.value)} required />
              </div>
              <div className="field">
                <label>Jumlah SKS Diambil</label>
                <input type="number" min={0} className="input" value={billSks} onChange={(e) => setBillSks(e.target.value)} />
              </div>
              <div className="field">
                <label>Tahun Angkatan</label>
                <input type="number" className="input" value={billAdmissionYear} onChange={(e) => setBillAdmissionYear(e.target.value)} placeholder="2026" />
              </div>
              <div className="field">
                <label>Jalur Masuk</label>
                <select className="select" value={billAdmissionPath} onChange={(e) => setBillAdmissionPath(e.target.value)}>
                  <option value="">-- Tidak diisi --</option>
                  {ADMISSION_PATHS.filter(Boolean).map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Kelompok UKT</label>
                <input type="number" min={1} className="input" value={billUktGroup} onChange={(e) => setBillUktGroup(e.target.value)} placeholder="kosongkan jika tidak ada" />
              </div>
              <div className="field">
                <label>IPK Terakhir (untuk diskon prestasi)</label>
                <input type="number" step="0.01" min={0} max={4} className="input" value={billGpa} onChange={(e) => setBillGpa(e.target.value)} placeholder="mis. 3,80" />
              </div>

              {optionalComponents.length > 0 && (
                <div className="field full">
                  <label>Komponen Opsional yang Ikut Ditagihkan</label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
                    {optionalComponents.map((c) => (
                      <label key={c.id} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13.5 }}>
                        <input
                          type="checkbox"
                          checked={selectedOptionalCodes.includes(c.code)}
                          onChange={(e) => {
                            setSelectedOptionalCodes((prev) =>
                              e.target.checked ? [...prev, c.code] : prev.filter((x) => x !== c.code),
                            );
                            setPreview(null);
                          }}
                        />
                        <span>
                          {c.name} — {formatRupiah(c.amount)}
                          {c.chargeType === 'PER_SKS' ? ' per SKS' : ''}
                          {c.minSemesterNo != null ? ` · mulai semester ke-${c.minSemesterNo}` : ''}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {manualRules.length > 0 && (
                <div className="field full">
                  <label>Diskon Manual untuk Mahasiswa Ini</label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
                    {manualRules.map((r) => (
                      <label key={r.id} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13.5 }}>
                        <input
                          type="checkbox"
                          checked={selectedManualRuleIds.includes(r.id)}
                          onChange={(e) => {
                            setSelectedManualRuleIds((prev) =>
                              e.target.checked ? [...prev, r.id] : prev.filter((x) => x !== r.id),
                            );
                            setPreview(null);
                          }}
                        />
                        <span>
                          {r.name} — {r.discountType === 'PERCENT' ? `${r.discountValue}%` : formatRupiah(r.discountValue)} ({appliesLabel(r)})
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="field full" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-secondary" onClick={() => void handlePreview()}>
                  Hitung Simulasi
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setActiveModal(null)}
                >
                  Batal
                </button>
                <button type="submit" className="btn btn-primary">
                  Terbitkan Tagihan Kuliah
                </button>
              </div>
            </form>

            {preview ? (
              <div style={{ marginTop: 18 }}>
                <h3 className="card-title" style={{ marginBottom: 10 }}>
                  Hasil Simulasi — {preview.program.packageName}
                </h3>
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Komponen Tagihan</th>
                        <th>Hitungan</th>
                        <th>Jumlah</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.lines.map((l, idx) => (
                        <tr key={`${l.componentCode}-${idx}`}>
                          <td>
                            <div style={{ fontWeight: 600 }}>{l.componentName}</div>
                            <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>
                              <code>{l.componentCode}</code>
                            </div>
                          </td>
                          <td style={{ fontSize: 12.5 }}>
                            {l.qty} × {formatRupiah(l.unitAmount)}
                          </td>
                          <td style={{ fontWeight: 600 }}>{formatRupiah(l.amount)}</td>
                        </tr>
                      ))}
                      <tr>
                        <td colSpan={2} style={{ fontWeight: 600 }}>Total sebelum diskon</td>
                        <td style={{ fontWeight: 600 }}>{formatRupiah(preview.grossAmount)}</td>
                      </tr>
                      {preview.discounts.map((d, idx) => (
                        <tr key={`disc-${idx}`}>
                          <td colSpan={2} style={{ color: 'var(--success)' }}>
                            Diskon: {d.ruleName} ({appliesLabel(d)})
                          </td>
                          <td style={{ color: 'var(--success)', fontWeight: 600 }}>-{formatRupiah(d.amount)}</td>
                        </tr>
                      ))}
                      <tr>
                        <td colSpan={2} style={{ fontWeight: 700, fontSize: 15 }}>Harus dibayar mahasiswa</td>
                        <td style={{ fontWeight: 700, fontSize: 15 }}>{formatRupiah(preview.netAmount)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                {preview.lines.length === 0 && (
                  <p style={{ color: 'var(--warning)', fontSize: 13.5 }}>
                    Belum ada komponen yang berlaku untuk semester ke-{billSemesterNo} ini. Periksa kembali komponen pada paket (semester ke-, wajib/opsional, aktif).
                  </p>
                )}
              </div>
            ) : (
              <p style={{ marginTop: 16, color: 'var(--text-soft)', fontSize: 13.5 }}>
                Klik "Hitung Simulasi" untuk melihat rincian biaya dan diskon sebelum tagihan diterbitkan. Diskon otomatis (IPK / jalur masuk / kelompok UKT) dihitung dari isian di atas.
              </p>
            )}

        </ModalShell>
      )}

      {/* ---------- Modal: Tambah Diskon Manual ke Tagihan ---------- */}
      {activeModal === 'manualDiscount' && expandedBill && (
        <ModalShell
          title="Tambah Diskon Manual ke Mahasiswa"
          onClose={() => setActiveModal(null)}
        >
          <form
            className="form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              void handleAddManualDiscount(expandedBill);
            }}
          >
            <div className="field full">
              <p className="page-desc" style={{ margin: 0 }}>
                Diskon diberikan ke <strong>{expandedBill.customerName} ({expandedBill.nim})</strong> pada tagihan{' '}
                <strong>{expandedBill.billNumber}</strong>. Saat ini harus dibayar {formatRupiah(expandedBill.netAmount)}.
              </p>
            </div>
            <div className="field full">
              <label>Aturan Diskon</label>
              <select
                className="select"
                value={manualRuleForBill[expandedBill.id] ?? ''}
                onChange={(e) =>
                  setManualRuleForBill((prev) => ({ ...prev, [expandedBill.id]: e.target.value }))
                }
                required
              >
                <option value="">-- Pilih aturan diskon --</option>
                {rules
                  .filter((r) => r.isActive)
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.discountType === 'PERCENT' ? `${r.discountValue}%` : formatRupiah(r.discountValue)}) ({appliesLabel(r)})
                    </option>
                  ))}
              </select>
            </div>
            <div className="field full" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setActiveModal(null)}>
                Batal
              </button>
              <button type="submit" className="btn btn-primary">
                Tambahkan Diskon
              </button>
            </div>
          </form>
        </ModalShell>
      )}

    </div>
  );
}
