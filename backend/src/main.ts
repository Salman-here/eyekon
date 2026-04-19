import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';
import { ConfigService } from '@nestjs/config';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const configService = app.get(ConfigService);

  // Use Winston logger
  const logger = app.get(WINSTON_MODULE_NEST_PROVIDER);
  app.useLogger(logger);

  // Enable CORS - allow multiple frontend origins
  const allowedOrigins = [
    'http://localhost:5173',
    'http://localhost:8080',
    'http://localhost:3000',
    'http://localhost:4173',
    'http://localhost:3001',
    'https://testnet.eyekonit.com',
    process.env.FRONTEND_URL,
  ].filter(Boolean);

  app.enableCors({
    origin: (origin, callback) => {
      // Allow requests with no origin (like mobile apps, curl requests, or Vercel services)
      if (!origin) {
        return callback(null, true);
      }
      
      // Allow exact matches
      if (allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      
      // Allow Vercel preview deployments (*.vercel.app)
      if (origin.endsWith('.vercel.app')) {
        return callback(null, true);
      }
      
      // Allow Vercel internal services
      if (origin.includes('vercel')) {
        return callback(null, true);
      }
      
      // Allow localhost on any port
      if (origin.startsWith('http://localhost:') || origin.startsWith('https://localhost:')) {
        return callback(null, true);
      }
      
      // Log rejected origins for debugging
      console.warn(`CORS: Rejected origin: ${origin}`);
      callback(new Error('Not allowed by CORS'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Accept'],
    exposedHeaders: ['Content-Range', 'X-Content-Range'],
    maxAge: 86400, // 24 hours
  });

  // Enable validation pipes
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Set global prefix
  app.setGlobalPrefix('api');

  // Setup Swagger/OpenAPI documentation
  const config = new DocumentBuilder()
    .setTitle('EYEKON Platform API')
    .setDescription(
      'The EYEKON Platform API provides comprehensive endpoints for managing digital identities, credentials, and blockchain-based NFTs. This API enables organizations to mint identity NFTs, issue verifiable credentials, and manage user authentication with wallet integration.',
    )
    .setVersion('1.0')
    .addTag('Authentication', 'User authentication and wallet connection endpoints')
    .addTag('Users', 'User profile management and KYC verification')
    .addTag('Organizations', 'Organization management and team collaboration')
    .addTag('Identities', 'Identity NFT creation, minting, and management')
    .addTag('Timelines', 'Evolution identity timelines and chapter progression')
    .addTag('Credentials', 'Verifiable credential issuance and verification')
    .addTag('Invitations', 'Invitation management for identities and credentials')
    .addTag('Exclusive Content', 'Gated content for identity holders')
    .addTag('Transactions', 'Blockchain transaction history and monitoring')
    .addTag('Wallets', 'Wallet balance and management')
    .addTag('Activity', 'Platform activity feed')
    .addTag('Notifications', 'User notifications')
    .addTag('Analytics', 'Platform and organization analytics')
    .addTag('Health', 'System health checks')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        name: 'JWT',
        description: 'Enter JWT token',
        in: 'header',
      },
      'JWT-auth',
    )
    .addServer('http://localhost:3000', 'Local development server')
    .addServer('https://api.eyekon.io', 'Production server')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document, {
    customSiteTitle: 'EYEKON API Documentation',
    customfavIcon: 'https://eyekon.io/favicon.ico',
    customCss: '.swagger-ui .topbar { display: none }',
    swaggerOptions: {
      persistAuthorization: true,
      docExpansion: 'none',
      filter: true,
      showRequestDuration: true,
    },
  });

  const port = configService.get('PORT') || 3000;
  await app.listen(port);
  
  logger.log(`🚀 EYEKON Backend API running on http://localhost:${port}/api`);
  logger.log(`📚 API Documentation available at http://localhost:${port}/api/docs`);

  // Graceful shutdown handling
  const gracefulShutdown = async (signal: string) => {
    logger.log(`${signal} received. Starting graceful shutdown...`);
    
    try {
      // Close server and stop accepting new connections
      await app.close();
      logger.log('✅ Application closed successfully');
      process.exit(0);
    } catch (error) {
      logger.error('❌ Error during shutdown:', error);
      process.exit(1);
    }
  };

  // Handle termination signals
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  
  // Handle uncaught exceptions
  process.on('uncaughtException', (error) => {
    logger.error('Uncaught Exception:', error);
    gracefulShutdown('uncaughtException');
  });
  
  // Handle unhandled promise rejections
  process.on('unhandledRejection', (reason, promise) => {
    logger.error('Unhandled Rejection at:', promise, 'reason:', reason);
    gracefulShutdown('unhandledRejection');
  });
}
bootstrap();
