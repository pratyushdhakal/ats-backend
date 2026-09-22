import { z } from "zod"

export function isSafeRedirect(v: string): boolean {
  try {
    const d = decodeURIComponent(v)
    return (
      d.startsWith("/") &&
      !d.startsWith("//") &&
      !d.startsWith("/\\") &&
      !d.toLowerCase().startsWith("/%2f") &&
      !d.toLowerCase().startsWith("/%5c")
    )
  } catch {
    return false
  }
}

const callbackURL = z.string().optional()
const email = z.email("Please enter a valid email address").trim().toLowerCase().min(1, "Email is required")



export const loginSchema = z.object({
  email,
  callbackURL,
})

export type ILoginSchema = z.infer<typeof loginSchema>

export const registerSchema = z.object({
  name: z
    .string("Name is required")
    .trim()
    .min(1, "Name is required")
    .max(150, "Name must be at most 150 characters"),
  email,
  callbackURL,
})

export type IRegisterSchema = z.infer<typeof registerSchema>
