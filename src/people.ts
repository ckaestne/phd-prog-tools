/**
 * People are identified by andrewID. An andrewID maps mechanically to an email
 * address, so we never store a roster. The exception is the TA form's instructor
 * and advisor fields, which also accept an email address so that people outside
 * CMU can fill out the form or be named as co-advisor. Students are always
 * named by andrewID, so every submission still goes to at least one
 * @andrew.cmu.edu address besides the administrators.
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

/**
 * A deliberately narrow address syntax: one local part, one dotted domain, and
 * nothing that could separate addresses or inject a header (no spaces, commas,
 * angle brackets, quotes or newlines).
 */
const EMAIL = /^[A-Za-z0-9._%+'-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;

export function isEmail(raw: string): boolean {
  return raw.length <= 254 && EMAIL.test(raw);
}

/**
 * Some fields accept an andrewID *or* an email address, so that people outside
 * CMU (an external instructor or co-advisor) can be named. andrewIDs are
 * lowercased; an email address is kept as typed.
 */
export function normalizePerson(raw: string): string {
  const t = raw.trim();
  return t.includes("@") ? t : t.toLowerCase();
}

export function isPerson(raw: string): boolean {
  return isAndrewId(raw) || isEmail(raw);
}

/** The address for an andrewID-or-email field. */
export function addressFor(person: string): string {
  if (isAndrewId(person)) return emailFor(person);
  if (isEmail(person)) return person;
  throw new Error(`not an andrewID or email address: ${person}`);
}

export function emailFor(andrewId: string): string {
  if (!isAndrewId(andrewId)) throw new Error(`not an andrewID: ${andrewId}`);
  return `${andrewId}@andrew.cmu.edu`;
}
