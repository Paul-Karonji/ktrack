import {
  ArgumentsHost,
  BadRequestException,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
  PipeTransform,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { z } from 'zod';

export class ZodPipe<S extends z.ZodTypeAny> implements PipeTransform<unknown, z.output<S>> {
  constructor(private readonly schema: S) {}

  transform(value: unknown): z.output<S> {
    const parsed = this.schema.safeParse(value ?? {});
    if (parsed.success) return parsed.data;
    const message = parsed.error.issues.map((i) => i.message).join('; ');
    throw new BadRequestException(message);
  }
}

/** Never sends internals to the client. */
@Catch()
export class SafeExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('Errors');

  catch(error: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    let status = 500;
    let message = 'Something went wrong on the server';
    if (error instanceof HttpException) {
      status = error.getStatus();
      const body = error.getResponse();
      const detail = typeof body === 'string' ? body : (body as { message?: string | string[] }).message;
      message = Array.isArray(detail) ? detail.join('; ') : (detail ?? error.message);
    } else if ((error as { type?: string }).type === 'entity.too.large') {
      status = 413;
      message = 'The request is too large';
    } else if ((error as { type?: string }).type === 'entity.parse.failed') {
      status = 400;
      message = 'The request body is not valid JSON';
    } else {
      this.logger.error(error instanceof Error ? (error.stack ?? error.message) : String(error));
    }
    if (!res.headersSent) res.status(status).json({ statusCode: status, message });
  }
}

/** One line per request: no query strings, bodies, cookies or user data. */
export function requestLog(req: Request, res: Response, next: NextFunction): void {
  const started = Date.now();
  const requestId = randomUUID();
  const path = req.path;
  res.setHeader('X-Request-Id', requestId);
  res.on('close', () => {
    new Logger('Http').log({ requestId, method: req.method, path, status: res.statusCode, ms: Date.now() - started });
  });
  next();
}
