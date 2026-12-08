import z from "zod"
import { HTTPException } from "hono/http-exception"
import { extensionFor, type UploadTarget } from "./cloudinary.js"

// Shared by the org upload route and the public apply/edit routes: all of
// them hand the browser a Cloudinary signature, so the cap and the type
// allowlist must be identical everywhere.
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024

export const RESUME_MIME_TYPES: readonly string[] = ["application/pdf"]

export const AVATAR_MIME_TYPES: readonly string[] = [
  "image/jpeg",
  "image/png",
  "image/webp",
]

// Org uploads choose a target; public apply/edit endpoints only ever sign
// resumes, so they use the narrower schema below.
export const uploadSignatureSchema = z.object({
  target: z.enum(["resume", "avatar"]),
  contentType: z.string().min(1),
  size: z.number().int().positive(),
})

export const resumeUploadSignatureSchema = z.object({
  contentType: z.string().min(1),
  size: z.number().int().positive(),
})

// Personal avatar uploads (POST /api/me/avatar/signature). No `target`:
// this route only ever signs a user avatar.
export const avatarUploadSignatureSchema = z.object({
  contentType: z.string().min(1),
  size: z.number().int().positive(),
})

export type UploadSignatureInput = z.infer<typeof uploadSignatureSchema>
export type ResumeUploadSignatureInput = z.infer<
  typeof resumeUploadSignatureSchema
>

export function assertUploadSize(size: number) {
  if (size > MAX_UPLOAD_BYTES) {
    throw new HTTPException(413, { message: "File is larger than 10 MB" })
  }
}

// Size is client-reported (Cloudinary's Free plan enforces 10 MB on its side
// regardless); the content type is authoritative here and decides the
// extension, never the filename.
export function assertUploadContentType(
  target: UploadTarget,
  contentType: string
) {
  const allowed = target === "resume" ? RESUME_MIME_TYPES : AVATAR_MIME_TYPES
  if (!allowed.includes(contentType) || !extensionFor(contentType)) {
    throw new HTTPException(415, {
      message:
        target === "resume"
          ? "Resume must be a PDF"
          : "Avatar must be a JPG, PNG or WebP image",
    })
  }
}
