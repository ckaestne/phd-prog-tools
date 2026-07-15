/**
 * People are identified by andrewID everywhere in this app. An andrewID maps
 * mechanically to an email address, so we never store a roster and never accept
 * a typed email address. That is also the security story: a valid andrewID can
 * only ever produce an @andrew.cmu.edu address, so the app cannot be used to mail
 * arbitrary recipients.
 *
 * There is deliberately no name lookup. CMU's LDAP (ldap.cmu.edu) permits an
 * anonymous bind but returns nothing under ou=Person, so resolving names would
 * need a directory service account. Submitters are pointed at
 * https://directory.andrew.cmu.edu instead, which is where they would look an
 * andrewID up anyway.
 */

/** andrewIDs are lowercase alphanumeric, starting with a letter. */
const ANDREW_ID = /^[a-z][a-z0-9]{1,8}$/;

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
