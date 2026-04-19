import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { OrganizationsService } from './organizations.service';
import { OrganizationsController } from './organizations.controller';
import {
  Organization,
  OrganizationSchema,
} from './schemas/organization.schema';
import {
  OrganizationMember,
  OrganizationMemberSchema,
} from './schemas/organization-member.schema';
import { CacheConfigModule } from '../common/cache/cache.module';
import { Identity, IdentitySchema } from '../identities/schemas/identity.schema';
import { Credential, CredentialSchema } from '../credentials/schemas/credential.schema';
import { User, UserSchema } from '../auth/schemas/user.schema';
import { Web3Module } from '../web3/web3.module';
import { TransactionsModule } from '../transactions/transactions.module';
import { CloudinaryModule } from '../cloudinary/cloudinary.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Organization.name, schema: OrganizationSchema },
      { name: OrganizationMember.name, schema: OrganizationMemberSchema },
      { name: Identity.name, schema: IdentitySchema },
      { name: Credential.name, schema: CredentialSchema },
      { name: User.name, schema: UserSchema },
    ]),
    CacheConfigModule,
    Web3Module,
    TransactionsModule,
    CloudinaryModule,
  ],
  controllers: [OrganizationsController],
  providers: [OrganizationsService],
  exports: [OrganizationsService],
})
export class OrganizationsModule {}
