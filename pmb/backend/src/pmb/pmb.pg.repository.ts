import {
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
} from '@nestjs/common';
import { Pool } from 'pg';
import {
  AdmissionPath,
  AdmissionWave,
  ApplicantDocument,
  ApplicantRecord,
  DocumentType,
  SelectionStatus,
  VerificationStatus,
} from './pmb.types';

interface WaveRow {
  id: string;
  code: string;
  name: string;
  academic_semester_code: string;
  registration_fee: string;
  reregistration_fee: string;
  open_at: Date;
  close_at: Date;
  is_active: boolean;
}

interface ApplicantRow {
  id: string;
  wave_id: string;
  wave_code: string;
  academic_semester_code: string;
  registration_no: string;
  admission_path: AdmissionPath;
  target_prodi_code: string;
  target_prodi_name: string;
  nik: string;
  nisn: string | null;
  full_name: string;
  email: string;
  mother_maiden_name: string;
  selection_status: SelectionStatus;
  form_invoice_number: string | null;
  form_fee_paid: boolean;
  reregistration_invoice_number: string | null;
  reregistration_fee_paid: boolean;
  assigned_nim: string | null;
  created_at: Date;
  updated_at: Date;
}

interface DocumentRow {
  id: string;
  applicant_id: string;
  doc_type: DocumentType;
  object_storage_key: string;
  verification_status: VerificationStatus;
  uploaded_at: Date;
}

@Injectable()
export class PmbPgRepository implements OnModuleDestroy {
  private readonly pool: Pool | null;

  constructor() {
    const connectionString = process.env.PMB_DATABASE_URL;
    this.pool = connectionString ? new Pool({ connectionString }) : null;
  }

  isEnabled(): boolean {
    return this.pool !== null;
  }

  async onModuleDestroy() {
    if (this.pool) {
      await this.pool.end();
    }
  }

  private getPool(): Pool {
    if (!this.pool) {
      throw new Error('PMB_DATABASE_URL belum dikonfigurasi');
    }
    return this.pool;
  }

  async listWaves(): Promise<AdmissionWave[]> {
    const { rows } = await this.getPool().query<WaveRow>(
      'SELECT * FROM pmb.admission_waves ORDER BY open_at DESC',
    );
    return rows.map((r) => this.mapWaveRow(r));
  }

  async createWave(input: {
    code: string;
    name: string;
    academicSemesterCode: string;
    registrationFee?: number;
    reregistrationFee?: number;
    openAtIso?: string;
    closeAtIso?: string;
  }): Promise<AdmissionWave> {
    const existing = await this.getPool().query(
      'SELECT id FROM pmb.admission_waves WHERE code = $1',
      [input.code],
    );
    if (existing.rows[0]) {
      throw new ConflictException(`Kode gelombang ${input.code} sudah terdaftar`);
    }

    const { rows } = await this.getPool().query<WaveRow>(
      `INSERT INTO pmb.admission_waves (
         code, name, academic_semester_code, registration_fee, reregistration_fee,
         open_at, close_at, is_active
       )
       VALUES ($1, $2, $3, $4, $5, $6::timestamptz, $7::timestamptz, TRUE)
       RETURNING *`,
      [
        input.code,
        input.name,
        input.academicSemesterCode,
        input.registrationFee ?? 250000,
        input.reregistrationFee ?? 4500000,
        input.openAtIso ?? new Date().toISOString(),
        input.closeAtIso ?? new Date(Date.now() + 30 * 86400_000).toISOString(),
      ],
    );
    return this.mapWaveRow(rows[0]);
  }

  async listApplicants(): Promise<ApplicantRecord[]> {
    const { rows } = await this.getPool().query<ApplicantRow>(
      `SELECT a.*, w.code AS wave_code, w.academic_semester_code
       FROM pmb.applicants a
       JOIN pmb.admission_waves w ON w.id = a.wave_id
       ORDER BY a.created_at DESC`,
    );

    const results: ApplicantRecord[] = [];
    for (const row of rows) {
      const docs = await this.listDocumentsForApplicant(row.id);
      results.push(this.mapApplicantRow(row, docs));
    }
    return results;
  }

  async getApplicant(registrationNo: string): Promise<ApplicantRecord> {
    const { rows } = await this.getPool().query<ApplicantRow>(
      `SELECT a.*, w.code AS wave_code, w.academic_semester_code
       FROM pmb.applicants a
       JOIN pmb.admission_waves w ON w.id = a.wave_id
       WHERE a.registration_no = $1
       LIMIT 1`,
      [registrationNo],
    );

    if (!rows[0]) {
      throw new NotFoundException(
        `Pendaftar dengan nomor ${registrationNo} tidak ditemukan`,
      );
    }

    const docs = await this.listDocumentsForApplicant(rows[0].id);
    return this.mapApplicantRow(rows[0], docs);
  }

  async createApplicant(input: {
    waveCode?: string;
    admissionPath: AdmissionPath;
    targetProdiCode: string;
    targetProdiName: string;
    nik: string;
    nisn?: string;
    fullName: string;
    email: string;
    motherMaidenName: string;
  }): Promise<{ applicant: ApplicantRecord; registrationFee: number }> {
    const waveRes = input.waveCode
      ? await this.getPool().query<WaveRow>(
          'SELECT * FROM pmb.admission_waves WHERE code = $1 AND is_active = TRUE LIMIT 1',
          [input.waveCode],
        )
      : await this.getPool().query<WaveRow>(
          'SELECT * FROM pmb.admission_waves WHERE is_active = TRUE ORDER BY open_at DESC LIMIT 1',
        );

    const wave = waveRes.rows[0];
    if (!wave) {
      throw new NotFoundException('Gelombang pendaftaran aktif tidak ditemukan');
    }

    const countRes = await this.getPool().query<{ total: string }>(
      'SELECT COUNT(*)::text AS total FROM pmb.applicants',
    );
    const nextSeq = String(Number(countRes.rows[0].total) + 1).padStart(4, '0');
    const year = wave.academic_semester_code.slice(0, 4);
    const registrationNo = `PMB-${year}-${nextSeq}`;
    const formInvoiceNumber = `INV-PMB-FORM-${nextSeq}`;

    await this.getPool().query(
      `INSERT INTO pmb.applicants (
         wave_id, registration_no, admission_path, target_prodi_code, target_prodi_name,
         nik, nisn, full_name, email, mother_maiden_name, selection_status, form_invoice_number
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'PENDAFTAR', $11)`,
      [
        wave.id,
        registrationNo,
        input.admissionPath,
        input.targetProdiCode,
        input.targetProdiName,
        input.nik,
        input.nisn ?? null,
        input.fullName,
        input.email,
        input.motherMaidenName,
        formInvoiceNumber,
      ],
    );

    const applicant = await this.getApplicant(registrationNo);
    return {
      applicant,
      registrationFee: Number(wave.registration_fee),
    };
  }

  async upsertDocument(
    registrationNo: string,
    docType: DocumentType,
    objectStorageKey: string,
    verificationStatus: VerificationStatus,
  ): Promise<ApplicantRecord> {
    const applicant = await this.getApplicant(registrationNo);
    const existingRes = await this.getPool().query<{ id: string }>(
      'SELECT id FROM pmb.applicant_documents WHERE applicant_id = $1 AND doc_type = $2 LIMIT 1',
      [applicant.id, docType],
    );

    if (existingRes.rows[0]) {
      await this.getPool().query(
        `UPDATE pmb.applicant_documents
         SET object_storage_key = $1, verification_status = $2, uploaded_at = NOW()
         WHERE id = $3`,
        [objectStorageKey, verificationStatus, existingRes.rows[0].id],
      );
    } else {
      await this.getPool().query(
        `INSERT INTO pmb.applicant_documents (
           applicant_id, doc_type, object_storage_key, verification_status
         )
         VALUES ($1, $2, $3, $4)`,
        [applicant.id, docType, objectStorageKey, verificationStatus],
      );
    }

    await this.getPool().query(
      'UPDATE pmb.applicants SET updated_at = NOW() WHERE id = $1',
      [applicant.id],
    );
    return this.getApplicant(registrationNo);
  }

  async setSelectionDecision(
    registrationNo: string,
    selectionStatus: SelectionStatus,
    reregistrationInvoiceNumber: string | null,
  ): Promise<{ applicant: ApplicantRecord; reregistrationFee: number }> {
    const current = await this.getApplicant(registrationNo);
    const waveRes = await this.getPool().query<{ reregistration_fee: string }>(
      'SELECT reregistration_fee FROM pmb.admission_waves WHERE id = $1 LIMIT 1',
      [current.waveId],
    );

    await this.getPool().query(
      `UPDATE pmb.applicants
       SET selection_status = $1,
           reregistration_invoice_number = COALESCE($2, reregistration_invoice_number),
           updated_at = NOW()
       WHERE registration_no = $3`,
      [selectionStatus, reregistrationInvoiceNumber, registrationNo],
    );

    const updated = await this.getApplicant(registrationNo);
    return {
      applicant: updated,
      reregistrationFee: Number(waveRes.rows[0]?.reregistration_fee ?? 4500000),
    };
  }

  async markInvoicePaidFromWebhook(
    invoiceNumber: string,
    payerRef: string,
  ): Promise<ApplicantRecord | null> {
    const { rows } = await this.getPool().query<{ registration_no: string; form_invoice_number: string | null; reregistration_invoice_number: string | null }>(
      `SELECT registration_no, form_invoice_number, reregistration_invoice_number
       FROM pmb.applicants
       WHERE registration_no = $1
          OR form_invoice_number = $2
          OR reregistration_invoice_number = $2
       LIMIT 1`,
      [payerRef, invoiceNumber],
    );

    if (!rows[0]) {
      return null;
    }

    const row = rows[0];
    if (row.form_invoice_number === invoiceNumber) {
      await this.getPool().query(
        'UPDATE pmb.applicants SET form_fee_paid = TRUE, updated_at = NOW() WHERE registration_no = $1',
        [row.registration_no],
      );
    }
    if (row.reregistration_invoice_number === invoiceNumber) {
      await this.getPool().query(
        'UPDATE pmb.applicants SET reregistration_fee_paid = TRUE, updated_at = NOW() WHERE registration_no = $1',
        [row.registration_no],
      );
    }

    return this.getApplicant(row.registration_no);
  }

  async markReregFeePaid(registrationNo: string): Promise<void> {
    await this.getPool().query(
      'UPDATE pmb.applicants SET reregistration_fee_paid = TRUE, updated_at = NOW() WHERE registration_no = $1',
      [registrationNo],
    );
  }

  async setAssignedNim(registrationNo: string, nim: string): Promise<ApplicantRecord> {
    await this.getPool().query(
      `UPDATE pmb.applicants
       SET assigned_nim = $1, selection_status = 'TERDAFTAR_NIM', updated_at = NOW()
       WHERE registration_no = $2`,
      [nim, registrationNo],
    );
    return this.getApplicant(registrationNo);
  }

  private async listDocumentsForApplicant(applicantId: string): Promise<ApplicantDocument[]> {
    const { rows } = await this.getPool().query<DocumentRow>(
      'SELECT * FROM pmb.applicant_documents WHERE applicant_id = $1 ORDER BY uploaded_at ASC',
      [applicantId],
    );
    return rows.map((d) => ({
      id: d.id,
      docType: d.doc_type,
      objectStorageKey: d.object_storage_key,
      verificationStatus: d.verification_status,
      uploadedAtIso: d.uploaded_at.toISOString(),
    }));
  }

  private mapWaveRow(r: WaveRow): AdmissionWave {
    return {
      id: r.id,
      code: r.code,
      name: r.name,
      academicSemesterCode: r.academic_semester_code,
      registrationFee: Number(r.registration_fee),
      reregistrationFee: Number(r.reregistration_fee),
      openAtIso: r.open_at.toISOString(),
      closeAtIso: r.close_at.toISOString(),
      isActive: r.is_active,
    };
  }

  private mapApplicantRow(r: ApplicantRow, documents: ApplicantDocument[]): ApplicantRecord {
    return {
      id: r.id,
      waveId: r.wave_id,
      waveCode: r.wave_code,
      academicSemesterCode: r.academic_semester_code,
      registrationNo: r.registration_no,
      admissionPath: r.admission_path,
      targetProdiCode: r.target_prodi_code,
      targetProdiName: r.target_prodi_name,
      nik: r.nik,
      nisn: r.nisn ?? undefined,
      fullName: r.full_name,
      email: r.email,
      motherMaidenName: r.mother_maiden_name,
      selectionStatus: r.selection_status,
      formInvoiceNumber: r.form_invoice_number,
      formFeePaid: r.form_fee_paid,
      reregistrationInvoiceNumber: r.reregistration_invoice_number,
      reregistrationFeePaid: r.reregistration_fee_paid,
      assignedNim: r.assigned_nim,
      documents,
      createdAtIso: r.created_at.toISOString(),
      updatedAtIso: r.updated_at.toISOString(),
    };
  }
}
