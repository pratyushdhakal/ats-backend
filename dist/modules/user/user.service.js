import { count, desc, eq } from "drizzle-orm";
import { db } from "../../db/index.js";
import { organizationUserTable } from "../../db/schema.js";
export async function getBootstrap(userId) {
    const [countRow, latest] = await Promise.all([
        db
            .select({ count: count() })
            .from(organizationUserTable)
            .where(eq(organizationUserTable.userId, userId)),
        db.query.organizationUserTable.findFirst({
            where: eq(organizationUserTable.userId, userId),
            orderBy: desc(organizationUserTable.createdAt),
            columns: { organizationId: true },
        }),
    ]);
    return {
        defaultOrganizationId: latest?.organizationId ?? null,
        organizationCount: countRow[0]?.count ?? 0,
    };
}
