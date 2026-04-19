import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Inject,
  forwardRef,
  Logger,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Invitation, InvitationDocument } from './schemas/invitation.schema';
import {
  CreateInvitationDto,
  CreateBulkInvitationsDto,
} from './dto/create-invitation.dto';
import { ClaimInvitationDto } from './dto/claim-invitation.dto';
import { randomUUID } from 'crypto';
import { NotificationsService } from '../notifications/notifications.service';
import { EmailService } from '../email/email.service';
import { IdentitiesService } from '../identities/identities.service';
import { UsersService } from '../users/users.service';

@Injectable()
export class InvitationsService {
  private readonly logger = new Logger(InvitationsService.name);

  constructor(
    @InjectModel(Invitation.name)
    private invitationModel: Model<InvitationDocument>,
    private notificationsService: NotificationsService,
    private emailService: EmailService,
    @Inject(forwardRef(() => IdentitiesService))
    private identitiesService: IdentitiesService,
    private usersService: UsersService,
  ) {}

  /**
   * Generate a unique invitation token
   */
  private generateToken(): string {
    return randomUUID();
  }

  /**
   * Create a single invitation
   */
  async create(
    createInvitationDto: CreateInvitationDto,
    organizationId: string | undefined,
    createdBy: string,
  ): Promise<InvitationDocument> {
    const token = this.generateToken();

    const invitation = new this.invitationModel({
      ...createInvitationDto,
      ...(organizationId && { organizationId: new Types.ObjectId(organizationId) }),
      createdBy: new Types.ObjectId(createdBy),
      token,
      maxUses: createInvitationDto.maxUses || 1,
      usedCount: 0,
      status: 'active',
      claimedBy: [],
      claimedAt: [],
    });

    return invitation.save();
  }

  /**
   * Create bulk invitations
   */
  async createBulk(
    createBulkDto: CreateBulkInvitationsDto,
    organizationId: string,
    createdBy: string,
  ): Promise<{ invitations: Invitation[]; count: number }> {
    const invitations: Invitation[] = [];

    for (const recipientAddress of createBulkDto.recipientAddresses) {
      const token = this.generateToken();

      const invitation = new this.invitationModel({
        type: createBulkDto.type,
        targetId: new Types.ObjectId(createBulkDto.targetId),
        organizationId: new Types.ObjectId(organizationId),
        createdBy: new Types.ObjectId(createdBy),
        recipientAddress,
        token,
        maxUses: createBulkDto.maxUses || 1,
        usedCount: 0,
        status: 'active',
        expiresAt: createBulkDto.expiresAt
          ? new Date(createBulkDto.expiresAt)
          : undefined,
        templateId: createBulkDto.templateId,
        claimedBy: [],
        claimedAt: [],
      });

      const saved = await invitation.save();
      invitations.push(saved);
    }

    return {
      invitations,
      count: invitations.length,
    };
  }

  /**
   * Find invitation by token
   */
  async findByToken(token: string): Promise<InvitationDocument> {
    const invitation = await this.invitationModel.findOne({ token }).exec();

    if (!invitation) {
      throw new NotFoundException('Invitation not found');
    }

    return invitation;
  }

  /**
   * Validate invitation for claiming
   */
  async validateInvitation(
    token: string,
    userAddress: string,
  ): Promise<{ isValid: boolean; reason?: string; invitation?: InvitationDocument }> {
    const invitation = await this.findByToken(token);

    // Check if invitation is active
    if (invitation.status !== 'active') {
      return {
        isValid: false,
        reason: `Invitation is ${invitation.status}`,
        invitation,
      };
    }

    // Check if invitation has expired
    if (invitation.expiresAt && new Date() > invitation.expiresAt) {
      // Update status to expired
      invitation.status = 'expired';
      await invitation.save();

      return {
        isValid: false,
        reason: 'Invitation has expired',
        invitation,
      };
    }

    // Check if invitation has reached max uses
    if (invitation.usedCount >= invitation.maxUses) {
      return {
        isValid: false,
        reason: 'Invitation has been fully used',
        invitation,
      };
    }

    // Check if invitation is for a specific recipient
    // Note: recipientAddress can be either an email or a wallet address
    // If it's an email (contains @), skip the wallet address check
    if (invitation.recipientAddress) {
      const isEmail = invitation.recipientAddress.includes('@');
      
      // Only validate wallet address if recipientAddress is not an email
      if (!isEmail && invitation.recipientAddress.toLowerCase() !== userAddress.toLowerCase()) {
        return {
          isValid: false,
          reason: 'Invitation is for a different recipient',
          invitation,
        };
      }
    }

    return {
      isValid: true,
      invitation,
    };
  }

  /**
   * Claim an invitation
   */
  async claim(
    token: string,
    claimDto: ClaimInvitationDto,
    userId: string,
  ): Promise<{ success: boolean; invitation: InvitationDocument }> {
    const validation = await this.validateInvitation(
      token,
      claimDto.userAddress,
    );

    if (!validation.isValid) {
      throw new BadRequestException(validation.reason);
    }

    const invitation = validation.invitation!;

    // Update invitation
    invitation.usedCount += 1;
    invitation.claimedBy.push(new Types.ObjectId(userId));
    invitation.claimedAt.push(new Date());

    // Update status if fully used
    if (invitation.usedCount >= invitation.maxUses) {
      invitation.status = 'claimed';
    }

    await invitation.save();

    // Create notification for the invitation creator
    await this.notificationsService.create({
      userId: invitation.createdBy.toString(),
      type: 'info',
      title: 'Invitation Claimed',
      message: `An invitation for ${invitation.type} has been claimed`,
      relatedEntityType: 'invitation',
      relatedEntityId: invitation._id.toString(),
    });

    return {
      success: true,
      invitation,
    };
  }

  /**
   * Cancel an invitation
   */
  async cancel(invitationId: string, userId: string): Promise<InvitationDocument> {
    const invitation = await this.invitationModel
      .findById(invitationId)
      .exec();

    if (!invitation) {
      throw new NotFoundException('Invitation not found');
    }

    // Check if user has permission to cancel
    if (invitation.createdBy.toString() !== userId) {
      throw new ForbiddenException(
        'You do not have permission to cancel this invitation',
      );
    }

    // Check if invitation can be cancelled
    if (invitation.status === 'claimed' || invitation.status === 'cancelled') {
      throw new BadRequestException(
        `Cannot cancel invitation with status: ${invitation.status}`,
      );
    }

    invitation.status = 'cancelled';
    return invitation.save();
  }

  /**
   * List invitations with filters
   */
  async findAll(filters: {
    organizationId?: string;
    status?: string;
    type?: string;
    page?: number;
    limit?: number;
  }): Promise<{ 
    invitations: Invitation[]; 
    total: number; 
    page: number;
    totalPages: number;
  }> {
    const { organizationId, status, type, page = 1, limit = 20 } = filters;

    const query: any = {};

    if (organizationId) {
      query.organizationId = new Types.ObjectId(organizationId);
    }

    if (status) {
      query.status = status;
    }

    if (type) {
      query.type = type;
    }

    const skip = (page - 1) * limit;

    const [invitations, total] = await Promise.all([
      this.invitationModel
        .find(query)
        .populate('createdBy', 'email name avatarUrl') // Populate sender info with correct fields
        .populate('organizationId', 'name') // Populate organization
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.invitationModel.countDocuments(query).exec(),
    ]);

    // Manually populate targetId based on type
    const populatedInvitations = await Promise.all(
      invitations.map(async (invitation) => {
        // Convert to object while preserving populated fields
        const invitationObj = invitation.toObject({ depopulate: false });
        
        console.log('Processing invitation:', {
          id: invitationObj._id,
          type: invitationObj.type,
          targetId: invitationObj.targetId,
          createdBy: invitationObj.createdBy,
          recipientAddress: invitationObj.recipientAddress,
        });
        
        if (invitation.type === 'identity') {
          try {
            const identity = await this.identitiesService.findOne(invitation.targetId.toString());
            invitationObj.targetId = identity as any;
            console.log('Populated identity for invitation:', {
              invitationId: invitationObj._id,
              identityName: identity?.name,
              identityImageUrl: identity?.imageUrl,
            });
          } catch (error) {
            console.error('Failed to populate identity:', error);
          }
        } else if (invitation.type === 'credential') {
          // For credentials, we'd need to inject CredentialsService
          // For now, just leave as ID
        }
        
        return invitationObj;
      })
    );

    console.log('Returning invitations:', {
      count: populatedInvitations.length,
      sample: populatedInvitations[0] ? {
        _id: populatedInvitations[0]._id,
        targetId: populatedInvitations[0].targetId,
        createdBy: populatedInvitations[0].createdBy,
      } : null,
    });

    return {
      invitations: populatedInvitations as any,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Check and mark expired invitations (background job)
   */
  async checkExpiredInvitations(): Promise<number> {
    const result = await this.invitationModel
      .updateMany(
        {
          status: 'active',
          expiresAt: { $lt: new Date() },
        },
        {
          $set: { status: 'expired' },
        },
      )
      .exec();

    return result.modifiedCount;
  }

  /**
   * Get invitation by ID
   */
  async findById(invitationId: string): Promise<InvitationDocument> {
    const invitation = await this.invitationModel
      .findById(invitationId)
      .exec();

    if (!invitation) {
      throw new NotFoundException('Invitation not found');
    }

    return invitation;
  }

  /**
   * Send invitation email for any identity
   */
  async sendInvitationEmail(params: {
    email: string;
    recipientName?: string;
    identityId: string;
    organizationId?: string;
    createdBy: string;
    expiresAt?: Date;
  }): Promise<{ invitation: InvitationDocument; emailSent: boolean; notificationCreated: boolean }> {
    // Get identity details
    const identity = await this.identitiesService.findOne(params.identityId);

    if (!identity) {
      throw new NotFoundException('Identity not found');
    }

    // Note: Invitations can be sent for any identity, not just invite-only ones
    // This allows creators to personally invite users to claim their identities

    // Create invitation
    const invitation = await this.create(
      {
        type: 'identity',
        targetId: params.identityId,
        recipientAddress: params.email, // Store email in recipientAddress for now
        maxUses: 1,
        expiresAt: params.expiresAt?.toISOString(),
      },
      params.organizationId,
      params.createdBy,
    );

    // Get organization name - populate if needed
    const populatedIdentity = await this.identitiesService.findOne(params.identityId);
    // For personal identities, use creator name; for org identities, use org name
    const creatorUser = await this.usersService.findOne(params.createdBy);
    const organizationName = (populatedIdentity.organizationId as any)?.name || creatorUser?.name || 'Personal Identity';

    // Send email
    const emailSent = await this.emailService.sendIdentityInvitationEmail({
      to: params.email,
      recipientName: params.recipientName,
      identityName: identity.name,
      identityImage: identity.imageUrl,
      identityDescription: identity.description,
      organizationName,
      invitationToken: invitation.token,
      expiresAt: params.expiresAt,
    });

    // Check if user exists on platform and create notification
    let notificationCreated = false;
    try {
      const existingUser = await this.usersService.findByEmail(params.email);
      
      if (existingUser) {
        // User exists - create notification in their dashboard
        await this.notificationsService.create({
          userId: existingUser._id.toString(),
          type: 'info',
          title: '🎁 New Invitation',
          message: `You've been invited to claim "${identity.name}" from ${organizationName}`,
          actionUrl: `/invite/${invitation.token}`,
          relatedEntityType: 'invitation',
          relatedEntityId: invitation._id.toString(),
          metadata: {
            identityId: params.identityId,
            identityName: identity.name,
            organizationName,
            invitationToken: invitation.token,
          },
        });
        notificationCreated = true;
      }
    } catch (error) {
      // If user lookup or notification creation fails, don't block the invitation
      console.error('Failed to create notification for existing user:', error);
    }

    return {
      invitation,
      emailSent,
      notificationCreated,
    };
  }

  /**
   * Send bulk invitation emails
   */
  async sendBulkInvitationEmails(params: {
    emails: string[];
    identityId: string;
    organizationId: string;
    createdBy: string;
    expiresAt?: Date;
  }): Promise<{ invitations: InvitationDocument[]; emailsSent: number; notificationsCreated: number }> {
    // Get identity details
    const identity = await this.identitiesService.findOne(params.identityId);

    if (!identity) {
      throw new NotFoundException('Identity not found');
    }

    // Note: Invitations can be sent for any identity, not just invite-only ones
    // This allows creators to personally invite users to claim their identities

    const invitations: InvitationDocument[] = [];
    let emailsSent = 0;
    let notificationsCreated = 0;

    // Get organization name - populate if needed
    const populatedIdentity = await this.identitiesService.findOne(params.identityId);
    const organizationName = (populatedIdentity.organizationId as any)?.name || 'Unknown Organization';

    // Create invitations and send emails
    for (const email of params.emails) {
      try {
        const invitation = await this.create(
          {
            type: 'identity',
            targetId: params.identityId,
            recipientAddress: email,
            maxUses: 1,
            expiresAt: params.expiresAt?.toISOString(),
          },
          params.organizationId,
          params.createdBy,
        );

        invitations.push(invitation);

        // Send email
        const sent = await this.emailService.sendIdentityInvitationEmail({
          to: email,
          identityName: identity.name,
          identityImage: identity.imageUrl,
          identityDescription: identity.description,
          organizationName,
          invitationToken: invitation.token,
          expiresAt: params.expiresAt,
        });

        if (sent) {
          emailsSent++;
        }

        // Check if user exists on platform and create notification
        try {
          const existingUser = await this.usersService.findByEmail(email);
          
          if (existingUser) {
            // User exists - create notification in their dashboard
            await this.notificationsService.create({
              userId: existingUser._id.toString(),
              type: 'info',
              title: '🎁 New Invitation',
              message: `You've been invited to claim "${identity.name}" from ${organizationName}`,
              actionUrl: `/invite/${invitation.token}`,
              relatedEntityType: 'invitation',
              relatedEntityId: invitation._id.toString(),
              metadata: {
                identityId: params.identityId,
                identityName: identity.name,
                organizationName,
                invitationToken: invitation.token,
              },
            });
            notificationsCreated++;
          }
        } catch (error) {
          // If user lookup or notification creation fails, don't block the invitation
          console.error(`Failed to create notification for ${email}:`, error);
        }
      } catch (error) {
        console.error(`Failed to send invitation to ${email}:`, error.message);
      }
    }

    return {
      invitations,
      emailsSent,
      notificationsCreated,
    };
  }

  /**
   * Record blockchain claim after user signs transaction
   * This is called after the user successfully claims on blockchain
   */
  async recordBlockchainClaim(
    token: string,
    userId: string,
    claimData: {
      transactionHash: string;
      blockNumber: number;
      tokenId: string;
      gasUsed: string;
      effectiveGasPrice: string;
    },
  ): Promise<{ success: boolean; invitation: InvitationDocument }> {
    const invitation = await this.findByToken(token);

    // Verify invitation is still active
    if (invitation.status !== 'active') {
      throw new BadRequestException(`Invitation is ${invitation.status}`);
    }

    // Update invitation
    invitation.usedCount += 1;
    invitation.claimedBy.push(new Types.ObjectId(userId));
    invitation.claimedAt.push(new Date());

    // Update status if fully used
    if (invitation.usedCount >= invitation.maxUses) {
      invitation.status = 'claimed';
    }

    // Store blockchain transaction data
    if (!invitation.metadata) {
      invitation.metadata = {};
    }
    invitation.metadata.blockchainClaim = {
      transactionHash: claimData.transactionHash,
      blockNumber: claimData.blockNumber,
      tokenId: claimData.tokenId,
      gasUsed: claimData.gasUsed,
      effectiveGasPrice: claimData.effectiveGasPrice,
      claimedAt: new Date(),
    };

    await invitation.save();

    // Create notification for the invitation creator
    try {
      await this.notificationsService.create({
        userId: invitation.createdBy.toString(),
        type: 'success',
        title: 'Invitation Claimed',
        message: `An invitation for ${invitation.type} has been claimed on blockchain`,
        relatedEntityType: 'invitation',
        relatedEntityId: invitation._id.toString(),
        metadata: {
          transactionHash: claimData.transactionHash,
          tokenId: claimData.tokenId,
        },
      });
    } catch (error) {
      this.logger.error('Failed to create notification:', error);
      // Don't fail the claim if notification fails
    }

    return {
      success: true,
      invitation,
    };
  }
}
