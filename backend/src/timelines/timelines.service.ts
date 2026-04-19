import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Timeline, TimelineDocument } from './schemas/timeline.schema';
import { CreateTimelineDto } from './dto/create-timeline.dto';
import { UpdateTimelineDto } from './dto/update-timeline.dto';
import { AddChapterDto } from './dto/add-chapter.dto';
import { OrganizationsService } from '../organizations/organizations.service';
import { IdentitiesService } from '../identities/identities.service';
import { Web3Service } from '../web3/web3.service';
import { TransactionsService } from '../transactions/transactions.service';
import { EmailService } from '../email/email.service';
import { UsersService } from '../users/users.service';

@Injectable()
export class TimelinesService {
  private readonly logger = new Logger(TimelinesService.name);

  constructor(
    @InjectModel(Timeline.name)
    private timelineModel: Model<TimelineDocument>,
    private organizationsService: OrganizationsService,
    private identitiesService: IdentitiesService,
    private web3Service: Web3Service,
    private transactionsService: TransactionsService,
    private emailService: EmailService,
    private usersService: UsersService,
  ) {}

  /**
   * Create a new timeline
   * BLOCKCHAIN-FIRST: Automatically creates on blockchain if organization is registered
   */
  async create(
    createTimelineDto: CreateTimelineDto,
    userId: string,
  ): Promise<Timeline> {
    // Verify organization exists and user has permission
    const organization = await this.organizationsService.findOne(
      createTimelineDto.organizationId,
    );

    if (!organization) {
      throw new NotFoundException('Organization not found');
    }

    // Check if user is a member with admin or owner role
    const isMember = await this.organizationsService.isMemberWithRole(
      createTimelineDto.organizationId,
      userId,
      ['owner', 'admin'],
    );

    if (!isMember) {
      throw new ForbiddenException(
        'You do not have permission to create timelines for this organization',
      );
    }

    // BLOCKCHAIN-FIRST: Check if organization is registered on blockchain
    const hasBlockchainOrg = organization.blockchainOrgId ? true : false;

    const timeline = new this.timelineModel({
      ...createTimelineDto,
      organizationId: new Types.ObjectId(createTimelineDto.organizationId),
      totalHolders: 0,
      completionRate: 0,
      // Set blockchain status based on whether org is registered
      blockchainSyncStatus: hasBlockchainOrg ? 'pending' : 'not_created',
    });

    const savedTimeline = await timeline.save();
    this.logger.log(
      `Timeline ${savedTimeline._id} created in database. Blockchain status: ${savedTimeline.blockchainSyncStatus}`,
    );

    // BLOCKCHAIN-FIRST: Automatically create on blockchain if organization is registered
    if (hasBlockchainOrg) {
      try {
        this.logger.log(
          `Auto-creating timeline ${savedTimeline._id} on blockchain for organization ${organization.blockchainOrgId}`,
        );

        // Call Timeline smart contract
        const contract = this.web3Service.getTimelineContract();

        const receipt = await this.web3Service.sendTransaction(
          contract,
          'createTimeline',
          [
            organization.blockchainOrgId,
            savedTimeline.name,
            savedTimeline.description,
            savedTimeline.totalChapters,
            savedTimeline.holderDiscount || 0,
          ],
        );

        this.logger.log(
          `Timeline auto-creation transaction confirmed: ${receipt.hash}`,
        );

        // Extract blockchain timeline ID from event logs
        let blockchainTimelineId: string | undefined;
        try {
          const createEvent = receipt.logs.find((log: any) => {
            try {
              const parsed = contract.interface.parseLog(log);
              return parsed?.name === 'TimelineCreated';
            } catch {
              return false;
            }
          });
          if (createEvent) {
            const parsed = contract.interface.parseLog(createEvent);
            blockchainTimelineId = parsed?.args?.timelineId?.toString();
          }
        } catch (parseError) {
          this.logger.warn('Failed to extract blockchain timeline ID from event logs');
        }

        // Update timeline with blockchain info
        savedTimeline.blockchainTimelineId = blockchainTimelineId;
        savedTimeline.blockchainSyncStatus = 'synced';
        savedTimeline.blockchainCreatedAt = new Date();
        await savedTimeline.save();

        // Record transaction
        await this.transactionsService.create({
          type: 'timeline_creation',
          status: 'confirmed',
          transactionHash: receipt.hash,
          fromAddress: await this.web3Service.getSigner().then(s => s.address),
          toAddress: await contract.getAddress(),
          blockNumber: receipt.blockNumber,
          amount: '0',
          gasUsed: receipt.gasUsed.toString(),
          gasPriceWei: receipt.gasPrice?.toString() || '0',
          timestamp: new Date().toISOString(),
          organizationId: organization._id.toString(),
          metadata: {
            timelineId: savedTimeline._id.toString(),
            timelineName: savedTimeline.name,
            blockchainTimelineId,
            organizationName: organization.name,
            totalChapters: savedTimeline.totalChapters,
            holderDiscount: savedTimeline.holderDiscount || 0,
            description: savedTimeline.description,
            autoCreated: true,
          },
        });

        this.logger.log(
          `Timeline ${savedTimeline._id} created on blockchain with ID ${blockchainTimelineId}`,
        );
      } catch (error) {
        this.logger.error(
          `Failed to auto-create timeline on blockchain: ${error.message}`,
          error.stack,
        );

        // Update status to failed but don't throw - timeline is created in database
        savedTimeline.blockchainSyncStatus = 'failed';
        savedTimeline.blockchainSyncError = error.message;
        await savedTimeline.save();

        // Don't throw error - timeline is created but blockchain creation failed
        // User can retry creation later via the createOnBlockchain endpoint
        this.logger.warn(
          `Timeline ${savedTimeline._id} created but blockchain creation failed. User can retry later.`,
        );
      }
    } else {
      this.logger.log(
        `Timeline ${savedTimeline._id} created without blockchain registration (organization not on blockchain). ` +
          `User can register on blockchain after organization is registered.`,
      );
    }

    // Send email notification to the creator
    try {
      const user = await this.usersService.findOne(userId);
      if (user?.email) {
        // Send different emails based on blockchain status
        if (savedTimeline.blockchainSyncStatus === 'synced') {
          // Timeline is on blockchain - send published email
          await this.emailService.sendTimelinePublishedEmail({
            to: user.email,
            userName: user.name || 'Creator',
            timelineName: savedTimeline.name,
            timelineId: savedTimeline._id.toString(),
            blockchainTimelineId: savedTimeline.blockchainTimelineId,
          });
          this.logger.log(`Timeline published email sent to ${user.email}`);
        } else {
          // Timeline is in database only
          await this.emailService.sendTimelineCreatedEmail({
            to: user.email,
            userName: user.name || 'Creator',
            timelineName: savedTimeline.name,
            timelineDescription: savedTimeline.description || '',
            timelineId: savedTimeline._id.toString(),
            totalChapters: savedTimeline.totalChapters || 0,
          });
          this.logger.log(`Timeline created email sent to ${user.email}`);
        }
      }
    } catch (emailError) {
      // Log error but don't fail the operation
      this.logger.error(`Failed to send timeline email: ${emailError.message}`);
    }

    return savedTimeline;
  }

  /**
   * Create timeline on blockchain (DEPRECATED - use for retry only)
   * @deprecated Timelines are now automatically created on blockchain during creation.
   * This method now calls create() which handles blockchain creation automatically.
   */
  async createWithBlockchain(
    createTimelineDto: CreateTimelineDto,
    userId: string,
  ): Promise<{ timeline: TimelineDocument; requiresBlockchain: boolean }> {
    // Create timeline - blockchain creation is now handled automatically in create()
    const timeline = (await this.create(
      createTimelineDto,
      userId,
    )) as TimelineDocument;

    return {
      timeline,
      requiresBlockchain: timeline.blockchainSyncStatus !== 'synced',
    };
  }

  /**
   * Create timeline on blockchain (retry mechanism)
   * @deprecated Timelines are now automatically created on blockchain during creation.
   * This endpoint should only be used to retry failed blockchain creations.
   */
  async createOnBlockchain(
    timelineId: string,
    userId: string,
  ): Promise<{
    transactionHash: string;
    timeline: Timeline;
  }> {
    const timeline = await this.findOne(timelineId);

    // Check if already created on blockchain
    if (timeline.blockchainSyncStatus === 'synced') {
      throw new BadRequestException('Timeline is already created on blockchain');
    }

    // Check if creation is already pending
    if (timeline.blockchainSyncStatus === 'pending') {
      throw new BadRequestException(
        'Timeline blockchain creation is already pending',
      );
    }

    // Only allow retry for failed creations or not_created status
    if (
      timeline.blockchainSyncStatus !== 'failed' &&
      timeline.blockchainSyncStatus !== 'not_created'
    ) {
      throw new BadRequestException(
        `Cannot retry blockchain creation. Current status: ${timeline.blockchainSyncStatus}`,
      );
    }

    // Verify user has permission
    const isMember = await this.organizationsService.isMemberWithRole(
      timeline.organizationId.toString(),
      userId,
      ['owner', 'admin'],
    );

    if (!isMember) {
      throw new ForbiddenException(
        'You do not have permission to create this timeline on blockchain',
      );
    }

    // Get organization blockchain ID
    const organization = await this.organizationsService.findOne(
      timeline.organizationId.toString(),
    );

    if (!organization.blockchainOrgId) {
      throw new BadRequestException(
        'Organization must be registered on blockchain first',
      );
    }

    try {
      // Update status to pending
      timeline.blockchainSyncStatus = 'pending';
      timeline.blockchainSyncError = undefined;
      await timeline.save();

      this.logger.log(
        `Retrying timeline ${timelineId} blockchain creation for organization ${organization.blockchainOrgId}`,
      );

      // Call Timeline smart contract
      const contract = this.web3Service.getTimelineContract();

      const receipt = await this.web3Service.sendTransaction(
        contract,
        'createTimeline',
        [
          organization.blockchainOrgId,
          timeline.name,
          timeline.description,
          timeline.totalChapters,
          timeline.holderDiscount || 0,
        ],
      );

      // Extract blockchain timeline ID from event logs
      let blockchainTimelineId: string | undefined;
      try {
        const createEvent = receipt.logs.find((log: any) => {
          try {
            const parsed = contract.interface.parseLog(log);
            return parsed?.name === 'TimelineCreated';
          } catch {
            return false;
          }
        });
        if (createEvent) {
          const parsed = contract.interface.parseLog(createEvent);
          blockchainTimelineId = parsed?.args?.timelineId?.toString();
        }
      } catch (parseError) {
        this.logger.warn('Failed to extract blockchain timeline ID from event logs');
      }

      // Update timeline with blockchain info
      timeline.blockchainTimelineId = blockchainTimelineId;
      timeline.blockchainSyncStatus = 'synced';
      timeline.blockchainCreatedAt = new Date();
      await timeline.save();

      // Record transaction
      await this.transactionsService.create({
        type: 'timeline_creation',
        status: 'confirmed',
        transactionHash: receipt.hash,
        fromAddress: await this.web3Service.getSigner().then(s => s.address),
        toAddress: await contract.getAddress(),
        blockNumber: receipt.blockNumber,
        amount: '0',
        gasUsed: receipt.gasUsed.toString(),
        gasPriceWei: receipt.gasPrice?.toString() || '0',
        timestamp: new Date().toISOString(),
        organizationId: organization._id.toString(),
        metadata: {
          timelineId: timeline._id.toString(),
          timelineName: timeline.name,
          blockchainTimelineId,
          organizationName: organization.name,
          totalChapters: timeline.totalChapters,
          holderDiscount: timeline.holderDiscount || 0,
          description: timeline.description,
          retryAttempt: true,
        },
      });

      // Send email notification that timeline is now on blockchain
      try {
        const user = await this.usersService.findOne(userId);
        if (user?.email) {
          await this.emailService.sendTimelinePublishedEmail({
            to: user.email,
            userName: user.name || 'Creator',
            timelineName: timeline.name,
            timelineId: timeline._id.toString(),
            blockchainTimelineId,
          });
          this.logger.log(`Timeline published email sent to ${user.email}`);
        }
      } catch (emailError) {
        // Log error but don't fail the operation
        this.logger.error(
          `Failed to send timeline published email: ${emailError.message}`,
        );
      }

      return {
        transactionHash: receipt.hash,
        timeline,
      };
    } catch (error) {
      this.logger.error(
        `Failed to retry timeline blockchain creation: ${error.message}`,
        error.stack,
      );

      // Update timeline with failed status
      timeline.blockchainSyncStatus = 'failed';
      timeline.blockchainSyncError = error.message;
      await timeline.save();

      throw new BadRequestException(
        `Failed to create timeline on blockchain: ${error.message}`,
      );
    }
  }

  /**
   * Add chapter to timeline on blockchain
   */
  async addChapterOnBlockchain(
    timelineId: string,
    addChapterDto: AddChapterDto,
    userId: string,
  ): Promise<{
    transactionHash: string;
    message: string;
  }> {
    const timeline = await this.findOne(timelineId);

    // Check if user has permission
    const isMember = await this.organizationsService.isMemberWithRole(
      timeline.organizationId.toString(),
      userId,
      ['owner', 'admin'],
    );

    if (!isMember) {
      throw new ForbiddenException(
        'You do not have permission to add chapters to this timeline',
      );
    }

    // Verify timeline is on blockchain
    if (!timeline.blockchainTimelineId) {
      throw new BadRequestException(
        'Timeline must be created on blockchain first',
      );
    }

    // Get identity blockchain ID
    const identity = await this.identitiesService.findOne(
      addChapterDto.identityId,
      userId,
    );

    if (!identity.blockchainIdentityId) {
      throw new BadRequestException(
        'Identity must be created on blockchain first',
      );
    }

    try {
      // Call Timeline smart contract
      const contract = this.web3Service.getTimelineContract();
      
      const receipt = await this.web3Service.sendTransaction(
        contract,
        'addChapter',
        [
          timeline.blockchainTimelineId,
          addChapterDto.chapterNumber,
          identity.blockchainIdentityId,
          addChapterDto.requiresPrevious !== false,
        ],
      );

      // Record transaction
      await this.transactionsService.create({
        type: 'chapter_addition',
        status: 'confirmed',
        transactionHash: receipt.hash,
        fromAddress: await this.web3Service.getSigner().then(s => s.address),
        toAddress: await contract.getAddress(),
        blockNumber: receipt.blockNumber,
        amount: '0',
        gasUsed: receipt.gasUsed.toString(),
        gasPriceWei: receipt.gasPrice?.toString() || '0',
        timestamp: new Date().toISOString(),
        organizationId: timeline.organizationId.toString(),
        metadata: {
          timelineId: timeline._id.toString(),
          timelineName: timeline.name,
          blockchainTimelineId: timeline.blockchainTimelineId,
          chapterNumber: addChapterDto.chapterNumber,
          identityId: addChapterDto.identityId,
          identityName: identity.name,
          blockchainIdentityId: identity.blockchainIdentityId,
          requiresPrevious: addChapterDto.requiresPrevious !== false,
        },
      });

      return {
        transactionHash: receipt.hash,
        message: 'Chapter added successfully on blockchain',
      };
    } catch (error) {
      throw error;
    }
  }

  /**
   * Update timeline on blockchain
   */
  async updateOnBlockchain(
    timelineId: string,
    updateTimelineDto: UpdateTimelineDto,
    userId: string,
  ): Promise<{
    transactionHash: string;
    timeline: Timeline;
  }> {
    const timeline = await this.findOne(timelineId);

    // Check if user has permission
    const isMember = await this.organizationsService.isMemberWithRole(
      timeline.organizationId.toString(),
      userId,
      ['owner', 'admin'],
    );

    if (!isMember) {
      throw new ForbiddenException(
        'You do not have permission to update this timeline',
      );
    }

    // Verify timeline is on blockchain
    if (!timeline.blockchainTimelineId) {
      throw new BadRequestException(
        'Timeline must be created on blockchain first',
      );
    }

    try {
      // Call Timeline smart contract
      const contract = this.web3Service.getTimelineContract();
      
      const receipt = await this.web3Service.sendTransaction(
        contract,
        'updateTimeline',
        [
          timeline.blockchainTimelineId,
          updateTimelineDto.name || timeline.name,
          updateTimelineDto.description || timeline.description,
          updateTimelineDto.holderDiscount !== undefined 
            ? updateTimelineDto.holderDiscount 
            : timeline.holderDiscount || 0,
          true, // isActive - always true for now
        ],
      );

      // Update local database (will be overwritten by blockchain event)
      Object.assign(timeline, updateTimelineDto);
      await timeline.save();

      // Record transaction
      await this.transactionsService.create({
        type: 'timeline_update',
        status: 'confirmed',
        transactionHash: receipt.hash,
        fromAddress: await this.web3Service.getSigner().then(s => s.address),
        toAddress: await contract.getAddress(),
        blockNumber: receipt.blockNumber,
        amount: '0',
        gasUsed: receipt.gasUsed.toString(),
        gasPriceWei: receipt.gasPrice?.toString() || '0',
        timestamp: new Date().toISOString(),
        organizationId: timeline.organizationId.toString(),
        metadata: {
          timelineId: timeline._id.toString(),
          timelineName: updateTimelineDto.name || timeline.name,
          blockchainTimelineId: timeline.blockchainTimelineId,
          updatedFields: Object.keys(updateTimelineDto),
          previousName: timeline.name,
          newName: updateTimelineDto.name,
          previousDescription: timeline.description,
          newDescription: updateTimelineDto.description,
          previousHolderDiscount: timeline.holderDiscount,
          newHolderDiscount: updateTimelineDto.holderDiscount,
        },
      });

      return {
        transactionHash: receipt.hash,
        timeline,
      };
    } catch (error) {
      throw error;
    }
  }

  /**
   * Get blockchain status for a timeline
   */
  async getBlockchainStatus(timelineId: string): Promise<{
    isOnBlockchain: boolean;
    blockchainTimelineId?: string;
    syncStatus: string;
    syncError?: string;
    canCreateOnBlockchain: boolean;
    canAddChapters: boolean;
  }> {
    const timeline = await this.findOne(timelineId);

    const isOnBlockchain = !!timeline.blockchainTimelineId;
    const canCreateOnBlockchain = 
      !isOnBlockchain && 
      timeline.blockchainSyncStatus !== 'pending';
    const canAddChapters = isOnBlockchain;

    return {
      isOnBlockchain,
      blockchainTimelineId: timeline.blockchainTimelineId,
      syncStatus: timeline.blockchainSyncStatus,
      syncError: timeline.blockchainSyncError,
      canCreateOnBlockchain,
      canAddChapters,
    };
  }

  /**
   * Find all timelines with filtering
   * Only returns timelines from organizations the user is a member of
   */
  async findAll(
    organizationId?: string,
    page: number = 1,
    limit: number = 20,
    userId?: string,
  ): Promise<{
    timelines: Timeline[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    const skip = (page - 1) * limit;
    const query: any = {};

    // If user is authenticated, only show timelines from their organizations
    if (userId) {
      // Get all organizations the user is a member of
      const userOrganizations = await this.organizationsService.findByUser(userId);
      const orgIds = userOrganizations.map(org => org._id);

      if (orgIds.length === 0) {
        // User is not a member of any organization
        return {
          timelines: [],
          total: 0,
          page,
          totalPages: 0,
        };
      }

      // Filter timelines to only those from user's organizations
      query.organizationId = { $in: orgIds };
    }

    // If specific organizationId is provided, further filter
    if (organizationId) {
      if (!Types.ObjectId.isValid(organizationId)) {
        throw new BadRequestException('Invalid organization ID');
      }
      
      const orgObjectId = new Types.ObjectId(organizationId);
      
      // If userId is provided, verify user is member of this organization
      if (userId) {
        const isMember = await this.organizationsService.isMember(
          organizationId,
          userId,
        );
        
        if (!isMember) {
          throw new ForbiddenException(
            'You do not have access to timelines from this organization',
          );
        }
      }
      
      query.organizationId = orgObjectId;
    }

    const [timelines, total] = await Promise.all([
      this.timelineModel
        .find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('organizationId', 'name logoUrl')
        .exec(),
      this.timelineModel.countDocuments(query),
    ]);

    return {
      timelines,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Find all public timelines (for explore page)
   * Returns only timelines marked as public
   */
  async findAllPublic(
    organizationId?: string,
    page: number = 1,
    limit: number = 20,
  ): Promise<{
    timelines: Timeline[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    const skip = (page - 1) * limit;
    const query: any = { isPublic: true };

    if (organizationId) {
      if (!Types.ObjectId.isValid(organizationId)) {
        throw new BadRequestException('Invalid organization ID');
      }
      query.organizationId = new Types.ObjectId(organizationId);
    }

    const [timelines, total] = await Promise.all([
      this.timelineModel
        .find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('organizationId', 'name logoUrl')
        .exec(),
      this.timelineModel.countDocuments(query),
    ]);

    return {
      timelines,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Find timeline by ID
   */
  async findOne(id: string): Promise<TimelineDocument> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid timeline ID');
    }

    const timeline = await this.timelineModel
      .findById(id)
      .populate('organizationId', 'name logoUrl')
      .exec();

    if (!timeline) {
      throw new NotFoundException('Timeline not found');
    }

    return timeline;
  }

  /**
   * Find timeline with chapters
   */
  async findOneWithChapters(id: string): Promise<{
    timeline: Timeline;
    chapters: any[];
    stats: {
      totalChapters: number;
      totalHolders: number;
      completionRate: number;
    };
  }> {
    const timeline = await this.findOne(id);

    // Get all identities associated with this timeline - filter by timelineId at database level
    const { identities } = await this.identitiesService.findAll(
      undefined,                      // organizationId
      'evolution',                    // type
      undefined,                      // visibility
      1,                              // page
      100,                            // limit
      undefined,                      // userId
      false,                          // includeMetadata
      timeline._id.toString(),        // timelineId - filter at database level
    );

    const chapters = identities
      .sort((a: any, b: any) => a.chapterNumber - b.chapterNumber)
      .map((identity: any) => ({
        chapterNumber: identity.chapterNumber,
        identity: {
          _id: identity._id,
          name: identity.name,
          description: identity.description,
          imageUrl: identity.imageUrl,
          supply: identity.supply,
          maxSupply: identity.maxSupply,
          price: identity.price,
          uniqueHolders: identity.uniqueHolders,
        },
        requiresPrevious: identity.requiresPreviousChapter,
      }));

    return {
      timeline,
      chapters,
      stats: {
        totalChapters: chapters.length,
        totalHolders: timeline.totalHolders,
        completionRate: timeline.completionRate,
      },
    };
  }

  /**
   * Update timeline
   */
  async update(
    id: string,
    updateTimelineDto: UpdateTimelineDto,
    userId: string,
  ): Promise<TimelineDocument> {
    const timeline = await this.findOne(id);

    // Check if user has permission to update
    const isMember = await this.organizationsService.isMemberWithRole(
      timeline.organizationId.toString(),
      userId,
      ['owner', 'admin'],
    );

    if (!isMember) {
      throw new ForbiddenException(
        'You do not have permission to update this timeline',
      );
    }

    Object.assign(timeline, updateTimelineDto);
    return timeline.save();
  }

  /**
   * Add chapter to timeline
   */
  async addChapter(
    timelineId: string,
    addChapterDto: AddChapterDto,
    userId: string,
  ): Promise<any> {
    const timeline = await this.findOne(timelineId);

    // Check if user has permission
    const isMember = await this.organizationsService.isMemberWithRole(
      timeline.organizationId.toString(),
      userId,
      ['owner', 'admin'],
    );

    if (!isMember) {
      throw new ForbiddenException(
        'You do not have permission to add chapters to this timeline',
      );
    }

    // Validate chapter number
    if (
      addChapterDto.chapterNumber < 1 ||
      addChapterDto.chapterNumber > timeline.totalChapters
    ) {
      throw new BadRequestException(
        `Chapter number must be between 1 and ${timeline.totalChapters}`,
      );
    }

    // Get the identity and update it to be part of this timeline
    const identity = await this.identitiesService.findOne(
      addChapterDto.identityId,
      userId,
    );

    if (identity.type !== 'evolution') {
      throw new BadRequestException(
        'Only evolution identities can be added to timelines',
      );
    }

    // Update identity to associate with timeline
    await this.identitiesService.update(
      addChapterDto.identityId,
      {
        timelineId: timelineId,
        chapterNumber: addChapterDto.chapterNumber,
        requiresPreviousChapter: addChapterDto.requiresPrevious !== false,
      },
      userId,
    );

    // If requires previous chapter, set the required previous identity
    if (
      addChapterDto.requiresPrevious !== false &&
      addChapterDto.chapterNumber > 1
    ) {
      // Find previous chapter - filter by timelineId at database level
      const { identities } = await this.identitiesService.findAll(
        undefined,      // organizationId
        'evolution',    // type
        undefined,      // visibility
        1,              // page
        100,            // limit
        undefined,      // userId
        false,          // includeMetadata
        timelineId,     // timelineId - filter at database level
      );

      const previousChapter = identities.find(
        (i: any) => i.chapterNumber === addChapterDto.chapterNumber - 1,
      );

      if (previousChapter) {
        await this.identitiesService.update(
          addChapterDto.identityId,
          {
            requiredPreviousIdentityId: previousChapter._id.toString(),
          },
          userId,
        );
      }
    }

    // BLOCKCHAIN-FIRST: Automatically add chapter to blockchain if both timeline and identity are on blockchain
    let blockchainResult: { transactionHash?: string; addedToBlockchain: boolean } = {
      addedToBlockchain: false,
    };

    if (timeline.blockchainTimelineId && identity.blockchainIdentityId) {
      try {
        this.logger.log(
          `Auto-adding chapter ${addChapterDto.chapterNumber} to timeline ${timelineId} on blockchain`,
        );

        // Call Timeline smart contract
        const contract = this.web3Service.getTimelineContract();

        const receipt = await this.web3Service.sendTransaction(
          contract,
          'addChapter',
          [
            timeline.blockchainTimelineId,
            addChapterDto.chapterNumber,
            identity.blockchainIdentityId,
            addChapterDto.requiresPrevious !== false,
          ],
        );

        // Record transaction
        await this.transactionsService.create({
          type: 'chapter_addition',
          status: 'confirmed',
          transactionHash: receipt.hash,
          fromAddress: await this.web3Service.getSigner().then(s => s.address),
          toAddress: await contract.getAddress(),
          blockNumber: receipt.blockNumber,
          amount: '0',
          gasUsed: receipt.gasUsed.toString(),
          gasPriceWei: receipt.gasPrice?.toString() || '0',
          timestamp: new Date().toISOString(),
          organizationId: timeline.organizationId.toString(),
          metadata: {
            timelineId: timeline._id.toString(),
            timelineName: timeline.name,
            blockchainTimelineId: timeline.blockchainTimelineId,
            chapterNumber: addChapterDto.chapterNumber,
            identityId: addChapterDto.identityId,
            identityName: identity.name,
            blockchainIdentityId: identity.blockchainIdentityId,
            requiresPrevious: addChapterDto.requiresPrevious !== false,
            autoAdded: true,
          },
        });

        blockchainResult = {
          transactionHash: receipt.hash,
          addedToBlockchain: true,
        };

        this.logger.log(
          `Chapter ${addChapterDto.chapterNumber} added to timeline ${timelineId} on blockchain`,
        );
      } catch (blockchainError) {
        this.logger.error(
          `Failed to auto-add chapter to blockchain: ${blockchainError.message}`,
          blockchainError.stack,
        );
        // Don't throw - chapter is added in database, blockchain addition can be retried
        this.logger.warn(
          `Chapter ${addChapterDto.chapterNumber} added to database but blockchain addition failed. User can retry later.`,
        );
      }
    } else {
      this.logger.log(
        `Chapter ${addChapterDto.chapterNumber} added to database only. ` +
          `Timeline on blockchain: ${!!timeline.blockchainTimelineId}, ` +
          `Identity on blockchain: ${!!identity.blockchainIdentityId}`,
      );
    }

    // Send email notification about chapter addition
    try {
      const user = await this.usersService.findOne(userId);
      if (user?.email) {
        await this.emailService.sendChapterAddedEmail({
          to: user.email,
          userName: user.name || 'Creator',
          timelineName: timeline.name,
          timelineId: timelineId,
          chapterName: identity.name,
          chapterNumber: addChapterDto.chapterNumber,
          chapterImage: identity.imageUrl,
        });
        this.logger.log(`Chapter added email sent to ${user.email}`);
      }
    } catch (emailError) {
      // Log error but don't fail the operation
      this.logger.error(`Failed to send chapter added email: ${emailError.message}`);
    }

    return {
      message: blockchainResult.addedToBlockchain
        ? 'Chapter added successfully on database and blockchain'
        : 'Chapter added successfully to database',
      chapterNumber: addChapterDto.chapterNumber,
      identityId: addChapterDto.identityId,
      ...blockchainResult,
    };
  }

  /**
   * Get user progress in timeline
   */
  async getUserProgress(
    timelineId: string,
    userAddress: string,
  ): Promise<{
    completedChapters: number[];
    nextChapter: number | null;
    eligibleForDiscount: boolean;
    discountPercentage: number;
  }> {
    const timeline = await this.findOne(timelineId);
    const { chapters } = await this.findOneWithChapters(timelineId);

    const completedChapters: number[] = [];

    // Check which chapters the user owns
    for (const chapter of chapters) {
      const owns = await this.identitiesService.ownsIdentity(
        chapter.identity._id.toString(),
        userAddress,
      );

      if (owns) {
        completedChapters.push(chapter.chapterNumber);
      }
    }

    // Sort completed chapters
    completedChapters.sort((a, b) => a - b);

    // Determine next chapter
    let nextChapter: number | null = null;
    if (completedChapters.length === 0) {
      nextChapter = 1;
    } else if (completedChapters.length < timeline.totalChapters) {
      // Find the first missing chapter
      for (let i = 1; i <= timeline.totalChapters; i++) {
        if (!completedChapters.includes(i)) {
          nextChapter = i;
          break;
        }
      }
    }

    // Check if eligible for discount
    const eligibleForDiscount =
      nextChapter !== null &&
      nextChapter > 1 &&
      completedChapters.includes(nextChapter - 1);

    return {
      completedChapters,
      nextChapter,
      eligibleForDiscount,
      discountPercentage: eligibleForDiscount
        ? timeline.holderDiscount || 0
        : 0,
    };
  }

  /**
   * Calculate holder discount for a user
   */
  async calculateHolderDiscount(
    timelineId: string,
    chapterNumber: number,
    userAddress: string,
  ): Promise<number> {
    if (chapterNumber === 1) {
      return 0; // No discount for first chapter
    }

    const timeline = await this.findOne(timelineId);

    if (!timeline.holderDiscount) {
      return 0;
    }

    // Check if user owns previous chapter - filter by timelineId at database level
    const { identities } = await this.identitiesService.findAll(
      undefined,      // organizationId
      'evolution',    // type
      undefined,      // visibility
      1,              // page
      100,            // limit
      undefined,      // userId
      false,          // includeMetadata
      timelineId,     // timelineId - filter at database level
    );

    const previousChapter = identities.find(
      (i: any) => i.chapterNumber === chapterNumber - 1,
    );

    if (!previousChapter) {
      return 0;
    }

    const ownsPrevious = await this.identitiesService.ownsIdentity(
      previousChapter._id.toString(),
      userAddress,
    );

    return ownsPrevious ? timeline.holderDiscount : 0;
  }

  /**
   * Delete timeline
   */
  async remove(id: string, userId: string): Promise<void> {
    const timeline = await this.findOne(id);

    // Check if user has permission to delete
    const isMember = await this.organizationsService.isMemberWithRole(
      timeline.organizationId.toString(),
      userId,
      ['owner'],
    );

    if (!isMember) {
      throw new ForbiddenException(
        'Only organization owners can delete timelines',
      );
    }

    await this.timelineModel.findByIdAndDelete(id).exec();
  }

  /**
   * Check if user is a timeline holder (owns any chapter)
   */
  async isTimelineHolder(
    timelineId: string,
    userAddress: string,
  ): Promise<boolean> {
    const { chapters } = await this.findOneWithChapters(timelineId);

    // Check if user owns any chapter
    for (const chapter of chapters) {
      const owns = await this.identitiesService.ownsIdentity(
        chapter.identity._id.toString(),
        userAddress,
      );

      if (owns) {
        return true;
      }
    }

    return false;
  }
}
