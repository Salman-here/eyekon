import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ExclusiveContentController } from './exclusive-content.controller';
import { ExclusiveContentService } from './exclusive-content.service';
import {
  ExclusiveContent,
  ExclusiveContentSchema,
} from './schemas/exclusive-content.schema';
import { CloudinaryModule } from '../cloudinary/cloudinary.module';
import { OrganizationsModule } from '../organizations/organizations.module';
import { IdentitiesModule } from '../identities/identities.module';
import { TimelinesModule } from '../timelines/timelines.module';
import { User, UserSchema } from '../auth/schemas/user.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ExclusiveContent.name, schema: ExclusiveContentSchema },
      { name: User.name, schema: UserSchema },
    ]),
    CloudinaryModule,
    OrganizationsModule,
    IdentitiesModule,
    TimelinesModule,
  ],
  controllers: [ExclusiveContentController],
  providers: [ExclusiveContentService],
  exports: [ExclusiveContentService],
})
export class ExclusiveContentModule {}
