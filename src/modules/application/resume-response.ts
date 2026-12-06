import { streamAsset } from "../upload/asset-stream.js"

// Streams a resume through OUR origin. Only the server ever sees the
// (non-expiring) signed Cloudinary URL; the browser gets bytes from the
// app's own route, so the link it holds is scoped.
//
// Shared by the org applications route and the candidate's own application
// route — the header contract must not drift between them. The actual
// streaming/ETag logic lives once in `streamAsset`; this just adapts the
// resume-shaped inputs to it.
export async function streamResume({
  applicantName,
  fileName,
  resumeKey,
  download,
  ifNoneMatch,
  assetBytes,
  resourceType,
  deliveryType,
}: {
  applicantName: string
  // Original upload name; null for resumes stored before it was recorded.
  fileName?: string | null
  resumeKey: string
  download: boolean
  ifNoneMatch?: string | null
  // Present once the application references an asset row; defaults keep older
  // rows (and the public flow) working — resumes are always raw/authenticated.
  assetBytes?: number | null
  resourceType?: string | null
  deliveryType?: string | null
}) {
  return streamAsset(
    {
      assetKey: resumeKey,
      assetBytes: assetBytes ?? null,
      assetFilename: fileName ?? null,
      resourceType: resourceType ?? "raw",
      deliveryType: deliveryType ?? "authenticated",
    },
    {
      download,
      ifNoneMatch,
      fallbackName: `${applicantName} - Resume`,
    }
  )
}