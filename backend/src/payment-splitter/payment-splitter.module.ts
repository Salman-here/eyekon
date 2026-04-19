import { Module, forwardRef } from '@nestjs/common';
import { PaymentSplitterService } from './payment-splitter.service';
import { PaymentSplitterController } from './payment-splitter.controller';
import { Web3Module } from '../web3/web3.module';
import { TransactionsModule } from '../transactions/transactions.module';
import { IdentitiesModule } from '../identities/identities.module';

@Module({
  imports: [
    Web3Module,
    TransactionsModule,
    forwardRef(() => IdentitiesModule),
  ],
  controllers: [PaymentSplitterController],
  providers: [PaymentSplitterService],
  exports: [PaymentSplitterService],
})
export class PaymentSplitterModule {}
