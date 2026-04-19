import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BlockchainSyncService } from './blockchain-sync.service';
import {
  BlockchainSync,
  BlockchainSyncSchema,
} from './schemas/blockchain-sync.schema';
import { OrganizationMember, OrganizationMemberSchema } from '../organizations/schemas/organization-member.schema';
import { Web3Module } from '../web3/web3.module';
import { IdentitiesModule } from '../identities/identities.module';
import { CredentialsModule } from '../credentials/credentials.module';
import { OrganizationsModule } from '../organizations/organizations.module';
import { TimelinesModule } from '../timelines/timelines.module';
import { TransactionsModule } from '../transactions/transactions.module';
import { ActivityModule } from '../activity/activity.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AdminAlertService } from '../common/services/admin-alert.service';
import { WebsocketModule } from '../websocket/websocket.module';
import { UsersModule } from '../users/users.module';
import { EmailModule } from '../email/email.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: BlockchainSync.name, schema: BlockchainSyncSchema },
      { name: OrganizationMember.name, schema: OrganizationMemberSchema },
    ]),
    Web3Module,
    IdentitiesModule,
    CredentialsModule,
    OrganizationsModule,
    TimelinesModule,
    TransactionsModule,
    ActivityModule,
    NotificationsModule,
    WebsocketModule,
    UsersModule,
    EmailModule,
  ],
  providers: [BlockchainSyncService, AdminAlertService],
  exports: [BlockchainSyncService],
})
export class BlockchainSyncModule {}
