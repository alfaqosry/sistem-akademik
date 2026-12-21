import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import { SsoCaller } from '../siakad.types';
import { AttendanceService, RecordClassSessionDto } from './attendance.service';

type CallerReq = { ssoUser?: SsoCaller };

@Controller('academic/classes/:classId/sessions')
export class AttendanceController {
  constructor(private readonly attendanceService: AttendanceService) {}

  @Get()
  listSessions(@Param('classId') classId: string) {
    return this.attendanceService.listSessions(classId);
  }

  @Post()
  recordSession(
    @Req() req: CallerReq,
    @Param('classId') classId: string,
    @Body() body: RecordClassSessionDto,
  ) {
    return this.attendanceService.recordSession(classId, body, req.ssoUser);
  }
}
