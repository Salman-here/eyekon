import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  UseGuards,
  Request,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
} from '@nestjs/swagger';
import { TimelinesService } from './timelines.service';
import { CreateTimelineDto } from './dto/create-timeline.dto';
import { UpdateTimelineDto } from './dto/update-timeline.dto';
import { AddChapterDto } from './dto/add-chapter.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Public } from '../auth/decorators/public.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { User } from '../auth/schemas/user.schema';

@ApiTags('timelines')
@Controller('timelines')
@UseGuards(JwtAuthGuard)
export class TimelinesController {
  constructor(private readonly timelinesService: TimelinesService) {}

  @Post()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a new timeline' })
  @ApiResponse({ status: 201, description: 'Timeline created successfully' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  async create(
    @Body() createTimelineDto: CreateTimelineDto,
    @CurrentUser() user: User,
  ) {
    return this.timelinesService.create(createTimelineDto, user._id.toString());
  }

  @Get()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get all timelines (user must be member of organization)' })
  @ApiQuery({ name: 'organizationId', required: false })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiResponse({ status: 200, description: 'Timelines retrieved successfully' })
  async findAll(
    @Query('organizationId') organizationId?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @CurrentUser() user?: User,
  ) {
    return this.timelinesService.findAll(
      organizationId,
      page || 1,
      limit || 20,
      user?._id.toString(),
    );
  }

  @Get('public/all')
  @Public()
  @ApiOperation({ summary: 'Get all public timelines (for explore page)' })
  @ApiQuery({ name: 'organizationId', required: false })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiResponse({ status: 200, description: 'Public timelines retrieved successfully' })
  async findAllPublic(
    @Query('organizationId') organizationId?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.timelinesService.findAllPublic(
      organizationId,
      page || 1,
      limit || 20,
    );
  }

  @Get(':id')
  @Public()
  @ApiOperation({ summary: 'Get timeline by ID with chapters' })
  @ApiResponse({ status: 200, description: 'Timeline retrieved successfully' })
  @ApiResponse({ status: 404, description: 'Timeline not found' })
  async findOne(@Param('id') id: string) {
    return this.timelinesService.findOneWithChapters(id);
  }

  @Patch(':id')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update timeline' })
  @ApiResponse({ status: 200, description: 'Timeline updated successfully' })
  @ApiResponse({ status: 404, description: 'Identity not found' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  async update(
    @Param('id') id: string,
    @Body() updateTimelineDto: UpdateTimelineDto,
    @CurrentUser() user: User,
  ) {
    return this.timelinesService.update(id, updateTimelineDto, user._id.toString());
  }

  @Post(':id/chapters')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Add chapter to timeline' })
  @ApiResponse({ status: 201, description: 'Chapter added successfully' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  async addChapter(
    @Param('id') id: string,
    @Body() addChapterDto: AddChapterDto,
    @CurrentUser() user: User,
  ) {
    return this.timelinesService.addChapter(id, addChapterDto, user._id.toString());
  }

  @Get(':id/progress/:address')
  @Public()
  @ApiOperation({ summary: 'Get user progress in timeline' })
  @ApiResponse({ status: 200, description: 'Progress retrieved successfully' })
  @ApiResponse({ status: 404, description: 'Timeline not found' })
  async getUserProgress(
    @Param('id') id: string,
    @Param('address') address: string,
  ) {
    return this.timelinesService.getUserProgress(id, address);
  }

  @Delete(':id')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete timeline' })
  @ApiResponse({ status: 204, description: 'Timeline deleted successfully' })
  @ApiResponse({ status: 404, description: 'Timeline not found' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  async remove(@Param('id') id: string, @CurrentUser() user: User) {
    await this.timelinesService.remove(id, user._id.toString());
  }

  // Blockchain endpoints
  @Post(':id/blockchain')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create timeline on blockchain' })
  @ApiResponse({ status: 200, description: 'Timeline created on blockchain successfully' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  async createOnBlockchain(
    @Param('id') id: string,
    @CurrentUser() user: User,
  ) {
    return this.timelinesService.createOnBlockchain(id, user._id.toString());
  }

  @Post(':id/chapters/blockchain')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Add chapter to timeline on blockchain' })
  @ApiResponse({ status: 200, description: 'Chapter added on blockchain successfully' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  async addChapterOnBlockchain(
    @Param('id') id: string,
    @Body() addChapterDto: AddChapterDto,
    @CurrentUser() user: User,
  ) {
    return this.timelinesService.addChapterOnBlockchain(id, addChapterDto, user._id.toString());
  }

  @Patch(':id/blockchain')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update timeline on blockchain' })
  @ApiResponse({ status: 200, description: 'Timeline updated on blockchain successfully' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  async updateOnBlockchain(
    @Param('id') id: string,
    @Body() updateTimelineDto: UpdateTimelineDto,
    @CurrentUser() user: User,
  ) {
    return this.timelinesService.updateOnBlockchain(id, updateTimelineDto, user._id.toString());
  }

  @Get(':id/blockchain-status')
  @Public()
  @ApiOperation({ summary: 'Get timeline blockchain status' })
  @ApiResponse({ status: 200, description: 'Blockchain status retrieved successfully' })
  @ApiResponse({ status: 404, description: 'Timeline not found' })
  async getBlockchainStatus(@Param('id') id: string) {
    return this.timelinesService.getBlockchainStatus(id);
  }
}
