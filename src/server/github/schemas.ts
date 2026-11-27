import { z } from "zod";
import { isManaged } from "./client";

export const repoSchema = z.string().regex(/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/, "Use owner/name");
export const repoNameSchema = z.string().regex(/^[A-Za-z0-9_.-]{1,100}$/, "Letters, digits, dots, dashes and underscores");
export const branchSchema = z
  .string()
  .max(100)
  .regex(/^[A-Za-z0-9._\-/]+$/, "Letters, digits, dots, dashes, underscores and slashes")
  .refine((b) => !b.includes("..") && !b.startsWith("/") && !b.endsWith("/") && !b.endsWith(".lock") && !b.includes("//"), "Not a valid branch name");

export const MAX_PUSH_FILES = 500;
export const MAX_PUSH_BYTES = 25 * 1024 * 1024;

/** Only the files a studio project owns can be pushed (`isManaged`): never workflows, hooks or platform folders. */
const pathSchema = z
  .string()
  .max(200)
  .refine((p) => !p.startsWith("/") && !p.includes("\\") && !p.split("/").some((s) => s === ".." || s === "." || s === ""), "Not a relative path")
  .refine(isManaged, "This path is not part of a studio project");

export const pushSchema = z
  .strictObject({
    repo: repoSchema,
    branch: branchSchema,
    message: z.string().trim().min(1).max(500),
    files: z
      .array(z.strictObject({ path: pathSchema, content: z.string(), encoding: z.enum(["utf8", "base64"]) }))
      .min(1)
      .max(MAX_PUSH_FILES),
  })
  .superRefine((body, ctx) => {
    if (new Set(body.files.map((f) => f.path)).size !== body.files.length) ctx.addIssue({ code: "custom", message: "A path is listed twice" });
    if (body.files.reduce((n, f) => n + f.content.length, 0) > MAX_PUSH_BYTES) ctx.addIssue({ code: "custom", message: "The project is too large to push (25 MB)" });
  });

export const createRepoSchema = z.strictObject({ name: repoNameSchema, private: z.boolean() });
export const createBranchSchema = z.strictObject({ repo: repoSchema, name: branchSchema, from: branchSchema });

export const pullRequestSchema = z
  .strictObject({ repo: repoSchema, head: branchSchema, base: branchSchema, title: z.string().trim().min(1).max(256), body: z.string().max(65536).optional() })
  .refine((v) => v.head !== v.base, { message: "The pull request needs two different branches" });
