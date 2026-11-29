import { z } from "zod";
export declare const createOrganizationSchema: z.ZodObject<{
    organizationName: z.ZodString;
}, z.core.$strip>;
export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;
export declare const updateOrganizationSchema: z.ZodObject<{
    organizationName: z.ZodString;
}, z.core.$strip>;
export type UpdateOrganizationInput = z.infer<typeof updateOrganizationSchema>;
export declare const deleteOrganizationSchema: z.ZodObject<{
    confirm: z.ZodString;
}, z.core.$strip>;
export type DeleteOrganizationInput = z.infer<typeof deleteOrganizationSchema>;
