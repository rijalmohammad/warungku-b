import "dotenv/config";
import { createApp } from "./app";
import { FeatureConfigError, initializeConfig } from "./core/config/loader";

function bootstrap(): void {
  let productLabel: string;

  try {
    // Fail-fast: aplikasi tidak boleh berjalan dengan konfigurasi tidak valid.
    const { product } = initializeConfig();
    productLabel = `${product.product} (${product.name})`;
  } catch (error) {
    if (error instanceof FeatureConfigError) {
      console.error("\n[FATAL] " + error.message + "\n");
      process.exit(1);
    }
    throw error;
  }

  const port = Number(process.env.PORT ?? 3000);
  const app = createApp();
  const server = app.listen(port, () => {
    console.log(`[warungku] Produk aktif: ${productLabel}`);
    console.log(`[warungku] API berjalan di http://localhost:${port}/api`);
  });

  const shutdown = (signal: string): void => {
    console.log(`[warungku] Menerima ${signal}, menutup server...`);
    server.close(() => process.exit(0));
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

bootstrap();
