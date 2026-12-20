import { Module, forwardRef } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AssetsModule } from '../assets/assets.module';
import { EducationHubController } from './education-hub.controller';
import { EducationHubService } from './education-hub.service';
import { SetupController } from './setup.controller';
import { SetupService } from './setup.service';
import { StudentsController } from './students.controller';
import { StudentsService } from './students.service';
import { EnrollmentsController } from './enrollments.controller';
import { FeesController } from './fees.controller';
import { FeesService } from './fees.service';
import { ScheduleController } from './schedule.controller';
import { ScheduleService } from './schedule.service';
import { AttendanceController } from './attendance.controller';
import { AttendanceService } from './attendance.service';
import { ExamsController } from './exams.controller';
import { ExamsService } from './exams.service';
import { MyClassesController } from './my-classes.controller';
import { MyClassesService } from './my-classes.service';

@Module({
    imports: [forwardRef(() => AuthModule), AssetsModule],
    controllers: [
        EducationHubController,
        SetupController,
        StudentsController,
        EnrollmentsController,
        FeesController,
        ScheduleController,
        AttendanceController,
        ExamsController,
        MyClassesController,
    ],
    providers: [
        EducationHubService,
        SetupService,
        StudentsService,
        FeesService,
        ScheduleService,
        AttendanceService,
        ExamsService,
        MyClassesService,
    ],
    exports: [
        EducationHubService,
        SetupService,
        StudentsService,
        FeesService,
        ScheduleService,
        AttendanceService,
        ExamsService,
        MyClassesService,
    ],
})
export class EducationModule {}
