import { readFile, readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Sql } from "../src/lib/sql.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export async function createPgliteSql(): Promise<{ sql: Sql; close: () => Promise<void> }> {
  const { PGlite } = await import("@electric-sql/pglite");
  const pg = new PGlite();
  await pg.waitReady;

  const wrap = (client: { query: typeof pg.query; exec?: typeof pg.exec }): Sql => {
    const sql: Sql = {
      query: async <T = Record<string, unknown>>(text: string, params: unknown[] = []) => {
        const result = await client.query<T>(text, params);
        return result.rows;
      },
      tx: async <T>(fn: (sql: Sql) => Promise<T>) => {
        // PGlite supports interactive transactions via .transaction()
        if (typeof (client as { transaction?: unknown }).transaction === "function") {
          return (pg as unknown as { transaction: (cb: (tx: typeof pg) => Promise<T>) => Promise<T> }).transaction(async (tx) =>
            fn(wrap(tx)),
          );
        }
        await client.exec?.("begin");
        try {
          const out = await fn(sql);
          await client.exec?.("commit");
          return out;
        } catch (err) {
          await client.exec?.("rollback");
          throw err;
        }
      },
    };
    return sql;
  };

  const sql = wrap(pg);
  await sql.query(`
    create table if not exists _migrations (
      name text primary key,
      applied_at timestamptz not null default now()
    )
  `);

  const files = (await readdir(join(root, "migrations")))
    .filter((name) => name.endsWith(".sql"))
    .sort();
  for (const name of files) {
    const text = await readFile(join(root, "migrations", name), "utf8");
    await pg.exec(text);
    await sql.query("insert into _migrations (name) values ($1) on conflict do nothing", [name]);
  }

  return {
    sql,
    close: async () => {
      await pg.close();
    },
  };
}

export async function insertUser(sql: Sql, id: string, name = "Test Driver", email?: string): Promise<void> {
  await sql.query(
    `insert into "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
     values ($1, $2, $3, false, now(), now())`,
    [id, name, email ?? `${id}@example.test`],
  );
}
