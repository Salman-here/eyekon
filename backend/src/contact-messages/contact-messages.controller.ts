import { Controller, Post, Get, Patch, Delete, Body, Param, UseGuards, ForbiddenException } from '@nestjs/common';
import { ContactMessagesService } from './contact-messages.service';
import { CreateContactMessageDto } from './dto/create-contact-message.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { User } from '../auth/schemas/user.schema';
import { OrganizationsService } from '../organizations/organizations.service';

@Controller('contact-messages')
export class ContactMessagesController {
  constructor(
    private readonly contactMessagesService: ContactMessagesService,
    private readonly organizationsService: OrganizationsService,
  ) {}

  @Post()
  async create(@Body() createDto: CreateContactMessageDto) {
    const message = await this.contactMessagesService.create(createDto);
    return {
      success: true,
      message: 'Contact message sent successfully',
      data: message,
    };
  }

  @Get('organization/:organizationId')
  @UseGuards(JwtAuthGuard)
  async findByOrganization(
    @Param('organizationId') organizationId: string,
    @CurrentUser() user: User,
  ) {
    // Check if user is a member of the organization
    const isMember = await this.organizationsService.isUserMember(
      organizationId,
      user._id.toString(),
    );

    if (!isMember) {
      throw new ForbiddenException(
        'You do not have permission to view messages for this organization',
      );
    }

    const messages = await this.contactMessagesService.findByOrganization(organizationId);
    return {
      success: true,
      data: messages,
      total: messages.length,
    };
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard)
  async findOne(@Param('id') id: string) {
    const message = await this.contactMessagesService.findById(id);
    return {
      success: true,
      data: message,
    };
  }

  @Patch(':id/read')
  @UseGuards(JwtAuthGuard)
  async markAsRead(@Param('id') id: string) {
    const message = await this.contactMessagesService.markAsRead(id);
    return {
      success: true,
      message: 'Message marked as read',
      data: message,
    };
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  async delete(@Param('id') id: string) {
    await this.contactMessagesService.delete(id);
    return {
      success: true,
      message: 'Contact message deleted',
    };
  }
}
