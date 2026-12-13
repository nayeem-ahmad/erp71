import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { IsStoreIdOrAll } from '../common/store-id-or-all.validator';

export const SERVICE_CHANNELS = ['PHONE', 'WALK_IN', 'POS'] as const;
export type ServiceChannel = (typeof SERVICE_CHANNELS)[number];

export class CreateComplaintDto {
    @IsOptional()
    @IsUUID()
    storeId?: string;

    @IsOptional()
    @IsUUID()
    concernStoreId?: string;

    @IsIn(SERVICE_CHANNELS)
    channel: ServiceChannel;

    @IsUUID()
    customerId: string;

    @IsString()
    @MaxLength(120)
    serialNumber: string;

    @IsUUID()
    productId: string;

    @IsOptional()
    @IsDateString()
    soldAt?: string;

    @IsOptional()
    @IsDateString()
    productionDate?: string;

    @IsOptional()
    @IsUUID()
    symptomId?: string;

    @IsOptional()
    @IsString()
    @MaxLength(2000)
    description?: string;

    @IsOptional()
    @IsDateString()
    appointmentAt?: string;
}

export class ListComplaintsQueryDto {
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
}
