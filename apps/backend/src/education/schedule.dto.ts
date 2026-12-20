import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class ListScheduleQueryDto {
    @IsOptional()
    @IsUUID()
    sectionId?: string;

    @IsOptional()
    @IsUUID()
    teacherEmployeeId?: string;

    @IsOptional()
    @IsUUID()
    academicYearId?: string;
}

export class UpsertSlotDto {
    @IsUUID()
    sectionId: string;

    @IsString()
    weekday: string;

    @IsUUID()
    periodId: string;

    @IsUUID()
    offeringId: string;

    @IsOptional()
    @IsString()
    @MaxLength(80)
    room?: string;
}
