// Server-sent streaming helpers.

export type ProgressStage =
  | "receiving"
  | "parsing"
  | "validating"
  | "chunking"
  | "embedding"
  | "indexing"
  | "done"
  | "error";

export interface ProgressEvent {
  stage: ProgressStage;
  message: string;
  /** Extra payload (document summary on "done", error details on "error"). */
  data?: Record<string, unknown>;
}

/**
 * Creates a newline-delimited JSON stream plus a `send` function the pipeline can call
 * as it progresses. Used by the upload endpoint so the browser can show the ingestion
 * pipeline live (extract → validate → chunk → embed → index).
 */
export function createProgressStream() {
  const encoder = new TextEncoder();
  let controller: ReadableStreamDefaultController<Uint8Array> | null = null;
  let closed = false;

  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
    cancel() {
      closed = true;
      controller = null;
    },
  });

  const send = (event: ProgressEvent) => {
    if (closed || !controller) return;
    try {
      controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
    } catch {
      closed = true;
    }
  };

  const close = () => {
    if (closed || !controller) return;
    closed = true;
    const current = controller;
    controller = null;
    try {
      current.close();
    } catch {
      // stream was already closed by the consumer
    }
  };

  return { stream, send, close };
}
