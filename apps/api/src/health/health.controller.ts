import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { Public } from '../auth/public.decorator';
import { type HealthReport, HealthService } from './health.service';

/** The part of the HTTP response this controller needs. */
interface StatusSettable {
  status(code: number): unknown;
}

/** Public: uptime monitors and the load balancer call it without a token. */
@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  /** 200 when Postgres and Redis both answer, 503 otherwise. */
  @Get()
  async check(@Res({ passthrough: true }) res: StatusSettable): Promise<HealthReport> {
    const report = await this.health.check();
    res.status(report.status === 'ok' ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);
    return report;
  }
}
