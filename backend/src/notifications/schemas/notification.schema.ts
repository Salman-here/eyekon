import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { BaseSchema } from '../../common/schemas/base.schema';

export type NotificationDocument = Notification & Document;

@Schema({ timestamps: true })
export class Notification extends BaseSchema {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({
    type: String,
    enum: ['info', 'success', 'warning', 'error'],
    required: true,
  })
  type: string;

  @Prop({ required: true })
  title: string;

  @Prop({ required: true })
  message: string;

  @Prop({ type: String, default: null })
  actionUrl: string | null;

  @Prop({ type: String, default: null })
  relatedEntityType: string | null;

  @Prop({ type: Types.ObjectId, default: null })
  relatedEntityId: Types.ObjectId | null;

  @Prop({ type: Boolean, default: false })
  isRead: boolean;

  @Prop({ type: Date, default: null })
  readAt: Date | null;

  @Prop({ type: Object, default: {} })
  metadata: Record<string, any>;
}

export const NotificationSchema = SchemaFactory.createForClass(Notification);

// Create indexes
NotificationSchema.index({ userId: 1 }); // Single field index for user queries
NotificationSchema.index({ userId: 1, createdAt: -1 }); // Compound index for user feed
NotificationSchema.index({ userId: 1, isRead: 1 }); // Compound index for unread count
NotificationSchema.index({ createdAt: -1 }); // Single field index for chronological queries
