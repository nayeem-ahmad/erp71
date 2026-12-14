import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsDateString, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { IsStoreIdOrAll } from '../common/store-id-or-all.validator';

function toBoolean(value: unknown): boolean {
    return value === true || value === 'true' || value === '1';
}

export class AssignWorkOrderDto {
    @IsUUID()
    technicianEmployeeId: string;

    @IsOptional()
    @IsDateString()
    appointmentAt?: string;
}

export class CancelWorkOrderDto {
    @IsOptional()
    @IsString()
    @MaxLength(2000)
    note?: string;
}

export class DiagnoseWorkOrderDto {
    @IsUUID()
    symptomId: string;

    @Transform(({ value }) => toBoolean(value))
    @IsBoolean()
    physicalDamage: boolean;

    @IsOptional()
    @IsDateString()
    soldAt?: string;

    /** Ignored. Server computes warranty_mode. */
    @IsOptional()
    @IsString()
    warrantyMode?: string;
}

export class AckWorkOrderDto {
    @IsOptional()
    @IsString()
    @MaxLength(12)
    otp?: string;
}

export class ListWorkOrdersQueryDto {
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    page?: number;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(100)
    limit?: number;

    @IsOptional()
    @IsStoreIdOrAll()
    storeId?: string;

    @IsOptional()
    @IsString()
    status?: string;

    @IsOptional()
    @IsString()
    search?: string;

    @IsOptional()
    @IsDateString()
    from?: string;

    @IsOptional()
    @IsDateString()
    to?: string;

    @IsOptional()
    @Transform(({ value }) => value === true || value === '1' || value === 'true')
    @IsBoolean()
    mine?: boolean;
}
