import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
  Body,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AdminGuard } from '../auth/guards/admin.guard';
import { AdminService } from './admin.service';
import { BlockchainSyncService } from '../blockchain-sync/blockchain-sync.service';

@Controller('admin')
@UseGuards(JwtAuthGuard, AdminGuard)
export class AdminController {
  constructor(
    private readonly adminService: AdminService,
    private readonly blockchainSyncService: BlockchainSyncService,
  ) { }

  @Get('users')
  async getAllUsers(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const pageNum = page ? parseInt(page, 10) : 1;
    const limitNum = limit ? parseInt(limit, 10) : 20;
    return this.adminService.getAllUsers(pageNum, limitNum);
  }

  @Post('users/:id/suspend')
  @HttpCode(HttpStatus.OK)
  async suspendUser(@Param('id') id: string) {
    return this.adminService.suspendUser(id);
  }

  @Post('users/:id/activate')
  @HttpCode(HttpStatus.OK)
  async activateUser(@Param('id') id: string) {
    return this.adminService.activateUser(id);
  }

  @Delete('users/:id')
  @HttpCode(HttpStatus.OK)
  async deleteUser(@Param('id') id: string) {
    return this.adminService.deleteUser(id);
  }

  @Get('organizations')
  async getAllOrganizations(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const pageNum = page ? parseInt(page, 10) : 1;
    const limitNum = limit ? parseInt(limit, 10) : 20;
    return this.adminService.getAllOrganizations(pageNum, limitNum);
  }

  @Post('organizations/:id/verify')
  @HttpCode(HttpStatus.OK)
  async verifyOrganization(@Param('id') id: string) {
    return this.adminService.verifyOrganization(id);
  }

  @Post('organizations/:id/suspend')
  @HttpCode(HttpStatus.OK)
  async suspendOrganization(@Param('id') id: string) {
    return this.adminService.suspendOrganization(id);
  }

  @Post('organizations/:id/activate')
  @HttpCode(HttpStatus.OK)
  async activateOrganization(@Param('id') id: string) {
    return this.adminService.activateOrganization(id);
  }

  @Delete('organizations/:id')
  @HttpCode(HttpStatus.OK)
  async deleteOrganization(@Param('id') id: string) {
    return this.adminService.deleteOrganization(id);
  }

  @Get('stats')
  async getStats() {
    return this.adminService.getStats();
  }

  @Get('identities')
  async getAllIdentities(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const pageNum = page ? parseInt(page, 10) : 1;
    const limitNum = limit ? parseInt(limit, 10) : 20;
    return this.adminService.getAllIdentities(pageNum, limitNum);
  }

  @Post('identities/:id/suspend')
  @HttpCode(HttpStatus.OK)
  async suspendIdentity(@Param('id') id: string) {
    return this.adminService.suspendIdentity(id);
  }

  @Post('identities/:id/activate')
  @HttpCode(HttpStatus.OK)
  async activateIdentity(@Param('id') id: string) {
    return this.adminService.activateIdentity(id);
  }

  @Delete('identities/:id')
  @HttpCode(HttpStatus.OK)
  async deleteIdentity(@Param('id') id: string) {
    return this.adminService.deleteIdentity(id);
  }

  // ─── Blockchain Sync Management ──────────────────────────────────────────

  /**
   * GET /admin/blockchain-sync/status
   * Returns the current sync state for all contracts plus the circuit breaker
   * state. Use this to quickly see whether syncing is healthy.
   */
  @Get('blockchain-sync/status')
  async getBlockchainSyncStatus() {
    const syncStates = await this.blockchainSyncService.getAllSyncStates();
    const circuitBreakerOpen = this.blockchainSyncService['web3Service']?.isCircuitBreakerOpen?.() ?? null;
    return {
      circuitBreakerOpen,
      contracts: syncStates
        .filter((s) => !(s.metadata as any)?.isLock)
        .map((s) => ({
          contractType: s.contractType,
          contractAddress: s.contractAddress,
          lastSyncedBlock: s.lastSyncedBlock,
          lastSyncedAt: s.lastSyncedAt,
          status: s.status,
          errorCount: s.errorCount,
          lastError: s.lastError,
          totalEventsSynced: s.totalEventsSynced,
        })),
    };
  }

  /**
   * POST /admin/blockchain-sync/reset
   * Fast-forwards ALL contract sync positions to the current block number.
   * Use this when the sync is stuck due to a circuit breaker storm or when
   * you want to resume from the chain tip without replaying old blocks.
   */
  @Post('blockchain-sync/reset')
  @HttpCode(HttpStatus.OK)
  async resetBlockchainSync() {
    const result = await this.blockchainSyncService.resetSyncToCurrentBlock();
    return {
      message: `Sync reset to block ${result.currentBlock}. ${result.contractsReset.length} contracts updated.`,
      ...result,
    };
  }
}
