import type { Pool } from "pg";

import {
  META_CONFIGURATION_KEY,
  isDeploymentEnvironment,
  MetaConfigurationFailure,
  type MetaConfigRepository,
  type MetaConfigRow,
} from "./meta-contract.server";

const META_CONFIG_SQL = `
SELECT "environment", "key", "version", "value"
FROM public."PlatformConfiguration"
WHERE "environment" = $1 AND "key" = $2
LIMIT 2
`;

export const META_CONFIG_QUERY_TIMEOUT_MS = 2_000;

export function createPgMetaConfigRepository(
  db: Pick<Pool, "connect">,
): MetaConfigRepository {
  return {
    async readMeta(environment: string): Promise<MetaConfigRow | null> {
      if (!isDeploymentEnvironment(environment)) {
        throw new MetaConfigurationFailure("INVALID");
      }
      try {
        const client = await db.connect();
        let committed = false;
        let rows: MetaConfigRow[];
        try {
          await client.query(
            `BEGIN READ ONLY; SET LOCAL statement_timeout = ${META_CONFIG_QUERY_TIMEOUT_MS}`,
          );
          const result = await client.query<MetaConfigRow>(META_CONFIG_SQL, [
            environment,
            META_CONFIGURATION_KEY,
          ]);
          await client.query("COMMIT");
          committed = true;
          rows = result.rows;
        } finally {
          // Discard a connection if it might still have an open transaction.
          client.release(!committed);
        }
        if (rows.length > 1) {
          throw new MetaConfigurationFailure("DB_UNAVAILABLE");
        }
        return rows[0] ?? null;
      } catch (error) {
        if (error instanceof MetaConfigurationFailure) throw error;
        throw new MetaConfigurationFailure("DB_UNAVAILABLE");
      }
    },
  };
}
