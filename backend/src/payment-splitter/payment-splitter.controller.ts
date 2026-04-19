import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  Query,
  UseGuards,
  Request,
} from '@nestjs/common';
import { PaymentSplitterService } from './payment-splitter.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@Controller('payment-splitter')
@UseGuards(JwtAuthGuard)
export class PaymentSplitterController {
  constructor(
    private readonly paymentSplitterService: PaymentSplitterService,
  ) {}

  @Post('configure')
  async configureRoyalty(
    @Body()
    body: {
      identityId: string;
      royaltyPercentage: number;
      recipients: string[];
      percentages: number[];
    },
    @Request() req: any,
  ) {
    return this.paymentSplitterService.configureRoyalty(
      body.identityId,
      body.royaltyPercentage,
      body.recipients,
      body.percentages,
      req.user.userId,
    );
  }

  @Get('royalty-info/:identityId')
  async getRoyaltyInfo(
    @Param('identityId') identityId: string,
    @Query('salePrice') salePrice: string,
  ) {
    return this.paymentSplitterService.getRoyaltyInfo(identityId, salePrice);
  }

  @Get('pending-withdrawal/:identityId')
  async getPendingWithdrawal(
    @Param('identityId') identityId: string,
    @Query('recipient') recipient: string,
  ) {
    const amount = await this.paymentSplitterService.getPendingWithdrawal(
      identityId,
      recipient,
    );
    return { amount };
  }

  @Get('total-pending-withdrawals')
  async getTotalPendingWithdrawals(
    @Query('recipient') recipient: string,
    @Query('identityIds') identityIds: string,
  ) {
    const ids = identityIds.split(',');
    const total = await this.paymentSplitterService.getTotalPendingWithdrawals(
      recipient,
      ids,
    );
    return { total };
  }

  @Post('withdraw/:identityId')
  async withdraw(
    @Param('identityId') identityId: string,
    @Body() body: { userAddress: string },
  ) {
    return this.paymentSplitterService.withdraw(
      identityId,
      body.userAddress,
    );
  }

  @Post('withdraw-all')
  async withdrawAll(
    @Body() body: { identityIds: string[]; userAddress: string },
  ) {
    return this.paymentSplitterService.withdrawAll(
      body.identityIds,
      body.userAddress,
    );
  }

  @Get('splits/:identityId')
  async getSplits(@Param('identityId') identityId: string) {
    return this.paymentSplitterService.getSplits(identityId);
  }

  @Get('is-configured/:identityId')
  async isRoyaltyConfigured(@Param('identityId') identityId: string) {
    const isConfigured = await this.paymentSplitterService.isRoyaltyConfigured(
      identityId,
    );
    return { isConfigured };
  }

  @Get('royalty-percentage/:identityId')
  async getRoyaltyPercentage(@Param('identityId') identityId: string) {
    const percentage = await this.paymentSplitterService.getRoyaltyPercentage(
      identityId,
    );
    return { percentage };
  }
}
