import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { ApiError, ErrorCode } from '@cafe/shared';
import type { Response } from 'express';

const HTTP_STATUS: Record<ErrorCode, number> = {
  INVALID_INPUT: 400,
  BAD_IMAGE: 400,
  UNAUTHORIZED: 401,
  OUTSIDE_ZONE: 403,
  NOT_FOUND: 404,
  TABLE_NOT_FOUND: 404,
  NOT_ACCEPTING_ORDERS: 409,
  ITEM_UNAVAILABLE: 409,
  PRICE_CHANGED: 409,
  STATUS_CHANGED: 409,
  IN_USE: 409,
  TOO_MANY_REQUESTS: 429,
  TOO_MANY_OPEN_ORDERS: 429,
  INTERNAL: 500,
  TELEGRAM_FAILED: 502,
};

export class AppError extends Error {
  constructor(readonly code: ErrorCode, message: string) {
    super(message);
  }
}

@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly log = new Logger('Http');

  catch(error: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    let status = 500;
    let body: ApiError = { code: 'INTERNAL', message: 'Something went wrong' };
    if (error instanceof AppError) {
      status = HTTP_STATUS[error.code];
      body = { code: error.code, message: error.message };
    } else if (error instanceof HttpException) {
      status = error.getStatus();
      const code: ErrorCode = status === 404 ? 'NOT_FOUND' : status < 500 ? 'INVALID_INPUT' : 'INTERNAL';
      body = { code, message: error.message };
    } else {
      this.log.error(error instanceof Error ? (error.stack ?? error.message) : String(error));
    }
    if (!res.headersSent) res.status(status).json(body);
  }
}
