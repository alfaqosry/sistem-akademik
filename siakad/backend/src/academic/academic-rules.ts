export type AttendanceStatus = 'HADIR' | 'IZIN' | 'SAKIT' | 'ALPHA';

export interface GradeConversion {
  letterGrade: string;
  gradePoint: number;
}

/**
 * Konversi nilai angka (0-100) ke huruf mutu & bobot SN-Dikti.
 */
export function scoreToGrade(numericScore: number): GradeConversion {
  if (numericScore < 0 || numericScore > 100 || Number.isNaN(numericScore)) {
    throw new Error('Nilai angka harus berada di antara 0 dan 100');
  }
  if (numericScore >= 85) return { letterGrade: 'A', gradePoint: 4.0 };
  if (numericScore >= 80) return { letterGrade: 'A-', gradePoint: 3.75 };
  if (numericScore >= 75) return { letterGrade: 'B+', gradePoint: 3.5 };
  if (numericScore >= 70) return { letterGrade: 'B', gradePoint: 3.0 };
  if (numericScore >= 65) return { letterGrade: 'B-', gradePoint: 2.75 };
  if (numericScore >= 60) return { letterGrade: 'C+', gradePoint: 2.5 };
  if (numericScore >= 55) return { letterGrade: 'C', gradePoint: 2.0 };
  if (numericScore >= 40) return { letterGrade: 'D', gradePoint: 1.0 };
  return { letterGrade: 'E', gradePoint: 0.0 };
}

/**
 * Batas maksimal pengambilan SKS semester berikutnya berdasarkan IPS (SN-Dikti).
 */
export function maxSksFromIps(ips: number): number {
  if (ips >= 3.0) return 24;
  if (ips >= 2.5) return 21;
  if (ips >= 2.0) return 18;
  return 15;
}

export function calculateAttendancePercentage(
  statuses: AttendanceStatus[],
  minPercent = 75,
): { totalSessions: number; attendedSessions: number; percentage: number; eligibleForExam: boolean; minPercent: number } {
  const totalSessions = statuses.length;
  if (totalSessions === 0) {
    return { totalSessions: 0, attendedSessions: 0, percentage: 100, eligibleForExam: true, minPercent };
  }
  const attendedSessions = statuses.filter((s) => s === 'HADIR').length;
  const percentage = Number(((attendedSessions / totalSessions) * 100).toFixed(2));
  return {
    totalSessions,
    attendedSessions,
    percentage,
    eligibleForExam: percentage >= minPercent,
    minPercent,
  };
}

// ---- Fase 2: bentrok jadwal, MK ganda, dan evaluasi studi ----------------

export interface ScheduleLike {
  courseCode?: string;
  dayOfWeek?: string | null;
  startTime?: string | null;
  endTime?: string | null;
}

function timeToMinutes(value: string): number {
  const [h, m] = value.slice(0, 5).split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

export function schedulesOverlap(a: ScheduleLike, b: ScheduleLike): boolean {
  if (!a.dayOfWeek || !b.dayOfWeek || a.dayOfWeek !== b.dayOfWeek) return false;
  if (!a.startTime || !a.endTime || !b.startTime || !b.endTime) return false;
  return (
    timeToMinutes(a.startTime) < timeToMinutes(b.endTime) &&
    timeToMinutes(b.startTime) < timeToMinutes(a.endTime)
  );
}

export function findScheduleConflicts<T extends ScheduleLike>(classes: T[]): Array<[T, T]> {
  const conflicts: Array<[T, T]> = [];
  for (let i = 0; i < classes.length; i++) {
    for (let j = i + 1; j < classes.length; j++) {
      if (schedulesOverlap(classes[i], classes[j])) {
        conflicts.push([classes[i], classes[j]]);
      }
    }
  }
  return conflicts;
}

export function findDuplicateCourseCodes<T extends ScheduleLike>(classes: T[]): string[] {
  const seen = new Set<string>();
  const dupes = new Set<string>();
  for (const c of classes) {
    const code = (c.courseCode ?? '').toUpperCase();
    if (!code) continue;
    if (seen.has(code)) dupes.add(code);
    seen.add(code);
  }
  return Array.from(dupes);
}

export type StudyOutcome = 'BAIK' | 'PERLU_PERHATIAN' | 'TERANCAM_DO';

export function evaluateStudy(input: {
  ips: number;
  ipk: number;
  semestersTaken: number;
  maxStudySemesters: number;
  cumulativeSks: number;
  requiredSks?: number | null;
}): { outcome: StudyOutcome; reasons: string[] } {
  const reasons: string[] = [];
  let outcome: StudyOutcome = 'BAIK';

  const bump = (level: StudyOutcome) => {
    const rank: Record<StudyOutcome, number> = { BAIK: 0, PERLU_PERHATIAN: 1, TERANCAM_DO: 2 };
    if (rank[level] > rank[outcome]) outcome = level;
  };

  if (input.ipk < 2.0) {
    reasons.push(`IPK ${input.ipk.toFixed(2)} di bawah 2,00`);
    bump('TERANCAM_DO');
  } else if (input.ipk < 2.5) {
    reasons.push(`IPK ${input.ipk.toFixed(2)} di bawah 2,50, perlu bimbingan PA`);
    bump('PERLU_PERHATIAN');
  }

  if (input.ips > 0 && input.ips < 2.0) {
    reasons.push(`IPS semester ini ${input.ips.toFixed(2)} sangat rendah`);
    bump('TERANCAM_DO');
  } else if (input.ips > 0 && input.ips < 2.5) {
    reasons.push(`IPS semester ini ${input.ips.toFixed(2)} di bawah 2,50`);
    bump('PERLU_PERHATIAN');
  }

  const remaining = input.maxStudySemesters - input.semestersTaken;
  if (remaining <= 1 && input.maxStudySemesters > 0) {
    reasons.push(
      `Sisa masa studi tinggal ${Math.max(remaining, 0)} semester dari batas ${input.maxStudySemesters} semester`,
    );
    bump('TERANCAM_DO');
  } else if (remaining === 2) {
    reasons.push(`Sisa masa studi tinggal 2 semester dari batas ${input.maxStudySemesters} semester`);
    bump('PERLU_PERHATIAN');
  }

  if (input.requiredSks != null && input.requiredSks > 0) {
    const remainingSks = input.requiredSks - input.cumulativeSks;
    if (remaining > 0 && remainingSks / remaining > 24) {
      reasons.push(
        `Sisa ${remainingSks} SKS harus ditempuh dalam ${remaining} semester (lebih dari 24 SKS per semester)`,
      );
      bump('TERANCAM_DO');
    }
  }

  if (reasons.length === 0) {
    reasons.push('IPS/IPK dan sisa masa studi masih dalam batas aman');
  }

  return { outcome, reasons };
}
