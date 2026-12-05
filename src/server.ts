import { Pool } from "pg";
import { createApp } from "./app";
import { MemoryTaskRepository } from "./repository/memoryRepository";
import { PostgresTaskRepository } from "./repository/postgresRepository";
import { TaskRepository } from "./repository/taskRepository";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The database container may still be starting when the API boots, so retry
 * the initial schema setup instead of crashing on the first refused connection.
 */
async function initWithRetry(repo: PostgresTaskRepository, attempts = 10): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await repo.init();
      return;
    } catch (err) {
      if (attempt >= attempts) throw err;
      const delay = Math.min(1000 * 2 ** (attempt - 1), 10_000);
      console.warn(
        `Database not ready (attempt ${attempt}/${attempts}): ${(err as Error).message}. Retrying in ${delay}ms`
      );
      await sleep(delay);
    }
  }
}

async function main() {
  const port = Number(process.env.PORT ?? 3000);
  let repo: TaskRepository;
  let pool: Pool | undefined;

  if (process.env.DATABASE_URL) {
    pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 });

    // A crashed idle client emits an error on the pool. Without a listener this
    // is an unhandled "error" event and kills the process.
    pool.on("error", (err) => {
      console.error("Unexpected PostgreSQL pool error:", err.message);
    });

    const pgRepo = new PostgresTaskRepository(pool);
    await initWithRetry(pgRepo);
    repo = pgRepo;
    console.log("Using PostgreSQL");
  } else {
    repo = new MemoryTaskRepository();
    console.log("DATABASE_URL not set, using in-memory storage");
  }

  const server = createApp(repo).listen(port, () => {
    console.log(`Task API listening on port ${port}`);
  });

  server.on("error", (err) => {
    console.error("HTTP server error:", err.message);
    process.exit(1);
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`${signal} received, shutting down`);

    // Stop accepting new connections, then release the pool. Force exit if
    // something keeps the event loop busy for too long.
    const forceExit = setTimeout(() => {
      console.error("Shutdown timed out, exiting forcefully");
      process.exit(1);
    }, 10_000);
    forceExit.unref();

    server.close(async () => {
      try {
        await pool?.end();
      } catch (err) {
        console.error("Error closing database pool:", (err as Error).message);
      }
      clearTimeout(forceExit);
      process.exit(0);
    });
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

main().catch((err) => {
  console.error("Failed to start Task API:", err);
  process.exit(1);
});
