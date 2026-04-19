import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  Patch,
  Delete,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
} from '@nestjs/swagger';
import { CredentialsService } from './credentials.service';
import { CredentialsProfessionalService } from './credentials-professional.service';
import { CreateCredentialTypeDto } from './dto/create-credential-type.dto';
import { UpdateCredentialTypeDto } from './dto/update-credential-type.dto';
import { IssueCredentialDto } from './dto/issue-credential.dto';
import { RevokeCredentialDto } from './dto/revoke-credential.dto';
import { VerifyCredentialDto } from './dto/verify-credential.dto';
import { PrepareCredentialDto } from './dto/prepare-credential.dto';
import { ConfirmCredentialDto } from './dto/confirm-credential.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Public } from '../auth/decorators/public.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { User } from '../auth/schemas/user.schema';

@ApiTags('credentials')
@Controller('credentials')
@UseGuards(JwtAuthGuard)
export class CredentialsController {
  constructor(
    private readonly credentialsService: CredentialsService,
    private readonly professionalService: CredentialsProfessionalService,
  ) {}

  // Credential Types
  @Post('types')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a new credential type' })
  @ApiResponse({
    status: 201,
    description: 'Credential type created successfully',
  })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  async createType(
    @Body() createCredentialTypeDto: CreateCredentialTypeDto,
    @CurrentUser() user: User,
  ) {
    return this.credentialsService.createType(
      createCredentialTypeDto,
      user._id.toString(),
    );
  }

  @Get('types')
  @Public()
  @ApiOperation({ summary: 'Get all credential types' })
  @ApiQuery({ name: 'organizationId', required: false })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiResponse({
    status: 200,
    description: 'Credential types retrieved successfully',
  })
  async findAllTypes(
    @Query('organizationId') organizationId?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.credentialsService.findAllTypes(
      organizationId,
      page || 1,
      limit || 20,
    );
  }

  @Get('types/:id')
  @Public()
  @ApiOperation({ summary: 'Get credential type by ID' })
  @ApiResponse({
    status: 200,
    description: 'Credential type retrieved successfully',
  })
  @ApiResponse({ status: 404, description: 'Credential type not found' })
  async findTypeById(@Param('id') id: string) {
    return this.credentialsService.findTypeById(id);
  }

  @Patch('types/:id')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update credential type' })
  @ApiResponse({
    status: 200,
    description: 'Credential type updated successfully',
  })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Credential type not found' })
  async updateType(
    @Param('id') id: string,
    @Body() updateCredentialTypeDto: UpdateCredentialTypeDto,
    @CurrentUser() user: User,
  ) {
    return this.credentialsService.updateType(
      id,
      updateCredentialTypeDto,
      user._id.toString(),
    );
  }

  @Delete('types/:id')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete credential type' })
  @ApiResponse({ status: 204, description: 'Credential type deleted successfully' })
  @ApiResponse({ status: 400, description: 'Bad request - Credentials already issued' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Credential type not found' })
  async deleteType(@Param('id') id: string, @CurrentUser() user: User) {
    await this.credentialsService.deleteType(id, user._id.toString());
  }

  // Credentials
  @Post('issue')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Issue a credential' })
  @ApiResponse({ status: 201, description: 'Credential issued successfully' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  async issueCredential(
    @Body() issueCredentialDto: IssueCredentialDto,
    @CurrentUser() user: User,
  ) {
    return this.credentialsService.issueCredential(
      issueCredentialDto,
      user._id.toString(),
    );
  }

  @Post(':id/revoke')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke a credential' })
  @ApiResponse({ status: 200, description: 'Credential revoked successfully' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Credential not found' })
  async revokeCredential(
    @Param('id') id: string,
    @Body() revokeCredentialDto: RevokeCredentialDto,
    @CurrentUser() user: User,
  ) {
    return this.credentialsService.revokeCredential(
      id,
      revokeCredentialDto,
      user._id.toString(),
    );
  }

  @Post('verify')
  @Public()
  @ApiOperation({ summary: 'Verify a credential' })
  @ApiResponse({
    status: 200,
    description: 'Credential verification result',
    schema: {
      properties: {
        isValid: { type: 'boolean' },
        credential: { type: 'object' },
        issuer: { type: 'object' },
        recipient: { type: 'string' },
        issuedAt: { type: 'string', format: 'date-time' },
        expiresAt: { type: 'string', format: 'date-time' },
        isRevoked: { type: 'boolean' },
        revokedAt: { type: 'string', format: 'date-time' },
        revocationReason: { type: 'string' },
        blockchainStatus: { type: 'object' },
      },
    },
  })
  async verifyCredential(@Body() verifyCredentialDto: VerifyCredentialDto) {
    return this.credentialsService.verifyCredential(verifyCredentialDto);
  }

  @Get()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get all credentials with filtering' })
  @ApiQuery({ name: 'userId', required: false })
  @ApiQuery({ name: 'organizationId', required: false })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: ['active', 'expired', 'revoked'],
  })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiResponse({
    status: 200,
    description: 'Credentials retrieved successfully',
  })
  async findAll(
    @Query('userId') userId?: string,
    @Query('organizationId') organizationId?: string,
    @Query('status') status?: 'active' | 'expired' | 'revoked',
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.credentialsService.findAll(
      userId,
      organizationId,
      status,
      page || 1,
      limit || 20,
    );
  }

  @Get('by-attestation/:attestationId')
  @Public()
  @ApiOperation({ summary: 'Get credential by attestation ID (blockchain hash)' })
  @ApiResponse({ status: 200, description: 'Credential retrieved successfully' })
  @ApiResponse({ status: 404, description: 'Credential not found' })
  async findByAttestationId(@Param('attestationId') attestationId: string) {
    return this.credentialsService.findByAttestationId(attestationId);
  }

  @Get(':id')
  @Public()
  @ApiOperation({ summary: 'Get credential by ID' })
  @ApiResponse({ status: 200, description: 'Credential retrieved successfully' })
  @ApiResponse({ status: 404, description: 'Credential not found' })
  async findOne(@Param('id') id: string) {
    return this.credentialsService.findOne(id);
  }

  /**
   * Issue credential on blockchain
   * This endpoint initiates the blockchain issuance process
   */
  @Post(':id/issue-blockchain')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Issue credential on blockchain' })
  @ApiResponse({ 
    status: 202, 
    description: 'Credential issuance transaction submitted',
    schema: {
      properties: {
        transactionHash: { type: 'string' },
        status: { type: 'string', enum: ['pending'] },
        message: { type: 'string' },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 404, description: 'Credential not found' })
  async issueOnBlockchain(
    @Param('id') id: string,
    @Body('walletAddress') walletAddress: string,
    @CurrentUser() user: User,
  ) {
    return this.credentialsService.issueOnBlockchain(id, walletAddress);
  }

  /**
   * Get blockchain issuance status
   */
  @Get(':id/blockchain-status')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get blockchain issuance status' })
  @ApiResponse({ 
    status: 200, 
    description: 'Blockchain status retrieved successfully',
    schema: {
      properties: {
        status: { type: 'string' },
        attestationId: { type: 'string' },
        transactionHash: { type: 'string' },
        blockNumber: { type: 'number' },
        error: { type: 'string' },
      },
    },
  })
  @ApiResponse({ status: 404, description: 'Credential not found' })
  async getBlockchainStatus(@Param('id') id: string) {
    return this.credentialsService.getBlockchainStatus(id);
  }

  /**
   * PROFESSIONAL APPROACH: Prepare credential for blockchain issuance
   * Phase 1: Validate and create draft credential
   */
  @Post('prepare')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Prepare credential for blockchain issuance' })
  @ApiResponse({
    status: 201,
    description: 'Credential prepared successfully',
    schema: {
      properties: {
        credentialId: { type: 'string' },
        credentialHash: { type: 'string' },
        preparedData: {
          type: 'object',
          properties: {
            recipientAddress: { type: 'string' },
            credentialHash: { type: 'string' },
            credentialTypeId: { type: 'string' },
            expiryTimestamp: { type: 'number' },
            isTransferable: { type: 'boolean' },
          },
        },
        contractAddress: { type: 'string' },
        status: { type: 'string' },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  async prepareCredential(
    @Body() prepareDto: PrepareCredentialDto,
    @CurrentUser() user: User,
  ) {
    return this.professionalService.prepareCredential(
      prepareDto,
      user._id.toString(),
    );
  }

  /**
   * PROFESSIONAL APPROACH: Confirm credential after blockchain transaction
   * Phase 2: Verify transaction and activate credential
   */
  @Post(':id/confirm')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Confirm credential after blockchain transaction' })
  @ApiResponse({
    status: 200,
    description: 'Credential confirmed successfully',
  })
  @ApiResponse({ status: 400, description: 'Bad request - Invalid transaction' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Credential not found' })
  async confirmCredential(
    @Param('id') id: string,
    @Body() confirmDto: ConfirmCredentialDto,
    @CurrentUser() user: User,
  ) {
    return this.professionalService.confirmCredential(
      id,
      confirmDto,
      user._id.toString(),
    );
  }

  /**
   * Get credential status for polling
   */
  @Get(':id/status')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get credential status' })
  @ApiResponse({
    status: 200,
    description: 'Credential status retrieved successfully',
    schema: {
      properties: {
        status: { type: 'string', enum: ['draft', 'active', 'expired', 'revoked'] },
        blockchainSyncStatus: { type: 'string', enum: ['not_started', 'pending', 'synced', 'failed'] },
        attestationId: { type: 'string' },
        transactionHash: { type: 'string' },
        failureReason: { type: 'string' },
      },
    },
  })
  @ApiResponse({ status: 404, description: 'Credential not found' })
  async getCredentialStatus(@Param('id') id: string) {
    return this.professionalService.getCredentialStatus(id);
  }

  /**
   * Delete a credential (only draft credentials can be deleted)
   */
  @Delete(':id')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a draft credential' })
  @ApiResponse({ status: 204, description: 'Credential deleted successfully' })
  @ApiResponse({ status: 403, description: 'Cannot delete non-draft credentials' })
  @ApiResponse({ status: 404, description: 'Credential not found' })
  async deleteCredential(
    @Param('id') id: string,
    @CurrentUser() user: User,
  ) {
    return this.credentialsService.deleteCredential(id, user._id.toString());
  }
}
