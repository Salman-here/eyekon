import { IsString, IsOptional, IsEmail } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class GuestClaimIdentityDto {
  @ApiProperty({ description: 'Wallet address of the guest user' })
  @IsString()
  walletAddress: string;

  @ApiProperty({ description: 'Email address for purchase confirmation (optional)', required: false })
  @IsEmail()
  @IsOptional()
  email?: string;

  @ApiProperty({ description: 'Invitation token for invite-only identities (optional)', required: false })
  @IsString()
  @IsOptional()
  invitationToken?: string;
}
