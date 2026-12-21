import {
  Body,
  Controller,
  Get,
  Headers,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { StudentRecord, StudentsService } from './students.service';
import { SsoCaller } from '../siakad.types';

type CallerReq = { ssoUser?: SsoCaller };

@Controller('students')
export class StudentsController {
  constructor(private readonly studentsService: StudentsService) {}

  private assertServiceKey(providedKey?: string) {
    const expected = process.env.SERVICE_API_KEY;
    if (expected && providedKey && providedKey !== expected) {
      throw new UnauthorizedException('API Key antar-layanan tidak valid');
    }
  }

  @Get()
  listStudents(@Req() req: CallerReq, @Headers('x-service-api-key') apiKey?: string) {
    this.assertServiceKey(apiKey);
    const expected = process.env.SERVICE_API_KEY;
    const internal = Boolean(expected && apiKey && apiKey === expected);
    return this.studentsService.listStudents(req.ssoUser, internal);
  }

  @Post('enroll-from-pmb')
  enrollFromPmb(
    @Body()
    body: {
      registrationNo: string;
      admissionPath: StudentRecord['admissionPath'];
      academicSemesterCode: string;
      targetProdiCode: string;
      targetProdiName: string;
      nik: string;
      nisn?: string;
      fullName: string;
      email: string;
      motherMaidenName: string;
    },
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    this.assertServiceKey(apiKey);
    return this.studentsService.enrollFromPmb(body);
  }
}
