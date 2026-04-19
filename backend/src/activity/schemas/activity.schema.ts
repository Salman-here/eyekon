import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type ActivityDocument = Activity & Document;

@Schema({ timestamps: true })
export class Activity {
  @Prop({
    required: true,
    enum: [
      'identity_minted',
      'identity_claimed',
      'credential_issued',
      'credential_revoked',
      'transfer',
      'organization_created',
      'organization_updated',
      'timeline_created',
      'timeline_updated',
      'chapter_completed',
      'timeline_completed',
      'identity_updated',
      'system',
      'identity_purchased',
      'royalty_received',
      'payment_split',
      'withdrawal',
    ],
    index: true,
  })
  type:
    | 'identity_minted'
    | 'identity_claimed'
    | 'credential_issued'
    | 'credential_revoked'
    | 'transfer'
    | 'organization_created'
    | 'organization_updated'
    | 'timeline_created'
    | 'timeline_updated'
    | 'chapter_completed'
    | 'timeline_completed'
    | 'identity_updated'
    | 'system'
    | 'identity_purchased'
    | 'royalty_received'
    | 'payment_split'
    | 'withdrawal';

  @Prop({ type: Types.ObjectId, index: true })
  actorUserId?: Types.ObjectId;

  @Prop({ type: String, index: true })
  actorAddress?: string;

  @Prop({ type: Types.ObjectId })
  targetUserId?: Types.ObjectId;

  @Prop({ type: String })
  targetAddress?: string;

  @Prop({ type: Types.ObjectId, index: true })
  identityId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, index: true })
  credentialId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, index: true })
  organizationId?: Types.ObjectId;

  @Prop({ required: true })
  title: string;

  @Prop({ required: true })
  description: string;

  @Prop({ type: Object, default: {} })
  metadata: Record<string, any>;

  @Prop({ required: true, default: true, index: true })
  isPublic: boolean;

  @Prop({ required: true, index: -1 })
  timestamp: Date;

  createdAt: Date;
}

export const ActivitySchema = SchemaFactory.createForClass(Activity);

// Indexes
ActivitySchema.index({ type: 1 }); // Single field index for type filtering
ActivitySchema.index({ createdAt: -1 }); // Single field index for chronological queries
ActivitySchema.index({ timestamp: -1 }); // Single field index for timestamp sorting
ActivitySchema.index({ actorUserId: 1, timestamp: -1 }); // Compound index for user activity
ActivitySchema.index({ isPublic: 1, timestamp: -1 }); // Compound index for public feed
