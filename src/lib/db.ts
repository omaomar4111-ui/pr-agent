import { logAudit } from "./audit";

/**
 * Custom Database Errors
 */
export class DatabaseConnectionError extends Error {
  public code: string;
  public retryable: boolean;

  constructor(message: string, code: string = "DB_CONN_ERR", retryable: boolean = true) {
    super(message);
    this.name = "DatabaseConnectionError";
    this.code = code;
    this.retryable = retryable;
  }
}

export class DatabaseUnavailableError extends Error {
  public code: string;
  public retryAfterSec: number;

  constructor(message: string = "Database circuit open due to consecutive failures", retryAfterSec: number = 30) {
    super(message);
    this.name = "DatabaseUnavailableError";
    this.code = "DB_CIRCUIT_OPEN";
    this.retryAfterSec = retryAfterSec;
  }
}

/**
 * Module-scoped In-Memory Circuit Breaker State (Instance level)
 * Trip condition: 5 consecutive failures
 * Recovery: Half-open after 30 seconds
 */
let consecutiveFailures = 0;
const FAILURE_THRESHOLD = 5;
const CIRCUIT_RESET_MS = 30000;
let circuitOpenedAt: number | null = null;

export function getCircuitBreakerStatus() {
  const isOpen = consecutiveFailures >= FAILURE_THRESHOLD;
  return {
    isOpen,
    consecutiveFailures,
    circuitOpenedAt,
  };
}

export function resetCircuitBreaker() {
  consecutiveFailures = 0;
  circuitOpenedAt = null;
}

function recordSuccess() {
  consecutiveFailures = 0;
  circuitOpenedAt = null;
}

function recordFailure(err: unknown) {
  consecutiveFailures++;
  if (consecutiveFailures >= FAILURE_THRESHOLD && !circuitOpenedAt) {
    circuitOpenedAt = Date.now();
    logAudit({
      action: "system.circuit_breaker_opened",
      resourceType: "system",
      metadata: {
        consecutiveFailures,
        error: String((err as Error)?.message || err),
      },
    });
  }
}

/**
 * Exponential Backoff with Jitter for Read Operations
 * Delays: ~100ms, ~500ms, ~2000ms (+ 0-50ms random jitter)
 */
const RETRY_DELAYS = [100, 500, 2000];

export async function executeWithRetry<T>(
  operation: (signal?: AbortSignal) => Promise<T>,
  isReadOperation: boolean = false,
  idempotencyKey?: string
): Promise<T> {
  const now = Date.now();
  if (consecutiveFailures >= FAILURE_THRESHOLD) {
    if (circuitOpenedAt && now - circuitOpenedAt > CIRCUIT_RESET_MS) {
      // Half-open trial state: allow one attempt
      circuitOpenedAt = null;
    } else {
      throw new DatabaseUnavailableError();
    }
  }

  // Non-read operations without idempotency key are strictly NOT retried
  const allowRetry = isReadOperation || !!idempotencyKey;
  const maxAttempts = allowRetry ? 3 : 1;

  let lastError: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    try {
      const result = await operation(controller.signal);
      clearTimeout(timeout);
      recordSuccess();
      return result;
    } catch (err: unknown) {
      clearTimeout(timeout);
      lastError = err;

      // Check if 4xx client / constraint violation error (Do not retry 4xx errors)
      const dbErr = err as { status?: number; code?: string } | undefined;
      const isClientError = dbErr?.status !== undefined && dbErr.status >= 400 && dbErr.status < 500;
      const isConstraintViolation = dbErr?.code === "23505" || dbErr?.code === "23503";

      if (isClientError || isConstraintViolation) {
        throw err;
      }

      if (attempt < maxAttempts) {
        const baseDelay = RETRY_DELAYS[attempt - 1] || 1000;
        const jitter = Math.floor(Math.random() * 50);
        await new Promise((res) => setTimeout(res, baseDelay + jitter));
      }
    }
  }

  // All attempts exhausted
  recordFailure(lastError);

  if (process.env.NODE_ENV === "production") {
    throw new DatabaseConnectionError(
      (lastError as Error)?.message || "Failed to execute database operation after retries"
    );
  }

  throw lastError;
}
