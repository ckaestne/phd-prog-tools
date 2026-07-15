/**
 * People are identified by andrewID everywhere in this app. An andrewID maps
 * mechanically to an email address, so we never store a roster and never accept
 * a typed email address. That is also the security story: a valid andrewID can
 * only ever produce an @andrew.cmu.edu address, so the app cannot be used to mail
 * arbitrary recipients.
 */

/** andrewIDs are lowercase alphanumeric, starting with a letter. */
const ANDREW_ID = /^[a-z][a-z0-9]{1,19}$/;

export function normalizeAndrewId(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isAndrewId(raw: string): boolean {
  return ANDREW_ID.test(raw);
}

export function emailFor(andrewId: string): string {
  if (!isAndrewId(andrewId)) throw new Error(`not an andrewID: ${andrewId}`);
  return `${andrewId}@andrew.cmu.edu`;
}

/** Case-insensitive, order-preserving, drops empties. */
export function dedupeEmails(emails: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const email of emails) {
    const trimmed = email.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

/**
 * Resolving a display name is cosmetic: it helps a submitter notice a typo'd
 * andrewID before sending, and makes the email readable. It must never block or
 * fail a submission.
 */
export interface NameLookup {
  name(andrewId: string): Promise<string | null>;
}

/** Default. Used until LDAP is proven to work under Deno. */
export class NoNameLookup implements NameLookup {
  name(_andrewId: string): Promise<string | null> {
    return Promise.resolve(null);
  }
}
