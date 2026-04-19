import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  ExclusiveContent,
  ExclusiveContentDocument,
} from './schemas/exclusive-content.schema';
import { CreateExclusiveContentDto } from './dto/create-exclusive-content.dto';
import { UpdateExclusiveContentDto } from './dto/update-exclusive-content.dto';
import { CloudinaryService } from '../cloudinary/cloudinary.service';
import { OrganizationsService } from '../organizations/organizations.service';
import { IdentitiesService } from '../identities/identities.service';
import { TimelinesService } from '../timelines/timelines.service';
import { User, UserDocument } from '../auth/schemas/user.schema';

@Injectable()
export class ExclusiveContentService {
  constructor(
    @InjectModel(ExclusiveContent.name)
    private contentModel: Model<ExclusiveContentDocument>,
    @InjectModel(User.name)
    private userModel: Model<UserDocument>,
    private cloudinaryService: CloudinaryService,
    private organizationsService: OrganizationsService,
    private identitiesService: IdentitiesService,
    private timelinesService: TimelinesService,
  ) {}

  /**
   * Create exclusive content
   */
  async create(
    createContentDto: CreateExclusiveContentDto,
    userId: string,
    file?: Express.Multer.File,
  ): Promise<ExclusiveContent> {
    // Verify organization exists and user has permission
    const organization = await this.organizationsService.findOne(
      createContentDto.organizationId,
    );

    if (!organization) {
      throw new NotFoundException('Organization not found');
    }

    // Check if user is a member with admin or owner role
    const isMember = await this.organizationsService.isMemberWithRole(
      createContentDto.organizationId,
      userId,
      ['owner', 'admin'],
    );

    if (!isMember) {
      throw new ForbiddenException(
        'You do not have permission to create content for this organization',
      );
    }

    // Validate access type requirements
    if (createContentDto.accessType === 'timeline') {
      if (!createContentDto.requiredTimelineId) {
        throw new BadRequestException(
          'Timeline access type requires requiredTimelineId',
        );
      }

      // Verify timeline exists
      await this.timelinesService.findOne(createContentDto.requiredTimelineId);
    } else if (createContentDto.accessType === 'edition') {
      if (
        !createContentDto.requiredIdentityId ||
        createContentDto.requiredEdition === undefined
      ) {
        throw new BadRequestException(
          'Edition access type requires requiredIdentityId and requiredEdition',
        );
      }

      // Verify identity exists
      await this.identitiesService.findOne(
        createContentDto.requiredIdentityId,
        userId,
      );
    }

    // Handle file upload if provided
    let contentUrl = createContentDto.contentUrl;
    if (file) {
      contentUrl = await this.cloudinaryService.uploadFile(file);
    }

    // Create content
    const content = new this.contentModel({
      ...createContentDto,
      contentUrl,
      organizationId: new Types.ObjectId(createContentDto.organizationId),
      requiredIdentityId: createContentDto.requiredIdentityId
        ? new Types.ObjectId(createContentDto.requiredIdentityId)
        : undefined,
      requiredTimelineId: createContentDto.requiredTimelineId
        ? new Types.ObjectId(createContentDto.requiredTimelineId)
        : undefined,
      createdBy: new Types.ObjectId(userId),
    });

    return content.save();
  }

  /**
   * Find all content with filters
   */
  async findAll(filters: {
    identityId?: string;
    timelineId?: string;
    organizationId?: string;
    page?: number;
    limit?: number;
  }): Promise<{
    content: ExclusiveContent[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    const { identityId, timelineId, organizationId, page = 1, limit = 20 } = filters;
    const skip = (page - 1) * limit;
    const query: any = {};

    if (identityId) {
      if (!Types.ObjectId.isValid(identityId)) {
        throw new BadRequestException('Invalid identity ID');
      }
      query.requiredIdentityId = new Types.ObjectId(identityId);
    }

    if (timelineId) {
      if (!Types.ObjectId.isValid(timelineId)) {
        throw new BadRequestException('Invalid timeline ID');
      }
      query.requiredTimelineId = new Types.ObjectId(timelineId);
    }

    if (organizationId) {
      if (!Types.ObjectId.isValid(organizationId)) {
        throw new BadRequestException('Invalid organization ID');
      }
      query.organizationId = new Types.ObjectId(organizationId);
    }

    const [content, total] = await Promise.all([
      this.contentModel
        .find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('organizationId', 'name logoUrl')
        .populate('requiredIdentityId', 'name imageUrl')
        .populate('requiredTimelineId', 'name')
        .exec(),
      this.contentModel.countDocuments(query),
    ]);

    return {
      content,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Find content by ID
   */
  async findOne(id: string): Promise<ExclusiveContentDocument> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid content ID');
    }

    const content = await this.contentModel
      .findById(id)
      .populate('organizationId', 'name logoUrl')
      .populate('requiredIdentityId', 'name imageUrl')
      .populate('requiredTimelineId', 'name')
      .exec();

    if (!content) {
      throw new NotFoundException('Content not found');
    }

    return content;
  }

  /**
   * Update content
   */
  async update(
    id: string,
    updateContentDto: UpdateExclusiveContentDto,
    userId: string,
    file?: Express.Multer.File,
  ): Promise<ExclusiveContent> {
    const content = await this.findOne(id);

    // Check if user has permission to update
    const isMember = await this.organizationsService.isMemberWithRole(
      content.organizationId.toString(),
      userId,
      ['owner', 'admin'],
    );

    if (!isMember) {
      throw new ForbiddenException(
        'You do not have permission to update this content',
      );
    }

    // Handle file upload if provided
    if (file) {
      updateContentDto.contentUrl = await this.cloudinaryService.uploadFile(file);
    }

    // Update content
    Object.assign(content, updateContentDto);

    if (updateContentDto.requiredIdentityId) {
      content.requiredIdentityId = new Types.ObjectId(
        updateContentDto.requiredIdentityId,
      );
    }

    if (updateContentDto.requiredTimelineId) {
      content.requiredTimelineId = new Types.ObjectId(
        updateContentDto.requiredTimelineId,
      );
    }

    return content.save();
  }

  /**
   * Delete content
   */
  async remove(id: string, userId: string): Promise<void> {
    const content = await this.findOne(id);

    // Check if user has permission to delete
    const isMember = await this.organizationsService.isMemberWithRole(
      content.organizationId.toString(),
      userId,
      ['owner', 'admin'],
    );

    if (!isMember) {
      throw new ForbiddenException(
        'You do not have permission to delete this content',
      );
    }

    await this.contentModel.findByIdAndDelete(id).exec();
  }

  /**
   * Verify user has access to content
   */
  async verifyAccess(
    contentId: string,
    userAddress: string,
  ): Promise<{ hasAccess: boolean; reason?: string }> {
    const content = await this.findOne(contentId);

    if (content.accessType === 'timeline') {
      // Check if user owns any identity in the timeline
      const timelineId = content.requiredTimelineId!.toString();
      const hasAccess = await this.timelinesService.isTimelineHolder(
        timelineId,
        userAddress,
      );

      if (!hasAccess) {
        return {
          hasAccess: false,
          reason: 'You must own an identity from this timeline to access this content',
        };
      }
    } else if (content.accessType === 'edition') {
      // Check if user owns the specific edition
      const identityId = content.requiredIdentityId!.toString();
      const ownsIdentity = await this.identitiesService.ownsIdentity(
        identityId,
        userAddress,
      );

      if (!ownsIdentity) {
        return {
          hasAccess: false,
          reason: 'You must own the required identity edition to access this content',
        };
      }

      // If specific edition is required, verify edition number
      if (content.requiredEdition !== undefined) {
        // This would require checking the specific edition number
        // For now, we'll just check ownership
        // In a full implementation, you'd query the ownership record for edition number
      }
    }

    return { hasAccess: true };
  }

  /**
   * Get content with access check
   */
  async getContentWithAccessCheck(
    contentId: string,
    userId: string,
  ): Promise<ExclusiveContent> {
    const content = await this.findOne(contentId);

    // Get user's wallet address
    const userAddress = await this.getUserWalletAddress(userId);
    
    if (!userAddress) {
      throw new ForbiddenException(
        'You must connect a wallet to access exclusive content',
      );
    }

    // Verify access
    const accessCheck = await this.verifyAccess(contentId, userAddress);

    if (!accessCheck.hasAccess) {
      throw new ForbiddenException(
        accessCheck.reason || 'You do not have access to this content',
      );
    }

    return content;
  }

  /**
   * Helper: Get user's primary wallet address
   */
  private async getUserWalletAddress(userId: string): Promise<string | null> {
    if (!Types.ObjectId.isValid(userId)) {
      return null;
    }

    const user = await this.userModel
      .findById(userId)
      .select('walletAddresses')
      .exec();

    if (!user || !user.walletAddresses || user.walletAddresses.length === 0) {
      return null;
    }

    // Find primary wallet or use first one
    const primaryWallet = user.walletAddresses.find((w: any) => w.isPrimary);
    const wallet = primaryWallet || user.walletAddresses[0];

    return wallet?.address?.toLowerCase() || null;
  }
}
