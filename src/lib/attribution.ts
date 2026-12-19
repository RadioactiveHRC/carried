// Pure logic for "who wrote what". No Drive calls in here, so every
// function can be unit-tested with made-up revisions.

/** One teammate. `key` is how we tell people apart. */
export type Person = {
  key: string;
  name: string;
  email?: string;
};

/** The user info Google attaches to each revision. */
export type GoogleUser = {
  displayName?: string | null;
  emailAddress?: string | null;
};

/**
 * Turn Google's user info into a Person.
 * Google often hides other people's email addresses, so we key people
 * by email when we have it and fall back to their display name.
 */
export function personFromUser(user: GoogleUser | null | undefined): Person {
  const email = user?.emailAddress?.trim().toLowerCase() || undefined;
  const name = user?.displayName?.trim() || email || "Unknown editor";
  return { key: email || name, name, email };
}
