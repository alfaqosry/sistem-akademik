import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { SsoUserProfile } from '../auth/keycloak-auth.service';
import {
  EditableProfileInput,
  StudentProfileDataService,
} from './student-profile-data.service';
import { KrsPdfService } from './krs-pdf.service';
import { StudentPortalService } from './student-portal.service';

interface StudentRequest {
  ssoUser?: SsoUserProfile;
}

@Controller('student-portal')
export class StudentPortalController {
  constructor(
    private readonly portalService: StudentPortalService,
    private readonly profileDataService: StudentProfileDataService,
    private readonly krsPdfService: KrsPdfService,
  ) {}

  /**
   * NIM dikunci dari token SSO mahasiswa bila ada.
   * Tanpa token mahasiswa (mode pratinjau admin), NIM diambil dari query/body.
   */
  private resolveNim(req: StudentRequest, nim?: string): string {
    const tokenNim = req.ssoUser?.nim;
    if (tokenNim) return tokenNim;
    if (nim && nim.trim()) return nim.trim();
    throw new BadRequestException('Parameter nim wajib diisi untuk portal mahasiswa.');
  }

  @Get('me')
  me(@Req() req: StudentRequest, @Query('nim') nim?: string) {
    return this.portalService.getProfileFull(this.resolveNim(req, nim));
  }

  @Get('overview')
  overview(
    @Req() req: StudentRequest,
    @Query('nim') nim?: string,
    @Query('semesterCode') semesterCode?: string,
  ) {
    return this.portalService.getOverview(this.resolveNim(req, nim), semesterCode);
  }

  @Get('krs')
  getKrs(
    @Req() req: StudentRequest,
    @Query('nim') nim?: string,
    @Query('semesterCode') semesterCode?: string,
  ) {
    return this.portalService.getKrsBundle(this.resolveNim(req, nim), semesterCode);
  }

  @Post('krs')
  submitKrs(
    @Req() req: StudentRequest,
    @Body() body: { nim?: string; semesterCode?: string; classIds?: string[] },
  ) {
    const nim = this.resolveNim(req, body?.nim);
    return this.portalService.submitKrsForStudent(
      nim,
      String(body?.semesterCode ?? ''),
      Array.isArray(body?.classIds) ? body.classIds : [],
    );
  }

  @Get('krs-sheet')
  krsSheet(
    @Req() req: StudentRequest,
    @Query('nim') nim?: string,
    @Query('semesterCode') semesterCode?: string,
  ) {
    return this.portalService.getKrsSheet(this.resolveNim(req, nim), semesterCode);
  }

  @Get('krs-sheet/pdf')
  async krsSheetPdf(
    @Req() req: StudentRequest,
    @Query('nim') nim: string | undefined,
    @Query('semesterCode') semesterCode: string | undefined,
    @Res() res: any,
  ) {
    const studentNim = this.resolveNim(req, nim);
    const sheet = await this.portalService.getKrsSheet(studentNim, semesterCode);
    const photo = await this.profileDataService.getVerifiedPhotoFile(studentNim);
    const pdf = await this.krsPdfService.buildKrsPdf(sheet, photo);
    const fileName = `KRS_${studentNim}_${sheet.semester.code}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('Content-Length', String(pdf.length));
    res.setHeader('Cache-Control', 'private, no-store');
    res.end(pdf);
  }

  @Get('schedule')
  schedule(
    @Req() req: StudentRequest,
    @Query('nim') nim?: string,
    @Query('semesterCode') semesterCode?: string,
  ) {
    return this.portalService.getSchedule(this.resolveNim(req, nim), semesterCode);
  }

  @Get('grades')
  grades(
    @Req() req: StudentRequest,
    @Query('nim') nim?: string,
    @Query('semesterCode') semesterCode?: string,
  ) {
    return this.portalService.getGrades(this.resolveNim(req, nim), semesterCode);
  }

  @Get('attendance')
  attendance(
    @Req() req: StudentRequest,
    @Query('nim') nim?: string,
    @Query('semesterCode') semesterCode?: string,
  ) {
    return this.portalService.getAttendance(this.resolveNim(req, nim), semesterCode);
  }

  @Get('billing')
  billing(@Req() req: StudentRequest, @Query('nim') nim?: string) {
    return this.portalService.getBilling(this.resolveNim(req, nim));
  }

  @Get('profile')
  profile(@Req() req: StudentRequest, @Query('nim') nim?: string) {
    return this.portalService.getProfileFull(this.resolveNim(req, nim));
  }

  // ---- Data diri lengkap (Formulir A-F) -----------------------------------
  @Get('profile-data')
  async profileData(@Req() req: StudentRequest, @Query('nim') nim?: string) {
    const resolved = this.resolveNim(req, nim);
    const [master, personal, documents] = await Promise.all([
      this.profileDataService.getMasterFields(resolved, req.ssoUser),
      this.profileDataService.getData(resolved, req.ssoUser),
      this.profileDataService.listDocuments(resolved, req.ssoUser),
    ]);
    return { master, personal, documents };
  }

  @Post('profile-data')
  saveProfileData(
    @Req() req: StudentRequest,
    @Body() body: { nim?: string; data?: EditableProfileInput },
  ) {
    const nim = this.resolveNim(req, body?.nim);
    return this.profileDataService.saveData(nim, body?.data ?? {}, req.ssoUser);
  }

  @Post('documents')
  uploadDocument(
    @Req() req: StudentRequest,
    @Body()
    body: {
      nim?: string;
      documentType?: string;
      fileName?: string;
      contentType?: string;
      base64?: string;
    },
  ) {
    const nim = this.resolveNim(req, body?.nim);
    return this.profileDataService.uploadDocument(nim, body, req.ssoUser);
  }

  @Get('documents/:type/file')
  async downloadDocument(
    @Req() req: StudentRequest,
    @Param('type') type: string,
    @Query('nim') nim?: string,
    @Res() res?: any,
  ) {
    const file = await this.profileDataService.getDocumentFile(
      this.resolveNim(req, nim),
      type,
      req.ssoUser,
    );
    if (res) {
      res.setHeader('Content-Type', file.contentType);
      res.setHeader('Content-Disposition', `inline; filename="${file.fileName}"`);
      res.setHeader('Cache-Control', 'private, max-age=60');
      res.send(file.buffer);
      return;
    }
    throw new BadRequestException('Respons unduh tidak tersedia.');
  }

  @Post('documents/:type/verify')
  verifyDocument(
    @Req() req: StudentRequest,
    @Param('type') type: string,
    @Body()
    body: { nim?: string; status?: 'VERIFIED' | 'REJECTED'; reason?: string },
  ) {
    return this.profileDataService.verifyDocument(
      this.resolveNim(req, body?.nim),
      type,
      body?.status === 'REJECTED' ? 'REJECTED' : 'VERIFIED',
      body?.reason ?? null,
      req.ssoUser,
    );
  }

  @Get('student-card')
  studentCard(@Req() req: StudentRequest, @Query('nim') nim?: string) {
    return this.profileDataService.getCardData(this.resolveNim(req, nim), req.ssoUser);
  }
}
