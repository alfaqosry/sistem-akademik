import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { Response } from 'express';
import { KeuanganRestClient } from '../integrations/keuangan-rest.client';
import { HrisService } from './hris.service';
import {
  AssignPositionDto,
  AutoGenerateOrgStructureDto,
  CreateEmployeeDto,
  DocVerificationStatus,
  EmploymentStatus,
  TeachingRealizationDto,
  UpdateAssignmentSalaryDto,
  UpdateAssignmentTupoksiDto,
  UpdateEmployeeProfileDto,
  UploadEmployeeDocumentDto,
  UpsertEmployeeCompensationDto,
  UpsertOrgUnitDto,
  UpsertPositionAllowanceTariffDto,
  UpsertPositionMasterDto,
} from './hris.types';

@Controller()
export class HrisController {
  constructor(
    private readonly hrisService: HrisService,
    private readonly keuanganRestClient: KeuanganRestClient,
  ) {}

  private assertServiceKey(providedKey?: string) {
    const expectedKey = process.env.SERVICE_API_KEY;
    if (expectedKey && providedKey && providedKey !== expectedKey) {
      throw new UnauthorizedException('API Key antar-layanan tidak valid');
    }
  }

  @Get('health')
  health() {
    return {
      service: 'manajemen-pegawai-backend',
      status: 'ok',
      databaseMode: process.env.HRIS_DATABASE_URL ? 'postgresql' : 'in-memory',
      minioEnabled: this.hrisService.isMinioEnabled(),
    };
  }

  @Get('org-units')
  listOrgUnits(@Headers('x-service-api-key') apiKey?: string) {
    this.assertServiceKey(apiKey);
    return this.hrisService.listOrgUnits();
  }

  @Post('org-units')
  upsertOrgUnit(
    @Body() body: UpsertOrgUnitDto,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.hrisService.upsertOrgUnit(body);
  }

  @Post('org-units/auto-generate')
  autoGenerateOrgStructure(
    @Body() body: AutoGenerateOrgStructureDto,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.hrisService.autoGenerateOrgStructure(body);
  }

  @Patch('org-units/:code')
  updateOrgUnit(
    @Param('code') code: string,
    @Body() body: UpsertOrgUnitDto,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.hrisService.upsertOrgUnit({ ...body, code: body.code || code });
  }

  @Delete('org-units/:code')
  deleteOrgUnit(
    @Param('code') code: string,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.hrisService.deleteOrgUnit(code);
  }

  @Get('positions')
  listPositions(@Headers('x-service-api-key') apiKey?: string) {
    this.assertServiceKey(apiKey);
    return this.hrisService.listPositions();
  }

  @Post('positions')
  upsertPosition(
    @Body() body: UpsertPositionMasterDto,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.hrisService.upsertPosition(body);
  }

  @Delete('positions/:code')
  deletePosition(
    @Param('code') code: string,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.hrisService.deletePosition(code);
  }

  @Get('employees')
  listEmployees(@Headers('x-service-api-key') apiKey?: string) {
    this.assertServiceKey(apiKey);
    return this.hrisService.listEmployees();
  }

  @Post('employees')
  createEmployee(
    @Body() body: CreateEmployeeDto,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.hrisService.createEmployee(body);
  }

  @Patch('employees/:id')
  updateProfile(
    @Param('id') id: string,
    @Body() body: UpdateEmployeeProfileDto,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.hrisService.updateEmployeeProfile(id, body);
  }

  @Patch('employees/:id/status')
  updateStatus(
    @Param('id') id: string,
    @Body() body: { employmentStatus: EmploymentStatus },
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.hrisService.updateEmployeeStatus(id, body.employmentStatus);
  }

  @Get('employees/:id/roles')
  getEmployeeRoles(
    @Param('id') id: string,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.hrisService.getEmployeeRoles(id);
  }

  @Post('employees/:id/positions')
  assignPosition(
    @Param('id') id: string,
    @Body() body: AssignPositionDto,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.hrisService.assignPosition(id, body);
  }

  @Patch('employees/:id/positions/:assignmentId/tupoksi')
  updateAssignmentTupoksi(
    @Param('id') id: string,
    @Param('assignmentId') assignmentId: string,
    @Body() body: UpdateAssignmentTupoksiDto,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.hrisService.updateAssignmentTupoksi(id, assignmentId, body);
  }

  @Patch('employees/:id/positions/:assignmentId/salary')
  updateAssignmentSalary(
    @Param('id') id: string,
    @Param('assignmentId') assignmentId: string,
    @Body() body: UpdateAssignmentSalaryDto,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.hrisService.updateAssignmentSalary(id, assignmentId, body);
  }

  @Patch('employees/:id/positions/:assignmentId/revoke')
  revokePosition(
    @Param('id') id: string,
    @Param('assignmentId') assignmentId: string,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.hrisService.revokePosition(id, assignmentId);
  }

  @Get('employees/:id/documents')
  listDocuments(
    @Param('id') id: string,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.hrisService.listEmployeeDocuments(id);
  }

  @Post('employees/:id/documents')
  uploadDocument(
    @Param('id') id: string,
    @Body() body: UploadEmployeeDocumentDto,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.hrisService.uploadEmployeeDocument(id, body);
  }

  @Get('employees/:id/documents/:docId/file')
  async downloadDocumentFile(
    @Param('id') id: string,
    @Param('docId') docId: string,
    @Res() res: Response,
  ) {
    const { document, buffer } = await this.hrisService.getEmployeeDocumentFile(id, docId);
    res.setHeader('Content-Type', document.contentType || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${encodeURIComponent(document.fileName)}"`,
    );
    res.send(buffer);
  }

  @Patch('employees/:id/documents/:docId/verify')
  verifyDocument(
    @Param('id') id: string,
    @Param('docId') docId: string,
    @Body() body: { verificationStatus: DocVerificationStatus; notes?: string },
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.hrisService.verifyEmployeeDocument(
      id,
      docId,
      body.verificationStatus,
      body.notes,
    );
  }

  @Delete('employees/:id/documents/:docId')
  deleteDocument(
    @Param('id') id: string,
    @Param('docId') docId: string,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.hrisService.deleteEmployeeDocument(id, docId);
  }

  @Get('teaching-realizations')
  listRealizations(@Headers('x-service-api-key') apiKey?: string) {
    this.assertServiceKey(apiKey);
    return this.hrisService.listTeachingRealizations();
  }

  @Post('teaching-realizations')
  recordRealization(
    @Body() body: TeachingRealizationDto,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.hrisService.recordTeachingRealization(body);
  }

  @Post('employees/:id/submit-honor')
  async submitHonorToFinance(
    @Param('id') id: string,
    @Body() body: { semesterCode: string; totalAmount: number },
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    const emp = await this.hrisService.getEmployeeRoles(id);
    const delivered = await this.keuanganRestClient.submitHonorRequest({
      employeeId: emp.employeeId,
      employeeName: emp.fullNameWithTitles,
      semesterCode: body.semesterCode,
      totalAmount: body.totalAmount,
    });
    return { submitted: delivered, employeeId: emp.employeeId };
  }

  // ===== Manajemen Gaji, Tunjangan, Potongan, Slip Gaji =====

  @Get('payroll/allowance-tariffs')
  listAllowanceTariffs(@Headers('x-service-api-key') apiKey?: string) {
    this.assertServiceKey(apiKey);
    return this.hrisService.listAllowanceTariffs();
  }

  @Post('payroll/allowance-tariffs')
  upsertAllowanceTariff(
    @Body() body: UpsertPositionAllowanceTariffDto,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.hrisService.upsertAllowanceTariff(body);
  }

  @Get('payroll/compensations')
  listCompensations(@Headers('x-service-api-key') apiKey?: string) {
    this.assertServiceKey(apiKey);
    return this.hrisService.listEmployeeCompensations();
  }

  @Post('payroll/compensations/:employeeId')
  upsertCompensation(
    @Param('employeeId') employeeId: string,
    @Body() body: UpsertEmployeeCompensationDto,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.hrisService.upsertEmployeeCompensation(employeeId, body);
  }

  @Post('payroll/compensations/:employeeId/auto-calculate')
  autoCalculateCompensation(
    @Param('employeeId') employeeId: string,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.hrisService.autoCalculateEmployeeCompensation(employeeId);
  }

  /**
   * Sumber data penggajian untuk BAUK Keuangan (master gaji + honor SKS).
   * Dipakai BAUK untuk menerbitkan slip gaji; SIMPEG tidak lagi menerbitkan slip.
   */
  @Get('payroll/payroll-source')
  listPayrollSources(@Headers('x-service-api-key') apiKey?: string) {
    this.assertServiceKey(apiKey);
    return this.hrisService.listPayrollSources();
  }


}
