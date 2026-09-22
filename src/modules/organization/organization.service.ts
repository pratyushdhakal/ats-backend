import { db } from "../../db/index.js"
import { organizationTable, organizationUserTable } from "../../db/schema.js"

export async function createOrganization(userId: string, name: string) {
  const createdOrg = await db.transaction(async (tx) => {
    const [newOrg] = await tx
      .insert(organizationTable)
      .values({
        name,
        ownerId: userId,
      })
      .returning({
        id: organizationTable.id,
        name: organizationTable.name,
      })

    await tx.insert(organizationUserTable).values({
      organizationId: newOrg.id,
      userId,
      role: "admin",
    })

    return newOrg
  })

  return createdOrg
}
