import { z } from "zod";
export declare const createOrganizationSchema: z.ZodObject<{
    organizationName: z.ZodString;
}, z.core.$strip>;
export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;
