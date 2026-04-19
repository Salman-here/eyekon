import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger } from '@nestjs/common';
import { Transaction } from '../transactions/schemas/transaction.schema';

@WebSocketGateway({
  cors: {
    origin: process.env.FRONTEND_URL || 'http://localhost:5173',
    credentials: true,
  },
  transports: ['websocket', 'polling'],
})
export class BlockchainGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(BlockchainGateway.name);
  private connectedClients = new Map<string, Socket>();

  afterInit(server: Server) {
    this.logger.log('WebSocket Gateway initialized');
  }

  handleConnection(client: Socket) {
    this.logger.log(`Client connected: ${client.id}`);
    this.connectedClients.set(client.id, client);
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected: ${client.id}`);
    this.connectedClients.delete(client.id);
  }

  /**
   * Emit transaction confirmed event
   */
  emitTransactionConfirmed(transaction: Transaction) {
    this.logger.log(
      `Emitting transaction confirmed: ${transaction.transactionHash}`,
    );

    this.server.emit('transaction:confirmed', {
      type: 'transaction_confirmed',
      transactionHash: transaction.transactionHash,
      entityId:
        transaction.organizationId?.toString() ||
        transaction.identityId?.toString() ||
        transaction.credentialId?.toString(),
      entityType: transaction.organizationId
        ? 'organization'
        : transaction.identityId
          ? 'identity'
          : 'credential',
      blockNumber: transaction.blockNumber,
      timestamp: transaction.timestamp,
      confirmations: transaction.confirmations,
    });
  }

  /**
   * Emit transaction failed event
   */
  emitTransactionFailed(transaction: Transaction) {
    this.logger.log(
      `Emitting transaction failed: ${transaction.transactionHash}`,
    );

    this.server.emit('transaction:failed', {
      type: 'transaction_failed',
      transactionHash: transaction.transactionHash,
      entityId:
        transaction.organizationId?.toString() ||
        transaction.identityId?.toString() ||
        transaction.credentialId?.toString(),
      entityType: transaction.organizationId
        ? 'organization'
        : transaction.identityId
          ? 'identity'
          : 'credential',
      blockNumber: transaction.blockNumber,
      timestamp: transaction.timestamp,
      error: transaction.errorMessage,
    });
  }

  /**
   * Emit organization registered event
   */
  emitOrganizationRegistered(data: {
    organizationId: string;
    name: string;
    transactionHash: string;
    blockNumber: number;
    blockchainId: number;
  }) {
    this.logger.log(
      `Emitting organization registered: ${data.organizationId}`,
    );

    this.server.emit('blockchain:event', {
      type: 'organization_registered',
      transactionHash: data.transactionHash,
      entityId: data.organizationId,
      entityType: 'organization',
      blockNumber: data.blockNumber,
      timestamp: new Date(),
      data: {
        name: data.name,
        blockchainId: data.blockchainId,
      },
    });
  }

  /**
   * Emit identity minted event
   */
  emitIdentityMinted(data: {
    identityId: string;
    name: string;
    transactionHash: string;
    blockNumber: number;
    tokenId: number;
  }) {
    this.logger.log(`Emitting identity minted: ${data.identityId}`);

    this.server.emit('blockchain:event', {
      type: 'identity_minted',
      transactionHash: data.transactionHash,
      entityId: data.identityId,
      entityType: 'identity',
      blockNumber: data.blockNumber,
      timestamp: new Date(),
      data: {
        name: data.name,
        tokenId: data.tokenId,
      },
    });
  }

  /**
   * Emit credential issued event
   */
  emitCredentialIssued(data: {
    credentialId: string;
    identityId: string;
    transactionHash: string;
    blockNumber: number;
    credentialHash: string;
  }) {
    this.logger.log(`Emitting credential issued: ${data.credentialId}`);

    this.server.emit('blockchain:event', {
      type: 'credential_issued',
      transactionHash: data.transactionHash,
      entityId: data.credentialId,
      entityType: 'credential',
      blockNumber: data.blockNumber,
      timestamp: new Date(),
      data: {
        identityId: data.identityId,
        credentialHash: data.credentialHash,
      },
    });
  }

  /**
   * Emit member added event
   */
  emitMemberAdded(data: {
    organizationId: string;
    memberAddress: string;
    transactionHash: string;
    blockNumber: number;
    role: string;
  }) {
    this.logger.log(
      `Emitting member added to org: ${data.organizationId}`,
    );

    this.server.emit('blockchain:event', {
      type: 'member_added',
      transactionHash: data.transactionHash,
      entityId: data.organizationId,
      entityType: 'organization',
      blockNumber: data.blockNumber,
      timestamp: new Date(),
      data: {
        memberAddress: data.memberAddress,
        role: data.role,
      },
    });
  }

  /**
   * Emit ownership transferred event
   */
  emitOwnershipTransferred(data: {
    organizationId: string;
    fromAddress: string;
    toAddress: string;
    transactionHash: string;
    blockNumber: number;
  }) {
    this.logger.log(
      `Emitting ownership transferred: ${data.organizationId}`,
    );

    this.server.emit('blockchain:event', {
      type: 'ownership_transferred',
      transactionHash: data.transactionHash,
      entityId: data.organizationId,
      entityType: 'organization',
      blockNumber: data.blockNumber,
      timestamp: new Date(),
      data: {
        fromAddress: data.fromAddress,
        toAddress: data.toAddress,
      },
    });
  }

  /**
   * Get connected clients count
   */
  getConnectedClientsCount(): number {
    return this.connectedClients.size;
  }
}
