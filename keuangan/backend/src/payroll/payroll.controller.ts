import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  UnauthorizedException,
} from '@nestjs/common';
import { PayrollService } from './payroll.service';
import { GeneratePayrollDto, PayrollSlipStatus } from './payroll.types';

@Controller('payroll')
export class PayrollController {
  constructor(private readonly payrollService: PayrollService) {}

  private assertServiceKey(providedKey?: string) {
    const expectedKey = process.env.SERVICE_API_KEY;
    if (expectedKey && providedKey && providedKey !== expectedKey) {
      throw new UnauthorizedException('API Key antar-layanan tidak valid');
    }
  }

  @Get('slips')
  listSlips(
    @Query('periodMonth') periodMonth?: string,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.payrollService.listSlips(periodMonth);
  }

  @Post('generate')
  generateSlips(
    @Body() body: GeneratePayrollDto,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.payrollService.generateSlips(body);
  }

  @Get('settings')
  getSettings(@Headers('x-service-api-key') apiKey?: string) {
    this.assertServiceKey(apiKey);
    return this.payrollService.getSettings();
  }

  @Patch('settings')
  updateSettings(
    @Body() body: { autoEnabled?: boolean; payDay?: number; payHour?: number },
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.payrollService.updateSettings(body);
  }

  @Get('batches')
  listBatches(@Headers('x-service-api-key') apiKey?: string) {
    this.assertServiceKey(apiKey);
    return this.payrollService.listBatches();
  }

  @Post('run-automatic')
  runAutomatic(
    @Body() body: { periodMonth?: string; force?: boolean; notes?: string },
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.payrollService.runAutomaticPayroll({
      periodMonth: body.periodMonth,
      force: body.force,
      notes: body.notes,
      triggerSource: 'MANUAL',
    });
  }

  @Patch('slips/:id/status')
  updateStatus(
    @Param('id') id: string,
    @Body() body: { status: PayrollSlipStatus },
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.payrollService.updateStatus(id, body.status);
  }

  @Delete('slips/:id')
  deleteSlip(
    @Param('id') id: string,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.payrollService.deleteSlip(id);
  }
}
