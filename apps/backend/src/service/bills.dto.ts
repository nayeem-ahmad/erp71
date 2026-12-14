import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, Min, ValidateNested } from 'class-validator';
import { IsStoreIdOrAll } from '../common/store-id-or-all.validator';

export class BillTenderDto {
    @IsUUID()
    paymentMethodId: string;

    @Type(() => Number)
    @IsNumber()
    @Min(0.01)
    amount: number;
}

export class CollectBillDto {
    @IsArray()
    @ArrayMinSize(1)
    @ValidateNested({ each: true })
    @Type(() => BillTenderDto)
    tenders: BillTenderDto[];
}

export class AdjustBillDto {
    @Type(() => Number)
    @IsNumber()
    amount: number;

    @IsOptional()
    @IsString()
    description?: string;
}

export class ListBillsQueryDto {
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
}
