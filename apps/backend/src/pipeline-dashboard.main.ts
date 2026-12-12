import { NestFactory } from '@nestjs/core';
import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { PipelineDashboardAppModule } from './pipeline-dashboard-app.module';

async function bootstrap() {
  process.env.PIPELINE_DASHBOARD_READ_ONLY = 'true';
  process.env.PIPELINE_DASHBOARD_LOCAL_ONLY = 'true';
  const app = await NestFactory.create(PipelineDashboardAppModule);
  const config = app.get(ConfigService);
  const port = config.get<number>('port') || 3000;

  app.use(helmet());
  app.enableCors({
    origin: ['http://127.0.0.1:4200', 'http://localhost:4200', 'http://127.0.0.1:4201', 'http://localhost:4201'],
    credentials: false,
  });
  app.use(rateLimit({ windowMs: 60_000, max: 120 }));
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.getHttpAdapter().getInstance().get('/health', (_request, response) => {
    response.status(200).json({ status: 'ok', mode: 'read-only-dashboard' });
  });

  await app.listen(port, '0.0.0.0');
  new Logger('PipelineDashboardBootstrap').log(`Read-only dashboard API listening on port ${port}`);
}

void bootstrap();
