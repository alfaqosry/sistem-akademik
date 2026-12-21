import { Body, Controller, Delete, Get, Param, Post, Put, Req } from '@nestjs/common';
import { SsoCaller } from '../siakad.types';
import { AcademicSettingsRecord } from './class-offerings.pg.repository';
import { ClassOfferingsService, ClassOfferingInput } from './class-offerings.service';

type CallerReq = { ssoUser?: SsoCaller };

@Controller('academic')
export class ClassOfferingsController {
  constructor(private readonly service: ClassOfferingsService) {}

  @Get('lecturers')
  listLecturers() {
    return this.service.listLecturers();
  }

  @Post('classes')
  create(@Req() req: CallerReq, @Body() body: ClassOfferingInput) {
    return this.service.create(body, req.ssoUser);
  }

  @Put('classes/:id')
  update(@Req() req: CallerReq, @Param('id') id: string, @Body() body: ClassOfferingInput) {
    return this.service.update(id, body, req.ssoUser);
  }

  @Delete('classes/:id')
  deactivate(@Req() req: CallerReq, @Param('id') id: string) {
    return this.service.deactivate(id, req.ssoUser);
  }

  @Get('settings')
  getSettings() {
    return this.service.getSettings();
  }

  @Put('settings')
  updateSettings(@Req() req: CallerReq, @Body() body: Partial<AcademicSettingsRecord>) {
    return this.service.updateSettings(body, req.ssoUser);
  }
}
