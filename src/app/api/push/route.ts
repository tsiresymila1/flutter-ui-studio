/** Sends a push notification to an FCM topic. Requires FIREBASE_SERVICE_ACCOUNT (JSON) on the server. */
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const body = (await request.json().catch(() => null)) as { title?: string; body?: string; topic?: string } | null;
  if (!body?.title?.trim() || !body?.body?.trim() || !body?.topic?.trim()) return Response.json({ error: "Title, body and topic are required" }, { status: 400 });
  const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
  if (!serviceAccount) return Response.json({ error: "FIREBASE_SERVICE_ACCOUNT (service account JSON) is not configured on the server." }, { status: 503 });
  try {
    const { getApps, initializeApp } = await import("firebase-admin/app");
    const { getMessaging } = await import("firebase-admin/messaging");
    if (getApps().length === 0) initializeApp(JSON.parse(serviceAccount));
    const response = await getMessaging().send({
      topic: body.topic,
      notification: { title: body.title, body: body.body },
    });
    return Response.json({ ok: true, messageId: response });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Push failed" }, { status: 502 });
  }
}
