import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { BriPaymentAdapter } from './adapters/bri-payment.adapter';
import { AuthController } from './auth/auth.controller';
import { KeycloakAuthGuard } from './auth/keycloak-auth.guard';
import { KeycloakAuthService } from './auth/keycloak-auth.service';
import { FinanceController } from './finance/finance.controller';
import { FinancePgRepository } from './finance/finance.pg.repository';
import { FinanceService } from './finance/finance.service';
import { BriPayrollAdapter } from './payroll/bri-payroll.adapter';
import { HrisPayrollClient } from './payroll/hris-payroll.client';
import { PayrollController } from './payroll/payroll.controller';
import { PayrollPgRepository } from './payroll/payroll.pg.repository';
import { PayrollAutoScheduler } from './payroll/payroll.scheduler';
import { PayrollService } from './payroll/payroll.service';
import { TuitionController } from './tuition/tuition.controller';
import { TuitionPgRepository } from './tuition/tuition.pg.repository';
import { TuitionService } from './tuition/tuition.service';

@Module({
  controllers: [FinanceController, PayrollController, AuthController, TuitionController],
  providers: [
    KeycloakAuthService,
    KeycloakAuthGuard,
    {
      provide: APP_GUARD,
      useClass: KeycloakAuthGuard,
    },
    BriPaymentAdapter,
    FinancePgRepository,
    FinanceService,
    PayrollPgRepository,
    PayrollService,
    HrisPayrollClient,
    BriPayrollAdapter,
    PayrollAutoScheduler,
    TuitionPgRepository,
    TuitionService,
  ],
})
export class AppModule {}
