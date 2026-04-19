import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types, Schema as MongooseSchema } from 'mongoose';

export type CredentialDocument = Credential & Document;

@Schema({ timestamps: true })
export class Credential {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'CredentialType', required: true, index: true })
  credentialTypeId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Organization', required: true, index: true })
  issuerOrganizationId: Types.ObjectId;

  @Prop({ required: true, index: true })
  recipientAddress: string;

  @Prop({ type: Types.ObjectId, ref: 'User', index: true })
  recipientUserId?: Types.ObjectId;

  // Credential data
  @Prop({
    type: [
      {
        name: String,
        value: MongooseSchema.Types.Mixed,
      },
    ],
    required: true,
  })
  attributes: Array<{
    name: string;
    value: any;
  }>;

  @Prop({ required: true })
  credentialHash: string;

  // Blockchain data
  @Prop({ index: true, unique: true, sparse: true })
  attestationId?: string;

  @Prop()
  transactionHash?: string;

  @Prop()
  blockNumber?: number;

  @Prop({
    type: String,
    enum: ['not_started', 'pending', 'synced', 'failed'],
    default: 'not_started',
  })
  blockchainSyncStatus: string;

  @Prop()
  blockchainSyncError?: string;

  // Status
  @Prop({
    required: true,
    enum: ['draft', 'active', 'expired', 'revoked'],
    index: true,
    default: 'draft',
  })
  status: 'draft' | 'active' | 'expired' | 'revoked';

  @Prop({ required: true })
  issuedAt: Date;

  @Prop({ index: true })
  expiresAt?: Date;

  @Prop()
  revokedAt?: Date;

  @Prop()
  revocationReason?: string;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  revokedBy?: Types.ObjectId;

  @Prop()
  preparedAt?: Date;

  @Prop()
  issuedOnBlockchainAt?: Date;

  @Prop()
  confirmedAt?: Date;

  @Prop()
  failureReason?: string;

  @Prop({ default: 0 })
  retryCount?: number;

  @Prop()
  createdAt?: Date;

  @Prop()
  updatedAt?: Date;
}

export const CredentialSchema = SchemaFactory.createForClass(Credential);

// Create indexes
CredentialSchema.index({ recipientAddress: 1, status: 1 });
CredentialSchema.index({ issuerOrganizationId: 1, status: 1 });
