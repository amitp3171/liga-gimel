import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common';
import { toErrorResponseBody } from './all-exceptions.filter';

const requestId = '0193f4a2-7b1c-7def-8a90-123456789abc';

describe('toErrorResponseBody', () => {
  it.each<[HttpException, number, string, string | string[]]>([
    [new NotFoundException('Match not found'), 404, 'Not Found', 'Match not found'],
    [new ConflictException(), 409, 'Conflict', 'Conflict'],
    [
      new BadRequestException(['homeGoals must be >= 0']),
      400,
      'Bad Request',
      ['homeGoals must be >= 0'],
    ],
    [
      new HttpException('Too many', HttpStatus.TOO_MANY_REQUESTS),
      429,
      'Too Many Requests',
      'Too many',
    ],
  ])('keeps the status and message of %p', (exception, statusCode, error, message) => {
    expect(toErrorResponseBody(exception, requestId)).toEqual({
      statusCode,
      error,
      message,
      requestId,
    });
  });

  it('falls back to the exception message for an object response without one', () => {
    const exception = new HttpException({ detail: 'x' }, HttpStatus.FORBIDDEN);
    expect(toErrorResponseBody(exception, requestId).message).toBe(exception.message);
  });

  it.each([
    ['an Error', new Error('connect ECONNREFUSED 10.0.0.5:5432 password=secret')],
    ['a string', 'boom'],
    ['undefined', undefined],
  ])('hides the details of %s behind a generic 500', (_case, exception) => {
    const body = toErrorResponseBody(exception, requestId);

    expect(body).toEqual({
      statusCode: 500,
      error: 'Internal Server Error',
      message: 'Internal server error',
      requestId,
    });
    expect(JSON.stringify(body)).not.toMatch(/ECONNREFUSED|secret|boom|stack/);
  });

  it('allows a missing request ID', () => {
    expect(toErrorResponseBody(new NotFoundException(), undefined).requestId).toBeUndefined();
  });
});
