import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { PmbService } from './pmb.service';
import { AdmissionPath, DocumentType, VerificationStatus } from './pmb.types';

@Controller('pmb')
export class PmbController {
  constructor(private readonly pmbService: PmbService) {}

  private assertServiceKey(providedKey?: string) {
    const expected = process.env.SERVICE_API_KEY;
    if (expected && providedKey && providedKey !== expected) {
      throw new UnauthorizedException('API Key antar-layanan tidak valid');
    }
  }

  @Get('waves')
  listWaves() {
    return this.pmbService.listWaves();
  }

  @Post('waves')
  createWave(
    @Body()
    body: {
      code: string;
      name: string;
      academicSemesterCode: string;
      registrationFee?: number;
      reregistrationFee?: number;
    },
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.pmbService.createWave(body);
  }

  @Get('applicants')
  listApplicants() {
    return this.pmbService.listApplicants();
  }

  @Get('applicants/:registrationNo')
  getApplicant(@Param('registrationNo') registrationNo: string) {
    return this.pmbService.getApplicant(registrationNo);
  }

  @Post('applicants')
  registerApplicant(
    @Body()
    body: {
      waveCode?: string;
      admissionPath: AdmissionPath;
      targetProdiCode: string;
      targetProdiName: string;
      nik: string;
      nisn?: string;
      fullName: string;
      email: string;
      motherMaidenName: string;
    },
  ) {
    return this.pmbService.registerApplicant(body);
  }

  @Post('applicants/:registrationNo/documents')
  uploadOrVerifyDocument(
    @Param('registrationNo') registrationNo: string,
    @Body()
    body: {
      docType: DocumentType;
      objectStorageKey?: string;
      verificationStatus?: VerificationStatus;
      contentBase64?: string;
      contentType?: string;
    },
  ) {
    return this.pmbService.uploadAndVerifyDocument(registrationNo, body);
  }

  @Post('applicants/:registrationNo/selection')
  decideSelection(
    @Param('registrationNo') registrationNo: string,
    @Body() body: { decision: 'LULUS_SELEKSI' | 'TIDAK_LULUS' },
  ) {
    return this.pmbService.decideSelection(registrationNo, body.decision);
  }

  @Post('applicants/:registrationNo/finalize-nim')
  finalizeNim(@Param('registrationNo') registrationNo: string) {
    return this.pmbService.finalizeNimToSiakad(registrationNo);
  }
}
