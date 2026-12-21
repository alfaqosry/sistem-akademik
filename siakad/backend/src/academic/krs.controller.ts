import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { SsoCaller } from '../siakad.types';
import { KrsService } from './krs.service';

type CallerReq = { ssoUser?: SsoCaller };

@Controller('academic')
export class KrsController {
  constructor(private readonly krsService: KrsService) {}

  @Get('classes')
  listClasses(
    @Query('semesterCode') semesterCode?: string,
    @Query('programId') programId?: string,
  ) {
    return this.krsService.listClasses(semesterCode, programId);
  }

  @Get('krs/:nim')
  getKrs(@Param('nim') nim: string) {
    return this.krsService.getKrs(nim);
  }

  @Post('krs')
  submitKrs(
    @Body()
    body: {
      nim: string;
      studyProgramId: string;
      semesterCode: string;
      classIds: string[];
    },
  ) {
    return this.krsService.submitKrs(
      body.nim,
      body.studyProgramId,
      body.semesterCode,
      body.classIds,
    );
  }

  @Post('krs/:nim/approve')
  approveKrs(
    @Req() req: CallerReq,
    @Param('nim') nim: string,
    @Body() body: { approverEmployeeId: string },
  ) {
    return this.krsService.approveKrsWithHrisCheck(nim, body.approverEmployeeId, req.ssoUser);
  }
}
