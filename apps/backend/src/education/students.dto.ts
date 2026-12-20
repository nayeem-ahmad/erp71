import { Type } from 'class-transformer';
import {
    ArrayMinSize,
    IsArray,
    IsIn,
    IsInt,
    IsOptional,
    IsString,
    IsUUID,
    MaxLength,
    Min,
    ValidateNested,
} from 'class-validator';

export class GuardianQuickCreateDto {
    @IsString()
    @MaxLength(120)
    name: string;

    @IsString()
    @MaxLength(40)
    phone: string;

    @IsOptional()
    @IsString()
    @MaxLength(240)
    address?: string;
}

export class AdmitStudentDto {
    @IsOptional()
    @IsUUID()
    storeId?: string;

    @IsString()
    @MaxLength(120)
    name: string;

    @IsOptional()
    @IsString()
    dateOfBirth?: string;

    @IsOptional()
    @IsString()
    @MaxLength(20)
    gender?: string;

    @IsOptional()
    @IsUUID()
    guardianCustomerId?: string;

    @IsOptional()
    @ValidateNested()
    @Type(() => GuardianQuickCreateDto)
    guardian?: GuardianQuickCreateDto;

    @IsUUID()
    sectionId: string;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    rollNo?: number;

    @IsOptional()
    @IsString()
    admissionDate?: string;

    @IsOptional()
    @IsString()
    notes?: string;
}

export class UpdateStudentDto {
    @IsOptional()
    @IsString()
    @MaxLength(120)
    name?: string;

    @IsOptional()
    @IsString()
    dateOfBirth?: string | null;

    @IsOptional()
    @IsString()
    @MaxLength(20)
    gender?: string | null;

    @IsOptional()
    @IsUUID()
    guardianCustomerId?: string;

    @IsOptional()
    @IsString()
    secondGuardianName?: string | null;

    @IsOptional()
    @IsString()
    secondGuardianPhone?: string | null;

    @IsOptional()
    @IsString()
    notes?: string | null;

    @IsOptional()
    @IsIn(['ACTIVE', 'INACTIVE', 'LEFT', 'ALUMNI'])
    status?: string;

    @IsOptional()
    @IsString()
    address?: string | null;

    @IsOptional()
    @IsString()
    bloodGroup?: string | null;
}

export class ListStudentsQueryDto {
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    page?: number;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    limit?: number;

    @IsOptional()
    @IsString()
    search?: string;

    @IsOptional()
    @IsUUID()
    yearId?: string;

    @IsOptional()
    @IsUUID()
    classId?: string;

    @IsOptional()
    @IsUUID()
    sectionId?: string;

    @IsOptional()
    @IsString()
    status?: string;

    @IsOptional()
    @IsString()
    storeId?: string;
}

export class CreateEnrollmentDto {
    @IsUUID()
    studentId: string;

    @IsUUID()
    academicYearId: string;

    @IsUUID()
    sectionId: string;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    rollNo?: number;

    @IsOptional()
    @IsString()
    enrolledOn?: string;
}

export class PromoteRepeatDto {
    @IsUUID()
    targetYearId: string;

    @IsUUID()
    targetSectionId: string;

    @IsArray()
    @ArrayMinSize(1)
    @IsUUID('4', { each: true })
    studentIds: string[];
}

export class LeaveEnrollmentDto {
    @IsIn(['LEFT', 'TRANSFERRED'])
    status: 'LEFT' | 'TRANSFERRED';

    @IsOptional()
    @IsString()
    leftOn?: string;
}
