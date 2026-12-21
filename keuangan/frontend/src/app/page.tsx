'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  IconCheckShield,
  IconClose,
  IconDashboard,
  IconLayers,
  IconMenu,
  IconPlus,
  IconPrinter,
  IconReceipt,
  IconSearch,
  IconShield,
  IconWallet,
} from './components/BaukIcons';
import TuitionSection from './components/TuitionSection';

const KEUANGAN_API = process.env.NEXT_PUBLIC_KEUANGAN_API_URL ?? 'http://localhost:4003';

type NavTab = 'overview' | 'invoices' | 'dispensations' | 'tariffs' | 'tuition' | 'honorarium' | 'payroll';
type InvoiceKind = 'PMB_FORM' | 'DAFTAR_ULANG' | 'UKT_SPP' | 'SKS' | 'WISUDA' | 'LAINNYA';

interface FeeComponent {
  id: string;
  code: string;
  name: string;
  defaultAmount: number;
}

interface Invoice {
  invoiceNumber: string;
  nim: string;
  customerName: string;
  semesterCode: string;
  invoiceKind: InvoiceKind;
  amount: number;
  paidAmount?: number;
  status: 'UNPAID' | 'PAID';
  virtualAccountNo: string | null;
  paidAtIso?: string | null;
}

interface Dispensation {
  invoiceNumber: string;
  approvedBy: string;
  reason: string;
  allowKrs: boolean;
  validUntil: string;
}

interface HonorRequest {
  id: string;
  employeeId: string;
  employeeName: string;
  semesterCode: string;
  totalAmount: number;
  status: 'PENDING' | 'PAID';
  requestedAtIso?: string;
}

interface PayrollSlip {
  id: string;
  slipNumber: string;
  employeeId: string;
  periodMonth: string;
  employeeNameSnapshot: string;
  nidnNipSnapshot: string;
  unitNameSnapshot: string | null;
  positionSummarySnapshot: string | null;
  bankNameSnapshot: string | null;
  bankAccountSnapshot: string | null;
  npwpSnapshot: string | null;
  baseSalary: number;
  structuralAllowance: number;
  functionalAllowance: number;
  serdosAllowance: number;
  familyAllowance: number;
  mealTransportAllowance: number;
  teachingHonorAmount: number;
  otherAllowance: number;
  grossAmount: number;
  bpjsHealthDeduction: number;
  bpjsEmploymentDeduction: number;
  pph21Deduction: number;
  otherDeduction: number;
  totalDeductions: number;
  netAmount: number;
  status: 'DRAFT' | 'DISETUJUI' | 'DIBAYAR';
  notes: string | null;
  generatedAtIso: string;
  approvedAtIso: string | null;
  paidAtIso: string | null;
  disbursementBatchId: string | null;
  briReferenceNo: string | null;
  disbursedAtIso: string | null;
}

interface PayrollSettings {
  autoEnabled: boolean;
  payDay: number;
  payHour: number;
  paymentMode: string;
  lastRunPeriod: string | null;
  updatedAtIso: string;
}

interface PayrollBatch {
  id: string;
  batchReference: string;
  periodMonth: string;
  paymentMode: string;
  triggerSource: 'MANUAL' | 'JADWAL';
  status: 'DIPROSES' | 'BERHASIL' | 'SEBAGIAN' | 'GAGAL';
  totalEmployees: number;
  totalAmount: number;
  notes: string | null;
  executedAtIso: string;
}

interface ClearanceResult {
  nim: string;
  semesterCode: string;
  isCleared: boolean;
  reason: string;
}

interface SsoUserProfile {
  sub: string;
  username: string;
  name: string;
  roles: string[];
}

const INVOICE_KIND_LABEL: Record<InvoiceKind, string> = {
  UKT_SPP: 'UKT / SPP Semester',
  PMB_FORM: 'Formulir PMB',
  DAFTAR_ULANG: 'Daftar Ulang Camaba',
  SKS: 'Biaya SKS / Praktikum',
  WISUDA: 'Biaya Wisuda & Ijazah',
  LAINNYA: 'Tagihan Lainnya',
};

const NAV_ITEMS: Array<{ id: NavTab; label: string; desc: string }> = [
  { id: 'overview', label: 'Ringkasan Keuangan', desc: 'Rekapitulasi tagihan, pelunasan BRIVA, dan honorarium dosen' },
  { id: 'invoices', label: 'Tagihan & BRIVA', desc: 'Daftar tagihan UKT/PMB, Virtual Account BRI, dan cetak kwitansi' },
  { id: 'dispensations', label: 'Dispensasi & Bebas UKT', desc: 'Kelola dispensasi cicilan KRS dan cek bebas keuangan mahasiswa' },
  { id: 'tariffs', label: 'Komponen Tarif', desc: 'Master tarif UKT, formulir PMB, SKS, dan wisuda' },
  { id: 'tuition', label: 'Biaya Kuliah Prodi', desc: 'Paket biaya per prodi & angkatan, komponen tagihan bebas, diskon mahasiswa, dan tagihan kuliah' },
  { id: 'honorarium', label: 'Honorarium Dosen', desc: 'Verifikasi dan pencairan pengajuan honor mengajar dari HRIS' },
  { id: 'payroll', label: 'Slip Gaji Pegawai', desc: 'Terbitkan, setujui, bayar, dan cetak slip gaji dari data gaji SIMPEG' },
];

function formatRupiah(val: number): string {
  return `Rp ${Number(val || 0).toLocaleString('id-ID')}`;
}

export default function KeuanganPortalPage() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [feeComponents, setFeeComponents] = useState<FeeComponent[]>([]);
  const [dispensations, setDispensations] = useState<Dispensation[]>([]);
  const [honors, setHonors] = useState<HonorRequest[]>([]);
  const [payrollSlips, setPayrollSlips] = useState<PayrollSlip[]>([]);
  const [payrollPeriod, setPayrollPeriod] = useState<string>(() => new Date().toISOString().slice(0, 7));
  const [selectedSlipId, setSelectedSlipId] = useState<string | null>(null);
  const [printSlipId, setPrintSlipId] = useState<string | null>(null);
  const [payrollSettings, setPayrollSettings] = useState<PayrollSettings | null>(null);
  const [payrollBatches, setPayrollBatches] = useState<PayrollBatch[]>([]);
  const [autoRunning, setAutoRunning] = useState(false);

  const [dbMode, setDbMode] = useState('memeriksa...');
  const [paymentMode, setPaymentMode] = useState('MOCK');
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  // SSO state
  const [ssoToken, setSsoToken] = useState<string | null>(null);
  const [ssoUser, setSsoUser] = useState<SsoUserProfile | null>(null);
  const [ssoModalOpen, setSsoModalOpen] = useState(false);
  const [ssoUsername, setSsoUsername] = useState('keuangan.admin');
  const [ssoPassword, setSsoPassword] = useState('kampus123');

  // Search & Filter Invoices
  const [searchQuery, setSearchQuery] = useState('');
  const [filterKind, setFilterKind] = useState<'ALL' | InvoiceKind>('ALL');
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'UNPAID' | 'PAID'>('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  // Drawer selected invoice
  const [selectedInvoiceNo, setSelectedInvoiceNo] = useState<string | null>(null);

  // Create invoice modal
  const [createInvModalOpen, setCreateInvModalOpen] = useState(false);
  const [nim, setNim] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [semesterCode, setSemesterCode] = useState('20261');
  const [invoiceKind, setInvoiceKind] = useState<InvoiceKind>('UKT_SPP');
  const [amount, setAmount] = useState('4500000');

  // Dispensation & clearance check
  const [checkNim, setCheckNim] = useState('2026101001');
  const [checkSemester, setCheckSemester] = useState('20261');
  const [clearanceResult, setClearanceResult] = useState<ClearanceResult | null>(null);
  const [dispInvoiceNo, setDispInvoiceNo] = useState('');
  const [dispReason, setDispReason] = useState('Dispensasi cicilan KRS semester aktif');
  const [dispValidUntil, setDispValidUntil] = useState('2027-01-31');

  // Fee component form
  const [feeCode, setFeeCode] = useState('');
  const [feeName, setFeeName] = useState('');
  const [feeAmount, setFeeAmount] = useState('3500000');

  // Honor filter
  const [honorFilter, setHonorFilter] = useState<'ALL' | 'PENDING' | 'PAID'>('ALL');

  function showToast(kind: 'success' | 'error', text: string) {
    setToast({ kind, text });
  }

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const handler = () => setPrintSlipId(null);
    window.addEventListener('afterprint', handler);
    return () => window.removeEventListener('afterprint', handler);
  }, []);

  function authHeaders(overrideToken?: string | null): Record<string, string> {
    const tok = overrideToken !== undefined ? overrideToken : ssoToken;
    return tok ? { Authorization: `Bearer ${tok}` } : {};
  }

  async function loadAll(overrideToken?: string | null) {
    setLoading(true);
    try {
      const headers = authHeaders(overrideToken);
      const [healthRes, invRes, feeRes, dispRes, honorRes, payrollRes, payrollSettingsRes, payrollBatchRes] = await Promise.all([
        fetch(`${KEUANGAN_API}/api/v1/health`),
        fetch(`${KEUANGAN_API}/api/v1/invoices`, { headers }),
        fetch(`${KEUANGAN_API}/api/v1/fee-components`, { headers }),
        fetch(`${KEUANGAN_API}/api/v1/dispensations`, { headers }),
        fetch(`${KEUANGAN_API}/api/v1/payrolls/honor-requests`, { headers }),
        fetch(`${KEUANGAN_API}/api/v1/payroll/slips`, { headers }),
        fetch(`${KEUANGAN_API}/api/v1/payroll/settings`, { headers }),
        fetch(`${KEUANGAN_API}/api/v1/payroll/batches`, { headers }),
      ]);

      if (healthRes.ok) {
        const h = await healthRes.json();
        setDbMode(h.databaseMode ?? 'postgresql');
        setPaymentMode(h.paymentMode ?? 'MOCK');
      }
      if (invRes.ok) {
        const invList: Invoice[] = await invRes.json();
        setInvoices(invList);
        const firstUnpaid = invList.find((i) => i.status === 'UNPAID');
        if (firstUnpaid && !dispInvoiceNo) setDispInvoiceNo(firstUnpaid.invoiceNumber);
      } else if (invRes.status === 401) {
        showToast('error', 'Login SSO Keycloak diperlukan untuk memuat data Keuangan.');
      }
      if (feeRes.ok) setFeeComponents(await feeRes.json());
      if (dispRes.ok) setDispensations(await dispRes.json());
      if (honorRes.ok) setHonors(await honorRes.json());
      if (payrollRes.ok) {
        const slips: PayrollSlip[] = await payrollRes.json();
        setPayrollSlips(slips);
        setSelectedSlipId((prev) => (prev && slips.some((s) => s.id === prev) ? prev : (slips[0]?.id ?? null)));
      }
      if (payrollSettingsRes.ok) setPayrollSettings(await payrollSettingsRes.json());
      if (payrollBatchRes.ok) setPayrollBatches(await payrollBatchRes.json());
    } catch {
      setDbMode('offline');
      showToast('error', `Gagal terhubung ke REST API Keuangan (${KEUANGAN_API}).`);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const savedTok =
      typeof window !== 'undefined' ? window.localStorage.getItem('keuangan_sso_token') : null;
    if (savedTok) {
      setSsoToken(savedTok);
      fetch(`${KEUANGAN_API}/api/v1/auth/me`, {
        headers: { Authorization: `Bearer ${savedTok}` },
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((u) => {
          if (u) {
            setSsoUser(u);
            void loadAll(savedTok);
          } else {
            window.localStorage.removeItem('keuangan_sso_token');
            setSsoToken(null);
            void loadAll(null);
          }
        })
        .catch(() => void loadAll(null));
    } else {
      void loadAll(null);
    }
  }, []);

  const selectedInvoice = useMemo(
    () => invoices.find((i) => i.invoiceNumber === selectedInvoiceNo) ?? null,
    [invoices, selectedInvoiceNo],
  );

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (filterKind !== 'ALL' && inv.invoiceKind !== filterKind) return false;
      if (filterStatus !== 'ALL' && inv.status !== filterStatus) return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.nim.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        (inv.virtualAccountNo ?? '').toLowerCase().includes(q)
      );
    });
  }, [invoices, searchQuery, filterKind, filterStatus]);

  const totalPages = Math.max(1, Math.ceil(filteredInvoices.length / pageSize));
  const paginatedInvoices = useMemo(
    () => filteredInvoices.slice((page - 1) * pageSize, page * pageSize),
    [filteredInvoices, page],
  );

  const stats = useMemo(() => {
    const totalNominal = invoices.reduce((acc, i) => acc + i.amount, 0);
    const paidInvoices = invoices.filter((i) => i.status === 'PAID');
    const paidNominal = paidInvoices.reduce((acc, i) => acc + i.amount, 0);
    const unpaidNominal = totalNominal - paidNominal;
    const collectionRate = totalNominal > 0 ? Math.round((paidNominal / totalNominal) * 100) : 0;
    const pendingHonors = honors.filter((h) => h.status === 'PENDING');
    const pendingHonorNominal = pendingHonors.reduce((acc, h) => acc + h.totalAmount, 0);

    const byKind = (Object.keys(INVOICE_KIND_LABEL) as InvoiceKind[]).map((kind) => {
      const list = invoices.filter((i) => i.invoiceKind === kind);
      return {
        kind,
        label: INVOICE_KIND_LABEL[kind],
        count: list.length,
        total: list.reduce((a, b) => a + b.amount, 0),
        paid: list.filter((i) => i.status === 'PAID').reduce((a, b) => a + b.amount, 0),
      };
    });

    return {
      totalCount: invoices.length,
      paidCount: paidInvoices.length,
      unpaidCount: invoices.length - paidInvoices.length,
      totalNominal,
      paidNominal,
      unpaidNominal,
      collectionRate,
      pendingHonorCount: pendingHonors.length,
      pendingHonorNominal,
      byKind,
    };
  }, [invoices, honors]);

  const filteredHonors = useMemo(
    () => honors.filter((h) => (honorFilter === 'ALL' ? true : h.status === honorFilter)),
    [honors, honorFilter],
  );

  async function handleSsoLogin(e: FormEvent) {
    e.preventDefault();
    const res = await fetch(`${KEUANGAN_API}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: ssoUsername, password: ssoPassword }),
    });
    const data = await res.json();
    if (res.ok) {
      setSsoToken(data.accessToken);
      setSsoUser(data.user);
      window.localStorage.setItem('keuangan_sso_token', data.accessToken);
      setSsoModalOpen(false);
      showToast('success', `Masuk sebagai ${data.user.name} (${data.user.roles.join(', ')}).`);
      await loadAll(data.accessToken);
    } else {
      showToast('error', data.message ?? 'Login SSO gagal, periksa kredensial Keycloak.');
    }
  }

  async function handleSsoLogout() {
    await fetch(`${KEUANGAN_API}/api/v1/auth/logout`, { method: 'POST' });
    window.localStorage.removeItem('keuangan_sso_token');
    setSsoToken(null);
    setSsoUser(null);
    showToast('success', 'Sesi SSO Keycloak ditutup.');
  }

  async function handleCreateInvoice(e: FormEvent) {
    e.preventDefault();
    const invoiceNumber = `INV-${semesterCode}-${String(invoices.length + 1).padStart(4, '0')}`;
    const res = await fetch(`${KEUANGAN_API}/api/v1/invoices`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({
        invoiceNumber,
        nim: nim.trim(),
        customerName: customerName.trim(),
        semesterCode,
        invoiceKind,
        amount: Number(amount),
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setCreateInvModalOpen(false);
      setNim('');
      setCustomerName('');
      setSelectedInvoiceNo(data.invoiceNumber ?? invoiceNumber);
      showToast('success', `Tagihan ${invoiceNumber} berhasil diterbitkan ke PostgreSQL.`);
      await loadAll();
    } else {
      showToast('error', data.message ?? 'Gagal menerbitkan tagihan.');
    }
  }

  async function handleGenerateBriva(invoiceNumber: string) {
    const res = await fetch(`${KEUANGAN_API}/api/v1/invoices/${invoiceNumber}/briva`, {
      method: 'POST',
      headers: authHeaders(),
    });
    const data = await res.json();
    if (res.ok) {
      showToast('success', `Virtual Account BRIVA ${data.invoice?.virtualAccountNo ?? ''} siap digunakan.`);
      await loadAll();
    } else {
      showToast('error', data.message ?? 'Gagal menerbitkan nomor BRIVA.');
    }
  }

  async function handleSimulatePay(invoiceNumber: string) {
    await fetch(`${KEUANGAN_API}/api/v1/invoices/${invoiceNumber}/briva`, {
      method: 'POST',
      headers: authHeaders(),
    });
    const res = await fetch(`${KEUANGAN_API}/api/v1/mock/pay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({
        invoiceNumber,
        idempotencyKey: `keu-ui-${invoiceNumber}-${Date.now()}`,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      showToast(
        'success',
        `Tagihan ${invoiceNumber} lunas via BRIVA ${paymentMode}${data.webhookDelivered ? ' & webhook terkirim ke SIAKAD/PMB.' : '.'}`,
      );
      await loadAll();
    } else {
      showToast('error', data.message ?? 'Simulasi pelunasan gagal.');
    }
  }

  async function handleDispensationSubmit(e: FormEvent) {
    e.preventDefault();
    if (!dispInvoiceNo) {
      showToast('error', 'Pilih nomor tagihan yang akan diberi dispensasi.');
      return;
    }
    const res = await fetch(`${KEUANGAN_API}/api/v1/dispensations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({
        invoiceNumber: dispInvoiceNo,
        approvedBy: ssoUser?.username ?? 'bauk-portal-admin',
        reason: dispReason,
        allowKrs: true,
        validUntil: dispValidUntil,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      showToast('success', `Dispensasi KRS aktif untuk tagihan ${dispInvoiceNo} s.d. ${dispValidUntil}.`);
      await loadAll();
    } else {
      showToast('error', data.message ?? 'Gagal menyimpan dispensasi.');
    }
  }

  async function handleQuickDispensation(invoiceNumber: string) {
    const res = await fetch(`${KEUANGAN_API}/api/v1/dispensations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({
        invoiceNumber,
        approvedBy: ssoUser?.username ?? 'bauk-portal-admin',
        reason: 'Dispensasi cicilan KRS semester aktif',
        allowKrs: true,
        validUntil: '2027-01-31',
      }),
    });
    if (res.ok) {
      showToast('success', `Dispensasi KRS diterbitkan untuk ${invoiceNumber}.`);
      await loadAll();
    } else {
      showToast('error', 'Gagal menerbitkan dispensasi.');
    }
  }

  async function handleCheckClearance(e: FormEvent) {
    e.preventDefault();
    const res = await fetch(
      `${KEUANGAN_API}/api/v1/invoices/check-clearance?nim=${encodeURIComponent(checkNim)}&semesterCode=${encodeURIComponent(checkSemester)}`,
      { headers: authHeaders() },
    );
    const data = await res.json();
    if (res.ok) {
      setClearanceResult(data);
    } else {
      showToast('error', data.message ?? 'Gagal memeriksa status bebas keuangan.');
    }
  }

  async function handleSaveFeeComponent(e: FormEvent) {
    e.preventDefault();
    const res = await fetch(`${KEUANGAN_API}/api/v1/fee-components`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({
        code: feeCode.trim().toUpperCase(),
        name: feeName.trim(),
        defaultAmount: Number(feeAmount),
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setFeeCode('');
      setFeeName('');
      showToast('success', `Komponen tarif ${data.code} tersimpan.`);
      await loadAll();
    } else {
      showToast('error', data.message ?? 'Gagal menyimpan komponen tarif.');
    }
  }

  async function handlePayHonor(id: string) {
    const res = await fetch(`${KEUANGAN_API}/api/v1/payrolls/honor-requests/${id}/pay`, {
      method: 'POST',
      headers: authHeaders(),
    });
    if (res.ok) {
      showToast('success', `Pengajuan honor ${id} berhasil dicairkan (PAID).`);
      await loadAll();
    } else {
      showToast('error', 'Gagal mencairkan pengajuan honorarium.');
    }
  }

  async function handleGeneratePayroll() {
    const res = await fetch(`${KEUANGAN_API}/api/v1/payroll/generate`, {
      method: 'POST',
      headers: { ...authHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ periodMonth: payrollPeriod }),
    });
    const data = await res.json();
    if (res.ok) {
      const slips: PayrollSlip[] = Array.isArray(data) ? data : [];
      setPayrollSlips(slips);
      if (slips[0]) setSelectedSlipId(slips[0].id);
      showToast('success', `Slip gaji periode ${payrollPeriod} diterbitkan (${slips.length} slip).`);
    } else {
      showToast('error', data.message || 'Gagal menerbitkan slip gaji.');
    }
  }

  async function handleUpdateSlipStatus(slip: PayrollSlip, status: PayrollSlip['status']) {
    const res = await fetch(`${KEUANGAN_API}/api/v1/payroll/slips/${slip.id}/status`, {
      method: 'PATCH',
      headers: { ...authHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    const data = await res.json();
    if (res.ok) {
      setPayrollSlips((prev) => prev.map((s) => (s.id === slip.id ? (data as PayrollSlip) : s)));
      showToast('success', `Slip ${slip.slipNumber} diperbarui menjadi ${status}.`);
    } else {
      showToast('error', data.message || 'Gagal memperbarui status slip.');
    }
  }

  async function handleDeleteSlip(slip: PayrollSlip) {
    if (!confirm(`Hapus slip gaji DRAFT ${slip.slipNumber}?`)) return;
    const res = await fetch(`${KEUANGAN_API}/api/v1/payroll/slips/${slip.id}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    const data = await res.json();
    if (res.ok) {
      setPayrollSlips((prev) => prev.filter((s) => s.id !== slip.id));
      if (selectedSlipId === slip.id) setSelectedSlipId(null);
      showToast('success', 'Slip gaji draft dihapus.');
    } else {
      showToast('error', data.message || 'Gagal menghapus slip.');
    }
  }

  function printSlip(slip: PayrollSlip) {
    setSelectedSlipId(slip.id);
    setPrintSlipId(slip.id);
    setTimeout(() => window.print(), 150);
  }

  async function handleSavePayrollSettings(partial: Partial<Pick<PayrollSettings, 'autoEnabled' | 'payDay' | 'payHour'>>) {
    const res = await fetch(`${KEUANGAN_API}/api/v1/payroll/settings`, {
      method: 'PATCH',
      headers: { ...authHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify(partial),
    });
    const data = await res.json();
    if (res.ok) {
      setPayrollSettings(data as PayrollSettings);
      showToast('success', 'Setelan pembayaran gaji otomatis disimpan.');
    } else {
      showToast('error', data.message || 'Gagal menyimpan setelan payroll otomatis.');
    }
  }

  async function handleRunAutomaticPayroll() {
    if (
      !confirm(
        `Jalankan pembayaran gaji periode ${payrollPeriod} sekarang?\n\nSemua slip yang belum dibayar akan ditransfer ke BRI dalam mode simulasi (${payrollSettings?.paymentMode ?? 'MOCK'}).`,
      )
    ) {
      return;
    }

    setAutoRunning(true);
    try {
      const res = await fetch(`${KEUANGAN_API}/api/v1/payroll/run-automatic`, {
        method: 'POST',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ periodMonth: payrollPeriod }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast('success', data.message || 'Pembayaran gaji otomatis selesai.');
        const [slipsRes, settingsRes, batchRes] = await Promise.all([
          fetch(`${KEUANGAN_API}/api/v1/payroll/slips`, { headers: authHeaders() }),
          fetch(`${KEUANGAN_API}/api/v1/payroll/settings`, { headers: authHeaders() }),
          fetch(`${KEUANGAN_API}/api/v1/payroll/batches`, { headers: authHeaders() }),
        ]);
        if (slipsRes.ok) setPayrollSlips(await slipsRes.json());
        if (settingsRes.ok) setPayrollSettings(await settingsRes.json());
        if (batchRes.ok) setPayrollBatches(await batchRes.json());
      } else {
        showToast('error', data.message || 'Gagal menjalankan pembayaran gaji otomatis.');
      }
    } finally {
      setAutoRunning(false);
    }
  }

  const currentNav = NAV_ITEMS.find((n) => n.id === activeTab)!;

  return (
    <div className="app-shell">
      <aside className={`sidebar ${printSlipId ? 'no-print' : ''} ${sidebarOpen ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-mark">BK</div>
          <div>
            <div className="brand-title">BAUK Keuangan</div>
            <div className="brand-sub">Billing, BRIVA & Honorarium</div>
          </div>
        </div>

        <div className="nav-section-label">Menu Keuangan</div>
        <nav className="nav-list">
          {NAV_ITEMS.map((item) => {
            const Icon =
              item.id === 'overview'
                ? IconDashboard
                : item.id === 'invoices'
                  ? IconReceipt
                  : item.id === 'dispensations'
                    ? IconCheckShield
                    : item.id === 'tuition'
                      ? IconLayers
                      : item.id === 'tariffs'
                        ? IconWallet
                        : IconWallet;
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
          <a className="eco-link" href="http://localhost:3103">
            <span>Portal PMB</span>
            <span>:3103</span>
          </a>
        </div>
      </aside>

      <div className={`main-area ${selectedInvoice || printSlipId ? 'no-print' : ''}`}>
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
              {dbMode === 'postgresql' ? `PostgreSQL · BRIVA ${paymentMode}` : `Mode: ${dbMode}`}
            </span>

            {ssoUser ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleSsoLogout}
                title="Klik untuk keluar dari sesi Keycloak SSO"
              >
                <IconShield size={15} />
                <span>
                  {ssoUser.name} ({ssoUser.roles[0] ?? 'KEUANGAN'}) · Keluar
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
              onClick={() => setCreateInvModalOpen(true)}
            >
              <IconPlus size={15} />
              <span>Buat Tagihan</span>
            </button>
          </div>
        </header>

        <main className="content">
          {loading && invoices.length === 0 ? (
            <div className="card">Memuat data tagihan, tarif, dispensasi, dan honorarium...</div>
          ) : null}

          {activeTab === 'overview' && (
            <>
              <section className="kpi-grid">
                <div className="kpi-card">
                  <div className="kpi-label">Total Penerimaan Lunas</div>
                  <div className="kpi-value">{formatRupiah(stats.paidNominal)}</div>
                  <div className="kpi-sub">
                    {stats.paidCount} dari {stats.totalCount} tagihan lunas ({stats.collectionRate}%)
                  </div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Piutang Belum Lunas</div>
                  <div className="kpi-value">{formatRupiah(stats.unpaidNominal)}</div>
                  <div className="kpi-sub">{stats.unpaidCount} tagihan menunggu pembayaran VA</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Dispensasi KRS Aktif</div>
                  <div className="kpi-value">{dispensations.length}</div>
                  <div className="kpi-sub">Izin perwalian & KRS semester berjalan</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Antrean Honorarium Dosen</div>
                  <div className="kpi-value">{stats.pendingHonorCount}</div>
                  <div className="kpi-sub">Nilai tunggu: {formatRupiah(stats.pendingHonorNominal)}</div>
                </div>
              </section>

              <section className="grid-2">
                <div className="card">
                  <div className="card-header">
                    <h2 className="card-title">Sebaran Tagihan per Komponen</h2>
                    <span className="badge badge-neutral">Total {formatRupiah(stats.totalNominal)}</span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    {stats.byKind.map((row) => {
                      const pct =
                        stats.totalNominal > 0
                          ? Math.round((row.total / stats.totalNominal) * 100)
                          : 0;
                      return (
                        <div key={row.kind}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                            <span style={{ fontWeight: 600 }}>
                              {row.label} ({row.count})
                            </span>
                            <span style={{ color: 'var(--text-muted)' }}>
                              {formatRupiah(row.total)} · Lunas {formatRupiah(row.paid)}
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
                    <h2 className="card-title">Tagihan Terbaru & Status VA</h2>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setActiveTab('invoices')}
                    >
                      Kelola Semua
                    </button>
                  </div>
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Tagihan</th>
                          <th>Mahasiswa / Camaba</th>
                          <th>Nominal</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {invoices.slice(0, 5).map((inv) => (
                          <tr
                            key={inv.invoiceNumber}
                            style={{ cursor: 'pointer' }}
                            onClick={() => setSelectedInvoiceNo(inv.invoiceNumber)}
                          >
                            <td>
                              <div style={{ fontWeight: 600 }}>{inv.invoiceNumber}</div>
                              <div style={{ fontSize: 11.5, color: 'var(--text-soft)' }}>
                                {inv.invoiceKind}
                              </div>
                            </td>
                            <td>
                              <div>{inv.customerName}</div>
                              <div style={{ fontSize: 11.5, color: 'var(--text-soft)' }}>{inv.nim}</div>
                            </td>
                            <td>{formatRupiah(inv.amount)}</td>
                            <td>
                              <span
                                className={`badge ${inv.status === 'PAID' ? 'badge-success' : 'badge-warning'}`}
                              >
                                {inv.status === 'PAID' ? 'LUNAS' : 'BELUM LUNAS'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>
            </>
          )}

          {activeTab === 'invoices' && (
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
                    placeholder="Cari nomor tagihan, NIM, nama, atau nomor VA..."
                  />
                </div>

                <div className="filter-group">
                  <select
                    className="select"
                    value={filterKind}
                    onChange={(e) => {
                      setFilterKind(e.target.value as 'ALL' | InvoiceKind);
                      setPage(1);
                    }}
                  >
                    <option value="ALL">Semua Jenis</option>
                    {(Object.keys(INVOICE_KIND_LABEL) as InvoiceKind[]).map((k) => (
                      <option key={k} value={k}>
                        {INVOICE_KIND_LABEL[k]}
                      </option>
                    ))}
                  </select>

                  <select
                    className="select"
                    value={filterStatus}
                    onChange={(e) => {
                      setFilterStatus(e.target.value as 'ALL' | 'UNPAID' | 'PAID');
                      setPage(1);
                    }}
                  >
                    <option value="ALL">Semua Status</option>
                    <option value="UNPAID">Belum Lunas</option>
                    <option value="PAID">Lunas</option>
                  </select>
                </div>
              </div>

              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>No. Tagihan & Semester</th>
                      <th>NIM / No. Daftar & Nama</th>
                      <th>Jenis</th>
                      <th>Nominal</th>
                      <th>No. BRIVA VA</th>
                      <th>Status</th>
                      <th>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedInvoices.map((inv) => (
                      <tr key={inv.invoiceNumber}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{inv.invoiceNumber}</div>
                          <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>
                            Semester {inv.semesterCode}
                          </div>
                        </td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{inv.customerName}</div>
                          <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>{inv.nim}</div>
                        </td>
                        <td>
                          <span className="badge badge-neutral">{inv.invoiceKind}</span>
                        </td>
                        <td style={{ fontWeight: 600 }}>{formatRupiah(inv.amount)}</td>
                        <td>
                          {inv.virtualAccountNo ? (
                            <code style={{ fontSize: 12.5 }}>{inv.virtualAccountNo}</code>
                          ) : (
                            <span style={{ color: 'var(--text-soft)', fontSize: 12.5 }}>Belum terbit</span>
                          )}
                        </td>
                        <td>
                          <span
                            className={`badge ${inv.status === 'PAID' ? 'badge-success' : 'badge-warning'}`}
                          >
                            {inv.status === 'PAID' ? 'LUNAS' : 'UNPAID'}
                          </span>
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => setSelectedInvoiceNo(inv.invoiceNumber)}
                            >
                              Detail / Kwitansi
                            </button>
                            {inv.status !== 'PAID' && (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => void handleSimulatePay(inv.invoiceNumber)}
                              >
                                Lunaskan BRIVA
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                    {paginatedInvoices.length === 0 && (
                      <tr>
                        <td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-soft)' }}>
                          Tidak ada tagihan yang sesuai filter pencarian.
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
                  Menampilkan {paginatedInvoices.length} dari {filteredInvoices.length} tagihan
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

          {activeTab === 'dispensations' && (
            <section className="grid-2">
              <div className="card">
                <div className="card-header">
                  <h2 className="card-title">Cek Status Bebas Keuangan (Gerbang KRS / Yudisium)</h2>
                </div>
                <form onSubmit={handleCheckClearance} className="form-grid" style={{ marginBottom: 14 }}>
                  <div className="field">
                    <label>NIM Mahasiswa</label>
                    <input
                      className="input"
                      required
                      value={checkNim}
                      onChange={(e) => setCheckNim(e.target.value)}
                      placeholder="2026101001"
                    />
                  </div>
                  <div className="field">
                    <label>Kode Semester</label>
                    <input
                      className="input"
                      required
                      value={checkSemester}
                      onChange={(e) => setCheckSemester(e.target.value)}
                      placeholder="20261"
                    />
                  </div>
                  <div className="field full">
                    <button type="submit" className="btn btn-primary">
                      Periksa Status Bebas Keuangan
                    </button>
                  </div>
                </form>

                {clearanceResult && (
                  <div
                    style={{
                      padding: 14,
                      borderRadius: 8,
                      background: clearanceResult.isCleared ? 'var(--success-bg)' : 'var(--warning-bg)',
                      color: clearanceResult.isCleared ? 'var(--success)' : 'var(--warning)',
                      fontSize: 13.5,
                    }}
                  >
                    <strong>
                      {clearanceResult.isCleared ? 'LOLOS GERBANG KRS / YUDISIUM' : 'TERBLOKIR'}
                    </strong>{' '}
                    — NIM <code>{clearanceResult.nim}</code> (Semester {clearanceResult.semesterCode}):{' '}
                    <strong>{clearanceResult.reason}</strong>
                  </div>
                )}

                <hr style={{ border: 0, borderTop: '1px solid var(--border)', margin: '18px 0' }} />

                <h3 className="card-title" style={{ marginBottom: 12 }}>
                  Terbitkan Dispensasi KRS Baru
                </h3>
                <form onSubmit={handleDispensationSubmit} className="form-grid">
                  <div className="field full">
                    <label>Pilih Tagihan Belum Lunas</label>
                    <select
                      className="select"
                      value={dispInvoiceNo}
                      onChange={(e) => setDispInvoiceNo(e.target.value)}
                    >
                      <option value="">-- Pilih Nomor Tagihan --</option>
                      {invoices
                        .filter((i) => i.status === 'UNPAID')
                        .map((i) => (
                          <option key={i.invoiceNumber} value={i.invoiceNumber}>
                            {i.invoiceNumber} — {i.customerName} ({i.nim}) · {formatRupiah(i.amount)}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Berlaku Sampai</label>
                    <input
                      type="date"
                      className="input"
                      required
                      value={dispValidUntil}
                      onChange={(e) => setDispValidUntil(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>Alasan / Catatan BAUK</label>
                    <input
                      className="input"
                      required
                      value={dispReason}
                      onChange={(e) => setDispReason(e.target.value)}
                    />
                  </div>
                  <div className="field full">
                    <button type="submit" className="btn btn-primary">
                      Simpan Dispensasi KRS
                    </button>
                  </div>
                </form>
              </div>

              <div className="card">
                <div className="card-header">
                  <h2 className="card-title">Daftar Dispensasi Diterbitkan</h2>
                  <span className="badge badge-info">{dispensations.length} catatan</span>
                </div>
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>No. Tagihan</th>
                        <th>Alasan</th>
                        <th>Berlaku s.d.</th>
                        <th>Disetujui Oleh</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dispensations.map((d, idx) => (
                        <tr key={`${d.invoiceNumber}-${idx}`}>
                          <td style={{ fontWeight: 600 }}>{d.invoiceNumber}</td>
                          <td>{d.reason}</td>
                          <td>{d.validUntil}</td>
                          <td>
                            <span className="badge badge-neutral">{d.approvedBy}</span>
                          </td>
                        </tr>
                      ))}
                      {dispensations.length === 0 && (
                        <tr>
                          <td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-soft)' }}>
                            Belum ada dispensasi KRS yang tercatat.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}

          {activeTab === 'tariffs' && (
            <section className="grid-2">
              <div className="card">
                <div className="card-header">
                  <h2 className="card-title">Master Komponen Tarif Kampus</h2>
                  <span className="badge badge-neutral">{feeComponents.length} item</span>
                </div>
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Kode</th>
                        <th>Nama Komponen Biaya</th>
                        <th>Tarif Standar</th>
                      </tr>
                    </thead>
                    <tbody>
                      {feeComponents.map((f) => (
                        <tr key={f.id}>
                          <td>
                            <code>{f.code}</code>
                          </td>
                          <td style={{ fontWeight: 600 }}>{f.name}</td>
                          <td>{formatRupiah(f.defaultAmount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="card">
                <div className="card-header">
                  <h2 className="card-title">Tambah / Perbarui Komponen Tarif</h2>
                </div>
                <form onSubmit={handleSaveFeeComponent} className="form-grid">
                  <div className="field">
                    <label>Kode Komponen</label>
                    <input
                      className="input"
                      required
                      value={feeCode}
                      onChange={(e) => setFeeCode(e.target.value)}
                      placeholder="UKT_KELOMPOK_4"
                    />
                  </div>
                  <div className="field">
                    <label>Nominal Standar (Rp)</label>
                    <input
                      type="number"
                      min={1000}
                      className="input"
                      required
                      value={feeAmount}
                      onChange={(e) => setFeeAmount(e.target.value)}
                    />
                  </div>
                  <div className="field full">
                    <label>Nama Komponen Tarif</label>
                    <input
                      className="input"
                      required
                      value={feeName}
                      onChange={(e) => setFeeName(e.target.value)}
                      placeholder="Uang Kuliah Tunggal Kelompok 4"
                    />
                  </div>
                  <div className="field full">
                    <button type="submit" className="btn btn-primary">
                      Simpan Komponen Tarif
                    </button>
                  </div>
                </form>
              </div>
            </section>
          )}

          {activeTab === 'honorarium' && (
            <section className="card">
              <div className="toolbar">
                <div>
                  <h2 className="card-title">Daftar Pengajuan Honorarium Mengajar (dari SIMPEG HRIS)</h2>
                  <p className="page-desc">
                    Pengajuan honor dikirim oleh SIMPEG berdasarkan realisasi pertemuan mengajar dari SIAKAD.
                  </p>
                </div>
                <div className="filter-group">
                  <select
                    className="select"
                    value={honorFilter}
                    onChange={(e) => setHonorFilter(e.target.value as 'ALL' | 'PENDING' | 'PAID')}
                  >
                    <option value="ALL">Semua Status</option>
                    <option value="PENDING">Menunggu Pencairan</option>
                    <option value="PAID">Sudah Dicairkan</option>
                  </select>
                </div>
              </div>

              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>ID Pengajuan</th>
                      <th>Nama Dosen & ID Pegawai</th>
                      <th>Semester</th>
                      <th>Nominal Honor</th>
                      <th>Status</th>
                      <th>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredHonors.map((h) => (
                      <tr key={h.id}>
                        <td>
                          <code>{h.id}</code>
                        </td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{h.employeeName}</div>
                          <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>{h.employeeId}</div>
                        </td>
                        <td>{h.semesterCode}</td>
                        <td style={{ fontWeight: 600 }}>{formatRupiah(h.totalAmount)}</td>
                        <td>
                          <span
                            className={`badge ${h.status === 'PAID' ? 'badge-success' : 'badge-warning'}`}
                          >
                            {h.status}
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className={`btn btn-sm ${h.status === 'PAID' ? 'btn-secondary' : 'btn-success'}`}
                            disabled={h.status === 'PAID'}
                            onClick={() => void handlePayHonor(h.id)}
                          >
                            {h.status === 'PAID' ? 'Sudah Cair' : 'Cairkan Honorarium'}
                          </button>
                        </td>
                      </tr>
                    ))}
                    {filteredHonors.length === 0 && (
                      <tr>
                        <td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-soft)' }}>
                          Belum ada pengajuan honorarium masuk.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}
          {activeTab === 'tuition' && (
            <TuitionSection
              apiUrl={KEUANGAN_API}
              token={ssoToken}
              onToast={showToast}
              onRefreshInvoices={() => loadAll()}
              onSimulatePayInvoice={(invoiceNumber) => handleSimulatePay(invoiceNumber)}
            />
          )}

          {activeTab === 'payroll' && (() => {
            const periodSlips = payrollSlips.filter((s) => s.periodMonth === payrollPeriod);
            const selectedSlip = payrollSlips.find((s) => s.id === selectedSlipId) ?? periodSlips[0] ?? null;
            const totalGross = periodSlips.reduce((a, s) => a + s.grossAmount, 0);
            const totalNet = periodSlips.reduce((a, s) => a + s.netAmount, 0);
            const totalDed = periodSlips.reduce((a, s) => a + s.totalDeductions, 0);
            const paidCount = periodSlips.filter((s) => s.status === 'DIBAYAR').length;
            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                <section className="kpi-grid">
                  <div className="kpi-card">
                    <div className="kpi-label">Slip Periode {payrollPeriod}</div>
                    <div className="kpi-value">{periodSlips.length}</div>
                    <div className="kpi-sub">Diterbitkan dari data gaji SIMPEG</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-label">Total Bruto</div>
                    <div className="kpi-value">{formatRupiah(totalGross)}</div>
                    <div className="kpi-sub">Pendapatan sebelum potongan</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-label">Total Potongan</div>
                    <div className="kpi-value">{formatRupiah(totalDed)}</div>
                    <div className="kpi-sub">BPJS, PPh21, dan potongan lain</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-label">Total Gaji Bersih</div>
                    <div className="kpi-value">{formatRupiah(totalNet)}</div>
                    <div className="kpi-sub">{paidCount} slip sudah dibayar</div>
                  </div>
                </section>

                <section className="card">
                  <div className="toolbar">
                    <div>
                      <h2 className="card-title">Pembayaran Gaji Otomatis ke BRI</h2>
                      <p className="page-desc">
                        Setiap bulan sistem menerbitkan slip dan mentransfer seluruh gaji pegawai ke BRI secara otomatis.
                        Pada mode simulasi, nomor referensi transfer dibuat palsu untuk uji coba.
                      </p>
                    </div>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <span className="badge badge-info">Mode {payrollSettings?.paymentMode ?? 'MOCK'}</span>
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={autoRunning}
                        onClick={() => void handleRunAutomaticPayroll()}
                      >
                        {autoRunning ? 'Memproses...' : 'Jalankan Sekarang'}
                      </button>
                    </div>
                  </div>

                  {payrollSettings && (
                    <>
                      <div className="form-grid">
                        <div className="field">
                          <label>Pembayaran Otomatis Bulanan</label>
                          <select
                            className="select"
                            value={payrollSettings.autoEnabled ? 'ON' : 'OFF'}
                            onChange={(e) =>
                              void handleSavePayrollSettings({ autoEnabled: e.target.value === 'ON' })
                            }
                          >
                            <option value="ON">Aktif</option>
                            <option value="OFF">Nonaktif</option>
                          </select>
                        </div>
                        <div className="field">
                          <label>Tanggal Pembayaran</label>
                          <select
                            className="select"
                            value={payrollSettings.payDay}
                            onChange={(e) => void handleSavePayrollSettings({ payDay: Number(e.target.value) })}
                          >
                            {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
                              <option key={d} value={d}>
                                Tanggal {d}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="field">
                          <label>Jam Pembayaran</label>
                          <select
                            className="select"
                            value={payrollSettings.payHour}
                            onChange={(e) => void handleSavePayrollSettings({ payHour: Number(e.target.value) })}
                          >
                            {Array.from({ length: 24 }, (_, h) => h).map((h) => (
                              <option key={h} value={h}>
                                {String(h).padStart(2, '0')}:00
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="field">
                          <label>Periode Terakhir Dijalankan</label>
                          <input className="input" readOnly value={payrollSettings.lastRunPeriod ?? 'Belum pernah'} />
                        </div>
                      </div>
                      <p className="page-desc" style={{ marginTop: 10 }}>
                        Jadwal aktif: setiap <strong>tanggal {payrollSettings.payDay}</strong> pukul{' '}
                        <strong>{String(payrollSettings.payHour).padStart(2, '0')}:00</strong> waktu server. Slip yang
                        sudah dibayar otomatis diberi nomor referensi BRI dan masuk riwayat batch di bawah.
                      </p>
                    </>
                  )}
                </section>

                <section className="card">
                  <div className="toolbar">
                    <div>
                      <h2 className="card-title">Terbitkan Slip Gaji Periode</h2>
                      <p className="page-desc">
                        Gaji pokok, tunjangan, dan potongan diambil otomatis dari SIMPEG. BAUK hanya menerbitkan,
                        menyetujui, membayar, dan mencetak slip.
                      </p>
                    </div>
                    <div className="filter-group" style={{ alignItems: 'flex-end' }}>
                      <div className="field" style={{ minWidth: 160 }}>
                        <label>Periode Gaji</label>
                        <input
                          className="input"
                          type="month"
                          value={payrollPeriod}
                          onChange={(e) => setPayrollPeriod(e.target.value)}
                        />
                      </div>
                      <button type="button" className="btn btn-primary" onClick={() => void handleGeneratePayroll()}>
                        Terbitkan Slip
                      </button>
                    </div>
                  </div>

                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>No. Slip</th>
                          <th>Pegawai / Dosen</th>
                          <th>Bruto</th>
                          <th>Gaji Bersih</th>
                          <th>Status</th>
                          <th>Aksi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {periodSlips.map((s) => (
                          <tr
                            key={s.id}
                            style={{ cursor: 'pointer', background: selectedSlipId === s.id ? 'var(--surface-muted)' : undefined }}
                            onClick={() => setSelectedSlipId(s.id)}
                          >
                            <td>
                              <code style={{ fontSize: 11 }}>{s.slipNumber}</code>
                              <div style={{ fontSize: 11.5, color: 'var(--text-soft)' }}>{s.periodMonth}</div>
                            </td>
                            <td>
                              <div style={{ fontWeight: 600 }}>{s.employeeNameSnapshot}</div>
                              <div style={{ fontSize: 11.5, color: 'var(--text-soft)' }}>
                                {s.nidnNipSnapshot} · {s.positionSummarySnapshot || '-'}
                              </div>
                            </td>
                            <td>{formatRupiah(s.grossAmount)}</td>
                            <td style={{ fontWeight: 700, color: 'var(--brand-700)' }}>{formatRupiah(s.netAmount)}</td>
                            <td>
                              <span className={`badge ${s.status === 'DIBAYAR' ? 'badge-success' : s.status === 'DISETUJUI' ? 'badge-warning' : 'badge-neutral'}`}>
                                {s.status}
                              </span>
                              {s.briReferenceNo && (
                                <div style={{ fontSize: 10.5, color: 'var(--text-soft)', marginTop: 3 }}>BRI: {s.briReferenceNo}</div>
                              )}
                            </td>
                            <td onClick={(e) => e.stopPropagation()}>
                              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                                <button type="button" className="btn btn-secondary btn-sm" onClick={() => printSlip(s)} title="Cetak slip">
                                  <IconPrinter size={14} />
                                </button>
                                {s.status === 'DRAFT' && (
                                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleUpdateSlipStatus(s, 'DISETUJUI')}>
                                    Setujui
                                  </button>
                                )}
                                {s.status === 'DISETUJUI' && (
                                  <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleUpdateSlipStatus(s, 'DIBAYAR')}>
                                    Bayar
                                  </button>
                                )}
                                {s.status === 'DRAFT' && (
                                  <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => void handleDeleteSlip(s)}>
                                    Hapus
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                        {periodSlips.length === 0 && (
                          <tr>
                            <td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-soft)' }}>
                              Belum ada slip untuk periode ini. Pilih periode lalu klik <strong>Terbitkan Slip</strong>.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className="card">
                  <div className="toolbar">
                    <div>
                      <h2 className="card-title">Pratinjau Slip Gaji</h2>
                      <p className="page-desc">Pilih slip pada tabel untuk melihat rincian. Tombol cetak hanya mencetak dokumen slip.</p>
                    </div>
                    {selectedSlip && (
                      <button type="button" className="btn btn-secondary btn-sm no-print" onClick={() => printSlip(selectedSlip)}>
                        <IconPrinter size={14} /> Cetak Slip
                      </button>
                    )}
                  </div>

                  {selectedSlip ? (
                    <div className="slip-document" style={{ border: '1px solid var(--line)', borderRadius: 12, padding: 20, background: '#fff' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, borderBottom: '2px solid #0f766e', paddingBottom: 12, marginBottom: 14 }}>
                        <div>
                          <div style={{ fontWeight: 800, fontSize: 18, color: '#0f766e' }}>UNIVERSITAS NUSANTARA</div>
                          <div style={{ fontSize: 12.5, color: '#475569' }}>Biro Administrasi Umum & Keuangan (BAUK)</div>
                          <div style={{ fontSize: 12, color: '#64748b' }}>Slip Gaji Pegawai / Dosen</div>
                        </div>
                        <div style={{ textAlign: 'right', fontSize: 12.5 }}>
                          <div><strong>No:</strong> {selectedSlip.slipNumber}</div>
                          <div><strong>Periode:</strong> {selectedSlip.periodMonth}</div>
                          <div>
                            <span className={`badge ${selectedSlip.status === 'DIBAYAR' ? 'badge-success' : selectedSlip.status === 'DISETUJUI' ? 'badge-warning' : 'badge-neutral'}`}>
                              {selectedSlip.status}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 13, marginBottom: 14 }}>
                        <div><span style={{ color: '#64748b' }}>Nama</span><div style={{ fontWeight: 600 }}>{selectedSlip.employeeNameSnapshot}</div></div>
                        <div><span style={{ color: '#64748b' }}>NIDN/NIP</span><div>{selectedSlip.nidnNipSnapshot}</div></div>
                        <div><span style={{ color: '#64748b' }}>Unit / Homebase</span><div>{selectedSlip.unitNameSnapshot || '-'}</div></div>
                        <div><span style={{ color: '#64748b' }}>Jabatan</span><div>{selectedSlip.positionSummarySnapshot || '-'}</div></div>
                        <div><span style={{ color: '#64748b' }}>Rekening</span><div>{selectedSlip.bankNameSnapshot || '-'} {selectedSlip.bankAccountSnapshot || ''}</div></div>
                        <div><span style={{ color: '#64748b' }}>NPWP</span><div>{selectedSlip.npwpSnapshot || '-'}</div></div>
                        <div><span style={{ color: '#64748b' }}>Referensi Transfer BRI</span><div>{selectedSlip.briReferenceNo || '-'}</div></div>
                        <div><span style={{ color: '#64748b' }}>Tanggal Transfer</span><div>{selectedSlip.disbursedAtIso ? new Date(selectedSlip.disbursedAtIso).toLocaleString('id-ID') : '-'}</div></div>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                        <div>
                          <div style={{ fontWeight: 700, marginBottom: 8, color: '#166534' }}>Pendapatan</div>
                          {[
                            ['Gaji Pokok', selectedSlip.baseSalary],
                            ['Tunjangan Struktural', selectedSlip.structuralAllowance],
                            ['Tunjangan Fungsional', selectedSlip.functionalAllowance],
                            ['Tunjangan Serdos', selectedSlip.serdosAllowance],
                            ['Tunjangan Keluarga', selectedSlip.familyAllowance],
                            ['Tunjangan Makan/Transport', selectedSlip.mealTransportAllowance],
                            ['Honor Mengajar (BKD/SKS)', selectedSlip.teachingHonorAmount],
                            ['Pendapatan Lain', selectedSlip.otherAllowance],
                          ].map(([label, val]) => (
                            <div key={String(label)} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '4px 0', borderBottom: '1px dashed #e2e8f0' }}>
                              <span>{label}</span><span>{formatRupiah(Number(val))}</span>
                            </div>
                          ))}
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, marginTop: 8 }}>
                            <span>Total Bruto</span><span>{formatRupiah(selectedSlip.grossAmount)}</span>
                          </div>
                        </div>
                        <div>
                          <div style={{ fontWeight: 700, marginBottom: 8, color: '#b91c1c' }}>Potongan</div>
                          {[
                            ['BPJS Kesehatan', selectedSlip.bpjsHealthDeduction],
                            ['BPJS Ketenagakerjaan', selectedSlip.bpjsEmploymentDeduction],
                            ['PPh21', selectedSlip.pph21Deduction],
                            ['Potongan Lain', selectedSlip.otherDeduction],
                          ].map(([label, val]) => (
                            <div key={String(label)} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '4px 0', borderBottom: '1px dashed #e2e8f0' }}>
                              <span>{label}</span><span>{formatRupiah(Number(val))}</span>
                            </div>
                          ))}
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, marginTop: 8 }}>
                            <span>Total Potongan</span><span>{formatRupiah(selectedSlip.totalDeductions)}</span>
                          </div>
                        </div>
                      </div>
                      <div style={{ marginTop: 16, padding: '12px 14px', background: '#f0fdfa', border: '1px solid #99f6e4', borderRadius: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontWeight: 700, color: '#134e4a' }}>GAJI BERSIH (TAKE HOME PAY)</span>
                        <span style={{ fontWeight: 800, fontSize: 20, color: '#0f766e' }}>{formatRupiah(selectedSlip.netAmount)}</span>
                      </div>
                      {selectedSlip.notes && <div style={{ marginTop: 10, fontSize: 12.5, color: '#64748b' }}>Catatan: {selectedSlip.notes}</div>}
                    </div>
                  ) : (
                    <p style={{ fontSize: 13.5, color: 'var(--text-soft)' }}>Belum ada slip dipilih. Terbitkan slip gaji terlebih dahulu.</p>
                  )}
                </section>

                <section className="card">
                  <div className="toolbar">
                    <div>
                      <h2 className="card-title">Riwayat Pembayaran Gaji ke BRI</h2>
                      <p className="page-desc">Batch transfer gaji yang dijalankan otomatis maupun manual, lengkap dengan total dan statusnya.</p>
                    </div>
                  </div>
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Waktu Eksekusi</th>
                          <th>Periode</th>
                          <th>Referensi Batch</th>
                          <th>Pemicu</th>
                          <th>Pegawai</th>
                          <th>Total Transfer</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {payrollBatches.map((b) => (
                          <tr key={b.id}>
                            <td>{new Date(b.executedAtIso).toLocaleString('id-ID')}</td>
                            <td>{b.periodMonth}</td>
                            <td><code style={{ fontSize: 11 }}>{b.batchReference}</code></td>
                            <td>{b.triggerSource === 'JADWAL' ? 'Otomatis' : 'Manual'}</td>
                            <td>{b.totalEmployees}</td>
                            <td style={{ fontWeight: 600 }}>{formatRupiah(b.totalAmount)}</td>
                            <td>
                              <span className={`badge ${b.status === 'BERHASIL' ? 'badge-success' : b.status === 'GAGAL' ? 'badge-danger' : 'badge-warning'}`}>
                                {b.status}
                              </span>
                              {b.notes && <div style={{ fontSize: 11, color: 'var(--text-soft)', marginTop: 3 }}>{b.notes}</div>}
                            </td>
                          </tr>
                        ))}
                        {payrollBatches.length === 0 && (
                          <tr>
                            <td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-soft)' }}>
                              Belum ada batch pembayaran gaji.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            );
          })()}
        </main>
      </div>

      {/* Slide-over Detail & Kwitansi Tagihan */}
      {selectedInvoice && (
        <div className="overlay" onClick={() => setSelectedInvoiceNo(null)}>
          <div className="drawer" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head no-print">
              <div>
                <h2 style={{ margin: 0, fontSize: 17 }}>{selectedInvoice.invoiceNumber}</h2>
                <p className="page-desc">
                  {selectedInvoice.customerName} · NIM/Daftar {selectedInvoice.nim}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm no-print"
                onClick={() => setSelectedInvoiceNo(null)}
              >
                <IconClose size={16} />
              </button>
            </div>

            <div className="drawer-body">
              <div className="receipt-box">
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: 12,
                    paddingBottom: 14,
                    marginBottom: 14,
                    borderBottom: '2px solid var(--text-main)',
                  }}
                >
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', color: 'var(--text-soft)', textTransform: 'uppercase' }}>
                      Biro Administrasi Umum & Keuangan (BAUK)
                    </div>
                    <strong style={{ fontSize: 16.5, display: 'block', marginTop: 2 }}>
                      KWITANSI PEMBAYARAN RESMI KAMPUS
                    </strong>
                    <div style={{ fontSize: 12, color: 'var(--text-soft)', marginTop: 2 }}>
                      Dicetak pada {new Date().toLocaleString('id-ID')}
                    </div>
                  </div>
                  <span
                    className={`badge ${selectedInvoice.status === 'PAID' ? 'badge-success' : 'badge-warning'}`}
                    style={{ fontSize: 12.5, padding: '5px 12px' }}
                  >
                    {selectedInvoice.status === 'PAID' ? 'LUNAS' : 'BELUM LUNAS'}
                  </span>
                </div>
                <table className="table" style={{ fontSize: 13 }}>
                  <tbody>
                    <tr>
                      <td>No. Tagihan / Kwitansi</td>
                      <td style={{ fontWeight: 700 }}>
                        <code>{selectedInvoice.invoiceNumber}</code>
                      </td>
                    </tr>
                    <tr>
                      <td>NIM / No. Pendaftaran</td>
                      <td>
                        <code>{selectedInvoice.nim}</code>
                      </td>
                    </tr>
                    <tr>
                      <td>Telah Terima Dari</td>
                      <td style={{ fontWeight: 600 }}>{selectedInvoice.customerName}</td>
                    </tr>
                    <tr>
                      <td>Untuk Pembayaran</td>
                      <td>{INVOICE_KIND_LABEL[selectedInvoice.invoiceKind] ?? selectedInvoice.invoiceKind}</td>
                    </tr>
                    <tr>
                      <td>Semester Akademik</td>
                      <td>{selectedInvoice.semesterCode}</td>
                    </tr>
                    <tr>
                      <td>No. Virtual Account BRI</td>
                      <td>
                        <code>{selectedInvoice.virtualAccountNo ?? 'Belum dibuat'}</code>
                      </td>
                    </tr>
                    <tr>
                      <td>Jumlah Pembayaran</td>
                      <td style={{ fontWeight: 800, fontSize: 16 }}>{formatRupiah(selectedInvoice.amount)}</td>
                    </tr>
                    {selectedInvoice.paidAtIso && (
                      <tr>
                        <td>Waktu Pelunasan</td>
                        <td>{new Date(selectedInvoice.paidAtIso).toLocaleString('id-ID')}</td>
                      </tr>
                    )}
                  </tbody>
                </table>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-end',
                    marginTop: 22,
                    paddingTop: 14,
                    borderTop: '1px dashed var(--border)',
                    fontSize: 12,
                    color: 'var(--text-soft)',
                  }}
                >
                  <div>
                    <div>Dokumen ini sah dan terverifikasi otomatis oleh sistem BAUK Keuangan Kampus.</div>
                    <div>Simpan kwitansi ini sebagai bukti pembayaran resmi.</div>
                  </div>
                  <div style={{ textAlign: 'right', minWidth: 160 }}>
                    <div>Bagian Keuangan (BAUK)</div>
                    <div style={{ marginTop: 28, fontWeight: 700, color: 'var(--text-main)' }}>
                      Tervalidasi Digital
                    </div>
                  </div>
                </div>
              </div>

              <div className="no-print" style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => window.print()}
                >
                  <IconPrinter size={16} />
                  <span>Cetak Kwitansi / PDF</span>
                </button>

                {selectedInvoice.status !== 'PAID' && (
                  <>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => void handleGenerateBriva(selectedInvoice.invoiceNumber)}
                    >
                      Terbitkan Nomor BRIVA
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => void handleSimulatePay(selectedInvoice.invoiceNumber)}
                    >
                      Simulasikan Pelunasan BRIVA
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => void handleQuickDispensation(selectedInvoice.invoiceNumber)}
                    >
                      Beri Dispensasi KRS
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Buat Tagihan Baru */}
      {createInvModalOpen && (
        <div className="overlay-center" onClick={() => setCreateInvModalOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="card-header">
              <h2 className="card-title">Terbitkan Tagihan Baru</h2>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setCreateInvModalOpen(false)}
              >
                <IconClose size={16} />
              </button>
            </div>
            <form onSubmit={handleCreateInvoice} className="form-grid">
              <div className="field">
                <label>NIM atau No. Daftar PMB</label>
                <input
                  className="input"
                  required
                  value={nim}
                  onChange={(e) => setNim(e.target.value)}
                  placeholder="2026101001"
                />
              </div>
              <div className="field">
                <label>Nama Mahasiswa / Camaba</label>
                <input
                  className="input"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Siti Aminah"
                />
              </div>
              <div className="field">
                <label>Jenis Tagihan</label>
                <select
                  className="select"
                  value={invoiceKind}
                  onChange={(e) => setInvoiceKind(e.target.value as InvoiceKind)}
                >
                  {(Object.keys(INVOICE_KIND_LABEL) as InvoiceKind[]).map((k) => (
                    <option key={k} value={k}>
                      {INVOICE_KIND_LABEL[k]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Semester Akademik</label>
                <input
                  className="input"
                  required
                  value={semesterCode}
                  onChange={(e) => setSemesterCode(e.target.value)}
                />
              </div>
              <div className="field full">
                <label>Nominal Tagihan (Rp)</label>
                <input
                  type="number"
                  min={1000}
                  className="input"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </div>
              <div className="field full" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setCreateInvModalOpen(false)}
                >
                  Batal
                </button>
                <button type="submit" className="btn btn-primary">
                  Simpan Tagihan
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
                  Akun uji operator BAUK: <code>keuangan.admin</code> / <code>kampus123</code>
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

      {printSlipId && (() => {
        const slip = payrollSlips.find((s) => s.id === printSlipId);
        if (!slip) return null;
        return (
          <div className="print-slip-root">
            <div className="slip-document" style={{ padding: 24, background: '#fff', color: '#0f172a', maxWidth: 900, margin: '0 auto', fontFamily: 'Arial, sans-serif' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, borderBottom: '3px solid #0f766e', paddingBottom: 12, marginBottom: 16 }}>
                <div>
                  <div style={{ fontWeight: 800, fontSize: 22, color: '#0f766e', letterSpacing: 0.5 }}>UNIVERSITAS NUSANTARA</div>
                  <div style={{ fontSize: 13, color: '#334155', fontWeight: 600 }}>Biro Administrasi Umum & Keuangan (BAUK)</div>
                  <div style={{ fontSize: 12, color: '#64748b' }}>Jl. Pendidikan No. 1, Kota Nusantara · Telp. (021) 555-0100</div>
                </div>
                <div style={{ textAlign: 'right', fontSize: 12.5 }}>
                  <div style={{ fontWeight: 800, fontSize: 16, color: '#0f766e' }}>SLIP GAJI</div>
                  <div><strong>No:</strong> {slip.slipNumber}</div>
                  <div><strong>Periode:</strong> {slip.periodMonth}</div>
                  <div><strong>Status:</strong> {slip.status}</div>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 13, marginBottom: 16 }}>
                <div><span style={{ color: '#64748b' }}>Nama Pegawai</span><div style={{ fontWeight: 700 }}>{slip.employeeNameSnapshot}</div></div>
                <div><span style={{ color: '#64748b' }}>NIDN/NIP/NIK</span><div>{slip.nidnNipSnapshot}</div></div>
                <div><span style={{ color: '#64748b' }}>Unit / Homebase</span><div>{slip.unitNameSnapshot || '-'}</div></div>
                <div><span style={{ color: '#64748b' }}>Jabatan</span><div>{slip.positionSummarySnapshot || '-'}</div></div>
                <div><span style={{ color: '#64748b' }}>Rekening Bank</span><div>{slip.bankNameSnapshot || '-'} {slip.bankAccountSnapshot || ''}</div></div>
                <div><span style={{ color: '#64748b' }}>NPWP</span><div>{slip.npwpSnapshot || '-'}</div></div>
                <div><span style={{ color: '#64748b' }}>Referensi Transfer BRI</span><div>{slip.briReferenceNo || '-'}</div></div>
                <div><span style={{ color: '#64748b' }}>Tanggal Transfer</span><div>{slip.disbursedAtIso ? new Date(slip.disbursedAtIso).toLocaleString('id-ID') : '-'}</div></div>
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr>
                    <th style={{ textAlign: 'left', padding: '8px', borderBottom: '2px solid #0f766e', color: '#166534' }}>PENDAPATAN</th>
                    <th style={{ textAlign: 'right', padding: '8px', borderBottom: '2px solid #0f766e', color: '#166534' }}>JUMLAH (Rp)</th>
                    <th style={{ textAlign: 'left', padding: '8px', borderBottom: '2px solid #0f766e', color: '#b91c1c' }}>POTONGAN</th>
                    <th style={{ textAlign: 'right', padding: '8px', borderBottom: '2px solid #0f766e', color: '#b91c1c' }}>JUMLAH (Rp)</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ['Gaji Pokok', slip.baseSalary, 'BPJS Kesehatan', slip.bpjsHealthDeduction],
                    ['Tunjangan Struktural', slip.structuralAllowance, 'BPJS Ketenagakerjaan', slip.bpjsEmploymentDeduction],
                    ['Tunjangan Fungsional', slip.functionalAllowance, 'PPh21', slip.pph21Deduction],
                    ['Tunjangan Serdos', slip.serdosAllowance, 'Potongan Lain', slip.otherDeduction],
                    ['Tunjangan Keluarga', slip.familyAllowance, '', null],
                    ['Tunjangan Makan/Transport', slip.mealTransportAllowance, '', null],
                    ['Honor Mengajar (BKD/SKS)', slip.teachingHonorAmount, '', null],
                    ['Pendapatan Lain', slip.otherAllowance, '', null],
                  ].map((row, i) => (
                    <tr key={i}>
                      <td style={{ padding: '6px 8px', borderBottom: '1px solid #e2e8f0' }}>{row[0]}</td>
                      <td style={{ padding: '6px 8px', borderBottom: '1px solid #e2e8f0', textAlign: 'right' }}>{Number(row[1]).toLocaleString('id-ID')}</td>
                      <td style={{ padding: '6px 8px', borderBottom: '1px solid #e2e8f0' }}>{row[2]}</td>
                      <td style={{ padding: '6px 8px', borderBottom: '1px solid #e2e8f0', textAlign: 'right' }}>{row[3] === null ? '' : Number(row[3]).toLocaleString('id-ID')}</td>
                    </tr>
                  ))}
                  <tr>
                    <td style={{ padding: '8px', fontWeight: 700 }}>Total Bruto</td>
                    <td style={{ padding: '8px', fontWeight: 700, textAlign: 'right' }}>{slip.grossAmount.toLocaleString('id-ID')}</td>
                    <td style={{ padding: '8px', fontWeight: 700 }}>Total Potongan</td>
                    <td style={{ padding: '8px', fontWeight: 700, textAlign: 'right' }}>{slip.totalDeductions.toLocaleString('id-ID')}</td>
                  </tr>
                </tbody>
              </table>
              <div style={{ marginTop: 14, padding: '12px 16px', background: '#f0fdfa', border: '2px solid #0f766e', borderRadius: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontWeight: 800, color: '#134e4a' }}>GAJI BERSIH (TAKE HOME PAY)</span>
                <span style={{ fontWeight: 800, fontSize: 22, color: '#0f766e' }}>Rp {slip.netAmount.toLocaleString('id-ID')}</span>
              </div>
              {slip.notes && <div style={{ marginTop: 10, fontSize: 12, color: '#475569' }}>Catatan: {slip.notes}</div>}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 40, marginTop: 40, fontSize: 12.5, textAlign: 'center' }}>
                <div>
                  <div>Penerima,</div>
                  <div style={{ height: 72 }}></div>
                  <div style={{ fontWeight: 700, textDecoration: 'underline' }}>{slip.employeeNameSnapshot}</div>
                  <div>NIDN/NIP: {slip.nidnNipSnapshot}</div>
                </div>
                <div>
                  <div>Mengetahui, Bendahara / BAUK</div>
                  <div style={{ height: 72 }}></div>
                  <div style={{ fontWeight: 700, textDecoration: 'underline' }}>__________________________</div>
                  <div>Biro Administrasi Umum & Keuangan</div>
                </div>
              </div>
              <div style={{ marginTop: 18, fontSize: 10.5, color: '#94a3b8', textAlign: 'center', borderTop: '1px dashed #cbd5e1', paddingTop: 8 }}>
                Dokumen ini diterbitkan oleh BAUK Keuangan Universitas Nusantara dari data gaji SIMPEG · Dicetak {new Date().toLocaleString('id-ID')} · Sah sebagai arsip penggajian internal.
              </div>
            </div>
          </div>
        );
      })()}

      {toast && (
        <div className={`toast ${toast.kind === 'success' ? 'toast-success' : 'toast-error'}`}>
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  );
}
