import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { ScheduleModule } from '@nestjs/schedule';
import { WinstonModule } from 'nest-winston';
import { APP_GUARD, APP_FILTER } from '@nestjs/core';
import { ThrottlerGuard } from '@nestjs/throttler';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { getDatabaseConfig } from './config/database.config';
import { getLoggerConfig } from './config/logger.config';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { CacheConfigModule } from './common/cache/cache.module';
import { AuthModule } from './auth/auth.module';
import { CloudinaryModule } from './cloudinary/cloudinary.module';
import { IpfsModule } from './ipfs/ipfs.module';
import { Web3Module } from './web3/web3.module';
import { UsersModule } from './users/users.module';
import { OrganizationsModule } from './organizations/organizations.module';
import { NotificationsModule } from './notifications/notifications.module';
import { VerificationModule } from './verification/verification.module';
import { IdentitiesModule } from './identities/identities.module';
import { TimelinesModule } from './timelines/timelines.module';
import { CredentialsModule } from './credentials/credentials.module';
import { InvitationsModule } from './invitations/invitations.module';
import { ExclusiveContentModule } from './exclusive-content/exclusive-content.module';
import { TransactionsModule } from './transactions/transactions.module';
import { WalletsModule } from './wallets/wallets.module';
import { ActivityModule } from './activity/activity.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { BlockchainSyncModule } from './blockchain-sync/blockchain-sync.module';
import { PaymentSplitterModule } from './payment-splitter/payment-splitter.module';
import { HealthModule } from './health/health.module';
import { WebsocketModule } from './websocket/websocket.module';
import { ContactMessagesModule } from './contact-messages/contact-messages.module';
import { AdminModule } from './admin/admin.module';
import { EmailModule } from './email/email.module';
import { UploadModule } from './upload/upload.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: getDatabaseConfig,
      inject: [ConfigService],
    }),
    WinstonModule.forRoot(getLoggerConfig()),
    ScheduleModule.forRoot(),
    CacheConfigModule,
    EmailModule,
    AuthModule,
    CloudinaryModule,
    IpfsModule,
    Web3Module,
    UsersModule,
    AdminModule,
    OrganizationsModule,
    NotificationsModule,
    VerificationModule,
    IdentitiesModule,
    TimelinesModule,
    CredentialsModule,
    InvitationsModule,
    ExclusiveContentModule,
    TransactionsModule,
    WalletsModule,
    ActivityModule,
    AnalyticsModule,
    BlockchainSyncModule,
    PaymentSplitterModule,
    HealthModule,
    WebsocketModule,
    ContactMessagesModule,
    UploadModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_FILTER,
      useClass: HttpExceptionFilter,
    },
  ],
})
export class AppModule {}
