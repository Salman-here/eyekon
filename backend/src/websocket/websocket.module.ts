import { Module } from '@nestjs/common';
import { BlockchainGateway } from './websocket.gateway';

@Module({
  providers: [BlockchainGateway],
  exports: [BlockchainGateway],
})
export class WebsocketModule {}
