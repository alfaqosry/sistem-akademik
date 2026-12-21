'use client';

import { useCallback, useEffect, useState } from 'react';

export type LecturerSection =
  | 'lecturer-home'
  | 'lecturer-schedule'
  | 'lecturer-classes'
  | 'lecturer-advisees'
  | 'lecturer-profile';

interface LecturerProfile {
  employeeId: string;
  fullNameWithTitles: string;
  nidnOrNip: string | null;
  email: string | null;
  employeeKind: string | null;
  homebaseUnitName: string | null;
  employmentStatus: string | null;
  photoDocumentId: string | null;
  photoUrl: string | null;
  activePositions: Array<{
    roleCode: string;
    positionName: string;
    scopeUnitName: string;
    skNumber: string;
  }>;
}

interface RosterParticipant {
  nim: string;
  fullName: string;
  status: string | null;
  studyProgramName: string | null;
  krsApprovalStatus: string | null;
  attendancePercentage: number;
  eligibleForExam: boolean;
  grade: { numericScore: number | null; letterGrade: string | null; isGradeLocked: boolean } | null;
}

interface LecturerClass {
  id: string;
  courseCode: string;
  courseName: string;
  sks: number;
  capacity: number;
  enrolledCount: number;
  className?: string | null;
  dayOfWeek?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  room?: string | null;
  semesterCode?: string;
  myRole?: string;
  sessionCount: number;
  participantCount: number;
  averageAttendancePercentage: number;
  participants: RosterParticipant[];
}

interface Advisee {
  nim: string;
  fullName: string;
  status: string;
  studyProgramName: string;
  ips: number | null;
  ipk: number | null;
  krsStatus: string | null;
  krsTotalSks: number | null;
  krsPendingApproval: boolean;
}

interface OverviewData {
  profile: LecturerProfile;
  employeeId: string;
  semesterCode: string | null;
  counts: {
    teachingClasses: number;
    participants: number;
    teachingSks: number;
    advisees: number;
    pendingKrsApprovals: number;
    classesWithoutAttendance: number;
    incompleteGradeClasses: number;
    unlockedGradeClasses: number;
  };
  tasks: {
    classesWithoutAttendance: Array<{ classId: string; courseCode: string; courseName: string }>;
    incompleteGradeClasses: Array<{ classId: string; courseCode: string; courseName: string }>;
    unlockedGradeClasses: Array<{ classId: string; courseCode: string; courseName: string }>;
    pendingKrs: Array<{ nim: string; fullName: string; totalSks: number }>;
  };
  warnings: {
    lowAttendance: Array<{
      nim: string;
      fullName: string;
      courseCode: string;
      attendancePercentage: number;
    }>;
    lowIpsAdvisees: Advisee[];
  };
  todaySchedule: Array<{
    classId: string;
    courseCode: string;
    courseName: string;
    startTime: string | null;
    endTime: string | null;
    room: string | null;
    participantCount: number;
  }>;
  attendanceByClass: Array<{
    classId: string;
    courseCode: string;
    courseName: string;
    averageAttendancePercentage: number;
    sessionCount: number;
  }>;
  classes: LecturerClass[];
  advisees: Advisee[];
}

interface ProfileData {
  profile: LecturerProfile;
  teachingClasses: Array<{ courseCode: string; courseName: string; sks: number; semesterCode: string }>;
  teachingSks: number;
  bkdRealizations: Array<{
    semesterCode?: string;
    courseCode?: string;
    sks?: number;
    sessionsCompleted?: number;
  }>;
  photoSource: string;
}

interface Props {
  apiUrl: string;
  employeeId: string;
  token: string | null;
  activeRoleFamily: string | null;
  section: LecturerSection;
  onSectionChange: (section: LecturerSection) => void;
  onOpenAttendance: (classId: string, nim?: string) => void;
  onOpenGrading: (classId: string, nim?: string) => void;
  onToast: (kind: 'success' | 'error', text: string) => void;
}

function initialsOf(name: string): string {
  return name
    .replace(/[.,]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && w.length > 1 && !['dr', 'prof', 'drs', 'dra'].includes(w.toLowerCase()))
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('') || '?';
}

export default function LecturerPortal({
  apiUrl,
  employeeId,
  token,
  activeRoleFamily,
  section,
  onSectionChange,
  onOpenAttendance,
  onOpenGrading,
  onToast,
}: Props) {
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [profileData, setProfileData] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [approvingNim, setApprovingNim] = useState<string | null>(null);

  const headers = useCallback((): Record<string, string> => {
    return {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(token && activeRoleFamily ? { 'x-active-role-family': activeRoleFamily } : {}),
    };
  }, [token, activeRoleFamily]);

  const api = useCallback(
    async (path: string, init?: RequestInit) => {
      const res = await fetch(`${apiUrl}/api/v1/lecturer-portal${path}`, {
        ...init,
        headers: { 'Content-Type': 'application/json', ...headers(), ...(init?.headers ?? {}) },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message ?? `Gagal memuat Portal Dosen (${res.status}).`);
      return data;
    },
    [apiUrl, headers],
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const q = employeeId ? `?employeeId=${encodeURIComponent(employeeId)}` : '';
      const [ov, pf] = await Promise.all([
        api(`/overview${q}`) as Promise<OverviewData>,
        api(`/profile${q}`) as Promise<ProfileData>,
      ]);
      setOverview(ov);
      setProfileData(pf);
    } catch (e) {
      onToast('error', e instanceof Error ? e.message : 'Gagal memuat Portal Dosen.');
    } finally {
      setLoading(false);
    }
  }, [api, employeeId, onToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleApproveKrs(nim: string) {
    setApprovingNim(nim);
    try {
      const res = await fetch(`${apiUrl}/api/v1/academic/krs/${encodeURIComponent(nim)}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers() },
        body: JSON.stringify({ approverEmployeeId: employeeId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message ?? 'Persetujuan KRS gagal.');
      onToast('success', `KRS ${nim} disetujui (${data.approvedByPosition ?? 'PA'}).`);
      await loadAll();
    } catch (e) {
      onToast('error', e instanceof Error ? e.message : 'Persetujuan KRS gagal.');
    } finally {
      setApprovingNim(null);
    }
  }

  if (loading && !overview) {
    return <div className="card">Memuat Portal Dosen: kelas ampu, jadwal, bimbingan, dan profil SIMPEG...</div>;
  }
  if (!overview) {
    return (
      <div className="card">
        <p>Portal Dosen belum dapat dimuat. Pastikan login sebagai dosen (konteks Dosen) dan SIMPEG dapat dijangkau.</p>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void loadAll()}>
          Muat ulang
        </button>
      </div>
    );
  }

  const profile = overview.profile;
  const counts = overview.counts;
  const avatar = profile.photoUrl ? (
    // Foto profil dibaca dari SIMPEG (sumber tunggal foto pegawai).
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={profile.photoUrl}
      alt={`Foto ${profile.fullNameWithTitles}`}
      style={{ width: 72, height: 72, borderRadius: '50%', objectFit: 'cover', border: '1px solid var(--border)' }}
    />
  ) : (
    <div
      aria-hidden
      style={{
        width: 72,
        height: 72,
        borderRadius: '50%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--bg-subtle)',
        border: '1px solid var(--border)',
        fontWeight: 800,
        fontSize: 24,
      }}
    >
      {initialsOf(profile.fullNameWithTitles)}
    </div>
  );

  if (section === 'lecturer-home') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <section className="card">
          <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
            {avatar}
            <div>
              <div style={{ fontWeight: 800, fontSize: 18 }}>{profile.fullNameWithTitles}</div>
              <div style={{ fontSize: 13, color: 'var(--text-soft)', marginTop: 3 }}>
                NIDN/NIP: <code>{profile.nidnOrNip ?? '-'}</code> · {profile.homebaseUnitName ?? 'Dosen'}
                {overview.semesterCode ? ` · Semester ${overview.semesterCode}` : ''}
              </div>
              <span className="badge badge-info" style={{ marginTop: 6 }}>Konteks aktif: Dosen</span>
            </div>
          </div>
        </section>

        <section className="kpi-grid">
          <div className="kpi-card">
            <div className="kpi-label">Kelas Ampu Semester Ini</div>
            <div className="kpi-value">{counts.teachingClasses}</div>
            <div className="kpi-sub">Total {counts.teachingSks} SKS mengajar</div>
          </div>
          <button type="button" className="kpi-card" style={{ textAlign: 'left' }} onClick={() => onSectionChange('lecturer-classes')}>
            <div className="kpi-label">Mahasiswa di Kelas Ampu</div>
            <div className="kpi-value">{counts.participants}</div>
            <div className="kpi-sub">Lihat daftar per kelas</div>
          </button>
          <button type="button" className="kpi-card" style={{ textAlign: 'left' }} onClick={() => onSectionChange('lecturer-advisees')}>
            <div className="kpi-label">Anak Bimbingan (PA)</div>
            <div className="kpi-value">{counts.advisees}</div>
            <div className="kpi-sub">
              {counts.pendingKrsApprovals > 0 ? `${counts.pendingKrsApprovals} KRS menunggu persetujuan` : 'Tidak ada KRS menunggu'}
            </div>
          </button>
          <button type="button" className="kpi-card" style={{ textAlign: 'left' }} onClick={() => onSectionChange('lecturer-schedule')}>
            <div className="kpi-label">Jadwal Mengajar</div>
            <div className="kpi-value">{overview.todaySchedule.length}</div>
            <div className="kpi-sub">Kelas hari ini</div>
          </button>
        </section>

        <section className="grid-2">
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Perlu Tindakan</h2>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {overview.tasks.classesWithoutAttendance.map((t) => (
                <div key={`att-${t.classId}`} className="doc-card">
                  <span>
                    <strong>{t.courseCode}</strong> — {t.courseName}: belum ada presensi pertemuan
                  </span>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenAttendance(t.classId)}>
                    Isi presensi
                  </button>
                </div>
              ))}
              {overview.tasks.incompleteGradeClasses.map((t) => (
                <div key={`grade-${t.classId}`} className="doc-card">
                  <span>
                    <strong>{t.courseCode}</strong> — {t.courseName}: nilai peserta belum lengkap
                  </span>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => onOpenGrading(t.classId)}>
                    Input nilai
                  </button>
                </div>
              ))}
              {overview.tasks.unlockedGradeClasses.length > 0 && (
                <div className="doc-card">
                  <span>{overview.tasks.unlockedGradeClasses.length} kelas punya nilai yang belum dikunci</span>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => onOpenGrading(overview.tasks.unlockedGradeClasses[0].classId)}>
                    Periksa nilai
                  </button>
                </div>
              )}
              {overview.tasks.pendingKrs.map((t) => (
                <div key={`krs-${t.nim}`} className="doc-card">
                  <span>
                    KRS <strong>{t.fullName}</strong> ({t.nim}, {t.totalSks} SKS) menunggu persetujuan PA
                  </span>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => onSectionChange('lecturer-advisees')}>
                    Periksa
                  </button>
                </div>
              ))}
              {counts.classesWithoutAttendance === 0 &&
                counts.incompleteGradeClasses === 0 &&
                counts.pendingKrsApprovals === 0 && (
                  <p style={{ fontSize: 13.5, color: 'var(--text-soft)', margin: 0 }}>
                    Tidak ada tugas tertunda. Kelas ampu, presensi, nilai, dan KRS anak bimbingan sudah beres untuk semester ini.
                  </p>
                )}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div className="card">
              <div className="card-header">
                <h2 className="card-title">Jadwal Mengajar Hari Ini</h2>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => onSectionChange('lecturer-schedule')}>
                  Semua jadwal
                </button>
              </div>
              {overview.todaySchedule.length === 0 ? (
                <p style={{ fontSize: 13.5, color: 'var(--text-soft)', margin: 0 }}>Tidak ada kelas mengajar hari ini.</p>
              ) : (
                overview.todaySchedule.map((c) => (
                  <div key={c.classId} className="doc-card" style={{ marginBottom: 8 }}>
                    <span>
                      <strong>{c.courseCode}</strong> — {c.courseName}
                      <div style={{ fontSize: 12.5, color: 'var(--text-soft)' }}>
                        {c.startTime ?? '-'}–{c.endTime ?? '-'} · {c.room ?? '-'} · {c.participantCount} mahasiswa
                      </div>
                    </span>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenAttendance(c.classId)}>
                      Presensi
                    </button>
                  </div>
                ))
              )}
              {overview.warnings.lowAttendance.length > 0 && (
                <p style={{ fontSize: 13, color: 'var(--warning)', fontWeight: 600 }}>
                  Kehadiran di bawah 75%: {overview.warnings.lowAttendance.map((w) => `${w.fullName} (${w.courseCode}, ${w.attendancePercentage}%)`).join('; ')}
                </p>
              )}
              {overview.warnings.lowIpsAdvisees.length > 0 && (
                <p style={{ fontSize: 13, color: 'var(--warning)', fontWeight: 600 }}>
                  Anak bimbingan ber-IPS rendah: {overview.warnings.lowIpsAdvisees.map((a) => `${a.fullName} (IPS ${a.ips})`).join('; ')}
                </p>
              )}
            </div>

            <div className="card">
              <div className="card-header">
                <h2 className="card-title">Rekap Kehadiran per Kelas Ampu</h2>
              </div>
              {overview.attendanceByClass.map((c) => (
                <div key={c.classId} style={{ marginBottom: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                    <span>
                      <code>{c.courseCode}</code> {c.courseName}
                    </span>
                    <span>
                      {c.averageAttendancePercentage}% · {c.sessionCount} pertemuan
                    </span>
                  </div>
                  <div style={{ height: 10, borderRadius: 6, background: 'var(--bg-subtle)', border: '1px solid var(--border)', overflow: 'hidden' }}>
                    <div style={{ width: `${c.averageAttendancePercentage}%`, height: '100%', background: c.averageAttendancePercentage >= 75 ? 'var(--success)' : 'var(--warning)' }} />
                  </div>
                </div>
              ))}
              {overview.attendanceByClass.length === 0 && (
                <p style={{ fontSize: 13.5, color: 'var(--text-soft)', margin: 0 }}>Belum ada kelas ampu pada semester ini.</p>
              )}
            </div>
          </div>
        </section>
      </div>
    );
  }

  if (section === 'lecturer-schedule') {
    return (
      <section className="card">
        <div className="card-header">
          <h2 className="card-title">Jadwal Mengajar{overview.semesterCode ? ` — Semester ${overview.semesterCode}` : ''}</h2>
          <span className="badge badge-info">{overview.classes.length} kelas</span>
        </div>
        {overview.classes.length === 0 ? (
          <p style={{ fontSize: 13.5, color: 'var(--text-soft)' }}>Belum ada kelas yang diampu pada semester ini.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Hari & Jam</th>
                  <th>Mata Kuliah</th>
                  <th>Ruang</th>
                  <th>SKS</th>
                  <th>Peserta</th>
                  <th>Pertemuan</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {overview.classes.map((c) => {
                  const isToday = overview.todaySchedule.some((t) => t.classId === c.id);
                  return (
                    <tr key={c.id}>
                      <td>
                        {c.dayOfWeek ?? '-'} {c.startTime ?? ''}–{c.endTime ?? ''}
                        {isToday && <span className="badge badge-success" style={{ marginLeft: 6 }}>Hari ini</span>}
                      </td>
                      <td>
                        <code>{c.courseCode}</code> — <strong>{c.courseName}</strong>
                        <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>{c.className ?? ''} · Peran: {c.myRole ?? 'KOORDINATOR'}</div>
                      </td>
                      <td>{c.room ?? '-'}</td>
                      <td>{c.sks}</td>
                      <td>
                        {c.participantCount} / {c.capacity}
                      </td>
                      <td>{c.sessionCount} pertemuan</td>
                      <td>
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenAttendance(c.id)}>
                          Presensi
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    );
  }

  if (section === 'lecturer-classes') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        {overview.classes.length === 0 && (
          <section className="card">
            <p style={{ fontSize: 13.5, color: 'var(--text-soft)', margin: 0 }}>Belum ada kelas yang diampu pada semester ini.</p>
          </section>
        )}
        {overview.classes.map((c) => (
          <section className="card" key={c.id}>
            <div className="card-header">
              <div>
                <h2 className="card-title">
                  <code>{c.courseCode}</code> — {c.courseName} ({c.sks} SKS)
                </h2>
                <div style={{ fontSize: 12.5, color: 'var(--text-soft)', marginTop: 3 }}>
                  {c.dayOfWeek ?? '-'} {c.startTime ?? ''}–{c.endTime ?? ''} · {c.room ?? '-'} · {c.sessionCount} pertemuan · rata-rata kehadiran {c.averageAttendancePercentage}%
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenAttendance(c.id)}>
                  Presensi
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => onOpenGrading(c.id)}>
                  Nilai
                </button>
              </div>
            </div>
            {c.participants.length === 0 ? (
              <p style={{ fontSize: 13.5, color: 'var(--text-soft)' }}>Belum ada mahasiswa peserta KRS pada kelas ini.</p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>NIM</th>
                      <th>Mahasiswa</th>
                      <th>Kehadiran</th>
                      <th>Nilai</th>
                      <th>Status Nilai</th>
                      <th>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {c.participants.map((p) => (
                      <tr key={p.nim}>
                        <td>
                          <code>{p.nim}</code>
                        </td>
                        <td>
                          <strong>{p.fullName}</strong>
                          <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>
                            {p.studyProgramName ?? ''} · KRS: {p.krsApprovalStatus ?? '-'}
                          </div>
                        </td>
                        <td>
                          <span className={`badge ${p.eligibleForExam ? 'badge-success' : 'badge-warning'}`}>
                            {p.attendancePercentage}%{p.eligibleForExam ? ' · lolos syarat ujian' : ' · di bawah 75%'}
                          </span>
                        </td>
                        <td>{p.grade?.numericScore ?? '-'}{p.grade?.letterGrade ? ` (${p.grade.letterGrade})` : ''}</td>
                        <td>
                          <span className={`badge ${p.grade?.isGradeLocked ? 'badge-info' : 'badge-warning'}`}>
                            {p.grade ? (p.grade.isGradeLocked ? 'Terkunci' : 'Terbuka') : 'Belum dinilai'}
                          </span>
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onOpenAttendance(c.id, p.nim)}>
                              Presensi
                            </button>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onOpenGrading(c.id, p.nim)}>
                              Nilai
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        ))}
      </div>
    );
  }

  if (section === 'lecturer-advisees') {
    return (
      <section className="card">
        <div className="card-header">
          <h2 className="card-title">Bimbingan Akademik (Dosen PA)</h2>
          <span className="badge badge-info">{overview.advisees.length} anak bimbingan</span>
        </div>
        {overview.advisees.length === 0 ? (
          <p style={{ fontSize: 13.5, color: 'var(--text-soft)' }}>
            Belum ada mahasiswa bimbingan yang ditetapkan dengan Anda sebagai dosen PA.
          </p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>NIM & Nama</th>
                  <th>Program Studi</th>
                  <th>IPS / IPK</th>
                  <th>KRS Terakhir</th>
                  <th>Persetujuan PA</th>
                </tr>
              </thead>
              <tbody>
                {overview.advisees.map((a) => (
                  <tr key={a.nim}>
                    <td>
                      <code>{a.nim}</code> — <strong>{a.fullName}</strong>
                      <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>Status: {a.status}</div>
                    </td>
                    <td>{a.studyProgramName}</td>
                    <td>
                      {a.ips !== null ? `${a.ips} / ${a.ipk}` : '-'}
                      {a.ips !== null && a.ips < 2 && <span className="badge badge-warning" style={{ marginLeft: 6 }}>IPS rendah</span>}
                    </td>
                    <td>{a.krsStatus ? `${a.krsStatus} · ${a.krsTotalSks ?? 0} SKS` : 'Belum mengajukan'}</td>
                    <td>
                      {a.krsPendingApproval ? (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={approvingNim === a.nim}
                          onClick={() => void handleApproveKrs(a.nim)}
                        >
                          {approvingNim === a.nim ? 'Menyetujui...' : 'Setujui KRS'}
                        </button>
                      ) : a.krsStatus === 'DISETUJUI_PA' ? (
                        <span className="badge badge-success">Sudah disetujui</span>
                      ) : (
                        <span className="badge badge-neutral">-</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    );
  }

  // lecturer-profile
  const pf = profileData;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <section className="grid-2">
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Profil Dosen (SIMPEG)</h2>
            <a className="btn btn-secondary btn-sm" href="http://localhost:3101">
              Buka SIMPEG
            </a>
          </div>
          <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
            {avatar}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13.5 }}>
              <div style={{ fontWeight: 800, fontSize: 16 }}>{profile.fullNameWithTitles}</div>
              <div>NIDN/NIP: <code>{profile.nidnOrNip ?? '-'}</code></div>
              <div>Email: {profile.email ?? '-'}</div>
              <div>Homebase: {profile.homebaseUnitName ?? '-'}</div>
              <div>
                Status pegawai: <span className="badge badge-success">{profile.employmentStatus ?? '-'}</span>
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-soft)' }}>
                {profile.photoUrl
                  ? 'Foto profil dibaca dari SIMPEG dan hanya dapat diganti lewat akun SIMPEG Anda.'
                  : 'Foto profil belum ada di SIMPEG. Unggah pas foto lewat akun SIMPEG Anda agar tampil di sini.'}
              </div>
            </div>
          </div>
          <div className="table-wrap" style={{ marginTop: 16 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Jabatan Aktif</th>
                  <th>Unit Cakupan</th>
                  <th>No. SK</th>
                </tr>
              </thead>
              <tbody>
                {profile.activePositions.map((pos) => (
                  <tr key={`${pos.roleCode}-${pos.skNumber}`}>
                    <td>
                      <strong>{pos.positionName}</strong> <span className="badge badge-neutral">{pos.roleCode}</span>
                    </td>
                    <td>{pos.scopeUnitName}</td>
                    <td>
                      <code>{pos.skNumber}</code>
                    </td>
                  </tr>
                ))}
                {profile.activePositions.length === 0 && (
                  <tr>
                    <td colSpan={3}>Tidak ada jabatan aktif terdaftar di SIMPEG.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Realisasi Mengajar / BKD (SIMPEG)</h2>
            <span className="badge badge-info">{pf?.teachingSks ?? counts.teachingSks} SKS semester ini</span>
          </div>
          <p style={{ fontSize: 13, color: 'var(--text-soft)' }}>
            Realisasi berikut tersinkron dari SIMPEG setiap presensi disimpan. Foto profil tidak diunggah di SIAKAD;
            sumbernya pas foto SIMPEG.
          </p>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Semester</th>
                  <th>Mata Kuliah</th>
                  <th>SKS</th>
                  <th>Pertemuan Tersinkron</th>
                </tr>
              </thead>
              <tbody>
                {(pf?.bkdRealizations ?? []).map((b, i) => (
                  <tr key={`${b.courseCode}-${b.semesterCode}-${i}`}>
                    <td>{b.semesterCode ?? '-'}</td>
                    <td>
                      <code>{b.courseCode ?? '-'}</code>
                    </td>
                    <td>{b.sks ?? '-'}</td>
                    <td>{b.sessionsCompleted ?? '-'}</td>
                  </tr>
                ))}
                {(pf?.bkdRealizations ?? []).length === 0 && (
                  <tr>
                    <td colSpan={4}>Belum ada realisasi mengajar tersinkron ke SIMPEG. Simpan presensi kelas untuk mengirim realisasi.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
