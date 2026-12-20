import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsIn, IsOptional, IsString, IsUUID, ValidateNested } from 'class-validator';
import { ATTENDANCE_STATUSES } from './education.util';

export class AttendanceRowDto {
    @IsUUID()
    enrollmentId: string;

    @IsIn(ATTENDANCE_STATUSES as unknown as string[])
    status: string;
}

export class PutAttendanceDto {
    @IsUUID()
    sectionId: string;

    @IsString()
    date: string;

    @IsArray()
    @ArrayMinSize(1)
    @ValidateNested({ each: true })
    @Type(() => AttendanceRowDto)
    rows: AttendanceRowDto[];
}

export class ListAttendanceQueryDto {
    @IsUUID()
    sectionId: string;

    @IsString()
    date: string;
}

export class AttendanceSummaryQueryDto {
    @IsUUID()
    sectionId: string;

    @IsString()
    from: string;

    @IsString()
    to: string;
}
