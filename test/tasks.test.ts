import request from "supertest";
import { createApp } from "../src/app";
import { MemoryTaskRepository } from "../src/repository/memoryRepository";
import { TaskRepository } from "../src/repository/taskRepository";

const newApp = () => createApp(new MemoryTaskRepository());

describe("Task API", () => {
  it("returns health status", async () => {
    const res = await request(newApp()).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });

  it("creates and lists tasks", async () => {
    const app = newApp();
    const created = await request(app).post("/tasks").send({ title: "Learn Docker" });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ id: 1, title: "Learn Docker", done: false });

    const list = await request(app).get("/tasks");
    expect(list.body).toHaveLength(1);
  });

  it("trims titles on create and update", async () => {
    const app = newApp();
    const created = await request(app).post("/tasks").send({ title: "  A  " });
    expect(created.body.title).toBe("A");

    const updated = await request(app).put("/tasks/1").send({ title: "  B  " });
    expect(updated.body.title).toBe("B");
  });

  it("rejects an empty title", async () => {
    const res = await request(newApp()).post("/tasks").send({ title: "   " });
    expect(res.status).toBe(400);
  });

  it("rejects missing and non-string titles", async () => {
    const app = newApp();
    expect((await request(app).post("/tasks").send({})).status).toBe(400);
    expect((await request(app).post("/tasks").send({ title: 42 })).status).toBe(400);
  });

  it("rejects titles that are too long", async () => {
    const res = await request(newApp()).post("/tasks").send({ title: "x".repeat(201) });
    expect(res.status).toBe(400);
  });

  it("rejects malformed JSON with a JSON error", async () => {
    const res = await request(newApp())
      .post("/tasks")
      .set("Content-Type", "application/json")
      .send('{"title": "broken",}');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "invalid JSON body" });
  });

  it("gets a single task and returns 404 for unknown ids", async () => {
    const app = newApp();
    await request(app).post("/tasks").send({ title: "A" });
    expect((await request(app).get("/tasks/1")).status).toBe(200);
    expect((await request(app).get("/tasks/99")).status).toBe(404);
    expect((await request(app).get("/tasks/abc")).status).toBe(400);
  });

  it("rejects ids that cannot be stored in the database", async () => {
    const app = newApp();
    expect((await request(app).get("/tasks/1.5")).status).toBe(400);
    expect((await request(app).get("/tasks/0")).status).toBe(400);
    expect((await request(app).get("/tasks/-3")).status).toBe(400);
    expect((await request(app).get("/tasks/2147483648")).status).toBe(400);
  });

  it("updates a task", async () => {
    const app = newApp();
    await request(app).post("/tasks").send({ title: "A" });
    const res = await request(app).put("/tasks/1").send({ done: true });
    expect(res.status).toBe(200);
    expect(res.body.done).toBe(true);
    expect(res.body.title).toBe("A");
  });

  it("validates update input", async () => {
    const app = newApp();
    await request(app).post("/tasks").send({ title: "A" });
    expect((await request(app).put("/tasks/1").send({ done: "yes" })).status).toBe(400);
    expect((await request(app).put("/tasks/1").send({})).status).toBe(400);
    expect((await request(app).put("/tasks/99").send({ done: true })).status).toBe(404);
  });

  it("deletes a task", async () => {
    const app = newApp();
    await request(app).post("/tasks").send({ title: "A" });
    expect((await request(app).delete("/tasks/1")).status).toBe(204);
    expect((await request(app).delete("/tasks/1")).status).toBe(404);
    expect((await request(app).get("/tasks")).body).toHaveLength(0);
  });

  it("returns JSON 404 for unknown routes", async () => {
    const res = await request(newApp()).get("/nope");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "not found" });
  });

  it("turns repository failures into a 500 without killing the app", async () => {
    let fail = true;
    const repo: TaskRepository = {
      list: async () => {
        if (fail) throw new Error("connection refused");
        return [];
      },
      get: async () => undefined,
      create: async () => {
        throw new Error("connection refused");
      },
      update: async () => undefined,
      remove: async () => false,
    };
    const app = createApp(repo);

    const boom = await request(app).get("/tasks");
    expect(boom.status).toBe(500);
    expect(boom.body).toEqual({ error: "internal server error" });

    fail = false;
    const ok = await request(app).get("/tasks");
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual([]);
  });

  it("does not leak internal task objects from the memory repository", async () => {
    const repo = new MemoryTaskRepository();
    const created = await repo.create("A");
    created.title = "mutated";

    const stored = await repo.get(1);
    expect(stored?.title).toBe("A");

    const listed = await repo.list();
    listed[0].title = "mutated again";
    expect((await repo.get(1))?.title).toBe("A");
  });
});
