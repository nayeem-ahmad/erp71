import { Type } from 'class-transformer';
import {
    ArrayMinSize,
    IsArray,
    IsNumber,
    IsOptional,
    IsString,
    IsUUID,
    Min,
    ValidateNested,
} from 'class-validator';

export class ListChargesQueryDto {
    @IsOptional()
    @Type(() => Number)
    @Min(1)
    page?: number;

    @IsOptional()
    @Type(() => Number)
    @Min(1)
    limit?: number;

    @IsOptional()
    @IsString()
    status?: string;

    @IsOptional()
    @IsUUID()
    sectionId?: string;

    @IsOptional()
    @IsUUID()
    studentId?: string;

    @IsOptional()
    @IsString()
    month?: string;

    @IsOptional()
    @IsString()
    storeId?: string;
}

export class IssueFeesDto {
    @IsOptional()
    @IsUUID()
    sectionId?: string;

    @IsOptional()
    @IsString()
    month?: string;

    @IsOptional()
    @IsString()
    through?: string;
}

export class AdhocChargeDto {
    @IsUUID()
    enrollmentId: string;

    @IsUUID()
    headId: string;

    @Type(() => Number)
    @IsNumber()
    @Min(0)
    amount: number;

    @IsString()
    dueOn: string;
}

export class FeeTenderDto {
    @IsUUID()
    paymentMethodId: string;

    @Type(() => Number)
    @IsNumber()
    @Min(0.01)
    amount: number;
}

export class CollectFeesDto {
    @IsUUID()
    customerId: string;

    @IsUUID()
    storeId: string;

    @IsArray()
    @ArrayMinSize(1)
    @ValidateNested({ each: true })
    @Type(() => FeeTenderDto)
    tenders: FeeTenderDto[];

    @IsOptional()
    @IsArray()
    @IsUUID('4', { each: true })
    chargeIds?: string[];
}

export class DueSmsDto {
    @IsArray()
    @ArrayMinSize(1)
    @IsUUID('4', { each: true })
    chargeIds: string[];
}

export class ListReceiptsQueryDto {
    @IsOptional()
    @Type(() => Number)
    @Min(1)
    page?: number;

    @IsOptional()
    @Type(() => Number)
    @Min(1)
    limit?: number;

    @IsOptional()
    @IsUUID()
    customerId?: string;

    @IsOptional()
    @IsString()
    storeId?: string;
}
