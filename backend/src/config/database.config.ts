import { ConfigService } from '@nestjs/config';
import { MongooseModuleOptions } from '@nestjs/mongoose';

export const getDatabaseConfig = (
  configService: ConfigService,
): MongooseModuleOptions => {
  return {
    uri: configService.get<string>('MONGODB_URI'),
    connectionFactory: (connection) => {
      connection.on('connected', () => {
        console.log('MongoDB connected successfully');
      });
      connection.on('error', (error) => {
        console.error('MongoDB connection error:', error);
      });
      connection.on('disconnected', () => {
        console.log('MongoDB disconnected');
      });
      return connection;
    },
    // Connection pooling settings
    maxPoolSize: 10,
    minPoolSize: 5,
    socketTimeoutMS: 45000,
    serverSelectionTimeoutMS: 5000,
    // Retry settings
    retryWrites: true,
    retryReads: true,
    // Force read from primary to avoid replica lag
    readPreference: 'primary',
  };
};
