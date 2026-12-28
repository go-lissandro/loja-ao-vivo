import type { JobsOptions } from 'bullmq';
import type { DomainEvent } from '../../checkout/application/ports';

export const QUEUE_NAME = 'integration';
export type IntegrationJob = DomainEvent['payload'];

/** Waits about 1, 2, 4 and 8 seconds, with some randomness so failed orders do not return all at once. */
export const JOB_OPTIONS: JobsOptions = {
  attempts: 5,
  backoff: { type: 'exponential', delay: 1_000, jitter: 0.5 },
  removeOnComplete: { age: 3_600, count: 10_000 },
  removeOnFail: { count: 10_000 },
};
