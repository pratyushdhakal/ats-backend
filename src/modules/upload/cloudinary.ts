// Cloudinary helpers without the cloudinary SDK: that package assumes Node
// APIs and would bloat the Worker bundle. Cloudinary's upload signature is
// SHA-1 over the alphabetically sorted params + api_secret, and a delivery
// signature is the first 8 chars of base64(SHA-1(path + api_secret)) — both
// are one Web Crypto call, so this runs identically under tsx and wrangler.
//
// Docs: https://cloudinary.com/documentation/authentication_signatures
//       https://cloudinary.com/documentation/control_access_to_media

export type UploadTarget = "resume" | "avatar"

export type ResourceType = "raw" | "image"
export type DeliveryType = "authenticated" | "upload"

const TARGETS = {
  // Resumes are PII: raw (no transformations) + authenticated delivery, so
  // the original is only reachable through a signed URL.
  resume: { resourceType: "raw", deliveryType: "authenticated", folder: "resumes" },
  // Avatars are public on purpose: the CDN can transform them on the fly.
  avatar: { resourceType: "image", deliveryType: "upload", folder: "avatars" },
} as const satisfies Record<
  UploadTarget,
  { resourceType: ResourceType; deliveryType: DeliveryType; folder: string }
>

// MIME -> extension. Never trust the filename's extension: derive it here so
// a client cannot smuggle a .html or .exe into a claim of "application/pdf".
const EXTENSIONS: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
}

function config() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME
  const apiKey = process.env.CLOUDINARY_API_KEY
  const apiSecret = process.env.CLOUDINARY_API_SECRET
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error(
      "Cloudinary is not configured: CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET"
    )
  }
  return { cloudName, apiKey, apiSecret }
}

async function sha1(input: string) {
  return new Uint8Array(
    await crypto.subtle.digest("SHA-1", new TextEncoder().encode(input))
  )
}

const sha1Hex = async (input: string) =>
  Buffer.from(await sha1(input)).toString("hex")

// URL-safe base64: standard base64 can emit `+` and `/`, and a `/` inside
// the `s--sig--` path segment breaks routing while `+` fails verification.
// Cloudinary expects the RFC 4648 url-safe alphabet here.
const sha1Base64Url = async (input: string) =>
  Buffer.from(await sha1(input))
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")

// Cloudinary signs every request param (sorted by key, joined `k=v&`) plus
// the api_secret. `file`, `api_key`, `cloud_name`, `resource_type` and
// `signature` are excluded — resource_type lives in the URL path instead.
export async function signParams(params: Record<string, string | number>) {
  const toSign = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join("&")
  return sha1Hex(toSign + config().apiSecret)
}

export function extensionFor(contentType: string) {
  return EXTENSIONS[contentType]
}

// A resumeKey must point inside the owning org's own folder — otherwise a
// caller could attach another org's asset by guessing a public_id. Shared by
// the org link route and the public apply/edit routes.
export function isResumeKeyForOrganization(
  publicId: string,
  organizationId: string
) {
  return publicId.startsWith(`hireflow/${organizationId}/resumes/`)
}

// A user avatar key must point inside that user's own folder — otherwise a
// caller could attach another user's upload by guessing a public_id. `..` is
// rejected too: Cloudinary treats it literally, but URL normalizers may not.
export function isAvatarKeyForUser(publicId: string, userId: string) {
  return (
    publicId.startsWith(`hireflow/users/${userId}/avatars/`) &&
    !publicId.includes("..")
  )
}

// The DB stores the public_id; this is the only place that knows the delivery
// transform. 256px covers the largest avatar in the app on a 2x display.
export function publicAvatarUrl(publicId: string, size = 256) {
  const { cloudName } = config()
  return `https://res.cloudinary.com/${cloudName}/image/upload/w_${size},h_${size},c_fill,g_face,f_auto,q_auto/${publicId}`
}

// Shared signer. `scopePath` is the folder segment between `hireflow/` and
// the target folder: an org id for org uploads, `users/<userId>` for avatars.
async function signUpload(
  scopePath: string,
  target: UploadTarget,
  contentType: string
) {
  const { cloudName, apiKey } = config()
  const { resourceType, deliveryType, folder } = TARGETS[target]
  const extension = EXTENSIONS[contentType]
  if (!extension) throw new Error(`Unsupported content type: ${contentType}`)

  // Raw public_ids must carry the extension; image ones must not (format is
  // tracked separately, and a dotted public_id would be part of the ID).
  const suffix = resourceType === "raw" ? `.${extension}` : ""
  const publicId = `hireflow/${scopePath}/${folder}/${crypto.randomUUID()}${suffix}`
  const timestamp = Math.floor(Date.now() / 1000)
  const params = { public_id: publicId, timestamp, type: deliveryType }

  return {
    cloudName,
    apiKey,
    timestamp,
    signature: await signParams(params),
    publicId,
    resourceType,
    deliveryType,
    // Client posts multipart straight here; the file never touches the Worker.
    uploadUrl: `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/upload`,
    extension,
  }
}

export async function createUploadSignature(
  organizationId: string,
  target: UploadTarget,
  contentType: string
) {
  return signUpload(organizationId, target, contentType)
}

// User avatars are personal, not org-owned: the profile menu also renders
// outside an organization (public navbar, /home), so they live under
// `hireflow/users/<userId>/avatars/` instead of an org folder.
export async function createUserAvatarSignature(
  userId: string,
  contentType: string
) {
  return signUpload(`users/${userId}`, "avatar", contentType)
}

// Authenticated assets need the path signed. This signature never expires,
// which is exactly why it must stay server-side: the download route fetches
// this URL and streams the bytes, so the browser only ever sees our route.
export async function signedAssetUrl(
  publicId: string,
  resourceType: ResourceType = "raw",
  deliveryType: DeliveryType = "authenticated"
) {
  const { cloudName, apiSecret } = config()
  if (deliveryType === "upload") {
    return `https://res.cloudinary.com/${cloudName}/${resourceType}/upload/${publicId}`
  }
  const signature = (await sha1Base64Url(publicId + apiSecret)).slice(0, 8)
  return `https://res.cloudinary.com/${cloudName}/${resourceType}/authenticated/s--${signature}--/${publicId}`
}

// Called when an application/candidate is deleted so resumes don't sit in the
// account forever (storage credits + PII retention). `invalidate` purges the
// CDN copy too.
export async function destroyAsset(
  publicId: string,
  resourceType: ResourceType,
  deliveryType: DeliveryType
) {
  const { cloudName, apiKey } = config()
  const timestamp = Math.floor(Date.now() / 1000)
  const params = {
    invalidate: "true",
    public_id: publicId,
    timestamp,
    type: deliveryType,
  }

  const body = new URLSearchParams({
    api_key: apiKey,
    invalidate: params.invalidate,
    public_id: params.public_id,
    timestamp: String(timestamp),
    type: params.type,
    signature: await signParams(params),
  })

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/destroy`,
    { method: "POST", body }
  )
  if (!response.ok) {
    throw new Error(`Cloudinary destroy failed (${response.status})`)
  }
  return (await response.json()) as { result: string }
}
