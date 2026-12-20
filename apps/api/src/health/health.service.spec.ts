import { probe } from './health.service';

describe('probe', () => {
  it('reports up when the check resolves', async () => {
    await expect(probe(() => Promise.resolve('ok'))).resolves.toBe('up');
  });

  it('reports down when the check rejects', async () => {
    await expect(probe(() => Promise.reject(new Error('refused')))).resolves.toBe('down');
  });

  it('reports down when the check does not finish in time', async () => {
    const never = () => new Promise<never>(() => undefined);
    await expect(probe(never, 20)).resolves.toBe('down');
  });
});
