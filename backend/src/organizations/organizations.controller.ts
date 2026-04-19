import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseGuards,
  Query,
  HttpCode,
  HttpStatus,
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { OrganizationsService } from './organizations.service';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { UpdateOrganizationDto } from './dto/update-organization.dto';
import { AddMemberDto } from './dto/add-member.dto';
import { UpdateMemberRoleDto } from './dto/update-member-role.dto';
import { TransferOwnershipDto } from './dto/transfer-ownership.dto';
import { KybSubmissionDto } from './dto/kyb-submission.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { User } from '../auth/schemas/user.schema';
import { Public } from '../auth/decorators/public.decorator';

@Controller('organizations')
@UseGuards(JwtAuthGuard)
export class OrganizationsController {
  constructor(
    private readonly organizationsService: OrganizationsService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(
    @Body() createOrganizationDto: CreateOrganizationDto,
    @CurrentUser() user: User,
  ) {
    return this.organizationsService.create(
      createOrganizationDto,
      user._id.toString(),
    );
  }

  @Get()
  @Public() // Allow public access for explore page
  findAll(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('userId') userId?: string,
    @Query('public') isPublic?: string,
    @Query('all') showAll?: string,
    @CurrentUser() user?: User,
  ) {
    const pageNum = page ? parseInt(page, 10) : 1;
    const limitNum = limit ? parseInt(limit, 10) : 20;
    
    // If 'all' query param is set and user is admin, show all organizations
    if (showAll === 'true' && user && (user.role === 'admin' || user.role === 'superadmin')) {
      return this.organizationsService.findAll(pageNum, limitNum);
    }
    
    // If 'public' query param is set, show all public organizations
    if (isPublic === 'true') {
      return this.organizationsService.findAllPublic(pageNum, limitNum);
    }
    
    // Otherwise, filter by userId (user's organizations)
    // Use the authenticated user's ID if available, otherwise use the userId query param
    const userIdToFilter = user?._id?.toString() || userId;
    
    // If no user is authenticated and no userId provided, return empty result
    if (!userIdToFilter) {
      return {
        organizations: [],
        total: 0,
        page: pageNum,
        totalPages: 0,
      };
    }
    
    return this.organizationsService.findAll(pageNum, limitNum, userIdToFilter);
  }

  @Get(':id')
  @Public() // Allow public access to view organization details
  findOne(@Param('id') id: string, @CurrentUser() user?: User) {
    const userId = user?._id?.toString();
    return this.organizationsService.findOneWithMembers(id, userId);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() updateOrganizationDto: UpdateOrganizationDto,
    @CurrentUser() user: User,
  ) {
    return this.organizationsService.update(
      id,
      updateOrganizationDto,
      user._id.toString(),
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string, @CurrentUser() user: User) {
    return this.organizationsService.remove(id, user._id.toString());
  }

  @Post(':id/members')
  @HttpCode(HttpStatus.CREATED)
  addMember(
    @Param('id') id: string,
    @Body() addMemberDto: AddMemberDto,
    @CurrentUser() user: User,
  ) {
    return this.organizationsService.addMember(
      id,
      addMemberDto,
      user._id.toString(),
    );
  }

  /**
   * REMOVED: Direct member removal endpoint
   * 
   * BLOCKCHAIN-FIRST ARCHITECTURE:
   * Member removal is a permission operation and MUST go through blockchain.
   * 
   * Correct flow:
   * 1. Frontend calls AccessControl.removeOrganizationMember() on blockchain
   * 2. Transaction is confirmed
   * 3. MemberRemoved event is emitted
   * 4. Backend event listener updates database
   * 
   * This endpoint violated blockchain-first architecture by allowing direct
   * database updates without blockchain verification.
   * 
   * Frontend should use: AccessControl.removeOrganizationMember(orgId, memberAddress)
   */
  // @Delete(':id/members/:userId')
  // @HttpCode(HttpStatus.NO_CONTENT)
  // removeMember() - REMOVED - Use blockchain contract directly

  @Patch(':id/members/:userId/role')
  updateMemberRole(
    @Param('id') id: string,
    @Param('userId') userId: string,
    @Body() updateMemberRoleDto: UpdateMemberRoleDto,
    @CurrentUser() user: User,
  ) {
    return this.organizationsService.updateMemberRole(
      id,
      userId,
      updateMemberRoleDto.role,
      user._id.toString(),
    );
  }

  /**
   * REMOVED: Direct ownership transfer endpoint
   * 
   * BLOCKCHAIN-FIRST ARCHITECTURE:
   * Ownership transfer is a critical ownership operation and MUST go through blockchain.
   * 
   * Correct flow:
   * 1. Frontend calls AccessControl.transferOrganizationOwnership() on blockchain
   * 2. Transaction is confirmed
   * 3. OwnershipTransferred event is emitted
   * 4. Backend event listener updates database
   * 
   * This endpoint violated blockchain-first architecture by allowing direct
   * database updates without blockchain verification.
   * 
   * Frontend should use: AccessControl.transferOrganizationOwnership(orgId, newOwnerAddress)
   */
  // @Post(':id/transfer-ownership')
  // transferOwnership() - REMOVED - Use blockchain contract directly

  @Post(':id/sub-organizations')
  @HttpCode(HttpStatus.CREATED)
  createSubOrganization(
    @Param('id') id: string,
    @Body() createOrganizationDto: CreateOrganizationDto,
    @CurrentUser() user: User,
  ) {
    return this.organizationsService.createSubOrganization(
      id,
      createOrganizationDto,
      user._id.toString(),
    );
  }

  @Post(':id/kyb')
  submitKyb(
    @Param('id') id: string,
    @Body() kybSubmissionDto: KybSubmissionDto,
    @CurrentUser() user: User,
  ) {
    return this.organizationsService.submitKyb(
      id,
      kybSubmissionDto,
      user._id.toString(),
    );
  }

  @Post(':id/kyb/upload/:documentType')
  @UseInterceptors(FileInterceptor('file'))
  @HttpCode(HttpStatus.OK)
  async uploadKybDocument(
    @Param('id') id: string,
    @Param('documentType') documentType: 'registration' | 'tax' | 'address' | 'representative_id',
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: User,
  ) {
    return this.organizationsService.uploadKybDocument(
      id,
      documentType,
      file,
      user._id.toString(),
    );
  }

  @Get(':id/kyb-status')
  getKybStatus(@Param('id') id: string, @CurrentUser() user: User) {
    return this.organizationsService.getKybStatus(id, user._id.toString());
  }

  /**
   * Register organization on blockchain
   * 
   * @deprecated This endpoint is deprecated in blockchain-first architecture.
   * Organizations are now automatically registered on blockchain during creation.
   * This endpoint remains for backward compatibility and manual retry of failed registrations.
   */
  @Post(':id/register-blockchain')
  @HttpCode(HttpStatus.ACCEPTED)
  registerOnBlockchain(
    @Param('id') id: string,
    @Body('walletAddress') walletAddress: string,
    @CurrentUser() user: User,
  ) {
    return this.organizationsService.registerOnBlockchain(id, walletAddress);
  }

  /**
   * Get blockchain registration status
   */
  @Get(':id/blockchain-status')
  getBlockchainStatus(@Param('id') id: string, @CurrentUser() user: User) {
    return this.organizationsService.getBlockchainStatus(id, user._id.toString());
  }
}
