import { BadRequestException, Injectable, NotFoundException, OnModuleDestroy } from '@nestjs/common';
import { Pool } from 'pg';
import {
  AssignPositionDto,
  CreateEmployeeDto,
  DocVerificationStatus,
  EmployeeCompensationDto,
  EmployeeDocType,
  EmployeeDocumentDto,
  EmployeeMultiRoleProfile,
  EmploymentStatus,
  GeneratePayrollDto,
  OrgUnitDto,
  OrgUnitType,
  PayrollSlipDto,
  PayrollSlipStatus,
  PositionAllowanceTariffDto,
  PositionMasterDto,
  ScopeType,
  ScopedRoleClaim,
  TeachingRealizationDto,
  UpdateAssignmentSalaryDto,
  UpdateAssignmentTupoksiDto,
  UpdateEmployeeProfileDto,
  UpsertEmployeeCompensationDto,
  UpsertOrgUnitDto,
  UpsertPositionAllowanceTariffDto,
  UpsertPositionMasterDto,
} from './hris.types';
import {
  buildAutoCompensationInput,
  buildSkSalaryBreakdown,
  effectiveAssignmentAmounts,
  computeCompensationTotals,
  computeSlipBreakdown,
  formatSlipNumber,
} from './hris.payroll.helper';

interface EmployeeRow {
  uuid: string;
  external_code: string | null;
  full_name_with_titles: string;
  nidn_nidk_nuptk: string | null;
  nip: string | null;
  nik: string | null;
  nuptk: string | null;
  npwp: string | null;
  email: string | null;
  phone_number: string | null;
  place_of_birth: string | null;
  date_of_birth: string | null;
  gender: 'L' | 'P' | null;
  religion: string | null;
  marital_status: string | null;
  address: string | null;
  employee_kind: 'DOSEN' | 'TENDIK';
  employment_type: string | null;
  academic_rank: string | null;
  golongan_pangkat: string | null;
  highest_education: string | null;
  study_field: string | null;
  serdos_number: string | null;
  bpjs_kesehatan: string | null;
  bpjs_ketenagakerjaan: string | null;
  bank_name: string | null;
  bank_account_number: string | null;
  bank_account_holder: string | null;
  photo_object_key: string | null;
  photo_doc_id: string | null;
  doc_count: string;
  verified_doc_count: string;
  employment_status: EmploymentStatus;
  homebase_code: string | null;
  homebase_name: string | null;
}

interface AssignmentRow {
  assignment_id: string;
  role_code: string;
  position_code: string;
  position_name: string;
  sk_number: string;
  scope_type: ScopedRoleClaim['scopeType'];
  scope_unit_code: string | null;
  scope_unit_name: string | null;
  start_date: string;
  end_date: string | null;
  tupoksi_json: string[] | null;
  considering_notes: string | null;
  legal_basis: string | null;
  signer_name: string | null;
  signer_title: string | null;
  signer_nip: string | null;
  is_primary_salary: boolean;
  base_salary_amount: string | null;
  allowance_amount: string | null;
  position_is_structural: boolean;
  tariff_base_salary_suggestion: string | null;
  tariff_structural_allowance: string | null;
}

interface DocumentRow {
  id: string;
  employee_key: string;
  doc_type: EmployeeDocType;
  title: string;
  document_number: string | null;
  issuer: string | null;
  issued_date: string | null;
  file_name: string;
  content_type: string;
  file_size: number;
  object_storage_key: string;
  verification_status: DocVerificationStatus;
  notes: string | null;
  uploaded_at: string;
}

const EMPLOYEE_SELECT_SQL = `
  SELECT e.id::text AS uuid,
         e.external_code,
         e.full_name_with_titles,
         e.nidn_nidk_nuptk,
         e.nip,
         e.nik,
         e.nuptk,
         e.npwp,
         COALESCE(e.email, iu.email) AS email,
         e.phone_number,
         e.place_of_birth,
         e.date_of_birth::text AS date_of_birth,
         e.gender,
         e.religion,
         e.marital_status,
         e.address,
         e.employee_kind,
         e.employment_type,
         e.academic_rank,
         e.golongan_pangkat,
         e.highest_education,
         e.study_field,
         e.serdos_number,
         e.bpjs_kesehatan,
         e.bpjs_ketenagakerjaan,
         e.bank_name,
         e.bank_account_number,
         e.bank_account_holder,
         e.photo_object_key,
         (
           SELECT d.id::text FROM hris.employee_documents d
           WHERE d.employee_id = e.id AND d.doc_type = 'PAS_FOTO'
           ORDER BY d.uploaded_at DESC LIMIT 1
         ) AS photo_doc_id,
         (
           SELECT COUNT(*)::text FROM hris.employee_documents d
           WHERE d.employee_id = e.id
         ) AS doc_count,
         (
           SELECT COUNT(*)::text FROM hris.employee_documents d
           WHERE d.employee_id = e.id AND d.verification_status = 'TERVERIFIKASI'
         ) AS verified_doc_count,
         e.employment_status,
         u.code AS homebase_code,
         u.name AS homebase_name
  FROM hris.employees e
  LEFT JOIN iam.users iu ON iu.id = e.user_id
  LEFT JOIN hris.org_units u ON u.id = e.homebase_unit_id
`;

@Injectable()
export class HrisPgRepository implements OnModuleDestroy {
  private readonly pool: Pool | null;

  constructor() {
    const connectionString = process.env.HRIS_DATABASE_URL;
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
      throw new Error('HRIS_DATABASE_URL belum dikonfigurasi');
    }
    return this.pool;
  }

  async listOrgUnits(): Promise<OrgUnitDto[]> {
    const { rows } = await this.getPool().query<{
      id: string;
      code: string;
      name: string;
      unit_type: OrgUnitType;
      parent_id: string | null;
      parent_code: string | null;
      parent_name: string | null;
      description: string | null;
      sort_order: number | null;
      is_active: boolean | null;
    }>(
      `SELECT ou.id::text,
              ou.code,
              ou.name,
              ou.unit_type,
              ou.parent_id::text,
              parent.code AS parent_code,
              parent.name AS parent_name,
              ou.description,
              ou.sort_order,
              ou.is_active
       FROM hris.org_units ou
       LEFT JOIN hris.org_units parent ON parent.id = ou.parent_id
       ORDER BY COALESCE(ou.sort_order, 100) ASC, ou.unit_type ASC, ou.name ASC`,
    );

    return rows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      unitType: r.unit_type,
      parentId: r.parent_id,
      parentCode: r.parent_code,
      parentName: r.parent_name,
      description: r.description,
      sortOrder: r.sort_order ?? 100,
      isActive: r.is_active ?? true,
    }));
  }

  async upsertOrgUnit(input: UpsertOrgUnitDto): Promise<OrgUnitDto> {
    const code = input.code.trim();
    if (!code || !input.name?.trim()) {
      throw new BadRequestException('Kode unit dan nama unit wajib diisi.');
    }
    const parentCode = input.parentCode?.trim() || null;
    if (parentCode && parentCode === code) {
      throw new BadRequestException('Unit induk tidak boleh menunjuk ke dirinya sendiri.');
    }

    let parentId: string | null = null;
    if (parentCode) {
      const parentRes = await this.getPool().query<{ id: string }>(
        'SELECT id::text FROM hris.org_units WHERE code = $1 OR id::text = $1 LIMIT 1',
        [parentCode],
      );
      if (!parentRes.rows[0]) {
        throw new NotFoundException(`Unit induk ${parentCode} tidak ditemukan.`);
      }
      parentId = parentRes.rows[0].id;
    }

    await this.getPool().query(
      `INSERT INTO hris.org_units (
         parent_id, code, name, unit_type, description, sort_order, is_active, updated_at
       )
       VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, NOW())
       ON CONFLICT (code) DO UPDATE SET
         parent_id = EXCLUDED.parent_id,
         name = EXCLUDED.name,
         unit_type = EXCLUDED.unit_type,
         description = EXCLUDED.description,
         sort_order = EXCLUDED.sort_order,
         is_active = EXCLUDED.is_active,
         updated_at = NOW()`,
      [
        parentId,
        code,
        input.name.trim(),
        input.unitType,
        input.description?.trim() || null,
        input.sortOrder ?? 100,
        input.isActive ?? true,
      ],
    );

    const units = await this.listOrgUnits();
    const saved = units.find((u) => u.code === code);
    if (!saved) {
      throw new NotFoundException(`Unit ${code} gagal dimuat ulang setelah disimpan.`);
    }
    return saved;
  }

  async deleteOrgUnit(code: string): Promise<{ deleted: boolean; code: string }> {
    const unitRes = await this.getPool().query<{ id: string; code: string; name: string }>(
      'SELECT id::text, code, name FROM hris.org_units WHERE code = $1 OR id::text = $1 LIMIT 1',
      [code],
    );
    const unit = unitRes.rows[0];
    if (!unit) {
      throw new NotFoundException(`Unit organisasi ${code} tidak ditemukan.`);
    }

    const childRes = await this.getPool().query<{ cnt: string }>(
      'SELECT COUNT(*)::text AS cnt FROM hris.org_units WHERE parent_id = $1::uuid',
      [unit.id],
    );
    if (Number(childRes.rows[0].cnt) > 0) {
      throw new BadRequestException(
        `Unit ${unit.name} masih memiliki sub-unit di bawahnya. Hapus atau pindahkan sub-unit terlebih dahulu.`,
      );
    }

    const empRes = await this.getPool().query<{ cnt: string }>(
      'SELECT COUNT(*)::text AS cnt FROM hris.employees WHERE homebase_unit_id = $1::uuid',
      [unit.id],
    );
    if (Number(empRes.rows[0].cnt) > 0) {
      throw new BadRequestException(
        `Unit ${unit.name} masih menjadi homebase pegawai/dosen. Pindahkan homebase pegawai terlebih dahulu.`,
      );
    }

    const assignRes = await this.getPool().query<{ cnt: string }>(
      'SELECT COUNT(*)::text AS cnt FROM hris.position_assignments WHERE scope_unit_id = $1::uuid AND is_active = TRUE',
      [unit.id],
    );
    if (Number(assignRes.rows[0].cnt) > 0) {
      throw new BadRequestException(
        `Unit ${unit.name} masih memiliki SK jabatan aktif. Cabut SK terkait terlebih dahulu.`,
      );
    }

    await this.getPool().query('DELETE FROM hris.org_units WHERE id = $1::uuid', [unit.id]);
    return { deleted: true, code: unit.code };
  }

  async listPositions(): Promise<PositionMasterDto[]> {
    const { rows } = await this.getPool().query<{
      id: string;
      code: string;
      name: string;
      is_structural: boolean;
      bkd_sks_equivalence: string;
      category: string | null;
      default_role_code: string | null;
      default_scope_type: ScopeType | null;
      parent_position_code: string | null;
      sort_order: number | null;
      default_tupoksi: string[] | null;
      authority_summary: string | null;
    }>(
      `SELECT id::text, code, name, is_structural, bkd_sks_equivalence,
              category, default_role_code, default_scope_type, parent_position_code, sort_order,
              default_tupoksi, authority_summary
       FROM hris.positions
       ORDER BY COALESCE(sort_order, 100) ASC, name ASC`,
    );

    return rows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      isStructural: r.is_structural,
      bkdSksEquivalence: Number(r.bkd_sks_equivalence),
      category: r.category ?? (r.is_structural ? 'LEMBAGA_UNIT' : 'FUNGSIONAL'),
      defaultRoleCode: r.default_role_code ?? 'DOSEN',
      defaultScopeType: r.default_scope_type ?? 'UNIT',
      parentPositionCode: r.parent_position_code,
      sortOrder: r.sort_order ?? 100,
      defaultTupoksi: Array.isArray(r.default_tupoksi) ? r.default_tupoksi : [],
      authoritySummary: r.authority_summary,
    }));
  }

  async upsertPosition(input: UpsertPositionMasterDto): Promise<PositionMasterDto> {
    const code = input.code.trim().toUpperCase();
    const { rows } = await this.getPool().query<{
      id: string;
      code: string;
      name: string;
      is_structural: boolean;
      bkd_sks_equivalence: string;
      category: string;
      default_role_code: string;
      default_scope_type: ScopeType;
      parent_position_code: string | null;
      sort_order: number;
      default_tupoksi: string[];
      authority_summary: string | null;
    }>(
      `INSERT INTO hris.positions (
         code, name, is_structural, bkd_sks_equivalence,
         category, default_role_code, default_scope_type, parent_position_code, sort_order,
         default_tupoksi, authority_summary
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11)
       ON CONFLICT (code) DO UPDATE SET
         name = EXCLUDED.name,
         is_structural = EXCLUDED.is_structural,
         bkd_sks_equivalence = EXCLUDED.bkd_sks_equivalence,
         category = EXCLUDED.category,
         default_role_code = EXCLUDED.default_role_code,
         default_scope_type = EXCLUDED.default_scope_type,
         parent_position_code = EXCLUDED.parent_position_code,
         sort_order = EXCLUDED.sort_order,
         default_tupoksi = EXCLUDED.default_tupoksi,
         authority_summary = EXCLUDED.authority_summary
       RETURNING id::text, code, name, is_structural, bkd_sks_equivalence,
                 category, default_role_code, default_scope_type, parent_position_code, sort_order,
                 default_tupoksi, authority_summary`,
      [
        code,
        input.name.trim(),
        input.isStructural,
        input.bkdSksEquivalence,
        input.category ?? (input.isStructural ? 'LEMBAGA_UNIT' : 'FUNGSIONAL'),
        input.defaultRoleCode ?? (input.isStructural ? 'KEPALA_UNIT' : 'DOSEN'),
        input.defaultScopeType ?? 'UNIT',
        input.parentPositionCode?.trim() || null,
        input.sortOrder ?? 100,
        JSON.stringify(input.defaultTupoksi ?? []),
        input.authoritySummary?.trim() || null,
      ],
    );
    const r = rows[0];
    return {
      id: r.id,
      code: r.code,
      name: r.name,
      isStructural: r.is_structural,
      bkdSksEquivalence: Number(r.bkd_sks_equivalence),
      category: r.category,
      defaultRoleCode: r.default_role_code,
      defaultScopeType: r.default_scope_type,
      parentPositionCode: r.parent_position_code,
      sortOrder: r.sort_order,
      defaultTupoksi: Array.isArray(r.default_tupoksi) ? r.default_tupoksi : [],
      authoritySummary: r.authority_summary,
    };
  }

  async deletePosition(code: string): Promise<{ deleted: boolean; code: string }> {
    const normalized = code.trim().toUpperCase();
    const posRes = await this.getPool().query<{ id: string; name: string }>(
      'SELECT id::text, name FROM hris.positions WHERE code = $1 LIMIT 1',
      [normalized],
    );
    const pos = posRes.rows[0];
    if (!pos) {
      throw new NotFoundException(`Master jabatan ${normalized} tidak ditemukan.`);
    }

    const usedRes = await this.getPool().query<{ cnt: string }>(
      'SELECT COUNT(*)::text AS cnt FROM hris.position_assignments WHERE position_id = $1::uuid',
      [pos.id],
    );
    if (Number(usedRes.rows[0].cnt) > 0) {
      throw new BadRequestException(
        `Jabatan ${pos.name} masih memiliki riwayat SK penugasan dan tidak dapat dihapus.`,
      );
    }

    await this.getPool().query('DELETE FROM hris.position_role_mappings WHERE position_id = $1::uuid', [pos.id]);
    await this.getPool().query('DELETE FROM hris.positions WHERE id = $1::uuid', [pos.id]);
    return { deleted: true, code: normalized };
  }

  async listEmployees(asOfDate = new Date()): Promise<EmployeeMultiRoleProfile[]> {
    const { rows } = await this.getPool().query<EmployeeRow>(
      `${EMPLOYEE_SELECT_SQL} ORDER BY e.full_name_with_titles`,
    );

    const todayIso = asOfDate.toISOString().slice(0, 10);
    const profiles: EmployeeMultiRoleProfile[] = [];
    for (const row of rows) {
      const activePositions = await this.getActiveAssignmentsByUuid(row.uuid, todayIso, row.employee_kind === 'TENDIK' ? 3500000 : 4500000);
      profiles.push(this.mapRowToProfile(row, activePositions));
    }
    return profiles;
  }

  async getEmployeeRoles(
    employeeKey: string,
    asOfDate = new Date(),
  ): Promise<EmployeeMultiRoleProfile> {
    const row = await this.findEmployeeRow(employeeKey);
    const todayIso = asOfDate.toISOString().slice(0, 10);
    const activePositions = await this.getActiveAssignmentsByUuid(row.uuid, todayIso, row.employee_kind === 'TENDIK' ? 3500000 : 4500000);
    return this.mapRowToProfile(row, activePositions);
  }

  async createEmployee(input: CreateEmployeeDto): Promise<EmployeeMultiRoleProfile> {
    const client = await this.getPool().connect();
    try {
      await client.query('BEGIN');

      const externalCode =
        input.externalCode ??
        `emp-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

      const userRes = await client.query<{ id: string }>(
        `INSERT INTO iam.users (sso_subject, email, full_name)
         VALUES ($1, $2, $3)
         RETURNING id`,
        [`sso-${externalCode}`, input.email, input.fullNameWithTitles],
      );

      let homebaseUnitId: string | null = null;
      if (input.homebaseUnitCode) {
        const unitRes = await client.query<{ id: string }>(
          'SELECT id FROM hris.org_units WHERE code = $1 OR id::text = $1 LIMIT 1',
          [input.homebaseUnitCode],
        );
        homebaseUnitId = unitRes.rows[0]?.id ?? null;
      }

      const nidnValue =
        input.employeeKind === 'DOSEN' ? (input.nidnOrNip ?? null) : null;
      const nipValue = input.nip ?? (input.employeeKind === 'TENDIK' ? input.nidnOrNip ?? null : null);

      await client.query(
        `INSERT INTO hris.employees (
           user_id, external_code, nip, nik, nidn_nidk_nuptk, nuptk, npwp,
           email, phone_number, place_of_birth, date_of_birth, gender, religion, marital_status, address,
           full_name_with_titles, employee_kind, employment_type, homebase_unit_id,
           employment_status, academic_rank, golongan_pangkat, highest_education, study_field,
           serdos_number, bpjs_kesehatan, bpjs_ketenagakerjaan,
           bank_name, bank_account_number, bank_account_holder
         )
         VALUES (
           $1, $2, $3, $4, $5, $6, $7,
           $8, $9, $10, $11::date, $12, $13, $14, $15,
           $16, $17, $18, $19,
           $20, $21, $22, $23, $24,
           $25, $26, $27,
           $28, $29, $30
         )`,
        [
          userRes.rows[0].id,
          externalCode,
          nipValue,
          input.nik,
          nidnValue,
          input.nuptk ?? null,
          input.npwp ?? null,
          input.email,
          input.phoneNumber ?? null,
          input.placeOfBirth ?? null,
          input.dateOfBirth || null,
          input.gender ?? null,
          input.religion ?? null,
          input.maritalStatus ?? null,
          input.address ?? null,
          input.fullNameWithTitles,
          input.employeeKind,
          input.employmentType ?? 'TETAP_YAYASAN',
          homebaseUnitId,
          input.employmentStatus ?? 'AKTIF',
          input.academicRank ?? null,
          input.golonganPangkat ?? null,
          input.highestEducation ?? null,
          input.studyField ?? null,
          input.serdosNumber ?? null,
          input.bpjsKesehatan ?? null,
          input.bpjsKetenagakerjaan ?? null,
          input.bankName ?? null,
          input.bankAccountNumber ?? null,
          input.bankAccountHolder ?? null,
        ],
      );

      await client.query('COMMIT');
      return this.getEmployeeRoles(externalCode);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async updateEmployeeProfile(
    employeeKey: string,
    input: UpdateEmployeeProfileDto,
  ): Promise<EmployeeMultiRoleProfile> {
    const row = await this.findEmployeeRow(employeeKey);
    const client = await this.getPool().connect();

    try {
      await client.query('BEGIN');

      let homebaseUnitId: string | undefined;
      if (input.homebaseUnitCode !== undefined) {
        if (!input.homebaseUnitCode) {
          homebaseUnitId = undefined;
        } else {
          const unitRes = await client.query<{ id: string }>(
            'SELECT id FROM hris.org_units WHERE code = $1 OR id::text = $1 LIMIT 1',
            [input.homebaseUnitCode],
          );
          homebaseUnitId = unitRes.rows[0]?.id;
        }
      }

      const nextKind = input.employeeKind ?? row.employee_kind;
      const nextNidn =
        input.nidnOrNip !== undefined
          ? nextKind === 'DOSEN'
            ? input.nidnOrNip
            : row.nidn_nidk_nuptk
          : row.nidn_nidk_nuptk;
      const nextNip =
        input.nip !== undefined
          ? input.nip
          : input.nidnOrNip !== undefined && nextKind === 'TENDIK'
            ? input.nidnOrNip
            : row.nip;

      await client.query(
        `UPDATE hris.employees
         SET full_name_with_titles = COALESCE($1, full_name_with_titles),
             email = COALESCE($2, email),
             nip = $3,
             nik = COALESCE($4, nik),
             nidn_nidk_nuptk = $5,
             nuptk = $6,
             npwp = $7,
             phone_number = $8,
             place_of_birth = $9,
             date_of_birth = $10::date,
             gender = $11,
             religion = $12,
             marital_status = $13,
             address = $14,
             employee_kind = $15,
             employment_type = $16,
             homebase_unit_id = COALESCE($17::uuid, homebase_unit_id),
             academic_rank = $18,
             golongan_pangkat = $19,
             highest_education = $20,
             study_field = $21,
             serdos_number = $22,
             bpjs_kesehatan = $23,
             bpjs_ketenagakerjaan = $24,
             bank_name = $25,
             bank_account_number = $26,
             bank_account_holder = $27,
             updated_at = NOW()
         WHERE id = $28::uuid`,
        [
          input.fullNameWithTitles ?? null,
          input.email ?? null,
          nextNip,
          input.nik ?? null,
          nextNidn,
          input.nuptk !== undefined ? input.nuptk : row.nuptk,
          input.npwp !== undefined ? input.npwp : row.npwp,
          input.phoneNumber !== undefined ? input.phoneNumber : row.phone_number,
          input.placeOfBirth !== undefined ? input.placeOfBirth : row.place_of_birth,
          input.dateOfBirth !== undefined ? input.dateOfBirth || null : row.date_of_birth,
          input.gender !== undefined ? input.gender : row.gender,
          input.religion !== undefined ? input.religion : row.religion,
          input.maritalStatus !== undefined ? input.maritalStatus : row.marital_status,
          input.address !== undefined ? input.address : row.address,
          nextKind,
          input.employmentType !== undefined ? input.employmentType : row.employment_type,
          homebaseUnitId ?? null,
          input.academicRank !== undefined ? input.academicRank : row.academic_rank,
          input.golonganPangkat !== undefined ? input.golonganPangkat : row.golongan_pangkat,
          input.highestEducation !== undefined ? input.highestEducation : row.highest_education,
          input.studyField !== undefined ? input.studyField : row.study_field,
          input.serdosNumber !== undefined ? input.serdosNumber : row.serdos_number,
          input.bpjsKesehatan !== undefined ? input.bpjsKesehatan : row.bpjs_kesehatan,
          input.bpjsKetenagakerjaan !== undefined
            ? input.bpjsKetenagakerjaan
            : row.bpjs_ketenagakerjaan,
          input.bankName !== undefined ? input.bankName : row.bank_name,
          input.bankAccountNumber !== undefined ? input.bankAccountNumber : row.bank_account_number,
          input.bankAccountHolder !== undefined ? input.bankAccountHolder : row.bank_account_holder,
          row.uuid,
        ],
      );

      if (input.email || input.fullNameWithTitles) {
        await client.query(
          `UPDATE iam.users
           SET email = COALESCE($1, email),
               full_name = COALESCE($2, full_name),
               updated_at = NOW()
           WHERE id = (SELECT user_id FROM hris.employees WHERE id = $3::uuid)`,
          [input.email ?? null, input.fullNameWithTitles ?? null, row.uuid],
        );
      }

      await client.query('COMMIT');
      return this.getEmployeeRoles(employeeKey);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async updateEmployeeStatus(
    employeeKey: string,
    employmentStatus: EmploymentStatus,
  ): Promise<EmployeeMultiRoleProfile> {
    const row = await this.findEmployeeRow(employeeKey);
    await this.getPool().query(
      'UPDATE hris.employees SET employment_status = $1, updated_at = NOW() WHERE id = $2',
      [employmentStatus, row.uuid],
    );
    return this.getEmployeeRoles(employeeKey);
  }

  async assignPosition(
    employeeKey: string,
    input: AssignPositionDto,
  ): Promise<EmployeeMultiRoleProfile> {
    for (const amount of [input.baseSalaryAmount, input.allowanceAmount]) {
      if (amount != null && (!Number.isFinite(Number(amount)) || Number(amount) < 0)) {
        throw new BadRequestException('Nominal gaji per SK tidak boleh negatif.');
      }
    }
    const empRow = await this.findEmployeeRow(employeeKey);
    const client = await this.getPool().connect();

    try {
      await client.query('BEGIN');

      const posRes = await client.query<{ id: string; default_tupoksi: string[] | null }>(
        `INSERT INTO hris.positions (code, name, is_structural)
         VALUES ($1, $2, $3)
         ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
         RETURNING id, default_tupoksi`,
        [input.positionCode, input.positionName, input.roleCode !== 'DOSEN'],
      );
      const positionId = posRes.rows[0].id;
      const defaultTupoksi = Array.isArray(posRes.rows[0].default_tupoksi)
        ? posRes.rows[0].default_tupoksi
        : [];
      const effectiveTupoksi =
        input.tupoksi && input.tupoksi.length > 0 ? input.tupoksi : defaultTupoksi;

      const roleRes = await client.query<{ id: string }>(
        `INSERT INTO iam.roles (code, name, target_app)
         VALUES ($1, $2, 'ALL')
         ON CONFLICT (code) DO UPDATE SET code = EXCLUDED.code
         RETURNING id`,
        [input.roleCode, input.positionName],
      );
      const roleId = roleRes.rows[0].id;

      await client.query(
        `INSERT INTO hris.position_role_mappings (position_id, role_id)
         VALUES ($1, $2)
         ON CONFLICT DO NOTHING`,
        [positionId, roleId],
      );

      let scopeUnitId: string | null = null;
      if (input.scopeUnitId) {
        const unitRes = await client.query<{ id: string }>(
          'SELECT id FROM hris.org_units WHERE code = $1 OR id::text = $1 LIMIT 1',
          [input.scopeUnitId],
        );
        if (unitRes.rows[0]) {
          scopeUnitId = unitRes.rows[0].id;
        } else {
          const insertedUnit = await client.query<{ id: string }>(
            `INSERT INTO hris.org_units (code, name, unit_type)
             VALUES ($1, $2, $3)
             ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
             RETURNING id`,
            [input.scopeUnitId, input.scopeUnitName, input.scopeType],
          );
          scopeUnitId = insertedUnit.rows[0].id;
        }
      }

      const primaryRes = await client.query<{ exists: boolean }>(
        `SELECT EXISTS(
           SELECT 1 FROM hris.position_assignments
           WHERE employee_id = $1::uuid AND is_active = TRUE AND is_primary_salary = TRUE
         ) AS exists`,
        [empRow.uuid],
      );
      const effectivePrimarySalary = input.isPrimarySalary ?? !primaryRes.rows[0].exists;
      if (effectivePrimarySalary) {
        await client.query(
          `UPDATE hris.position_assignments
           SET is_primary_salary = FALSE, base_salary_amount = NULL
           WHERE employee_id = $1::uuid AND is_active = TRUE AND is_primary_salary = TRUE`,
          [empRow.uuid],
        );
      }

      await client.query(
        `INSERT INTO hris.position_assignments (
           employee_id, position_id, role_code, scope_type, scope_unit_id,
           sk_number, start_date, end_date, is_active,
           tupoksi_json, considering_notes, legal_basis,
           signer_name, signer_title, signer_nip,
           is_primary_salary, base_salary_amount, allowance_amount
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7::date, $8::date, TRUE, $9::jsonb, $10, $11, $12, $13, $14, $15, $16, $17)`,
        [
          empRow.uuid,
          positionId,
          input.roleCode,
          input.scopeType,
          scopeUnitId,
          input.skNumber,
          input.startDate,
          input.endDate ?? null,
          JSON.stringify(effectiveTupoksi),
          input.consideringNotes ??
            'Bahwa untuk kelancaran pelaksanaan tridarma perguruan tinggi dan tata kelola unit kerja dipandang perlu menetapkan penugasan jabatan ini.',
          input.legalBasis ??
            '1. UU No. 12 Tahun 2012 tentang Pendidikan Tinggi; 2. Permendikbudristek No. 53 Tahun 2023; 3. Statuta Universitas Nusantara.',
          input.signerName ?? 'Prof. Dr. H. Ahmad Fauzi, M.Sc.',
          input.signerTitle ?? 'Rektor Universitas Nusantara',
          input.signerNip ?? '196805121993031002',
          effectivePrimarySalary,
          effectivePrimarySalary && input.baseSalaryAmount != null
            ? Number(input.baseSalaryAmount)
            : null,
          input.allowanceAmount != null ? Number(input.allowanceAmount) : null,
        ],
      );

      await client.query('COMMIT');
      return this.getEmployeeRoles(employeeKey);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async updateAssignmentTupoksi(
    employeeKey: string,
    assignmentId: string,
    input: UpdateAssignmentTupoksiDto,
  ): Promise<EmployeeMultiRoleProfile> {
    const empRow = await this.findEmployeeRow(employeeKey);
    const result = await this.getPool().query(
      `UPDATE hris.position_assignments
       SET tupoksi_json = $1::jsonb,
           considering_notes = COALESCE($2, considering_notes),
           legal_basis = COALESCE($3, legal_basis),
           signer_name = COALESCE($4, signer_name),
           signer_title = COALESCE($5, signer_title),
           signer_nip = COALESCE($6, signer_nip)
       WHERE id::text = $7 AND employee_id = $8::uuid`,
      [
        JSON.stringify(input.tupoksi ?? []),
        input.consideringNotes ?? null,
        input.legalBasis ?? null,
        input.signerName ?? null,
        input.signerTitle ?? null,
        input.signerNip ?? null,
        assignmentId,
        empRow.uuid,
      ],
    );
    if (result.rowCount === 0) {
      throw new NotFoundException(`Penugasan jabatan ${assignmentId} tidak ditemukan`);
    }
    return this.getEmployeeRoles(employeeKey);
  }

  async updateAssignmentSalary(
    employeeKey: string,
    assignmentId: string,
    input: UpdateAssignmentSalaryDto,
  ): Promise<EmployeeMultiRoleProfile> {
    const baseSalaryAmount = input.baseSalaryAmount;
    const allowanceAmount = input.allowanceAmount ?? input.monthlySalaryAmount;
    for (const amount of [baseSalaryAmount, allowanceAmount]) {
      if (amount != null && (!Number.isFinite(Number(amount)) || Number(amount) < 0)) {
        throw new BadRequestException('Nominal gaji per SK tidak boleh negatif.');
      }
    }

    const empRow = await this.findEmployeeRow(employeeKey);
    const client = await this.getPool().connect();
    try {
      await client.query('BEGIN');
      const currentRes = await client.query<{
        assignment_id: string;
        is_active: boolean;
        is_primary_salary: boolean;
        base_salary_amount: string | null;
        allowance_amount: string | null;
      }>(
        `SELECT id::text AS assignment_id, is_active, is_primary_salary,
                base_salary_amount::text, allowance_amount::text
         FROM hris.position_assignments
         WHERE id::text = $1 AND employee_id = $2::uuid
         FOR UPDATE`,
        [assignmentId, empRow.uuid],
      );
      const current = currentRes.rows[0];
      if (!current) {
        throw new NotFoundException(`Penugasan jabatan ${assignmentId} tidak ditemukan`);
      }
      if (!current.is_active) {
        throw new BadRequestException('Gaji tidak dapat diubah karena SK sudah tidak aktif.');
      }

      const targetPrimary =
        input.isPrimarySalary !== undefined ? Boolean(input.isPrimarySalary) : current.is_primary_salary;
      if (!targetPrimary && current.is_primary_salary) {
        throw new BadRequestException(
          'SK utama tidak dapat diturunkan. Tetapkan SK lain sebagai SK utama terlebih dahulu.',
        );
      }
      if (targetPrimary) {
        await client.query(
          `UPDATE hris.position_assignments
           SET is_primary_salary = FALSE, base_salary_amount = NULL
           WHERE employee_id = $1::uuid
             AND is_active = TRUE
             AND is_primary_salary = TRUE
             AND id::text <> $2`,
          [empRow.uuid, assignmentId],
        );
      }

      const nextBaseSalaryAmount = targetPrimary
        ? baseSalaryAmount !== undefined
          ? baseSalaryAmount == null
            ? null
            : Number(baseSalaryAmount)
          : current.base_salary_amount == null
            ? null
            : Number(current.base_salary_amount)
        : null;
      const nextAllowanceAmount =
        allowanceAmount !== undefined
          ? allowanceAmount == null
            ? null
            : Number(allowanceAmount)
          : current.allowance_amount == null
            ? null
            : Number(current.allowance_amount);

      await client.query(
        `UPDATE hris.position_assignments
         SET is_primary_salary = $3,
             base_salary_amount = $4,
             allowance_amount = $5
         WHERE id::text = $1 AND employee_id = $2::uuid`,
        [assignmentId, empRow.uuid, targetPrimary, nextBaseSalaryAmount, nextAllowanceAmount],
      );

      await client.query('COMMIT');
      return this.getEmployeeRoles(employeeKey);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async revokePosition(
    employeeKey: string,
    assignmentId: string,
  ): Promise<EmployeeMultiRoleProfile> {
    const empRow = await this.findEmployeeRow(employeeKey);
    const client = await this.getPool().connect();
    try {
      await client.query('BEGIN');
      const currentRes = await client.query<{ is_primary_salary: boolean }>(
        `SELECT is_primary_salary
         FROM hris.position_assignments
         WHERE id::text = $1 AND employee_id = $2::uuid AND is_active = TRUE
         FOR UPDATE`,
        [assignmentId, empRow.uuid],
      );
      const current = currentRes.rows[0];
      if (!current) {
        throw new NotFoundException(`Penugasan jabatan ${assignmentId} tidak ditemukan`);
      }
      await client.query(
        `UPDATE hris.position_assignments
         SET is_active = FALSE
         WHERE id::text = $1 AND employee_id = $2::uuid`,
        [assignmentId, empRow.uuid],
      );
      if (current.is_primary_salary) {
        const nextRes = await client.query<{ id: string }>(
          `SELECT id::text AS id
           FROM hris.position_assignments
           WHERE employee_id = $1::uuid AND is_active = TRUE
           ORDER BY start_date ASC, created_at ASC, id ASC
           LIMIT 1`,
          [empRow.uuid],
        );
        if (nextRes.rows[0]) {
          await client.query(
            `UPDATE hris.position_assignments
             SET is_primary_salary = TRUE, base_salary_amount = NULL
             WHERE id::text = $1`,
            [nextRes.rows[0].id],
          );
        }
      }
      await client.query('COMMIT');
      return this.getEmployeeRoles(employeeKey);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async listEmployeeDocuments(employeeKey: string): Promise<EmployeeDocumentDto[]> {
    const empRow = await this.findEmployeeRow(employeeKey);
    const { rows } = await this.getPool().query<DocumentRow>(
      `SELECT d.id::text,
              $2::text AS employee_key,
              d.doc_type,
              d.title,
              d.document_number,
              d.issuer,
              d.issued_date::text,
              d.file_name,
              d.content_type,
              d.file_size,
              d.object_storage_key,
              d.verification_status,
              d.notes,
              d.uploaded_at::text
       FROM hris.employee_documents d
       WHERE d.employee_id = $1::uuid
       ORDER BY d.uploaded_at DESC`,
      [empRow.uuid, empRow.external_code ?? empRow.uuid],
    );
    return rows.map((r) => this.mapDocumentRow(r));
  }

  async getEmployeeDocument(employeeKey: string, docId: string): Promise<EmployeeDocumentDto> {
    const empRow = await this.findEmployeeRow(employeeKey);
    const { rows } = await this.getPool().query<DocumentRow>(
      `SELECT d.id::text,
              $3::text AS employee_key,
              d.doc_type,
              d.title,
              d.document_number,
              d.issuer,
              d.issued_date::text,
              d.file_name,
              d.content_type,
              d.file_size,
              d.object_storage_key,
              d.verification_status,
              d.notes,
              d.uploaded_at::text
       FROM hris.employee_documents d
       WHERE d.employee_id = $1::uuid AND d.id::text = $2
       LIMIT 1`,
      [empRow.uuid, docId, empRow.external_code ?? empRow.uuid],
    );
    if (!rows[0]) {
      throw new NotFoundException(`Dokumen pegawai ${docId} tidak ditemukan`);
    }
    return this.mapDocumentRow(rows[0]);
  }

  async createEmployeeDocument(
    employeeKey: string,
    input: {
      docType: EmployeeDocType;
      title: string;
      documentNumber?: string;
      issuer?: string;
      issuedDate?: string;
      fileName: string;
      contentType: string;
      fileSize: number;
      objectStorageKey: string;
      verificationStatus: DocVerificationStatus;
      notes?: string;
    },
  ): Promise<EmployeeDocumentDto> {
    const empRow = await this.findEmployeeRow(employeeKey);
    const client = await this.getPool().connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query<DocumentRow>(
        `INSERT INTO hris.employee_documents (
           employee_id, doc_type, title, document_number, issuer, issued_date,
           file_name, content_type, file_size, object_storage_key, verification_status, notes
         )
         VALUES ($1::uuid, $2, $3, $4, $5, $6::date, $7, $8, $9, $10, $11, $12)
         RETURNING id::text, $13::text AS employee_key, doc_type, title, document_number, issuer,
                   issued_date::text, file_name, content_type, file_size, object_storage_key,
                   verification_status, notes, uploaded_at::text`,
        [
          empRow.uuid,
          input.docType,
          input.title,
          input.documentNumber ?? null,
          input.issuer ?? null,
          input.issuedDate || null,
          input.fileName,
          input.contentType,
          input.fileSize,
          input.objectStorageKey,
          input.verificationStatus,
          input.notes ?? null,
          empRow.external_code ?? empRow.uuid,
        ],
      );

      if (input.docType === 'PAS_FOTO') {
        await client.query(
          `UPDATE hris.employees SET photo_object_key = $1, updated_at = NOW() WHERE id = $2::uuid`,
          [input.objectStorageKey, empRow.uuid],
        );
      }

      await client.query('COMMIT');
      return this.mapDocumentRow(rows[0]);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async verifyEmployeeDocument(
    employeeKey: string,
    docId: string,
    verificationStatus: DocVerificationStatus,
    notes?: string,
  ): Promise<EmployeeDocumentDto> {
    const empRow = await this.findEmployeeRow(employeeKey);
    const { rows } = await this.getPool().query<DocumentRow>(
      `UPDATE hris.employee_documents
       SET verification_status = $1,
           notes = COALESCE($2, notes)
       WHERE employee_id = $3::uuid AND id::text = $4
       RETURNING id::text, $5::text AS employee_key, doc_type, title, document_number, issuer,
                 issued_date::text, file_name, content_type, file_size, object_storage_key,
                 verification_status, notes, uploaded_at::text`,
      [
        verificationStatus,
        notes ?? null,
        empRow.uuid,
        docId,
        empRow.external_code ?? empRow.uuid,
      ],
    );
    if (!rows[0]) {
      throw new NotFoundException(`Dokumen pegawai ${docId} tidak ditemukan`);
    }
    return this.mapDocumentRow(rows[0]);
  }

  async deleteEmployeeDocument(employeeKey: string, docId: string): Promise<EmployeeDocumentDto> {
    const empRow = await this.findEmployeeRow(employeeKey);
    const doc = await this.getEmployeeDocument(employeeKey, docId);
    await this.getPool().query(
      'DELETE FROM hris.employee_documents WHERE employee_id = $1::uuid AND id::text = $2',
      [empRow.uuid, docId],
    );
    if (doc.docType === 'PAS_FOTO') {
      await this.getPool().query(
        `UPDATE hris.employees
         SET photo_object_key = (
           SELECT d.object_storage_key FROM hris.employee_documents d
           WHERE d.employee_id = $1::uuid AND d.doc_type = 'PAS_FOTO'
           ORDER BY d.uploaded_at DESC LIMIT 1
         )
         WHERE id = $1::uuid`,
        [empRow.uuid],
      );
    }
    return doc;
  }

  async recordTeachingRealization(dto: TeachingRealizationDto) {
    const empRow = await this.findEmployeeRow(dto.employeeId);
    await this.getPool().query(
      `INSERT INTO hris.teaching_realizations (
         employee_id, semester_code, course_code, sks, sessions_completed
       )
       VALUES ($1, $2, $3, $4, $5)`,
      [empRow.uuid, dto.semesterCode, dto.courseCode, dto.sks, dto.sessionsCompleted],
    );

    const countRes = await this.getPool().query<{ total: string }>(
      'SELECT COUNT(*)::text AS total FROM hris.teaching_realizations',
    );
    return {
      status: 'RECORDED',
      totalEntries: Number(countRes.rows[0].total),
      entry: dto,
    };
  }

  async listTeachingRealizations(): Promise<TeachingRealizationDto[]> {
    const { rows } = await this.getPool().query<{
      employee_key: string;
      semester_code: string;
      course_code: string;
      sks: string;
      sessions_completed: number;
    }>(
      `SELECT COALESCE(e.external_code, e.id::text) AS employee_key,
              t.semester_code, t.course_code, t.sks, t.sessions_completed
       FROM hris.teaching_realizations t
       JOIN hris.employees e ON e.id = t.employee_id
       ORDER BY t.received_at DESC`,
    );

    return rows.map((r) => ({
      employeeId: r.employee_key,
      semesterCode: r.semester_code,
      courseCode: r.course_code,
      sks: Number(r.sks),
      sessionsCompleted: r.sessions_completed,
    }));
  }

  private async resolveEmployeeUuid(employeeKey: string): Promise<string> {
    const row = await this.findEmployeeRow(employeeKey);
    return row.uuid;
  }

    private async findEmployeeRow(employeeKey: string): Promise<EmployeeRow> {
    const { rows } = await this.getPool().query<EmployeeRow>(
      `${EMPLOYEE_SELECT_SQL}
       WHERE e.external_code = $1
          OR e.id::text = $1
          OR e.nidn_nidk_nuptk = $1
          OR e.nip = $1
       LIMIT 1`,
      [employeeKey],
    );
    if (!rows[0]) {
      throw new NotFoundException(`Pegawai ${employeeKey} tidak ditemukan`);
    }
    return rows[0];
  }

  private async getActiveAssignmentsByUuid(
    employeeUuid: string,
    todayIso: string,
    fallbackBaseSalary = 4500000,
  ): Promise<ScopedRoleClaim[]> {
    const { rows } = await this.getPool().query<AssignmentRow>(
      `SELECT pa.id::text AS assignment_id,
              COALESCE(
                pa.role_code,
                p.default_role_code,
                (
                  SELECT r.code FROM hris.position_role_mappings prm
                  JOIN iam.roles r ON r.id = prm.role_id
                  WHERE prm.position_id = p.id
                  LIMIT 1
                ),
                'DOSEN'
              ) AS role_code,
              p.code AS position_code,
              p.name AS position_name,
              pa.sk_number,
              pa.scope_type,
              ou.code AS scope_unit_code,
              COALESCE(ou.name, 'Universitas') AS scope_unit_name,
              pa.start_date::text AS start_date,
              pa.end_date::text AS end_date,
              pa.tupoksi_json,
              pa.considering_notes,
              pa.legal_basis,
              pa.signer_name,
              pa.signer_title,
              pa.signer_nip,
              pa.is_primary_salary,
              pa.base_salary_amount::text AS base_salary_amount,
              pa.allowance_amount::text AS allowance_amount,
              p.is_structural AS position_is_structural,
              t.base_salary_suggestion::text AS tariff_base_salary_suggestion,
              t.structural_allowance::text AS tariff_structural_allowance
       FROM hris.position_assignments pa
       JOIN hris.positions p ON p.id = pa.position_id
       LEFT JOIN hris.position_allowance_tariffs t ON t.position_code = p.code
       LEFT JOIN hris.org_units ou ON ou.id = pa.scope_unit_id
       WHERE pa.employee_id = $1::uuid
         AND pa.is_active = TRUE
         AND pa.start_date <= $2::date
         AND (pa.end_date IS NULL OR pa.end_date >= $2::date)
       ORDER BY pa.created_at ASC`,
      [employeeUuid, todayIso],
    );

    const explicitPrimaryIndex = rows.findIndex((r) => r.is_primary_salary);
    return rows.map((r, index) => {
      const isPrimarySalary =
        explicitPrimaryIndex >= 0 ? Boolean(r.is_primary_salary) : index === 0;
      const tariff =
        r.tariff_base_salary_suggestion != null || r.tariff_structural_allowance != null
          ? {
              positionCode: r.position_code,
              positionName: r.position_name,
              isStructural: r.position_is_structural,
              baseSalarySuggestion: Number(r.tariff_base_salary_suggestion ?? 3500000),
              structuralAllowance: Number(r.tariff_structural_allowance ?? 0),
              notes: null,
            }
          : undefined;
      const amounts = effectiveAssignmentAmounts(
        {
          baseSalaryAmount:
            r.base_salary_amount == null ? null : Number(r.base_salary_amount),
          allowanceAmount:
            r.allowance_amount == null ? null : Number(r.allowance_amount),
        },
        tariff,
        isPrimarySalary,
        fallbackBaseSalary,
      );
      return {
        assignmentId: r.assignment_id,
        roleCode: r.role_code,
        positionCode: r.position_code,
        positionName: r.position_name,
        skNumber: r.sk_number,
        scopeType: r.scope_type,
        scopeUnitId: r.scope_unit_code,
        scopeUnitName: r.scope_unit_name ?? 'Universitas',
        startDate: r.start_date,
        endDate: r.end_date,
        tupoksi: Array.isArray(r.tupoksi_json) ? r.tupoksi_json : [],
        consideringNotes: r.considering_notes,
        legalBasis: r.legal_basis,
        signerName: r.signer_name,
        signerTitle: r.signer_title,
        signerNip: r.signer_nip,
        isPrimarySalary,
        baseSalaryAmount:
          r.base_salary_amount == null ? null : Number(r.base_salary_amount),
        allowanceAmount:
          r.allowance_amount == null ? null : Number(r.allowance_amount),
        effectiveBaseSalaryAmount: amounts.effectiveBaseSalaryAmount,
        effectiveAllowanceAmount: amounts.effectiveAllowanceAmount,
        effectiveMonthlySalaryAmount:
          amounts.effectiveBaseSalaryAmount + amounts.effectiveAllowanceAmount,
      };
    });
  }

  private mapRowToProfile(
    row: EmployeeRow,
    activePositions: ScopedRoleClaim[],
  ): EmployeeMultiRoleProfile {
    return {
      employeeId: row.external_code ?? row.uuid,
      fullNameWithTitles: row.full_name_with_titles,
      nidnOrNip: row.nidn_nidk_nuptk ?? row.nip ?? row.uuid,
      nip: row.nip,
      nik: row.nik,
      nuptk: row.nuptk,
      npwp: row.npwp,
      email: row.email,
      phoneNumber: row.phone_number,
      placeOfBirth: row.place_of_birth,
      dateOfBirth: row.date_of_birth,
      gender: row.gender,
      religion: row.religion,
      maritalStatus: row.marital_status,
      address: row.address,
      employeeKind: row.employee_kind,
      employmentType: row.employment_type,
      academicRank: row.academic_rank,
      golonganPangkat: row.golongan_pangkat,
      highestEducation: row.highest_education,
      studyField: row.study_field,
      serdosNumber: row.serdos_number,
      bpjsKesehatan: row.bpjs_kesehatan,
      bpjsKetenagakerjaan: row.bpjs_ketenagakerjaan,
      bankName: row.bank_name,
      bankAccountNumber: row.bank_account_number,
      bankAccountHolder: row.bank_account_holder,
      photoDocumentId: row.photo_doc_id,
      documentCount: Number(row.doc_count || 0),
      verifiedDocumentCount: Number(row.verified_doc_count || 0),
      homebaseUnitCode: row.homebase_code,
      homebaseUnitName: row.homebase_name,
      employmentStatus: row.employment_status,
      activePositions,
    };
  }

  private mapDocumentRow(r: DocumentRow): EmployeeDocumentDto {
    return {
      id: r.id,
      employeeId: r.employee_key,
      docType: r.doc_type,
      title: r.title,
      documentNumber: r.document_number,
      issuer: r.issuer,
      issuedDate: r.issued_date,
      fileName: r.file_name,
      contentType: r.content_type,
      fileSize: Number(r.file_size || 0),
      objectStorageKey: r.object_storage_key,
      verificationStatus: r.verification_status,
      notes: r.notes,
      uploadedAtIso: r.uploaded_at,
    };
  }

  async listAllowanceTariffs(): Promise<PositionAllowanceTariffDto[]> {
    const { rows } = await this.getPool().query<{
      position_code: string;
      position_name: string;
      is_structural: boolean;
      base_salary_suggestion: string | null;
      structural_allowance: string | null;
      notes: string | null;
    }>(
      `SELECT p.code AS position_code,
              p.name AS position_name,
              p.is_structural,
              t.base_salary_suggestion::text,
              t.structural_allowance::text,
              t.notes
       FROM hris.positions p
       LEFT JOIN hris.position_allowance_tariffs t ON t.position_code = p.code
       ORDER BY COALESCE(p.sort_order, 100) ASC, p.name ASC`,
    );
    return rows.map((r) => ({
      positionCode: r.position_code,
      positionName: r.position_name,
      isStructural: r.is_structural,
      baseSalarySuggestion: Number(r.base_salary_suggestion ?? 3500000),
      structuralAllowance: Number(r.structural_allowance ?? 0),
      notes: r.notes,
    }));
  }

  async upsertAllowanceTariff(
    input: UpsertPositionAllowanceTariffDto,
  ): Promise<PositionAllowanceTariffDto> {
    const posRes = await this.getPool().query<{ code: string }>(
      'SELECT code FROM hris.positions WHERE code = $1 LIMIT 1',
      [input.positionCode],
    );
    if (!posRes.rows[0]) {
      throw new NotFoundException(`Master jabatan ${input.positionCode} tidak ditemukan.`);
    }
    await this.getPool().query(
      `INSERT INTO hris.position_allowance_tariffs (
         position_code, base_salary_suggestion, structural_allowance, notes, updated_at
       )
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (position_code) DO UPDATE SET
         base_salary_suggestion = EXCLUDED.base_salary_suggestion,
         structural_allowance = EXCLUDED.structural_allowance,
         notes = EXCLUDED.notes,
         updated_at = NOW()`,
      [
        input.positionCode,
        Number(input.baseSalarySuggestion || 0),
        Number(input.structuralAllowance || 0),
        input.notes?.trim() || null,
      ],
    );
    const list = await this.listAllowanceTariffs();
    const found = list.find((t) => t.positionCode === input.positionCode);
    if (!found) {
      throw new NotFoundException(`Tarif jabatan ${input.positionCode} gagal dimuat ulang.`);
    }
    return found;
  }

  async listEmployeeCompensations(): Promise<EmployeeCompensationDto[]> {
    const [employees, tariffs, compRows] = await Promise.all([
      this.listEmployees(),
      this.listAllowanceTariffs(),
      this.getPool().query<{
        employee_key: string;
        base_salary: string;
        structural_allowance: string;
        functional_allowance: string;
        serdos_allowance: string;
        family_allowance: string;
        meal_transport_allowance: string;
        honor_per_sks_rate: string;
        bpjs_health_deduction: string;
        bpjs_employment_deduction: string;
        pph21_rate_percent: string;
        other_deduction: string;
        notes: string | null;
        updated_at: string;
      }>(
        `SELECT COALESCE(e.external_code, e.id::text) AS employee_key,
                c.base_salary::text,
                c.structural_allowance::text,
                c.functional_allowance::text,
                c.serdos_allowance::text,
                c.family_allowance::text,
                c.meal_transport_allowance::text,
                c.honor_per_sks_rate::text,
                c.bpjs_health_deduction::text,
                c.bpjs_employment_deduction::text,
                c.pph21_rate_percent::text,
                c.other_deduction::text,
                c.notes,
                c.updated_at::text
         FROM hris.employee_compensations c
         JOIN hris.employees e ON e.id = c.employee_id`,
      ),
    ]);

    const tariffMap = new Map(tariffs.map((t) => [t.positionCode, t]));
    const compMap = new Map(compRows.rows.map((r) => [r.employee_key, r]));

    return employees.map((emp) => {
      const saved = compMap.get(emp.employeeId);
      const source = saved
        ? {
            baseSalary: Number(saved.base_salary),
            structuralAllowance: Number(saved.structural_allowance),
            functionalAllowance: Number(saved.functional_allowance),
            serdosAllowance: Number(saved.serdos_allowance),
            familyAllowance: Number(saved.family_allowance),
            mealTransportAllowance: Number(saved.meal_transport_allowance),
            honorPerSksRate: Number(saved.honor_per_sks_rate),
            bpjsHealthDeduction: Number(saved.bpjs_health_deduction),
            bpjsEmploymentDeduction: Number(saved.bpjs_employment_deduction),
            pph21RatePercent: Number(saved.pph21_rate_percent),
            otherDeduction: Number(saved.other_deduction),
            notes: saved.notes,
            updatedAtIso: saved.updated_at,
          }
        : {
            ...buildAutoCompensationInput(emp, tariffMap),
            updatedAtIso: new Date().toISOString(),
          };

      const skBreakdown = buildSkSalaryBreakdown(emp, tariffMap);
      if (emp.activePositions.length > 0) {
        source.baseSalary = skBreakdown.baseSalary;
        source.structuralAllowance = skBreakdown.structuralAllowance;
      }
      const totals = computeCompensationTotals(source);
      return {
        employeeId: emp.employeeId,
        employeeName: emp.fullNameWithTitles,
        nidnOrNip: emp.nidnOrNip,
        employeeKind: emp.employeeKind ?? 'DOSEN',
        academicRank: emp.academicRank ?? null,
        serdosNumber: emp.serdosNumber ?? null,
        homebaseUnitName: emp.homebaseUnitName ?? null,
        bankName: emp.bankName ?? null,
        bankAccountNumber: emp.bankAccountNumber ?? null,
        npwp: emp.npwp ?? null,
        activePositionNames: emp.activePositions.map((p) => p.positionName),
        skSalaries: skBreakdown.skSalaries,
        baseSalary: source.baseSalary,
        structuralAllowance: source.structuralAllowance,
        functionalAllowance: source.functionalAllowance,
        serdosAllowance: source.serdosAllowance,
        familyAllowance: source.familyAllowance,
        mealTransportAllowance: source.mealTransportAllowance,
        honorPerSksRate: source.honorPerSksRate,
        bpjsHealthDeduction: source.bpjsHealthDeduction,
        bpjsEmploymentDeduction: source.bpjsEmploymentDeduction,
        pph21RatePercent: source.pph21RatePercent,
        otherDeduction: source.otherDeduction,
        estimatedGross: totals.estimatedGross,
        estimatedDeductions: totals.estimatedDeductions,
        estimatedNet: totals.estimatedNet,
        notes: source.notes ?? null,
        updatedAtIso: source.updatedAtIso,
      };
    });
  }

  async upsertEmployeeCompensation(
    employeeId: string,
    input: UpsertEmployeeCompensationDto,
  ): Promise<EmployeeCompensationDto> {
    const empUuid = await this.resolveEmployeeUuid(employeeId);
    await this.getPool().query(
      `INSERT INTO hris.employee_compensations (
         employee_id, base_salary, structural_allowance, functional_allowance,
         serdos_allowance, family_allowance, meal_transport_allowance,
         honor_per_sks_rate, bpjs_health_deduction, bpjs_employment_deduction,
         pph21_rate_percent, other_deduction, notes, updated_at
       )
       VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW())
       ON CONFLICT (employee_id) DO UPDATE SET
         base_salary = EXCLUDED.base_salary,
         structural_allowance = EXCLUDED.structural_allowance,
         functional_allowance = EXCLUDED.functional_allowance,
         serdos_allowance = EXCLUDED.serdos_allowance,
         family_allowance = EXCLUDED.family_allowance,
         meal_transport_allowance = EXCLUDED.meal_transport_allowance,
         honor_per_sks_rate = EXCLUDED.honor_per_sks_rate,
         bpjs_health_deduction = EXCLUDED.bpjs_health_deduction,
         bpjs_employment_deduction = EXCLUDED.bpjs_employment_deduction,
         pph21_rate_percent = EXCLUDED.pph21_rate_percent,
         other_deduction = EXCLUDED.other_deduction,
         notes = EXCLUDED.notes,
         updated_at = NOW()`,
      [
        empUuid,
        Number(input.baseSalary || 0),
        Number(input.structuralAllowance || 0),
        Number(input.functionalAllowance || 0),
        Number(input.serdosAllowance || 0),
        Number(input.familyAllowance || 0),
        Number(input.mealTransportAllowance || 0),
        Number(input.honorPerSksRate || 0),
        Number(input.bpjsHealthDeduction || 0),
        Number(input.bpjsEmploymentDeduction || 0),
        Number(input.pph21RatePercent || 0),
        Number(input.otherDeduction || 0),
        input.notes?.trim() || null,
      ],
    );
    const all = await this.listEmployeeCompensations();
    const found = all.find((c) => c.employeeId === employeeId);
    if (!found) {
      throw new NotFoundException(`Kompensasi pegawai ${employeeId} tidak ditemukan.`);
    }
    return found;
  }

  async autoCalculateEmployeeCompensation(
    employeeId: string,
  ): Promise<EmployeeCompensationDto> {
    const profile = await this.getEmployeeRoles(employeeId);
    const [tariffs, currentList] = await Promise.all([
      this.listAllowanceTariffs(),
      this.listEmployeeCompensations(),
    ]);
    const tariffMap = new Map(tariffs.map((t) => [t.positionCode, t]));
    const existing = currentList.find((c) => c.employeeId === employeeId);
    const existingInput = existing
      ? {
          baseSalary: existing.baseSalary,
          structuralAllowance: existing.structuralAllowance,
          functionalAllowance: existing.functionalAllowance,
          serdosAllowance: existing.serdosAllowance,
          familyAllowance: existing.familyAllowance,
          mealTransportAllowance: existing.mealTransportAllowance,
          honorPerSksRate: existing.honorPerSksRate,
          bpjsHealthDeduction: existing.bpjsHealthDeduction,
          bpjsEmploymentDeduction: existing.bpjsEmploymentDeduction,
          pph21RatePercent: existing.pph21RatePercent,
          otherDeduction: existing.otherDeduction,
          notes: existing.notes ?? undefined,
        }
      : undefined;
    const computed = buildAutoCompensationInput(profile, tariffMap, existingInput);
    return this.upsertEmployeeCompensation(employeeId, computed);
  }

  async listPayrollSlips(periodMonth?: string): Promise<PayrollSlipDto[]> {
    const params: string[] = [];
    const whereClause = periodMonth?.trim()
      ? (() => {
          params.push(periodMonth.trim());
          return 'WHERE ps.period_month = $1';
        })()
      : '';
    const { rows } = await this.getPool().query<{
      id: string;
      slip_number: string;
      employee_key: string;
      period_month: string;
      employee_name_snapshot: string;
      nidn_nip_snapshot: string;
      unit_name_snapshot: string | null;
      position_summary_snapshot: string | null;
      bank_name_snapshot: string | null;
      bank_account_snapshot: string | null;
      npwp_snapshot: string | null;
      base_salary: string;
      structural_allowance: string;
      functional_allowance: string;
      serdos_allowance: string;
      family_allowance: string;
      meal_transport_allowance: string;
      teaching_honor_amount: string;
      other_allowance: string;
      gross_amount: string;
      bpjs_health_deduction: string;
      bpjs_employment_deduction: string;
      pph21_deduction: string;
      other_deduction: string;
      total_deductions: string;
      net_amount: string;
      status: PayrollSlipStatus;
      notes: string | null;
      synced_to_keuangan: boolean;
      generated_at: string;
      paid_at: string | null;
    }>(
      `SELECT ps.id::text,
              ps.slip_number,
              COALESCE(e.external_code, e.id::text) AS employee_key,
              ps.period_month,
              ps.employee_name_snapshot,
              ps.nidn_nip_snapshot,
              ps.unit_name_snapshot,
              ps.position_summary_snapshot,
              ps.bank_name_snapshot,
              ps.bank_account_snapshot,
              ps.npwp_snapshot,
              ps.base_salary::text,
              ps.structural_allowance::text,
              ps.functional_allowance::text,
              ps.serdos_allowance::text,
              ps.family_allowance::text,
              ps.meal_transport_allowance::text,
              ps.teaching_honor_amount::text,
              ps.other_allowance::text,
              ps.gross_amount::text,
              ps.bpjs_health_deduction::text,
              ps.bpjs_employment_deduction::text,
              ps.pph21_deduction::text,
              ps.other_deduction::text,
              ps.total_deductions::text,
              ps.net_amount::text,
              ps.status,
              ps.notes,
              ps.synced_to_keuangan,
              ps.generated_at::text,
              ps.paid_at::text
       FROM hris.payroll_slips ps
       JOIN hris.employees e ON e.id = ps.employee_id
       ${whereClause}
       ORDER BY ps.period_month DESC, ps.generated_at DESC`,
      params,
    );

    return rows.map((r) => ({
      id: r.id,
      slipNumber: r.slip_number,
      employeeId: r.employee_key,
      periodMonth: r.period_month,
      employeeNameSnapshot: r.employee_name_snapshot,
      nidnNipSnapshot: r.nidn_nip_snapshot,
      unitNameSnapshot: r.unit_name_snapshot,
      positionSummarySnapshot: r.position_summary_snapshot,
      bankNameSnapshot: r.bank_name_snapshot,
      bankAccountSnapshot: r.bank_account_snapshot,
      npwpSnapshot: r.npwp_snapshot,
      baseSalary: Number(r.base_salary),
      structuralAllowance: Number(r.structural_allowance),
      functionalAllowance: Number(r.functional_allowance),
      serdosAllowance: Number(r.serdos_allowance),
      familyAllowance: Number(r.family_allowance),
      mealTransportAllowance: Number(r.meal_transport_allowance),
      teachingHonorAmount: Number(r.teaching_honor_amount),
      otherAllowance: Number(r.other_allowance),
      grossAmount: Number(r.gross_amount),
      bpjsHealthDeduction: Number(r.bpjs_health_deduction),
      bpjsEmploymentDeduction: Number(r.bpjs_employment_deduction),
      pph21Deduction: Number(r.pph21_deduction),
      otherDeduction: Number(r.other_deduction),
      totalDeductions: Number(r.total_deductions),
      netAmount: Number(r.net_amount),
      status: r.status,
      notes: r.notes,
      syncedToKeuangan: r.synced_to_keuangan,
      generatedAtIso: r.generated_at,
      paidAtIso: r.paid_at,
    }));
  }

  async generatePayrollSlips(input: GeneratePayrollDto): Promise<PayrollSlipDto[]> {
    const periodMonth = input.periodMonth.trim();
    if (!/^\d{4}-\d{2}$/.test(periodMonth)) {
      throw new BadRequestException('Format periode harus YYYY-MM, misalnya 2026-12.');
    }

    const [employees, compensations, realizations] = await Promise.all([
      this.listEmployees(),
      this.listEmployeeCompensations(),
      this.listTeachingRealizations(),
    ]);

    const targets = input.employeeId
      ? employees.filter((e) => e.employeeId === input.employeeId)
      : employees.filter((e) => e.employmentStatus === 'AKTIF');

    if (targets.length === 0) {
      throw new NotFoundException('Tidak ada pegawai aktif yang memenuhi kriteria penggajian.');
    }

    const compMap = new Map(compensations.map((c) => [c.employeeId, c]));
    const existingSlips = await this.listPayrollSlips(periodMonth);
    let seq = existingSlips.length + 1;

    for (const emp of targets) {
      const comp = compMap.get(emp.employeeId);
      if (!comp) continue;
      const empUuid = await this.resolveEmployeeUuid(emp.employeeId);
      const empSks = realizations
        .filter((r) => r.employeeId === emp.employeeId)
        .reduce((sum, r) => sum + Number(r.sks || 0), 0);
      const autoHonor =
        input.teachingHonorAmount !== undefined
          ? Number(input.teachingHonorAmount)
          : empSks * Number(comp.honorPerSksRate || 0);
      const otherAllowance = Number(input.otherAllowance ?? 0);

      const breakdown = computeSlipBreakdown({
        baseSalary: comp.baseSalary,
        structuralAllowance: comp.structuralAllowance,
        functionalAllowance: comp.functionalAllowance,
        serdosAllowance: comp.serdosAllowance,
        familyAllowance: comp.familyAllowance,
        mealTransportAllowance: comp.mealTransportAllowance,
        teachingHonorAmount: autoHonor,
        otherAllowance,
        bpjsHealthDeduction: comp.bpjsHealthDeduction,
        bpjsEmploymentDeduction: comp.bpjsEmploymentDeduction,
        pph21RatePercent: comp.pph21RatePercent,
        otherDeduction: comp.otherDeduction,
      });

      const posSummary =
        emp.activePositions.map((p) => `${p.positionName} (${p.scopeUnitName})`).join('; ') ||
        emp.academicRank ||
        emp.employeeKind ||
        'Pegawai Kampus';
      const existing = existingSlips.find((s) => s.employeeId === emp.employeeId);
      const slipNumber = existing?.slipNumber ?? formatSlipNumber(periodMonth, seq++);

      await this.getPool().query(
        `INSERT INTO hris.payroll_slips (
           slip_number, employee_id, period_month,
           employee_name_snapshot, nidn_nip_snapshot, unit_name_snapshot,
           position_summary_snapshot, bank_name_snapshot, bank_account_snapshot, npwp_snapshot,
           base_salary, structural_allowance, functional_allowance, serdos_allowance,
           family_allowance, meal_transport_allowance, teaching_honor_amount, other_allowance,
           gross_amount, bpjs_health_deduction, bpjs_employment_deduction, pph21_deduction,
           other_deduction, total_deductions, net_amount, status, notes, generated_at
         )
         VALUES (
           $1, $2::uuid, $3, $4, $5, $6, $7, $8, $9, $10,
           $11, $12, $13, $14, $15, $16, $17, $18,
           $19, $20, $21, $22, $23, $24, $25, 'DRAFT', $26, NOW()
         )
         ON CONFLICT (employee_id, period_month) DO UPDATE SET
           employee_name_snapshot = EXCLUDED.employee_name_snapshot,
           nidn_nip_snapshot = EXCLUDED.nidn_nip_snapshot,
           unit_name_snapshot = EXCLUDED.unit_name_snapshot,
           position_summary_snapshot = EXCLUDED.position_summary_snapshot,
           bank_name_snapshot = EXCLUDED.bank_name_snapshot,
           bank_account_snapshot = EXCLUDED.bank_account_snapshot,
           npwp_snapshot = EXCLUDED.npwp_snapshot,
           base_salary = EXCLUDED.base_salary,
           structural_allowance = EXCLUDED.structural_allowance,
           functional_allowance = EXCLUDED.functional_allowance,
           serdos_allowance = EXCLUDED.serdos_allowance,
           family_allowance = EXCLUDED.family_allowance,
           meal_transport_allowance = EXCLUDED.meal_transport_allowance,
           teaching_honor_amount = EXCLUDED.teaching_honor_amount,
           other_allowance = EXCLUDED.other_allowance,
           gross_amount = EXCLUDED.gross_amount,
           bpjs_health_deduction = EXCLUDED.bpjs_health_deduction,
           bpjs_employment_deduction = EXCLUDED.bpjs_employment_deduction,
           pph21_deduction = EXCLUDED.pph21_deduction,
           other_deduction = EXCLUDED.other_deduction,
           total_deductions = EXCLUDED.total_deductions,
           net_amount = EXCLUDED.net_amount,
           notes = COALESCE(EXCLUDED.notes, hris.payroll_slips.notes),
           generated_at = NOW()
         WHERE hris.payroll_slips.status = 'DRAFT'`,
        [
          slipNumber,
          empUuid,
          periodMonth,
          emp.fullNameWithTitles,
          emp.nidnOrNip,
          emp.homebaseUnitName ?? 'Universitas Nusantara',
          posSummary,
          emp.bankName ?? null,
          emp.bankAccountNumber ?? null,
          emp.npwp ?? null,
          comp.baseSalary,
          comp.structuralAllowance,
          comp.functionalAllowance,
          comp.serdosAllowance,
          comp.familyAllowance,
          comp.mealTransportAllowance,
          autoHonor,
          otherAllowance,
          breakdown.grossAmount,
          comp.bpjsHealthDeduction,
          comp.bpjsEmploymentDeduction,
          breakdown.pph21Deduction,
          comp.otherDeduction,
          breakdown.totalDeductions,
          breakdown.netAmount,
          input.notes?.trim() || null,
        ],
      );
    }

    return this.listPayrollSlips(periodMonth);
  }

  async updatePayrollSlipStatus(
    slipId: string,
    status: PayrollSlipStatus,
    syncedToKeuangan?: boolean,
  ): Promise<PayrollSlipDto> {
    const res = await this.getPool().query(
      `UPDATE hris.payroll_slips
       SET status = $2,
           synced_to_keuangan = COALESCE($3, synced_to_keuangan),
           paid_at = CASE WHEN $2 = 'DIBAYAR' THEN NOW() ELSE paid_at END
       WHERE id = $1::uuid
       RETURNING id::text`,
      [slipId, status, syncedToKeuangan ?? null],
    );
    if (!res.rows[0]) {
      throw new NotFoundException(`Slip gaji ${slipId} tidak ditemukan.`);
    }
    const all = await this.listPayrollSlips();
    const updated = all.find((s) => s.id === slipId);
    if (!updated) {
      throw new NotFoundException(`Slip gaji ${slipId} tidak ditemukan.`);
    }
    return updated;
  }

  async deletePayrollSlip(slipId: string): Promise<{ deleted: boolean; id: string }> {
    const res = await this.getPool().query<{ id: string; status: PayrollSlipStatus }>(
      'SELECT id::text, status FROM hris.payroll_slips WHERE id = $1::uuid',
      [slipId],
    );
    const row = res.rows[0];
    if (!row) {
      throw new NotFoundException(`Slip gaji ${slipId} tidak ditemukan.`);
    }
    if (row.status !== 'DRAFT') {
      throw new BadRequestException('Hanya slip gaji berstatus DRAFT yang dapat dihapus.');
    }
    await this.getPool().query('DELETE FROM hris.payroll_slips WHERE id = $1::uuid', [slipId]);
    return { deleted: true, id: slipId };
  }
}
