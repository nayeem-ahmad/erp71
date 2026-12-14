import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsInt, IsUUID, Min, ValidateNested } from 'class-validator';

export class SpareLineDto {
    @IsUUID()
    productId: string;

    @Type(() => Number)
    @IsInt()
    @Min(1)
    quantity: number;
}

export class IssueSparesDto {
    @IsUUID()
    warehouseId: string;

    @IsArray()
    @ArrayMinSize(1)
    @ValidateNested({ each: true })
    @Type(() => SpareLineDto)
    lines: SpareLineDto[];
}

export class ReturnSparesDto {
    @IsArray()
    @ArrayMinSize(1)
    @ValidateNested({ each: true })
    @Type(() => SpareLineDto)
    lines: SpareLineDto[];
}
