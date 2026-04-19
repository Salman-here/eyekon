import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type ExclusiveContentDocument = ExclusiveContent & Document;

@Schema({ timestamps: true })
export class ExclusiveContent {
  @Prop({ required: true })
  title: string;

  @Prop({ type: String })
  description?: string;

  @Prop({
    required: true,
    enum: ['text', 'image', 'link', 'video', 'document'],
  })
  type: 'text' | 'image' | 'link' | 'video' | 'document';

  @Prop({ type: String })
  contentText?: string;

  @Prop({ type: String })
  contentUrl?: string;

  @Prop({ required: true, enum: ['timeline', 'edition'], index: true })
  accessType: 'timeline' | 'edition';

  @Prop({ type: Types.ObjectId, index: true })
  requiredIdentityId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, index: true })
  requiredTimelineId?: Types.ObjectId;

  @Prop({ type: Number })
  requiredEdition?: number;

  @Prop({ required: true, type: Types.ObjectId, index: true })
  organizationId: Types.ObjectId;

  @Prop({ required: true, type: Types.ObjectId })
  createdBy: Types.ObjectId;

  createdAt: Date;
  updatedAt: Date;
}

export const ExclusiveContentSchema =
  SchemaFactory.createForClass(ExclusiveContent);

// Indexes
ExclusiveContentSchema.index({ requiredIdentityId: 1 });
ExclusiveContentSchema.index({ requiredTimelineId: 1 });
ExclusiveContentSchema.index({ organizationId: 1 });
ExclusiveContentSchema.index({ accessType: 1 });
