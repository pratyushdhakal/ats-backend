import { z } from "zod"

export const loginSchema = z.object({
  email: z
    .email("Please enter a valid email address")
    .trim()
    .toLowerCase()
    .min(1, "Email is required"),
})

export type ILoginSchema = z.infer<typeof loginSchema>

export const registerSchema = z.object({
  name: z
    .string("Name is required")
    .trim()
    .min(1, "Name is required")
    .max(150, "Name must be at most 150 characters"),
  email: z
    .email("Please enter a valid email address")
    .trim()
    .toLowerCase()
    .min(1, "Email is required"),
})

export type IRegisterSchema = z.infer<typeof registerSchema>
