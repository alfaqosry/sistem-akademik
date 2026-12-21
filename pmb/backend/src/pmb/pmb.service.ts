import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { MinioStorageAdapter } from '../adapters/minio-storage.adapter';
import {
  CreateFinanceInvoiceResponse,
  KeuanganRestClient,
} from '../integrations/keuangan-rest.client';
import { SiakadRestClient } from '../integrations/siakad-rest.client';
import { PmbPgRepository } from './pmb.pg.repository';
import {
  AdmissionPath,
  AdmissionWave,
  ApplicantDocument,
  ApplicantRecord,
  DocumentType,
  VerificationStatus,
} from './pmb.types';

@Injectable()
export class PmbService {
  private readonly waves: AdmissionWave[] = [
    {
      id: 'wave-2026-1',
      code: 'GEL-1-2026',
      name: 'Gelombang 1 TA 2026/2027',
      academicSemesterCode: '20261',
      registrationFee: 250000,
      reregistrationFee: 4500000,
      openAtIso: new Date(Date.now() - 14 * 86400_000).toISOString(),
      closeAtIso: new Date(Date.now() + 30 * 86400_000).toISOString(),
      isActive: true,
    },
  ];

  private readonly applicants = new Map<string, ApplicantRecord>([
    [
      'PMB-2026-0001',
      {
        id: 'app-2026-0001',
        waveId: 'wave-2026-1',
        waveCode: 'GEL-1-2026',
        academicSemesterCode: '20261',
        registrationNo: 'PMB-2026-0001',
        admissionPath: 'MANDIRI',
        targetProdiCode: '55201',
        targetProdiName: 'Teknik Informatika',
        nik: '3201031508080003',
        nisn: '0089876543',
        fullName: 'Rizky Pratama',
        email: 'rizky.pratama@example.com',
        motherMaidenName: 'Dewi Lestari',
        selectionStatus: 'PENDAFTAR',
        formInvoiceNumber: 'INV-PMB-FORM-0001',
        formFeePaid: false,
        reregistrationInvoiceNumber: null,
        reregistrationFeePaid: false,
        assignedNim: null,
        documents: [
          {
            id: 'doc-1',
            docType: 'KTP',
            objectStorageKey: 'pmb/2026/PMB-2026-0001/ktp.pdf',
            verificationStatus: 'MENUNGGU',
            uploadedAtIso: new Date().toISOString(),
          },
        ],
        createdAtIso: new Date().toISOString(),
        updatedAtIso: new Date().toISOString(),
      },
    ],
  ]);

  constructor(
    private readonly keuanganRestClient: KeuanganRestClient,
    private readonly siakadRestClient: SiakadRestClient,
    @Optional() private readonly pgRepo?: PmbPgRepository,
    @Optional() private readonly minioAdapter?: MinioStorageAdapter,
  ) {}

  private usePg(): boolean {
    return Boolean(this.pgRepo?.isEnabled());
  }

  async listWaves(): Promise<AdmissionWave[]> {
    if (this.usePg()) {
      return this.pgRepo!.listWaves();
    }
    return this.waves;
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
    if (this.usePg()) {
      return this.pgRepo!.createWave(input);
    }
    if (this.waves.some((w) => w.code === input.code)) {
      throw new ConflictException(`Kode gelombang ${input.code} sudah terdaftar`);
    }
    const wave: AdmissionWave = {
      id: `wave-${Date.now()}-${this.waves.length + 1}`,
      code: input.code,
      name: input.name,
      academicSemesterCode: input.academicSemesterCode,
      registrationFee: input.registrationFee ?? 250000,
      reregistrationFee: input.reregistrationFee ?? 4500000,
      openAtIso: input.openAtIso ?? new Date().toISOString(),
      closeAtIso:
        input.closeAtIso ?? new Date(Date.now() + 30 * 86400_000).toISOString(),
      isActive: true,
    };
    this.waves.push(wave);
    return wave;
  }

  async listApplicants(): Promise<ApplicantRecord[]> {
    if (this.usePg()) {
      return this.pgRepo!.listApplicants();
    }
    return Array.from(this.applicants.values());
  }

  async getApplicant(registrationNo: string): Promise<ApplicantRecord> {
    if (this.usePg()) {
      return this.pgRepo!.getApplicant(registrationNo);
    }
    const applicant = this.applicants.get(registrationNo);
    if (!applicant) {
      throw new NotFoundException(
        `Pendaftar dengan nomor ${registrationNo} tidak ditemukan`,
      );
    }
    return applicant;
  }

  async registerApplicant(input: {
    waveCode?: string;
    admissionPath: AdmissionPath;
    targetProdiCode: string;
    targetProdiName: string;
    nik: string;
    nisn?: string;
    fullName: string;
    email: string;
    motherMaidenName: string;
  }): Promise<{
    applicant: ApplicantRecord;
    financeInvoice: CreateFinanceInvoiceResponse;
  }> {
    if (!/^\d{16}$/.test(input.nik)) {
      throw new BadRequestException('NIK wajib terdiri dari tepat 16 digit angka');
    }
    if (!input.motherMaidenName.trim()) {
      throw new BadRequestException(
        'Nama ibu kandung wajib diisi untuk validasi PDDikti Neo Feeder',
      );
    }

    let applicant: ApplicantRecord;
    let registrationFee: number;

    if (this.usePg()) {
      const created = await this.pgRepo!.createApplicant(input);
      applicant = created.applicant;
      registrationFee = created.registrationFee;
    } else {
      const wave = input.waveCode
        ? this.waves.find((w) => w.code === input.waveCode && w.isActive)
        : this.waves.find((w) => w.isActive);

      if (!wave) {
        throw new NotFoundException('Gelombang pendaftaran aktif tidak ditemukan');
      }

      const nextSeq = String(this.applicants.size + 1).padStart(4, '0');
      const year = wave.academicSemesterCode.slice(0, 4);
      const registrationNo = `PMB-${year}-${nextSeq}`;
      const formInvoiceNumber = `INV-PMB-FORM-${nextSeq}`;
      const nowIso = new Date().toISOString();

      applicant = {
        id: `app-${Date.now()}-${this.applicants.size + 1}`,
        waveId: wave.id,
        waveCode: wave.code,
        academicSemesterCode: wave.academicSemesterCode,
        registrationNo,
        admissionPath: input.admissionPath,
        targetProdiCode: input.targetProdiCode,
        targetProdiName: input.targetProdiName,
        nik: input.nik,
        nisn: input.nisn,
        fullName: input.fullName,
        email: input.email,
        motherMaidenName: input.motherMaidenName,
        selectionStatus: 'PENDAFTAR',
        formInvoiceNumber,
        formFeePaid: false,
        reregistrationInvoiceNumber: null,
        reregistrationFeePaid: false,
        assignedNim: null,
        documents: [],
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
      };
      this.applicants.set(registrationNo, applicant);
      registrationFee = wave.registrationFee;
    }

    const financeInvoice = await this.keuanganRestClient.createInvoiceAndBriva({
      invoiceNumber: applicant.formInvoiceNumber!,
      nim: applicant.registrationNo,
      customerName: applicant.fullName,
      semesterCode: applicant.academicSemesterCode,
      invoiceKind: 'PMB_FORM',
      amount: registrationFee,
    });

    return { applicant, financeInvoice };
  }

  async uploadAndVerifyDocument(
    registrationNo: string,
    input: {
      docType: DocumentType;
      objectStorageKey?: string;
      verificationStatus?: VerificationStatus;
      contentBase64?: string;
      contentType?: string;
    },
  ): Promise<{ applicant: ApplicantRecord; storedInMinio: boolean }> {
    const applicant = await this.getApplicant(registrationNo);
    const status = input.verificationStatus ?? 'MENUNGGU';
    const key =
      input.objectStorageKey ??
      `pmb/${applicant.academicSemesterCode.slice(0, 4)}/${registrationNo}/${input.docType.toLowerCase()}.pdf`;

    const storageResult = this.minioAdapter
      ? await this.minioAdapter.putDocumentObject({
          objectKey: key,
          contentBase64: input.contentBase64,
          contentType: input.contentType,
          metadataNote: `${input.docType} untuk ${applicant.fullName} (${registrationNo})`,
        })
      : { storedInMinio: false, objectKey: key };

    if (this.usePg()) {
      const updated = await this.pgRepo!.upsertDocument(
        registrationNo,
        input.docType,
        storageResult.objectKey,
        status,
      );
      return { applicant: updated, storedInMinio: storageResult.storedInMinio };
    }

    const existing = applicant.documents.find((d) => d.docType === input.docType);
    if (existing) {
      existing.objectStorageKey = storageResult.objectKey;
      existing.verificationStatus = status;
      existing.uploadedAtIso = new Date().toISOString();
    } else {
      const doc: ApplicantDocument = {
        id: `doc-${Date.now()}-${applicant.documents.length + 1}`,
        docType: input.docType,
        objectStorageKey: storageResult.objectKey,
        verificationStatus: status,
        uploadedAtIso: new Date().toISOString(),
      };
      applicant.documents.push(doc);
    }

    applicant.updatedAtIso = new Date().toISOString();
    return { applicant, storedInMinio: storageResult.storedInMinio };
  }

  async decideSelection(
    registrationNo: string,
    decision: 'LULUS_SELEKSI' | 'TIDAK_LULUS',
  ): Promise<{
    applicant: ApplicantRecord;
    reregistrationInvoice?: CreateFinanceInvoiceResponse;
  }> {
    const applicant = await this.getApplicant(registrationNo);
    if (applicant.selectionStatus === 'TERDAFTAR_NIM') {
      throw new ConflictException(
        `Pendaftar ${registrationNo} sudah terdaftar dengan NIM ${applicant.assignedNim}`,
      );
    }

    if (decision === 'TIDAK_LULUS') {
      if (this.usePg()) {
        const res = await this.pgRepo!.setSelectionDecision(
          registrationNo,
          'TIDAK_LULUS',
          null,
        );
        return { applicant: res.applicant };
      }
      applicant.selectionStatus = 'TIDAK_LULUS';
      applicant.updatedAtIso = new Date().toISOString();
      return { applicant };
    }

    const seqPart = registrationNo.split('-').pop() ?? '0001';
    const reregInvoice = `INV-PMB-DU-${seqPart}`;

    let updatedApplicant: ApplicantRecord;
    let reregAmount: number;

    if (this.usePg()) {
      const res = await this.pgRepo!.setSelectionDecision(
        registrationNo,
        'MENUNGGU_DAFTAR_ULANG',
        reregInvoice,
      );
      updatedApplicant = res.applicant;
      reregAmount = res.reregistrationFee;
    } else {
      const wave = this.waves.find((w) => w.id === applicant.waveId);
      reregAmount = wave?.reregistrationFee ?? 4500000;
      applicant.selectionStatus = 'MENUNGGU_DAFTAR_ULANG';
      applicant.reregistrationInvoiceNumber = reregInvoice;
      applicant.updatedAtIso = new Date().toISOString();
      updatedApplicant = applicant;
    }

    const financeRes = await this.keuanganRestClient.createInvoiceAndBriva({
      invoiceNumber: reregInvoice,
      nim: updatedApplicant.registrationNo,
      customerName: updatedApplicant.fullName,
      semesterCode: updatedApplicant.academicSemesterCode,
      invoiceKind: 'DAFTAR_ULANG',
      amount: reregAmount,
    });

    return {
      applicant: updatedApplicant,
      reregistrationInvoice: financeRes,
    };
  }

  async markInvoicePaidFromWebhook(
    invoiceNumber: string,
    payerRef: string,
  ): Promise<ApplicantRecord | null> {
    if (this.usePg()) {
      return this.pgRepo!.markInvoicePaidFromWebhook(invoiceNumber, payerRef);
    }

    const applicant =
      this.applicants.get(payerRef) ??
      Array.from(this.applicants.values()).find(
        (a) =>
          a.formInvoiceNumber === invoiceNumber ||
          a.reregistrationInvoiceNumber === invoiceNumber,
      );

    if (!applicant) {
      return null;
    }

    if (applicant.formInvoiceNumber === invoiceNumber) {
      applicant.formFeePaid = true;
    }
    if (applicant.reregistrationInvoiceNumber === invoiceNumber) {
      applicant.reregistrationFeePaid = true;
    }
    applicant.updatedAtIso = new Date().toISOString();
    return applicant;
  }

  async finalizeNimToSiakad(registrationNo: string): Promise<{
    applicant: ApplicantRecord;
    siakadResult: { nim: string; enrolledAtIso: string };
  }> {
    const applicant = await this.getApplicant(registrationNo);

    if (applicant.assignedNim) {
      return {
        applicant,
        siakadResult: {
          nim: applicant.assignedNim,
          enrolledAtIso: applicant.updatedAtIso,
        },
      };
    }

    if (
      applicant.selectionStatus !== 'LULUS_SELEKSI' &&
      applicant.selectionStatus !== 'MENUNGGU_DAFTAR_ULANG'
    ) {
      throw new ForbiddenException(
        `Pendaftar ${registrationNo} belum lulus seleksi (status saat ini: ${applicant.selectionStatus})`,
      );
    }

    const hasValidDoc = applicant.documents.some(
      (d) => d.verificationStatus === 'VALID',
    );
    const hasRejectedDoc = applicant.documents.some(
      (d) => d.verificationStatus === 'DITOLAK',
    );
    if (!hasValidDoc || hasRejectedDoc) {
      throw new ForbiddenException(
        'Berkas pendaftar harus memiliki minimal 1 dokumen berstatus VALID dan tidak ada dokumen DITOLAK sebelum penerbitan NIM',
      );
    }

    if (!applicant.reregistrationFeePaid) {
      const clearance = await this.keuanganRestClient.checkClearance(
        applicant.registrationNo,
        applicant.academicSemesterCode,
      );
      if (!clearance.isCleared) {
        throw new ForbiddenException(
          `Daftar ulang belum lunas (${clearance.reason}): pelunasan di aplikasi Keuangan wajib sebelum NIM diterbitkan`,
        );
      }
      if (this.usePg()) {
        await this.pgRepo!.markReregFeePaid(applicant.registrationNo);
      }
      applicant.reregistrationFeePaid = true;
    }

    const siakadRes = await this.siakadRestClient.enrollStudentFromPmb({
      registrationNo: applicant.registrationNo,
      admissionPath: applicant.admissionPath,
      academicSemesterCode: applicant.academicSemesterCode,
      targetProdiCode: applicant.targetProdiCode,
      targetProdiName: applicant.targetProdiName,
      nik: applicant.nik,
      nisn: applicant.nisn,
      fullName: applicant.fullName,
      email: applicant.email,
      motherMaidenName: applicant.motherMaidenName,
    });

    const updated = this.usePg()
      ? await this.pgRepo!.setAssignedNim(applicant.registrationNo, siakadRes.nim)
      : (() => {
          applicant.assignedNim = siakadRes.nim;
          applicant.selectionStatus = 'TERDAFTAR_NIM';
          applicant.updatedAtIso = new Date().toISOString();
          return applicant;
        })();

    return {
      applicant: updated,
      siakadResult: {
        nim: siakadRes.nim,
        enrolledAtIso: siakadRes.enrolledAtIso,
      },
    };
  }
}
