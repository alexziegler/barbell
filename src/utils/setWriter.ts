// Keep the lock through refresh so a second tap cannot race the saved state.
export function createSetWriter() {
  let pending = false;
  return async function run<T>(
    write: () => Promise<string | void>,
    refresh: () => Promise<void>,
    refreshRecords: (id: string | void) => Promise<T>,
  ) {
    if (pending) return;
    pending = true;
    try {
      const id = await write();
      const [workout, prs] = await Promise.allSettled([
        Promise.resolve().then(refresh),
        Promise.resolve().then(() => refreshRecords(id)),
      ]);
      return { workout, prs };
    } finally {
      pending = false;
    }
  };
}
