import { Injectable, BadRequestException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Activity, ActivityDocument } from './schemas/activity.schema';
import { CreateActivityDto } from './dto/create-activity.dto';

@Injectable()
export class ActivityService {
  constructor(
    @InjectModel(Activity.name)
    private activityModel: Model<ActivityDocument>,
  ) {}

  /**
   * Create a new activity entry
   */
  async create(createActivityDto: CreateActivityDto): Promise<Activity> {
    const activity = new this.activityModel({
      ...createActivityDto,
      actorUserId: createActivityDto.actorUserId
        ? new Types.ObjectId(createActivityDto.actorUserId)
        : undefined,
      targetUserId: createActivityDto.targetUserId
        ? new Types.ObjectId(createActivityDto.targetUserId)
        : undefined,
      identityId: createActivityDto.identityId
        ? new Types.ObjectId(createActivityDto.identityId)
        : undefined,
      credentialId: createActivityDto.credentialId
        ? new Types.ObjectId(createActivityDto.credentialId)
        : undefined,
      organizationId: createActivityDto.organizationId
        ? new Types.ObjectId(createActivityDto.organizationId)
        : undefined,
      timestamp: createActivityDto.timestamp
        ? new Date(createActivityDto.timestamp)
        : new Date(),
      isPublic: createActivityDto.isPublic !== false,
    });

    return activity.save();
  }

  /**
   * Create activity for identity mint
   */
  async createIdentityMintActivity(
    identityId: string,
    identityName: string,
    organizationId: string,
    organizationName: string,
    actorUserId?: string,
    actorAddress?: string,
  ): Promise<Activity> {
    return this.create({
      type: 'identity_minted',
      actorUserId,
      actorAddress,
      identityId,
      organizationId,
      title: 'Identity Minted',
      description: `${organizationName} minted a new identity: ${identityName}`,
      metadata: {
        identityName,
        organizationName,
      },
      isPublic: true,
    });
  }

  /**
   * Create activity for identity claim
   */
  async createIdentityClaimActivity(
    identityId: string,
    identityName: string,
    claimerUserId: string,
    claimerAddress: string,
  ): Promise<Activity> {
    return this.create({
      type: 'identity_claimed',
      actorUserId: claimerUserId,
      actorAddress: claimerAddress,
      identityId,
      title: 'Identity Claimed',
      description: `An identity was claimed: ${identityName}`,
      metadata: {
        identityName,
      },
      isPublic: true,
    });
  }

  /**
   * Create activity for credential issuance
   */
  async createCredentialIssuedActivity(
    credentialId: string,
    credentialTypeName: string,
    organizationId: string,
    organizationName: string,
    recipientUserId?: string,
    recipientAddress?: string,
  ): Promise<Activity> {
    return this.create({
      type: 'credential_issued',
      organizationId,
      credentialId,
      targetUserId: recipientUserId,
      targetAddress: recipientAddress,
      title: 'Credential Issued',
      description: `${organizationName} issued a credential: ${credentialTypeName}`,
      metadata: {
        credentialTypeName,
        organizationName,
      },
      isPublic: true,
    });
  }

  /**
   * Create activity for credential revocation
   */
  async createCredentialRevokedActivity(
    credentialId: string,
    credentialTypeName: string,
    organizationId: string,
    organizationName: string,
    reason: string,
  ): Promise<Activity> {
    return this.create({
      type: 'credential_revoked',
      organizationId,
      credentialId,
      title: 'Credential Revoked',
      description: `${organizationName} revoked a credential: ${credentialTypeName}`,
      metadata: {
        credentialTypeName,
        organizationName,
        reason,
      },
      isPublic: false, // Revocations are not public by default
    });
  }

  /**
   * Create activity for transfer
   */
  async createTransferActivity(
    identityId: string,
    identityName: string,
    fromUserId: string,
    fromAddress: string,
    toUserId: string,
    toAddress: string,
  ): Promise<Activity> {
    return this.create({
      type: 'transfer',
      actorUserId: fromUserId,
      actorAddress: fromAddress,
      targetUserId: toUserId,
      targetAddress: toAddress,
      identityId,
      title: 'Identity Transferred',
      description: `Identity transferred: ${identityName}`,
      metadata: {
        identityName,
        from: fromAddress,
        to: toAddress,
      },
      isPublic: true,
    });
  }

  /**
   * Create activity for organization creation
   */
  async createOrganizationCreatedActivity(
    organizationId: string,
    organizationName: string,
    creatorUserId: string,
  ): Promise<Activity> {
    return this.create({
      type: 'organization_created',
      actorUserId: creatorUserId,
      organizationId,
      title: 'Organization Created',
      description: `New organization created: ${organizationName}`,
      metadata: {
        organizationName,
      },
      isPublic: true,
    });
  }

  /**
   * Get public activity feed with pagination
   */
  async getPublicFeed(
    page: number = 1,
    limit: number = 20,
  ): Promise<{
    activities: Activity[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    const skip = (page - 1) * limit;

    const [activities, total] = await Promise.all([
      this.activityModel
        .find({ isPublic: true })
        .sort({ timestamp: -1 })
        .skip(skip)
        .limit(limit)
        .populate('actorUserId', 'name avatarUrl')
        .populate('targetUserId', 'name avatarUrl')
        .populate('identityId', 'name imageUrl')
        .populate('credentialId', 'credentialTypeId')
        .populate('organizationId', 'name logoUrl')
        .exec(),
      this.activityModel.countDocuments({ isPublic: true }),
    ]);

    return {
      activities,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Get activity feed with filters
   */
  async findAll(filters: {
    userId?: string;
    organizationId?: string;
    type?: string;
    page?: number;
    limit?: number;
  }): Promise<{
    activities: Activity[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    const { userId, organizationId, type, page = 1, limit = 20 } = filters;
    const skip = (page - 1) * limit;
    const query: any = {};

    if (userId) {
      if (!Types.ObjectId.isValid(userId)) {
        throw new BadRequestException('Invalid user ID');
      }
      query.$or = [
        { actorUserId: new Types.ObjectId(userId) },
        { targetUserId: new Types.ObjectId(userId) },
      ];
    }

    if (organizationId) {
      if (!Types.ObjectId.isValid(organizationId)) {
        throw new BadRequestException('Invalid organization ID');
      }
      query.organizationId = new Types.ObjectId(organizationId);
    }

    if (type) {
      query.type = type;
    }

    const [activities, total] = await Promise.all([
      this.activityModel
        .find(query)
        .sort({ timestamp: -1 })
        .skip(skip)
        .limit(limit)
        .populate('actorUserId', 'name avatarUrl')
        .populate('targetUserId', 'name avatarUrl')
        .populate('identityId', 'name imageUrl')
        .populate('credentialId', 'credentialTypeId')
        .populate('organizationId', 'name logoUrl')
        .exec(),
      this.activityModel.countDocuments(query),
    ]);

    return {
      activities,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Get user activity feed
   */
  async getUserActivity(
    userId: string,
    page: number = 1,
    limit: number = 20,
  ): Promise<{
    activities: Activity[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    return this.findAll({ userId, page, limit });
  }
}
