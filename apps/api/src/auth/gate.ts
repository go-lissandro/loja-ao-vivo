import { AppError } from '../platform/app-error';

/**
 * Checking a password is slow on purpose, which makes it a cheap way to take the store down.
 * A few run at a time, some wait, and the rest hears "try again" at once.
 */
export class Gate {
  private running = 0;
  private readonly queue: (() => void)[] = [];

  constructor(
    private readonly max: number,
    private readonly maxWaiting: number,
  ) {}

  async run<T>(work: () => Promise<T>): Promise<T> {
    if (this.running < this.max) this.running++;
    else if (this.queue.length < this.maxWaiting) await new Promise<void>((resolve) => this.queue.push(resolve));
    else throw new AppError('BUSY', 'Muita gente entrando agora. Tente de novo em instantes.');
    try {
      return await work();
    } finally {
      const next = this.queue.shift();
      if (next) next(); // The place goes straight to who was waiting.
      else this.running--;
    }
  }
}
