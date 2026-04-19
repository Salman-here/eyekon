import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type TimelineDocument = Timeline & Document;

@Schema({ timestamps: true })
export class Timeline {
  _id: Types.ObjectId;

  @Prop({ required: true })
  name: string;

  @Prop({ required: true })
  description: string;

  @Prop()
  coverImage?: string; // Timeline cover image URL

  @Prop()
  category?: string; // Timeline category (e.g., "Art", "Music", "Technology")

  @Prop({ default: true })
  isPublic: boolean; // Whether timeline is publicly visible

  @Prop({ type: Types.ObjectId, ref: 'Organization', required: true, index: true })
  organizationId: Types.ObjectId;

  @Prop({ required: true, min: 1 })
  totalChapters: number;

  @Prop({ min: 0, max: 100 })
  holderDiscount?: number; // Percentage discount for holders of previous chapters

  // Stats
  @Prop({ default: 0 })
  totalHolders: number;

  @Prop({ default: 0 })
  completionRate: number; // Percentage of users who completed all chapters

  // Blockchain sync fields
  @Prop({ index: true })
  blockchainTimelineId?: string; // Timeline ID on blockchain

  @Prop({ type: String, enum: ['not_created', 'pending', 'synced', 'failed'], default: 'not_created' })
  blockchainSyncStatus: string;

  @Prop()
  blockchainCreatedAt?: Date;

  @Prop()
  blockchainSyncError?: string;

  @Prop()
  createdAt?: Date;

  @Prop()
  updatedAt?: Date;
}

export const TimelineSchema = SchemaFactory.createForClass(Timeline);

// Create indexes
TimelineSchema.index({ name: 1 });
TimelineSchema.index({ isPublic: 1 }); // For public timeline queries
TimelineSchema.index({ organizationId: 1, isPublic: 1 }); // Compound index for filtered queries
