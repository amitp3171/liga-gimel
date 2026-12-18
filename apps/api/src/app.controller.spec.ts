import { Test } from '@nestjs/testing';
import { AppController } from './app.controller';
import { AppModule } from './app.module';

describe('AppController', () => {
  it('returns the API name and supported locales', async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();

    const controller = moduleRef.get(AppController);

    expect(controller.getInfo()).toEqual({ name: 'liga-gimel-api', locales: ['he', 'en'] });
    await moduleRef.close();
  });
});
