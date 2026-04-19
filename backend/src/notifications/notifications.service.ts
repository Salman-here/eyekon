import { Injectable, BadRequestException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  Notification,
  NotificationDocument,
} from './schemas/notification.schema';

@Injectable()
export class NotificationsService {
  constructor(
    @InjectModel(Notification.name)
    private notificationModel: Model<NotificationDocument>,
  ) {}

  async create(
    userId: string,
    type: 'info' | 'success' | 'warning' | 'error',
    title: string,
    message: string,
    actionUrl?: string,
    relatedEntityType?: string,
    relatedEntityId?: string,
    metadata?: Record<string, any>,
  ): Promise<Notification>;
  async create(data: {
    userId: string;
    type: 'info' | 'success' | 'warning' | 'error';
    title: string;
    message: string;
    actionUrl?: string;
    relatedEntityType?: string;
    relatedEntityId?: string;
    metadata?: Record<string, any>;
  }): Promise<Notification>;
  async create(
    userIdOrData:
      | string
      | {
          userId: string;
          type: 'info' | 'success' | 'warning' | 'error';
          title: string;
          message: string;
          actionUrl?: string;
          relatedEntityType?: string;
          relatedEntityId?: string;
          metadata?: Record<string, any>;
        },
    type?: 'info' | 'success' | 'warning' | 'error',
    title?: string,
    message?: string,
    actionUrl?: string,
    relatedEntityType?: string,
    relatedEntityId?: string,
    metadata?: Record<string, any>,
  ): Promise<Notification> {
    let userId: string;
    let notifType: 'info' | 'success' | 'warning' | 'error';
    let notifTitle: string;
    let notifMessage: string;
    let notifActionUrl: string | undefined;
    let notifRelatedEntityType: string | undefined;
    let notifRelatedEntityId: string | undefined;
    let notifMetadata: Record<string, any> | undefined;

    if (typeof userIdOrData === 'object') {
      // Called with object
      userId = userIdOrData.userId;
      notifType = userIdOrData.type;
      notifTitle = userIdOrData.title;
      notifMessage = userIdOrData.message;
      notifActionUrl = userIdOrData.actionUrl;
      notifRelatedEntityType = userIdOrData.relatedEntityType;
      notifRelatedEntityId = userIdOrData.relatedEntityId;
      notifMetadata = userIdOrData.metadata;
    } else {
      // Called with individual parameters
      userId = userIdOrData;
      notifType = type!;
      notifTitle = title!;
      notifMessage = message!;
      notifActionUrl = actionUrl;
      notifRelatedEntityType = relatedEntityType;
      notifRelatedEntityId = relatedEntityId;
      notifMetadata = metadata;
    }

    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException('Invalid user ID');
    }

    const notification = new this.notificationModel({
      userId: new Types.ObjectId(userId),
      type: notifType,
      title: notifTitle,
      message: notifMessage,
      actionUrl: notifActionUrl,
      relatedEntityType: notifRelatedEntityType,
      relatedEntityId: notifRelatedEntityId
        ? new Types.ObjectId(notifRelatedEntityId)
        : null,
      metadata: notifMetadata || {},
    });

    return notification.save();
  }

  async findByUser(
    userId: string,
    page: number = 1,
    limit: number = 20,
    unreadOnly: boolean = false,
  ): Promise<{
    notifications: Notification[];
    total: number;
    unreadCount: number;
    page: number;
    totalPages: number;
  }> {
    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException('Invalid user ID');
    }

    const skip = (page - 1) * limit;
    const query: any = { userId: new Types.ObjectId(userId) };

    if (unreadOnly) {
      query.isRead = false;
    }

    const [notifications, total, unreadCount] = await Promise.all([
      this.notificationModel
        .find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.notificationModel.countDocuments(query),
      this.notificationModel.countDocuments({
        userId: new Types.ObjectId(userId),
        isRead: false,
      }),
    ]);

    return {
      notifications,
      total,
      unreadCount,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  async markAsRead(notificationId: string): Promise<Notification> {
    if (!Types.ObjectId.isValid(notificationId)) {
      throw new BadRequestException('Invalid notification ID');
    }

    const notification = await this.notificationModel
      .findByIdAndUpdate(
        notificationId,
        { isRead: true, readAt: new Date() },
        { new: true },
      )
      .exec();

    if (!notification) {
      throw new BadRequestException('Notification not found');
    }

    return notification;
  }

  async markAllAsRead(userId: string): Promise<{ updatedCount: number }> {
    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException('Invalid user ID');
    }

    const result = await this.notificationModel
      .updateMany(
        { userId: new Types.ObjectId(userId), isRead: false },
        { isRead: true, readAt: new Date() },
      )
      .exec();

    return { updatedCount: result.modifiedCount };
  }

  async delete(notificationId: string): Promise<void> {
    if (!Types.ObjectId.isValid(notificationId)) {
      throw new BadRequestException('Invalid notification ID');
    }

    await this.notificationModel.findByIdAndDelete(notificationId).exec();
  }

  /**
   * Create notification for organization owner when someone contacts them
   */
  async createOrganizationContactNotification(
    organizationId: string,
    senderName: string,
    senderEmail: string,
    messageId: string,
  ): Promise<Notification> {
    // Get organization to find owner
    const Organization = this.notificationModel.db.model('Organization');
    const org = await Organization.findById(organizationId).exec();
    
    if (!org) {
      throw new BadRequestException('Organization not found');
    }

    return this.create({
      userId: org.ownerUserId.toString(),
      type: 'info',
      title: 'New Contact Message',
      message: `${senderName} (${senderEmail}) sent you a message about ${org.name}`,
      actionUrl: `/org/${organizationId}/messages/${messageId}`,
      relatedEntityType: 'contact_message',
      relatedEntityId: messageId,
      metadata: {
        organizationId,
        organizationName: org.name,
        senderName,
        senderEmail,
      },
    });
  }
}
