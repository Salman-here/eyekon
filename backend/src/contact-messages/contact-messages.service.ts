import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { ContactMessage, ContactMessageDocument } from './schemas/contact-message.schema';
import { CreateContactMessageDto } from './dto/create-contact-message.dto';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class ContactMessagesService {
  constructor(
    @InjectModel(ContactMessage.name)
    private contactMessageModel: Model<ContactMessageDocument>,
    private notificationsService: NotificationsService,
  ) {}

  async create(createDto: CreateContactMessageDto): Promise<ContactMessage> {
    const contactMessage = new this.contactMessageModel({
      ...createDto,
      organizationId: new Types.ObjectId(createDto.organizationId),
      senderUserId: createDto.senderUserId ? new Types.ObjectId(createDto.senderUserId) : undefined,
    });

    const saved = await contactMessage.save();

    // Create notification for organization owner
    try {
      await this.notificationsService.createOrganizationContactNotification(
        createDto.organizationId,
        createDto.senderName,
        createDto.senderEmail,
        saved._id.toString(),
      );
    } catch (error) {
      console.error('Failed to create notification for contact message:', error);
      // Don't fail the contact message creation if notification fails
    }

    return saved;
  }

  async findByOrganization(organizationId: string): Promise<ContactMessage[]> {
    return this.contactMessageModel
      .find({
        organizationId: new Types.ObjectId(organizationId),
        isDeleted: false,
      })
      .sort({ createdAt: -1 })
      .exec();
  }

  async findById(id: string): Promise<ContactMessage> {
    const message = await this.contactMessageModel.findById(id).exec();
    if (!message || message.isDeleted) {
      throw new NotFoundException('Contact message not found');
    }
    return message;
  }

  async markAsRead(id: string): Promise<ContactMessage> {
    const message = await this.contactMessageModel.findByIdAndUpdate(
      id,
      { status: 'read', readAt: new Date() },
      { new: true },
    ).exec();

    if (!message) {
      throw new NotFoundException('Contact message not found');
    }

    return message;
  }

  async delete(id: string): Promise<void> {
    const result = await this.contactMessageModel.findByIdAndUpdate(
      id,
      { isDeleted: true, deletedAt: new Date() },
      { new: true },
    ).exec();

    if (!result) {
      throw new NotFoundException('Contact message not found');
    }
  }
}
