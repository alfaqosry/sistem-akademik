'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import LecturerSelect from './LecturerSelect';

const SIAKAD_API = process.env.NEXT_PUBLIC_SIAKAD_API_URL ?? 'http://localhost:4001';

type SubTab = 'kelas' | 'evaluasi' | 'setelan';
type ModalKind = 'class' | 'settings' | null;

interface SemesterOpt { code: string; name: string; isActive: boolean }
interface ProgramOpt { id: string; pddiktiCode: string; externalCode: string | null; name: string; degreeLevel: string; isActive: boolean }
interface CourseOpt { id: string; curriculumId?: string; curriculumCode: string; code: string; name: string; totalSks: number; semesterOffered?: number | null; isActive: boolean }
interface CurriculumOpt { id: string; studyProgramId: string; code: string; status: string }
interface ProgramAccess { unrestricted: boolean; programs: string[]; scopes?: string[] }
interface StudentOpt { nim: string; fullName: string; studyProgramName: string; status: string }
interface LecturerOpt { employeeId: string; fullName: string; nidnOrNip: string | null; homebaseUnitName: string | null; roles: string[] }
interface ClassRow {
  id: string; courseId?: string | null; semesterCode: string; studyProgramId: string;
  courseCode: string; courseName: string; sks: number; className?: string;
  lecturerEmployeeId: string; lecturerName?: string | null; lecturerNidn?: string | null;
  capacity: number; enrolledCount: number;
  dayOfWeek?: string | null; startTime?: string | null; endTime?: string | null; room?: string | null;
}
interface Evaluation {
  semesterCode: string; semesterName: string; ips: number; ipk: number;
  cumulativeSks: number; semestersTaken: number; outcome: string; reasons: string[]; evaluatedAtIso: string;
}
interface Settings { attendanceMinPercent: number; firstSemesterMaxSks: number; maxSksCeiling: number }

const DAYS = ['SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT', 'SABTU', 'MINGGU'];

function nullable(v: unknown): string | null {
  if (v == null || v === '') return null;
  return String(v);
}
function numOrNull(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isNaN(n) ? null : n;
}

export default function SemesterSection({
  token,
  activeRoleFamily,
  onToast,
  programAccess,
}: {
  token: string | null;
  activeRoleFamily?: string | null;
  onToast: (kind: 'success' | 'error', text: string) => void;
  programAccess?: ProgramAccess;
}) {
  const [subtab, setSubtab] = useState<SubTab>('kelas');
  const [loading, setLoading] = useState(true);
  const [semesters, setSemesters] = useState<SemesterOpt[]>([]);
  const [programs, setPrograms] = useState<ProgramOpt[]>([]);
  const [courses, setCourses] = useState<CourseOpt[]>([]);
  const [curricula, setCurricula] = useState<CurriculumOpt[]>([]);
  const [students, setStudents] = useState<StudentOpt[]>([]);
  const [lecturers, setLecturers] = useState<LecturerOpt[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [evaluations, setEvaluations] = useState<Evaluation[]>([]);

  const [filterSemester, setFilterSemester] = useState('');
  const [filterProgram, setFilterProgram] = useState('');
  const [evalNim, setEvalNim] = useState('');
  const [evalSemester, setEvalSemester] = useState('');

  const [modal, setModal] = useState<ModalKind>(null);
  const [editingClassId, setEditingClassId] = useState<string | null>(null);
  const [form, setForm] = useState<Record<string, any>>({});
  const [saving, setSaving] = useState(false);
  const [recalculating, setRecalculating] = useState(false);

  const api = useCallback(async (path: string, method = 'GET', body?: unknown) => {
    const res = await fetch(`${SIAKAD_API}/api/v1${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(token && activeRoleFamily ? { 'x-active-role-family': activeRoleFamily } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = Array.isArray(data.message) ? data.message.join(', ') : data.message ?? `HTTP ${res.status}`;
      throw new Error(msg);
    }
    return data;
  }, [token, activeRoleFamily]);

  const loadClasses = useCallback(async (semesterCode: string, programId: string) => {
    const qs = new URLSearchParams();
    if (semesterCode) qs.set('semesterCode', semesterCode);
    if (programId) qs.set('programId', programId);
    const q = qs.toString() ? `?${qs.toString()}` : '';
    const data = await api(`/academic/classes${q}`);
    setClasses(Array.isArray(data) ? data : []);
  }, [api]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [sems, progs, crs, studs, sett, lects, currs] = await Promise.all([
        api('/master/semesters'),
        api('/master/programs'),
        api('/master/courses'),
        api('/students'),
        api('/academic/settings'),
        api('/academic/lecturers').catch(() => []),
        api('/master/curricula').catch(() => []),
      ]);
      setCurricula(Array.isArray(currs) ? currs : []);
      setLecturers(Array.isArray(lects) ? lects : []);
      setSemesters(sems);
      setPrograms(progs.filter((p: ProgramOpt) => p.isActive));
      setCourses((crs as CourseOpt[]).filter((c) => c.isActive));
      setStudents(Array.isArray(studs) ? studs : []);
      setSettings(sett);
      const activeSem = (sems.find((s: SemesterOpt) => s.isActive) ?? sems[0])?.code ?? '';
      setFilterSemester((prev) => prev || activeSem);
      setEvalSemester((prev) => prev || activeSem);
      setEvalNim((prev) => prev || (Array.isArray(studs) && studs[0] ? studs[0].nim : ''));
      await loadClasses(activeSem, '');
    } catch (e) {
      onToast('error', `Gagal memuat data semester: ${e instanceof Error ? e.message : 'error'}`);
    } finally {
      setLoading(false);
    }
  }, [api, loadClasses, onToast]);

  useEffect(() => { void loadAll(); }, [loadAll]);

  useEffect(() => {
    if (filterSemester || filterProgram) {
      void loadClasses(filterSemester, filterProgram).catch((e) => {
        onToast('error', `Gagal memuat kelas: ${e instanceof Error ? e.message : 'error'}`);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterSemester, filterProgram]);

  const loadEvaluations = useCallback(async (nim: string) => {
    if (!nim) { setEvaluations([]); return; }
    try {
      const data = await api(`/academic/evaluations/${encodeURIComponent(nim)}`);
      setEvaluations(Array.isArray(data) ? data : []);
    } catch {
      setEvaluations([]);
    }
  }, [api]);

  useEffect(() => { void loadEvaluations(evalNim); }, [evalNim, loadEvaluations]);

  function set(k: string, v: any) { setForm((prev) => ({ ...prev, [k]: v })); }

  function openClass(item?: ClassRow) {
    setEditingClassId(item?.id ?? null);
    setModal('class');
    if (item) {
      setForm({
        semesterCode: item.semesterCode,
        studyProgramId: item.studyProgramId,
        courseId: item.courseId ?? '',
        courseCode: item.courseCode,
        courseName: item.courseName,
        sks: item.sks,
        className: item.className ?? '',
        lecturerExternalEmployeeId: item.lecturerEmployeeId,
        capacity: item.capacity,
        externalCode: item.id,
        dayOfWeek: item.dayOfWeek ?? '',
        startTime: item.startTime ?? '',
        endTime: item.endTime ?? '',
        room: item.room ?? '',
        notes: '',
      });
    } else {
      setForm({
        semesterCode: filterSemester || semesters.find((s) => s.isActive)?.code || '',
        studyProgramId: filterProgram || visiblePrograms[0]?.externalCode || visiblePrograms[0]?.pddiktiCode || '',
        courseId: '', courseCode: '', courseName: '', sks: 3, className: '',
        lecturerExternalEmployeeId: lecturers[0]?.employeeId ?? '', capacity: 40, externalCode: '',
        dayOfWeek: 'SENIN', startTime: '08:00', endTime: '10:30', room: '', notes: '',
      });
    }
  }

  function onProgramSelect(studyProgramId: string) {
    setForm((prev) => ({
      ...prev,
      studyProgramId,
      courseId: '',
      courseCode: '',
      courseName: '',
    }));
  }

  function onCourseSelect(courseId: string) {
    const course = courses.find((c) => c.id === courseId);
    setForm((prev) => ({
      ...prev,
      courseId,
      courseCode: course ? course.code : prev.courseCode,
      courseName: course ? course.name : prev.courseName,
      sks: course ? course.totalSks : prev.sks,
    }));
  }

  function openSettings() {
    setModal('settings');
    setEditingClassId(null);
    setForm({
      attendanceMinPercent: settings?.attendanceMinPercent ?? 75,
      firstSemesterMaxSks: settings?.firstSemesterMaxSks ?? 24,
      maxSksCeiling: settings?.maxSksCeiling ?? 24,
    });
  }

  async function handleSave(ev: FormEvent) {
    ev.preventDefault();
    setSaving(true);
    try {
      if (modal === 'class') {
        const body = {
          semesterCode: form.semesterCode,
          studyProgramId: form.studyProgramId,
          courseId: nullable(form.courseId),
          courseCode: form.courseCode,
          courseName: form.courseName,
          sks: numOrNull(form.sks),
          className: form.className,
          lecturerExternalEmployeeId: form.lecturerExternalEmployeeId,
          capacity: numOrNull(form.capacity),
          externalCode: nullable(form.externalCode),
          dayOfWeek: nullable(form.dayOfWeek),
          startTime: nullable(form.startTime),
          endTime: nullable(form.endTime),
          room: nullable(form.room),
          notes: nullable(form.notes),
        };
        if (editingClassId) await api(`/academic/classes/${encodeURIComponent(editingClassId)}`, 'PUT', body);
        else await api('/academic/classes', 'POST', body);
        onToast('success', 'Kelas disimpan. Bentrok dosen dan ruang sudah dicek sistem.');
      } else if (modal === 'settings') {
        await api('/academic/settings', 'PUT', {
          attendanceMinPercent: numOrNull(form.attendanceMinPercent),
          firstSemesterMaxSks: numOrNull(form.firstSemesterMaxSks),
          maxSksCeiling: numOrNull(form.maxSksCeiling),
        });
        setSettings({
          attendanceMinPercent: Number(form.attendanceMinPercent),
          firstSemesterMaxSks: Number(form.firstSemesterMaxSks),
          maxSksCeiling: Number(form.maxSksCeiling),
        });
        onToast('success', 'Setelan akademik disimpan.');
      }
      setModal(null);
      await loadClasses(filterSemester, filterProgram);
    } catch (e) {
      onToast('error', `Simpan gagal: ${e instanceof Error ? e.message : 'error'}`);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeactivate(item: ClassRow) {
    if (!window.confirm(`Nonaktifkan kelas ${item.courseCode} ${item.className ?? ''}?`)) return;
    try {
      await api(`/academic/classes/${encodeURIComponent(item.id)}`, 'DELETE');
      onToast('success', 'Kelas dinonaktifkan.');
      await loadClasses(filterSemester, filterProgram);
    } catch (e) {
      onToast('error', `Nonaktifkan gagal: ${e instanceof Error ? e.message : 'error'}`);
    }
  }

  async function handleRecalculate() {
    if (!evalNim || !evalSemester) return;
    setRecalculating(true);
    try {
      await api('/academic/evaluations/recalculate', 'POST', { nim: evalNim, semesterCode: evalSemester });
      onToast('success', 'Evaluasi studi dihitung ulang.');
      await loadEvaluations(evalNim);
    } catch (e) {
      onToast('error', `Hitung ulang gagal: ${e instanceof Error ? e.message : 'error'}`);
    } finally {
      setRecalculating(false);
    }
  }

  const lecturerNameOf = (c: ClassRow) =>
    c.lecturerName ?? lecturers.find((l) => l.employeeId === c.lecturerEmployeeId)?.fullName ?? c.lecturerEmployeeId;

  // Akses jadwal per prodi mengikuti jabatan Kaprodi/Sekretaris Prodi di SIMPEG.
  const accessUnrestricted = programAccess?.unrestricted ?? true;
  const accessPrograms = programAccess?.programs ?? [];
  const programKeyOf = (p: ProgramOpt) => p.externalCode ?? p.pddiktiCode;
  const visiblePrograms = accessUnrestricted
    ? programs
    : programs.filter((p) => accessPrograms.includes(programKeyOf(p)));
  const canManageProgramKey = (key?: string | null) =>
    accessUnrestricted || (!!key && accessPrograms.includes(key));
  const visibleClasses = accessUnrestricted
    ? classes
    : classes.filter((c) => accessPrograms.includes(c.studyProgramId));

  const curriculumOfCourse = (courseId: string) => {
    const course = courses.find((c) => c.id === courseId);
    return course?.curriculumId ? curricula.find((cu) => cu.id === course.curriculumId) ?? null : null;
  };
  /** MK untuk dropdown jadwal: dari struktur kurikulum prodi terpilih (utamakan yang AKTIF). */
  const coursesForProgram = (programKey?: string | null) => {
    if (!programKey) return courses;
    const program = programs.find((p) => programKeyOf(p) === programKey);
    const ofProgram = courses.filter((c) => {
      if (!c.curriculumId) return true;
      const cu = curricula.find((x) => x.id === c.curriculumId);
      return !cu || cu.studyProgramId === program?.id;
    });
    const activeCurriculumIds = new Set(
      curricula
        .filter((cu) => cu.studyProgramId === program?.id && cu.status === 'AKTIF')
        .map((cu) => cu.id),
    );
    if (activeCurriculumIds.size > 0) {
      const activeOnly = ofProgram.filter((c) => !c.curriculumId || activeCurriculumIds.has(c.curriculumId));
      if (activeOnly.length > 0) return activeOnly;
    }
    return ofProgram;
  };
  const outcomeBadge = (outcome: string) =>
    outcome === 'BAIK' ? 'badge-success' : outcome === 'PERLU_PERHATIAN' ? 'badge-warning' : 'badge-danger';

  const totalCapacity = useMemo(() => classes.reduce((a, c) => a + c.capacity, 0), [classes]);
  const totalEnrolled = useMemo(() => classes.reduce((a, c) => a + c.enrolledCount, 0), [classes]);

  return (
    <div>
      <div className="kpi-grid">
        <div className="kpi-card"><div className="kpi-label">Kelas Ditawarkan</div><div className="kpi-value">{classes.length}</div><div className="kpi-sub">Sesuai filter semester dan prodi</div></div>
        <div className="kpi-card"><div className="kpi-label">Kuota Kursi</div><div className="kpi-value">{totalCapacity}</div><div className="kpi-sub">{totalEnrolled} kursi terisi KRS</div></div>
        <div className="kpi-card"><div className="kpi-label">Batas Kehadiran Ujian</div><div className="kpi-value">{settings?.attendanceMinPercent ?? 75}%</div><div className="kpi-sub">Diatur BAAK di Setelan Akademik</div></div>
        <div className="kpi-card"><div className="kpi-label">Semester Aktif</div><div className="kpi-value">{semesters.find((s) => s.isActive)?.code ?? '-'}</div><div className="kpi-sub">{semesters.find((s) => s.isActive)?.name ?? 'Belum ada semester aktif'}</div></div>
      </div>

      <div className="filter-group" style={{ marginBottom: 18 }}>
        {([
          { id: 'kelas', label: 'Penawaran Kelas & Jadwal' },
          { id: 'evaluasi', label: 'Evaluasi Studi' },
          { id: 'setelan', label: 'Setelan Akademik' },
        ] as Array<{ id: SubTab; label: string }>).map((t) => (
          <button key={t.id} type="button" className={`btn btn-sm ${subtab === t.id ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setSubtab(t.id)}>{t.label}</button>
        ))}
      </div>

      {loading ? (
        <div className="card">Memuat data semester…</div>
      ) : subtab === 'kelas' ? (
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Penawaran Kelas dan Jadwal</h2>
            {accessUnrestricted || accessPrograms.length > 0 ? (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => openClass()}>Kelas Baru</button>
            ) : null}
          </div>
          <div className="filter-group" style={{ marginBottom: 14 }}>
            <select className="select" value={filterSemester} onChange={(e) => setFilterSemester(e.target.value)} aria-label="Filter semester">
              <option value="">Semua semester</option>
              {semesters.map((s) => <option key={s.code} value={s.code}>{s.code} - {s.name}</option>)}
            </select>
            <select className="select" value={filterProgram} onChange={(e) => setFilterProgram(e.target.value)} aria-label="Filter program studi">
              <option value="">Semua program studi</option>
              {visiblePrograms.map((p) => <option key={p.id} value={p.externalCode ?? p.pddiktiCode}>{p.pddiktiCode} - {p.name}</option>)}
            </select>
          </div>
          {!accessUnrestricted && (
            <p style={{ fontSize: 13.5, color: 'var(--text-muted)', marginTop: 0 }}>
              Anda masuk dengan jabatan {programAccess?.scopes?.length ? programAccess.scopes.join('; ') : 'tanpa jabatan Kaprodi/Sekretaris Prodi'} (dari SIMPEG).
              Jadwal hanya dapat diisi untuk prodi yang Anda kelola.
            </p>
          )}
          <p style={{ fontSize: 13.5, color: 'var(--text-muted)', marginTop: 0 }}>
            Mata kuliah pada kelas baru diambil dari struktur kurikulum prodi tersebut. Kelas baru otomatis dicek: dosen pengampu harus aktif di SIMPEG, jadwal dosen dan ruang tidak boleh bentrok, dan kelas yang sama tidak boleh ditawarkan dua kali di semester dan prodi yang sama.
          </p>
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Mata Kuliah</th><th>Kelas</th><th>Semester</th><th>Jadwal</th><th>Ruang</th><th>Dosen Pengampu</th><th>Kuota</th><th>Aksi</th></tr></thead>
            <tbody>
              {visibleClasses.map((c) => (
                <tr key={c.id}>
                  <td><code>{c.courseCode}</code> - {c.courseName}<div style={{ fontSize: 12, color: 'var(--text-soft)' }}>{c.sks} SKS</div></td>
                  <td>{c.className ?? '-'}</td>
                  <td>{c.semesterCode}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{c.dayOfWeek ?? '-'} {c.startTime ?? ''}{c.endTime ? `-${c.endTime}` : ''}</td>
                  <td>{c.room ?? '-'}</td>
                  <td>{lecturerNameOf(c)}{(c.lecturerNidn ?? lecturers.find((l) => l.employeeId === c.lecturerEmployeeId)?.nidnOrNip) ? <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>NIDN {c.lecturerNidn ?? lecturers.find((l) => l.employeeId === c.lecturerEmployeeId)?.nidnOrNip}</div> : null}</td>
                  <td>{c.enrolledCount} / {c.capacity}</td>
                  <td style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {canManageProgramKey(c.studyProgramId) ? <>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => openClass(c)}>Ubah</button>
                      <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => void handleDeactivate(c)}>Nonaktifkan</button>
                    </> : '-'}
                  </td>
                </tr>
              ))}
              {visibleClasses.length === 0 && <tr><td colSpan={8}>Belum ada kelas pada filter ini. Klik Kelas Baru.</td></tr>}
            </tbody>
          </table></div>
        </div>
      ) : subtab === 'evaluasi' ? (
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Evaluasi Hasil Studi (Peringatan Dini)</h2>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <select className="select" value={evalNim} onChange={(e) => setEvalNim(e.target.value)} aria-label="Pilih mahasiswa">
                {students.map((s) => <option key={s.nim} value={s.nim}>{s.nim} - {s.fullName}</option>)}
              </select>
              <select className="select" value={evalSemester} onChange={(e) => setEvalSemester(e.target.value)} aria-label="Pilih semester evaluasi">
                {semesters.map((s) => <option key={s.code} value={s.code}>{s.code} - {s.name}</option>)}
              </select>
              <button type="button" className="btn btn-primary btn-sm" disabled={recalculating} onClick={() => void handleRecalculate()}>
                {recalculating ? 'Menghitung…' : 'Hitung Ulang Evaluasi'}
              </button>
            </div>
          </div>
          <p style={{ fontSize: 13.5, color: 'var(--text-muted)', marginTop: 0 }}>
            Hasil evaluasi adalah peringatan dini untuk PA dan BAAK, bukan keputusan DO otomatis. Status Terancam DO berarti perlu pendampingan dan keputusan resmi BAAK.
          </p>
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Semester</th><th>IPS / IPK</th><th>SKS Kumulatif</th><th>Semester Ditempuh</th><th>Hasil Evaluasi</th><th>Alasan</th></tr></thead>
            <tbody>
              {evaluations.map((e) => (
                <tr key={e.semesterCode}>
                  <td><code>{e.semesterCode}</code><div style={{ fontSize: 12, color: 'var(--text-soft)' }}>{e.semesterName}</div></td>
                  <td>{e.ips.toFixed(2)} / {e.ipk.toFixed(2)}</td>
                  <td>{e.cumulativeSks} SKS</td>
                  <td>{e.semestersTaken}</td>
                  <td><span className={`badge ${outcomeBadge(e.outcome)}`}>{e.outcome.replace(/_/g, ' ')}</span></td>
                  <td style={{ fontSize: 13 }}>{e.reasons.join('; ')}</td>
                </tr>
              ))}
              {evaluations.length === 0 && <tr><td colSpan={6}>Belum ada evaluasi untuk mahasiswa ini. Klik Hitung Ulang Evaluasi (nilai dari KHS yang sudah diinput akan dipakai).</td></tr>}
            </tbody>
          </table></div>
        </div>
      ) : (
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Setelan Akademik</h2>
            <button type="button" className="btn btn-primary btn-sm" onClick={openSettings}>Ubah Setelan</button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 14 }}>
            <div>Batas kehadiran minimal layak ujian: <strong>{settings?.attendanceMinPercent ?? 75}%</strong></div>
            <div>Batas SKS semester pertama: <strong>{settings?.firstSemesterMaxSks ?? 24} SKS</strong></div>
            <div>Plafon batas SKS per semester: <strong>{settings?.maxSksCeiling ?? 24} SKS</strong></div>
            <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>Masa KRS, revisi KRS, input nilai, dan batas kunci nilai diatur per semester di menu Kurikulum &amp; Data Induk, tab Institusi &amp; Kalender.</div>
          </div>
        </div>
      )}

      {modal && (
        <div className="overlay-center" onClick={() => setModal(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ width: 'min(720px, 100%)' }}>
            <div className="card-header">
              <h2 className="card-title">{modal === 'class' ? (editingClassId ? 'Ubah Kelas' : 'Kelas Baru') : 'Ubah Setelan Akademik'}</h2>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModal(null)}>Tutup</button>
            </div>
            <form onSubmit={handleSave}>
              <div className="form-grid">
                {modal === 'class' ? (<>
                  <div className="field"><label>Semester</label>
                    <select className="select" value={form.semesterCode ?? ''} onChange={(e) => set('semesterCode', e.target.value)} required>
                      {semesters.map((s) => <option key={s.code} value={s.code}>{s.code} - {s.name}</option>)}
                    </select></div>
                  <div className="field"><label>Program studi</label>
                    <select className="select" value={form.studyProgramId ?? ''} onChange={(e) => onProgramSelect(e.target.value)} required>
                      {visiblePrograms.map((p) => <option key={p.id} value={p.externalCode ?? p.pddiktiCode}>{p.pddiktiCode} - {p.name} ({p.degreeLevel})</option>)}
                    </select></div>
                  <div className="field full"><label>Mata kuliah dari struktur kurikulum prodi (opsional, kode/nama/SKS terisi otomatis)</label>
                    <select className="select" value={form.courseId ?? ''} onChange={(e) => onCourseSelect(e.target.value)}>
                      <option value="">Isi manual di bawah</option>
                      {form.courseId && !coursesForProgram(form.studyProgramId).some((c) => c.id === form.courseId)
                        ? <option value={form.courseId}>{form.courseCode} - {form.courseName} (dari kurikulum lain)</option>
                        : null}
                      {coursesForProgram(form.studyProgramId).map((c) => {
                        const cu = curriculumOfCourse(c.id);
                        return (
                          <option key={c.id} value={c.id}>
                            {c.curriculumCode}: {c.code} - {c.name} ({c.totalSks} SKS{c.semesterOffered ? `, semester ${c.semesterOffered}` : ''}{cu && cu.status !== 'AKTIF' ? `, kurikulum ${cu.status}` : ''})
                          </option>
                        );
                      })}
                    </select></div>
                  <div className="field"><label>Kode mata kuliah</label><input className="input" value={form.courseCode ?? ''} onChange={(e) => set('courseCode', e.target.value)} required /></div>
                  <div className="field"><label>Nama kelas (mis. TI-A)</label><input className="input" value={form.className ?? ''} onChange={(e) => set('className', e.target.value)} required /></div>
                  <div className="field full"><label>Nama mata kuliah</label><input className="input" value={form.courseName ?? ''} onChange={(e) => set('courseName', e.target.value)} required /></div>
                  <div className="field"><label>SKS</label><input className="input" type="number" min={1} value={form.sks ?? 3} onChange={(e) => set('sks', e.target.value)} required /></div>
                  <div className="field"><label>Kapasitas</label><input className="input" type="number" min={1} value={form.capacity ?? 40} onChange={(e) => set('capacity', e.target.value)} required /></div>
                  <div className="field"><label>Dosen pengampu (dari SIMPEG)</label>
                    <LecturerSelect
                      lecturers={lecturers}
                      value={form.lecturerExternalEmployeeId ?? ''}
                      onChange={(v) => set('lecturerExternalEmployeeId', v)}
                      required
                      emptyNote="Belum ada dosen aktif di SIMPEG. Tambahkan pegawai DOSEN di SIMPEG dulu."
                    />
                  </div>
                  <div className="field"><label>Kode kelas eksternal (kosongkan = otomatis)</label><input className="input" value={form.externalCode ?? ''} onChange={(e) => set('externalCode', e.target.value)} placeholder="mis. cls-if201-a" /></div>
                  <div className="field"><label>Hari</label>
                    <select className="select" value={form.dayOfWeek ?? ''} onChange={(e) => set('dayOfWeek', e.target.value)}>
                      <option value="">Tanpa jadwal</option>
                      {DAYS.map((d) => <option key={d} value={d}>{d}</option>)}
                    </select></div>
                  <div className="field"><label>Jam mulai</label><input className="input" type="time" value={form.startTime ?? ''} onChange={(e) => set('startTime', e.target.value)} /></div>
                  <div className="field"><label>Jam selesai</label><input className="input" type="time" value={form.endTime ?? ''} onChange={(e) => set('endTime', e.target.value)} /></div>
                  <div className="field"><label>Ruang</label><input className="input" value={form.room ?? ''} onChange={(e) => set('room', e.target.value)} /></div>
                  <div className="field full"><label>Catatan</label><input className="input" value={form.notes ?? ''} onChange={(e) => set('notes', e.target.value)} /></div>
                </>) : (<>
                  <div className="field"><label>Batas kehadiran minimal layak ujian (%)</label><input className="input" type="number" step="0.5" min={0} max={100} value={form.attendanceMinPercent ?? 75} onChange={(e) => set('attendanceMinPercent', e.target.value)} required /></div>
                  <div className="field"><label>Batas SKS semester pertama</label><input className="input" type="number" min={1} max={30} value={form.firstSemesterMaxSks ?? 24} onChange={(e) => set('firstSemesterMaxSks', e.target.value)} required /></div>
                  <div className="field"><label>Plafon batas SKS per semester</label><input className="input" type="number" min={1} max={30} value={form.maxSksCeiling ?? 24} onChange={(e) => set('maxSksCeiling', e.target.value)} required /></div>
                  <div className="field full" style={{ fontSize: 13, color: 'var(--text-muted)' }}>Batas SKS semester berikutnya tetap mengikuti IPS (maksimal sesuai plafon). Masa KRS dan revisi diatur per semester di Data Induk.</div>
                </>)}
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 20 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>Batal</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Menyimpan…' : 'Simpan'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
