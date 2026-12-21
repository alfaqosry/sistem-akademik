import { Injectable, Optional, ServiceUnavailableException } from '@nestjs/common';
import { AdmissionPath } from '../pmb/pmb.types';

export interface SiakadEnrollRequest {
  registrationNo: string;
  admissionPath: AdmissionPath;
  academicSemesterCode: string;
  targetProdiCode: string;
  targetProdiName: string;
  nik: string;
  nisn?: string;
  fullName: string;
  email: string;
  motherMaidenName: string;
}

export interface SiakadEnrollResponse {
  nim: string;
  fullName: string;
  studyProgramCode: string;
  academicSemesterCode: string;
  enrolledAtIso: string;
}

@Injectable()
export class SiakadRestClient {
  constructor(
    @Optional() private readonly baseUrlOverride?: string,
    @Optional() private readonly apiKeyOverride?: string,
  ) {}

  private getBaseUrl(): string {
    return (
      this.baseUrlOverride ??
      process.env.SIAKAD_REST_API_URL ??
      'http://localhost:4001/api/v1'
    );
  }

  private getApiKey(): string {
    return (
      this.apiKeyOverride ??
      process.env.SERVICE_API_KEY ??
      'kampus-internal-rest-key'
    );
  }

  async enrollStudentFromPmb(
    payload: SiakadEnrollRequest,
  ): Promise<SiakadEnrollResponse> {
    const url = `${this.getBaseUrl()}/students/enroll-from-pmb`;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-service-api-key': this.getApiKey(),
        },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(`HTTP ${res.status}: ${text}`);
      }
      return (await res.json()) as SiakadEnrollResponse;
    } catch (error) {
      throw new ServiceUnavailableException(
        `Gagal mengirim mahasiswa baru ke REST API SIAKAD (${url}): ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
  }
}
