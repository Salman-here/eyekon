import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { TransactionsService } from './transactions.service';

@Injectable()
export class TransactionMonitorService {
  private readonly logger = new Logger(TransactionMonitorService.name);

  constructor(private readonly transactionsService: TransactionsService) {}

  /**
   * Monitor pending transactions every 30 seconds (optimized for paid plan)
   */
  @Cron('*/30 * * * * *') // Every 30 seconds
  async handlePendingTransactions() {
    this.logger.log('Starting transaction monitoring job...');

    try {
      const result =
        await this.transactionsService.monitorPendingTransactions();

      this.logger.log(
        `Transaction monitoring complete: ${result.updated} updated, ${result.failed} failed`,
      );
    } catch (error) {
      this.logger.error(
        `Transaction monitoring failed: ${error.message}`,
        error.stack,
      );
    }
  }

  /**
   * Retry failed transactions every 5 minutes
   */
  @Cron(CronExpression.EVERY_5_MINUTES)
  async handleFailedTransactions() {
    this.logger.log('Starting failed transaction retry job...');

    try {
      // This would need to be implemented to track which transactions to retry
      // For now, we'll just log that the job ran
      this.logger.log('Failed transaction retry job complete');
    } catch (error) {
      this.logger.error(
        `Failed transaction retry failed: ${error.message}`,
        error.stack,
      );
    }
  }
}
