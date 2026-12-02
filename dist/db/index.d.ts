import { Pool } from "@neondatabase/serverless";
import { type NeonDatabase } from "drizzle-orm/neon-serverless";
import * as schema from "./schema.js";
type DbInstance = {
    pool: Pool;
    db: NeonDatabase<typeof schema> & {
        $client: Pool;
    };
};
declare function createInstance(connectionString: string): DbInstance;
export declare const db: NeonDatabase<typeof schema> & {
    $client: Pool;
};
export declare const requestDb: {
    enabled: boolean;
    create: typeof createInstance;
    run: <T>(instance: DbInstance, fn: () => Promise<T>) => Promise<T>;
    close: (instance: DbInstance) => Promise<void>;
};
export declare function closeDb(): Promise<void>;
export {};
