import { authorize, bodyOf, clientOf, failure, json } from "@/server/github/http";
import { pushSchema } from "@/server/github/schemas";

/** One commit with the generated project on the chosen branch. */
export async function POST(request: Request): Promise<Response> {
  const auth = authorize(request);
  if (auth instanceof Response) return auth;
  const body = pushSchema.safeParse(await bodyOf(request));
  if (!body.success) return json({ error: body.error.issues[0]?.message ?? "Invalid request" }, 400);
  try {
    return json(await clientOf(auth.session).push(body.data.repo, body.data.branch, body.data.files, body.data.message));
  } catch (error) {
    return failure(error);
  }
}
