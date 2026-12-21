import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateAttendancePercentage,
  evaluateStudy,
  findDuplicateCourseCodes,
  findScheduleConflicts,
  schedulesOverlap,
} from './academic-rules';

test('bentrok jadwal hanya bila hari sama dan jam tumpang tindih', () => {
  const a = { dayOfWeek: 'SENIN', startTime: '08:00', endTime: '10:30' };
  assert.equal(schedulesOverlap(a, { dayOfWeek: 'SENIN', startTime: '09:00', endTime: '11:00' }), true);
  assert.equal(schedulesOverlap(a, { dayOfWeek: 'SENIN', startTime: '10:30', endTime: '12:00' }), false);
  assert.equal(schedulesOverlap(a, { dayOfWeek: 'SELASA', startTime: '08:00', endTime: '10:30' }), false);
  assert.equal(schedulesOverlap(a, { dayOfWeek: 'SENIN', startTime: null, endTime: null }), false);

  const conflicts = findScheduleConflicts([
    { courseCode: 'IF101', ...a },
    { courseCode: 'IF102', dayOfWeek: 'SENIN', startTime: '09:30', endTime: '12:00' },
    { courseCode: 'IF103', dayOfWeek: 'RABU', startTime: '08:00', endTime: '10:00' },
  ]);
  assert.equal(conflicts.length, 1);
  assert.deepEqual(findDuplicateCourseCodes([{ courseCode: 'IF101' }, { courseCode: 'IF101' }, { courseCode: 'IF102' }]), ['IF101']);
});

test('batas kehadiran minimal mengikuti setelan, bukan selalu 75', () => {
  const statuses = ['HADIR', 'HADIR', 'HADIR', 'ALPHA'] as const;
  assert.equal(calculateAttendancePercentage([...statuses], 75).eligibleForExam, true);
  assert.equal(calculateAttendancePercentage([...statuses], 80).eligibleForExam, false);
  assert.equal(calculateAttendancePercentage([...statuses], 80).minPercent, 80);
});

test('evaluasi studi memberi peringatan dini tanpa otomatis DO', () => {
  assert.equal(
    evaluateStudy({ ips: 3.8, ipk: 3.65, semestersTaken: 1, maxStudySemesters: 14, cumulativeSks: 20 }).outcome,
    'BAIK',
  );

  const warning = evaluateStudy({ ips: 2.2, ipk: 2.4, semestersTaken: 6, maxStudySemesters: 14, cumulativeSks: 80 });
  assert.equal(warning.outcome, 'PERLU_PERHATIAN');
  assert.ok(warning.reasons.length >= 2);

  const danger = evaluateStudy({ ips: 1.8, ipk: 1.9, semestersTaken: 13, maxStudySemesters: 14, cumulativeSks: 90 });
  assert.equal(danger.outcome, 'TERANCAM_DO');
  assert.ok(danger.reasons.some((r) => r.includes('IPK')));
  assert.ok(danger.reasons.some((r) => r.includes('masa studi')));
});
