import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiQuery } from '@nestjs/swagger';
import { WalletsService } from './wallets.service';

@ApiTags('wallets')
@Controller('wallets')
export class WalletsController {
  constructor(private readonly walletsService: WalletsService) {}

  @Get(':address/balance')
  @ApiOperation({ summary: 'Get wallet balance' })
  @ApiResponse({ status: 200, description: 'Balance retrieved successfully' })
  @ApiResponse({ status: 400, description: 'Invalid wallet address' })
  async getBalance(@Param('address') address: string) {
    return this.walletsService.getBalance(address);
  }

  @Get('balances')
  @ApiOperation({ summary: 'Get multiple wallet balances' })
  @ApiQuery({
    name: 'addresses',
    required: true,
    description: 'Comma-separated list of wallet addresses',
  })
  @ApiResponse({ status: 200, description: 'Balances retrieved successfully' })
  async getBalances(@Query('addresses') addresses: string) {
    const addressArray = addresses.split(',').map((addr) => addr.trim());
    return this.walletsService.getBalances(addressArray);
  }
}
