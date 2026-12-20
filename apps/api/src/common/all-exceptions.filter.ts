import type { IncomingMessage } from 'node:http';
import { STATUS_CODES } from 'node:http';
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';

/** The shape of every error response the API sends. */
export interface ErrorResponseBody {
  statusCode: number;
  error: string;
  message: string | string[];
  requestId: string | undefined;
}

const INTERNAL_ERROR_MESSAGE = 'Internal server error';

/**
 * Shapes every error into {@link ErrorResponseBody}. HTTP exceptions keep their
 * status and message; anything else becomes a generic 500 and the real error is
 * logged server-side only, so stack traces and internals never reach clients.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(
    private readonly adapterHost: HttpAdapterHost,
    @InjectPinoLogger(AllExceptionsFilter.name) private readonly logger: PinoLogger,
  ) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<IncomingMessage>();
    const requestId = typeof request.id === 'string' ? request.id : undefined;

    const body = toErrorResponseBody(exception, requestId);
    if (body.statusCode >= 500) {
      this.logger.error({ err: exception }, 'Request failed');
    }

    this.adapterHost.httpAdapter.reply(http.getResponse(), body, body.statusCode);
  }
}

export function toErrorResponseBody(
  exception: unknown,
  requestId: string | undefined,
): ErrorResponseBody {
  if (!(exception instanceof HttpException)) {
    const statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    return {
      statusCode,
      error: reasonPhrase(statusCode),
      message: INTERNAL_ERROR_MESSAGE,
      requestId,
    };
  }

  const statusCode = exception.getStatus();
  return {
    statusCode,
    error: reasonPhrase(statusCode),
    message: extractMessage(exception.getResponse(), exception.message),
    requestId,
  };
}

function reasonPhrase(statusCode: number): string {
  return STATUS_CODES[statusCode] ?? 'Error';
}

function extractMessage(response: string | object, fallback: string): string | string[] {
  if (typeof response === 'string') return response;
  if ('message' in response) {
    const { message } = response;
    if (typeof message === 'string') return message;
    if (Array.isArray(message) && message.every((m) => typeof m === 'string')) return message;
  }
  return fallback;
}
