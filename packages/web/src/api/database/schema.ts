import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";
export * from "./auth-schema";

export const grmSnapshots = sqliteTable("grm_snapshots", {
  key: text("key").primaryKey(),
  payload: text("payload").notNull(),
  validatedAt: integer("validated_at").notNull(),
});
export const grmState = sqliteTable("grm_sync_state", {
  id: text("id").primaryKey(),
  nextAttempt: integer("next_attempt").notNull(),
  lastAttempt: integer("last_attempt").notNull(),
  failures: integer("failures").notNull(),
  error: text("error"),
});

// Append-only policies; never rewrite the GRM source snapshots.
export const shiftPolicies = sqliteTable("shift_policies", {
  id: text("id").primaryKey(),
  payload: text("payload").notNull(),
  createdAt: integer("created_at").notNull(),
  createdBy: text("created_by").notNull(),
});

/**
 * Define your database schema here, then apply it with `bun run db:push`
 * (from packages/web). Re-export any generated schema from this file
 * (e.g. Better Auth's auth-schema.ts) so drizzle generates complete migrations.
 * Table patterns and conventions: skills/app/references/api.md
 */
