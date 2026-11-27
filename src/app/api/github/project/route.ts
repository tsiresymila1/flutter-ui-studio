import { authorize, clientOf, failure, json } from "@/server/github/http";
import { readStudioProject } from "@/server/github/open";
import { branchSchema, repoSchema } from "@/server/github/schemas";

/** The project a branch holds (`.studio/project.json` and its images), for "Open from GitHub". */
export async function GET(request: Request): Promise<Response> {
  const auth = authorize(request);
  if (auth instanceof Response) return auth;
  const params = new URL(request.url).searchParams;
  const repo = repoSchema.safeParse(params.get("repo"));
  const branch = branchSchema.safeParse(params.get("branch"));
  if (!repo.success || !branch.success) return json({ error: "Pass ?repo=owner/name&branch=name" }, 400);
  try {
    const project = await readStudioProject(clientOf(auth.session), repo.data, branch.data);
    return project ? json(project) : json({ error: "This branch has no .studio/project.json: it was not pushed from the studio." }, 404);
  } catch (error) {
    return failure(error);
  }
}
