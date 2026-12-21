import { Body, Controller, Delete, Get, Param, Post, Put, Query, Req } from '@nestjs/common';
import { SsoCaller } from '../siakad.types';

type CallerReq = { ssoUser?: SsoCaller };
import {
  AcademicYearInput,
  CourseInput,
  CplInput,
  CpmkInput,
  CurriculumInput,
  EquivalenceInput,
  FacultyInput,
  GradeScaleInput,
  InstitutionInput,
  MasterDataService,
  PrerequisiteInput,
  ProgramInput,
  SemesterInput,
  StudentBiodataInput,
} from './master-data.service';

@Controller('master')
export class MasterDataController {
  constructor(private readonly service: MasterDataService) {}

  @Get('institution')
  getInstitution() { return this.service.getInstitution(); }

  @Put('institution')
  upsertInstitution(@Req() req: CallerReq, @Body() body: InstitutionInput) {
    return this.service.upsertInstitution(body, req.ssoUser);
  }

  @Get('faculties')
  listFaculties() { return this.service.listFaculties(); }

  @Post('faculties')
  createFaculty(@Req() req: CallerReq, @Body() body: FacultyInput) { return this.service.createFaculty(body, req.ssoUser); }

  @Put('faculties/:id')
  updateFaculty(@Req() req: CallerReq, @Param('id') id: string, @Body() body: FacultyInput) { return this.service.updateFaculty(id, body, req.ssoUser); }

  @Delete('faculties/:id')
  deactivateFaculty(@Req() req: CallerReq, @Param('id') id: string) { return this.service.deactivateFaculty(id, req.ssoUser); }

  @Get('programs')
  listPrograms() { return this.service.listPrograms(); }

  @Post('programs')
  createProgram(@Req() req: CallerReq, @Body() body: ProgramInput) { return this.service.createProgram(body, req.ssoUser); }

  @Put('programs/:id')
  updateProgram(@Req() req: CallerReq, @Param('id') id: string, @Body() body: ProgramInput) { return this.service.updateProgram(id, body, req.ssoUser); }

  @Delete('programs/:id')
  deactivateProgram(@Req() req: CallerReq, @Param('id') id: string) { return this.service.deactivateProgram(id, req.ssoUser); }

  @Get('academic-years')
  listAcademicYears() { return this.service.listAcademicYears(); }

  @Post('academic-years')
  createAcademicYear(@Req() req: CallerReq, @Body() body: AcademicYearInput) { return this.service.createAcademicYear(body, req.ssoUser); }

  @Put('academic-years/:id')
  updateAcademicYear(@Req() req: CallerReq, @Param('id') id: string, @Body() body: AcademicYearInput) { return this.service.updateAcademicYear(id, body, req.ssoUser); }

  @Get('semesters')
  listSemesters() { return this.service.listSemesters(); }

  @Post('semesters')
  createSemester(@Req() req: CallerReq, @Body() body: SemesterInput) { return this.service.createSemester(body, req.ssoUser); }

  @Put('semesters/:code')
  updateSemester(@Req() req: CallerReq, @Param('code') code: string, @Body() body: SemesterInput) { return this.service.updateSemester(code, body, req.ssoUser); }

  @Get('curricula')
  listCurricula(@Req() req: CallerReq, @Query('programId') programId?: string) { return this.service.listCurricula(programId, req.ssoUser); }

  @Post('curricula')
  createCurriculum(@Req() req: CallerReq, @Body() body: CurriculumInput) { return this.service.createCurriculum(body, req.ssoUser); }

  @Put('curricula/:id')
  updateCurriculum(@Req() req: CallerReq, @Param('id') id: string, @Body() body: CurriculumInput) { return this.service.updateCurriculum(id, body, req.ssoUser); }

  @Delete('curricula/:id')
  archiveCurriculum(@Req() req: CallerReq, @Param('id') id: string) { return this.service.archiveCurriculum(id, req.ssoUser); }

  @Get('courses')
  listCourses(@Req() req: CallerReq, @Query('curriculumId') curriculumId?: string) { return this.service.listCourses(curriculumId, req.ssoUser); }

  @Post('courses')
  createCourse(@Req() req: CallerReq, @Body() body: CourseInput) { return this.service.createCourse(body, req.ssoUser); }

  @Put('courses/:id')
  updateCourse(@Req() req: CallerReq, @Param('id') id: string, @Body() body: CourseInput) { return this.service.updateCourse(id, body, req.ssoUser); }

  @Delete('courses/:id')
  deactivateCourse(@Req() req: CallerReq, @Param('id') id: string) { return this.service.deactivateCourse(id, req.ssoUser); }

  @Get('cpls')
  listCpls(@Req() req: CallerReq, @Query('curriculumId') curriculumId?: string) { return this.service.listCpls(curriculumId, req.ssoUser); }

  @Post('cpls')
  createCpl(@Req() req: CallerReq, @Body() body: CplInput) { return this.service.createCpl(body, req.ssoUser); }

  @Put('cpls/:id')
  updateCpl(@Req() req: CallerReq, @Param('id') id: string, @Body() body: CplInput) { return this.service.updateCpl(id, body, req.ssoUser); }

  @Delete('cpls/:id')
  deactivateCpl(@Req() req: CallerReq, @Param('id') id: string) { return this.service.deactivateCpl(id, req.ssoUser); }

  @Get('cpms')
  listCpms(@Req() req: CallerReq, @Query('courseId') courseId?: string) { return this.service.listCpmks(courseId, req.ssoUser); }

  @Post('cpms')
  createCpmk(@Req() req: CallerReq, @Body() body: CpmkInput) { return this.service.createCpmk(body, req.ssoUser); }

  @Put('cpms/:id')
  updateCpmk(@Req() req: CallerReq, @Param('id') id: string, @Body() body: CpmkInput) { return this.service.updateCpmk(id, body, req.ssoUser); }

  @Delete('cpms/:id')
  async deleteCpmk(@Req() req: CallerReq, @Param('id') id: string) {
    await this.service.deleteCpmk(id, req.ssoUser);
    return { deleted: true, id };
  }

  @Get('prerequisites')
  listPrerequisites(@Req() req: CallerReq, @Query('courseId') courseId?: string) { return this.service.listPrerequisites(courseId, req.ssoUser); }

  @Post('prerequisites')
  createPrerequisite(@Req() req: CallerReq, @Body() body: PrerequisiteInput) { return this.service.createPrerequisite(body, req.ssoUser); }

  @Delete('prerequisites/:id')
  async deletePrerequisite(@Req() req: CallerReq, @Param('id') id: string) {
    await this.service.deletePrerequisite(id, req.ssoUser);
    return { deleted: true, id };
  }

  @Get('equivalences')
  listEquivalences() { return this.service.listEquivalences(); }

  @Post('equivalences')
  createEquivalence(@Req() req: CallerReq, @Body() body: EquivalenceInput) { return this.service.createEquivalence(body, req.ssoUser); }

  @Delete('equivalences/:id')
  async deleteEquivalence(@Req() req: CallerReq, @Param('id') id: string) {
    await this.service.deleteEquivalence(id, req.ssoUser);
    return { deleted: true, id };
  }

  @Get('grade-scales')
  listGradeScales() { return this.service.listGradeScales(); }

  @Post('grade-scales')
  createGradeScale(@Req() req: CallerReq, @Body() body: GradeScaleInput) { return this.service.createGradeScale(body, req.ssoUser); }

  @Put('grade-scales/:id')
  updateGradeScale(@Req() req: CallerReq, @Param('id') id: string, @Body() body: GradeScaleInput) { return this.service.updateGradeScale(id, body, req.ssoUser); }

  @Delete('grade-scales/:id')
  deactivateGradeScale(@Req() req: CallerReq, @Param('id') id: string) { return this.service.deactivateGradeScale(id, req.ssoUser); }

  @Get('students/:nim/biodata')
  getStudentBiodata(@Req() req: CallerReq, @Param('nim') nim: string) { return this.service.getStudentBiodata(nim, req.ssoUser); }

  @Put('students/:nim/biodata')
  updateStudentBiodata(@Req() req: CallerReq, @Param('nim') nim: string, @Body() body: StudentBiodataInput) {
    return this.service.updateStudentBiodata(nim, body, req.ssoUser);
  }
}
