// Everything that talks to Google Drive lives here.
import { google } from "googleapis";
import { personFromUser, type Person, type RevisionInput } from "./attribution";

/** Google returns revisions in pages; we ask for the biggest page. */
const PAGE_SIZE = 200;
/** We only analyze the newest revisions so big docs stay fast. */
export const MAX_REVISIONS = 150;

const GOOGLE_DOC = "application/vnd.google-apps.document";

/** An error with a friendly message and the HTTP status to send back. */
export class DriveError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

/** Turn a Google API error into a message a student understands. */
export function toDriveError(err: unknown): DriveError {
  if (err instanceof DriveError) return err;
  const e = err as { status?: number; code?: number; response?: { status?: number } };
  const status = e?.status ?? e?.response?.status ?? e?.code;
  if (status === 401) return new DriveError("Sign-in expired. Please sign in again.", 401);
  if (status === 403) return new DriveError("You need edit access to this file.", 403);
  if (status === 404) return new DriveError("Couldn't find that file.", 404);
  if (status === 429) return new DriveError("Google is rate-limiting us. Try again in a minute.", 429);
  return new DriveError("Something went wrong talking to Google Drive.", 502);
}

/**
 * Pull the file ID out of a Google Docs link.
 * Works for links like https://docs.google.com/document/d/<ID>/edit
 * and https://drive.google.com/open?id=<ID>, or a bare ID.
 */
export function extractFileId(input: string): string | null {
  const text = input.trim();
  const fromPath = text.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
  if (fromPath) return fromPath[1];
  const fromQuery = text.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (fromQuery) return fromQuery[1];
  if (/^[a-zA-Z0-9_-]{20,}$/.test(text)) return text;
  return null;
}

/** A Drive client that acts as the signed-in user. */
function driveFor(accessToken: string) {
  const auth = new google.auth.OAuth2();
  auth.setCredentials({ access_token: accessToken });
  return google.drive({ version: "v3", auth });
}

export type FileInfo = { id: string; name: string; mimeType: string };

/** One revision's metadata (no text yet). */
export type RevisionMeta = {
  id: string;
  modifiedTime: string;
  author: Person;
  textUrl?: string; // where to download this revision as plain text
};

/** Get the file's name and type, and check it's a Google Doc. */
export async function getFileInfo(accessToken: string, fileId: string): Promise<FileInfo> {
  try {
    const res = await driveFor(accessToken).files.get({
      fileId,
      fields: "id, name, mimeType",
      supportsAllDrives: true,
    });
    const file = { id: res.data.id ?? fileId, name: res.data.name ?? "Untitled", mimeType: res.data.mimeType ?? "" };
    if (file.mimeType !== GOOGLE_DOC) {
      throw new DriveError("Carried works with Google Docs links right now.", 400);
    }
    return file;
  } catch (err) {
    throw toDriveError(err);
  }
}

/**
 * List the file's revisions, oldest first.
 * If there are more than MAX_REVISIONS, we keep only the newest ones
 * and report `truncated: true`.
 */
export async function listRevisions(
  accessToken: string,
  fileId: string,
): Promise<{ revisions: RevisionMeta[]; truncated: boolean }> {
  const drive = driveFor(accessToken);
  const all: RevisionMeta[] = [];
  let pageToken: string | undefined;

  try {
    do {
      const res = await drive.revisions.list({
        fileId,
        pageSize: PAGE_SIZE,
        pageToken,
        fields: "nextPageToken, revisions(id, modifiedTime, lastModifyingUser(displayName, emailAddress), exportLinks)",
      });
      for (const r of res.data.revisions ?? []) {
        if (!r.id || !r.modifiedTime) continue;
        all.push({
          id: r.id,
          modifiedTime: r.modifiedTime,
          author: personFromUser(r.lastModifyingUser),
          textUrl: r.exportLinks?.["text/plain"],
        });
      }
      pageToken = res.data.nextPageToken ?? undefined;
    } while (pageToken);
  } catch (err) {
    throw toDriveError(err);
  }

  all.sort((a, b) => a.modifiedTime.localeCompare(b.modifiedTime));
  const truncated = all.length > MAX_REVISIONS;
  return { revisions: truncated ? all.slice(-MAX_REVISIONS) : all, truncated };
}

/** How many revision downloads we run at the same time. */
const MAX_PARALLEL_DOWNLOADS = 6;

/** Download each revision as plain text, a few at a time. */
export async function fetchRevisionTexts(
  accessToken: string,
  revisions: RevisionMeta[],
): Promise<RevisionInput[]> {
  const results: RevisionInput[] = new Array(revisions.length);
  let next = 0;

  // Each "worker" keeps grabbing the next revision until none are left.
  async function worker() {
    while (next < revisions.length) {
      const i = next++;
      const rev = revisions[i];
      if (!rev.textUrl) throw new DriveError("Google didn't give us this doc's text.", 502);

      const res = await fetch(rev.textUrl, { headers: { Authorization: `Bearer ${accessToken}` } });
      if (!res.ok) throw toDriveError({ status: res.status });
      // Google adds an invisible "byte order mark" at the start; drop it.
      const text = (await res.text()).replace(/^\uFEFF/, "");
      results[i] = { id: rev.id, modifiedTime: rev.modifiedTime, author: rev.author, text };
    }
  }

  const workers = Array.from({ length: Math.min(MAX_PARALLEL_DOWNLOADS, revisions.length) }, worker);
  await Promise.all(workers);
  return results;
}
