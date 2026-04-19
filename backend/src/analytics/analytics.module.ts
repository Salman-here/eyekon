import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';
import { Identity, IdentitySchema } from '../identities/schemas/identity.schema';
import {
  IdentityOwnership,
  IdentityOwnershipSchema,
} from '../identities/schemas/identity-ownership.schema';
import {
  CredentialType,
  CredentialTypeSchema,
} from '../credentials/schemas/credential-type.schema';
import {
  Credential,
  CredentialSchema,
} from '../credentials/schemas/credential.schema';
import {
  Transaction,
  TransactionSchema,
} from '../transactions/schemas/transaction.schema';
import { User, UserSchema } from '../auth/schemas/user.schema';
import {
  Organization,
  OrganizationSchema,
} from '../organizations/schemas/organization.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Identity.name, schema: IdentitySchema },
      { name: IdentityOwnership.name, schema: IdentityOwnershipSchema },
      { name: CredentialType.name, schema: CredentialTypeSchema },
      { name: Credential.name, schema: CredentialSchema },
      { name: Transaction.name, schema: TransactionSchema },
      { name: User.name, schema: UserSchema },
      { name: Organization.name, schema: OrganizationSchema },
    ]),
  ],
  controllers: [AnalyticsController],
  providers: [AnalyticsService],
  exports: [AnalyticsService],
})
export class AnalyticsModule {}
