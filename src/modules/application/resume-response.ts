import { HTTPException } from "hono/http-exception"
import { signedAssetUrl } from "../upload/cloudinary.js"

// Streams a resume through OUR origin. Only the server ever sees the
// (non-expiring) signed Cloudinary URL; the browser gets bytes from the
// app's own route, so the link it holds is short-lived and scoped.
//
// Shared by the org applications route and the candidate's own
// application route — the header contract must not drift between them.
export async function streamResume({
  applicantName,
  fileName,
  resumeKey,
  download,
}: {
  applicantName: string
  // Original upload name; null for resumes stored before it was recorded.
  fileName?: string | null
  resumeKey: string
  download: boolean
}) {
  const upstream = await fetch(await signedAssetUrl(resumeKey))
  if (!upstream.ok) {
    throw new HTTPException(502, { message: "Resume could not be loaded" })
  }

  // Prefer the original upload name; older rows have none, so fall back to
  // one derived from the applicant instead of the UUID public_id. Resumes are
  // PDF-only, so the default is an inline viewer; ?download=1 flips it to an
  // attachment.
  const extension = (resumeKey.split(".").pop() ?? "pdf").toLowerCase()
  const fallback = `${applicantName} - Resume.${extension}`
  const preferred = fileName?.trim() || fallback
  const named = preferred.toLowerCase().endsWith(`.${extension}`)
    ? preferred
    : `${preferred}.${extension}`
  const displayName =
    named.replace(/[^\p{L}\p{N}._ -]+/gu, "").trim() || fallback
  const asciiName = displayName.replace(/[^\x20-\x7E]/g, "_")
  const inline = !download && extension.toLowerCase() === "pdf"

  // nosniff matters now that we render on our own origin: the browser must
  // trust this Content-Type instead of guessing.
  return new Response(upstream.body, {
    headers: {
      "Content-Type":
        upstream.headers.get("Content-Type") ?? "application/octet-stream",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(displayName)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  })
}
