import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { BaseSchema } from '../../common/schemas/base.schema';

export type OrganizationDocument = Organization & Document;

@Schema({ timestamps: true })
export class Organization extends BaseSchema {
  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ default: '' })
  description: string;

  @Prop({ type: String, default: null })
  logoUrl: string | null;

  @Prop({ type: String, default: null })
  website: string | null;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  ownerUserId: Types.ObjectId;

  @Prop({
    type: String,
    enum: ['none', 'pending', 'approved', 'rejected'],
    default: 'none',
  })
  kybStatus: string;

  @Prop({ type: Date, default: null })
  kybSubmittedAt: Date | null;

  @Prop({ type: Date, default: null })
  kybReviewedAt: Date | null;

  @Prop({
    type: {
      businessInfo: {
        legalName: String,
        registrationNumber: String,
        taxId: String,
        businessAddress: String,
        country: String,
        phoneNumber: String,
        website: String,
      },
      businessType: String,
      registrationDocumentUrl: String,
      taxDocumentUrl: String,
      proofOfAddressUrl: String,
      authorizedRepresentative: {
        fullName: String,
        position: String,
        email: String,
        phoneNumber: String,
      },
    },
    default: null,
  })
  kybData: {
    businessInfo: {
      legalName: string;
      registrationNumber: string;
      taxId: string;
      businessAddress: string;
      country: string;
      phoneNumber: string;
      website?: string;
    };
    businessType: string;
    registrationDocumentUrl?: string;
    taxDocumentUrl?: string;
    proofOfAddressUrl?: string;
    representativeIdUrl?: string;
    authorizedRepresentative: {
      fullName: string;
      position: string;
      email: string;
      phoneNumber: string;
    };
  } | null;

  @Prop({ type: Types.ObjectId, ref: 'Organization', default: null })
  parentOrganizationId: Types.ObjectId | null;

  @Prop({ type: String, default: null, lowercase: true })
  walletAddress: string | null;

  @Prop({
    type: String,
    enum: ['individual', 'business'],
    default: 'individual',
  })
  type: string;

  @Prop({ type: String, default: null })
  blockchainOrgId: string | null;

  @Prop({ type: Date, default: null })
  blockchainRegisteredAt: Date | null;

  @Prop({
    type: String,
    enum: ['not_registered', 'pending', 'synced', 'failed'],
    default: 'not_registered',
  })
  blockchainSyncStatus: string;

  @Prop({ type: String, default: null })
  blockchainSyncError: string | null;

  @Prop({ type: Boolean, default: true })
  isPublic: boolean;

  @Prop({ type: Boolean, default: true })
  isActive: boolean;

  @Prop({ type: Boolean, default: false })
  isVerified: boolean;
}

export const OrganizationSchema = SchemaFactory.createForClass(Organization);

// Create indexes
OrganizationSchema.index({ name: 1 });
OrganizationSchema.index({ ownerUserId: 1 });
OrganizationSchema.index({ kybStatus: 1 });
OrganizationSchema.index({ parentOrganizationId: 1 });
OrganizationSchema.index({ blockchainOrgId: 1 });
