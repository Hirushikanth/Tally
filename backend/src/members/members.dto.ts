import { IsEmail, IsEnum, IsOptional, MaxLength } from 'class-validator';
import { MemberRole } from '@prisma/client';

export class AddMemberDto {
  @IsEmail()
  @MaxLength(254)
  email: string;

  @IsEnum(MemberRole)
  @IsOptional()
  role?: MemberRole;
}
