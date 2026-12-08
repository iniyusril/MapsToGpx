const PROVIDER_MIN_INTERVAL_MS = 1_050;

let queueTail: Promise<void> = Promise.resolve();
let nextRequestAt = 0;

export async function withProviderThrottle<T>(
  operation: () => Promise<T>,
): Promise<T> {
  const scheduled = queueTail.then(async () => {
    const waitMs = Math.max(0, nextRequestAt - Date.now());
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }

    nextRequestAt = Date.now() + PROVIDER_MIN_INTERVAL_MS;
    return operation();
  });

  queueTail = scheduled.then(
    () => undefined,
    () => undefined,
  );
  return scheduled;
}

export function resetProviderThrottleForTests(): void {
  queueTail = Promise.resolve();
  nextRequestAt = 0;
}
