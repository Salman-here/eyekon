import { IsEmail, IsString, IsOptional, IsDateString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class SendInvitationEmailDto {
  @ApiProperty({ description: 'Recipient email address' })
  @IsEmail()
  email: string;

  @ApiProperty({ description: 'Recipient name (optional)', required: false })
  @IsString()
  @IsOptional()
  recipientName?: string;

  @ApiProperty({ description: 'Identity ID to invite for' })
  @IsString()
  identityId: string;

  @ApiProperty({ description: 'Expiration date (optional)', required: false })
  @IsDateString()
  @IsOptional()
  expiresAt?: string;
}

export class SendBulkInvitationEmailsDto {
  @ApiProperty({ description: 'Array of recipient emails' })
  @IsEmail({}, { each: true })
  emails: string[];

  @ApiProperty({ description: 'Identity ID to invite for' })
  @IsString()
  identityId: string;

  @ApiProperty({ description: 'Expiration date (optional)', required: false })
  @IsDateString()
  @IsOptional()
  expiresAt?: string;
}
