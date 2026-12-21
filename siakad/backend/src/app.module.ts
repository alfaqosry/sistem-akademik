import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AcademicLifecyclePgRepository } from './academic/academic-lifecycle.pg.repository';
import { AttendanceController } from './academic/attendance.controller';
import { AttendanceService } from './academic/attendance.service';
import { GradingController } from './academic/grading.controller';
import { GradingService } from './academic/grading.service';
import { GraduationController } from './academic/graduation.controller';
import { GraduationService } from './academic/graduation.service';
import { ClassOfferingsController } from './academic/class-offerings.controller';
import { ClassOfferingsPgRepository } from './academic/class-offerings.pg.repository';
import { ClassOfferingsService } from './academic/class-offerings.service';
import { KrsController } from './academic/krs.controller';
import { KrsService } from './academic/krs.service';
import { PddiktiController } from './academic/pddikti.controller';
import { PddiktiService } from './academic/pddikti.service';
import { LmsAdapter } from './adapters/lms.adapter';
import { SlimsAdapter } from './adapters/slims.adapter';
import { AuthController } from './auth/auth.controller';
import { KeycloakAuthGuard } from './auth/keycloak-auth.guard';
import { KeycloakAuthService } from './auth/keycloak-auth.service';
import { HealthController } from './health/health.controller';
import { HrisRestClient } from './integrations/hris-rest.client';
import { HrisWebhookController } from './integrations/hris-webhook.controller';
import { KeuanganRestClient } from './integrations/keuangan-rest.client';
import { KeuanganWebhookController } from './integrations/keuangan-webhook.controller';
import { SiakadDbProvider } from './siakad-db.provider';
import { SiakadPgRepository } from './siakad.pg.repository';
import { MasterDataController } from './master-data/master-data.controller';
import { MasterDataPgRepository } from './master-data/master-data.pg.repository';
import { MasterDataService } from './master-data/master-data.service';
import { LecturerPortalController } from './lecturer-portal/lecturer-portal.controller';
import { LecturerPortalService } from './lecturer-portal/lecturer-portal.service';
import { StudentPortalController } from './student-portal/student-portal.controller';
import { KrsPdfService } from './student-portal/krs-pdf.service';
import { StudentProfileDataService } from './student-portal/student-profile-data.service';
import { StudentPortalService } from './student-portal/student-portal.service';
import { StudentsController } from './students/students.controller';
import { StudentsService } from './students/students.service';

@Module({
  controllers: [
    HealthController,
    AuthController,
    KrsController,
    AttendanceController,
    GradingController,
    GraduationController,
    PddiktiController,
    StudentsController,
    StudentPortalController,
    LecturerPortalController,
    MasterDataController,
    ClassOfferingsController,
    HrisWebhookController,
    KeuanganWebhookController,
  ],
  providers: [
    SiakadDbProvider,
    SiakadPgRepository,
    AcademicLifecyclePgRepository,
    KeycloakAuthService,
    KeycloakAuthGuard,
    {
      provide: APP_GUARD,
      useClass: KeycloakAuthGuard,
    },
    SlimsAdapter,
    LmsAdapter,
    HrisRestClient,
    KeuanganRestClient,
    KrsService,
    AttendanceService,
    GradingService,
    GraduationService,
    PddiktiService,
    StudentsService,
    StudentPortalService,
    StudentProfileDataService,
    KrsPdfService,
    LecturerPortalService,
    MasterDataPgRepository,
    MasterDataService,
    ClassOfferingsPgRepository,
    ClassOfferingsService,
  ],
})
export class AppModule {}
