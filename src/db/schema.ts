import { eq, relations, sql } from "drizzle-orm"
import {
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core"
import { JOB_STATUSES, WORK_TYPES } from "../lib/job-options.js"

export const stageEnum = pgEnum("stage", [
  "applied",
  "screening",
  "interview",
  "offer",
  "hired",
  "rejected",
])

export const jobStatusEnum = pgEnum("jobStatus", JOB_STATUSES)

export const workTypeEnum = pgEnum("workType", WORK_TYPES)

export const inviteStatusEnum = pgEnum("inviteStatus", ["active", "max", "revoked"])

export const roleEnum = pgEnum("role", ["admin", "user"])

export const sourceEnum = pgEnum("source", ["admin", "application", "import"])

export const confirmationStatusEnum = pgEnum("confirmation_status", [
  "pending",
  "confirmed",
  "declined",
  "expired",
])

export const applicationTokenPurposeEnum = pgEnum(
  "application_token_purpose",
  ["confirm", "view", "decline"]
)

export const organizationTable = pgTable("organization", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 150 }).notNull(),
  ownerId: text("owner_id")
    .notNull()
    .references(() => userTable.id),
  createdAt: timestamp("created_at", { mode: "string", withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { mode: "string", withTimezone: true })
    .notNull()
    .$onUpdate(() => new Date().toISOString())
    .defaultNow(),
})

export const userTable = pgTable("user", {
  id: text("id").primaryKey(),
  name: varchar("name", { length: 150 }).notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  // Better Auth's built-in field; kept for OAuth-style images. Our avatar
  // flow uses `avatarAssetId` below, so this is not the source of truth.
  image: text("image"),
  // The current avatar (Cloudinary public_id + delivery metadata live in
  // `asset`). Null when the user has not uploaded a photo.
  avatarAssetId: uuid("avatar_asset_id").references(() => assetTable.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at", { mode: "string", withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { mode: "string", withTimezone: true })
    .notNull()
    .$onUpdate(() => new Date().toISOString())
    .defaultNow(),
})

export const jobTable = pgTable(
  "job",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizationTable.id, { onDelete: "cascade" }),
    title: varchar("title", { length: 255 }).notNull(),
    description: text("description").notNull(),
    status: jobStatusEnum("status").notNull().default("active"),
    workType: workTypeEnum("work_type").notNull().default("onsite"),
    location: varchar("location", { length: 255 }),
    maxCapacity: integer("max_capacity"),
    // NOT NULL: every job is created with a public slug (job.service.ts
    // derives one from the title + id and never rotates it), and the
    // public job page is addressed by it. A job without one would be
    // unreachable at /jobs/:slug — which is exactly the link the
    // candidate needs when an expired application has to be re-applied.
    publicSlug: varchar("public_slug", { length: 128 }).unique().notNull(),
    isPublic: boolean("is_public").notNull().default(true),
    createdAt: timestamp("created_at", { mode: "string", withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "string", withTimezone: true })
      .notNull()
      .$onUpdate(() => new Date().toISOString())
      .defaultNow(),
  },
  (table) => [
    index("job_org_status_worktype_idx").on(
      table.organizationId,
      table.status,
      table.workType
    ),
  ]
)

export const candidateTable = pgTable(
  "candidate",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizationTable.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 150 }).notNull(),
    email: text("email").notNull(),
    phone: varchar("phone", { length: 20 }).notNull(),
    source: sourceEnum("source").notNull().default("admin"),
    hasConfirmedApplication: boolean("has_confirmed_application")
      .notNull()
      .default(false),
    createdAt: timestamp("created_at", { mode: "string", withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "string", withTimezone: true })
      .notNull()
      .$onUpdate(() => new Date().toISOString())
      .defaultNow(),
  },
  (table) => [unique().on(table.email, table.organizationId)]
)

// ---------------------------------------------------------------
// ASSET — one uploaded file (Cloudinary), referenced by any owner
// (application resume, user avatar, org logo). The messy storage +
// streaming details live in one place; owners hold an `asset_id`.
// The DB stores the public_id, never a signed URL.
// ---------------------------------------------------------------
export const assetTable = pgTable("asset", {
  id: uuid("id").primaryKey().defaultRandom(),
  // Cloudinary public_id — the source of truth.
  assetKey: text("asset_key").notNull(),
  // Size in bytes; feeds the ETag and the download header.
  assetBytes: integer("asset_bytes"),
  // Original upload name, display/download only.
  assetFilename: varchar("asset_filename", { length: 255 }),
  // "raw" (pdf/doc) or "image".
  resourceType: text("resource_type").notNull().default("raw"),
  // "authenticated" (private) or "upload" (public).
  deliveryType: text("delivery_type").notNull().default("authenticated"),
  createdAt: timestamp("created_at", { mode: "string", withTimezone: true })
    .notNull()
    .defaultNow(),
})

export const applicationTable = pgTable(
  "application",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    jobId: uuid("job_id")
      .notNull()
      .references(() => jobTable.id, { onDelete: "cascade" }),
    candidateId: uuid("candidate_id")
      .notNull()
      .references(() => candidateTable.id, { onDelete: "cascade" }),
    applicantName: varchar("applicant_name", { length: 255 }).notNull(),
    applicantEmail: varchar("applicant_email", { length: 255 }).notNull(),
    applicantPhone: varchar("applicant_phone", { length: 32 }).notNull(),
    // The uploaded resume (Cloudinary public_id + display name live in the
    // asset row). This is the ONLY resume reference on the application —
    // streamed through the shared asset helper.
    assetId: uuid("asset_id").references(() => assetTable.id, {
      onDelete: "set null",
    }),
    notes: text("notes"),
    status: stageEnum("status").notNull().default("applied"),
    source: sourceEnum("source").notNull().default("admin"),
    confirmationStatus: confirmationStatusEnum("confirmation_status")
      .notNull()
      .default("pending"),
    confirmedAt: timestamp("confirmed_at", {
      mode: "string",
      withTimezone: true,
    }),
    createdAt: timestamp("created_at", { mode: "string", withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "string", withTimezone: true })
      .notNull()
      .$onUpdate(() => new Date().toISOString())
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("application_job_candidate_uq").on(
      table.jobId,
      table.candidateId
    ),
    index("application_job_confirmation_idx").on(
      table.jobId,
      table.confirmationStatus
    ),
    index("application_candidate_idx").on(table.candidateId),
    index("application_status_idx").on(table.status),
    index("application_created_at_idx").on(table.createdAt),
  ]
)

// ---------------------------------------------------------------
// CANDIDATE_SESSION — "this browser already proved it's this person"
// One row per (candidate, browser). Created when a confirm token is
// used; lets repeat applications skip the confirm-email step.
// TTL = 90d, sliding on use (constants live in the application
// service, not here). Revoke-all = delete rows for the candidate
// (FK cascade does it).
// ---------------------------------------------------------------
export const candidateSessionTable = pgTable(
  "candidate_session",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    candidateId: uuid("candidate_id")
      .notNull()
      .references(() => candidateTable.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(), // sha256(token) base64url — never raw
    expiresAt: timestamp("expires_at", { mode: "string", withTimezone: true })
      .notNull(),
    createdAt: timestamp("created_at", { mode: "string", withTimezone: true })
      .notNull()
      .defaultNow(),
    lastUsedAt: timestamp("last_used_at", { mode: "string", withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("candidate_session_token_uq").on(table.tokenHash),
    index("candidate_session_candidate_idx").on(table.candidateId),
    index("candidate_session_expires_at_idx").on(table.expiresAt),
  ]
)

// ---------------------------------------------------------------
// APPLICATION_TOKEN — emailed-link tokens.
// purpose: 'confirm' | 'view' | 'decline' (pg enum; extending it needs
// a migration). usedAt null until clicked; hash lookup + expiry +
// usedAt make confirm/decline single-use. 'view' is reusable within
// its TTL — until the link-email mint ROTATES the live generation
// (application.notify.ts: newest email wins, old hash overwritten in
// place) or a decline claim SUPERSEDES the sibling view link (using
// the decline link ends all emailed access for the pair, public.service).
// The partial unique index below makes "at most one LIVE generation
// per (application, purpose)" structural: confirm keeps its
// mark-used-then-insert history; view/decline rotate in place.
// TTL: confirm 24h, view/decline 7d (set by the minting sites).
// ---------------------------------------------------------------
export const applicationTokenTable = pgTable(
  "application_token",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applicationTable.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    purpose: applicationTokenPurposeEnum("purpose").notNull(),
    expiresAt: timestamp("expires_at", { mode: "string", withTimezone: true })
      .notNull(),
    usedAt: timestamp("used_at", { mode: "string", withTimezone: true }),
    createdAt: timestamp("created_at", { mode: "string", withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("application_token_hash_uq").on(table.tokenHash),
    // One LIVE link per (application, purpose): the WHERE predicate keeps
    // dead (usedAt) rows — including the confirm flow's historical ones —
    // out of the index, so they never violate it.
    uniqueIndex("application_token_unclaimed_pair_uq")
      .on(table.applicationId, table.purpose)
      .where(sql`used_at IS NULL`),
    index("application_token_app_idx").on(table.applicationId),
    index("application_token_expires_at_idx").on(table.expiresAt),
  ]
)

// Per-org candidate email overrides for stage moves. Sparse: a row
// exists only where an org customized the message or toggled it off;
// a missing row means "system default for this stage" (code-level
// templates, enabled). subject/body null = default for that field.
export const organizationStageEmailTable = pgTable(
  "organization_stage_email",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizationTable.id, { onDelete: "cascade" }),
    stage: stageEnum("stage").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    subject: text("subject"),
    body: text("body"),
    createdAt: timestamp("created_at", { mode: "string", withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "string", withTimezone: true })
      .notNull()
      .$onUpdate(() => new Date().toISOString())
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("organization_stage_email_org_stage_uq").on(
      table.organizationId,
      table.stage
    ),
  ]
)

export const organizationUserTable = pgTable(
  "organization_user",
  {
    role: roleEnum("role").notNull().default("user"),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizationTable.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { mode: "string", withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "string", withTimezone: true })
      .notNull()
      .$onUpdate(() => new Date().toISOString())
      .defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.userId] })]
)

export const inviteTable = pgTable("invite", {
  id: uuid("id").primaryKey().defaultRandom(),
  token: text("token").notNull().unique(),
  status: inviteStatusEnum("status").notNull().default("active"),
  role: roleEnum("role").notNull(),
  maxUses: integer("max_uses").notNull().default(1),
  usesCount: integer("uses_count").notNull().default(0),
  expiresAt: timestamp("expires_at", {
    mode: "string",
    withTimezone: true,
  }).notNull(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organizationTable.id, { onDelete: "cascade" }),
  createdBy: text("created_by").references(() => userTable.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { mode: "string", withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { mode: "string", withTimezone: true })
    .notNull()
    .$onUpdate(() => new Date().toISOString())
    .defaultNow(),
},
  (table) => [
    uniqueIndex("one_active_invite_per_role")
      .on(table.organizationId, table.role)
      .where(eq(table.status, "active")),

  ])

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
  },
  (table) => [index("session_userId_idx").on(table.userId)]
)

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at"),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("account_userId_idx").on(table.userId)]
)

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)]
)

export type User = typeof userTable.$inferSelect
export type NewUser = typeof userTable.$inferInsert

export const userRelations = relations(userTable, ({ many, one }) => ({
  sessions: many(session),
  accounts: many(account),
  organizations: many(organizationUserTable),
}))

export const sessionRelations = relations(session, ({ one }) => ({
  user: one(userTable, {
    fields: [session.userId],
    references: [userTable.id],
  }),
}))

export const accountRelations = relations(account, ({ one }) => ({
  user: one(userTable, {
    fields: [account.userId],
    references: [userTable.id],
  }),
}))

export const organizationRelations = relations(
  organizationTable,
  ({ one, many }) => {
    return {
      users: many(organizationUserTable),
      invites: one(inviteTable),
    }
  }
)

export const inviteRelations = relations(inviteTable, ({ one }) => ({
  organization: one(organizationTable, {
    fields: [inviteTable.organizationId],
    references: [organizationTable.id],
  }),
}))

export const organizationUserRelations = relations(
  organizationUserTable,
  ({ one }) => {
    return {
      user: one(userTable, {
        fields: [organizationUserTable.userId],
        references: [userTable.id],
      }),
      organization: one(organizationTable, {
        fields: [organizationUserTable.organizationId],
        references: [organizationTable.id],
      }),
    }
  }
)

export const jobRelations = relations(jobTable, ({ many }) => ({
  applications: many(applicationTable),
}))

export const candidateRelations = relations(candidateTable, ({ many }) => ({
  applications: many(applicationTable),
}))

export const applicationRelations = relations(applicationTable, ({ one }) => ({
  job: one(jobTable, {
    fields: [applicationTable.jobId],
    references: [jobTable.id],
  }),
  candidate: one(candidateTable, {
    fields: [applicationTable.candidateId],
    references: [candidateTable.id],
  }),
}))
