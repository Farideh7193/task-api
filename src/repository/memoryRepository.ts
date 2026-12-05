import { Task } from "../types";
import { TaskRepository } from "./taskRepository";

/** Copies tasks on the way out so callers cannot mutate stored state. */
const clone = (task: Task): Task => ({ ...task });

export class MemoryTaskRepository implements TaskRepository {
  private tasks = new Map<number, Task>();
  private nextId = 1;

  async list(): Promise<Task[]> {
    return [...this.tasks.values()].map(clone);
  }

  async get(id: number): Promise<Task | undefined> {
    const task = this.tasks.get(id);
    return task ? clone(task) : undefined;
  }

  async create(title: string): Promise<Task> {
    const task: Task = {
      id: this.nextId++,
      title,
      done: false,
      createdAt: new Date().toISOString(),
    };
    this.tasks.set(task.id, task);
    return clone(task);
  }

  async update(id: number, changes: { title?: string; done?: boolean }): Promise<Task | undefined> {
    const task = this.tasks.get(id);
    if (!task) return undefined;

    const updated: Task = { ...task };
    if (changes.title !== undefined) updated.title = changes.title;
    if (changes.done !== undefined) updated.done = changes.done;
    this.tasks.set(id, updated);
    return clone(updated);
  }

  async remove(id: number): Promise<boolean> {
    return this.tasks.delete(id);
  }
}
