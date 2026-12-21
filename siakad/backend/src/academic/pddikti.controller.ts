import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { PddiktiService } from './pddikti.service';

@Controller('academic/pddikti')
export class PddiktiController {
  constructor(private readonly pddiktiService: PddiktiService) {}

  @Get('queue')
  listQueue(@Query('semesterCode') semesterCode?: string) {
    return this.pddiktiService.listQueue(semesterCode);
  }

  @Post('sync')
  syncQueue(
    @Body() body: { operatorEmployeeId?: string; semesterCode?: string },
  ) {
    return this.pddiktiService.syncQueue(
      body.operatorEmployeeId ?? 'emp-budi-001',
      body.semesterCode,
    );
  }
}
