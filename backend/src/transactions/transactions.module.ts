import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { TransactionsController } from './transactions.controller';
import { TransactionsService } from './transactions.service';
import { TransactionMonitorService } from './transaction-monitor.service';
import { Transaction, TransactionSchema } from './schemas/transaction.schema';
import { Web3Module } from '../web3/web3.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Transaction.name, schema: TransactionSchema },
    ]),
    Web3Module,
  ],
  controllers: [TransactionsController],
  providers: [TransactionsService, TransactionMonitorService],
  exports: [TransactionsService],
})
export class TransactionsModule {}
