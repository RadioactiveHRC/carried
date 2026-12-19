// POST /api/analyze  { url: "https://docs.google.com/document/d/..." }
import { getToken } from "next-auth/jwt";
import { attribute, type Analysis } from "@/lib/attribution";
import { DriveError, extractFileId, fetchRevisionTexts, getFileInfo, listRevisions } from "@/lib/drive";

// Big docs can take a while to download, so allow up to 60 seconds.
export const maxDuration = 60;

/** Read Google's access token out of the encrypted login cookie. */
async function readAccessToken(req: Request): Promise<string> {
  // The cookie name (and salt) is different on https and http.
  const secure =
    req.headers.get("x-forwarded-proto") === "https" || new URL(req.url).protocol === "https:";
  const cookieName = secure ? "__Secure-authjs.session-token" : "authjs.session-token";

  const token = await getToken({
    req,
    secret: process.env.AUTH_SECRET,
    secureCookie: secure,
    salt: cookieName,
  });

  const accessToken = typeof token?.accessToken === "string" ? token.accessToken : null;
  const expiresAt = typeof token?.expiresAt === "number" ? token.expiresAt : 0;
  if (!accessToken) throw new DriveError("Please sign in with Google first.", 401);
  if (expiresAt && expiresAt * 1000 < Date.now()) {
    throw new DriveError("Sign-in expired. Please sign in again.", 401);
  }
  return accessToken;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as { url?: unknown };
    const fileId = typeof body.url === "string" ? extractFileId(body.url) : null;
    if (!fileId) throw new DriveError("That doesn't look like a Google Docs link.", 400);

    const accessToken = await readAccessToken(req);
    const file = await getFileInfo(accessToken, fileId);
    const { revisions, truncated } = await listRevisions(accessToken, fileId);
    const withText = await fetchRevisionTexts(accessToken, revisions);
    const { people, events } = attribute(withText, { truncated });

    const analysis: Analysis = {
      file: { id: file.id, name: file.name },
      revisionCount: revisions.length,
      truncated,
      people,
      events,
    };
    return Response.json(analysis);
  } catch (err) {
    const e = err instanceof DriveError ? err : new DriveError("Something went wrong.", 500);
    if (!(err instanceof DriveError)) console.error(err);
    return Response.json({ error: e.message }, { status: e.status });
  }
}
