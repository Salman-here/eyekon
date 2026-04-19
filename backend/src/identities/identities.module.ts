import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { IdentitiesService } from './identities.service';
import { IdentitiesController } from './identities.controller';
import { Identity, IdentitySchema } from './schemas/identity.schema';
import {
  IdentityOwnership,
  IdentityOwnershipSchema,
} from './schemas/identity-ownership.schema';
import { User, UserSchema } from '../auth/schemas/user.schema';
import { IpfsModule } from '../ipfs/ipfs.module';
import { Web3Module } from '../web3/web3.module';
import { OrganizationsModule } from '../organizations/organizations.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { CacheConfigModule } from '../common/cache/cache.module';
import { TransactionsModule } from '../transactions/transactions.module';
import { EmailModule } from '../email/email.module';
import { InvitationsModule } from '../invitations/invitations.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Identity.name, schema: IdentitySchema },
      { name: IdentityOwnership.name, schema: IdentityOwnershipSchema },
      { name: User.name, schema: UserSchema },
    ]),
    IpfsModule,
    Web3Module,
    OrganizationsModule,
    NotificationsModule,
    CacheConfigModule,
    TransactionsModule,
    EmailModule,
    forwardRef(() => InvitationsModule),
  ],
  controllers: [IdentitiesController],
  providers: [IdentitiesService],
  exports: [IdentitiesService],
})
export class IdentitiesModule {}
