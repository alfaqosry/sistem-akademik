import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { SlimsClearanceResult } from '../adapters/slims.adapter';
import { GraduationService, ProcessYudisiumDto } from './graduation.service';

@Controller('academic')
export class GraduationController {
  constructor(private readonly graduationService: GraduationService) {}

  @Get('slims/clearance')
  checkSlimsClearance(
    @Query('nim') nim: string,
    @Query('purpose') purpose: SlimsClearanceResult['purpose'] = 'YUDISIUM',
  ) {
    return this.graduationService.checkSlimsClearance(nim, purpose);
  }

  @Get('graduations')
  listGraduations() {
    return this.graduationService.listGraduations();
  }

  @Post('graduations/yudisium')
  processYudisium(@Body() body: ProcessYudisiumDto) {
    return this.graduationService.processYudisium(body);
  }
}
