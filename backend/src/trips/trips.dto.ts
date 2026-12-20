import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { COMPACT_VIEW } from '../common/constants';

function trimIfString(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class CreateTripDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @Transform(({ value }) => trimIfString(value))
  name: string;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  @Transform(({ value }) => trimIfString(value))
  description?: string;

  @IsString()
  @IsOptional()
  @MaxLength(10)
  currency?: string;
}

export class ListTripsQueryDto {
  @IsOptional()
  @IsIn([COMPACT_VIEW])
  view?: typeof COMPACT_VIEW;
}
