import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  Request,
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
  ApiConsumes,
} from '@nestjs/swagger';
import { ExclusiveContentService } from './exclusive-content.service';
import { CreateExclusiveContentDto } from './dto/create-exclusive-content.dto';
import { UpdateExclusiveContentDto } from './dto/update-exclusive-content.dto';
import { VerifyAccessDto } from './dto/verify-access.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { User } from '../auth/schemas/user.schema';

@ApiTags('exclusive-content')
@Controller('content')
export class ExclusiveContentController {
  constructor(private readonly contentService: ExclusiveContentService) {}

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Create exclusive content' })
  @ApiResponse({ status: 201, description: 'Content created successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  async create(
    @Body() createContentDto: CreateExclusiveContentDto,
    @CurrentUser() user: User,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.contentService.create(createContentDto, user._id.toString(), file);
  }

  @Get()
  @ApiOperation({ summary: 'List exclusive content with filters' })
  @ApiQuery({ name: 'identityId', required: false })
  @ApiQuery({ name: 'timelineId', required: false })
  @ApiQuery({ name: 'organizationId', required: false })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiResponse({ status: 200, description: 'Content retrieved successfully' })
  async findAll(
    @Query('identityId') identityId?: string,
    @Query('timelineId') timelineId?: string,
    @Query('organizationId') organizationId?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.contentService.findAll({
      identityId,
      timelineId,
      organizationId,
      page,
      limit,
    });
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get exclusive content with access check' })
  @ApiResponse({ status: 200, description: 'Content retrieved successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'Content not found' })
  async findOne(@Param('id') id: string, @CurrentUser() user: User) {
    return this.contentService.getContentWithAccessCheck(id, user._id.toString());
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Update exclusive content' })
  @ApiResponse({ status: 200, description: 'Content updated successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Content not found' })
  async update(
    @Param('id') id: string,
    @Body() updateContentDto: UpdateExclusiveContentDto,
    @CurrentUser() user: User,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.contentService.update(
      id,
      updateContentDto,
      user._id.toString(),
      file,
    );
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Delete exclusive content' })
  @ApiResponse({ status: 200, description: 'Content deleted successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Content not found' })
  async remove(@Param('id') id: string, @CurrentUser() user: User) {
    await this.contentService.remove(id, user._id.toString());
    return { success: true };
  }

  @Post(':id/verify-access')
  @ApiOperation({ summary: 'Verify user access to content' })
  @ApiResponse({ status: 200, description: 'Access verification result' })
  @ApiResponse({ status: 404, description: 'Content not found' })
  async verifyAccess(
    @Param('id') id: string,
    @Body() verifyAccessDto: VerifyAccessDto,
  ) {
    return this.contentService.verifyAccess(id, verifyAccessDto.userAddress);
  }
}
