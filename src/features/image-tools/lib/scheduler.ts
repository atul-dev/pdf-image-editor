/**
 * Runs jobs with bounded concurrency, with pause/resume/cancel and per-job
 * error isolation (one failing job never stops the batch). Jobs can be added
 * while the batch is running.
 */

export type JobOutcome<R> = { ok: true; value: R } | { ok: false; error: string; cancelled: boolean };

export interface SchedulerCallbacks<J, R> {
  onStart?(job: J): void;
  onSettled(job: J, outcome: JobOutcome<R>): void;
  /** Called when the queue is empty and nothing is running (not after cancel). */
  onIdle?(): void;
}

export class BatchScheduler<J, R> {
  private readonly queue: J[] = [];
  private readonly freeSlots: number[];
  private readonly running = new Map<number, AbortController>();
  private paused = false;
  private cancelled = false;

  constructor(
    concurrency: number,
    private readonly run: (job: J, slot: number, signal: AbortSignal) => Promise<R>,
    private readonly callbacks: SchedulerCallbacks<J, R>,
  ) {
    if (concurrency < 1) throw new Error('Concurrency must be at least 1');
    this.freeSlots = Array.from({ length: concurrency }, (_, i) => concurrency - 1 - i);
  }

  get activeCount(): number {
    return this.running.size;
  }

  get pendingCount(): number {
    return this.queue.length;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  add(jobs: readonly J[]): void {
    if (this.cancelled) throw new Error('The batch was cancelled');
    this.queue.push(...jobs);
    this.pump();
  }

  /** Stops starting new jobs; jobs already running finish normally. */
  pause(): void {
    this.paused = true;
  }

  resume(): void {
    this.paused = false;
    this.pump();
  }

  /** Aborts running jobs and returns the jobs that never started. */
  cancel(): J[] {
    this.cancelled = true;
    for (const controller of this.running.values()) controller.abort();
    return this.queue.splice(0);
  }

  private pump(): void {
    while (!this.paused && !this.cancelled && this.queue.length > 0 && this.freeSlots.length > 0) {
      const job = this.queue.shift()!;
      const slot = this.freeSlots.pop()!;
      const controller = new AbortController();
      this.running.set(slot, controller);
      this.callbacks.onStart?.(job);
      void this.execute(job, slot, controller);
    }
    if (!this.cancelled && this.queue.length === 0 && this.running.size === 0) this.callbacks.onIdle?.();
  }

  private async execute(job: J, slot: number, controller: AbortController): Promise<void> {
    let outcome: JobOutcome<R>;
    try {
      outcome = { ok: true, value: await this.run(job, slot, controller.signal) };
    } catch (error) {
      outcome = controller.signal.aborted
        ? { ok: false, error: 'Cancelled', cancelled: true }
        : { ok: false, error: error instanceof Error ? error.message : String(error), cancelled: false };
    }
    this.running.delete(slot);
    this.freeSlots.push(slot);
    this.callbacks.onSettled(job, outcome);
    this.pump();
  }
}

/** Worker count: leave a core for the UI, cap at 4, and use 2 on low-memory devices. */
export function defaultConcurrency(
  nav: { hardwareConcurrency?: number; deviceMemory?: number } = globalThis.navigator ?? {},
): number {
  const cores = nav.hardwareConcurrency ?? 4;
  let n = Math.max(1, Math.min(4, cores - 1));
  if (nav.deviceMemory !== undefined && nav.deviceMemory <= 4) n = Math.min(n, 2);
  return n;
}
