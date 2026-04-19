import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { randomUUID } from 'crypto';

interface ErrorResponse {
  statusCode: number;
  timestamp: string;
  path: string;
  method: string;
  message: string | string[];
  error: string;
  errorCode: string;
  requestId: string;
  details?: any;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    // Generate unique request ID
    const requestId = randomUUID();

    // Determine status code and error details
    let status: number;
    let message: string | string[];
    let error: string;
    let errorCode: string;
    let details: any;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
        error = exception.name;
      } else if (typeof exceptionResponse === 'object') {
        const responseObj = exceptionResponse as any;
        message = responseObj.message || exception.message;
        error = responseObj.error || exception.name;
        details = responseObj.details;
      } else {
        message = exception.message;
        error = exception.name;
      }

      errorCode = this.getErrorCode(status, error);
    } else if (exception instanceof Error) {
      // Handle non-HTTP errors
      status = HttpStatus.INTERNAL_SERVER_ERROR;
      message = 'Internal server error';
      error = exception.name;
      errorCode = 'INTERNAL_SERVER_ERROR';

      // Log the full error for debugging
      this.logger.error(
        `Unhandled error: ${exception.message}`,
        exception.stack,
      );
    } else {
      // Handle unknown errors
      status = HttpStatus.INTERNAL_SERVER_ERROR;
      message = 'An unexpected error occurred';
      error = 'UnknownError';
      errorCode = 'UNKNOWN_ERROR';

      this.logger.error(`Unknown error type: ${JSON.stringify(exception)}`);
    }

    // Build error response
    const errorResponse: ErrorResponse = {
      statusCode: status,
      timestamp: new Date().toISOString(),
      path: request.url,
      method: request.method,
      message,
      error,
      errorCode,
      requestId,
    };

    if (details) {
      errorResponse.details = details;
    }

    // Log the error
    this.logError(request, errorResponse, exception);

    // Send response
    response.status(status).json(errorResponse);
  }

  /**
   * Get error code based on status and error name
   */
  private getErrorCode(status: number, error: string): string {
    const errorCodeMap: Record<number, string> = {
      400: 'BAD_REQUEST',
      401: 'UNAUTHORIZED',
      403: 'FORBIDDEN',
      404: 'NOT_FOUND',
      409: 'CONFLICT',
      422: 'UNPROCESSABLE_ENTITY',
      429: 'TOO_MANY_REQUESTS',
      500: 'INTERNAL_SERVER_ERROR',
      502: 'BAD_GATEWAY',
      503: 'SERVICE_UNAVAILABLE',
      504: 'GATEWAY_TIMEOUT',
    };

    // Ensure error is a string
    const errorString = typeof error === 'string' ? error : String(error || '');

    // Try to get a more specific error code from the error name
    if (errorString.includes('Validation')) {
      return 'VALIDATION_ERROR';
    }
    if (errorString.includes('NotFound')) {
      return 'RESOURCE_NOT_FOUND';
    }
    if (errorString.includes('Unauthorized')) {
      return 'AUTHENTICATION_FAILED';
    }
    if (errorString.includes('Forbidden')) {
      return 'PERMISSION_DENIED';
    }
    if (errorString.includes('Conflict')) {
      return 'RESOURCE_CONFLICT';
    }
    if (errorString.includes('Blockchain') || errorString.includes('Web3')) {
      return 'BLOCKCHAIN_ERROR';
    }
    if (errorString.includes('Database') || errorString.includes('Mongo')) {
      return 'DATABASE_ERROR';
    }
    if (errorString.includes('IPFS')) {
      return 'IPFS_ERROR';
    }
    if (errorString.includes('Cloudinary')) {
      return 'STORAGE_ERROR';
    }

    return errorCodeMap[status] || 'UNKNOWN_ERROR';
  }

  /**
   * Log error with context
   */
  private logError(
    request: Request,
    errorResponse: ErrorResponse,
    exception: unknown,
  ) {
    const { method, url, ip, headers } = request;
    const userAgent = headers['user-agent'] || 'unknown';

    const logContext = {
      requestId: errorResponse.requestId,
      method,
      url,
      ip,
      userAgent,
      statusCode: errorResponse.statusCode,
      errorCode: errorResponse.errorCode,
      message: errorResponse.message,
    };

    if (errorResponse.statusCode >= 500) {
      this.logger.error(
        `Server Error: ${JSON.stringify(logContext)}`,
        exception instanceof Error ? exception.stack : undefined,
      );
    } else if (errorResponse.statusCode >= 400) {
      this.logger.warn(`Client Error: ${JSON.stringify(logContext)}`);
    }
  }
}
