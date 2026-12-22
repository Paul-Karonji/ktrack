import 'reflect-metadata';

async function bootstrap() {
  // Imported here so that a configuration error prints cleanly.
  const { config } = await import('./config');
  const { createApp } = await import('./app');
  const app = await createApp();
  await app.listen(config.PORT);
}

bootstrap().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
