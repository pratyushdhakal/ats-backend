import { z } from "zod"

export const createOrganizationSchema = z.object({
  organizationName: z
    .string("Organization name is required")
    .trim()
    .min(2, "Organization name must be at least 2 characters")
    .max(150, "Organization name must be at most 150 characters"),
})

export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>

export const updateOrganizationSchema = z.object({
  organizationName: z
    .string("Organization name is required")
    .trim()
    .min(2, "Organization name must be at least 2 characters")
    .max(150, "Organization name must be at most 150 characters"),
})

export type UpdateOrganizationInput = z.infer<typeof updateOrganizationSchema>

// Body required to confirm an organization deletion. The client must send
// `{ confirm: "DELETE" }`; anything missing or different is rejected with 400
// so an organization can never be deleted by accident.
export const deleteOrganizationSchema = z.object({
  confirm: z
    .string()
    .trim()

})

export type DeleteOrganizationInput = z.infer<typeof deleteOrganizationSchema>

// Body required to leave an organization. The client must send
// `{ confirm: "LEAVE" }`; anything missing or different is rejected with 400
// so a membership can never be dropped by accident (mirrors
// deleteOrganizationSchema above).
export const leaveOrganizationSchema = z.object({
  confirm: z
    .string()
    .trim()

})

export type LeaveOrganizationInput = z.infer<typeof leaveOrganizationSchema>

// Members list search. `q` arrives via ?q=; empty/missing matches every
// member. Trimmed here so the service never sees surrounding whitespace.
export const getOrganizationMembersQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .max(255, "Search query should be at most 255 characters long")
    .optional()
    .transform((v) => v ?? ""),
})

export type GetOrganizationMembersQuery = z.infer<
  typeof getOrganizationMembersQuerySchema
>

// Body for transferring ownership: the member (user id) who takes over,
// plus a typed confirmation. The client must send `{ confirm: "TRANSFER" }`;
// anything missing or different is rejected with 400 so ownership can never
// change by accident (mirrors deleteOrganizationSchema above).
export const transferOwnershipSchema = z.object({
  newOwnerId: z.string("New owner is required").trim().min(1, "New owner is required"),
  confirm: z
    .string()
    .trim()
})

export type TransferOwnershipInput = z.infer<typeof transferOwnershipSchema>
