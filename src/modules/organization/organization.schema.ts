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
    .string("Confirmation is required")
    .trim()
    .min(1, "Confirmation is required")
    .refine((value) => value === "DELETE", {
      message: 'Type "DELETE" to confirm deletion.',
    }),
})

export type DeleteOrganizationInput = z.infer<typeof deleteOrganizationSchema>
