/** Small priority queue limiting concurrent render jobs. */
export type Priority = 'high' | 'low';

interface Job {
  run: () => Promise<void>;
  priority: Priority;
}

export class RenderQueue {
  private readonly queue: Job[] = [];
  private active = 0;

  constructor(private readonly concurrency = 2) {}

  schedule<T>(task: () => Promise<T>, priority: Priority, signal?: AbortSignal): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const job: Job = {
        priority,
        run: async () => {
          if (signal?.aborted) {
            reject(abortError());
            return;
          }
          try {
            resolve(await task());
          } catch (error) {
            reject(error);
          }
        },
      };
      signal?.addEventListener(
        'abort',
        () => {
          const index = this.queue.indexOf(job);
          if (index >= 0) {
            this.queue.splice(index, 1);
            reject(abortError());
          }
        },
        { once: true },
      );
      if (priority === 'high') {
        const firstLow = this.queue.findIndex((j) => j.priority === 'low');
        this.queue.splice(firstLow < 0 ? this.queue.length : firstLow, 0, job);
      } else {
        this.queue.push(job);
      }
      this.pump();
    });
  }

  private pump(): void {
    while (this.active < this.concurrency && this.queue.length > 0) {
      const job = this.queue.shift()!;
      this.active += 1;
      void job.run().finally(() => {
        this.active -= 1;
        this.pump();
      });
    }
  }

  clear(): void {
    this.queue.length = 0;
  }
}

export function abortError(): DOMException {
  return new DOMException('Rendering cancelled', 'AbortError');
}

export function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'RenderingCancelledException')
  );
}
