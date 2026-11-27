import { authorize, bodyOf, clientOf, failure, json } from "@/server/github/http";
import { createRepoSchema } from "@/server/github/schemas";

export async function GET(request: Request): Promise<Response> {
  const auth = authorize(request);
  if (auth instanceof Response) return auth;
  try {
    return json({ repos: await clientOf(auth.session).repos() });
  } catch (error) {
    return failure(error);
  }
}

/** Creates a repository (with a first commit) for the signed-in user. */
export async function POST(request: Request): Promise<Response> {
  const auth = authorize(request);
  if (auth instanceof Response) return auth;
  const body = createRepoSchema.safeParse(await bodyOf(request));
  if (!body.success) return json({ error: body.error.issues[0]?.message ?? "Invalid request" }, 400);
  try {
    return json({ repo: await clientOf(auth.session).createRepo(body.data.name, body.data.private) }, 201);
  } catch (error) {
    return failure(error);
  }
}
