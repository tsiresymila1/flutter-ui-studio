import { authorize, bodyOf, clientOf, failure, json } from "@/server/github/http";
import { createBranchSchema, repoSchema } from "@/server/github/schemas";

export async function GET(request: Request): Promise<Response> {
  const auth = authorize(request);
  if (auth instanceof Response) return auth;
  const repo = repoSchema.safeParse(new URL(request.url).searchParams.get("repo"));
  if (!repo.success) return json({ error: "Pass ?repo=owner/name" }, 400);
  try {
    return json(await clientOf(auth.session).branches(repo.data));
  } catch (error) {
    return failure(error);
  }
}

/** Creates a branch from another one. */
export async function POST(request: Request): Promise<Response> {
  const auth = authorize(request);
  if (auth instanceof Response) return auth;
  const body = createBranchSchema.safeParse(await bodyOf(request));
  if (!body.success) return json({ error: body.error.issues[0]?.message ?? "Invalid request" }, 400);
  try {
    await clientOf(auth.session).createBranch(body.data.repo, body.data.name, body.data.from);
    return json({ ok: true }, 201);
  } catch (error) {
    return failure(error);
  }
}
