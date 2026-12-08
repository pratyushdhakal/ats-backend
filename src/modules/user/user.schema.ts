import z from "zod"

// Confirm step after the browser uploads straight to Cloudinary. The public_id
// must live in the signed-in user's own avatar folder — the route checks that
// with `isAvatarKeyForUser` before the service writes anything.
export const setAvatarSchema = z.object({
  publicId: z.string().trim().min(1).max(512),
  // Cloudinary reports the stored size; metadata only, never trusted for
  // access control.
  bytes: z
    .number()
    .int()
    .positive()
    .max(10 * 1024 * 1024)
    .optional(),
  // Display-only name. Keep only the final path component so a spoofed
  // "C:\\fakepath\\avatar.webp" can't leak a path into the row.
  filename: z
    .string()
    .trim()
    .max(255)
    .optional()
    .transform((v) => v?.split(/[\\/]/).pop()?.trim() || null),
})

export type SetAvatarInput = z.infer<typeof setAvatarSchema>
