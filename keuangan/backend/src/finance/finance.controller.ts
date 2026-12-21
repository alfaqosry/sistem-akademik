import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
  UnauthorizedException,
} from '@nestjs/common';
import { DispensationRecord, FinanceService, InvoiceRecord } from './finance.service';

@Controller()
export class FinanceController {
  constructor(private readonly financeService: FinanceService) {}

  private assertServiceKey(providedKey?: string) {
    const expectedKey = process.env.SERVICE_API_KEY;
    if (expectedKey && providedKey && providedKey !== expectedKey) {
      throw new UnauthorizedException('API Key antar-layanan tidak valid');
    }
  }

  @Get('health')
  health() {
    return {
      service: 'keuangan-backend',
      status: 'ok',
      paymentMode: this.financeService.getPaymentMode(),
      databaseMode: process.env.KEUANGAN_DATABASE_URL ? 'postgresql' : 'in-memory',
    };
  }

  @Get('fee-components')
  listFeeComponents(@Headers('x-service-api-key') apiKey?: string) {
    this.assertServiceKey(apiKey);
    return this.financeService.listFeeComponents();
  }

  @Post('fee-components')
  createFeeComponent(
    @Body() body: { code: string; name: string; defaultAmount: number },
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.financeService.createFeeComponent(body);
  }

  @Get('payments')
  listPayments(
    @Query('nim') nim: string | undefined,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.financeService.listPayments(nim);
  }

  @Get('invoices')
  listInvoices(@Headers('x-service-api-key') apiKey?: string) {
    this.assertServiceKey(apiKey);
    return this.financeService.listInvoices();
  }

  @Post('invoices')
  createInvoice(
    @Body()
    body: {
      invoiceNumber: string;
      nim: string;
      customerName: string;
      semesterCode: string;
      invoiceKind: InvoiceRecord['invoiceKind'];
      amount: number;
    },
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.financeService.createInvoice(body);
  }

  @Get('invoices/check-clearance')
  checkClearance(
    @Query('nim') nim: string,
    @Query('semesterCode') semesterCode: string,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.financeService.checkClearance(nim, semesterCode);
  }

  @Post('invoices/:invoiceNumber/briva')
  createBriva(
    @Param('invoiceNumber') invoiceNumber: string,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.financeService.createBriva(invoiceNumber);
  }

  @Post('mock/pay')
  simulateMockPay(
    @Body() body: { invoiceNumber: string; idempotencyKey?: string },
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    const key = body.idempotencyKey ?? `mock-${body.invoiceNumber}-${Date.now()}`;
    return this.financeService.simulateMockPayment(body.invoiceNumber, key);
  }

  @Get('dispensations')
  listDispensations(@Headers('x-service-api-key') apiKey?: string) {
    this.assertServiceKey(apiKey);
    return this.financeService.listDispensations();
  }

  @Post('dispensations')
  issueDispensation(
    @Body() body: DispensationRecord,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.financeService.issueDispensation(body);
  }

  @Get('payrolls/honor-requests')
  listHonorRequests(@Headers('x-service-api-key') apiKey?: string) {
    this.assertServiceKey(apiKey);
    return this.financeService.listHonorPayoutRequests();
  }

  @Post('payrolls/honor-request')
  recordHonorRequest(
    @Body()
    body: {
      employeeId: string;
      employeeName: string;
      semesterCode: string;
      totalAmount: number;
    },
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.financeService.recordHonorPayoutRequest(body);
  }

  @Post('payrolls/honor-requests/:id/pay')
  payHonorRequest(
    @Param('id') id: string,
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.financeService.markHonorPayoutPaid(id);
  }
}
