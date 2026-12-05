# Task API

![CI](https://github.com/Farideh7193/task-api/actions/workflows/ci.yml/badge.svg)
![License: MIT](https://img.shields.io/badge/license-MIT-blue)

REST API for task management, built with TypeScript, Express and PostgreSQL.
Storage sits behind a repository interface, so the same API runs against
PostgreSQL in production and against in-memory storage in tests.

## Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 20+, TypeScript |
| Framework | Express 4 |
| Database | PostgreSQL 16 |
| Tests | Jest, Supertest |
| Delivery | Docker (multi-stage), GitHub Actions |

## Architecture

```
src/
├── app.ts                        Express app: routing, validation, error handling
├── server.ts                     Bootstrap: config, database, signal handling
├── httpError.ts                  Client-facing 4xx error type
├── types.ts                      Shared domain types
└── repository/
    ├── taskRepository.ts         TaskRepository interface (storage contract)
    ├── memoryRepository.ts       In-memory implementation (tests, local dev)
    └── postgresRepository.ts     PostgreSQL implementation (production)
```

The HTTP layer only knows the `TaskRepository` interface. `app.ts` exports
`createApp(repo)`, which makes the whole API testable with Supertest and an
in-memory repository, while `server.ts` decides at startup which implementation
to wire in.

Request flow:

1. `express.json()` parses the body (100 kB limit).
2. Route handlers validate input and throw `HttpError` for bad requests.
3. Every async handler is wrapped so rejected promises reach the error
   middleware instead of hanging the request.
4. The error middleware maps `HttpError` to its status, body-parser failures to
   `400`/`413`, and everything else to a generic `500` with a logged cause.

## API

Base URL: `http://localhost:3000`

| Method | Path | Description | Success |
|---|---|---|---|
| `GET` | `/health` | Liveness probe | `200 {"status":"ok"}` |
| `GET` | `/tasks` | List all tasks, ordered by id | `200 Task[]` |
| `GET` | `/tasks/:id` | Fetch one task | `200 Task` |
| `POST` | `/tasks` | Create a task (`title` required) | `201 Task` |
| `PUT` | `/tasks/:id` | Update `title` and/or `done` | `200 Task` |
| `DELETE` | `/tasks/:id` | Delete a task | `204` |

`Task`:

```json
{
  "id": 1,
  "title": "Learn Docker",
  "done": false,
  "createdAt": "2026-01-01T10:00:00.000Z"
}
```

### Validation rules

- `id` must be an integer between `1` and `2147483647` (PostgreSQL `integer`
  range) — otherwise `400`.
- `title` must be a non-empty string after trimming, at most 200 characters.
- `done` must be a boolean.
- `PUT` bodies must contain at least one of `title` or `done`.
- Malformed JSON returns `400 {"error":"invalid JSON body"}`; bodies over
  100 kB return `413`.
- Unknown routes return `404 {"error":"not found"}`.

### Errors

All errors are JSON: `{ "error": "<message>" }`. Unexpected failures return
`500 {"error":"internal server error"}` and the stack trace stays in the server
log.

```bash
curl -s localhost:3000/tasks -H 'Content-Type: application/json' \
  -d '{"title":"Write docs"}'
```

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `DATABASE_URL` | – | PostgreSQL connection string; when unset the API uses in-memory storage |
| `NODE_ENV` | – | Set to `production` in containers |

See [`.env.example`](.env.example) for a template.

## Local development

```bash
npm ci
npm run dev          # ts-node, in-memory storage
npm test             # Jest + Supertest
npm run typecheck    # tsc --noEmit
npm run build        # compile to dist/
npm start            # run the compiled server
```

With a real database:

```bash
export DATABASE_URL=postgres://tasks:tasks@localhost:5432/tasks
npm run dev
```

The `tasks` table is created on startup if it does not exist, so no migration
step is needed. When the database is not yet reachable, startup retries with
exponential backoff (up to 10 attempts) before giving up.

## Docker

Whole stack (API + PostgreSQL):

```bash
docker compose up --build
curl localhost:3000/health
```

API image only:

```bash
docker build -t task-api .
docker run --rm -p 3000:3000 -e DATABASE_URL=... task-api
```

The runtime image installs production dependencies only, runs as the
unprivileged `node` user, and ships a `HEALTHCHECK` against `/health`.

## Tests

`test/tasks.test.ts` covers the HTTP contract: CRUD, validation, malformed
input, unknown routes, id bounds, and repository failures returning `500`
without taking the process down. CI additionally boots the compiled server
against a real PostgreSQL service and exercises the full request cycle.

## Operational behaviour

- **Async errors** are forwarded to the error middleware, so a database outage
  produces a `500` instead of a hanging request or a crashed process.
- **Idle PostgreSQL clients** that error out are logged through
  `pool.on("error")` rather than becoming unhandled events.
- **Graceful shutdown**: `SIGTERM`/`SIGINT` stop accepting connections, drain
  in-flight requests, close the pool, and exit (with a 10 s hard timeout).
- **Connection errors** on the HTTP listener exit the process so a supervisor
  can restart it.

## CI

`.github/workflows/ci.yml` runs on every push to `main` and on pull requests:

1. `npm ci`, type-check, build, and tests on Node 20 and 22.
2. An integration job that runs the built server against a PostgreSQL service
   container and calls every endpoint.
3. A Docker build.

## License

MIT — see [LICENSE](LICENSE).
