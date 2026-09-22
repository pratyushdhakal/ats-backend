import type { Context } from "hono"
import type { StandardSchemaV1 } from "@standard-schema/spec"

export type RHFFieldError = {
  message: string
  type: string
}

export type RHFErrors = Record<string, RHFFieldError>

function getIssueKey(path: StandardSchemaV1.Issue["path"]): string | undefined {
  const [first, ...rest] = path ?? []
  if (typeof first === "undefined") return undefined
  const root = typeof first === "object" && first !== null ? String((first as { key: unknown }).key) : String(first)

  if (rest.length === 0) return root

  const suffix = rest
    .map((segment) => {
      if (typeof segment === "object" && segment !== null) return `.${String((segment as { key: unknown }).key)}`
      if (typeof segment === "number") return `[${segment}]`
      return `.${String(segment)}`
    })
    .join("")

  return `${root}${suffix}`
}

export function toRHFErrors(issues: readonly StandardSchemaV1.Issue[]): RHFErrors {
  const errors: RHFErrors = {}

  for (const issue of issues) {
    const key = getIssueKey(issue.path) ?? "root"
    // Keep first error per field — matches RHF's single message per field
    if (errors[key]) continue
    errors[key] = {
      message: issue.message,
      type: (issue as { code?: unknown }).code != null ? String((issue as { code?: unknown }).code) : "validation",
    }
  }

  return errors
}

export function validationHook(
  result: { success: boolean; error?: readonly StandardSchemaV1.Issue[]; data?: unknown; target?: string },
  c: Context,
) {
  if (!result.success) {
    return c.json(
      {
        message: "Validation failed",
        errors: toRHFErrors(result.error ?? []),
      },
      400,
    )
  }
  return undefined
}
