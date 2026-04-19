import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { TimelinesService } from './timelines.service';
import { TimelinesController } from './timelines.controller';
import { Timeline, TimelineSchema } from './schemas/timeline.schema';
import { OrganizationsModule } from '../organizations/organizations.module';
import { IdentitiesModule } from '../identities/identities.module';
import { Web3Module } from '../web3/web3.module';
import { TransactionsModule } from '../transactions/transactions.module';
import { EmailModule } from '../email/email.module';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Timeline.name, schema: TimelineSchema },
    ]),
    OrganizationsModule,
    forwardRef(() => IdentitiesModule),
    Web3Module,
    TransactionsModule,
    EmailModule,
    UsersModule,
  ],
  controllers: [TimelinesController],
  providers: [TimelinesService],
  exports: [TimelinesService],
})
export class TimelinesModule {}
