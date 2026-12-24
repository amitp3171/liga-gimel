import { BadRequestException } from '@nestjs/common';
import { registerSchema } from '@liga-gimel/shared';
import { ZodValidationPipe } from './zod-validation.pipe';

describe('ZodValidationPipe', () => {
  const pipe = new ZodValidationPipe(registerSchema);

  it('returns the parsed, normalized value', () => {
    expect(
      pipe.transform({ email: ' Dana@Example.com', password: 'long enough', displayName: 'Dana' }),
    ).toEqual({ email: 'dana@example.com', password: 'long enough', displayName: 'Dana' });
  });

  it('rejects with one message per problem, naming the field', () => {
    const error = captureError(() =>
      pipe.transform({ email: 'nope', password: 'short', displayName: 'Dana' }),
    );
    expect(error.getStatus()).toBe(400);
    const { message } = error.getResponse() as { message: string[] };
    expect(message).toHaveLength(2);
    expect(message[0]).toMatch(/^email: /);
    expect(message[1]).toMatch(/^password: /);
  });

  it('never echoes the submitted value', () => {
    const password = 'shrt';
    const error = captureError(() =>
      pipe.transform({ email: 'dana@example.com', password, displayName: 'Dana' }),
    );
    expect(JSON.stringify(error.getResponse())).not.toContain(password);
  });

  it('names the body when it is missing', () => {
    const error = captureError(() => pipe.transform(undefined));
    expect((error.getResponse() as { message: string[] }).message[0]).toMatch(/^body: /);
  });
});

function captureError(fn: () => unknown): BadRequestException {
  try {
    fn();
  } catch (error) {
    if (error instanceof BadRequestException) return error;
    throw error;
  }
  throw new Error('Expected BadRequestException to be thrown');
}
