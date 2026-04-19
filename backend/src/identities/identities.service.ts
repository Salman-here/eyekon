import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  InternalServerErrorException,
  Logger,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { InjectModel, InjectConnection } from '@nestjs/mongoose';
import { Model, Types, Connection } from 'mongoose';
import { ethers } from 'ethers';
import { withTransaction } from '../common/utils/transaction.util';
import { CacheService } from '../common/cache/cache.service';
import { Identity, IdentityDocument } from './schemas/identity.schema';
import {
  IdentityOwnership,
  IdentityOwnershipDocument,
} from './schemas/identity-ownership.schema';
import { User, UserDocument } from '../auth/schemas/user.schema';
import { CreateIdentityDto } from './dto/create-identity.dto';
import { UpdateIdentityDto } from './dto/update-identity.dto';
import { MintIdentityDto } from './dto/mint-identity.dto';
import { IpfsService } from '../ipfs/ipfs.service';
import { Web3Service } from '../web3/web3.service';
import { OrganizationsService } from '../organizations/organizations.service';
import { NotificationsService } from '../notifications/notifications.service';
import { TransactionsService } from '../transactions/transactions.service';
import { EmailService } from '../email/email.service';
import { InvitationsService } from '../invitations/invitations.service';

@Injectable()
export class IdentitiesService {
  private readonly logger = new Logger(IdentitiesService.name);
  private readonly IDENTITY_CACHE_TTL = 3600; // 1 hour
  private readonly USER_WALLET_CACHE_TTL = 3600; // 1 hour for wallet lookups

  constructor(
    @InjectModel(Identity.name)
    private identityModel: Model<IdentityDocument>,
    @InjectModel(IdentityOwnership.name)
    private ownershipModel: Model<IdentityOwnershipDocument>,
    @InjectModel(User.name)
    private userModel: Model<UserDocument>,
    @InjectConnection()
    private connection: Connection,
    private ipfsService: IpfsService,
    private web3Service: Web3Service,
    private organizationsService: OrganizationsService,
    private notificationsService: NotificationsService,
    private cacheService: CacheService,
    private transactionsService: TransactionsService,
    private emailService: EmailService,
    @Inject(forwardRef(() => InvitationsService))
    private invitationsService: InvitationsService,
  ) { }

  /**
   * Create a new identity with metadata upload to IPFS
   * BLOCKCHAIN-FIRST: Automatically creates on blockchain after IPFS upload
   */
  async create(
    createIdentityDto: CreateIdentityDto,
    userId: string,
  ): Promise<Identity> {
    // If organizationId is provided, verify organization exists and user has permission
    if (createIdentityDto.organizationId) {
      const organization = await this.organizationsService.findOne(
        createIdentityDto.organizationId,
      );

      if (!organization) {
        throw new NotFoundException('Organization not found');
      }

      // Check if user is a member with admin or owner role
      const isMember = await this.organizationsService.isMemberWithRole(
        createIdentityDto.organizationId,
        userId,
        ['owner', 'admin'],
      );

      if (!isMember) {
        throw new ForbiddenException(
          'You do not have permission to create identities for this organization',
        );
      }
    }
    // If no organizationId, this is a personal identity - user creates it for themselves

    // BLOCKCHAIN-FIRST (OPTIONAL): Get user's wallet address
    // If user has a wallet, we'll automatically create on blockchain
    // If not, identity will be created in database only and can be registered later
    const user = await this.userModel.findById(userId).exec();
    const hasWallet = user && user.walletAddresses && user.walletAddresses.length > 0;
    const walletAddress = hasWallet ? user.walletAddresses[0].address : null;

    // Validate evolution identity requirements
    if (createIdentityDto.type === 'evolution') {
      if (!createIdentityDto.timelineId || !createIdentityDto.chapterNumber) {
        throw new BadRequestException(
          'Evolution identities require timelineId and chapterNumber',
        );
      }
    }

    // Prepare metadata for IPFS
    const tokenStandard = createIdentityDto.tokenStandard || 'ERC721';
    let metadata: any;

    if (tokenStandard === 'ERC721') {
      metadata = this.ipfsService.formatERC721Metadata({
        name: createIdentityDto.name,
        description: createIdentityDto.description,
        imageUrl: createIdentityDto.imageUrl,
        attributes: createIdentityDto.attributes || [],
        externalUrl: createIdentityDto.externalUrl,
      });
    } else {
      metadata = this.ipfsService.formatERC1155Metadata({
        name: createIdentityDto.name,
        description: createIdentityDto.description,
        imageUrl: createIdentityDto.imageUrl,
        attributes: createIdentityDto.attributes || [],
        properties: {},
      });
    }

    // Validate metadata
    this.ipfsService.validateMetadata(metadata, tokenStandard);

    // Upload metadata to IPFS
    let ipfsResult;
    try {
      ipfsResult = await this.ipfsService.uploadJSON(metadata);
    } catch (error) {
      throw new InternalServerErrorException(
        `Failed to upload metadata to IPFS: ${error.message}`,
      );
    }

    // Create identity in database with pending blockchain status
    const identity = new this.identityModel({
      ...createIdentityDto,
      organizationId: createIdentityDto.organizationId
        ? new Types.ObjectId(createIdentityDto.organizationId)
        : undefined,
      creatorId: new Types.ObjectId(userId), // Set creator to current user
      timelineId: createIdentityDto.timelineId
        ? new Types.ObjectId(createIdentityDto.timelineId)
        : undefined,
      requiredPreviousIdentityId: createIdentityDto.requiredPreviousIdentityId
        ? new Types.ObjectId(createIdentityDto.requiredPreviousIdentityId)
        : undefined,
      tokenStandard,
      ipfsHash: ipfsResult.ipfsHash,
      ipfsUrl: ipfsResult.ipfsUrl,
      supply: 0,
      totalClaims: 0,
      uniqueHolders: 0,
      isFree: createIdentityDto.price === '0' || createIdentityDto.isFree !== false,
      blockchainSyncStatus: 'not_created', // Frontend wallet signs; blockchain sync picks up the event
    });

    const savedIdentity = await identity.save();
    this.logger.log(`[CREATE DEBUG] Identity saved: id=${savedIdentity._id}, name=${savedIdentity.name}, creatorId=${savedIdentity.creatorId}, organizationId=${savedIdentity.organizationId}, visibility=${savedIdentity.visibility}`);

    // ARCHITECTURE NOTE:
    // Blockchain transactions MUST be signed by the user's own wallet (frontend MetaMask/WalletConnect).
    // The backend server does NOT hold MATIC for gas fees.
    //
    // Flow: frontend receives this response → calls IdentityNFT.createIdentity() from user wallet →
    // BlockchainSyncService sees the IdentityCreated event → links this DB record automatically.
    if (hasWallet && walletAddress) {
      this.logger.log(
        `Identity ${savedIdentity._id} saved. Frontend must call IdentityNFT.createIdentity() ` +
        `from user wallet ${walletAddress} to register on-chain.`,
      );
    } else {
      this.logger.log(
        `Identity ${savedIdentity._id} created without a connected wallet. ` +
        `User must connect a wallet and register on blockchain via the dashboard.`,
      );
    }

    // Send identity created email
    try {
      if (user && user.email) {
        await this.emailService.sendIdentityCreatedEmail({
          to: user.email,
          userName: user.name || 'User',
          identityName: savedIdentity.name,
          identityImage: savedIdentity.imageUrl,
          identityDescription: savedIdentity.description,
          identityId: savedIdentity._id.toString(),
        });
        this.logger.log(`Identity created email sent to ${user.email}`);
      }
    } catch (error) {
      this.logger.error(`Failed to send identity created email: ${error.message}`);
      // Don't fail identity creation if email fails
    }

    return savedIdentity;
  }

  /**
   * Create identity on blockchain (DEPRECATED - use for retry only)
   * This endpoint is now deprecated as identities are automatically created on blockchain.
   * It remains available for manual retry if automatic creation fails.
   * 
   * @deprecated Identities are now automatically created on blockchain during creation.
   * This endpoint should only be used to retry failed blockchain creations.
   */
  async createOnBlockchain(
    identityId: string,
    walletAddress: string,
  ): Promise<{
    transactionHash: string;
    status: 'pending';
    message: string;
  }> {
    if (!Types.ObjectId.isValid(identityId)) {
      throw new BadRequestException('Invalid identity ID');
    }

    const identity = await this.identityModel.findById(identityId).exec();

    if (!identity) {
      throw new NotFoundException('Identity not found');
    }

    // Check if already created on blockchain
    if (identity.blockchainSyncStatus === 'synced') {
      throw new BadRequestException(
        'Identity is already created on blockchain',
      );
    }

    // Check if creation is already pending
    if (identity.blockchainSyncStatus === 'pending') {
      throw new BadRequestException(
        'Identity blockchain creation is already pending',
      );
    }

    // Only allow retry for failed creations
    if (identity.blockchainSyncStatus !== 'failed' && identity.blockchainSyncStatus !== 'not_created') {
      throw new BadRequestException(
        `Cannot retry blockchain creation. Current status: ${identity.blockchainSyncStatus}`,
      );
    }

    try {
      // Update status to pending
      identity.blockchainSyncStatus = 'pending';
      identity.blockchainSyncError = undefined;
      await identity.save();

      this.logger.log(
        `Retrying identity ${identityId} blockchain creation for wallet ${walletAddress}`,
      );

      // Prepare blockchain parameters
      const metadataURI = `ipfs://${identity.ipfsHash}`;
      const maxSupply = identity.maxSupply || 0;
      const price = identity.price || '0';
      const isMultiEdition = identity.tokenStandard === 'ERC1155';
      const requiredPreviousId = identity.requiredPreviousIdentityId ? 0 : 0; // TODO: Map to blockchain ID
      const holderDiscount = identity.holderDiscount || 0;

      // Call blockchain to create identity
      const contract = this.web3Service.getIdentityContract();
      const tx = await contract.createIdentity(
        metadataURI,
        maxSupply,
        price,
        isMultiEdition,
        requiredPreviousId,
        holderDiscount,
      );

      this.logger.log(
        `Identity creation retry transaction sent: ${tx.hash}`,
      );

      // Record transaction in database
      await this.transactionsService.create({
        transactionHash: tx.hash,
        type: 'identity_creation',
        status: 'pending',
        fromAddress: walletAddress.toLowerCase(),
        toAddress: await contract.getAddress(),
        blockNumber: 0,
        amount: '0',
        gasUsed: '0',
        gasPriceWei: '0',
        timestamp: new Date().toISOString(),
        identityId: identityId,
        metadata: {
          identityId: identityId,
          identityName: identity.name,
          identityType: identity.type,
          tokenStandard: identity.tokenStandard,
          maxSupply,
          price,
          ipfsHash: identity.ipfsHash,
          ipfsUrl: identity.ipfsUrl,
          organizationId: identity.organizationId?.toString(),
          timelineId: identity.timelineId?.toString(),
          chapterNumber: identity.chapterNumber,
          holderDiscount,
          isRetry: true, // Flag to indicate this is a retry
        },
      });

      // The blockchain sync service will listen for the IdentityCreated event
      // and update the identity with the blockchain identity ID when confirmed

      return {
        transactionHash: tx.hash,
        status: 'pending',
        message: 'Identity blockchain creation retry initiated. The identity will be updated when the transaction is confirmed.',
      };
    } catch (error) {
      this.logger.error(
        `Failed to retry identity blockchain creation: ${error.message}`,
        error.stack,
      );

      // Update status back to failed
      identity.blockchainSyncStatus = 'failed';
      identity.blockchainSyncError = error.message;
      await identity.save();

      throw new InternalServerErrorException(
        `Failed to create identity on blockchain: ${error.message}`,
      );
    }
  }

  /**
   * Get blockchain creation status for an identity
   */
  async getBlockchainStatus(identityId: string): Promise<{
    status: string;
    blockchainIdentityId?: string;
    blockchainCreatedAt?: Date;
    error?: string;
  }> {
    if (!Types.ObjectId.isValid(identityId)) {
      throw new BadRequestException('Invalid identity ID');
    }

    const identity = await this.identityModel.findById(identityId).exec();

    if (!identity) {
      throw new NotFoundException('Identity not found');
    }

    return {
      status: identity.blockchainSyncStatus,
      blockchainIdentityId: identity.blockchainIdentityId,
      blockchainCreatedAt: identity.blockchainCreatedAt,
      error: identity.blockchainSyncError,
    };
  }

  /**
   * Find all identities with filtering and pagination
   */
  async findAll(
    organizationId?: string,
    type?: 'standard' | 'evolution',
    visibility?: 'public' | 'private' | 'invite-only',
    page: number = 1,
    limit: number = 20,
    userId?: string,
    includeMetadata: boolean = false,
    timelineId?: string,
  ): Promise<{
    identities: Identity[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    const skip = (page - 1) * limit;
    const query: any = {};

    if (organizationId) {
      if (!Types.ObjectId.isValid(organizationId)) {
        throw new BadRequestException('Invalid organization ID');
      }
      query.organizationId = new Types.ObjectId(organizationId);
    }

    if (type) {
      query.type = type;
    }

    // Filter by timeline ID
    if (timelineId) {
      if (!Types.ObjectId.isValid(timelineId)) {
        throw new BadRequestException('Invalid timeline ID');
      }
      query.timelineId = new Types.ObjectId(timelineId);
    }

    // Apply visibility filter
    if (!userId) {
      // Public access - only show public identities
      query.visibility = 'public';
    } else {
      // Authenticated user - show public, their organization's, and their own identities
      if (visibility) {
        query.visibility = visibility;
      } else {
        // Show public identities, identities from user's organizations, and user's own creations
        const userOrganizations = await this.organizationsService.findByUser(userId);
        const orgIds = userOrganizations.map((org) => org._id);

        query.$or = [
          { visibility: 'public' },
          { organizationId: { $in: orgIds } },
          { creatorId: new Types.ObjectId(userId) },
        ];

        this.logger.log(`[findAll DEBUG] userId=${userId}, orgIds=${JSON.stringify(orgIds)}, query=${JSON.stringify(query)}`);
      }
    }

    const [identities, total] = await Promise.all([
      this.identityModel
        .find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('organizationId', 'name logoUrl owner')
        .populate('creatorId', 'name email')
        .populate('timelineId', 'name')
        .exec(),
      this.identityModel.countDocuments(query),
    ]);

    if (userId) {
      this.logger.log(`[findAll DEBUG] Results: total=${total}, returned=${identities.length}`);
      identities.forEach((i: any) => {
        this.logger.log(`[findAll DEBUG] Identity: id=${i._id}, name=${i.name}, creatorId=${i.creatorId?._id || i.creatorId}, orgId=${i.organizationId?._id || i.organizationId}, visibility=${i.visibility}`);
      });
    }

    // If metadata is not requested, return identities without fetching from IPFS
    if (!includeMetadata) {
      return {
        identities,
        total,
        page,
        totalPages: Math.ceil(total / limit),
      };
    }

    // Lazy load metadata for each identity
    const identitiesWithMetadata = await Promise.all(
      identities.map(async (identity) => {
        const metadata = await this.getMetadata(identity._id.toString());
        return {
          ...identity.toObject(),
          metadata,
        };
      }),
    );

    return {
      identities: identitiesWithMetadata as any,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Find identity by ID with access control
   */
  async findOne(id: string, userId?: string): Promise<IdentityDocument> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid identity ID');
    }

    const cacheKey = `identity:${id}`;

    // Use cache-aside pattern
    const identity = await this.cacheService.getOrSet(
      cacheKey,
      async () => {
        const identity = await this.identityModel
          .findById(id)
          .populate('organizationId', 'name logoUrl owner')
          .populate('creatorId', 'name email')
          .populate('timelineId', 'name')
          .exec();

        if (!identity) {
          throw new NotFoundException('Identity not found');
        }

        return identity;
      },
      this.IDENTITY_CACHE_TTL,
    );

    if (!identity) {
      throw new NotFoundException('Identity not found');
    }

    // Check access control
    if (identity.visibility === 'private') {
      if (!userId) {
        throw new ForbiddenException('This identity is private');
      }

      // Extract raw ID from creatorId — it may be a populated object or a raw ObjectId
      const creatorRawId: string =
        (identity.creatorId as any)?._id?.toString() ??
        identity.creatorId?.toString() ??
        '';

      const isCreator = creatorRawId === userId;

      // Check if user is a member of the organization (for org identities)
      let isMember = false;
      if (identity.organizationId) {
        // organizationId may also be populated
        const orgRawId: string =
          (identity.organizationId as any)?._id?.toString() ??
          identity.organizationId.toString();

        isMember = await this.organizationsService.isMember(orgRawId, userId);
      }

      if (!isCreator && !isMember) {
        throw new ForbiddenException('You do not have access to this identity');
      }
    }

    return identity;
  }


  /**
   * Invalidate identity cache
   */
  async invalidateIdentityCache(id: string): Promise<void> {
    await this.cacheService.del(`identity:${id}`);
  }

  /**
   * Update identity
   */
  async update(
    id: string,
    updateIdentityDto: UpdateIdentityDto,
    userId: string,
  ): Promise<IdentityDocument> {
    const identity = await this.findOne(id, userId);

    // Check if user has permission to update
    // For personal identities, check if user is the creator
    const isCreator = identity.creatorId?.toString() === userId;

    // For org identities, check if user is a member with appropriate role
    let isMember = false;
    if (identity.organizationId) {
      isMember = await this.organizationsService.isMemberWithRole(
        identity.organizationId.toString(),
        userId,
        ['owner', 'admin'],
      );
    }

    if (!isCreator && !isMember) {
      throw new ForbiddenException(
        'You do not have permission to update this identity',
      );
    }

    // Update identity
    Object.assign(identity, updateIdentityDto);

    // If metadata changed, re-upload to IPFS
    if (
      updateIdentityDto.name ||
      updateIdentityDto.description ||
      updateIdentityDto.imageUrl ||
      updateIdentityDto.attributes
    ) {
      const tokenStandard = identity.tokenStandard || 'ERC721';
      let metadata: any;

      if (tokenStandard === 'ERC721') {
        metadata = this.ipfsService.formatERC721Metadata({
          name: identity.name,
          description: identity.description,
          imageUrl: identity.imageUrl,
          attributes: identity.attributes || [],
          externalUrl: updateIdentityDto.externalUrl,
        });
      } else {
        metadata = this.ipfsService.formatERC1155Metadata({
          name: identity.name,
          description: identity.description,
          imageUrl: identity.imageUrl,
          attributes: identity.attributes || [],
          properties: {},
        });
      }

      const ipfsResult = await this.ipfsService.uploadJSON(metadata);
      identity.ipfsHash = ipfsResult.ipfsHash;
      identity.ipfsUrl = ipfsResult.ipfsUrl;
    }

    return identity.save();
  }

  /**
   * Mint identity NFT
   */
  async mint(
    id: string,
    mintIdentityDto: MintIdentityDto,
    userId: string,
  ): Promise<{ transactionHash: string; tokenId: string }> {
    const identity = await this.findOne(id, userId);

    // Check if user has permission to mint
    // For personal identities, check if user is the creator
    const isCreator = identity.creatorId?.toString() === userId;

    // For org identities, check if user is a member with appropriate role
    let isMember = false;
    if (identity.organizationId) {
      // Extract organization ID (handle both populated and non-populated cases)
      const organizationId = identity.organizationId?._id
        ? identity.organizationId._id.toString()
        : identity.organizationId.toString();

      isMember = await this.organizationsService.isMemberWithRole(
        organizationId,
        userId,
        ['owner', 'admin'],
      );
    }

    if (!isCreator && !isMember) {
      throw new ForbiddenException(
        'You do not have permission to mint this identity',
      );
    }

    // Check supply limit
    if (identity.maxSupply && identity.supply >= identity.maxSupply) {
      throw new BadRequestException('Maximum supply reached');
    }

    // Get recipient address
    const recipientAddress = mintIdentityDto.recipientAddress || (await this.getUserWalletAddress(userId));

    if (!recipientAddress) {
      throw new BadRequestException('No wallet address found for recipient');
    }

    // Use transaction for minting
    return withTransaction(this.connection, async (session) => {
      // Call smart contract to mint
      try {
        const contract = this.web3Service.getIdentityContract();
        const quantity = mintIdentityDto.quantity || 1;

        // Mint the identity
        const receipt = await this.web3Service.sendTransaction(
          contract,
          'mintIdentity',
          [
            recipientAddress,
            identity.ipfsUrl,
            identity.maxSupply || 0,
            identity.price || '0',
            identity.tokenStandard === 'ERC1155',
          ],
        );

        // Extract token ID from event logs
        const mintEvent = receipt.logs.find((log: any) => {
          try {
            const parsed = contract.interface.parseLog(log);
            return parsed?.name === 'IdentityMinted';
          } catch {
            return false;
          }
        });

        let tokenId = '0';
        if (mintEvent) {
          const parsed = contract.interface.parseLog(mintEvent);
          tokenId = parsed?.args?.tokenId?.toString() || '0';
        }

        // Record ownership in database with session
        await this.recordOwnership(
          identity._id.toString(),
          tokenId,
          recipientAddress,
          receipt.hash,
          receipt.blockNumber,
          quantity,
          session,
        );

        // Update identity stats with session
        identity.supply += quantity;
        identity.totalClaims += quantity;

        // Update unique holders count
        const uniqueHolders = await this.ownershipModel
          .distinct('ownerAddress', { identityId: identity._id })
          .session(session)
          .exec();
        identity.uniqueHolders = uniqueHolders.length;

        await identity.save({ session });

        return {
          transactionHash: receipt.hash,
          tokenId,
        };
      } catch (error) {
        throw new InternalServerErrorException(
          `Failed to mint identity: ${error.message}`,
        );
      }
    });
  }

  /**
   * Record ownership in database
   */
  private async recordOwnership(
    identityId: string,
    tokenId: string,
    ownerAddress: string,
    transactionHash: string,
    blockNumber: number,
    quantity: number = 1,
    session?: any,
  ): Promise<void> {
    // Look up user by wallet address
    const user = await this.userModel
      .findOne({
        'walletAddresses.address': { $regex: new RegExp(`^${ownerAddress}$`, 'i') }
      })
      .exec();

    // For ERC721, create single ownership record
    // For ERC1155, we track the first mint (edition 1)
    const ownership = new this.ownershipModel({
      identityId: new Types.ObjectId(identityId),
      tokenId,
      ownerAddress: ownerAddress.toLowerCase(),
      ownerUserId: user ? user._id : undefined,
      transactionHash,
      blockNumber,
      mintedAt: new Date(),
      editionNumber: 1, // For now, we track edition 1
    });

    await ownership.save({ session });
  }

  /**
   * Update ownership on transfer
   */
  async updateOwnership(
    tokenId: string,
    newOwnerAddress: string,
    transactionHash: string,
    blockNumber: number,
  ): Promise<void> {
    const ownership = await this.ownershipModel
      .findOne({ tokenId })
      .exec();

    if (!ownership) {
      throw new NotFoundException('Ownership record not found');
    }

    // Look up user by wallet address
    const user = await this.userModel
      .findOne({
        'walletAddresses.address': { $regex: new RegExp(`^${newOwnerAddress}$`, 'i') }
      })
      .exec();

    // Update ownership
    ownership.previousOwner = ownership.ownerAddress;
    ownership.ownerAddress = newOwnerAddress.toLowerCase();
    ownership.ownerUserId = user ? user._id : undefined;
    ownership.transferredAt = new Date();

    await ownership.save();

    // Update unique holders count for the identity
    const identity = await this.identityModel.findById(ownership.identityId).exec();
    if (identity) {
      const uniqueHolders = await this.ownershipModel
        .distinct('ownerAddress', { identityId: identity._id })
        .exec();
      identity.uniqueHolders = uniqueHolders.length;
      await identity.save();
    }
  }

  /**
   * Get identity holders
   */
  async getHolders(id: string): Promise<{
    holders: any[];
    totalHolders: number;
  }> {
    const identity = await this.findOne(id);

    const ownerships = await this.ownershipModel
      .find({ identityId: identity._id })
      .populate('ownerUserId', 'name email avatarUrl')
      .sort({ mintedAt: -1 })
      .exec();

    const holders = ownerships.map((ownership) => ({
      address: ownership.ownerAddress,
      user: ownership.ownerUserId,
      tokenId: ownership.tokenId,
      editionNumber: ownership.editionNumber,
      mintedAt: ownership.mintedAt,
      transferredAt: ownership.transferredAt,
    }));

    return {
      holders,
      totalHolders: identity.uniqueHolders,
    };
  }

  /**
   * Get metadata for an identity from IPFS with caching
   */
  async getMetadata(id: string): Promise<any> {
    const cacheKey = `identity:metadata:${id}`;

    // Try to get from cache first
    const cached = await this.cacheService.get(cacheKey);
    if (cached) {
      return cached;
    }

    // Get identity
    const identity = await this.identityModel.findById(id).exec();
    if (!identity) {
      throw new NotFoundException('Identity not found');
    }

    if (!identity.ipfsHash) {
      return null;
    }

    try {
      // Fetch metadata from IPFS
      const metadata = await this.ipfsService.getJSON(identity.ipfsHash);

      // Cache the metadata for 1 hour
      await this.cacheService.set(cacheKey, metadata, 3600);

      return metadata;
    } catch (error) {
      // If IPFS is unavailable, return null and log error
      console.error(`Failed to fetch metadata for identity ${id}:`, error.message);
      return null;
    }
  }

  /**
   * Query ownership by address
   */
  async getOwnershipByAddress(
    address: string,
    page: number = 1,
    limit: number = 20,
  ): Promise<{
    ownerships: IdentityOwnership[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    const skip = (page - 1) * limit;
    const query = { ownerAddress: address.toLowerCase() };

    const [ownerships, total] = await Promise.all([
      this.ownershipModel
        .find(query)
        .populate('identityId', 'name description imageUrl')
        .sort({ mintedAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.ownershipModel.countDocuments(query),
    ]);

    return {
      ownerships,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Check if address owns identity (BLOCKCHAIN SOURCE OF TRUTH)
   * Uses blockchain as primary source, with database fallback for pending entities
   */
  async ownsIdentity(identityId: string, address: string): Promise<boolean> {
    if (!Types.ObjectId.isValid(identityId)) {
      return false;
    }

    try {
      // Get identity with blockchain ID
      const identity = await this.identityModel.findById(identityId).exec();
      if (!identity) {
        return false;
      }

      // If not yet created on blockchain, check database (pending state)
      if (!identity.blockchainIdentityId || identity.blockchainSyncStatus !== 'synced') {
        this.logger.warn(
          `Identity ${identityId} not synced to blockchain, using database fallback`
        );
        const ownership = await this.ownershipModel
          .findOne({
            identityId: new Types.ObjectId(identityId),
            ownerAddress: address.toLowerCase(),
          })
          .exec();
        return !!ownership;
      }

      // Query blockchain for ownership (SOURCE OF TRUTH)
      const contract = this.web3Service.getIdentityContract();
      const balance = await contract.balanceOfIdentity(
        address,
        identity.blockchainIdentityId
      );

      return balance > 0n;
    } catch (error) {
      this.logger.error(
        `Failed to check ownership on blockchain: ${error.message}`,
        error.stack
      );
      throw new InternalServerErrorException(
        'Failed to verify ownership on blockchain'
      );
    }
  }

  /**
   * Check if address owns identity with caching
   * Cache TTL: 60 seconds (balance changes are rare)
   */
  async ownsIdentityWithCache(
    identityId: string,
    address: string
  ): Promise<boolean> {
    const cacheKey = `ownership:${identityId}:${address.toLowerCase()}`;

    // Try cache first
    const cached = await this.cacheService.get<boolean>(cacheKey);
    if (cached !== undefined && cached !== null) {
      this.logger.debug(`Ownership cache hit for ${cacheKey}`);
      return cached;
    }

    // Query blockchain
    const owns = await this.ownsIdentity(identityId, address);

    // Cache result for 60 seconds
    await this.cacheService.set(cacheKey, owns, 60);

    return owns;
  }

  /**
   * Invalidate ownership cache for an identity
   * Call this when Transfer events are detected
   */
  async invalidateOwnershipCache(identityId: string): Promise<void> {
    // Get all cached keys for this identity
    const pattern = `ownership:${identityId}:*`;
    await this.cacheService.delPattern(pattern);
    this.logger.debug(`Invalidated ownership cache for identity ${identityId}`);
  }

  /**
   * Delete identity (soft delete by setting visibility to private)
   */
  async remove(id: string, userId: string): Promise<void> {
    const identity = await this.findOne(id, userId);

    // Check if user has permission to delete
    // For personal identities, check if user is the creator
    const isCreator = identity.creatorId?.toString() === userId;

    // For org identities, check if user is the owner
    let isOwner = false;
    if (identity.organizationId) {
      isOwner = await this.organizationsService.isMemberWithRole(
        identity.organizationId.toString(),
        userId,
        ['owner'],
      );
    }

    if (!isCreator && !isOwner) {
      throw new ForbiddenException(
        'Only the creator or organization owner can delete identities',
      );
    }

    // Soft delete by setting visibility to private
    identity.visibility = 'private';
    await identity.save();
  }

  /**
   * Helper: Get user's primary wallet address
   */
  private async getUserWalletAddress(userId: string): Promise<string | null> {
    const user = await this.userModel.findById(userId).exec();
    if (!user || !user.walletAddresses || user.walletAddresses.length === 0) {
      return null;
    }
    // Return primary wallet or first wallet
    const primaryWallet = user.walletAddresses.find(w => w.isPrimary);
    return primaryWallet?.address || user.walletAddresses[0].address;
  }

  /**
   * Claim identity with invitation token
   * This validates the invitation and initiates a blockchain claim transaction
   */
  async claimWithInvitation(
    identityId: string,
    invitationToken: string,
    userAddress: string,
    userId: string,
  ): Promise<{ transactionHash: string; tokenId: string; status: string }> {
    const identity = await this.findOne(identityId);

    // Check if identity is registered on blockchain
    if (!identity.blockchainIdentityId) {
      throw new BadRequestException('Identity not registered on blockchain yet');
    }

    // Check if identity is active
    if (!identity.isActive) {
      throw new BadRequestException('Identity is not active');
    }

    // Check if identity exists on blockchain
    if (identity.blockchainSyncStatus !== 'synced') {
      throw new BadRequestException(
        'Identity must be registered on blockchain before claiming. Current status: ' +
        identity.blockchainSyncStatus
      );
    }

    // Check supply limit
    if (identity.maxSupply && identity.supply >= identity.maxSupply) {
      throw new BadRequestException('Maximum supply reached');
    }

    // Call blockchain to claim identity
    // Note: Invitation validation already happened in InvitationsService
    try {
      this.logger.log(
        `Claiming identity ${identityId} with invitation for wallet ${userAddress}`,
      );

      const contract = this.web3Service.getIdentityContract();

      // Get price for transaction value
      const price = identity.price || '0';

      // Send transaction from backend wallet and immediately transfer to user
      const tx = await contract.claimIdentity(
        identity.blockchainIdentityId,
        ethers.ZeroHash, // Invitation validation done on backend
        { value: BigInt(price) }
      );

      this.logger.log(
        `Identity claim transaction sent: ${tx.hash}`,
      );

      // Wait for transaction to be mined
      const receipt = await tx.wait();

      this.logger.log(
        `Identity claim transaction confirmed: ${receipt.hash}`,
      );

      // Extract token ID from event logs
      const mintEvent = receipt.logs.find((log: any) => {
        try {
          const parsed = contract.interface.parseLog(log);
          return parsed?.name === 'IdentityClaimed';
        } catch {
          return false;
        }
      });

      let tokenId = '0';
      if (mintEvent) {
        const parsed = contract.interface.parseLog(mintEvent);
        tokenId = parsed?.args?.tokenId?.toString() || '0';
      }

      this.logger.log(
        `Identity claimed with tokenId: ${tokenId}, now transferring to user ${userAddress}`,
      );

      // Transfer NFT from backend wallet to user's wallet
      try {
        const signer = await this.web3Service.getSigner();
        const backendWalletAddress = await signer.getAddress();

        const transferTx = await contract.transferFrom(
          backendWalletAddress, // From backend wallet
          userAddress, // To user's wallet
          tokenId
        );

        this.logger.log(
          `Transfer transaction sent: ${transferTx.hash}`,
        );

        const transferReceipt = await transferTx.wait();

        this.logger.log(
          `Transfer confirmed: ${transferReceipt.hash}`,
        );
      } catch (transferError) {
        this.logger.error(
          `Failed to transfer NFT to user: ${transferError.message}`,
          transferError.stack
        );
        throw new InternalServerErrorException(
          `Identity claimed but transfer failed. Please contact support with token ID: ${tokenId}`
        );
      }

      // Record transaction in database
      await this.transactionsService.create({
        transactionHash: receipt.hash,
        type: 'identity_claim',
        status: 'confirmed',
        fromAddress: userAddress.toLowerCase(),
        toAddress: await contract.getAddress(),
        blockNumber: receipt.blockNumber,
        amount: price,
        gasUsed: receipt.gasUsed.toString(),
        gasPriceWei: receipt.gasPrice?.toString() || '0',
        timestamp: new Date().toISOString(),
        identityId: identityId,
        fromUserId: userId, // Link transaction to user
        metadata: {
          identityId: identityId,
          identityName: identity.name,
          blockchainIdentityId: identity.blockchainIdentityId,
          walletAddress: userAddress.toLowerCase(),
          price: price,
          isFree: price === '0',
          invitationUsed: true,
          invitationToken: invitationToken,
          tokenId: tokenId,
        },
      });

      // Record ownership in database
      await this.recordOwnership(
        identity._id.toString(),
        tokenId,
        userAddress,
        receipt.hash,
        receipt.blockNumber,
        1,
      );

      // Update identity stats
      identity.supply += 1;
      identity.totalClaims += 1;

      // Update unique holders count
      const uniqueHolders = await this.ownershipModel
        .distinct('ownerAddress', { identityId: identity._id })
        .exec();
      identity.uniqueHolders = uniqueHolders.length;

      await identity.save();

      // Create notification for the user
      await this.notificationsService.create({
        userId,
        type: 'success',
        title: 'Identity Claimed Successfully',
        message: `You have successfully claimed "${identity.name}" via invitation`,
        actionUrl: `/dashboard/collection`,
        relatedEntityType: 'identity',
        relatedEntityId: identity._id.toString(),
        metadata: {
          transactionHash: receipt.hash,
          tokenId: tokenId,
          identityName: identity.name,
        },
      });

      // Send email notification
      const user = await this.userModel.findById(userId).exec();
      if (user && user.email) {
        const populatedIdentity = await this.identityModel
          .findById(identityId)
          .populate('organizationId', 'name')
          .populate('creatorId', 'name')
          .exec();

        // Use organization name if available, otherwise use creator name
        let creatorOrOrgName = 'Eyekon Creator';
        if (populatedIdentity?.organizationId && (populatedIdentity.organizationId as any)?.name) {
          creatorOrOrgName = (populatedIdentity.organizationId as any).name;
        } else if (populatedIdentity?.creatorId && (populatedIdentity.creatorId as any)?.name) {
          creatorOrOrgName = (populatedIdentity.creatorId as any).name;
        }

        const emailSent = await this.emailService.sendIdentityClaimedEmail({
          to: user.email,
          userName: user.name,
          identityName: identity.name,
          identityImage: identity.imageUrl,
          identityDescription: identity.description,
          organizationName: creatorOrOrgName,
          transactionHash: receipt.hash,
        });

        if (emailSent) {
          this.logger.log(`Identity claimed email sent to ${user.email}`);
        } else {
          this.logger.warn(`Failed to send identity claimed email to ${user.email} - check Brevo configuration`);
        }
      }

      return {
        transactionHash: receipt.hash,
        tokenId,
        status: 'confirmed',
      };
    } catch (error) {
      this.logger.error(`Failed to claim identity with invitation: ${error.message}`, error.stack);
      throw new InternalServerErrorException(
        `Failed to claim identity: ${error.message}`,
      );
    }
  }

  /**
   * Find user by wallet address
   * Used by blockchain sync service to map wallet addresses to users
   * Includes caching for performance
   */
  async findUserByWalletAddress(walletAddress: string): Promise<UserDocument | null> {
    if (!walletAddress) {
      this.logger.warn('[findUserByWalletAddress] Called with empty wallet address');
      return null;
    }

    const normalizedAddress = walletAddress.toLowerCase();
    const cacheKey = `user:wallet:${normalizedAddress}`;
    this.logger.log(`[findUserByWalletAddress] Looking up user for wallet: ${normalizedAddress}`);

    // Try cache first
    const cachedUser = await this.cacheService.get<UserDocument>(cacheKey);
    if (cachedUser) {
      this.logger.log(`[findUserByWalletAddress] CACHE HIT: Found user ${cachedUser._id} for wallet ${normalizedAddress}`);
      return cachedUser;
    }

    // Query database - search in walletAddresses array
    this.logger.log(`[findUserByWalletAddress] CACHE MISS: Querying database for { 'walletAddresses.address': '${normalizedAddress}' }`);
    const user = await this.userModel
      .findOne({ 'walletAddresses.address': normalizedAddress })
      .exec();

    // Cache the result (even if null, to avoid repeated lookups)
    if (user) {
      await this.cacheService.set(cacheKey, user, this.USER_WALLET_CACHE_TTL);
      this.logger.log(`[findUserByWalletAddress] DB HIT: Found user ${user._id} (${user.email}) for wallet ${normalizedAddress}`);
    } else {
      // Cache null result with shorter TTL to avoid repeated failed lookups
      await this.cacheService.set(cacheKey, null, 300); // 5 minutes
      this.logger.warn(`[findUserByWalletAddress] DB MISS: No user found for wallet ${normalizedAddress}`);
    }

    return user;
  }

  /**
   * Invalidate user wallet cache
   * Call this when user's wallet address changes
   */
  async invalidateUserWalletCache(walletAddress: string): Promise<void> {
    const normalizedAddress = walletAddress.toLowerCase();
    const cacheKey = `user:wallet:${normalizedAddress}`;
    await this.cacheService.del(cacheKey);
    this.logger.debug(`Cache invalidated for wallet ${normalizedAddress}`);
  }

  /**
   * Claim identity (free or paid)
   * BLOCKCHAIN-FIRST: Directly calls smart contract to claim identity
   */
  async claim(
    identityId: string,
    walletAddress: string,
    invitationHash?: string,
    userId?: string,
  ): Promise<{
    transactionHash: string;
    status: 'pending';
    message: string;
  }> {
    if (!Types.ObjectId.isValid(identityId)) {
      throw new BadRequestException('Invalid identity ID');
    }

    const identity = await this.identityModel.findById(identityId).exec();

    if (!identity) {
      throw new NotFoundException('Identity not found');
    }

    // Check if identity is active
    if (!identity.isActive) {
      throw new BadRequestException('Identity is not active');
    }

    // Check if identity exists on blockchain
    if (!identity.blockchainIdentityId || identity.blockchainSyncStatus !== 'synced') {
      throw new BadRequestException(
        'Identity must be registered on blockchain before claiming. Current status: ' +
        identity.blockchainSyncStatus
      );
    }

    // Check supply limit
    if (identity.maxSupply && identity.supply >= identity.maxSupply) {
      throw new BadRequestException('Maximum supply reached');
    }

    try {
      this.logger.log(
        `Claiming identity ${identityId} for wallet ${walletAddress}`,
      );

      // Call blockchain to claim identity
      const contract = this.web3Service.getIdentityContract();

      // Convert invitation hash to bytes32 (or use zero hash if not provided)
      const invitationBytes32 = invitationHash || ethers.ZeroHash;

      // Get price for transaction value
      const price = identity.price || '0';

      const tx = await contract.claimIdentity(
        identity.blockchainIdentityId,
        invitationBytes32,
        { value: BigInt(price) }
      );

      this.logger.log(
        `Identity claim transaction sent: ${tx.hash}`,
      );

      // Record transaction in database
      await this.transactionsService.create({
        transactionHash: tx.hash,
        type: 'identity_claim',
        status: 'pending',
        fromAddress: walletAddress.toLowerCase(),
        toAddress: await contract.getAddress(),
        blockNumber: 0,
        amount: price,
        gasUsed: '0',
        gasPriceWei: '0',
        timestamp: new Date().toISOString(),
        identityId: identityId,
        fromUserId: userId, // Link transaction to user
        metadata: {
          identityId: identityId,
          identityName: identity.name,
          blockchainIdentityId: identity.blockchainIdentityId,
          walletAddress: walletAddress.toLowerCase(),
          price: price,
          isFree: price === '0',
          invitationUsed: !!invitationHash,
        },
      });

      // The blockchain sync service will listen for the IdentityClaimed event
      // and update the database with ownership information when confirmed

      // Send email notification if user is logged in
      if (userId) {
        const user = await this.userModel.findById(userId).exec();
        if (user && user.email) {
          // Populate organization and creator if needed
          const populatedIdentity = await this.identityModel
            .findById(identityId)
            .populate('organizationId', 'name')
            .populate('creatorId', 'name')
            .exec();

          // Use organization name if available, otherwise use creator name
          let creatorOrOrgName = 'Eyekon Creator';
          if (populatedIdentity?.organizationId && (populatedIdentity.organizationId as any)?.name) {
            creatorOrOrgName = (populatedIdentity.organizationId as any).name;
          } else if (populatedIdentity?.creatorId && (populatedIdentity.creatorId as any)?.name) {
            creatorOrOrgName = (populatedIdentity.creatorId as any).name;
          }

          await this.emailService.sendIdentityClaimedEmail({
            to: user.email,
            userName: user.name || 'User',
            identityName: identity.name,
            identityImage: identity.imageUrl,
            identityDescription: identity.description,
            organizationName: creatorOrOrgName,
            transactionHash: tx.hash,
          });
        }
      }

      return {
        transactionHash: tx.hash,
        status: 'pending',
        message:
          'Identity claim transaction submitted. Waiting for blockchain confirmation.',
      };
    } catch (error) {
      this.logger.error(
        `Failed to claim identity on blockchain: ${error.message}`,
        error.stack,
      );

      throw new BadRequestException(
        `Failed to claim identity on blockchain: ${error.message}`,
      );
    }
  }

  /**
   * Guest claim identity (purchase before signup)
   * Allows users to purchase identities without being logged in
   */
  async guestClaim(
    identityId: string,
    walletAddress: string,
    email?: string,
    invitationToken?: string,
  ): Promise<{
    transactionHash: string;
    status: 'pending';
    message: string;
  }> {
    if (!Types.ObjectId.isValid(identityId)) {
      throw new BadRequestException('Invalid identity ID');
    }

    const identity = await this.identityModel.findById(identityId).exec();

    if (!identity) {
      throw new NotFoundException('Identity not found');
    }

    // Check if identity is active
    if (!identity.isActive) {
      throw new BadRequestException('Identity is not active');
    }

    // Check if identity is invite-only and validate invitation
    if (identity.visibility === 'invite-only') {
      if (!invitationToken) {
        throw new BadRequestException('Invitation token required for invite-only identities');
      }

      // Validate invitation
      const validation = await this.invitationsService.validateInvitation(
        invitationToken,
        walletAddress,
      );

      if (!validation.isValid) {
        throw new BadRequestException(validation.reason);
      }
    }

    // Check if identity exists on blockchain
    if (!identity.blockchainIdentityId || identity.blockchainSyncStatus !== 'synced') {
      throw new BadRequestException(
        'Identity must be registered on blockchain before claiming. Current status: ' +
        identity.blockchainSyncStatus
      );
    }

    // Check supply limit
    if (identity.maxSupply && identity.supply >= identity.maxSupply) {
      throw new BadRequestException('Maximum supply reached');
    }

    try {
      this.logger.log(
        `Guest claiming identity ${identityId} for wallet ${walletAddress}`,
      );

      // Call blockchain to claim identity
      const contract = this.web3Service.getIdentityContract();

      // Convert invitation token to bytes32 if provided
      const invitationBytes32 = invitationToken
        ? ethers.keccak256(ethers.toUtf8Bytes(invitationToken))
        : ethers.ZeroHash;

      // Get price for transaction value
      const price = identity.price || '0';

      const tx = await contract.claimIdentity(
        identity.blockchainIdentityId,
        invitationBytes32,
        { value: BigInt(price) }
      );

      this.logger.log(
        `Guest identity claim transaction sent: ${tx.hash}`,
      );

      // Record transaction in database
      await this.transactionsService.create({
        transactionHash: tx.hash,
        type: 'identity_claim',
        status: 'pending',
        fromAddress: walletAddress.toLowerCase(),
        toAddress: await contract.getAddress(),
        blockNumber: 0,
        amount: price,
        gasUsed: '0',
        gasPriceWei: '0',
        timestamp: new Date().toISOString(),
        identityId: identityId,
        metadata: {
          identityId: identityId,
          identityName: identity.name,
          blockchainIdentityId: identity.blockchainIdentityId,
          walletAddress: walletAddress.toLowerCase(),
          price: price,
          isFree: price === '0',
          invitationUsed: !!invitationToken,
          isGuestPurchase: true,
          guestEmail: email,
        },
      });

      // Send email notification if email provided
      if (email) {
        // Populate organization and creator if needed
        const populatedIdentity = await this.identityModel
          .findById(identityId)
          .populate('organizationId', 'name')
          .populate('creatorId', 'name')
          .exec();

        // Use organization name if available, otherwise use creator name
        let creatorOrOrgName = 'Eyekon Creator';
        if (populatedIdentity?.organizationId && (populatedIdentity.organizationId as any)?.name) {
          creatorOrOrgName = (populatedIdentity.organizationId as any).name;
        } else if (populatedIdentity?.creatorId && (populatedIdentity.creatorId as any)?.name) {
          creatorOrOrgName = (populatedIdentity.creatorId as any).name;
        }

        await this.emailService.sendGuestPurchaseEmail({
          to: email,
          identityName: identity.name,
          identityImage: identity.imageUrl,
          organizationName: creatorOrOrgName,
          walletAddress,
          transactionHash: tx.hash,
        });
      }

      // Mark invitation as used if provided
      if (invitationToken) {
        try {
          // We don't have userId for guest, so we'll use a placeholder
          await this.invitationsService.claim(
            invitationToken,
            { userAddress: walletAddress },
            'guest-user',
          );
        } catch (error) {
          this.logger.warn(`Failed to mark invitation as used: ${error.message}`);
        }
      }

      return {
        transactionHash: tx.hash,
        status: 'pending',
        message:
          'Identity claim transaction submitted. Sign up with this wallet to access your identity!',
      };
    } catch (error) {
      this.logger.error(
        `Failed to guest claim identity on blockchain: ${error.message}`,
        error.stack,
      );

      throw new BadRequestException(
        `Failed to claim identity on blockchain: ${error.message}`,
      );
    }
  }

  /**
   * Record a claim that was submitted via user's wallet (MetaMask)
   * This method records the transaction and sends email notification
   */
  async recordClaim(
    identityId: string,
    walletAddress: string,
    transactionHash: string,
    userId: string,
    amount?: string,
  ): Promise<{
    success: boolean;
    message: string;
  }> {
    if (!Types.ObjectId.isValid(identityId)) {
      throw new BadRequestException('Invalid identity ID');
    }

    const identity = await this.identityModel.findById(identityId).exec();

    if (!identity) {
      throw new NotFoundException('Identity not found');
    }

    this.logger.log(
      `Recording claim for identity ${identityId}, wallet ${walletAddress}, tx ${transactionHash}`,
    );

    try {
      // Record transaction in database
      await this.transactionsService.create({
        transactionHash: transactionHash,
        type: 'identity_claim',
        status: 'pending', // Will be updated by transaction monitor
        fromAddress: walletAddress.toLowerCase(),
        toAddress: await this.web3Service.getIdentityContract().getAddress(),
        blockNumber: 0,
        amount: amount || identity.price || '0',
        gasUsed: '0',
        gasPriceWei: '0',
        timestamp: new Date().toISOString(),
        identityId: identityId,
        fromUserId: userId,
        metadata: {
          identityId: identityId,
          identityName: identity.name,
          blockchainIdentityId: identity.blockchainIdentityId,
          walletAddress: walletAddress.toLowerCase(),
          price: amount || identity.price || '0',
          isFree: (amount || identity.price || '0') === '0',
          recordedViaUserWallet: true,
        },
      });

      this.logger.log(`Transaction recorded for claim: ${transactionHash}`);

      // Send email notification
      const user = await this.userModel.findById(userId).exec();
      if (user && user.email) {
        // Populate organization and creator if needed
        const populatedIdentity = await this.identityModel
          .findById(identityId)
          .populate('organizationId', 'name')
          .populate('creatorId', 'name')
          .exec();

        // Use organization name if available, otherwise use creator name
        let creatorOrOrgName = 'Eyekon Creator';
        if (populatedIdentity?.organizationId && (populatedIdentity.organizationId as any)?.name) {
          creatorOrOrgName = (populatedIdentity.organizationId as any).name;
        } else if (populatedIdentity?.creatorId && (populatedIdentity.creatorId as any)?.name) {
          creatorOrOrgName = (populatedIdentity.creatorId as any).name;
        }

        const emailSent = await this.emailService.sendIdentityClaimedEmail({
          to: user.email,
          userName: user.name || 'User',
          identityName: identity.name,
          identityImage: identity.imageUrl,
          identityDescription: identity.description,
          organizationName: creatorOrOrgName,
          transactionHash: transactionHash,
        });

        if (emailSent) {
          this.logger.log(`Identity claimed email sent to ${user.email}`);
        } else {
          this.logger.warn(`Failed to send identity claimed email to ${user.email}`);
        }
      }

      return {
        success: true,
        message: 'Claim recorded successfully. Email notification sent.',
      };
    } catch (error) {
      this.logger.error(
        `Failed to record claim: ${error.message}`,
        error.stack,
      );

      throw new BadRequestException(
        `Failed to record claim: ${error.message}`,
      );
    }
  }
}
