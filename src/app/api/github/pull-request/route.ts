import { authorize, bodyOf, clientOf, failure, json } from "@/server/github/http";
import { pullRequestSchema } from "@/server/github/schemas";

/** Opens a pull request (or returns the one already open for the branch). */
export async function POST(request: Request): Promise<Response> {
  const auth = authorize(request);
  if (auth instanceof Response) return auth;
  const body = pullRequestSchema.safeParse(await bodyOf(request));
  if (!body.success) return json({ error: body.error.issues[0]?.message ?? "Invalid request" }, 400);
  const { repo, ...input } = body.data;
  try {
    const pr = await clientOf(auth.session).openPullRequest(repo, input);
    return json(pr, pr.existing ? 200 : 201);
  } catch (error) {
    return failure(error);
  }
}
