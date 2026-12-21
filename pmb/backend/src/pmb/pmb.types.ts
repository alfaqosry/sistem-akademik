export type AdmissionPath = 'SNBP' | 'SNBT' | 'MANDIRI' | 'RPL' | 'PINDAHAN';

export type SelectionStatus =
  | 'PENDAFTAR'
  | 'LULUS_SELEKSI'
  | 'MENUNGGU_DAFTAR_ULANG'
  | 'TERDAFTAR_NIM'
  | 'TIDAK_LULUS';

export type DocumentType =
  | 'KTP'
  | 'KK'
  | 'IJAZAH_SKL'
  | 'RAPOR'
  | 'PAS_FOTO'
  | 'PORTOFOLIO_RPL';

export type VerificationStatus = 'MENUNGGU' | 'VALID' | 'DITOLAK';

export interface AdmissionWave {
  id: string;
  code: string;
  name: string;
  academicSemesterCode: string;
  registrationFee: number;
  reregistrationFee: number;
  openAtIso: string;
  closeAtIso: string;
  isActive: boolean;
}

export interface ApplicantDocument {
  id: string;
  docType: DocumentType;
  objectStorageKey: string;
  verificationStatus: VerificationStatus;
  uploadedAtIso: string;
}

export interface ApplicantRecord {
  id: string;
  waveId: string;
  waveCode: string;
  academicSemesterCode: string;
  registrationNo: string;
  admissionPath: AdmissionPath;
  targetProdiCode: string;
  targetProdiName: string;
  nik: string;
  nisn?: string;
  fullName: string;
  email: string;
  motherMaidenName: string;
  selectionStatus: SelectionStatus;
  formInvoiceNumber: string | null;
  formFeePaid: boolean;
  reregistrationInvoiceNumber: string | null;
  reregistrationFeePaid: boolean;
  assignedNim: string | null;
  documents: ApplicantDocument[];
  createdAtIso: string;
  updatedAtIso: string;
}
