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

export class ResultComponentDto {
    @IsOptional()
    @IsUUID()
    id?: string;

    @IsString()
    @MaxLength(80)
    name: string;

    @IsIn(['MARKS', 'ATTENDANCE'])
    source: string;

    @Type(() => Number)
    @IsNumber()
    weightPercent: number;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    maxMarks?: number;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(12)
    attemptCount?: number;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(12)
    countBest?: number;

    @IsOptional()
    @IsString()
    marksDueAt?: string | null;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    sortOrder?: number;
}

export class CreateExamTermDto {
    @IsUUID()
    academicYearId: string;

    @IsString()
    @MaxLength(80)
    name: string;

    @IsString()
    startsOn: string;

    @IsString()
    endsOn: string;

    @IsOptional()
    @IsIn(['MARKS', 'GRADES', 'BOTH'])
    resultMode?: string;

    @IsOptional()
    @IsUUID()
    gradeScaleId?: string;

    @IsOptional()
    @IsArray()
    @IsUUID('4', { each: true })
    classIds?: string[];

    @IsOptional()
    @IsString()
    marksDueAt?: string;

    @IsOptional()
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => ResultComponentDto)
    components?: ResultComponentDto[];
}

export class UpdateExamTermDto {
    @IsOptional()
    @IsString()
    @MaxLength(80)
    name?: string;

    @IsOptional()
    @IsString()
    startsOn?: string;

    @IsOptional()
    @IsString()
    endsOn?: string;

    @IsOptional()
    @IsIn(['MARKS', 'GRADES', 'BOTH'])
    resultMode?: string;

    @IsOptional()
    @IsUUID()
    gradeScaleId?: string | null;

    @IsOptional()
    @IsArray()
    @IsUUID('4', { each: true })
    classIds?: string[];

    @IsOptional()
    @IsString()
    marksDueAt?: string | null;

    @IsOptional()
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => ResultComponentDto)
    components?: ResultComponentDto[];
}

export class ExamMarkRowDto {
    @IsUUID()
    enrollmentId: string;

    @IsOptional()
    @Type(() => Number)
    @IsNumber()
    marks?: number | null;

    @IsOptional()
    @IsBoolean()
    isAbsent?: boolean;
}

export class PutExamMarksDto {
    @IsUUID()
    columnId: string;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    attemptNo?: number;

    @IsArray()
    @ArrayMinSize(1)
    @ValidateNested({ each: true })
    @Type(() => ExamMarkRowDto)
    rows: ExamMarkRowDto[];
}

export class PatchAttemptsDto {
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(12)
    attemptCount: number;

    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(12)
    countBest: number;
}
