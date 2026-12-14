import { Type } from 'class-transformer';
import { IsDateString, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

export class CreateCustomerObjectDto {
    @IsUUID()
    customerId: string;

    @IsUUID()
    productId: string;

    @IsString()
    @MaxLength(120)
    serialNumber: string;

    @IsOptional()
    @IsUUID()
    storeId?: string;

    @IsOptional()
    @IsDateString()
    soldAt?: string;

    @IsOptional()
    @IsDateString()
    productionDate?: string;

    @IsOptional()
    @IsString()
    @MaxLength(2000)
    notes?: string;
}

export class ListObjectsQueryDto {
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
    @IsString()
    search?: string;

    @IsOptional()
    @IsUUID()
    customerId?: string;
}

export class LookupObjectQueryDto {
    @IsString()
    @MaxLength(120)
    serial: string;
}
