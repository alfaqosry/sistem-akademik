import { Controller, Get, Query, Req } from '@nestjs/common';
import { SsoCaller } from '../siakad.types';
import { LecturerPortalService } from './lecturer-portal.service';

interface LecturerRequest {
  ssoUser?: SsoCaller;
}

/**
 * Portal Dosen (Tahap 3). Semua endpoint dibatasi server ke kelas ampu
 * dan anak bimbingan dosen yang login; employeeId pada query hanya
 * berlaku pada mode demo tanpa identitas SSO.
 */
@Controller('lecturer-portal')
export class LecturerPortalController {
  constructor(private readonly portalService: LecturerPortalService) {}

  @Get('me')
  me(
    @Req() req: LecturerRequest,
    @Query('employeeId') employeeId?: string,
    @Query('semesterCode') semesterCode?: string,
  ) {
    return this.portalService.getOverview(req.ssoUser, employeeId, semesterCode);
  }

  @Get('overview')
  overview(
    @Req() req: LecturerRequest,
    @Query('employeeId') employeeId?: string,
    @Query('semesterCode') semesterCode?: string,
  ) {
    return this.portalService.getOverview(req.ssoUser, employeeId, semesterCode);
  }

  @Get('schedule')
  schedule(
    @Req() req: LecturerRequest,
    @Query('employeeId') employeeId?: string,
    @Query('semesterCode') semesterCode?: string,
  ) {
    return this.portalService.getSchedule(req.ssoUser, employeeId, semesterCode);
  }

  @Get('classes')
  classes(
    @Req() req: LecturerRequest,
    @Query('employeeId') employeeId?: string,
    @Query('semesterCode') semesterCode?: string,
  ) {
    return this.portalService.getClasses(req.ssoUser, employeeId, semesterCode);
  }

  @Get('advisees')
  advisees(
    @Req() req: LecturerRequest,
    @Query('employeeId') employeeId?: string,
    @Query('semesterCode') semesterCode?: string,
  ) {
    return this.portalService.getAdvisees(req.ssoUser, employeeId, semesterCode);
  }

  @Get('profile')
  profile(@Req() req: LecturerRequest, @Query('employeeId') employeeId?: string) {
    return this.portalService.getProfile(req.ssoUser, employeeId);
  }
}
