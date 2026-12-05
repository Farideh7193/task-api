import express, { ErrorRequestHandler, Request, RequestHandler, Response } from "express";
import { HttpError } from "./httpError";
import { TaskRepository } from "./repository/taskRepository";

/** PostgreSQL `integer` upper bound; larger ids would make queries fail. */
const MAX_ID = 2_147_483_647;
const MAX_TITLE_LENGTH = 200;

/**
 * Express 4 does not catch rejected promises. Without this wrapper a failing
 * repository call leaves the request hanging and, on Node >= 15, can take the
 * whole process down as an unhandled rejection.
 */
const asyncHandler =
  (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res).catch(next);
  };

const parseId = (raw: string): number => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 1 || id > MAX_ID) {
    throw new HttpError(400, "invalid id");
  }
  return id;
};

const parseTitle = (value: unknown, field = "title"): string => {
  if (typeof value !== "string") {
    throw new HttpError(400, `${field} is required`);
  }
  const title = value.trim();
  if (title === "") {
    throw new HttpError(400, `${field} must be a non-empty string`);
  }
  if (title.length > MAX_TITLE_LENGTH) {
    throw new HttpError(400, `${field} must be at most ${MAX_TITLE_LENGTH} characters`);
  }
  return title;
};

export function createApp(repo: TaskRepository) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "100kb" }));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.get(
    "/tasks",
    asyncHandler(async (_req, res) => {
      res.json(await repo.list());
    })
  );

  app.get(
    "/tasks/:id",
    asyncHandler(async (req, res) => {
      const id = parseId(req.params.id);
      const task = await repo.get(id);
      if (!task) throw new HttpError(404, "task not found");
      res.json(task);
    })
  );

  app.post(
    "/tasks",
    asyncHandler(async (req, res) => {
      const title = parseTitle(req.body?.title);
      const task = await repo.create(title);
      res.status(201).json(task);
    })
  );

  app.put(
    "/tasks/:id",
    asyncHandler(async (req, res) => {
      const id = parseId(req.params.id);
      const body = req.body ?? {};
      const changes: { title?: string; done?: boolean } = {};

      if (body.title !== undefined) changes.title = parseTitle(body.title);
      if (body.done !== undefined) {
        if (typeof body.done !== "boolean") {
          throw new HttpError(400, "done must be a boolean");
        }
        changes.done = body.done;
      }
      if (changes.title === undefined && changes.done === undefined) {
        throw new HttpError(400, "no valid fields to update");
      }

      const task = await repo.update(id, changes);
      if (!task) throw new HttpError(404, "task not found");
      res.json(task);
    })
  );

  app.delete(
    "/tasks/:id",
    asyncHandler(async (req, res) => {
      const id = parseId(req.params.id);
      const removed = await repo.remove(id);
      if (!removed) throw new HttpError(404, "task not found");
      res.status(204).send();
    })
  );

  app.use((_req, res) => {
    res.status(404).json({ error: "not found" });
  });

  const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    // body-parser errors (malformed JSON, payload too large, ...)
    if (err?.type === "entity.parse.failed") {
      res.status(400).json({ error: "invalid JSON body" });
      return;
    }
    if (err?.type === "entity.too.large") {
      res.status(413).json({ error: "request body too large" });
      return;
    }
    if (process.env.NODE_ENV !== "test") console.error("Unhandled request error:", err);
    res.status(500).json({ error: "internal server error" });
  };
  app.use(errorHandler);

  return app;
}
