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
import { TuitionService } from './tuition.service';

@Controller('tuition')
export class TuitionController {
  constructor(private readonly tuitionService: TuitionService) {}

  private assertServiceKey(providedKey?: string) {
    const expectedKey = process.env.SERVICE_API_KEY;
    if (expectedKey && providedKey && providedKey !== expectedKey) {
      throw new UnauthorizedException('API Key antar-layanan tidak valid');
    }
  }

  // ---------- paket biaya per prodi ----------
  @Get('programs')
  listPrograms(@Headers('x-service-api-key') apiKey?: string) {
    this.assertServiceKey(apiKey);
    return this.tuitionService.listPrograms();
  }

  @Post('programs')
  createProgram(@Body() body: Record<string, unknown>, @Headers('x-service-api-key') apiKey?: string) {
    this.assertServiceKey(apiKey);
    return this.tuitionService.createProgram(body ?? {});
  }

  @Patch('programs/:id')
  updateProgram(
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.tuitionService.updateProgram(id, body ?? {});
  }

  @Delete('programs/:id')
  deleteProgram(@Param('id') id: string, @Headers('x-service-api-key') apiKey?: string) {
    this.assertServiceKey(apiKey);
    return this.tuitionService.deleteProgram(id);
  }

  // ---------- komponen tagihan ----------
  @Get('programs/:programId/components')
  listComponents(
    @Param('programId') programId: string,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.tuitionService.listComponents(programId);
  }

  @Post('programs/:programId/components')
  createComponent(
    @Param('programId') programId: string,
    @Body() body: Record<string, unknown>,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.tuitionService.createComponent(programId, body ?? {});
  }

  @Patch('components/:id')
  updateComponent(
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.tuitionService.updateComponent(id, body ?? {});
  }

  @Delete('components/:id')
  deleteComponent(@Param('id') id: string, @Headers('x-service-api-key') apiKey?: string) {
    this.assertServiceKey(apiKey);
    return this.tuitionService.deleteComponent(id);
  }

  // ---------- aturan diskon / potongan ----------
  @Get('discount-rules')
  listRules(
    @Query('programId') programId?: string,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.tuitionService.listRules(programId ?? null);
  }

  @Post('discount-rules')
  createRule(@Body() body: Record<string, unknown>, @Headers('x-service-api-key') apiKey?: string) {
    this.assertServiceKey(apiKey);
    return this.tuitionService.createRule(body ?? {});
  }

  @Patch('discount-rules/:id')
  updateRule(
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.tuitionService.updateRule(id, body ?? {});
  }

  @Delete('discount-rules/:id')
  deleteRule(@Param('id') id: string, @Headers('x-service-api-key') apiKey?: string) {
    this.assertServiceKey(apiKey);
    return this.tuitionService.deleteRule(id);
  }

  // ---------- simulasi, tagihan mahasiswa, diskon manual ----------
  @Post('preview')
  preview(@Body() body: Record<string, unknown>, @Headers('x-service-api-key') apiKey?: string) {
    this.assertServiceKey(apiKey);
    return this.tuitionService.preview({
      programId: body.programId as string | undefined,
      prodiCode: body.prodiCode as string | undefined,
      semesterCode: String(body.semesterCode ?? ''),
      semesterNo: Number(body.semesterNo ?? 1),
      sksTaken: body.sksTaken != null ? Number(body.sksTaken) : null,
      admissionYear: body.admissionYear != null ? Number(body.admissionYear) : null,
      admissionPath: (body.admissionPath as string | undefined) ?? null,
      uktGroup: body.uktGroup != null ? Number(body.uktGroup) : null,
      gpa: body.gpa != null ? Number(body.gpa) : null,
      selectedComponentCodes: (body.selectedComponentCodes as string[]) ?? [],
      manualDiscountRuleIds: (body.manualDiscountRuleIds as string[]) ?? [],
    });
  }

  @Get('bills')
  listBills(
    @Query('nim') nim?: string,
    @Query('semesterCode') semesterCode?: string,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.tuitionService.listBills({ nim, semesterCode });
  }

  @Post('bills')
  createBill(@Body() body: Record<string, unknown>, @Headers('x-service-api-key') apiKey?: string) {
    this.assertServiceKey(apiKey);
    return this.tuitionService.createBill({
      programId: body.programId as string | undefined,
      prodiCode: body.prodiCode as string | undefined,
      nim: String(body.nim ?? ''),
      customerName: String(body.customerName ?? ''),
      semesterCode: String(body.semesterCode ?? ''),
      semesterNo: Number(body.semesterNo ?? 1),
      sksTaken: body.sksTaken != null ? Number(body.sksTaken) : null,
      admissionYear: body.admissionYear != null ? Number(body.admissionYear) : null,
      admissionPath: (body.admissionPath as string | undefined) ?? null,
      uktGroup: body.uktGroup != null ? Number(body.uktGroup) : null,
      gpa: body.gpa != null ? Number(body.gpa) : null,
      selectedComponentCodes: (body.selectedComponentCodes as string[]) ?? [],
      manualDiscountRuleIds: (body.manualDiscountRuleIds as string[]) ?? [],
      dueDays: body.dueDays != null ? Number(body.dueDays) : undefined,
      notes: (body.notes as string | undefined) ?? null,
    });
  }

  @Get('bills/:id')
  getBill(@Param('id') id: string, @Headers('x-service-api-key') apiKey?: string) {
    this.assertServiceKey(apiKey);
    return this.tuitionService.getBill(id);
  }

  @Post('bills/:id/manual-discounts')
  addManualDiscount(
    @Param('id') id: string,
    @Body() body: { ruleId?: string; notes?: string },
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.tuitionService.addManualDiscount(id, String(body?.ruleId ?? ''), body?.notes ?? null);
  }

  @Delete('bills/:billId/discounts/:discountId')
  removeDiscount(
    @Param('billId') billId: string,
    @Param('discountId') discountId: string,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.tuitionService.removeDiscount(billId, discountId);
  }

  @Post('bills/:id/cancel')
  cancelBill(@Param('id') id: string, @Headers('x-service-api-key') apiKey?: string) {
    this.assertServiceKey(apiKey);
    return this.tuitionService.cancelBill(id);
  }
}
