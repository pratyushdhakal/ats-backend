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
