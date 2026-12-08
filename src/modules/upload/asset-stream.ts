import { HTTPException } from "hono/http-exception"
import {
  signedAssetUrl,
  type DeliveryType,
  type ResourceType,
} from "./cloudinary.js"

// The single place that knows how to turn a stored asset into bytes.
// Every owner (application resume, user avatar, org logo) calls this —
// the messy streaming/ETag/header logic is written once, not per table.

export type AssetLike = {
  assetKey: string
  assetBytes: number | null
  assetFilename: string | null
  resourceType: string
  deliveryType: string
}

// A stable, cheap validator: the file's identity + size. Two different files
// never share it, and it lets an unchanged file answer 304 without re-sending
// bytes or re-fetching Cloudinary.
export function assetETag(a: AssetLike) {
  return `"${a.assetKey}:${a.assetBytes ?? 0}"`
}

function contentName(a: AssetLike, fallback: string) {
  const ext = (a.assetKey.split(".").pop() ?? "pdf").toLowerCase()
  const base = a.assetFilename?.trim() || fallback
  const named = base.toLowerCase().endsWith(`.${ext}`) ? base : `${base}.${ext}`
  const clean = named.replace(/[^\p{L}\p{N}._ -]+/gu, "").trim() || fallback
  const ascii = clean.replace(/[^\x20-\x7E]/g, "_")
  return { ext, ascii, utf8: encodeURIComponent(clean) }
}

// Streams an asset through OUR origin. The (non-expiring) signed Cloudinary URL
// is only ever seen here; the browser gets bytes from our route, so the link it
// holds is scoped and never persisted. Revalidates via ETag: an unchanged file
// costs a 304 (no body, no Cloudinary fetch). `max-age=600` lets the browser
// reuse its cached copy for 10 minutes without a request; `must-revalidate`
// forces a re-check after that. Note the tradeoff: a cached copy can outlive a
// logout for up to the max-age window (fine on personal devices, a risk on
// shared ones — lower it if that matters).
export async function streamAsset(
  a: AssetLike,
  opts: {
    download?: boolean
    ifNoneMatch?: string | null
    fallbackName?: string
  } = {}
) {
  const etag = assetETag(a)
  const revalidate = {
    ETag: etag,
    "Cache-Control": "private, max-age=600, must-revalidate",
  }

  if (opts.ifNoneMatch === etag) {
    return new Response(null, { status: 304, headers: revalidate })
  }

  const upstream = await fetch(
    await signedAssetUrl(
      a.assetKey,
      a.resourceType as ResourceType,
      a.deliveryType as DeliveryType
    )
  )
  // The row points at a public_id Cloudinary no longer has (file deleted from
  // the Media Library, or a legacy reference that never existed). That is a
  // missing file, not a gateway failure.
  if (upstream.status === 404) {
    throw new HTTPException(404, { message: "Asset file not found" })
  }
  if (!upstream.ok) {
    throw new HTTPException(502, { message: "Asset could not be loaded" })
  }

  const { ext, ascii, utf8 } = contentName(a, opts.fallbackName ?? "file")
  const inline = !opts.download && ext === "pdf"

  return new Response(upstream.body, {
    headers: {
      "Content-Type":
        upstream.headers.get("Content-Type") ?? "application/octet-stream",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${utf8}`,
      "X-Content-Type-Options": "nosniff",
      ...revalidate,
    },
  })
}