import { SherwoodApp } from "./app.js";

export async function runDaemon(configPath: string): Promise<void> {
  const app = await SherwoodApp.fromConfigPath(configPath);
  await app.start();

  const shutdown = async (): Promise<void> => {
    await app.stop();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
}
