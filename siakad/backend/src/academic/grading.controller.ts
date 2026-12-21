import { Body, Controller, Get, Param, Post, Put, Query, Req } from '@nestjs/common';
import { SsoCaller } from '../siakad.types';
import { GradingService, InputGradeDto } from './grading.service';

type CallerReq = { ssoUser?: SsoCaller };

@Controller('academic')
export class GradingController {
  constructor(private readonly gradingService: GradingService) {}

  @Post('grades')
  inputGrade(@Req() req: CallerReq, @Body() body: InputGradeDto) {
    return this.gradingService.inputGrade(body, req.ssoUser);
  }

  @Post('grades/lock')
  lockGrades(
    @Req() req: CallerReq,
    @Body()
    body: { nim: string; semesterCode: string; approverEmployeeId: string },
  ) {
    return this.gradingService.lockGrades(
      body.nim,
      body.semesterCode,
      body.approverEmployeeId,
      req.ssoUser,
    );
  }

  @Get('grades/components')
  listGradeComponents(
    @Query('nim') nim: string,
    @Query('semesterCode') semesterCode = '20261',
    @Query('classId') classId: string,
  ) {
    return this.gradingService.listGradeComponents(nim, semesterCode, classId);
  }

  @Put('grades/components')
  upsertGradeComponents(
    @Req() req: CallerReq,
    @Body()
    body: {
      nim: string;
      semesterCode: string;
      classId: string;
      lecturerEmployeeId: string;
      allowAttendanceException?: boolean;
      components: Array<{ code: string; name: string; weightPercent: number; score: number | null }>;
    },
  ) {
    return this.gradingService.upsertGradeComponents({ ...body, caller: req.ssoUser });
  }

  @Post('grades/revisions')
  createGradeRevision(
    @Req() req: CallerReq,
    @Body()
    body: {
      nim: string;
      semesterCode: string;
      classId: string;
      lecturerEmployeeId: string;
      newNumericScore: number;
      reason: string;
    },
  ) {
    return this.gradingService.createGradeRevision({ ...body, caller: req.ssoUser });
  }

  @Get('grades/revisions')
  listGradeRevisions(@Query('semesterCode') semesterCode?: string) {
    return this.gradingService.listGradeRevisions(semesterCode);
  }

  @Post('grades/revisions/:id/decide')
  decideGradeRevision(
    @Req() req: CallerReq,
    @Param('id') id: string,
    @Body()
    body: {
      approverEmployeeId: string;
      approve: boolean;
      decisionNote?: string | null;
      semesterCode?: string;
    },
  ) {
    return this.gradingService.decideGradeRevision({ revisionId: id, ...body, caller: req.ssoUser });
  }

  @Get('evaluations/:nim')
  getStudyEvaluations(@Param('nim') nim: string) {
    return this.gradingService.getStudyEvaluations(nim);
  }

  @Post('evaluations/recalculate')
  recalculateStudyEvaluation(
    @Body() body: { nim: string; semesterCode: string },
  ) {
    return this.gradingService.recalculateStudyEvaluation(body.nim, body.semesterCode);
  }

  @Get('khs')
  getKhs(
    @Query('nim') nim: string,
    @Query('semesterCode') semesterCode = '20261',
  ) {
    return this.gradingService.getKhs(nim, semesterCode);
  }
}
