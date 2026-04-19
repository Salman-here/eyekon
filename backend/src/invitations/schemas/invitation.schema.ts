import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type InvitationDocument = Invitation & Document;

@Schema({ timestamps: true })
export class Invitation {
  _id: Types.ObjectId;

  @Prop({ required: true, enum: ['identity', 'credential'] })
  type: 'identity' | 'credential';

  @Prop({ required: true, type: Types.ObjectId })
  targetId: Types.ObjectId; // Identity or Credential Type ID

  @Prop({ required: false, type: Types.ObjectId })
  organizationId?: Types.ObjectId;

  @Prop({ required: true, unique: true, index: true })
  token: string;

  @Prop({ type: String, index: true })
  recipientAddress?: string;

  @Prop({ required: true, default: 1 })
  maxUses: number;

  @Prop({ required: true, default: 0 })
  usedCount: number;

  @Prop({
    required: true,
    enum: ['active', 'claimed', 'expired', 'cancelled'],
    default: 'active',
    index: true,
  })
  status: 'active' | 'claimed' | 'expired' | 'cancelled';

  @Prop({ type: Date, index: true })
  expiresAt?: Date;

  @Prop({ required: true, type: Types.ObjectId, ref: 'User' })
  createdBy: Types.ObjectId;

  @Prop({ type: [Types.ObjectId], default: [] })
  claimedBy: Types.ObjectId[];

  @Prop({ type: [Date], default: [] })
  claimedAt: Date[];

  @Prop({ type: String })
  templateId?: string;

  @Prop({ type: Object })
  metadata?: Record<string, any>;

  createdAt: Date;
  updatedAt: Date;
}

export const InvitationSchema = SchemaFactory.createForClass(Invitation);

// Indexes
InvitationSchema.index({ token: 1 }, { unique: true });
InvitationSchema.index({ targetId: 1 });
InvitationSchema.index({ organizationId: 1 });
InvitationSchema.index({ status: 1 });
InvitationSchema.index({ recipientAddress: 1 });
InvitationSchema.index({ expiresAt: 1 });
