import { access } from './access.js';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.useBodyParser('json', { limit: '4mb' });
  app.enableCors();
  app.use(access);
  const port = Number(process.env.CARNIVAL_API_PORT || 3000);
  const localDb =
    process.env.CARNIVAL_LOCAL_DB === '1' ||
    process.env.CARNIVAL_LOCAL_DB === 'true';
  const host = localDb ? '0.0.0.0' : '127.0.0.1';
  await app.listen(port, host);
}
await bootstrap();
