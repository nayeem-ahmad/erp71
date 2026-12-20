import { Type } from 'class-transformer';
import {
    ArrayMinSize,
    IsArray,
    IsBoolean,
    IsIn,
    IsInt,
    IsNumber,
    IsOptional,
    IsString,
    IsUUID,
    Max,
    MaxLength,
    Min,
    ValidateNested,
} from 'class-validator';

export class CreateYearDto {
    @IsString()
    @MaxLength(40)
    name: string;

    @IsString()
    startsOn: string;

    @IsString()
    endsOn: string;

    @IsOptional()
    @IsArray()
    @IsString({ each: true })
    weekdays?: string[];

    @IsOptional()
    @IsBoolean()
    isCurrent?: boolean;
}

export class UpdateYearDto {
    @IsOptional()
    @IsString()
    @MaxLength(40)
    name?: string;

    @IsOptional()
    @IsString()
    startsOn?: string;

    @IsOptional()
    @IsString()
    endsOn?: string;

    @IsOptional()
    @IsArray()
    @IsString({ each: true })
    weekdays?: string[];

    @IsOptional()
    @IsIn(['PLANNED', 'CURRENT', 'CLOSED'])
    status?: string;
}

export class CreateClassDto {
    @IsString()
    @MaxLength(80)
    name: string;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    sortOrder?: number;

    @IsOptional()
    @IsUUID()
    nextClassId?: string;
}

export class UpdateClassDto {
    @IsOptional()
    @IsString()
    @MaxLength(80)
    name?: string;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    sortOrder?: number;

    @IsOptional()
    @IsUUID()
    nextClassId?: string | null;

    @IsOptional()
    @IsBoolean()
    isActive?: boolean;
}

export class CreateSubjectDto {
    @IsString()
    @MaxLength(80)
    name: string;

    @IsOptional()
    @IsString()
    @MaxLength(20)
    code?: string;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    sortOrder?: number;
}

export class UpdateSubjectDto {
    @IsOptional()
    @IsString()
    @MaxLength(80)
    name?: string;

    @IsOptional()
    @IsString()
    @MaxLength(20)
    code?: string | null;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    sortOrder?: number;

    @IsOptional()
    @IsBoolean()
    isActive?: boolean;
}

export class CreateSectionDto {
    @IsUUID()
    academicYearId: string;

    @IsUUID()
    classId: string;

    @IsString()
    @MaxLength(40)
    name: string;

    @IsUUID()
    storeId: string;

    @IsOptional()
    @IsUUID()
    classTeacherEmployeeId?: string;

    @IsOptional()
    @IsIn(['MORNING', 'DAY', 'EVENING'])
    shift?: string;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    capacity?: number;
}

export class UpdateSectionDto {
    @IsOptional()
    @IsString()
    @MaxLength(40)
    name?: string;

    @IsOptional()
    @IsUUID()
    storeId?: string;

    @IsOptional()
    @IsUUID()
    classTeacherEmployeeId?: string | null;

    @IsOptional()
    @IsIn(['MORNING', 'DAY', 'EVENING'])
    shift?: string;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    capacity?: number | null;

    @IsOptional()
    @IsIn(['ACTIVE', 'CLOSED'])
    status?: string;
}

export class CreateOfferingDto {
    @IsUUID()
    academicYearId: string;

    @IsUUID()
    sectionId: string;

    @IsUUID()
    subjectId: string;

    @IsOptional()
    @IsUUID()
    teacherEmployeeId?: string;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    maxMarks?: number;
}

export class UpdateOfferingDto {
    @IsOptional()
    @IsUUID()
    teacherEmployeeId?: string | null;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    maxMarks?: number;

    @IsOptional()
    @IsBoolean()
    isActive?: boolean;
}

export class CreatePeriodDto {
    @IsUUID()
    academicYearId: string;

    @IsString()
    @MaxLength(40)
    name: string;

    @IsString()
    startsAt: string;

    @IsString()
    endsAt: string;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    sortOrder?: number;

    @IsOptional()
    @IsBoolean()
    isBreak?: boolean;
}

export class UpdatePeriodDto {
    @IsOptional()
    @IsString()
    @MaxLength(40)
    name?: string;

    @IsOptional()
    @IsString()
    startsAt?: string;

    @IsOptional()
    @IsString()
    endsAt?: string;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    sortOrder?: number;

    @IsOptional()
    @IsBoolean()
    isBreak?: boolean;
}

export class CreateFeeHeadDto {
    @IsString()
    @MaxLength(80)
    name: string;

    @IsOptional()
    @IsString()
    @MaxLength(20)
    code?: string;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    sortOrder?: number;
}

export class UpdateFeeHeadDto {
    @IsOptional()
    @IsString()
    @MaxLength(80)
    name?: string;

    @IsOptional()
    @IsString()
    @MaxLength(20)
    code?: string | null;

    @IsOptional()
    @IsBoolean()
    isActive?: boolean;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    sortOrder?: number;
}

export class FeePlanLineDto {
    @IsUUID()
    headId: string;

    @Type(() => Number)
    @IsNumber()
    @Min(0)
    amount: number;

    @IsIn(['ONCE', 'MONTHLY'])
    recurrence: string;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(28)
    dueDay?: number;
}

export class CreateFeePlanDto {
    @IsUUID()
    academicYearId: string;

    @IsUUID()
    classId: string;

    @IsOptional()
    @IsUUID()
    storeId?: string | null;

    @IsArray()
    @ArrayMinSize(1)
    @ValidateNested({ each: true })
    @Type(() => FeePlanLineDto)
    lines: FeePlanLineDto[];
}

export class UpdateFeePlanDto {
    @IsOptional()
    @IsArray()
    @ArrayMinSize(1)
    @ValidateNested({ each: true })
    @Type(() => FeePlanLineDto)
    lines?: FeePlanLineDto[];
}

export class GradeBandDto {
    @Type(() => Number)
    @IsNumber()
    minPercent: number;

    @Type(() => Number)
    @IsNumber()
    maxPercent: number;

    @IsString()
    @MaxLength(40)
    letter: string;

    @IsOptional()
    @Type(() => Number)
    @IsNumber()
    gpa?: number;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    sortOrder?: number;
}

export class CreateGradeScaleDto {
    @IsString()
    @MaxLength(80)
    name: string;

    @IsArray()
    @ArrayMinSize(1)
    @ValidateNested({ each: true })
    @Type(() => GradeBandDto)
    bands: GradeBandDto[];
}

export class UpdateGradeScaleDto {
    @IsOptional()
    @IsString()
    @MaxLength(80)
    name?: string;

    @IsOptional()
    @IsBoolean()
    isActive?: boolean;

    @IsOptional()
    @IsArray()
    @ArrayMinSize(1)
    @ValidateNested({ each: true })
    @Type(() => GradeBandDto)
    bands?: GradeBandDto[];
}
