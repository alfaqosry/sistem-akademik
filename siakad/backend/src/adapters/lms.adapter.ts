import { Injectable } from '@nestjs/common';
import { LmsMode } from '../siakad.types';

export interface LmsEnrollmentResult {
  lmsMode: LmsMode;
  classOfferingId: string;
  externalCourseId: string;
  enrolledStudentNim: string;
  syncedAtIso: string;
}

@Injectable()
export class LmsAdapter {
  private readonly mode: LmsMode =
    (process.env.LMS_MODE as LmsMode) ?? 'GOOGLE_CLASSROOM';

  getMode(): LmsMode {
    return this.mode;
  }

  async enrollStudentToClass(
    classOfferingId: string,
    courseCode: string,
    studentNim: string,
  ): Promise<LmsEnrollmentResult> {
    const prefix = this.mode === 'GOOGLE_CLASSROOM' ? 'gcr' : 'lms-int';
    return {
      lmsMode: this.mode,
      classOfferingId,
      externalCourseId: `${prefix}-${courseCode.toLowerCase()}`,
      enrolledStudentNim: studentNim,
      syncedAtIso: new Date().toISOString(),
    };
  }
}
