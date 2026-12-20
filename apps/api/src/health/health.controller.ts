import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { type HealthReport, HealthService } from './health.service';

/** The part of the HTTP response this controller needs. */
interface StatusSettable {
  status(code: number): unknown;
}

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
