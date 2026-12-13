import { Type } from 'class-transformer';
import {
    ArrayMaxSize,
    IsArray,
    IsBoolean,
    IsInt,
    IsNumber,
    IsOptional,
    IsString,
    IsUUID,
    MaxLength,
    Min,
} from 'class-validator';

export type ObjectImportRow = Record<string, unknown>;

export class ImportObjectsDto {
    @IsArray()
    @ArrayMaxSize(5000)
    rows: ObjectImportRow[];
}

export class UpsertChargeRateDto {
    @Type(() => Number)
    @IsNumber()
    @Min(0)
    amount: number;
}

export class CreateSymptomDto {
    @IsString()
    @MaxLength(40)
    code: string;

    @IsString()
    @MaxLength(120)
    label: string;

    @IsOptional()
    @IsString()
    @MaxLength(40)
    goodsClass?: string;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    sortOrder?: number;
}

export class UpdateSymptomDto {
    @IsOptional()
    @IsString()
    @MaxLength(120)
    label?: string;

    @IsOptional()
    @IsBoolean()
    isActive?: boolean;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    sortOrder?: number;

    @IsOptional()
    @IsString()
    @MaxLength(40)
    goodsClass?: string;
}

export class CreateBagDto {
    @IsUUID()
    employeeId: string;
}
