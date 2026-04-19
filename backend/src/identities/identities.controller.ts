import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  UseGuards,
  Request,
  HttpCode,
  HttpStatus,
  BadRequestException,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
} from '@nestjs/swagger';
import { IdentitiesService } from './identities.service';
import { CreateIdentityDto } from './dto/create-identity.dto';
import { UpdateIdentityDto } from './dto/update-identity.dto';
import { MintIdentityDto } from './dto/mint-identity.dto';
import { ClaimIdentityDto, RecordClaimDto } from './dto/claim-identity.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Public } from '../auth/decorators/public.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { User } from '../auth/schemas/user.schema';

@ApiTags('identities')
@Controller('identities')
@UseGuards(JwtAuthGuard)
export class IdentitiesController {
  constructor(private readonly identitiesService: IdentitiesService) {}

  @Post()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a new identity' })
  @ApiResponse({ status: 201, description: 'Identity created successfully' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  async create(
    @Body() createIdentityDto: CreateIdentityDto,
    @CurrentUser() user: User,
  ) {
    return this.identitiesService.create(createIdentityDto, user._id.toString());
  }

  @Get()
  @Public()
  @ApiOperation({ summary: 'Get all identities with filtering' })
  @ApiQuery({ name: 'organizationId', required: false })
  @ApiQuery({ name: 'type', required: false, enum: ['standard', 'evolution'] })
  @ApiQuery({
    name: 'visibility',
    required: false,
    enum: ['public', 'private', 'invite-only'],
  })
  @ApiQuery({ name: 'timelineId', required: false, description: 'Filter by timeline ID' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ 
    name: 'includeMetadata', 
    required: false, 
    type: Boolean,
    description: 'Whether to load IPFS metadata (default: false for performance)' 
  })
  @ApiResponse({ status: 200, description: 'Identities retrieved successfully' })
  async findAll(
    @Query('organizationId') organizationId?: string,
    @Query('type') type?: 'standard' | 'evolution',
    @Query('visibility') visibility?: 'public' | 'private' | 'invite-only',
    @Query('timelineId') timelineId?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('includeMetadata') includeMetadata?: boolean,
    @Request() req?: any,
  ) {
    // Extract userId from authenticated user
    // req.user is populated by JWT strategy and contains the full user object
    const userId = req?.user?._id?.toString() || req?.user?.userId;
    return this.identitiesService.findAll(
      organizationId,
      type,
      visibility,
      page || 1,
      limit || 20,
      userId,
      includeMetadata || false,
      timelineId,
    );
  }

  @Get(':id')
  @Public()
  @ApiOperation({ summary: 'Get identity by ID' })
  @ApiResponse({ status: 200, description: 'Identity retrieved successfully' })
  @ApiResponse({ status: 404, description: 'Identity not found' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  async findOne(@Param('id') id: string, @Request() req?: any) {
    // Extract userId from authenticated user
    const userId = req?.user?._id?.toString() || req?.user?.userId;
    return this.identitiesService.findOne(id, userId);
  }

  @Patch(':id')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update identity' })
  @ApiResponse({ status: 200, description: 'Identity updated successfully' })
  @ApiResponse({ status: 404, description: 'Identity not found' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  async update(
    @Param('id') id: string,
    @Body() updateIdentityDto: UpdateIdentityDto,
    @CurrentUser() user: User,
  ) {
    return this.identitiesService.update(id, updateIdentityDto, user._id.toString());
  }

  @Post(':id/mint')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Mint identity NFT' })
  @ApiResponse({
    status: 200,
    description: 'Identity minted successfully',
    schema: {
      properties: {
        transactionHash: { type: 'string' },
        tokenId: { type: 'string' },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  async mint(
    @Param('id') id: string,
    @Body() mintIdentityDto: MintIdentityDto,
    @CurrentUser() user: User,
  ) {
    return this.identitiesService.mint(id, mintIdentityDto, user._id.toString());
  }

  @Get(':id/holders')
  @Public()
  @ApiOperation({ summary: 'Get identity holders' })
  @ApiResponse({ status: 200, description: 'Holders retrieved successfully' })
  @ApiResponse({ status: 404, description: 'Identity not found' })
  async getHolders(@Param('id') id: string) {
    return this.identitiesService.getHolders(id);
  }

  @Get(':id/metadata')
  @Public()
  @ApiOperation({ summary: 'Get identity metadata from IPFS (lazy loaded)' })
  @ApiResponse({ 
    status: 200, 
    description: 'Metadata retrieved successfully',
    schema: {
      properties: {
        name: { type: 'string' },
        description: { type: 'string' },
        image: { type: 'string' },
        attributes: { type: 'array' },
      },
    },
  })
  @ApiResponse({ status: 404, description: 'Identity or metadata not found' })
  async getMetadata(@Param('id') id: string) {
    return this.identitiesService.getMetadata(id);
  }

  @Get('ownership/:address')
  @Public()
  @ApiOperation({ summary: 'Get ownership by wallet address' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiResponse({ status: 200, description: 'Ownership records retrieved successfully' })
  async getOwnershipByAddress(
    @Param('address') address: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.identitiesService.getOwnershipByAddress(
      address,
      page || 1,
      limit || 20,
    );
  }

  @Delete(':id')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete identity (soft delete)' })
  @ApiResponse({ status: 204, description: 'Identity deleted successfully' })
  @ApiResponse({ status: 404, description: 'Identity not found' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  async remove(@Param('id') id: string, @CurrentUser() user: User) {
    await this.identitiesService.remove(id, user._id.toString());
  }

  /**
   * Create identity on blockchain (DEPRECATED - use for retry only)
   * 
   * @deprecated Identities are now automatically created on blockchain during creation.
   * This endpoint should only be used to retry failed blockchain creations.
   * 
   * This endpoint initiates the blockchain creation process for identities that failed
   * automatic creation. Normal identity creation now automatically creates on blockchain.
   */
  @Post(':id/create-blockchain')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ 
    summary: 'Retry identity blockchain creation (DEPRECATED)',
    description: 'DEPRECATED: Identities are now automatically created on blockchain. ' +
                 'This endpoint should only be used to retry failed blockchain creations. ' +
                 'Use POST /identities to create new identities (automatic blockchain creation).',
    deprecated: true,
  })
  @ApiResponse({ 
    status: 202, 
    description: 'Identity creation retry transaction submitted',
    schema: {
      properties: {
        transactionHash: { type: 'string' },
        status: { type: 'string', enum: ['pending'] },
        message: { type: 'string' },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Bad request - Identity already synced or pending' })
  @ApiResponse({ status: 404, description: 'Identity not found' })
  async createOnBlockchain(
    @Param('id') id: string,
    @Body('walletAddress') walletAddress: string,
    @CurrentUser() user: User,
  ) {
    return this.identitiesService.createOnBlockchain(id, walletAddress);
  }

  /**
   * Register identity on blockchain
   * Used when an identity was created without a wallet connection
   */
  @Post(':id/register-blockchain')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ 
    summary: 'Register identity on blockchain',
    description: 'Register an identity that was created without a wallet connection onto the blockchain',
  })
  @ApiResponse({ 
    status: 202, 
    description: 'Identity registration transaction submitted',
    schema: {
      properties: {
        transactionHash: { type: 'string' },
        status: { type: 'string', enum: ['pending'] },
        message: { type: 'string' },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Bad request - Identity already synced or pending' })
  @ApiResponse({ status: 404, description: 'Identity not found' })
  async registerOnBlockchain(
    @Param('id') id: string,
    @CurrentUser() user: User,
  ) {
    // Get user's wallet address from their account
    const walletAddresses = user.walletAddresses || [];
    if (walletAddresses.length === 0) {
      throw new BadRequestException('User must have a connected wallet to register identity on blockchain');
    }
    
    // Use the primary (first) wallet address
    const walletAddress = walletAddresses[0].address;
    
    return this.identitiesService.createOnBlockchain(id, walletAddress);
  }

  /**
   * Get blockchain creation status
   */
  @Get(':id/blockchain-status')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get blockchain creation status' })
  @ApiResponse({ 
    status: 200, 
    description: 'Blockchain status retrieved successfully',
    schema: {
      properties: {
        status: { type: 'string' },
        blockchainIdentityId: { type: 'string' },
        blockchainCreatedAt: { type: 'string', format: 'date-time' },
        error: { type: 'string' },
      },
    },
  })
  @ApiResponse({ status: 404, description: 'Identity not found' })
  async getBlockchainStatus(@Param('id') id: string) {
    return this.identitiesService.getBlockchainStatus(id);
  }

  /**
   * Claim identity (free or paid)
   * This endpoint initiates the blockchain claim process
   */
  @Post(':id/claim')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Claim identity NFT' })
  @ApiResponse({ 
    status: 202, 
    description: 'Identity claim transaction submitted',
    schema: {
      properties: {
        transactionHash: { type: 'string' },
        status: { type: 'string', enum: ['pending'] },
        message: { type: 'string' },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 404, description: 'Identity not found' })
  async claimIdentity(
    @Param('id') id: string,
    @Body() claimIdentityDto: ClaimIdentityDto,
    @CurrentUser() user: User,
  ) {
    return this.identitiesService.claim(
      id,
      claimIdentityDto.walletAddress,
      claimIdentityDto.invitationHash,
      user._id.toString(),
    );
  }

  /**
   * Guest claim identity (purchase before signup)
   * Allows users to purchase identities without being logged in
   */
  @Post(':id/guest-claim')
  @Public()
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Guest claim identity NFT (purchase before signup)' })
  @ApiResponse({ 
    status: 202, 
    description: 'Identity claim transaction submitted',
    schema: {
      properties: {
        transactionHash: { type: 'string' },
        status: { type: 'string', enum: ['pending'] },
        message: { type: 'string' },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 404, description: 'Identity not found' })
  async guestClaimIdentity(
    @Param('id') id: string,
    @Body() guestClaimDto: any, // Import GuestClaimIdentityDto
  ) {
    return this.identitiesService.guestClaim(
      id,
      guestClaimDto.walletAddress,
      guestClaimDto.email,
      guestClaimDto.invitationToken,
    );
  }

  /**
   * Record a claim that was submitted via user's wallet (MetaMask)
   * This endpoint records the transaction and sends email notification
   */
  @Post(':id/record-claim')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Record identity claim from user wallet transaction' })
  @ApiResponse({
    status: 200,
    description: 'Claim recorded successfully',
    schema: {
      properties: {
        success: { type: 'boolean' },
        message: { type: 'string' },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 404, description: 'Identity not found' })
  async recordClaim(
    @Param('id') id: string,
    @Body() recordClaimDto: RecordClaimDto,
    @CurrentUser() user: User,
  ) {
    return this.identitiesService.recordClaim(
      id,
      recordClaimDto.walletAddress,
      recordClaimDto.transactionHash,
      user._id.toString(),
      recordClaimDto.amount,
    );
  }

  @Get('debug/user-lookup/:walletAddress')
  @Public()
  @ApiOperation({ summary: 'Debug: Test user lookup by wallet address' })
  @ApiResponse({ status: 200, description: 'User lookup result' })
  async debugUserLookup(@Param('walletAddress') walletAddress: string) {
    const user = await this.identitiesService.findUserByWalletAddress(walletAddress);
    return {
      walletAddress: walletAddress.toLowerCase(),
      userFound: !!user,
      userId: user?._id?.toString(),
      userEmail: user?.email,
      userName: user?.name,
    };
  }
}
