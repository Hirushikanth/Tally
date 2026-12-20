import {
  IsString,
  IsInt,
  IsPositive,
  IsOptional,
  IsArray,
  ValidateNested,
  IsEnum,
  IsNotEmpty,
  IsObject,
  ArrayMaxSize,
  ArrayMinSize,
  IsIn,
  IsNumber,
  Max,
  MaxLength,
  Min,
  Validate,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { BusinessEventType } from '@prisma/client';
import { COMPACT_VIEW } from '../../common/constants';
import { PaginationQueryDto } from '../../common/pagination/pagination.dto';

export class ListEventsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn([COMPACT_VIEW])
  view?: typeof COMPACT_VIEW;
}

/** Trim a string value if present; non-strings are left for IsString to reject. */
function trimIfString(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class PayerDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  memberId: string;

  @IsInt()
  @Min(0)
  @Max(2147483647)
  amountPaid: number;
}

export class PercentageShareDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  memberId: string;

  @IsNumber()
  @IsPositive()
  percent: number;
}

export class ExactShareDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  memberId: string;

  @IsInt()
  @Min(0)
  @Max(2147483647)
  shareOwed: number;
}

export class WeightShareDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  memberId: string;

  @IsNumber()
  @IsPositive()
  weight: number;
}

export enum SplitMethod {
  EQUAL = 'EQUAL',
  PERCENTAGE = 'PERCENTAGE',
  EXACT = 'EXACT',
  CUSTOM = 'CUSTOM',
  SHARES = 'SHARES',
}

export class EqualSplitDto {
  @IsEnum(SplitMethod)
  method: SplitMethod.EQUAL;

  @IsArray()
  @IsString({ each: true })
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @MaxLength(100, { each: true })
  participantIds: string[];
}

@ValidatorConstraint({ name: 'percentageSharesSumTo100', async: false })
class PercentageSharesSumTo100Constraint implements ValidatorConstraintInterface {
  validate(shares: PercentageShareDto[]): boolean {
    if (!Array.isArray(shares)) {
      return false;
    }
    const total = shares.reduce((sum, s) => sum + s.percent, 0);
    return Math.abs(total - 100) <= 1e-9;
  }

  defaultMessage(): string {
    return 'percentage shares must sum to 100';
  }
}

export class PercentageSplitDto {
  @IsEnum(SplitMethod)
  method: SplitMethod.PERCENTAGE;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PercentageShareDto)
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @Validate(PercentageSharesSumTo100Constraint)
  shares: PercentageShareDto[];
}

export class ExactSplitDto {
  @IsEnum(SplitMethod)
  method: SplitMethod; // EXACT or CUSTOM

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ExactShareDto)
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  shares: ExactShareDto[];
}

export class WeightSplitDto {
  @IsEnum(SplitMethod)
  method: SplitMethod.SHARES;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => WeightShareDto)
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  shares: WeightShareDto[];
}

export type SplitDto =
  EqualSplitDto | PercentageSplitDto | ExactSplitDto | WeightSplitDto;

@ValidatorConstraint({ name: 'splitMethodKnown', async: false })
class SplitMethodKnownConstraint implements ValidatorConstraintInterface {
  validate(split: { method?: unknown }): boolean {
    return (
      typeof split === 'object' &&
      split !== null &&
      typeof split.method === 'string' &&
      Object.values(SplitMethod).includes(split.method as SplitMethod)
    );
  }

  defaultMessage(): string {
    return 'split must declare a known method (EQUAL, PERCENTAGE, EXACT, CUSTOM, SHARES)';
  }
}

export class CreateSharedExpenseDto {
  @IsInt()
  @IsPositive()
  @Max(2147483647)
  amount: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PayerDto)
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  payers: PayerDto[];

  @IsObject()
  @IsNotEmpty()
  @Validate(SplitMethodKnownConstraint)
  @ValidateNested()
  @Type(() => Object, {
    keepDiscriminatorProperty: true,
    discriminator: {
      property: 'method',
      subTypes: [
        { value: EqualSplitDto, name: SplitMethod.EQUAL },
        { value: PercentageSplitDto, name: SplitMethod.PERCENTAGE },
        { value: ExactSplitDto, name: SplitMethod.EXACT },
        { value: ExactSplitDto, name: SplitMethod.CUSTOM },
        { value: WeightSplitDto, name: SplitMethod.SHARES },
      ],
    },
  })
  split: SplitDto;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Transform(({ value }) => trimIfString(value))
  category?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  @Transform(({ value }) => trimIfString(value))
  notes?: string;
}

export class CreateLoanDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  lenderMemberId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  borrowerMemberId: string;

  @IsInt()
  @IsPositive()
  @Max(2147483647)
  amount: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Transform(({ value }) => trimIfString(value))
  category?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  @Transform(({ value }) => trimIfString(value))
  notes?: string;
}

export class CreateCashMovementDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  cashPayerMemberId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  cashReceiverMemberId: string;

  @IsInt()
  @IsPositive()
  @Max(2147483647)
  amount: number;

  // Only REPAYMENT and SETTLEMENT are valid labels for a cash movement —
  // other event types must go through their own endpoints (docs/accounting/ACCOUNTING.md §3.5.1).
  @IsEnum(BusinessEventType)
  @IsIn([BusinessEventType.REPAYMENT, BusinessEventType.SETTLEMENT])
  type: BusinessEventType;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Transform(({ value }) => trimIfString(value))
  category?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  @Transform(({ value }) => trimIfString(value))
  notes?: string;
}

export class CreateRefundDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  refundOfId: string;

  @IsInt()
  @IsPositive()
  @Max(2147483647)
  refundAmount: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Transform(({ value }) => trimIfString(value))
  category?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  @Transform(({ value }) => trimIfString(value))
  notes?: string;
}

export class PostingDraftDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  memberId: string;

  @IsInt()
  @Min(-2147483648)
  @Max(2147483647)
  amount: number;
}

@ValidatorConstraint({
  name: 'adjustmentPositiveTotalWithinInt32',
  async: false,
})
class AdjustmentPositiveTotalWithinInt32Constraint implements ValidatorConstraintInterface {
  validate(postings: PostingDraftDto[]): boolean {
    if (!Array.isArray(postings)) {
      return false;
    }
    const positiveTotal = postings.reduce(
      (sum, posting) =>
        typeof posting?.amount === 'number' && posting.amount > 0
          ? sum + posting.amount
          : sum,
      0,
    );
    return positiveTotal <= 2147483647;
  }

  defaultMessage(): string {
    return 'adjustment positive total must not exceed 2147483647';
  }
}

export class CreateAdjustmentDto {
  // BusinessEvent.amount is derived from the postings (total positive
  // movement), never supplied by the caller.
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PostingDraftDto)
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @Validate(AdjustmentPositiveTotalWithinInt32Constraint)
  postings: PostingDraftDto[];

  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Transform(({ value }) => trimIfString(value))
  category?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  @Transform(({ value }) => trimIfString(value))
  notes?: string;
}
