import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type TransactionDocument = Transaction & Document;

@Schema({ timestamps: true })
export class Transaction {
  @Prop({
    required: true,
    enum: [
      'identity_purchase',
      'identity_claim',
      'credential_issue',
      'transfer',
      'timeline_creation',
      'chapter_addition',
      'timeline_update',
      'withdrawal_all',
      'withdrawal',
      'royalty_configuration',
      'organization_registration',
      'organization_member_add',
      'organization_member_remove',
      'organization_member_role_update',
      'organization_ownership_transfer',
      'organization_name_update',
      'organization_deactivation',
      'identity_creation',
      'credential_issuance',
      'royalty_payment',
    ],
    index: true,
  })
  type:
    | 'identity_purchase'
    | 'identity_claim'
    | 'credential_issue'
    | 'transfer'
    | 'timeline_creation'
    | 'chapter_addition'
    | 'timeline_update'
    | 'withdrawal_all'
    | 'withdrawal'
    | 'royalty_configuration'
    | 'organization_registration'
    | 'organization_member_add'
    | 'organization_member_remove'
    | 'organization_member_role_update'
    | 'organization_ownership_transfer'
    | 'organization_name_update'
    | 'organization_deactivation'
    | 'identity_creation'
    | 'credential_issuance'
    | 'royalty_payment';

  @Prop({ type: String, index: true })
  fromAddress?: string;

  @Prop({ required: true, type: String, index: true })
  toAddress: string;

  @Prop({ type: Types.ObjectId, index: true })
  fromUserId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, index: true })
  toUserId?: Types.ObjectId;

  @Prop({ required: true, unique: true, index: true })
  transactionHash: string;

  @Prop({ required: true })
  blockNumber: number;

  @Prop({ required: true, type: String })
  amount: string; // Wei amount as string

  @Prop({ required: true, type: String })
  gasUsed: string;

  @Prop({ required: true, type: String })
  gasPriceWei: string;

  @Prop({ type: Types.ObjectId, index: true })
  identityId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, index: true })
  credentialId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, index: true })
  organizationId?: Types.ObjectId;

  @Prop({
    required: true,
    enum: ['pending', 'confirmed', 'failed'],
    default: 'pending',
    index: true,
  })
  status: 'pending' | 'confirmed' | 'failed';

  @Prop({ required: true, default: 0 })
  confirmations: number;

  @Prop({ type: String })
  errorMessage?: string;

  @Prop({ type: Object })
  metadata?: Record<string, any>;

  @Prop({ required: true, index: -1 })
  timestamp: Date;

  createdAt: Date;
  updatedAt: Date;
}

export const TransactionSchema = SchemaFactory.createForClass(Transaction);

// Indexes
TransactionSchema.index({ transactionHash: 1 }, { unique: true });
TransactionSchema.index({ fromAddress: 1 });
TransactionSchema.index({ toAddress: 1 });
TransactionSchema.index({ fromUserId: 1 });
TransactionSchema.index({ toUserId: 1 });
TransactionSchema.index({ type: 1 });
TransactionSchema.index({ status: 1 });
TransactionSchema.index({ timestamp: -1 });
TransactionSchema.index({ organizationId: 1, timestamp: -1 });
