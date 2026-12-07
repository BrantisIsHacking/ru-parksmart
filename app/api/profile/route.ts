import { sanitizeProfile } from "@/lib/profileSchema";
import { accountFrom, errorResponse, HttpError } from "@/lib/server/identity";
import { rateLimit } from "@/lib/server/rateLimit";
import { getStore } from "@/lib/server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The signed-in student's saved profile, or null if they haven't saved one yet. */
export async function GET(req: Request) {
  try {
    const id = await accountFrom(req);
    rateLimit(`profile-read:${id}`, 60, 60_000);
    return Response.json({ profile: await getStore().getProfile(id) });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Save the profile ({ profile }), or delete it ({ profile: null }). */
export async function POST(req: Request) {
  try {
    const id = await accountFrom(req);
    rateLimit(`profile-write:${id}`, 30, 60_000);
    const body = (await req.json().catch(() => null)) as { profile?: unknown } | null;
    if (!body || !("profile" in body)) throw new HttpError(400, "Send { profile }");
    if (body.profile === null) {
      await getStore().deleteProfile(id);
      return Response.json({ ok: true, profile: null });
    }
    const profile = sanitizeProfile(body.profile);
    if (!profile) throw new HttpError(400, "That profile isn't valid");
    await getStore().putProfile(id, profile);
    return Response.json({ ok: true, profile });
  } catch (e) {
    return errorResponse(e);
  }
}
