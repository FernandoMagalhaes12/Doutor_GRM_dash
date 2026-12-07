import { readGrmSnapshot, type GrmSnapshot } from "./grm-clock";

// Storage remains the source of truth. Compare both the committed revision and
// the exact payload, including same-millisecond corrections. Bounded LRU avoids
// repeatedly decoding large snapshots without hiding writes from other workers.
export class SnapshotMemoryCache {
  private entries = new Map<
    string,
    { payload: string; revision: number; value: GrmSnapshot; size: number }
  >();
  private bytes = 0;
  constructor(
    private maxBytes = 160 * 1024 * 1024,
    private maxEntries = 4,
  ) {}
  decode(row: { key: string; payload: string; validatedAt: number }): GrmSnapshot {
    const previous = this.entries.get(row.key);
    if (previous?.revision === row.validatedAt && previous.payload === row.payload) {
      this.entries.delete(row.key);
      this.entries.set(row.key, previous);
      return previous.value;
    }
    if (previous) {
      this.bytes -= previous.size;
      this.entries.delete(row.key);
    }
    // A decoding failure is never cached. No mutation of stored timestamps.
    const value = readGrmSnapshot(JSON.parse(row.payload), row.validatedAt);
    // Conservative accounting for retained text and decoded objects; this is
    // an estimate, not a claim about the JS engine's exact heap allocation.
    const size = row.payload.length * 4 + value.logs.length * 512;
    if (size <= this.maxBytes) {
      while (
        this.entries.size &&
        (this.bytes + size > this.maxBytes || this.entries.size >= this.maxEntries)
      ) {
        const key = this.entries.keys().next().value!;
        this.bytes -= this.entries.get(key)!.size;
        this.entries.delete(key);
      }
      this.entries.set(row.key, { payload: row.payload, revision: row.validatedAt, value, size });
      this.bytes += size;
    }
    return value;
  }
}
