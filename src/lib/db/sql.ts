// Minimal SQL executor abstraction so retrieval SQL can run on Prisma (the app) and on
// a plain pg pool or PGlite session (tests, seed and evaluation scripts).
// All statements are authored in code with $n placeholders — values are always parameters.
export interface SqlExecutor {
  /** Runs a statement that returns rows. */
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
  /** Runs a statement that returns no rows (SET, DDL, …). */
  exec(text: string, params?: unknown[]): Promise<void>;
  /** Runs `fn` inside a transaction and returns its result. */
  transaction<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T>;
}
