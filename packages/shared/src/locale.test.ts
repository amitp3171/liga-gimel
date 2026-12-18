import { describe, expect, it } from 'vitest';
import { localeSchema } from './locale';

describe('localeSchema', () => {
  it.each(['he', 'en'])('accepts %s', (value) => {
    expect(localeSchema.parse(value)).toBe(value);
  });

  it.each(['fr', 'HE', '', null, undefined, 1])('rejects %j', (value) => {
    expect(localeSchema.safeParse(value).success).toBe(false);
  });
});
