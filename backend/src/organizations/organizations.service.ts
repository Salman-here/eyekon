import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  ConflictException,
  InternalServerErrorException,
  Logger,
  Inject,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { ethers, Contract } from 'ethers';
import {
  Organization,
  OrganizationDocument,
} from './schemas/organization.schema';
import {
  OrganizationMember,
  OrganizationMemberDocument,
} from './schemas/organization-member.schema';
import { Identity, IdentityDocument } from '../identities/schemas/identity.schema';
import { Credential, CredentialDocument } from '../credentials/schemas/credential.schema';
import { User, UserDocument } from '../auth/schemas/user.schema';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { UpdateOrganizationDto } from './dto/update-organization.dto';
import { AddMemberDto } from './dto/add-member.dto';
import { KybSubmissionDto } from './dto/kyb-submission.dto';
import { CacheService } from '../common/cache/cache.service';
import { Web3Service } from '../web3/web3.service';
import { TransactionsService } from '../transactions/transactions.service';
import { CloudinaryService } from '../cloudinary/cloudinary.service';

@Injectable()
export class OrganizationsService {
  private readonly logger = new Logger(OrganizationsService.name);
  private readonly ORG_CACHE_TTL = 3600; // 1 hour
  private readonly MEMBER_CACHE_TTL = 1800; // 30 minutes

  constructor(
    @InjectModel(Organization.name)
    private organizationModel: Model<OrganizationDocument>,
    @InjectModel(OrganizationMember.name)
    private memberModel: Model<OrganizationMemberDocument>,
    @InjectModel(Identity.name)
    private identityModel: Model<IdentityDocument>,
    @InjectModel(Credential.name)
    private credentialModel: Model<CredentialDocument>,
    @InjectModel(User.name)
    private userModel: Model<UserDocument>,
    private cacheService: CacheService,
    private web3Service: Web3Service,
    private transactionsService: TransactionsService,
    private cloudinaryService: CloudinaryService,
  ) { }

  /**
   * Get organization statistics
   */
  private async getOrganizationStats(organizationId: Types.ObjectId): Promise<{
    totalMembers: number;
    totalIdentities: number;
    totalCredentials: number;
  }> {
    const [members, identities, credentials] = await Promise.all([
      this.memberModel.countDocuments({ organizationId }),
      this.identityModel.countDocuments({ organizationId }),
      this.credentialModel.countDocuments({ issuerOrganizationId: organizationId }),
    ]);

    return {
      totalMembers: members,
      totalIdentities: identities,
      totalCredentials: credentials,
    };
  }

  async create(
    createOrganizationDto: CreateOrganizationDto,
    userId: string,
  ): Promise<Organization> {
    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException('Invalid user ID');
    }

    // Get user's wallet address (OPTIONAL)
    // Wallet is only needed for blockchain registration, not for creating the organization
    const walletAddress = await this.getUserWalletAddress(userId);

    // Create organization (wallet is optional)
    // User can register on blockchain later when they connect their wallet
    const organization = new this.organizationModel({
      ...createOrganizationDto,
      ownerUserId: new Types.ObjectId(userId),
      walletAddress: walletAddress ? walletAddress.toLowerCase() : undefined,
      blockchainSyncStatus: 'not_registered', // User can register via frontend later
    });

    const savedOrg = await organization.save();

    // Add owner as member in database
    const ownerMember = new this.memberModel({
      organizationId: savedOrg._id,
      userId: new Types.ObjectId(userId),
      role: 'owner',
      addedBy: new Types.ObjectId(userId),
    });

    await ownerMember.save();

    this.logger.log(
      `Organization ${savedOrg._id} created. User must register on blockchain via frontend.`,
    );

    return savedOrg;
  }

  /**
   * Get blockchain registration instructions
   * In blockchain-first architecture, the frontend calls the smart contract directly
   * This endpoint just returns the contract address and method to call
   * 
   * @deprecated Use frontend Web3 integration to call AccessControl.registerOrganization() directly
   */
  async registerOnBlockchain(
    organizationId: string,
    walletAddress: string,
  ): Promise<{
    status: string;
    message: string;
    contractAddress?: string;
    method?: string;
    organizationName?: string;
  }> {
    if (!Types.ObjectId.isValid(organizationId)) {
      throw new BadRequestException('Invalid organization ID');
    }

    const organization = await this.organizationModel
      .findById(organizationId)
      .exec();

    if (!organization) {
      throw new NotFoundException('Organization not found');
    }

    // Check if already registered on blockchain
    if (organization.blockchainSyncStatus === 'synced') {
      return {
        status: 'synced',
        message: 'Organization is already registered on blockchain',
        contractAddress: await this.web3Service.getAccessControlContract().getAddress(),
      };
    }

    // Check if registration is pending (transaction submitted but not confirmed)
    if (organization.blockchainSyncStatus === 'pending') {
      const pendingTime = Date.now() - organization.updatedAt.getTime();
      const fiveMinutes = 5 * 60 * 1000;

      if (pendingTime < fiveMinutes) {
        return {
          status: 'pending',
          message: 'Organization blockchain registration is already pending. Please wait for the transaction to complete.',
        };
      }

      // If pending for more than 5 minutes, allow retry
      this.logger.warn(
        `Organization ${organizationId} has been pending for ${Math.round(pendingTime / 1000)}s, allowing retry`
      );
    }

    // Return instructions for frontend to call contract
    const contract = this.web3Service.getAccessControlContract();
    const contractAddress = await contract.getAddress();

    return {
      status: organization.blockchainSyncStatus,
      message: 'Please use your wallet to call the smart contract directly. The frontend should handle this transaction.',
      contractAddress,
      method: 'registerOrganization',
      organizationName: organization.name,
    };
  }

  /**
   * Get blockchain registration status for an organization
   */
  async getBlockchainStatus(organizationId: string, userId?: string): Promise<{
    blockchainSyncStatus: string;
    blockchainOrgId?: string;
    blockchainRegisteredAt?: Date;
    blockchainSyncError?: string;
  }> {
    if (!Types.ObjectId.isValid(organizationId)) {
      throw new BadRequestException('Invalid organization ID');
    }

    const organization = await this.organizationModel
      .findById(organizationId)
      .exec();

    if (!organization) {
      throw new NotFoundException('Organization not found');
    }

    // Check if user has permission to view blockchain status
    // Allow owner to view status even if not synced yet (for registration flow)
    // For other users, check membership via database (not blockchain, since org might not be synced)
    if (userId) {
      const isOwner = organization.ownerUserId.toString() === userId;

      if (!isOwner) {
        // Check database membership for non-owners
        const isMemberInDb = await this.memberModel
          .findOne({
            organizationId: new Types.ObjectId(organizationId),
            userId: new Types.ObjectId(userId),
          })
          .exec();

        if (!isMemberInDb) {
          throw new ForbiddenException(
            'You do not have permission to view blockchain status. Only organization members can view blockchain status.'
          );
        }
      }
    }

    return {
      blockchainSyncStatus: organization.blockchainSyncStatus,
      blockchainOrgId: organization.blockchainOrgId ?? undefined,
      blockchainRegisteredAt: organization.blockchainRegisteredAt ?? undefined,
      blockchainSyncError: organization.blockchainSyncError ?? undefined,
    };
  }

  async findAll(
    page: number = 1,
    limit: number = 20,
    userId?: string,
  ): Promise<{
    organizations: Organization[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    const skip = (page - 1) * limit;
    let query = {};

    // If userId provided, filter by organizations where user is a member
    if (userId && Types.ObjectId.isValid(userId)) {
      const memberships = await this.memberModel
        .find({ userId: new Types.ObjectId(userId) })
        .select('organizationId')
        .exec();

      const orgIds = memberships.map((m) => m.organizationId);
      query = { _id: { $in: orgIds } };
    }

    const [organizations, total] = await Promise.all([
      this.organizationModel.find(query).skip(skip).limit(limit).exec(),
      this.organizationModel.countDocuments(query),
    ]);

    // Add stats to each organization
    const organizationsWithStats = await Promise.all(
      organizations.map(async (org) => {
        const stats = await this.getOrganizationStats(org._id);
        return {
          ...org.toObject(),
          stats,
          memberCount: stats.totalMembers,
          credentialCount: stats.totalCredentials,
          identityCount: stats.totalIdentities,
        };
      })
    );

    return {
      organizations: organizationsWithStats as any,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findAllPublic(
    page: number = 1,
    limit: number = 20,
  ): Promise<{
    organizations: Organization[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    const skip = (page - 1) * limit;
    // Show organizations that are explicitly public OR have undefined isPublic (default to public)
    // Exclude organizations that are explicitly private (isPublic: false)
    const query = {
      $or: [
        { isPublic: true },
        { isPublic: { $exists: false } },
        { isPublic: null }
      ],
      isDeleted: false
    };

    const [organizations, total] = await Promise.all([
      this.organizationModel
        .find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.organizationModel.countDocuments(query),
    ]);

    // Add stats to each organization
    const organizationsWithStats = await Promise.all(
      organizations.map(async (org) => {
        const stats = await this.getOrganizationStats(org._id);
        return {
          ...org.toObject(),
          stats,
          memberCount: stats.totalMembers,
          credentialCount: stats.totalCredentials,
          identityCount: stats.totalIdentities,
        };
      })
    );

    return {
      organizations: organizationsWithStats as any,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findOne(id: string): Promise<Organization> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid organization ID');
    }

    const cacheKey = `org:${id}`;

    // Use cache-aside pattern
    return await this.cacheService.getOrSet(
      cacheKey,
      async () => {
        const organization = await this.organizationModel.findById(id).exec();

        if (!organization) {
          throw new NotFoundException('Organization not found');
        }

        return organization;
      },
      this.ORG_CACHE_TTL,
    );
  }

  async findOneWithMembers(id: string, userId?: string): Promise<{
    organization: Organization;
    members: OrganizationMember[];
    stats: {
      totalMembers: number;
      totalIdentities: number;
      totalCredentials: number;
    };
  }> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid organization ID');
    }

    const cacheKey = `org:${id}:with-members`;

    // Use cache-aside pattern
    const result = await this.cacheService.getOrSet(
      cacheKey,
      async () => {
        const organization = await this.organizationModel.findById(id).exec();

        if (!organization) {
          throw new NotFoundException('Organization not found');
        }

        const members = await this.memberModel
          .find({ organizationId: new Types.ObjectId(id) })
          .populate('userId', 'name email avatarUrl primaryWalletAddress walletAddresses')
          .exec();

        // Get actual stats from Identity and Credential collections
        const stats = await this.getOrganizationStats(new Types.ObjectId(id));

        return {
          organization,
          members,
          stats,
        };
      },
      this.MEMBER_CACHE_TTL,
    );

    // Check if user has permission to view organization
    // Allow:
    // 1. Public organizations - anyone can view
    // 2. Owner or members - can view private organizations
    if (!result.organization.isPublic && userId) {
      const isOwner = result.organization.ownerUserId.toString() === userId;

      if (!isOwner) {
        // Check database membership
        const isMemberInDb = await this.memberModel
          .findOne({
            organizationId: new Types.ObjectId(id),
            userId: new Types.ObjectId(userId),
          })
          .exec();

        if (!isMemberInDb) {
          throw new ForbiddenException(
            'You do not have permission to view this organization. Only organization members can view private organization details.'
          );
        }
      }
    } else if (!result.organization.isPublic && !userId) {
      // Private organization and no user logged in
      throw new ForbiddenException(
        'This is a private organization. Please sign in to view it.'
      );
    }

    return result;
  }

  /**
   * Invalidate organization cache
   */
  private async invalidateOrgCache(id: string): Promise<void> {
    await this.cacheService.del(`org:${id}`);
    await this.cacheService.del(`org:${id}:with-members`);
  }

  async update(
    id: string,
    updateOrganizationDto: UpdateOrganizationDto,
    userId: string,
  ): Promise<Organization> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid organization ID');
    }

    // Check if user has permission (owner or admin)
    await this.checkPermission(id, userId, ['owner', 'admin']);

    const organization = await this.organizationModel.findById(id).exec();
    if (!organization) {
      throw new NotFoundException('Organization not found');
    }

    // BLOCKCHAIN-FIRST: If name is changing and org is synced to blockchain, update blockchain first
    if (updateOrganizationDto.name &&
      updateOrganizationDto.name !== organization.name &&
      organization.blockchainOrgId &&
      organization.blockchainSyncStatus === 'synced') {

      // Only owner can update name on blockchain
      const isOwner = await this.isMemberWithRole(id, userId, ['owner']);
      if (!isOwner) {
        throw new ForbiddenException('Only organization owner can update organization name');
      }

      try {
        this.logger.log(
          `Updating organization ${id} name on blockchain from "${organization.name}" to "${updateOrganizationDto.name}"`,
        );

        const contract = this.web3Service.getAccessControlContract();
        const tx = await contract.updateOrganizationName(
          organization.blockchainOrgId,
          updateOrganizationDto.name
        );

        this.logger.log(
          `Organization name update transaction sent: ${tx.hash}`,
        );

        // Record transaction
        await this.transactionsService.create({
          transactionHash: tx.hash,
          type: 'organization_name_update',
          status: 'pending',
          fromAddress: (await this.getUserWalletAddress(userId))!.toLowerCase(),
          toAddress: await contract.getAddress(),
          blockNumber: 0,
          amount: '0',
          gasUsed: '0',
          gasPriceWei: '0',
          timestamp: new Date().toISOString(),
          organizationId: id,
          metadata: {
            organizationId: id,
            blockchainOrgId: organization.blockchainOrgId,
            oldName: organization.name,
            newName: updateOrganizationDto.name,
          },
        });

        // Optimistic update - update database immediately
        // The blockchain event listener will verify this when the transaction confirms
        this.logger.log(
          `Organization ${id} name updated in database (blockchain pending)`,
        );
      } catch (error) {
        this.logger.error(
          `Failed to update organization name on blockchain: ${error.message}`,
          error.stack,
        );

        // Parse blockchain errors for user-friendly messages
        let userMessage = error.message;

        if (error.message?.includes('Only owner can update')) {
          userMessage = 'Only organization owner can update organization name.';
        } else if (error.message?.includes('Organization name already exists')) {
          userMessage = 'This organization name is already taken. Please choose a different name.';
        } else if (error.message?.includes('INSUFFICIENT_FUNDS')) {
          userMessage = 'Insufficient funds for gas fees. Please add testnet MATIC to your wallet.';
        } else if (error.message?.includes('user rejected')) {
          userMessage = 'Transaction was rejected by user.';
        }

        throw new BadRequestException(userMessage);
      }
    }

    // Update organization in database
    const updatedOrg = await this.organizationModel
      .findByIdAndUpdate(id, { $set: updateOrganizationDto }, { new: true })
      .exec();

    if (!updatedOrg) {
      throw new NotFoundException('Organization not found');
    }

    // Invalidate cache
    await this.invalidateOrgCache(id);

    return updatedOrg;
  }

  async remove(id: string, userId: string): Promise<void> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid organization ID');
    }

    // Only owner can delete organization
    await this.checkPermission(id, userId, ['owner']);

    const organization = await this.organizationModel.findById(id).exec();
    if (!organization) {
      throw new NotFoundException('Organization not found');
    }

    // BLOCKCHAIN-FIRST: If org is synced to blockchain, deactivate on blockchain first
    if (organization.blockchainOrgId && organization.blockchainSyncStatus === 'synced') {
      try {
        this.logger.log(
          `Deactivating organization ${id} on blockchain`,
        );

        const contract = this.web3Service.getAccessControlContract();
        const tx = await contract.deactivateOrganization(
          organization.blockchainOrgId
        );

        this.logger.log(
          `Organization deactivation transaction sent: ${tx.hash}`,
        );

        // Record transaction
        await this.transactionsService.create({
          transactionHash: tx.hash,
          type: 'organization_deactivation',
          status: 'pending',
          fromAddress: (await this.getUserWalletAddress(userId))!.toLowerCase(),
          toAddress: await contract.getAddress(),
          blockNumber: 0,
          amount: '0',
          gasUsed: '0',
          gasPriceWei: '0',
          timestamp: new Date().toISOString(),
          organizationId: id,
          metadata: {
            organizationId: id,
            blockchainOrgId: organization.blockchainOrgId,
            organizationName: organization.name,
          },
        });

        this.logger.log(
          `Organization ${id} deactivated on blockchain (pending confirmation)`,
        );
      } catch (error) {
        this.logger.error(
          `Failed to deactivate organization on blockchain: ${error.message}`,
          error.stack,
        );

        // Parse blockchain errors for user-friendly messages
        let userMessage = error.message;

        if (error.message?.includes('Only owner can deactivate')) {
          userMessage = 'Only organization owner can deactivate the organization.';
        } else if (error.message?.includes('INSUFFICIENT_FUNDS')) {
          userMessage = 'Insufficient funds for gas fees. Please add testnet MATIC to your wallet.';
        } else if (error.message?.includes('user rejected')) {
          userMessage = 'Transaction was rejected by user.';
        }

        throw new BadRequestException(userMessage);
      }
    }

    // Delete all members from database
    await this.memberModel
      .deleteMany({ organizationId: new Types.ObjectId(id) })
      .exec();

    // Delete organization from database
    await this.organizationModel.findByIdAndDelete(id).exec();

    // Invalidate caches
    await this.invalidateOrgCache(id);
    if (organization.blockchainOrgId) {
      await this.invalidateBlockchainOrgCache(organization.blockchainOrgId);
    }

    this.logger.log(
      `Organization ${id} deleted from database`,
    );
  }

  async addMember(
    organizationId: string,
    addMemberDto: AddMemberDto,
    currentUserId: string,
  ): Promise<OrganizationMember> {
    if (!Types.ObjectId.isValid(organizationId)) {
      throw new BadRequestException('Invalid organization ID');
    }

    if (!Types.ObjectId.isValid(addMemberDto.userId)) {
      throw new BadRequestException('Invalid user ID');
    }

    // Check if current user has permission (owner or admin)
    await this.checkPermission(organizationId, currentUserId, [
      'owner',
      'admin',
    ]);

    // Get organization with blockchain ID
    const organization = await this.organizationModel.findById(organizationId).exec();
    if (!organization) {
      throw new NotFoundException('Organization not found');
    }

    // BLOCKCHAIN-FIRST: Organization must be synced to blockchain
    if (!organization.blockchainOrgId || organization.blockchainSyncStatus !== 'synced') {
      throw new BadRequestException(
        'Organization must be registered on blockchain before adding members. ' +
        `Current status: ${organization.blockchainSyncStatus}`
      );
    }

    // Get member's wallet address (required for blockchain)
    const memberWalletAddress = await this.getUserWalletAddress(addMemberDto.userId);
    if (!memberWalletAddress) {
      throw new BadRequestException(
        'Member must have a connected wallet to be added to organization. ' +
        'Please ask the user to connect their wallet first.'
      );
    }

    // Check if user is already a member
    const existingMember = await this.memberModel
      .findOne({
        organizationId: new Types.ObjectId(organizationId),
        userId: new Types.ObjectId(addMemberDto.userId),
      })
      .exec();

    if (existingMember) {
      throw new ConflictException('User is already a member of this organization');
    }

    // ARCHITECTURE NOTE: Blockchain transactions must be signed by the user's wallet (frontend).
    // The backend server does NOT hold MATIC for gas. We add the member to the DB immediately
    // and return the contract call data so the frontend can sign it from user's MetaMask.
    // The blockchain sync service will confirm via the OrganizationMemberAdded event.
    try {
      const member = new this.memberModel({
        organizationId: new Types.ObjectId(organizationId),
        userId: new Types.ObjectId(addMemberDto.userId),
        role: addMemberDto.role,
        addedBy: new Types.ObjectId(currentUserId),
      });

      const savedMember = await member.save();

      // Invalidate caches
      await this.invalidateOrgCache(organizationId);
      await this.invalidateMembershipCache(organizationId);

      this.logger.log(
        `Member ${addMemberDto.userId} added to organization ${organizationId} in database. ` +
        `Frontend should call AccessControl.addOrganizationMember() from user wallet to register on-chain.`,
      );

      return savedMember;
    } catch (error) {
      this.logger.error(
        `Failed to add member to organization: ${error.message}`,
        error.stack,
      );
      throw new InternalServerErrorException(
        `Failed to add member: ${error.message}`,
      );
    }
  }


  /**
   * INTERNAL USE ONLY - Called by blockchain event handlers
   * 
   * DO NOT call this method directly from controllers or services.
   * Member removal MUST go through blockchain first.
   * 
   * This method updates the database when MemberRemoved event is detected from blockchain.
   * All permission checks are removed because blockchain has already validated the operation.
   * 
   * @param organizationId - Organization database ID
   * @param userId - User database ID to remove
   */
  async removeMemberFromDatabase(
    organizationId: string,
    userId: string,
  ): Promise<void> {
    if (!Types.ObjectId.isValid(organizationId)) {
      throw new BadRequestException('Invalid organization ID');
    }

    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException('Invalid user ID');
    }

    // NO PERMISSION CHECKS - Blockchain already validated this operation
    // Just update the database to match blockchain state

    const memberToRemove = await this.memberModel
      .findOne({
        organizationId: new Types.ObjectId(organizationId),
        userId: new Types.ObjectId(userId),
      })
      .exec();

    if (!memberToRemove) {
      this.logger.warn(
        `Member ${userId} not found in organization ${organizationId} during blockchain sync`
      );
      return; // Already removed or never existed
    }

    // Remove member from database
    await this.memberModel
      .deleteOne({
        organizationId: new Types.ObjectId(organizationId),
        userId: new Types.ObjectId(userId),
      })
      .exec();

    // Invalidate organization cache
    await this.invalidateOrgCache(organizationId);

    this.logger.log(
      `Member ${userId} removed from organization ${organizationId} (blockchain sync)`
    );
  }

  async updateMemberRole(
    organizationId: string,
    userId: string,
    newRole: string,
    currentUserId: string,
  ): Promise<OrganizationMember> {
    if (!Types.ObjectId.isValid(organizationId)) {
      throw new BadRequestException('Invalid organization ID');
    }

    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException('Invalid user ID');
    }

    // Only owner can update roles
    await this.checkPermission(organizationId, currentUserId, ['owner']);

    // Get organization with blockchain ID
    const organization = await this.organizationModel.findById(organizationId).exec();
    if (!organization) {
      throw new NotFoundException('Organization not found');
    }

    // BLOCKCHAIN-FIRST: Organization must be synced to blockchain
    if (!organization.blockchainOrgId || organization.blockchainSyncStatus !== 'synced') {
      throw new BadRequestException(
        'Organization must be registered on blockchain before updating member roles. ' +
        `Current status: ${organization.blockchainSyncStatus}`
      );
    }

    const member = await this.memberModel
      .findOne({
        organizationId: new Types.ObjectId(organizationId),
        userId: new Types.ObjectId(userId),
      })
      .exec();

    if (!member) {
      throw new NotFoundException('Member not found');
    }

    if (member.role === 'owner') {
      throw new BadRequestException('Cannot change owner role. Transfer ownership instead.');
    }

    // Get member's wallet address (required for blockchain)
    const memberWalletAddress = await this.getUserWalletAddress(userId);
    if (!memberWalletAddress) {
      throw new BadRequestException(
        'Member must have a connected wallet. Cannot update role on blockchain.'
      );
    }

    // BLOCKCHAIN-FIRST: Update role on blockchain first
    try {
      this.logger.log(
        `Updating member ${userId} role to ${newRole} in organization ${organizationId} on blockchain`,
      );

      const contract = this.web3Service.getAccessControlContract();

      // Map database role to blockchain role
      const blockchainRole = newRole === 'admin'
        ? await contract.ORG_ADMIN_ROLE()
        : await contract.ORG_MEMBER_ROLE();

      // Call blockchain to update role
      const tx = await contract.updateMemberRole(
        organization.blockchainOrgId,
        memberWalletAddress,
        blockchainRole
      );

      this.logger.log(
        `Member role update transaction sent: ${tx.hash}`,
      );

      // Record transaction
      await this.transactionsService.create({
        transactionHash: tx.hash,
        type: 'organization_member_role_update',
        status: 'pending',
        fromAddress: (await this.getUserWalletAddress(currentUserId))!.toLowerCase(),
        toAddress: await contract.getAddress(),
        blockNumber: 0,
        amount: '0',
        gasUsed: '0',
        gasPriceWei: '0',
        timestamp: new Date().toISOString(),
        organizationId: organizationId,
        metadata: {
          organizationId: organizationId,
          blockchainOrgId: organization.blockchainOrgId,
          memberId: userId,
          memberWalletAddress: memberWalletAddress.toLowerCase(),
          oldRole: member.role,
          newRole: newRole,
        },
      });

      // Update role in database immediately (optimistic update)
      // The blockchain event listener will verify this when the transaction confirms
      member.role = newRole;
      const savedMember = await member.save();

      // Invalidate organization cache
      await this.invalidateOrgCache(organizationId);
      await this.invalidateMembershipCache(organizationId);

      this.logger.log(
        `Member ${userId} role updated to ${newRole} in organization ${organizationId} (blockchain pending)`,
      );

      return savedMember;
    } catch (error) {
      this.logger.error(
        `Failed to update member role on blockchain: ${error.message}`,
        error.stack,
      );

      // Parse blockchain errors for user-friendly messages
      let userMessage = error.message;

      if (error.message?.includes('Only owner can update roles')) {
        userMessage = 'Only organization owner can update member roles.';
      } else if (error.message?.includes('Cannot change owner role')) {
        userMessage = 'Cannot change owner role. Use transfer ownership instead.';
      } else if (error.message?.includes('Member does not exist')) {
        userMessage = 'Member not found on blockchain.';
      } else if (error.message?.includes('INSUFFICIENT_FUNDS')) {
        userMessage = 'Insufficient funds for gas fees. Please add testnet MATIC to your wallet.';
      } else if (error.message?.includes('user rejected')) {
        userMessage = 'Transaction was rejected by user.';
      }

      throw new BadRequestException(userMessage);
    }
  }

  /**
   * INTERNAL USE ONLY - Called by blockchain event handlers
   * 
   * DO NOT call this method directly from controllers or services.
   * Ownership transfer MUST go through blockchain first.
   * 
   * This method updates the database when OwnershipTransferred event is detected from blockchain.
   * All permission checks are removed because blockchain has already validated the operation.
   * 
   * @param organizationId - Organization database ID
   * @param newOwnerId - New owner user database ID
   */
  async transferOwnershipInDatabase(
    organizationId: string,
    newOwnerId: string,
  ): Promise<Organization> {
    if (!Types.ObjectId.isValid(organizationId)) {
      throw new BadRequestException('Invalid organization ID');
    }

    if (!Types.ObjectId.isValid(newOwnerId)) {
      throw new BadRequestException('Invalid new owner ID');
    }

    // NO PERMISSION CHECKS - Blockchain already validated this operation
    // Just update the database to match blockchain state

    const organization = await this.organizationModel
      .findById(organizationId)
      .exec();

    if (!organization) {
      throw new NotFoundException('Organization not found');
    }

    const currentOwnerId = organization.ownerUserId.toString();

    // Check if new owner is a member
    const newOwnerMember = await this.memberModel
      .findOne({
        organizationId: new Types.ObjectId(organizationId),
        userId: new Types.ObjectId(newOwnerId),
      })
      .exec();

    if (!newOwnerMember) {
      this.logger.warn(
        `New owner ${newOwnerId} is not a member of organization ${organizationId}. Adding as member.`
      );
      // Add as member with owner role
      const ownerMember = new this.memberModel({
        organizationId: new Types.ObjectId(organizationId),
        userId: new Types.ObjectId(newOwnerId),
        role: 'owner',
        addedBy: new Types.ObjectId(currentOwnerId),
      });
      await ownerMember.save();
    } else {
      // Update existing member to owner role
      newOwnerMember.role = 'owner';
      await newOwnerMember.save();
    }

    // Update current owner to admin
    await this.memberModel
      .updateOne(
        {
          organizationId: new Types.ObjectId(organizationId),
          userId: new Types.ObjectId(currentOwnerId),
        },
        { role: 'admin' },
      )
      .exec();

    // Update organization owner
    organization.ownerUserId = new Types.ObjectId(newOwnerId);
    await organization.save();

    // Invalidate caches
    await this.invalidateOrgCache(organizationId);

    this.logger.log(
      `Ownership transferred from ${currentOwnerId} to ${newOwnerId} for organization ${organizationId} (blockchain sync)`
    );

    return organization;
  }

  async createSubOrganization(
    parentId: string,
    createOrganizationDto: CreateOrganizationDto,
    userId: string,
  ): Promise<Organization> {
    if (!Types.ObjectId.isValid(parentId)) {
      throw new BadRequestException('Invalid parent organization ID');
    }

    // Check if user has permission in parent organization
    await this.checkPermission(parentId, userId, ['owner', 'admin']);

    // Create sub-organization
    const organization = new this.organizationModel({
      ...createOrganizationDto,
      ownerUserId: new Types.ObjectId(userId),
      parentOrganizationId: new Types.ObjectId(parentId),
    });

    const savedOrg = await organization.save();

    // Add owner as member
    const ownerMember = new this.memberModel({
      organizationId: savedOrg._id,
      userId: new Types.ObjectId(userId),
      role: 'owner',
      addedBy: new Types.ObjectId(userId),
    });

    await ownerMember.save();

    return savedOrg;
  }

  async submitKyb(
    organizationId: string,
    kybSubmissionDto: KybSubmissionDto,
    userId: string,
  ): Promise<Organization> {
    if (!Types.ObjectId.isValid(organizationId)) {
      throw new BadRequestException('Invalid organization ID');
    }

    // Only owner can submit KYB
    await this.checkPermission(organizationId, userId, ['owner']);

    const organization = await this.organizationModel
      .findById(organizationId)
      .exec();

    if (!organization) {
      throw new NotFoundException('Organization not found');
    }

    if (organization.kybStatus === 'approved') {
      throw new BadRequestException('KYB already approved');
    }

    if (organization.kybStatus === 'pending') {
      throw new BadRequestException('KYB submission already pending review');
    }

    // Store KYB data
    organization.kybData = {
      businessInfo: kybSubmissionDto.businessInfo,
      businessType: kybSubmissionDto.businessType,
      registrationDocumentUrl: kybSubmissionDto.registrationDocumentUrl,
      taxDocumentUrl: kybSubmissionDto.taxDocumentUrl,
      proofOfAddressUrl: kybSubmissionDto.proofOfAddressUrl,
      representativeIdUrl: kybSubmissionDto.representativeIdUrl,
      authorizedRepresentative: kybSubmissionDto.authorizedRepresentative,
    };

    // Update KYB status
    organization.kybStatus = 'pending';
    organization.kybSubmittedAt = new Date();

    return organization.save();
  }

  async uploadKybDocument(
    organizationId: string,
    documentType: 'registration' | 'tax' | 'address' | 'representative_id',
    file: Express.Multer.File,
    userId: string,
  ): Promise<{ url: string; documentType: string }> {
    if (!Types.ObjectId.isValid(organizationId)) {
      throw new BadRequestException('Invalid organization ID');
    }

    // Only owner can upload KYB documents
    await this.checkPermission(organizationId, userId, ['owner']);

    const organization = await this.organizationModel
      .findById(organizationId)
      .exec();

    if (!organization) {
      throw new NotFoundException('Organization not found');
    }

    // Upload document to Cloudinary
    const documentUrl = await this.cloudinaryService.uploadKybDocument(
      file,
      organizationId,
      documentType,
    );

    return {
      url: documentUrl,
      documentType,
    };
  }

  async getKybStatus(organizationId: string, userId?: string): Promise<{
    status: string;
    submittedAt: Date | null;
    reviewedAt: Date | null;
  }> {
    if (!Types.ObjectId.isValid(organizationId)) {
      throw new BadRequestException('Invalid organization ID');
    }

    // Check if user has permission to view KYB status (must be a member)
    if (userId) {
      const isMember = await this.isMemberWithCache(organizationId, userId);
      if (!isMember) {
        throw new ForbiddenException(
          'You do not have permission to view KYB status. Only organization members can view KYB status.'
        );
      }
    }

    const organization = await this.organizationModel
      .findById(organizationId)
      .exec();

    if (!organization) {
      throw new NotFoundException('Organization not found');
    }

    return {
      status: organization.kybStatus,
      submittedAt: organization.kybSubmittedAt,
      reviewedAt: organization.kybReviewedAt,
    };
  }

  async updateKybStatus(
    organizationId: string,
    status: 'approved' | 'rejected',
  ): Promise<Organization> {
    if (!Types.ObjectId.isValid(organizationId)) {
      throw new BadRequestException('Invalid organization ID');
    }

    const organization = await this.organizationModel
      .findById(organizationId)
      .exec();

    if (!organization) {
      throw new NotFoundException('Organization not found');
    }

    if (organization.kybStatus !== 'pending') {
      throw new BadRequestException('No pending KYB submission to review');
    }

    organization.kybStatus = status;
    organization.kybReviewedAt = new Date();

    // If approved, also set isVerified to true
    if (status === 'approved') {
      organization.isVerified = true;
    }

    return organization.save();
  }

  async findPendingKyb(
    page: number = 1,
    limit: number = 20,
  ): Promise<{
    organizations: Organization[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    const skip = (page - 1) * limit;

    const [organizations, total] = await Promise.all([
      this.organizationModel
        .find({ kybStatus: 'pending' })
        .sort({ kybSubmittedAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.organizationModel.countDocuments({ kybStatus: 'pending' }).exec(),
    ]);

    return {
      organizations,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  async countByKybStatus(status: string): Promise<number> {
    return this.organizationModel.countDocuments({ kybStatus: status });
  }

  async countApprovedToday(): Promise<number> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return this.organizationModel.countDocuments({
      kybStatus: 'approved',
      kybReviewedAt: { $gte: today },
    });
  }

  async checkPermission(
    organizationId: string,
    userId: string,
    allowedRoles: string[],
  ): Promise<void> {
    if (!Types.ObjectId.isValid(organizationId)) {
      throw new BadRequestException('Invalid organization ID');
    }

    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException('Invalid user ID');
    }

    // Use blockchain-first approach
    const hasPermission = await this.isMemberWithRole(
      organizationId,
      userId,
      allowedRoles,
    );

    if (!hasPermission) {
      throw new ForbiddenException(
        'You do not have permission to perform this action',
      );
    }
  }

  async isVerified(organizationId: string): Promise<boolean> {
    if (!Types.ObjectId.isValid(organizationId)) {
      throw new BadRequestException('Invalid organization ID');
    }

    const organization = await this.organizationModel
      .findById(organizationId)
      .exec();

    if (!organization) {
      throw new NotFoundException('Organization not found');
    }

    return organization.kybStatus === 'approved';
  }

  /**
   * Get user's wallet address from userId
   * Required for blockchain queries
   */
  private async getUserWalletAddress(userId: string): Promise<string | null> {
    if (!Types.ObjectId.isValid(userId)) {
      return null;
    }

    const cacheKey = `user:wallet:${userId}`;

    // Try cache first
    const cached = await this.cacheService.get<string>(cacheKey);
    if (cached) {
      return cached;
    }

    // Query database
    const user = await this.userModel
      .findById(userId)
      .select('walletAddresses')
      .exec();

    if (!user || !user.walletAddresses || user.walletAddresses.length === 0) {
      return null;
    }

    // Get primary wallet address, or first address if no primary
    const primaryWallet = user.walletAddresses.find(w => w.isPrimary);
    const walletAddress = primaryWallet
      ? primaryWallet.address
      : user.walletAddresses[0].address;

    // Cache for 1 hour (wallet addresses rarely change)
    await this.cacheService.set(cacheKey, walletAddress, 3600);

    return walletAddress;
  }

  /**
   * Get blockchain role to database role mapping
   * Cached for performance
   */
  private async getBlockchainRoleMap(
    contract: Contract
  ): Promise<Record<string, string>> {
    const cacheKey = 'blockchain:role:map';

    // Try cache first
    const cached = await this.cacheService.get<Record<string, string>>(cacheKey);
    if (cached) {
      return cached;
    }

    // Query blockchain for role constants
    const roleMap: Record<string, string> = {
      [await contract.ORG_OWNER_ROLE()]: 'owner',
      [await contract.ORG_ADMIN_ROLE()]: 'admin',
      [await contract.ORG_MEMBER_ROLE()]: 'member',
    };

    // Cache for 1 hour (role constants never change)
    await this.cacheService.set(cacheKey, roleMap, 3600);

    return roleMap;
  }

  /**
   * Check if user is organization member (BLOCKCHAIN SOURCE OF TRUTH)
   * BLOCKCHAIN-FIRST: All organizations are registered on blockchain
   * Falls back to database membership if user has no wallet address
   */
  async isMember(organizationId: string, userId: string): Promise<boolean> {
    if (!Types.ObjectId.isValid(organizationId) || !Types.ObjectId.isValid(userId)) {
      return false;
    }

    try {
      // Get organization with blockchain ID
      const organization = await this.organizationModel
        .findById(organizationId)
        .exec();

      if (!organization) {
        return false;
      }

      // BLOCKCHAIN-FIRST: Organization must be synced to blockchain
      if (!organization.blockchainOrgId || organization.blockchainSyncStatus !== 'synced') {
        this.logger.warn(
          `Organization ${organizationId} not synced to blockchain yet (status: ${organization.blockchainSyncStatus})`
        );
        // FALLBACK: Check database membership for non-synced organizations
        const member = await this.memberModel
          .findOne({
            organizationId: new Types.ObjectId(organizationId),
            userId: new Types.ObjectId(userId),
          })
          .exec();
        return !!member;
      }

      // User must have a wallet address for blockchain queries
      const walletAddress = await this.getUserWalletAddress(userId);
      if (!walletAddress) {
        this.logger.warn(
          `User ${userId} has no wallet address for blockchain query, falling back to database membership`
        );
        // FALLBACK: Check database membership if user has no wallet
        const member = await this.memberModel
          .findOne({
            organizationId: new Types.ObjectId(organizationId),
            userId: new Types.ObjectId(userId),
          })
          .exec();
        return !!member;
      }

      // Query blockchain for membership (SOURCE OF TRUTH)
      const contract = this.web3Service.getAccessControlContract();
      const role = await contract.getMemberRole(
        organization.blockchainOrgId,
        walletAddress
      );

      // Any role (non-zero) means user is a member
      return role !== ethers.ZeroHash;
    } catch (error) {
      this.logger.error(
        `Failed to check membership on blockchain: ${error.message}`,
        error.stack
      );
      throw new BadRequestException(
        'Failed to verify membership on blockchain'
      );
    }
  }

  /**
   * Check if user has specific role in organization (BLOCKCHAIN SOURCE OF TRUTH)
   * BLOCKCHAIN-FIRST: All organizations are registered on blockchain
   * No database fallback - blockchain is the single source of truth
   */
  async isMemberWithRole(
    organizationId: string,
    userId: string,
    allowedRoles: string[],
  ): Promise<boolean> {
    if (!Types.ObjectId.isValid(organizationId) || !Types.ObjectId.isValid(userId)) {
      this.logger.warn(`Invalid IDs - orgId: ${organizationId}, userId: ${userId}`);
      return false;
    }

    try {
      // Get organization with blockchain ID
      const organization = await this.organizationModel
        .findById(organizationId)
        .exec();

      if (!organization) {
        this.logger.warn(`Organization ${organizationId} not found`);
        return false;
      }

      this.logger.debug(
        `Checking permission for user ${userId} in org ${organizationId} (syncStatus: ${organization.blockchainSyncStatus})`
      );

      // BLOCKCHAIN-FIRST: If organization is synced to blockchain, use blockchain as source of truth
      if (organization.blockchainOrgId && organization.blockchainSyncStatus === 'synced') {
        // User must have a wallet address for blockchain queries
        const walletAddress = await this.getUserWalletAddress(userId);
        if (!walletAddress) {
          this.logger.warn(
            `User ${userId} has no wallet address for blockchain query, falling back to database membership`
          );
          // FALLBACK: Check database membership if user has no wallet
          // This allows users without wallets to still access organization features
          // based on their database membership (e.g., email-only users)
          const member = await this.memberModel
            .findOne({
              organizationId: new Types.ObjectId(organizationId),
              userId: new Types.ObjectId(userId),
            })
            .exec();

          if (!member) {
            this.logger.debug(`User ${userId} is not a member in database for org ${organizationId}`);
            return false;
          }

          const hasPermission = allowedRoles.includes(member.role);
          this.logger.debug(
            `Database fallback check: user ${userId} has role ${member.role}, allowed: ${allowedRoles}, result: ${hasPermission}`
          );
          return hasPermission;
        }

        // Query blockchain for role (SOURCE OF TRUTH)
        const contract = this.web3Service.getAccessControlContract();
        const blockchainRole = await contract.getMemberRole(
          organization.blockchainOrgId,
          walletAddress
        );

        // No role = not a member
        if (blockchainRole === ethers.ZeroHash) {
          this.logger.debug(`User ${userId} has no role on blockchain for org ${organizationId}`);
          return false;
        }

        // Map blockchain role to database role
        const roleMap = await this.getBlockchainRoleMap(contract);
        const dbRole = roleMap[blockchainRole];

        if (!dbRole) {
          this.logger.warn(
            `Unknown blockchain role ${blockchainRole} for user ${userId} in org ${organizationId}`
          );
          return false;
        }

        const hasPermission = allowedRoles.includes(dbRole);
        this.logger.debug(
          `Blockchain check: user ${userId} has role ${dbRole}, allowed: ${allowedRoles}, result: ${hasPermission}`
        );
        return hasPermission;
      }

      // FALLBACK: For non-synced organizations, check database membership
      // This allows organizations to function while blockchain registration is pending
      this.logger.debug(
        `Organization ${organizationId} not synced to blockchain yet (status: ${organization.blockchainSyncStatus}), checking database membership`
      );

      const member = await this.memberModel
        .findOne({
          organizationId: new Types.ObjectId(organizationId),
          userId: new Types.ObjectId(userId),
        })
        .exec();

      if (!member) {
        this.logger.debug(`User ${userId} is not a member in database for org ${organizationId}`);
        return false;
      }

      const hasPermission = allowedRoles.includes(member.role);
      this.logger.debug(
        `Database check: user ${userId} has role ${member.role}, allowed: ${allowedRoles}, result: ${hasPermission}`
      );
      return hasPermission;
    } catch (error) {
      this.logger.error(
        `Failed to check role: ${error.message}`,
        error.stack
      );
      throw new BadRequestException(
        'Failed to verify role'
      );
    }
  }

  /**
   * Check membership with caching
   * Cache TTL: 60 seconds
   */
  async isMemberWithCache(
    organizationId: string,
    userId: string
  ): Promise<boolean> {
    const cacheKey = `membership:${organizationId}:${userId}`;

    // Try cache first
    const cached = await this.cacheService.get<boolean>(cacheKey);
    if (cached !== undefined && cached !== null) {
      this.logger.debug(`Membership cache hit for ${cacheKey}`);
      return cached;
    }

    // Query blockchain
    const isMember = await this.isMember(organizationId, userId);

    // Cache result for 60 seconds
    await this.cacheService.set(cacheKey, isMember, 60);

    return isMember;
  }

  /**
   * Invalidate membership cache for an organization
   * Call this when MemberAdded/MemberRemoved events are detected
   */
  async invalidateMembershipCache(organizationId: string): Promise<void> {
    const pattern = `membership:${organizationId}:*`;
    await this.cacheService.delPattern(pattern);
    this.logger.debug(`Invalidated membership cache for org ${organizationId}`);
  }

  /**
   * Check if user is a member of an organization (database check only)
   * Used for permission checks where blockchain sync is not required
   */
  async isUserMember(organizationId: string, userId: string): Promise<boolean> {
    if (!Types.ObjectId.isValid(organizationId) || !Types.ObjectId.isValid(userId)) {
      return false;
    }

    try {
      const member = await this.memberModel
        .findOne({
          organizationId: new Types.ObjectId(organizationId),
          userId: new Types.ObjectId(userId),
        })
        .exec();

      return !!member;
    } catch (error) {
      this.logger.error(`Error checking membership: ${error.message}`);
      return false;
    }
  }

  async findByUser(userId: string): Promise<Organization[]> {
    if (!Types.ObjectId.isValid(userId)) {
      return [];
    }

    const memberships = await this.memberModel
      .find({ userId: new Types.ObjectId(userId) })
      .select('organizationId')
      .exec();

    const orgIds = memberships.map((m) => m.organizationId);

    return this.organizationModel.find({ _id: { $in: orgIds } }).exec();
  }

  /**
   * Find organization by blockchain org ID
   * Used by blockchain sync service to map blockchain events to database records
   * Includes caching for performance
   */
  async findByBlockchainOrgId(blockchainOrgId: string): Promise<OrganizationDocument | null> {
    if (!blockchainOrgId) {
      return null;
    }

    const cacheKey = `org:blockchain:${blockchainOrgId}`;

    // Try cache first
    const cachedOrg = await this.cacheService.get<OrganizationDocument>(cacheKey);
    if (cachedOrg) {
      this.logger.debug(`Organization found in cache for blockchain ID ${blockchainOrgId}`);
      return cachedOrg;
    }

    // Query database
    const organization = await this.organizationModel
      .findOne({ blockchainOrgId })
      .exec();

    // Cache the result
    if (organization) {
      await this.cacheService.set(cacheKey, organization, this.ORG_CACHE_TTL);
      this.logger.debug(`Organization cached for blockchain ID ${blockchainOrgId}`);
    } else {
      // Cache null result with shorter TTL
      await this.cacheService.set(cacheKey, null, 300); // 5 minutes
    }

    return organization;
  }

  /**
   * Invalidate organization blockchain cache
   * Call this when organization's blockchain ID changes
   */
  async invalidateBlockchainOrgCache(blockchainOrgId: string): Promise<void> {
    const cacheKey = `org:blockchain:${blockchainOrgId}`;
    await this.cacheService.del(cacheKey);
    this.logger.debug(`Cache invalidated for blockchain org ${blockchainOrgId}`);
  }

  /**
   * Find organization pending blockchain registration
   * Used by blockchain sync to link blockchain events to database records
   */
  async findPendingBlockchainRegistration(
    name: string,
    walletAddress: string,
  ): Promise<OrganizationDocument | null> {
    return this.organizationModel
      .findOne({
        name,
        walletAddress: walletAddress.toLowerCase(),
        blockchainSyncStatus: { $in: ['not_registered', 'pending'] },
      })
      .sort({ createdAt: -1 })
      .exec();
  }

  /**
   * Create organization from blockchain event
   * Used when organization is created directly on blockchain
   */
  async createFromBlockchainEvent(data: {
    name: string;
    walletAddress: string;
    blockchainOrgId: string;
    ownerUserId?: Types.ObjectId;
  }): Promise<OrganizationDocument> {
    const organization = new this.organizationModel({
      name: data.name,
      description: `Organization registered on blockchain`,
      walletAddress: data.walletAddress.toLowerCase(),
      ownerUserId: data.ownerUserId,
      blockchainOrgId: data.blockchainOrgId,
      blockchainRegisteredAt: new Date(),
      blockchainSyncStatus: 'synced',
      type: 'business',
      kybStatus: 'none',
    });

    const savedOrg = await organization.save();

    // Invalidate cache
    await this.invalidateBlockchainOrgCache(data.blockchainOrgId);

    return savedOrg;
  }

  /**
   * Update organization with blockchain registration
   */
  async updateBlockchainRegistration(
    organizationId: string,
    blockchainOrgId: string,
  ): Promise<void> {
    await this.organizationModel.findByIdAndUpdate(organizationId, {
      blockchainOrgId,
      blockchainRegisteredAt: new Date(),
      blockchainSyncStatus: 'synced',
      blockchainSyncError: null,
    });

    // Invalidate caches
    await this.cacheService.del(`org:${organizationId}`);
    await this.invalidateBlockchainOrgCache(blockchainOrgId);
  }
}
