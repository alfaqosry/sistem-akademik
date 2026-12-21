'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import LecturerSelect from './LecturerSelect';

const SIAKAD_API = process.env.NEXT_PUBLIC_SIAKAD_API_URL ?? 'http://localhost:4001';

type SubTab = 'institusi' | 'kurikulum' | 'struktur' | 'mata-kuliah' | 'obe' | 'skala-nilai' | 'mahasiswa';

interface ProgramAccess {
  unrestricted: boolean;
  programs: string[];
  scopes?: string[];
}
type ModalKind =
  | 'faculty' | 'program' | 'academicYear' | 'semester'
  | 'curriculum' | 'course' | 'cpl' | 'cpmk' | 'prerequisite' | 'equivalence'
  | 'gradeScale' | 'student';

interface Faculty { id: string; code: string; name: string; deanExternalEmployeeId: string | null; description: string | null; isActive: boolean }
interface Program { id: string; pddiktiCode: string; externalCode: string | null; name: string; degreeLevel: string; facultyId: string | null; facultyName: string | null; headExternalEmployeeId: string | null; accreditationStatus: string | null; accreditationExpiryDate: string | null; maxStudySemesters: number; isActive: boolean }
interface AcademicYear { id: string; label: string; startYear: number; notes: string | null; isActive: boolean }
interface SemesterFull { code: string; name: string; type: string; academicYearId: string | null; academicYearLabel: string | null; krsStartAtIso: string | null; krsEndAtIso: string | null; krsRevisionEndAtIso?: string | null; gradeLockAtIso: string | null; lectureStartDate: string | null; lectureEndDate: string | null; midtermStartDate: string | null; finalExamStartDate: string | null; gradeInputStartAtIso: string | null; gradeInputEndAtIso: string | null; isActive: boolean }
interface Curriculum { id: string; studyProgramId: string; studyProgramName: string; code: string; name: string; effectiveFromSemesterCode: string | null; effectiveAdmissionYear: number | null; status: string; description: string | null; totalSks: number; courseCount: number }
interface Course { id: string; curriculumId: string; curriculumCode: string; code: string; name: string; theorySks: number; practicumSks: number; fieldSks: number; totalSks: number; semesterOffered: number | null; courseType: string; language: string; description: string | null; isActive: boolean }
interface Cpl { id: string; curriculumId: string; category: string; code: string; description: string; isActive: boolean }
interface Cpmk { id: string; courseId: string; courseCode: string; cplId: string; cplCode: string; code: string; description: string; weightPercent: number | null }
interface Prerequisite { id: string; courseId: string; courseCode: string; prerequisiteCourseId: string; prerequisiteCode: string; prerequisiteName: string; minGradePoint: number; note: string | null }
interface Equivalence { id: string; fromCourseId: string; fromCode: string; fromName: string; toCourseId: string; toCode: string; toName: string; equivalencePercent: number; notes: string | null }
interface GradeBand { id?: string; letterGrade: string; minScore: number; maxScore: number; gradePoint: number; isPassing: boolean }
interface GradeScale { id: string; name: string; isDefault: boolean; isActive: boolean; allowIncomplete: boolean; allowRetake: boolean; effectiveFrom: string | null; description: string | null; bands: GradeBand[] }
interface StudentLight { nim: string; fullName: string; studyProgramName: string; admissionPath: string; status: string }
interface LecturerOpt { employeeId: string; fullName: string; nidnOrNip: string | null; homebaseUnitName: string | null; roles: string[] }

const SUBTABS: Array<{ id: SubTab; label: string }> = [
  { id: 'institusi', label: 'Fakultas, Prodi & Kalender' },
  { id: 'kurikulum', label: 'Kurikulum' },
  { id: 'struktur', label: 'Struktur Kurikulum' },
  { id: 'mata-kuliah', label: 'Mata Kuliah & Prasyarat' },
  { id: 'obe', label: 'CPL-CPMK & Ekuivalensi' },
  { id: 'skala-nilai', label: 'Skala Nilai' },
  { id: 'mahasiswa', label: 'Biodata Mahasiswa' },
];

const CPL_CATEGORIES = ['SIKAP', 'PENGETAHUAN', 'KETERAMPILAN_UMUM', 'KETERAMPILAN_KHUSUS'];

function nullable(v: unknown): string | null {
  if (v == null || v === '') return null;
  return String(v);
}
function numOrNull(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isNaN(n) ? null : n;
}
function numOr0(v: unknown): number {
  const n = Number(v ?? 0);
  return Number.isNaN(n) ? 0 : n;
}
function localInputValue(iso: string | null | undefined): string {
  if (!iso) return '';
  return iso.slice(0, 16);
}
function dateValue(iso: string | null | undefined): string {
  if (!iso) return '';
  return iso.slice(0, 10);
}

export default function MasterDataSection({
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
  const [subtab, setSubtab] = useState<SubTab>('institusi');
  const [loading, setLoading] = useState(true);
  const [faculties, setFaculties] = useState<Faculty[]>([]);
  const [programs, setPrograms] = useState<Program[]>([]);
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [semesters, setSemesters] = useState<SemesterFull[]>([]);
  const [curricula, setCurricula] = useState<Curriculum[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [cpls, setCpls] = useState<Cpl[]>([]);
  const [cpms, setCpms] = useState<Cpmk[]>([]);
  const [prerequisites, setPrerequisites] = useState<Prerequisite[]>([]);
  const [equivalences, setEquivalences] = useState<Equivalence[]>([]);
  const [gradeScales, setGradeScales] = useState<GradeScale[]>([]);
  const [students, setStudents] = useState<StudentLight[]>([]);
  const [lecturers, setLecturers] = useState<LecturerOpt[]>([]);
  const [selectedCurriculumId, setSelectedCurriculumId] = useState<string>('');

  const [modal, setModal] = useState<ModalKind | null>(null);
  const [modalId, setModalId] = useState<string | null>(null);
  const [form, setForm] = useState<Record<string, any>>({});
  const [saving, setSaving] = useState(false);

  const headers = useCallback((): Record<string, string> => {
    return {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(token && activeRoleFamily ? { 'x-active-role-family': activeRoleFamily } : {}),
    };
  }, [token]);

  const api = useCallback(async (path: string, method = 'GET', body?: unknown) => {
    const res = await fetch(`${SIAKAD_API}/api/v1${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers() },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = Array.isArray(data.message) ? data.message.join(', ') : data.message ?? `HTTP ${res.status}`;
      throw new Error(msg);
    }
    return data;
  }, [headers]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [fac, prog, years, sems, currs, crs, cplList, cpmkList, preList, eqList, scales, studs, lects] =
        await Promise.all([
          api('/master/faculties'),
          api('/master/programs'),
          api('/master/academic-years'),
          api('/master/semesters'),
          api('/master/curricula'),
          api('/master/courses'),
          api('/master/cpls'),
          api('/master/cpms'),
          api('/master/prerequisites'),
          api('/master/equivalences'),
          api('/master/grade-scales'),
          api('/students'),
          api('/academic/lecturers').catch(() => []),
        ]);
      setFaculties(fac);
      setPrograms(prog);
      setAcademicYears(years);
      setSemesters(sems);
      setCurricula(currs);
      setCourses(crs);
      setCpls(cplList);
      setCpms(cpmkList);
      setPrerequisites(preList);
      setEquivalences(eqList);
      setGradeScales(scales);
      setStudents(Array.isArray(studs) ? studs : []);
      setLecturers(Array.isArray(lects) ? lects : []);
      setSelectedCurriculumId((prev) => {
        if (prev && currs.some((c: Curriculum) => c.id === prev)) return prev;
        const active = currs.find((c: Curriculum) => c.status === 'AKTIF');
        return (active ?? currs[0])?.id ?? '';
      });
    } catch (e) {
      onToast('error', `Gagal memuat Data Induk: ${e instanceof Error ? e.message : 'error'}`);
    } finally {
      setLoading(false);
    }
  }, [api, onToast]);

  useEffect(() => { void loadAll(); }, [loadAll]);

  const selectedCurriculum = useMemo(
    () => curricula.find((c) => c.id === selectedCurriculumId) ?? null,
    [curricula, selectedCurriculumId],
  );
  const coursesOfSelected = useMemo(
    () => courses.filter((c) => c.curriculumId === selectedCurriculumId),
    [courses, selectedCurriculumId],
  );
  const cplsOfSelected = useMemo(
    () => cpls.filter((c) => c.curriculumId === selectedCurriculumId),
    [cpls, selectedCurriculumId],
  );
  const prerequisitesOfSelected = useMemo(() => {
    const ids = new Set(coursesOfSelected.map((c) => c.id));
    return prerequisites.filter((p) => ids.has(p.courseId));
  }, [prerequisites, coursesOfSelected]);

  // Akses per prodi mengikuti jabatan Kaprodi/Sekretaris Prodi di SIMPEG.
  const accessUnrestricted = programAccess?.unrestricted ?? true;
  const accessPrograms = programAccess?.programs ?? [];
  const programKeyOfId = (programId?: string | null) => {
    const p = programs.find((x) => x.id === programId);
    return p ? p.externalCode ?? p.pddiktiCode : null;
  };
  const canManageProgramId = (programId?: string | null) =>
    accessUnrestricted || (!!programId && accessPrograms.includes(programKeyOfId(programId) ?? ''));
  const canManageCurriculum = (c?: Curriculum | null) => !!c && canManageProgramId(c.studyProgramId);
  const visibleCurricula = accessUnrestricted
    ? curricula
    : curricula.filter((c) => canManageProgramId(c.studyProgramId));
  const selectedCanManage = canManageCurriculum(selectedCurriculum);
  const canManageAnyProgram = accessUnrestricted || accessPrograms.length > 0;

  const fmtSks = (n: number) => (Math.round(n * 10) / 10).toString().replace('.', ',');
  const structureGroups = useMemo(() => {
    const map = new Map<string, { semester: number | null; items: Course[]; totalSks: number }>();
    for (const c of coursesOfSelected) {
      const key = c.semesterOffered == null ? 'belum' : String(c.semesterOffered);
      const group = map.get(key) ?? { semester: c.semesterOffered, items: [], totalSks: 0 };
      group.items.push(c);
      if (c.isActive) group.totalSks += Number(c.totalSks ?? 0);
      map.set(key, group);
    }
    return Array.from(map.values()).sort((a, b) => (a.semester ?? 999) - (b.semester ?? 999));
  }, [coursesOfSelected]);
  const structureTotals = useMemo(
    () => ({
      count: coursesOfSelected.filter((c) => c.isActive).length,
      sks: coursesOfSelected.filter((c) => c.isActive).reduce((a, c) => a + Number(c.totalSks ?? 0), 0),
    }),
    [coursesOfSelected],
  );

  function set(k: string, v: any) {
    setForm((prev) => ({ ...prev, [k]: v }));
  }

  const lecturerNameOf = (employeeId: string | null | undefined) =>
    employeeId ? lecturers.find((l) => l.employeeId === employeeId)?.fullName ?? employeeId : '-';
  function lecturerField(field: string, label: string, emptyLabel: string) {
    const value = (form[field] as string | null | undefined) ?? '';
    return (
      <div className="field"><label>{label} (dari SIMPEG)</label>
        <LecturerSelect
          lecturers={lecturers}
          value={value}
          onChange={(v) => set(field, v)}
          placeholder={`${emptyLabel} — cari nama atau NIDN…`}
          allowEmpty
          emptyNote="Belum ada dosen aktif di SIMPEG."
        />
      </div>
    );
  }

  function openModal(kind: ModalKind, id: string | null, initial: Record<string, any>) {
    setModal(kind);
    setModalId(id);
    setForm(initial);
  }

  // ---- Openers ------------------------------------------------------------
  function openFaculty(item?: Faculty) {
    openModal('faculty', item?.id ?? null, item ? { ...item } : { code: '', name: '', deanExternalEmployeeId: '', description: '', isActive: true });
  }
  function openProgram(item?: Program) {
    openModal('program', item?.id ?? null, item ? { ...item, accreditationExpiryDate: dateValue(item.accreditationExpiryDate) } : {
      pddiktiCode: '', externalCode: '', name: '', degreeLevel: 'S1', facultyId: faculties[0]?.id ?? '',
      headExternalEmployeeId: '', accreditationStatus: '', accreditationExpiryDate: '',
      maxStudySemesters: 14, isActive: true,
    });
  }
  function openAcademicYear(item?: AcademicYear) {
    openModal('academicYear', item?.id ?? null, item ? { ...item } : { label: '', startYear: new Date().getFullYear(), notes: '', isActive: false });
  }
  function openSemester(item?: SemesterFull) {
    openModal('semester', item?.code ?? null, item ? {
      ...item,
      krsStartAtIso: localInputValue(item.krsStartAtIso), krsEndAtIso: localInputValue(item.krsEndAtIso), krsRevisionEndAtIso: localInputValue(item.krsRevisionEndAtIso),
      gradeLockAtIso: localInputValue(item.gradeLockAtIso),
      gradeInputStartAtIso: localInputValue(item.gradeInputStartAtIso), gradeInputEndAtIso: localInputValue(item.gradeInputEndAtIso),
      lectureStartDate: dateValue(item.lectureStartDate), lectureEndDate: dateValue(item.lectureEndDate),
      midtermStartDate: dateValue(item.midtermStartDate), finalExamStartDate: dateValue(item.finalExamStartDate),
    } : {
      code: '', name: '', type: 'GANJIL', academicYearId: academicYears.find((y) => y.isActive)?.id ?? '',
      krsStartAtIso: '', krsEndAtIso: '', krsRevisionEndAtIso: '', gradeLockAtIso: '',
      lectureStartDate: '', lectureEndDate: '', midtermStartDate: '', finalExamStartDate: '',
      gradeInputStartAtIso: '', gradeInputEndAtIso: '', isActive: false,
    });
  }
  function openCurriculum(item?: Curriculum) {
    const defaultProgram = programs.find((p) => canManageProgramId(p.id)) ?? programs[0];
    openModal('curriculum', item?.id ?? null, item ? { ...item } : {
      studyProgramId: defaultProgram?.id ?? '', code: '', name: '',
      effectiveFromSemesterCode: '', effectiveAdmissionYear: '', status: 'DRAFT', description: '',
    });
  }
  function openCourse(item?: Course, presetSemester?: number) {
    openModal('course', item?.id ?? null, item ? { ...item } : {
      curriculumId: selectedCurriculumId || curricula[0]?.id || '', code: '', name: '',
      theorySks: 3, practicumSks: 0, fieldSks: 0, semesterOffered: presetSemester ?? '',
      courseType: 'WAJIB', language: 'INDONESIA', description: '', isActive: true,
    });
  }
  function openCpl(item?: Cpl) {
    openModal('cpl', item?.id ?? null, item ? { ...item } : {
      curriculumId: selectedCurriculumId || curricula[0]?.id || '', category: 'PENGETAHUAN',
      code: '', description: '', isActive: true,
    });
  }
  function openCpmk(item?: Cpmk) {
    openModal('cpmk', item?.id ?? null, item ? { ...item } : {
      courseId: coursesOfSelected[0]?.id ?? '', cplId: cplsOfSelected[0]?.id ?? '',
      code: '', description: '', weightPercent: '',
    });
  }
  function openPrerequisite() {
    openModal('prerequisite', null, {
      courseId: coursesOfSelected[1]?.id ?? coursesOfSelected[0]?.id ?? '',
      prerequisiteCourseId: coursesOfSelected[0]?.id ?? '', minGradePoint: 0, note: '',
    });
  }
  function openEquivalence() {
    openModal('equivalence', null, {
      fromCourseId: courses[0]?.id ?? '', toCourseId: courses[1]?.id ?? '',
      equivalencePercent: 100, notes: '',
    });
  }
  function openGradeScale(item?: GradeScale) {
    openModal('gradeScale', item?.id ?? null, item ? {
      ...item, effectiveFrom: dateValue(item.effectiveFrom),
      bands: item.bands.map((b) => ({ ...b })),
    } : {
      name: '', isDefault: false, isActive: true, allowIncomplete: true, allowRetake: true,
      effectiveFrom: '', description: '',
      bands: [
        { letterGrade: 'A', minScore: 85, maxScore: 100, gradePoint: 4, isPassing: true },
        { letterGrade: 'E', minScore: 0, maxScore: 84.99, gradePoint: 0, isPassing: false },
      ],
    });
  }
  async function openStudent(nim: string) {
    try {
      const detail = await api(`/master/students/${encodeURIComponent(nim)}/biodata`);
      openModal('student', nim, {
        ...detail,
        dateOfBirth: dateValue(detail.dateOfBirth),
        curriculumId: detail.curriculumId ?? '', uktGroup: detail.uktGroup ?? '',
        highSchoolGraduationYear: detail.highSchoolGraduationYear ?? '',
        nisn: detail.nisn ?? '', gender: detail.gender ?? '',
        placeOfBirth: detail.placeOfBirth ?? '', religion: detail.religion ?? '',
        address: detail.address ?? '', phone: detail.phone ?? '',
        highSchoolOrigin: detail.highSchoolOrigin ?? '',
        advisorExternalEmployeeId: detail.advisorExternalEmployeeId ?? '',
      });
    } catch (e) {
      onToast('error', `Gagal membuka biodata: ${e instanceof Error ? e.message : 'error'}`);
    }
  }

  // ---- Save ---------------------------------------------------------------
  async function handleSave(ev: FormEvent) {
    ev.preventDefault();
    if (!modal) return;
    setSaving(true);
    try {
      if (modal === 'faculty') {
        const body = { code: form.code, name: form.name, deanExternalEmployeeId: nullable(form.deanExternalEmployeeId), description: nullable(form.description), isActive: Boolean(form.isActive) };
        if (modalId) await api(`/master/faculties/${modalId}`, 'PUT', body);
        else await api('/master/faculties', 'POST', body);
        onToast('success', 'Fakultas disimpan.');
      } else if (modal === 'program') {
        const body = {
          pddiktiCode: form.pddiktiCode, externalCode: nullable(form.externalCode), name: form.name,
          degreeLevel: form.degreeLevel, facultyId: nullable(form.facultyId),
          headExternalEmployeeId: nullable(form.headExternalEmployeeId),
          accreditationStatus: nullable(form.accreditationStatus),
          accreditationExpiryDate: nullable(form.accreditationExpiryDate),
          maxStudySemesters: numOrNull(form.maxStudySemesters) ?? 14, isActive: Boolean(form.isActive),
        };
        if (modalId) await api(`/master/programs/${modalId}`, 'PUT', body);
        else await api('/master/programs', 'POST', body);
        onToast('success', 'Program studi disimpan.');
      } else if (modal === 'academicYear') {
        const body = { label: form.label, startYear: numOrNull(form.startYear), notes: nullable(form.notes), isActive: Boolean(form.isActive) };
        if (modalId) await api(`/master/academic-years/${modalId}`, 'PUT', body);
        else await api('/master/academic-years', 'POST', body);
        onToast('success', 'Tahun akademik disimpan.');
      } else if (modal === 'semester') {
        const body = {
          code: form.code, name: form.name, type: form.type,
          academicYearId: nullable(form.academicYearId),
          krsStartAtIso: nullable(form.krsStartAtIso), krsEndAtIso: nullable(form.krsEndAtIso), krsRevisionEndAtIso: nullable(form.krsRevisionEndAtIso),
          gradeLockAtIso: nullable(form.gradeLockAtIso),
          lectureStartDate: nullable(form.lectureStartDate), lectureEndDate: nullable(form.lectureEndDate),
          midtermStartDate: nullable(form.midtermStartDate), finalExamStartDate: nullable(form.finalExamStartDate),
          gradeInputStartAtIso: nullable(form.gradeInputStartAtIso), gradeInputEndAtIso: nullable(form.gradeInputEndAtIso),
          isActive: Boolean(form.isActive),
        };
        if (modalId) await api(`/master/semesters/${encodeURIComponent(modalId)}`, 'PUT', body);
        else await api('/master/semesters', 'POST', body);
        onToast('success', 'Semester disimpan.');
      } else if (modal === 'curriculum') {
        const body = {
          studyProgramId: form.studyProgramId, code: form.code, name: form.name,
          effectiveFromSemesterCode: nullable(form.effectiveFromSemesterCode),
          effectiveAdmissionYear: numOrNull(form.effectiveAdmissionYear),
          status: form.status ?? 'DRAFT', description: nullable(form.description),
        };
        if (modalId) await api(`/master/curricula/${modalId}`, 'PUT', body);
        else await api('/master/curricula', 'POST', body);
        onToast('success', 'Kurikulum disimpan.');
      } else if (modal === 'course') {
        const body = {
          curriculumId: form.curriculumId, code: form.code, name: form.name,
          theorySks: numOr0(form.theorySks), practicumSks: numOr0(form.practicumSks), fieldSks: numOr0(form.fieldSks),
          semesterOffered: numOrNull(form.semesterOffered), courseType: form.courseType ?? 'WAJIB',
          language: form.language ?? 'INDONESIA', description: nullable(form.description), isActive: Boolean(form.isActive),
        };
        if (modalId) await api(`/master/courses/${modalId}`, 'PUT', body);
        else await api('/master/courses', 'POST', body);
        onToast('success', 'Mata kuliah disimpan.');
      } else if (modal === 'cpl') {
        const body = {
          curriculumId: form.curriculumId, category: form.category, code: form.code,
          description: form.description, isActive: Boolean(form.isActive),
        };
        if (modalId) await api(`/master/cpls/${modalId}`, 'PUT', body);
        else await api('/master/cpls', 'POST', body);
        onToast('success', 'CPL disimpan.');
      } else if (modal === 'cpmk') {
        const body = {
          courseId: form.courseId, cplId: form.cplId, code: form.code,
          description: form.description, weightPercent: numOrNull(form.weightPercent),
        };
        if (modalId) await api(`/master/cpms/${modalId}`, 'PUT', body);
        else await api('/master/cpms', 'POST', body);
        onToast('success', 'CPMK disimpan.');
      } else if (modal === 'prerequisite') {
        await api('/master/prerequisites', 'POST', {
          courseId: form.courseId, prerequisiteCourseId: form.prerequisiteCourseId,
          minGradePoint: numOr0(form.minGradePoint), note: nullable(form.note),
        });
        onToast('success', 'Prasyarat disimpan.');
      } else if (modal === 'equivalence') {
        await api('/master/equivalences', 'POST', {
          fromCourseId: form.fromCourseId, toCourseId: form.toCourseId,
          equivalencePercent: numOrNull(form.equivalencePercent) ?? 100, notes: nullable(form.notes),
        });
        onToast('success', 'Ekuivalensi disimpan.');
      } else if (modal === 'gradeScale') {
        const bands = (form.bands ?? [])
          .filter((b: any) => String(b.letterGrade ?? '').trim() !== '')
          .map((b: any) => ({
            letterGrade: String(b.letterGrade).toUpperCase(),
            minScore: numOr0(b.minScore), maxScore: numOr0(b.maxScore),
            gradePoint: numOr0(b.gradePoint), isPassing: Boolean(b.isPassing),
          }));
        const body = {
          name: form.name, isDefault: Boolean(form.isDefault), isActive: Boolean(form.isActive),
          allowIncomplete: Boolean(form.allowIncomplete), allowRetake: Boolean(form.allowRetake),
          effectiveFrom: nullable(form.effectiveFrom), description: nullable(form.description), bands,
        };
        if (modalId) await api(`/master/grade-scales/${modalId}`, 'PUT', body);
        else await api('/master/grade-scales', 'POST', body);
        onToast('success', 'Skala nilai disimpan.');
      } else if (modal === 'student') {
        await api(`/master/students/${encodeURIComponent(modalId ?? form.nim)}/biodata`, 'PUT', {
          fullName: form.fullName, nik: nullable(form.nik), nisn: nullable(form.nisn),
          motherMaidenName: nullable(form.motherMaidenName), email: nullable(form.email),
          placeOfBirth: nullable(form.placeOfBirth), dateOfBirth: nullable(form.dateOfBirth),
          gender: nullable(form.gender), religion: nullable(form.religion),
          address: nullable(form.address), phone: nullable(form.phone),
          highSchoolOrigin: nullable(form.highSchoolOrigin),
          highSchoolGraduationYear: numOrNull(form.highSchoolGraduationYear),
          uktGroup: numOrNull(form.uktGroup), isKipKuliah: Boolean(form.isKipKuliah),
          advisorExternalEmployeeId: nullable(form.advisorExternalEmployeeId),
          curriculumId: nullable(form.curriculumId),
        });
        onToast('success', 'Biodata mahasiswa disimpan.');
      }
      setModal(null);
      await loadAll();
    } catch (e) {
      onToast('error', `Simpan gagal: ${e instanceof Error ? e.message : 'error'}`);
    } finally {
      setSaving(false);
    }
  }

  async function runDanger(label: string, action: () => Promise<unknown>, successText: string) {
    if (!window.confirm(`${label} Continue?`)) return;
    try {
      await action();
      onToast('success', successText);
      await loadAll();
    } catch (e) {
      onToast('error', `${label} gagal: ${e instanceof Error ? e.message : 'error'}`);
    }
  }

  function updateBand(index: number, key: string, value: any) {
    setForm((prev) => {
      const bands = [...(prev.bands ?? [])];
      bands[index] = { ...bands[index], [key]: value };
      return { ...prev, bands };
    });
  }

  const modalTitles: Record<ModalKind, string> = {
    faculty: modalId ? 'Ubah Fakultas' : 'Fakultas Baru',
    program: modalId ? 'Ubah Program Studi' : 'Program Studi Baru',
    academicYear: modalId ? 'Ubah Tahun Akademik' : 'Tahun Akademik Baru',
    semester: modalId ? 'Ubah Semester' : 'Semester Baru',
    curriculum: modalId ? 'Ubah Kurikulum' : 'Kurikulum Baru',
    course: modalId ? 'Ubah Mata Kuliah' : 'Mata Kuliah Baru',
    cpl: modalId ? 'Ubah CPL' : 'CPL Baru',
    cpmk: modalId ? 'Ubah CPMK' : 'CPMK Baru',
    prerequisite: 'Prasyarat Baru',
    equivalence: 'Ekuivalensi Baru',
    gradeScale: modalId ? 'Ubah Skala Nilai' : 'Skala Nilai Baru',
    student: 'Lengkapi / Ubah Biodata Mahasiswa',
  };

  const missingHint = (() => {
    if (modal !== 'student') return 0;
    const req = [form.nik, form.nisn, form.motherMaidenName, form.placeOfBirth, form.dateOfBirth, form.gender, form.address];
    return req.filter((v) => !v).length;
  })();

  return (
    <div>
      <div className="kpi-grid">
        <div className="kpi-card"><div className="kpi-label">Fakultas</div><div className="kpi-value">{faculties.filter((f) => f.isActive).length}</div><div className="kpi-sub">Master institusi BAAK</div></div>
        <div className="kpi-card"><div className="kpi-label">Program Studi Aktif</div><div className="kpi-value">{programs.filter((p) => p.isActive).length}</div><div className="kpi-sub">Dengan kode PDDikti</div></div>
        <div className="kpi-card"><div className="kpi-label">Kurikulum Aktif</div><div className="kpi-value">{curricula.filter((c) => c.status === 'AKTIF').length}</div><div className="kpi-sub">Versi per prodi dan angkatan</div></div>
        <div className="kpi-card"><div className="kpi-label">Mata Kuliah Terdata</div><div className="kpi-value">{courses.filter((c) => c.isActive).length}</div><div className="kpi-sub">Di semua kurikulum</div></div>
      </div>

      <div className="filter-group" style={{ marginBottom: 18 }}>
        {SUBTABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`btn btn-sm ${subtab === t.id ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setSubtab(t.id)}
          >
            {t.label}
          </button>
        ))}
        <select
          className="select"
          value={selectedCurriculumId}
          onChange={(e) => setSelectedCurriculumId(e.target.value)}
          aria-label="Pilih kurikulum"
          title="Kurikulum yang sedang dilihat"
        >
          <option value="">Pilih kurikulum…</option>
          {visibleCurricula.map((c) => (
            <option key={c.id} value={c.id}>{c.code} - {c.name} ({c.studyProgramName})</option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="card">Memuat data induk…</div>
      ) : subtab === 'institusi' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Fakultas</h2>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => openFaculty()}>Fakultas Baru</button>
            </div>
            <div className="table-wrap"><table className="table">
              <thead><tr><th>Kode</th><th>Nama</th><th>Dekan</th><th>Status</th><th>Aksi</th></tr></thead>
              <tbody>
                {faculties.map((f) => (
                  <tr key={f.id}><td><code>{f.code}</code></td><td>{f.name}</td><td>{lecturerNameOf(f.deanExternalEmployeeId)}</td>
                    <td>{f.isActive ? <span className="badge badge-success">Aktif</span> : <span className="badge badge-neutral">Nonaktif</span>}</td>
                    <td style={{ display: 'flex', gap: 6 }}>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => openFaculty(f)}>Ubah</button>
                      <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => void runDanger(`Nonaktifkan fakultas ${f.name}?`, () => api(`/master/faculties/${f.id}`, 'DELETE'), 'Fakultas dinonaktifkan.')}>Nonaktifkan</button>
                    </td></tr>
                ))}
                {faculties.length === 0 && <tr><td colSpan={5}>Belum ada fakultas.</td></tr>}
              </tbody>
            </table></div>
          </div>

          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Program Studi</h2>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => openProgram()}>Program Studi Baru</button>
            </div>
            <div className="table-wrap"><table className="table">
              <thead><tr><th>Kode PDDikti</th><th>Nama Prodi</th><th>Jenjang</th><th>Fakultas</th><th>Akreditasi</th><th>Maks. Smt</th><th>Status</th><th>Aksi</th></tr></thead>
              <tbody>
                {programs.map((p) => (
                  <tr key={p.id}><td><code>{p.pddiktiCode}</code></td><td>{p.name}</td><td>{p.degreeLevel}</td><td>{p.facultyName ?? '-'}</td>
                    <td>{p.accreditationStatus ?? '-'}{p.accreditationExpiryDate ? ` s.d. ${p.accreditationExpiryDate}` : ''}</td>
                    <td>{p.maxStudySemesters}</td>
                    <td>{p.isActive ? <span className="badge badge-success">Aktif</span> : <span className="badge badge-neutral">Nonaktif</span>}</td>
                    <td style={{ display: 'flex', gap: 6 }}>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => openProgram(p)}>Ubah</button>
                      <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => void runDanger(`Nonaktifkan prodi ${p.name}?`, () => api(`/master/programs/${p.id}`, 'DELETE'), 'Program studi dinonaktifkan.')}>Nonaktifkan</button>
                    </td></tr>
                ))}
                {programs.length === 0 && <tr><td colSpan={8}>Belum ada program studi.</td></tr>}
              </tbody>
            </table></div>
          </div>

          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Tahun Akademik & Semester</h2>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => openAcademicYear()}>Tahun Akademik Baru</button>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => openSemester()}>Semester Baru</button>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
              {academicYears.map((y) => (
                <span key={y.id} className={`badge ${y.isActive ? 'badge-success' : 'badge-neutral'}`}>
                  {y.label}{y.isActive ? ' (aktif)' : ''}
                  <button type="button" className="btn btn-secondary btn-sm" style={{ marginLeft: 8 }} onClick={() => openAcademicYear(y)}>Ubah</button>
                </span>
              ))}
              {academicYears.length === 0 && <span className="badge badge-neutral">Belum ada tahun akademik</span>}
            </div>
            <div className="table-wrap"><table className="table">
              <thead><tr><th>Kode</th><th>Semester</th><th>Jenis</th><th>Tahun</th><th>Masa KRS</th><th>Status</th><th>Aksi</th></tr></thead>
              <tbody>
                {semesters.map((s) => (
                  <tr key={s.code}><td><code>{s.code}</code></td><td>{s.name}</td><td>{s.type}</td><td>{s.academicYearLabel ?? '-'}</td>
                    <td>{s.krsStartAtIso ? `${dateValue(s.krsStartAtIso)} s.d. ${dateValue(s.krsEndAtIso)}` : '-'}</td>
                    <td>{s.isActive ? <span className="badge badge-success">Aktif</span> : <span className="badge badge-neutral">Nonaktif</span>}</td>
                    <td><button type="button" className="btn btn-secondary btn-sm" onClick={() => openSemester(s)}>Ubah</button></td></tr>
                ))}
                {semesters.length === 0 && <tr><td colSpan={7}>Belum ada semester.</td></tr>}
              </tbody>
            </table></div>
          </div>
        </div>
      ) : subtab === 'kurikulum' ? (
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Kurikulum KKNI/OBE per Prodi{selectedCurriculum ? ` - Terpilih: ${selectedCurriculum.code}` : ''}</h2>
            {canManageAnyProgram ? <button type="button" className="btn btn-primary btn-sm" onClick={() => openCurriculum()}>Kurikulum Baru</button> : null}
          </div>
          {!accessUnrestricted && (
            <p style={{ fontSize: 13.5, color: 'var(--text-muted)', marginTop: 0 }}>
              Anda masuk dengan jabatan {programAccess?.scopes?.length ? programAccess.scopes.join('; ') : 'tanpa jabatan Kaprodi/Sekretaris Prodi'} (dari SIMPEG).
              Struktur kurikulum hanya dapat diubah Kaprodi atau Sekretaris Prodi prodinya masing-masing.
            </p>
          )}
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Kode</th><th>Nama Kurikulum</th><th>Prodi</th><th>Berlaku Mulai</th><th>Total SKS</th><th>Jumlah MK</th><th>Status</th><th>Aksi</th></tr></thead>
            <tbody>
              {visibleCurricula.map((c) => (
                <tr key={c.id} style={c.id === selectedCurriculumId ? { background: 'var(--primary-soft)' } : undefined}>
                  <td><code>{c.code}</code></td><td>{c.name}</td><td>{c.studyProgramName}</td>
                  <td>{c.effectiveFromSemesterCode ?? '-'}{c.effectiveAdmissionYear ? ` (angkatan ${c.effectiveAdmissionYear})` : ''}</td>
                  <td>{c.totalSks} SKS</td><td>{c.courseCount} MK</td>
                  <td><span className={`badge ${c.status === 'AKTIF' ? 'badge-success' : c.status === 'DRAFT' ? 'badge-warning' : 'badge-neutral'}`}>{c.status}</span></td>
                  <td style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelectedCurriculumId(c.id)}>Lihat</button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setSelectedCurriculumId(c.id); setSubtab('struktur'); }}>Struktur</button>
                    {canManageCurriculum(c) ? <>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => openCurriculum(c)}>Ubah</button>
                      <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => void runDanger(`Arsipkan kurikulum ${c.code}?`, () => api(`/master/curricula/${c.id}`, 'DELETE'), 'Kurikulum diarsipkan.')}>Arsipkan</button>
                    </> : null}
                  </td>
                </tr>
              ))}
              {visibleCurricula.length === 0 && <tr><td colSpan={8}>{accessUnrestricted ? 'Belum ada kurikulum.' : 'Tidak ada kurikulum pada prodi yang Anda kelola.'}</td></tr>}
            </tbody>
          </table></div>
        </div>
      ) : subtab === 'struktur' ? (
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">
              Struktur Kurikulum{selectedCurriculum ? ` ${selectedCurriculum.code} — ${selectedCurriculum.studyProgramName}` : ''}
              {selectedCurriculum?.effectiveAdmissionYear ? <span className="badge badge-info" style={{ marginLeft: 8 }}>Angkatan {selectedCurriculum.effectiveAdmissionYear}</span> : null}
              {selectedCurriculum ? <span className={`badge ${selectedCurriculum.status === 'AKTIF' ? 'badge-success' : selectedCurriculum.status === 'DRAFT' ? 'badge-warning' : 'badge-neutral'}`} style={{ marginLeft: 8 }}>{selectedCurriculum.status}</span> : null}
            </h2>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {canManageAnyProgram ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => openCurriculum()}>Kurikulum Baru</button> : null}
              {selectedCanManage ? <button type="button" className="btn btn-primary btn-sm" onClick={() => openCourse()}>Mata Kuliah Baru</button> : null}
            </div>
          </div>
          <p style={{ fontSize: 13.5, color: 'var(--text-muted)', marginTop: 0 }}>
            Susunan mata kuliah per semester untuk satu kurikulum. Struktur ini berbeda per prodi dan per angkatan tahun:
            buat kurikulum baru untuk angkatan lain bila susunannya berubah, atau pakai kurikulum yang sama untuk beberapa angkatan.
            Diisi oleh Kaprodi atau Sekretaris Prodi prodi tersebut.
          </p>
          <div className="filter-group" style={{ marginBottom: 14 }}>
            <select className="select" value={selectedCurriculumId} onChange={(e) => setSelectedCurriculumId(e.target.value)} aria-label="Pilih kurikulum struktur">
              <option value="">Pilih kurikulum…</option>
              {visibleCurricula.map((c) => (
                <option key={c.id} value={c.id}>{c.code} — {c.studyProgramName} · Angkatan {c.effectiveAdmissionYear ?? '-'} · {c.status}</option>
              ))}
            </select>
            {selectedCurriculum ? (
              <span className="badge badge-neutral">Total aktif: {structureTotals.count} MK · {fmtSks(structureTotals.sks)} SKS</span>
            ) : null}
          </div>
          {!selectedCurriculum ? (
            <p style={{ margin: 0 }}>Belum ada kurikulum terpilih. Pilih kurikulum di atas atau buat Kurikulum Baru.</p>
          ) : (
            <>
              {!selectedCanManage && (
                <p style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>
                  Anda hanya dapat membaca struktur ini. Perubahan hanya oleh Kaprodi/Sekretaris Prodi {selectedCurriculum.studyProgramName} atau Admin Akademik.
                </p>
              )}
              {structureGroups.map((g) => (
                <div key={g.semester ?? 'belum'} style={{ marginBottom: 20 }}>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
                    <h3 style={{ margin: 0, fontSize: 15 }}>{g.semester == null ? 'Belum ditempatkan di semester' : `Semester ${g.semester}`}</h3>
                    <span className="badge badge-info">{fmtSks(g.totalSks)} SKS</span>
                    <span style={{ fontSize: 12.5, color: 'var(--text-soft)' }}>{g.items.filter((c) => c.isActive).length} mata kuliah aktif</span>
                    {selectedCanManage && g.semester != null ? (
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => openCourse(undefined, g.semester as number)}>+ MK Semester {g.semester}</button>
                    ) : null}
                  </div>
                  <div className="table-wrap"><table className="table">
                    <thead><tr><th>Kode MK</th><th>Nama Mata Kuliah</th><th>Teori</th><th>Praktikum</th><th>Lapangan</th><th>Total SKS</th><th>Jenis</th><th>Status</th>{selectedCanManage ? <th>Aksi</th> : null}</tr></thead>
                    <tbody>
                      {g.items.map((c) => (
                        <tr key={c.id} style={c.isActive ? undefined : { opacity: 0.6 }}>
                          <td><code>{c.code}</code></td><td>{c.name}</td>
                          <td>{c.theorySks}</td><td>{c.practicumSks}</td><td>{c.fieldSks}</td>
                          <td><strong>{fmtSks(Number(c.totalSks))} SKS</strong></td>
                          <td>{c.courseType}</td>
                          <td>{c.isActive ? <span className="badge badge-success">Aktif</span> : <span className="badge badge-neutral">Nonaktif</span>}</td>
                          {selectedCanManage ? (
                            <td style={{ display: 'flex', gap: 6 }}>
                              <button type="button" className="btn btn-secondary btn-sm" onClick={() => openCourse(c)}>Ubah</button>
                              <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => void runDanger(`Nonaktifkan mata kuliah ${c.code}?`, () => api(`/master/courses/${c.id}`, 'DELETE'), 'Mata kuliah dinonaktifkan.')}>Nonaktifkan</button>
                            </td>
                          ) : null}
                        </tr>
                      ))}
                    </tbody>
                  </table></div>
                </div>
              ))}
              {coursesOfSelected.length === 0 && (
                <p style={{ margin: 0 }}>Belum ada mata kuliah pada kurikulum ini. {selectedCanManage ? 'Klik Mata Kuliah Baru untuk mengisi struktur per semester.' : ''}</p>
              )}
            </>
          )}
        </div>
      ) : subtab === 'mata-kuliah' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Mata Kuliah {selectedCurriculum ? `Kurikulum ${selectedCurriculum.code} (${selectedCurriculum.studyProgramName})` : ''}</h2>
              {selectedCanManage ? <button type="button" className="btn btn-primary btn-sm" onClick={() => openCourse()}>Mata Kuliah Baru</button> : null}
            </div>
            <div className="table-wrap"><table className="table">
              <thead><tr><th>Kode</th><th>Nama Mata Kuliah</th><th>Teori</th><th>Praktikum</th><th>Lapangan</th><th>Total</th><th>Semester</th><th>Jenis</th><th>Status</th><th>Aksi</th></tr></thead>
              <tbody>
                {coursesOfSelected.map((c) => (
                  <tr key={c.id}><td><code>{c.code}</code></td><td>{c.name}</td><td>{c.theorySks}</td><td>{c.practicumSks}</td><td>{c.fieldSks}</td><td><strong>{c.totalSks} SKS</strong></td>
                    <td>{c.semesterOffered ?? '-'}</td><td>{c.courseType}</td>
                    <td>{c.isActive ? <span className="badge badge-success">Aktif</span> : <span className="badge badge-neutral">Nonaktif</span>}</td>
                    <td style={{ display: 'flex', gap: 6 }}>
                      {selectedCanManage ? <>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => openCourse(c)}>Ubah</button>
                        <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => void runDanger(`Nonaktifkan mata kuliah ${c.code}?`, () => api(`/master/courses/${c.id}`, 'DELETE'), 'Mata kuliah dinonaktifkan.')}>Nonaktifkan</button>
                      </> : '-'}
                    </td></tr>
                ))}
                {coursesOfSelected.length === 0 && <tr><td colSpan={10}>Belum ada mata kuliah pada kurikulum terpilih. Klik Mata Kuliah Baru.</td></tr>}
              </tbody>
            </table></div>
          </div>

          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Prasyarat Mata Kuliah</h2>
              {selectedCanManage ? <button type="button" className="btn btn-primary btn-sm" onClick={openPrerequisite}>Prasyarat Baru</button> : null}
            </div>
            <div className="table-wrap"><table className="table">
              <thead><tr><th>Mata Kuliah</th><th>Wajib Lulus Dulu</th><th>Min. Bobot Nilai</th><th>Catatan</th><th>Aksi</th></tr></thead>
              <tbody>
                {prerequisitesOfSelected.map((p) => (
                  <tr key={p.id}><td><code>{p.courseCode}</code></td><td><code>{p.prerequisiteCode}</code> - {p.prerequisiteName}</td><td>{p.minGradePoint}</td><td>{p.note ?? '-'}</td>
                    <td><button type="button" className="btn btn-danger-outline btn-sm" onClick={() => void runDanger(`Hapus prasyarat ${p.prerequisiteCode} untuk ${p.courseCode}?`, () => api(`/master/prerequisites/${p.id}`, 'DELETE'), 'Prasyarat dihapus.')}>Hapus</button></td></tr>
                ))}
                {prerequisitesOfSelected.length === 0 && <tr><td colSpan={5}>Belum ada prasyarat pada kurikulum ini.</td></tr>}
              </tbody>
            </table></div>
          </div>
        </div>
      ) : subtab === 'obe' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">CPL (Capaian Pembelajaran Lulusan) {selectedCurriculum ? `Kurikulum ${selectedCurriculum.code}` : ''}</h2>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => openCpl()}>CPL Baru</button>
            </div>
            <div className="table-wrap"><table className="table">
              <thead><tr><th>Kategori</th><th>Kode</th><th>Uraian CPL</th><th>Status</th><th>Aksi</th></tr></thead>
              <tbody>
                {cplsOfSelected.map((c) => (
                  <tr key={c.id}><td><span className="badge badge-info">{c.category}</span></td><td><code>{c.code}</code></td><td>{c.description}</td>
                    <td>{c.isActive ? <span className="badge badge-success">Aktif</span> : <span className="badge badge-neutral">Nonaktif</span>}</td>
                    <td style={{ display: 'flex', gap: 6 }}>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => openCpl(c)}>Ubah</button>
                      <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => void runDanger(`Nonaktifkan ${c.code}?`, () => api(`/master/cpls/${c.id}`, 'DELETE'), 'CPL dinonaktifkan.')}>Nonaktifkan</button>
                    </td></tr>
                ))}
                {cplsOfSelected.length === 0 && <tr><td colSpan={5}>Belum ada CPL. Tambahkan CPL per kategori SN-Dikti (Sikap, Pengetahuan, Keterampilan Umum, Keterampilan Khusus).</td></tr>}
              </tbody>
            </table></div>
          </div>

          <div className="card">
            <div className="card-header">
              <h2 className="card-title">CPMK (Capaian per Mata Kuliah)</h2>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => openCpmk()}>CPMK Baru</button>
            </div>
            <div className="table-wrap"><table className="table">
              <thead><tr><th>Mata Kuliah</th><th>CPMK</th><th>Memenuhi CPL</th><th>Uraian CPMK</th><th>Bobot</th><th>Aksi</th></tr></thead>
              <tbody>
                {cpms.filter((m) => coursesOfSelected.some((c) => c.id === m.courseId)).map((m) => (
                  <tr key={m.id}><td><code>{m.courseCode}</code></td><td><code>{m.code}</code></td><td><code>{m.cplCode}</code></td><td>{m.description}</td><td>{m.weightPercent ?? '-'}%</td>
                    <td style={{ display: 'flex', gap: 6 }}>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => openCpmk(m)}>Ubah</button>
                      <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => void runDanger(`Hapus CPMK ${m.code}?`, () => api(`/master/cpms/${m.id}`, 'DELETE'), 'CPMK dihapus.')}>Hapus</button>
                    </td></tr>
                ))}
                {cpms.filter((m) => coursesOfSelected.some((c) => c.id === m.courseId)).length === 0 && <tr><td colSpan={6}>Belum ada CPMK pada mata kuliah kurikulum ini.</td></tr>}
              </tbody>
            </table></div>
          </div>

          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Ekuivalensi Mata Kuliah (Kurikulum Lama dan Baru)</h2>
              <button type="button" className="btn btn-primary btn-sm" onClick={openEquivalence}>Ekuivalensi Baru</button>
            </div>
            <div className="table-wrap"><table className="table">
              <thead><tr><th>Dari Mata Kuliah</th><th>Setara Dengan</th><th>Persentase</th><th>Catatan</th><th>Aksi</th></tr></thead>
              <tbody>
                {equivalences.map((e) => (
                  <tr key={e.id}><td><code>{e.fromCode}</code> - {e.fromName}</td><td><code>{e.toCode}</code> - {e.toName}</td><td>{e.equivalencePercent}%</td><td>{e.notes ?? '-'}</td>
                    <td><button type="button" className="btn btn-danger-outline btn-sm" onClick={() => void runDanger(`Hapus ekuivalensi ${e.fromCode} ke ${e.toCode}?`, () => api(`/master/equivalences/${e.id}`, 'DELETE'), 'Ekuivalensi dihapus.')}>Hapus</button></td></tr>
                ))}
                {equivalences.length === 0 && <tr><td colSpan={5}>Belum ada ekuivalensi. Berguna saat kurikulum berganti versi.</td></tr>}
              </tbody>
            </table></div>
          </div>
        </div>
      ) : subtab === 'skala-nilai' ? (
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Skala Nilai Kampus</h2>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => openGradeScale()}>Skala Nilai Baru</button>
          </div>
          {gradeScales.length === 0 && <div>Belum ada skala nilai.</div>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {gradeScales.map((s) => (
              <div key={s.id} className="receipt-box">
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                  <div>
                    <strong>{s.name}</strong>
                    {s.isDefault ? <span className="badge badge-success" style={{ marginLeft: 8 }}>Default</span> : null}
                    {!s.isActive ? <span className="badge badge-neutral" style={{ marginLeft: 8 }}>Nonaktif</span> : null}
                    <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
                      Nilai tidak lengkap: {s.allowIncomplete ? 'diizinkan' : 'tidak'} | Nilai ulang: {s.allowRetake ? 'diizinkan' : 'tidak'}{s.effectiveFrom ? ` | Berlaku mulai ${s.effectiveFrom}` : ''}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => openGradeScale(s)}>Ubah</button>
                    <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => void runDanger(`Nonaktifkan skala ${s.name}?`, () => api(`/master/grade-scales/${s.id}`, 'DELETE'), 'Skala nilai dinonaktifkan.')}>Nonaktifkan</button>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {[...s.bands].sort((a, b) => b.minScore - a.minScore).map((b) => (
                    <span key={b.letterGrade} className={`badge ${b.isPassing ? 'badge-info' : 'badge-neutral'}`}>
                      {b.letterGrade}: {b.minScore}-{b.maxScore} (bobot {b.gradePoint})
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Data Induk Mahasiswa (DIM) untuk PDDikti</h2>
            <span className="badge badge-info">{students.length} mahasiswa</span>
          </div>
          <p style={{ fontSize: 13.5, color: 'var(--text-muted)', marginTop: 0 }}>
            Klik Lengkapi Biodata untuk mengisi NIK, NISN, nama ibu kandung, tempat dan tanggal lahir, jenis kelamin, alamat, sekolah asal, kurikulum angkatan, kelompok UKT, dan dosen PA.
          </p>
          <div className="table-wrap"><table className="table">
            <thead><tr><th>NIM</th><th>Nama</th><th>Prodi</th><th>Jalur Masuk</th><th>Status</th><th>Aksi</th></tr></thead>
            <tbody>
              {students.map((s) => (
                <tr key={s.nim}><td><code>{s.nim}</code></td><td>{s.fullName}</td><td>{s.studyProgramName}</td><td>{s.admissionPath}</td><td>{s.status}</td>
                  <td><button type="button" className="btn btn-primary btn-sm" onClick={() => void openStudent(s.nim)}>Lengkapi / Ubah Biodata</button></td></tr>
              ))}
              {students.length === 0 && <tr><td colSpan={6}>Belum ada mahasiswa.</td></tr>}
            </tbody>
          </table></div>
        </div>
      )}

      {modal && (
        <div className="overlay-center" onClick={() => setModal(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ width: 'min(760px, 100%)' }}>
            <div className="card-header">
              <h2 className="card-title">{modalTitles[modal]}</h2>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModal(null)}>Tutup</button>
            </div>
            <form onSubmit={handleSave}>
              <div className="form-grid">
                {modal === 'faculty' && (<>
                  <div className="field"><label>Kode fakultas</label><input className="input" value={form.code ?? ''} onChange={(e) => set('code', e.target.value)} required /></div>
                  <div className="field"><label>Nama fakultas</label><input className="input" value={form.name ?? ''} onChange={(e) => set('name', e.target.value)} required /></div>
                  {lecturerField('deanExternalEmployeeId', 'Dekan', 'Belum ditentukan')}
                  <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13.5 }}><input type="checkbox" checked={Boolean(form.isActive)} onChange={(e) => set('isActive', e.target.checked)} /> Aktif</label>
                  <div className="field full"><label>Keterangan</label><textarea className="input" rows={2} value={form.description ?? ''} onChange={(e) => set('description', e.target.value)} /></div>
                </>)}

                {modal === 'program' && (<>
                  <div className="field"><label>Kode prodi PDDikti</label><input className="input" value={form.pddiktiCode ?? ''} onChange={(e) => set('pddiktiCode', e.target.value)} required /></div>
                  <div className="field"><label>Kode eksternal (untuk integrasi)</label><input className="input" value={form.externalCode ?? ''} onChange={(e) => set('externalCode', e.target.value)} /></div>
                  <div className="field full"><label>Nama program studi</label><input className="input" value={form.name ?? ''} onChange={(e) => set('name', e.target.value)} required /></div>
                  <div className="field"><label>Jenjang</label>
                    <select className="select" value={form.degreeLevel ?? 'S1'} onChange={(e) => set('degreeLevel', e.target.value)}>
                      {['D3', 'D4', 'S1', 'S2', 'S3', 'PROFESI'].map((d) => <option key={d} value={d}>{d}</option>)}
                    </select></div>
                  <div className="field"><label>Fakultas</label>
                    <select className="select" value={form.facultyId ?? ''} onChange={(e) => set('facultyId', e.target.value)}>
                      <option value="">Tanpa fakultas</option>
                      {faculties.map((f) => <option key={f.id} value={f.id}>{f.code} - {f.name}</option>)}
                    </select></div>
                  {lecturerField('headExternalEmployeeId', 'Kaprodi', 'Belum ditentukan')}
                  <div className="field"><label>Batas masa studi (semester)</label><input className="input" type="number" min={1} value={form.maxStudySemesters ?? 14} onChange={(e) => set('maxStudySemesters', e.target.value)} /></div>
                  <div className="field"><label>Status akreditasi</label><input className="input" value={form.accreditationStatus ?? ''} onChange={(e) => set('accreditationStatus', e.target.value)} placeholder="mis. Unggul / A / B" /></div>
                  <div className="field"><label>Berlaku akreditasi s.d.</label><input className="input" type="date" value={form.accreditationExpiryDate ?? ''} onChange={(e) => set('accreditationExpiryDate', e.target.value)} /></div>
                  <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13.5 }}><input type="checkbox" checked={Boolean(form.isActive)} onChange={(e) => set('isActive', e.target.checked)} /> Aktif</label>
                </>)}

                {modal === 'academicYear' && (<>
                  <div className="field"><label>Label tahun (mis. 2026/2027)</label><input className="input" value={form.label ?? ''} onChange={(e) => set('label', e.target.value)} required /></div>
                  <div className="field"><label>Tahun mulai</label><input className="input" type="number" value={form.startYear ?? ''} onChange={(e) => set('startYear', e.target.value)} required /></div>
                  <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13.5 }}><input type="checkbox" checked={Boolean(form.isActive)} onChange={(e) => set('isActive', e.target.checked)} /> Tahun aktif (hanya satu)</label>
                  <div className="field full"><label>Catatan</label><textarea className="input" rows={2} value={form.notes ?? ''} onChange={(e) => set('notes', e.target.value)} /></div>
                </>)}

                {modal === 'semester' && (<>
                  <div className="field"><label>Kode PDDikti (mis. 20261)</label><input className="input" value={form.code ?? ''} onChange={(e) => set('code', e.target.value)} required /></div>
                  <div className="field"><label>Nama semester</label><input className="input" value={form.name ?? ''} onChange={(e) => set('name', e.target.value)} required /></div>
                  <div className="field"><label>Jenis</label>
                    <select className="select" value={form.type ?? 'GANJIL'} onChange={(e) => set('type', e.target.value)}>
                      {['GANJIL', 'GENAP', 'ANTARA'].map((t) => <option key={t} value={t}>{t}</option>)}
                    </select></div>
                  <div className="field"><label>Tahun akademik</label>
                    <select className="select" value={form.academicYearId ?? ''} onChange={(e) => set('academicYearId', e.target.value)}>
                      <option value="">Belum dipilih</option>
                      {academicYears.map((y) => <option key={y.id} value={y.id}>{y.label}</option>)}
                    </select></div>
                  <div className="field"><label>KRS mulai</label><input className="input" type="datetime-local" value={form.krsStartAtIso ?? ''} onChange={(e) => set('krsStartAtIso', e.target.value)} /></div>
                  <div className="field"><label>KRS selesai</label><input className="input" type="datetime-local" value={form.krsEndAtIso ?? ''} onChange={(e) => set('krsEndAtIso', e.target.value)} /></div>
                  <div className="field"><label>Batas revisi KRS</label><input className="input" type="datetime-local" value={form.krsRevisionEndAtIso ?? ''} onChange={(e) => set('krsRevisionEndAtIso', e.target.value)} /></div>
                  <div className="field"><label>Kuliah mulai</label><input className="input" type="date" value={form.lectureStartDate ?? ''} onChange={(e) => set('lectureStartDate', e.target.value)} /></div>
                  <div className="field"><label>Kuliah selesai</label><input className="input" type="date" value={form.lectureEndDate ?? ''} onChange={(e) => set('lectureEndDate', e.target.value)} /></div>
                  <div className="field"><label>UTS mulai</label><input className="input" type="date" value={form.midtermStartDate ?? ''} onChange={(e) => set('midtermStartDate', e.target.value)} /></div>
                  <div className="field"><label>UAS mulai</label><input className="input" type="date" value={form.finalExamStartDate ?? ''} onChange={(e) => set('finalExamStartDate', e.target.value)} /></div>
                  <div className="field"><label>Input nilai mulai</label><input className="input" type="datetime-local" value={form.gradeInputStartAtIso ?? ''} onChange={(e) => set('gradeInputStartAtIso', e.target.value)} /></div>
                  <div className="field"><label>Input nilai selesai</label><input className="input" type="datetime-local" value={form.gradeInputEndAtIso ?? ''} onChange={(e) => set('gradeInputEndAtIso', e.target.value)} /></div>
                  <div className="field"><label>Batas kunci nilai</label><input className="input" type="datetime-local" value={form.gradeLockAtIso ?? ''} onChange={(e) => set('gradeLockAtIso', e.target.value)} /></div>
                  <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13.5 }}><input type="checkbox" checked={Boolean(form.isActive)} onChange={(e) => set('isActive', e.target.checked)} /> Semester aktif (hanya satu)</label>
                </>)}

                {modal === 'curriculum' && (<>
                  <div className="field"><label>Program studi</label>
                    <select className="select" value={form.studyProgramId ?? ''} onChange={(e) => set('studyProgramId', e.target.value)} required>
                      {programs.map((p) => <option key={p.id} value={p.id}>{p.pddiktiCode} - {p.name} ({p.degreeLevel})</option>)}
                    </select></div>
                  <div className="field"><label>Status</label>
                    <select className="select" value={form.status ?? 'DRAFT'} onChange={(e) => set('status', e.target.value)}>
                      {['DRAFT', 'AKTIF', 'NONAKTIF', 'ARSIP'].map((s) => <option key={s} value={s}>{s}</option>)}
                    </select></div>
                  <div className="field"><label>Kode kurikulum</label><input className="input" value={form.code ?? ''} onChange={(e) => set('code', e.target.value)} placeholder="mis. K2026-TI" required /></div>
                  <div className="field full"><label>Nama kurikulum</label><input className="input" value={form.name ?? ''} onChange={(e) => set('name', e.target.value)} required /></div>
                  <div className="field"><label>Berlaku mulai kode semester</label><input className="input" value={form.effectiveFromSemesterCode ?? ''} onChange={(e) => set('effectiveFromSemesterCode', e.target.value)} placeholder="mis. 20261" /></div>
                  <div className="field"><label>Untuk angkatan tahun</label><input className="input" type="number" value={form.effectiveAdmissionYear ?? ''} onChange={(e) => set('effectiveAdmissionYear', e.target.value)} /></div>
                  <div className="field full"><label>Keterangan</label><textarea className="input" rows={2} value={form.description ?? ''} onChange={(e) => set('description', e.target.value)} /></div>
                </>)}

                {modal === 'course' && (<>
                  <div className="field full"><label>Kurikulum</label>
                    <select className="select" value={form.curriculumId ?? ''} onChange={(e) => set('curriculumId', e.target.value)} required>
                      {visibleCurricula.map((c) => <option key={c.id} value={c.id}>{c.code} - {c.name} ({c.studyProgramName})</option>)}
                    </select></div>
                  <div className="field"><label>Kode mata kuliah</label><input className="input" value={form.code ?? ''} onChange={(e) => set('code', e.target.value)} required /></div>
                  <div className="field"><label>Ditawarkan di semester ke-</label><input className="input" type="number" min={1} max={14} value={form.semesterOffered ?? ''} onChange={(e) => set('semesterOffered', e.target.value)} /></div>
                  <div className="field full"><label>Nama mata kuliah</label><input className="input" value={form.name ?? ''} onChange={(e) => set('name', e.target.value)} required /></div>
                  <div className="field"><label>SKS teori</label><input className="input" type="number" step="0.5" min={0} value={form.theorySks ?? 0} onChange={(e) => set('theorySks', e.target.value)} /></div>
                  <div className="field"><label>SKS praktikum</label><input className="input" type="number" step="0.5" min={0} value={form.practicumSks ?? 0} onChange={(e) => set('practicumSks', e.target.value)} /></div>
                  <div className="field"><label>SKS lapangan / klinik</label><input className="input" type="number" step="0.5" min={0} value={form.fieldSks ?? 0} onChange={(e) => set('fieldSks', e.target.value)} /></div>
                  <div className="field"><label>Total SKS (otomatis)</label><input className="input" value={`${numOr0(form.theorySks) + numOr0(form.practicumSks) + numOr0(form.fieldSks)} SKS`} readOnly /></div>
                  <div className="field"><label>Jenis</label>
                    <select className="select" value={form.courseType ?? 'WAJIB'} onChange={(e) => set('courseType', e.target.value)}>
                      {['WAJIB', 'PILIHAN', 'TUGAS_AKHIR', 'MBKM'].map((t) => <option key={t} value={t}>{t}</option>)}
                    </select></div>
                  <div className="field"><label>Bahasa pengantar</label><input className="input" value={form.language ?? 'INDONESIA'} onChange={(e) => set('language', e.target.value)} /></div>
                  <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13.5 }}><input type="checkbox" checked={Boolean(form.isActive)} onChange={(e) => set('isActive', e.target.checked)} /> Aktif</label>
                  <div className="field full"><label>Deskripsi singkat</label><textarea className="input" rows={2} value={form.description ?? ''} onChange={(e) => set('description', e.target.value)} /></div>
                </>)}

                {modal === 'cpl' && (<>
                  <div className="field"><label>Kurikulum</label>
                    <select className="select" value={form.curriculumId ?? ''} onChange={(e) => set('curriculumId', e.target.value)} required>
                      {visibleCurricula.map((c) => <option key={c.id} value={c.id}>{c.code} - {c.name}</option>)}
                    </select></div>
                  <div className="field"><label>Kategori SN-Dikti</label>
                    <select className="select" value={form.category ?? 'PENGETAHUAN'} onChange={(e) => set('category', e.target.value)}>
                      {CPL_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select></div>
                  <div className="field"><label>Kode CPL</label><input className="input" value={form.code ?? ''} onChange={(e) => set('code', e.target.value)} placeholder="mis. CPL-1" required /></div>
                  <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13.5 }}><input type="checkbox" checked={Boolean(form.isActive)} onChange={(e) => set('isActive', e.target.checked)} /> Aktif</label>
                  <div className="field full"><label>Uraian CPL</label><textarea className="input" rows={3} value={form.description ?? ''} onChange={(e) => set('description', e.target.value)} required /></div>
                </>)}

                {modal === 'cpmk' && (<>
                  <div className="field"><label>Mata kuliah</label>
                    <select className="select" value={form.courseId ?? ''} onChange={(e) => set('courseId', e.target.value)} required>
                      {courses.map((c) => <option key={c.id} value={c.id}>{c.curriculumCode}: {c.code} - {c.name}</option>)}
                    </select></div>
                  <div className="field"><label>Memenuhi CPL</label>
                    <select className="select" value={form.cplId ?? ''} onChange={(e) => set('cplId', e.target.value)} required>
                      {cpls.map((c) => <option key={c.id} value={c.id}>{c.code} ({c.category})</option>)}
                    </select></div>
                  <div className="field"><label>Kode CPMK</label><input className="input" value={form.code ?? ''} onChange={(e) => set('code', e.target.value)} placeholder="mis. CPMK-1" required /></div>
                  <div className="field"><label>Bobot penilitian (%)</label><input className="input" type="number" min={0} max={100} value={form.weightPercent ?? ''} onChange={(e) => set('weightPercent', e.target.value)} /></div>
                  <div className="field full"><label>Uraian CPMK</label><textarea className="input" rows={3} value={form.description ?? ''} onChange={(e) => set('description', e.target.value)} required /></div>
                </>)}

                {modal === 'prerequisite' && (<>
                  <div className="field"><label>Mata kuliah yang dituju</label>
                    <select className="select" value={form.courseId ?? ''} onChange={(e) => set('courseId', e.target.value)} required>
                      {coursesOfSelected.map((c) => <option key={c.id} value={c.id}>{c.code} - {c.name}</option>)}
                    </select></div>
                  <div className="field"><label>Wajib lulus dulu</label>
                    <select className="select" value={form.prerequisiteCourseId ?? ''} onChange={(e) => set('prerequisiteCourseId', e.target.value)} required>
                      {coursesOfSelected.map((c) => <option key={c.id} value={c.id}>{c.code} - {c.name}</option>)}
                    </select></div>
                  <div className="field"><label>Min. bobot nilai prasyarat (0-4)</label><input className="input" type="number" step="0.25" min={0} max={4} value={form.minGradePoint ?? 0} onChange={(e) => set('minGradePoint', e.target.value)} /></div>
                  <div className="field full"><label>Catatan</label><input className="input" value={form.note ?? ''} onChange={(e) => set('note', e.target.value)} /></div>
                </>)}

                {modal === 'equivalence' && (<>
                  <div className="field"><label>Dari mata kuliah (lama)</label>
                    <select className="select" value={form.fromCourseId ?? ''} onChange={(e) => set('fromCourseId', e.target.value)} required>
                      {courses.map((c) => <option key={c.id} value={c.id}>{c.curriculumCode}: {c.code} - {c.name}</option>)}
                    </select></div>
                  <div className="field"><label>Setara dengan (baru)</label>
                    <select className="select" value={form.toCourseId ?? ''} onChange={(e) => set('toCourseId', e.target.value)} required>
                      {courses.map((c) => <option key={c.id} value={c.id}>{c.curriculumCode}: {c.code} - {c.name}</option>)}
                    </select></div>
                  <div className="field"><label>Persentase ekuivalensi (%)</label><input className="input" type="number" min={0} max={100} value={form.equivalencePercent ?? 100} onChange={(e) => set('equivalencePercent', e.target.value)} /></div>
                  <div className="field full"><label>Catatan</label><input className="input" value={form.notes ?? ''} onChange={(e) => set('notes', e.target.value)} /></div>
                </>)}

                {modal === 'gradeScale' && (<>
                  <div className="field full"><label>Nama skala nilai</label><input className="input" value={form.name ?? ''} onChange={(e) => set('name', e.target.value)} required /></div>
                  <div className="field"><label>Berlaku mulai</label><input className="input" type="date" value={form.effectiveFrom ?? ''} onChange={(e) => set('effectiveFrom', e.target.value)} /></div>
                  <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13.5 }}><input type="checkbox" checked={Boolean(form.isDefault)} onChange={(e) => set('isDefault', e.target.checked)} /> Jadikan default</label>
                  <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13.5 }}><input type="checkbox" checked={Boolean(form.isActive)} onChange={(e) => set('isActive', e.target.checked)} /> Aktif</label>
                  <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13.5 }}><input type="checkbox" checked={Boolean(form.allowIncomplete)} onChange={(e) => set('allowIncomplete', e.target.checked)} /> Izinkan nilai tidak lengkap</label>
                  <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13.5 }}><input type="checkbox" checked={Boolean(form.allowRetake)} onChange={(e) => set('allowRetake', e.target.checked)} /> Izinkan nilai ulang</label>
                  <div className="field full"><label>Keterangan</label><textarea className="input" rows={2} value={form.description ?? ''} onChange={(e) => set('description', e.target.value)} /></div>
                  <div className="field full">
                    <label style={{ marginBottom: 8, display: 'block' }}>Rentang nilai (angka ke huruf dan bobot)</label>
                    {(form.bands ?? []).map((b: any, i: number) => (
                      <div key={i} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8, alignItems: 'end' }}>
                        <input className="input" style={{ width: 70 }} value={b.letterGrade} onChange={(e) => updateBand(i, 'letterGrade', e.target.value)} placeholder="Huruf" />
                        <input className="input" style={{ width: 95 }} type="number" value={b.minScore} onChange={(e) => updateBand(i, 'minScore', e.target.value)} placeholder="Min" />
                        <input className="input" style={{ width: 95 }} type="number" value={b.maxScore} onChange={(e) => updateBand(i, 'maxScore', e.target.value)} placeholder="Max" />
                        <input className="input" style={{ width: 95 }} type="number" step="0.25" value={b.gradePoint} onChange={(e) => updateBand(i, 'gradePoint', e.target.value)} placeholder="Bobot" />
                        <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13 }}><input type="checkbox" checked={Boolean(b.isPassing)} onChange={(e) => updateBand(i, 'isPassing', e.target.checked)} /> Lulus</label>
                        <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => setForm((p: any) => ({ ...p, bands: (p.bands ?? []).filter((_: any, idx: number) => idx !== i) }))}>Hapus</button>
                      </div>
                    ))}
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setForm((p: any) => ({ ...p, bands: [...(p.bands ?? []), { letterGrade: '', minScore: 0, maxScore: 0, gradePoint: 0, isPassing: true }] }))}>Tambah Rentang</button>
                  </div>
                </>)}

                {modal === 'student' && (<>
                  <div className="field full">
                    <div className={`badge ${missingHint === 0 ? 'badge-success' : 'badge-warning'}`}>
                      {form.nim} - {form.fullName} | {form.studyProgramName} | {form.status}
                      {missingHint === 0 ? ' | Data wajib PDDikti tampak lengkap' : ` | ${missingHint} isian penting masih kosong (NIK, NISN, nama ibu kandung, tempat/tanggal lahir, jenis kelamin, alamat)`}
                    </div>
                  </div>
                  <div className="field"><label>Nama lengkap</label><input className="input" value={form.fullName ?? ''} onChange={(e) => set('fullName', e.target.value)} /></div>
                  <div className="field"><label>Email kampus</label><input className="input" value={form.email ?? ''} onChange={(e) => set('email', e.target.value)} /></div>
                  <div className="field"><label>NIK (16 digit)</label><input className="input" value={form.nik ?? ''} onChange={(e) => set('nik', e.target.value)} /></div>
                  <div className="field"><label>NISN (10 digit)</label><input className="input" value={form.nisn ?? ''} onChange={(e) => set('nisn', e.target.value)} /></div>
                  <div className="field"><label>Nama ibu kandung</label><input className="input" value={form.motherMaidenName ?? ''} onChange={(e) => set('motherMaidenName', e.target.value)} /></div>
                  <div className="field"><label>Tempat lahir</label><input className="input" value={form.placeOfBirth ?? ''} onChange={(e) => set('placeOfBirth', e.target.value)} /></div>
                  <div className="field"><label>Tanggal lahir</label><input className="input" type="date" value={form.dateOfBirth ?? ''} onChange={(e) => set('dateOfBirth', e.target.value)} /></div>
                  <div className="field"><label>Jenis kelamin</label>
                    <select className="select" value={form.gender ?? ''} onChange={(e) => set('gender', e.target.value)}>
                      <option value="">Belum diisi</option><option value="L">Laki-laki</option><option value="P">Perempuan</option>
                    </select></div>
                  <div className="field"><label>Agama</label><input className="input" value={form.religion ?? ''} onChange={(e) => set('religion', e.target.value)} /></div>
                  <div className="field"><label>Telepon / WA</label><input className="input" value={form.phone ?? ''} onChange={(e) => set('phone', e.target.value)} /></div>
                  <div className="field full"><label>Alamat domisili</label><textarea className="input" rows={2} value={form.address ?? ''} onChange={(e) => set('address', e.target.value)} /></div>
                  <div className="field"><label>Sekolah asal</label><input className="input" value={form.highSchoolOrigin ?? ''} onChange={(e) => set('highSchoolOrigin', e.target.value)} /></div>
                  <div className="field"><label>Tahun lulus sekolah asal</label><input className="input" type="number" value={form.highSchoolGraduationYear ?? ''} onChange={(e) => set('highSchoolGraduationYear', e.target.value)} /></div>
                  <div className="field"><label>Kurikulum angkatan</label>
                    <select className="select" value={form.curriculumId ?? ''} onChange={(e) => set('curriculumId', e.target.value)}>
                      <option value="">Belum dipilih</option>
                      {curricula.map((c) => <option key={c.id} value={c.id}>{c.code} - {c.name}</option>)}
                    </select></div>
                  {lecturerField('advisorExternalEmployeeId', 'Dosen PA', 'Belum ditentukan')}
                  <div className="field"><label>Kelompok UKT</label><input className="input" type="number" min={1} value={form.uktGroup ?? ''} onChange={(e) => set('uktGroup', e.target.value)} /></div>
                  <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13.5 }}><input type="checkbox" checked={Boolean(form.isKipKuliah)} onChange={(e) => set('isKipKuliah', e.target.checked)} /> Penerima KIP-Kuliah</label>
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
