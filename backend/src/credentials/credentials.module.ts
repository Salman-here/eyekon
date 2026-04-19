import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CredentialsService } from './credentials.service';
import { CredentialsProfessionalService } from './credentials-professional.service';
import { CredentialsController } from './credentials.controller';
import {
  CredentialType,
  CredentialTypeSchema,
} from './schemas/credential-type.schema';
import { Credential, CredentialSchema } from './schemas/credential.schema';
import { Web3Module } from '../web3/web3.module';
import { OrganizationsModule } from '../organizations/organizations.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { TransactionsModule } from '../transactions/transactions.module';
import { UsersModule } from '../users/users.module';
import { EmailModule } from '../email/email.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: CredentialType.name, schema: CredentialTypeSchema },
      { name: Credential.name, schema: CredentialSchema },
    ]),
    Web3Module,
    OrganizationsModule,
    NotificationsModule,
    TransactionsModule,
    UsersModule,
    EmailModule,
  ],
  controllers: [CredentialsController],
  providers: [CredentialsService, CredentialsProfessionalService],
  exports: [CredentialsService, CredentialsProfessionalService],
})
export class CredentialsModule {}
