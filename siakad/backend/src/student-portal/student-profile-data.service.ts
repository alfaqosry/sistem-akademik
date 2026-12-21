import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Optional,
} from '@nestjs/common';
import { SsoUserProfile } from '../auth/keycloak-auth.service';
import { SiakadDbProvider } from '../siakad-db.provider';

/** Field yang boleh diubah sendiri oleh mahasiswa. Field induk sengaja tidak termasuk. */
const EDITABLE_FIELDS = [
  'kkNumber', 'nik', 'gender', 'placeOfBirth', 'dateOfBirth', 'religion',
  'whatsappNumber', 'mobileNumber', 'email', 'citizenship', 'bpjsKisNumber',
  'addressStreet', 'rt', 'rw', 'hamlet', 'village', 'district', 'city', 'province',
  'postalCode', 'residenceType', 'transportation',
  'motherName', 'motherNik', 'motherDateOfBirth', 'motherEducation',
  'motherOccupation', 'motherIncome', 'fatherName', 'fatherNik',
  'fatherDateOfBirth', 'fatherEducation', 'fatherOccupation', 'fatherIncome',
  'familyContactPhone', 'nisn', 'diplomaNumber', 'diplomaDate', 'highSchoolOrigin',
  'isWorking', 'workplaceName', 'monthlyTakehomePay',
  'previousUniversity', 'previousFaculty', 'previousStudyProgram',
  'previousDegreeLevel', 'previousEntryStatus', 'previousEntrySemester',
  'previousEntryDate',
] as const;

/** Field induk yang hanya diverifikasi petugas, bukan diubah lewat form mahasiswa. */
const VERIFIED_FIELDS = [
  'fullName', 'studentNik', 'programStudy', 'faculty', 'degreeLevel',
  'advisorName', 'entryStatus', 'pddiktiStatus',
] as const;

export type EditableField = (typeof EDITABLE_FIELDS)[number];

export interface EditableProfileInput {
  [key: string]: string | number | boolean | null | undefined;
}

export interface ProfileDataRecord {
  nim: string;
  data: Record<string, string | number | boolean | null>;
  updatedAtIso: string | null;
  updatedBy: string | null;
}

export interface ProfileDocumentRecord {
  id: string;
  nim: string;
  documentType: string;
  fileName: string;
  contentType: string | null;
  fileSize: number | null;
  status: 'PENDING' | 'VERIFIED' | 'REJECTED';
  rejectionReason: string | null;
  uploadedAtIso: string;
  verifiedAtIso: string | null;
  verifiedBy: string | null;
  hasFile: boolean;
}

const ALLOWED_DOC_TYPES = ['PHOTO', 'KTP', 'KK', 'DIPLOMA', 'KIS', 'OTHER'];

const DB_TO_FIELD: Record<string, EditableField> = {
  kk_number: 'kkNumber', nik: 'nik', gender: 'gender', place_of_birth: 'placeOfBirth',
  date_of_birth: 'dateOfBirth', religion: 'religion', whatsapp_number: 'whatsappNumber',
  mobile_number: 'mobileNumber', email: 'email', citizenship: 'citizenship',
  bpjs_kis_number: 'bpjsKisNumber', address_street: 'addressStreet', rt: 'rt', rw: 'rw',
  hamlet: 'hamlet', village: 'village', district: 'district', city: 'city',
  province: 'province', postal_code: 'postalCode', residence_type: 'residenceType',
  transportation: 'transportation', mother_name: 'motherName', mother_nik: 'motherNik',
  mother_date_of_birth: 'motherDateOfBirth', mother_education: 'motherEducation',
  mother_occupation: 'motherOccupation', mother_income: 'motherIncome',
  father_name: 'fatherName', father_nik: 'fatherNik',
  father_date_of_birth: 'fatherDateOfBirth', father_education: 'fatherEducation',
  father_occupation: 'fatherOccupation', father_income: 'fatherIncome',
  family_contact_phone: 'familyContactPhone', nisn: 'nisn',
  diploma_number: 'diplomaNumber', diploma_date: 'diplomaDate',
  high_school_origin: 'highSchoolOrigin', is_working: 'isWorking',
  workplace_name: 'workplaceName', monthly_takehome_pay: 'monthlyTakehomePay',
  previous_university: 'previousUniversity', previous_faculty: 'previousFaculty',
  previous_study_program: 'previousStudyProgram', previous_degree_level: 'previousDegreeLevel',
  previous_entry_status: 'previousEntryStatus', previous_entry_semester: 'previousEntrySemester',
  previous_entry_date: 'previousEntryDate',
};

@Injectable()
export class StudentProfileDataService {
  constructor(
    @Optional() private readonly dbProvider?: SiakadDbProvider,
  ) {}

  private requirePool() {
    if (!this.dbProvider?.isEnabled()) {
      throw new BadRequestException('Database SIAKAD belum tersedia untuk data diri mahasiswa.');
    }
    return this.dbProvider.getPool();
  }

  private isStaff(caller?: SsoUserProfile): boolean {
    if (!caller) return false;
    const active = caller.activeRoleFamily?.trim().toUpperCase();
    if (active && ['SUPER_ADMIN', 'AKADEMIK', 'PRODI'].includes(active)) return true;
    const roles = caller.roles ?? [];
    return roles.some((r) =>
      ['SUPER_ADMIN', 'ADMIN_AKADEMIK', 'KABIRO', 'KABAG', 'KASUBAG',
        'KAPRODI', 'SEKPRODI', 'STAF_PRODI'].includes(r.toUpperCase()),
    );
  }

  /**
   * Mahasiswa hanya boleh mengakses data dirinya sendiri. Petugas boleh membaca
   * dan memverifikasi. Mode demo tanpa identitas tetap diizinkan untuk pratinjau.
   */
  assertAccess(caller: SsoUserProfile | undefined, nim: string, write: boolean): void {
    if (!caller) return;
    const tokenNim = caller.nim;
    const active = caller.activeRoleFamily?.trim().toUpperCase();
    const hasIdentity = Boolean(tokenNim || caller.employeeId || caller.sub || (caller.roles ?? []).length);
    if (!hasIdentity) return;
    if (active === 'MAHASISWA' || (tokenNim && !this.isStaff(caller))) {
      if (!tokenNim || tokenNim !== nim) {
        throw new ForbiddenException(
          write
            ? 'Akses ditolak: mahasiswa hanya boleh mengubah data dirinya sendiri.'
            : 'Akses ditolak: mahasiswa hanya boleh melihat data dirinya sendiri.',
        );
      }
      return;
    }
    if (this.isStaff(caller)) return;
    throw new ForbiddenException('Akses ditolak: peran Anda tidak boleh mengakses data diri ini.');
  }

  private mapRow(row: Record<string, unknown>): Record<string, string | number | boolean | null> {
    const data: Record<string, string | number | boolean | null> = {};
    for (const [column, field] of Object.entries(DB_TO_FIELD)) {
      const value = row[column];
      data[field] =
        value instanceof Date
          ? new Date(value.getTime() - value.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
          : (value as string | number | boolean | null) ?? null;
    }
    return data;
  }

  async getData(nim: string, caller?: SsoUserProfile): Promise<ProfileDataRecord> {
    this.assertAccess(caller, nim, false);
    const pool = this.requirePool();
    const { rows } = await pool.query(
      `SELECT * FROM academic.student_profile_data WHERE nim = $1`,
      [nim],
    );
    const row = rows[0];
    return {
      nim,
      data: row ? this.mapRow(row) : {},
      updatedAtIso: row?.updated_at ? new Date(row.updated_at).toISOString() : null,
      updatedBy: row?.updated_by ?? null,
    };
  }

  /** Data induk dibaca dari academic.students supaya form menampilkan nilai terkunci. */
  async getMasterFields(nim: string, caller?: SsoUserProfile): Promise<Record<string, string | null>> {
    this.assertAccess(caller, nim, false);
    const pool = this.requirePool();
    const { rows } = await pool.query<{
      nim: string; full_name: string; nik: string; prodi_name: string;
      faculty_name: string | null; degree_level: string; advisor_name: string | null;
      current_status: string; pddikti_status: string | null;
      admission_semester_name: string;
    }>(
      `SELECT s.nim, s.full_name, s.nik, sp.name AS prodi_name,
              NULL::varchar AS faculty_name, sp.degree_level,
              adv.full_name_with_titles AS advisor_name, s.current_status,
              NULL::varchar AS pddikti_status, adm.name AS admission_semester_name
       FROM academic.students s
       JOIN master.study_programs sp ON sp.id = s.study_program_id
       JOIN master.semesters adm ON adm.id = s.admission_semester_id
       LEFT JOIN integration.hris_employee_cache adv
         ON adv.external_employee_id = s.advisor_external_employee_id
       WHERE s.nim = $1 LIMIT 1`,
      [nim],
    );
    const r = rows[0];
    if (!r) throw new BadRequestException(`Mahasiswa dengan NIM ${nim} tidak ditemukan`);
    return {
      nim: r.nim,
      fullName: r.full_name,
      studentNik: r.nik,
      programStudy: r.prodi_name,
      faculty: r.faculty_name,
      degreeLevel: r.degree_level,
      advisorName: r.advisor_name,
      entryStatus: r.current_status,
      pddiktiStatus: r.pddikti_status ?? 'AKTIF',
      admissionSemester: r.admission_semester_name,
    };
  }

  async saveData(nim: string, input: EditableProfileInput, caller?: SsoUserProfile): Promise<ProfileDataRecord> {
    this.assertAccess(caller, nim, true);
    const current = await this.getData(nim, caller);
    const merged: Record<string, unknown> = { ...current.data };
    for (const field of EDITABLE_FIELDS) {
      if (Object.prototype.hasOwnProperty.call(input, field)) {
        merged[field] = input[field];
      }
    }
    this.validate(merged);

    const pool = this.requirePool();
    const columns = Object.entries(DB_TO_FIELD);
    const values = columns.map(([, field]) => this.toDbValue(merged[field]));
    const sets = columns
      .map(([column], i) => `${column} = $${i + 2}`)
      .join(', ');
    await pool.query(
      `INSERT INTO academic.student_profile_data (nim, ${columns.map(([c]) => c).join(', ')}, updated_by)
       VALUES ($1, ${columns.map((_, i) => `$${i + 2}`).join(', ')}, $${columns.length + 2})
       ON CONFLICT (nim) DO UPDATE SET ${sets}, updated_at = NOW(), updated_by = $${columns.length + 2}`,
      [nim, ...values, caller?.username ?? caller?.sub ?? 'mahasiswa'],
    );
    return this.getData(nim, caller);
  }

  private toDbValue(value: unknown): unknown {
    if (value === '' || value === undefined) return null;
    if (typeof value === 'number' || typeof value === 'boolean') return value;
    return value ?? null;
  }

  private validate(data: Record<string, unknown>): void {
    const nik = String(data.nik ?? '').trim();
    if (nik && !/^[0-9]{16}$/.test(nik)) {
      throw new BadRequestException('NIK harus 16 digit angka.');
    }
    const kk = String(data.kkNumber ?? '').trim();
    if (kk && !/^[0-9]{16}$/.test(kk)) {
      throw new BadRequestException('Nomor Kartu Keluarga harus 16 digit angka.');
    }
    const nisn = String(data.nisn ?? '').trim();
    if (nisn && !/^[0-9]{10}$/.test(nisn)) {
      throw new BadRequestException('NISN harus 10 digit angka.');
    }
    const motherNik = String(data.motherNik ?? '').trim();
    if (motherNik && !/^[0-9]{16}$/.test(motherNik)) {
      throw new BadRequestException('NIK Ibu harus 16 digit angka.');
    }
    const fatherNik = String(data.fatherNik ?? '').trim();
    if (fatherNik && !/^[0-9]{16}$/.test(fatherNik)) {
      throw new BadRequestException('NIK Ayah harus 16 digit angka.');
    }
    for (const field of ['motherIncome', 'fatherIncome', 'monthlyTakehomePay']) {
      const value = data[field];
      if (value != null && value !== '' && Number(value) < 0) {
        throw new BadRequestException(`${field} tidak boleh negatif.`);
      }
    }
  }

  async listDocuments(nim: string, caller?: SsoUserProfile): Promise<ProfileDocumentRecord[]> {
    this.assertAccess(caller, nim, false);
    const pool = this.requirePool();
    const { rows } = await pool.query(
      `SELECT id, nim, document_type, file_name, content_type, file_size, status,
              rejection_reason, uploaded_at, verified_at, verified_by,
              (file_data IS NOT NULL) AS has_file
       FROM academic.student_profile_documents WHERE nim = $1 ORDER BY document_type`,
      [nim],
    );
    return rows.map((r) => ({
      id: r.id,
      nim: r.nim,
      documentType: r.document_type,
      fileName: r.file_name,
      contentType: r.content_type,
      fileSize: r.file_size != null ? Number(r.file_size) : null,
      status: r.status,
      rejectionReason: r.rejection_reason,
      uploadedAtIso: new Date(r.uploaded_at).toISOString(),
      verifiedAtIso: r.verified_at ? new Date(r.verified_at).toISOString() : null,
      verifiedBy: r.verified_by,
      hasFile: Boolean(r.has_file),
    }));
  }

  async uploadDocument(
    nim: string,
    body: { documentType?: string; fileName?: string; contentType?: string; base64?: string },
    caller?: SsoUserProfile,
  ): Promise<ProfileDocumentRecord> {
    this.assertAccess(caller, nim, true);
    const type = String(body?.documentType ?? '').toUpperCase();
    if (!ALLOWED_DOC_TYPES.includes(type)) {
      throw new BadRequestException(`Jenis berkas tidak dikenal. Pilih: ${ALLOWED_DOC_TYPES.join(', ')}.`);
    }
    const fileName = String(body?.fileName ?? '').trim();
    if (!fileName) throw new BadRequestException('Nama berkas wajib diisi.');
    const base64 = String(body?.base64 ?? '');
    if (!base64) throw new BadRequestException('Isi berkas wajib diisi.');
    const buffer = Buffer.from(base64, 'base64');
    if (buffer.length === 0) throw new BadRequestException('Berkas kosong.');
    if (buffer.length > 5 * 1024 * 1024) {
      throw new BadRequestException('Ukuran berkas maksimal 5 MB.');
    }
    const contentType = String(body?.contentType ?? 'application/octet-stream');
    const allowedMime = ['image/jpeg', 'image/png', 'application/pdf'];
    if (!allowedMime.includes(contentType)) {
      throw new BadRequestException('Format berkas harus JPG, PNG, atau PDF.');
    }
    const pool = this.requirePool();
    await pool.query(
      `INSERT INTO academic.student_profile_documents
         (nim, document_type, file_name, content_type, storage_key, file_data, file_size, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'PENDING')
       ON CONFLICT (nim, document_type) DO UPDATE SET
         file_name = EXCLUDED.file_name, content_type = EXCLUDED.content_type,
         storage_key = EXCLUDED.storage_key, file_data = EXCLUDED.file_data,
         file_size = EXCLUDED.file_size, status = 'PENDING', rejection_reason = NULL,
         uploaded_at = NOW(), verified_at = NULL, verified_by = NULL`,
      [nim, type, fileName, contentType, `${nim}/${type}/${fileName}`, buffer, buffer.length],
    );
    return (await this.listDocuments(nim, caller)).find((d) => d.documentType === type)!;
  }

  /** Foto profil berstatus VERIFIED untuk disematkan di berkas cetak/unduhan resmi. */
  async getVerifiedPhotoFile(
    nim: string,
  ): Promise<{ buffer: Buffer; contentType: string } | null> {
    if (!this.dbProvider?.isEnabled()) return null;
    try {
      const { rows } = await this.dbProvider.getPool().query<{
        file_data: Buffer | null;
        content_type: string | null;
      }>(
        `SELECT file_data, content_type FROM academic.student_profile_documents
         WHERE nim = $1 AND document_type = 'PHOTO' AND status = 'VERIFIED'
         LIMIT 1`,
        [nim],
      );
      if (!rows[0]?.file_data) return null;
      return {
        buffer: rows[0].file_data,
        contentType: rows[0].content_type ?? 'image/jpeg',
      };
    } catch {
      return null;
    }
  }

  async getDocumentFile(
    nim: string,
    documentType: string,
    caller?: SsoUserProfile,
  ): Promise<{ buffer: Buffer; contentType: string; fileName: string }> {
    this.assertAccess(caller, nim, false);
    const pool = this.requirePool();
    const { rows } = await pool.query<{
      file_data: Buffer | null; content_type: string | null; file_name: string;
    }>(
      `SELECT file_data, content_type, file_name FROM academic.student_profile_documents
       WHERE nim = $1 AND document_type = $2`,
      [nim, documentType.toUpperCase()],
    );
    if (!rows[0]?.file_data) throw new BadRequestException('Berkas tidak ditemukan.');
    return {
      buffer: rows[0].file_data,
      contentType: rows[0].content_type ?? 'application/octet-stream',
      fileName: rows[0].file_name,
    };
  }

  async verifyDocument(
    nim: string,
    documentType: string,
    status: 'VERIFIED' | 'REJECTED',
    reason: string | null,
    caller?: SsoUserProfile,
  ): Promise<ProfileDocumentRecord> {
    const demoMode = String(process.env.KEYCLOAK_AUTH_REQUIRED ?? '').toLowerCase() !== 'true';
    if (!caller && !demoMode) {
      throw new ForbiddenException('Akses ditolak: hanya petugas akademik/prodi yang boleh memeriksa berkas.');
    }
    if (caller && !this.isStaff(caller)) {
      throw new ForbiddenException('Akses ditolak: hanya petugas akademik/prodi yang boleh memeriksa berkas.');
    }
    const pool = this.requirePool();
    const { rowCount } = await pool.query(
      `UPDATE academic.student_profile_documents
       SET status = $3, rejection_reason = $4, verified_at = NOW(), verified_by = $5
       WHERE nim = $1 AND document_type = $2`,
      [nim, documentType.toUpperCase(), status, reason, caller?.username ?? caller?.sub ?? 'petugas'],
    );
    if (!rowCount) throw new BadRequestException('Berkas tidak ditemukan.');
    return (await this.listDocuments(nim, caller)).find(
      (d) => d.documentType === documentType.toUpperCase(),
    )!;
  }

  /** Data untuk cetak KTM: hanya bila foto terverifikasi dan mahasiswa masih aktif. */
  async getCardData(nim: string, caller?: SsoUserProfile) {
    this.assertAccess(caller, nim, false);
    const master = await this.getMasterFields(nim, caller);
    const docs = await this.listDocuments(nim, caller);
    const photo = docs.find((d) => d.documentType === 'PHOTO');
    const active = ['AKTIF', 'KAMPUS_MERDEKA'].includes(String(master.entryStatus ?? '').toUpperCase());
    if (!photo || photo.status !== 'VERIFIED') {
      throw new ForbiddenException(
        'Foto profil belum terverifikasi. Unggah foto dan tunggu pemeriksaan petugas sebelum mencetak KTM.',
      );
    }
    if (!active) {
      throw new ForbiddenException('Status mahasiswa tidak aktif, kartu tidak dapat dicetak.');
    }
    return { master, photo };
  }
}

export const EDITABLE_PROFILE_FIELDS = EDITABLE_FIELDS;
export const VERIFIED_PROFILE_FIELDS = VERIFIED_FIELDS;
