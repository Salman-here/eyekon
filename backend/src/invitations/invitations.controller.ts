import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  Request,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
} from '@nestjs/swagger';
import { InvitationsService } from './invitations.service';
import {
  CreateInvitationDto,
  CreateBulkInvitationsDto,
} from './dto/create-invitation.dto';
import { ClaimInvitationDto } from './dto/claim-invitation.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { IdentitiesService } from '../identities/identities.service';
import { CredentialsService } from '../credentials/credentials.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { User } from '../auth/schemas/user.schema';

@ApiTags('invitations')
@Controller('invitations')
export class InvitationsController {
  constructor(
    private readonly invitationsService: InvitationsService,
    private readonly identitiesService: IdentitiesService,
    private readonly credentialsService: CredentialsService,
  ) {}

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a single invitation' })
  @ApiResponse({ status: 201, description: 'Invitation created successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async create(
    @Body() createInvitationDto: CreateInvitationDto,
    @CurrentUser() user: User,
    @Query('organizationId') organizationId: string,
  ) {
    return this.invitationsService.create(
      createInvitationDto,
      organizationId,
      user._id.toString(),
    );
  }

  @Post('bulk')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create bulk invitations' })
  @ApiResponse({
    status: 201,
    description: 'Bulk invitations created successfully',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async createBulk(
    @Body() createBulkDto: CreateBulkInvitationsDto,
    @CurrentUser() user: User,
    @Query('organizationId') organizationId: string,
  ) {
    return this.invitationsService.createBulk(
      createBulkDto,
      organizationId,
      user._id.toString(),
    );
  }

  @Get(':token')
  @ApiOperation({ summary: 'Get invitation by token' })
  @ApiResponse({ status: 200, description: 'Invitation found' })
  @ApiResponse({ status: 404, description: 'Invitation not found' })
  async findByToken(@Param('token') token: string) {
    const invitation = await this.invitationsService.findByToken(token);
    const validation = await this.invitationsService.validateInvitation(
      token,
      '', // Empty address for general validation
    );

    return {
      invitation,
      isValid: validation.isValid,
      reason: validation.reason,
    };
  }

  @Post(':token/claim')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Claim an invitation' })
  @ApiResponse({ status: 200, description: 'Invitation claimed successfully' })
  @ApiResponse({ status: 400, description: 'Invalid invitation' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async claim(
    @Param('token') token: string,
    @Body() claimDto: ClaimInvitationDto,
    @CurrentUser() user: User,
  ) {
    const userId = user._id.toString();
    
    // First, claim the invitation
    const claimResult = await this.invitationsService.claim(
      token,
      claimDto,
      userId,
    );

    const invitation = claimResult.invitation;

    // Now trigger the appropriate action based on invitation type
    let claimedItem: any = null;

    if (invitation.type === 'identity') {
      // Mint the identity to the user
      try {
        const mintResult = await this.identitiesService.claimWithInvitation(
          invitation.targetId.toString(),
          token,
          claimDto.userAddress,
          userId,
        );
        claimedItem = {
          type: 'identity',
          transactionHash: mintResult.transactionHash,
          tokenId: mintResult.tokenId,
          status: mintResult.status,
        };
      } catch (error) {
        // If minting fails, we should handle it gracefully
        // The invitation has already been marked as used
        throw error;
      }
    } else if (invitation.type === 'credential') {
      // Issue the credential to the user
      try {
        const credential = await this.credentialsService.issueWithInvitation(
          invitation.targetId.toString(),
          claimDto.userAddress,
          userId,
        );
        claimedItem = {
          type: 'credential',
          credentialId: credential._id,
          attestationId: credential.attestationId,
        };
      } catch (error) {
        throw error;
      }
    }

    return {
      success: true,
      invitation: claimResult.invitation,
      claimedItem,
    };
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Cancel an invitation' })
  @ApiResponse({ status: 200, description: 'Invitation cancelled successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Invitation not found' })
  async cancel(@Param('id') id: string, @CurrentUser() user: User) {
    return this.invitationsService.cancel(id, user._id.toString());
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List invitations with filters' })
  @ApiQuery({ name: 'organizationId', required: false })
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({ name: 'type', required: false })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiResponse({ status: 200, description: 'Invitations retrieved successfully' })
  async findAll(
    @Query('organizationId') organizationId?: string,
    @Query('status') status?: string,
    @Query('type') type?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.invitationsService.findAll({
      organizationId,
      status,
      type,
      page,
      limit,
    });
  }

  @Post('send-email')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Send invitation email for identity' })
  @ApiResponse({ status: 201, description: 'Invitation email sent successfully' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async sendInvitationEmail(
    @Body() sendEmailDto: any, // Import SendInvitationEmailDto
    @CurrentUser() user: User,
    @Query('organizationId') organizationId?: string,
  ) {
    return this.invitationsService.sendInvitationEmail({
      email: sendEmailDto.email,
      recipientName: sendEmailDto.recipientName,
      identityId: sendEmailDto.identityId,
      organizationId: organizationId || undefined,
      createdBy: user._id.toString(),
      expiresAt: sendEmailDto.expiresAt ? new Date(sendEmailDto.expiresAt) : undefined,
    });
  }

  @Post('send-bulk-emails')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Send bulk invitation emails for identity' })
  @ApiResponse({ status: 201, description: 'Bulk invitation emails sent successfully' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async sendBulkInvitationEmails(
    @Body() sendBulkDto: any, // Import SendBulkInvitationEmailsDto
    @CurrentUser() user: User,
    @Query('organizationId') organizationId: string,
  ) {
    return this.invitationsService.sendBulkInvitationEmails({
      emails: sendBulkDto.emails,
      identityId: sendBulkDto.identityId,
      organizationId,
      createdBy: user._id.toString(),
      expiresAt: sendBulkDto.expiresAt ? new Date(sendBulkDto.expiresAt) : undefined,
    });
  }

  @Post(':token/validate')
  @ApiOperation({ summary: 'Validate invitation without claiming (blockchain-first)' })
  @ApiResponse({ status: 200, description: 'Invitation validation result' })
  @ApiResponse({ status: 404, description: 'Invitation not found' })
  async validateInvitationForClaim(
    @Param('token') token: string,
    @Body() body: { userAddress: string },
  ) {
    return this.invitationsService.validateInvitation(token, body.userAddress);
  }

  @Post(':token/record-claim')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Record blockchain claim after user signs transaction' })
  @ApiResponse({ status: 200, description: 'Claim recorded successfully' })
  @ApiResponse({ status: 400, description: 'Invalid request' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async recordBlockchainClaim(
    @Param('token') token: string,
    @Body() body: {
      transactionHash: string;
      blockNumber: number;
      tokenId: string;
      gasUsed: string;
      effectiveGasPrice: string;
    },
    @CurrentUser() user: User,
  ) {
    return this.invitationsService.recordBlockchainClaim(
      token,
      user._id.toString(),
      body,
    );
  }
}
