import { IsEnum, IsString, IsOptional } from 'class-validator';

export class ReviewKycDto {
  @IsEnum(['approved', 'rejected'])
  status: 'approved' | 'rejected';

  @IsOptional()
  @IsString()
  reason?: string;
}
