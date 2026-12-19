/** A single job owns a worker, which releases its WASM heap on completion. */
export class Jpeg2000UnavailableError extends Error {}

type Reply = { id: number; bytes?: Uint8Array; error?: string; fatal?: boolean };

export class Jpeg2000Encoder {
  private worker: Worker;
  private next = 0;
  private pending = new Map<number, {
    resolve: (value: Uint8Array) => void;
    reject: (reason: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }>();
  private failure: Error | null = null;

  constructor() {
    const base = process.env.NEXT_PUBLIC_BASE_PATH || "";
    try {
      this.worker = new Worker(base + "/jpeg2000-worker.js");
    } catch {
      throw new Jpeg2000UnavailableError("JPEG 2000 is unavailable in this browser. Try Standard JPEG.");
    }
    this.worker.onmessage = ({ data }: MessageEvent<Reply>) => {
      const pending = this.pending.get(data.id);
      if (!pending) return;
      this.pending.delete(data.id);
      clearTimeout(pending.timer);
      if (data.fatal) {
        this.failure = new Jpeg2000UnavailableError(data.error || "JPEG 2000 failed to initialize.");
        pending.reject(this.failure);
      } else if (data.error || !data.bytes) {
        pending.reject(new Error(data.error || "JPEG 2000 encoding failed."));
      } else {
        pending.resolve(data.bytes);
      }
    };
    this.worker.onerror = () => this.fail(new Jpeg2000UnavailableError("JPEG 2000 worker failed to load. Try Standard JPEG."));
    this.worker.onmessageerror = () => this.fail(new Jpeg2000UnavailableError("JPEG 2000 worker returned an unreadable message. Try Standard JPEG."));
  }

  private fail(error: Error) {
    this.failure = error;
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.pending.clear();
    this.worker.terminate();
  }

  encode(pixels: Uint8Array, width: number, height: number, channels: 1 | 3, targetBytes: number): Promise<Uint8Array> {
    if (this.failure) return Promise.reject(this.failure);
    return new Promise((resolve, reject) => {
      const id = ++this.next;
      const timer = setTimeout(() => this.fail(new Jpeg2000UnavailableError("JPEG 2000 timed out. Try Standard JPEG.")), 120_000);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.worker.postMessage({ id, pixels, width, height, channels, targetBytes }, [pixels.buffer]);
      } catch {
        this.fail(new Jpeg2000UnavailableError("JPEG 2000 worker could not accept the image. Try Standard JPEG."));
      }
    });
  }

  close() {
    this.fail(new Error("JPEG 2000 worker closed."));
  }
}
