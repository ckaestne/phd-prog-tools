/**
 * People are identified by andrewID everywhere in this app. An andrewID maps
 * mechanically to an email address, so we never store a roster and never accept
 * a typed email address. That is also the security story: a valid andrewID can
 * only ever produce an @andrew.cmu.edu address, so the app cannot be used to mail
 * arbitrary recipients.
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

/**
 * Resolving a display name is cosmetic: it helps a submitter notice a typo'd
 * andrewID before sending, and makes the email readable. It must never block or
 * fail a submission.
 */
export interface NameLookup {
  name(andrewId: string): Promise<string | null>;
}

/** Default: resolves nothing, so the form simply shows no names. */
export class NoNameLookup implements NameLookup {
  name(_andrewId: string): Promise<string | null> {
    return Promise.resolve(null);
  }
}

export interface LdapOptions {
  url: string;
  base: string;
  /** Attribute holding the andrewID. `cmuAndrewId` at CMU. */
  attr: string;
  /** Empty for an anonymous bind. */
  bindDn: string;
  bindPw: string;
  timeoutMs: number;
}

/**
 * Looks up a display name in CMU's directory.
 *
 * Note on access: an anonymous bind to ldap.cmu.edu succeeds but is permitted to
 * read nothing under ou=Person — every search returns zero entries, including
 * for people who certainly exist. Resolving names therefore needs a service
 * account from Computing Services (or whatever access the host is granted on
 * campus). See the README, and `checkLookup` below, which exists precisely
 * because "bind succeeded, zero results" is indistinguishable from "no such
 * person".
 *
 * A client is created per lookup. That is a little wasteful, but there are only
 * a handful of lookups per submission and it avoids stale-connection handling.
 */
export class LdapNameLookup implements NameLookup {
  constructor(private opts: LdapOptions) {}

  async name(andrewId: string): Promise<string | null> {
    // Also guards the filter: a validated andrewID is [a-z0-9] only, so there is
    // nothing to escape and no way to inject an LDAP filter.
    if (!isAndrewId(andrewId)) return null;

    // Imported lazily so the dependency is only loaded when lookup is enabled.
    const { default: ldap } = await import("ldapjs");
    const client = ldap.createClient({
      url: [this.opts.url],
      timeout: this.opts.timeoutMs,
      connectTimeout: this.opts.timeoutMs,
      reconnect: false,
    });

    try {
      return await withTimeout(
        this.search(client, andrewId),
        this.opts.timeoutMs,
      );
    } finally {
      try {
        client.destroy();
      } catch { /* already gone */ }
    }
  }

  private search(client: LdapClient, andrewId: string): Promise<string | null> {
    return new Promise((resolve, reject) => {
      // An unhandled 'error' on the client would otherwise take the process down.
      client.on("error", reject);
      client.bind(this.opts.bindDn, this.opts.bindPw, (bindErr: Error | null) => {
        if (bindErr) return reject(bindErr);
        client.search(
          this.opts.base,
          {
            filter: `(${this.opts.attr}=${andrewId})`,
            scope: "sub",
            attributes: ["cn", "displayName"],
          },
          (err: Error | null, res: LdapSearchResult) => {
            if (err) return reject(err);
            let name: string | null = null;
            res.on("searchEntry", (entry: LdapEntry) => {
              if (name) return;
              const attrs = entry.pojo?.attributes ?? [];
              const pick = (type: string) =>
                attrs.find((a) => a.type.toLowerCase() === type.toLowerCase())?.values?.[0];
              name = pick("displayName") ?? pick("cn") ?? null;
            });
            res.on("error", reject);
            res.on("end", () => resolve(name));
          },
        );
      });
    });
  }
}

/**
 * "Bind succeeded but returned nothing" cannot be told apart from "this person
 * does not exist", so a lookup with no read access would report every correct
 * andrewID as unknown — worse than showing no names at all. Probing one andrewID
 * that is known to exist is the only way to tell the difference.
 */
export async function checkLookup(lookup: NameLookup, canary: string): Promise<boolean> {
  try {
    return (await lookup.name(canary)) !== null;
  } catch {
    return false;
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`lookup timed out after ${ms}ms`)), ms);
    p.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

// Minimal shapes for the parts of ldapjs we use.
interface LdapEntry {
  pojo?: { attributes: { type: string; values: string[] }[] };
}
interface LdapSearchResult {
  on(event: "searchEntry", cb: (entry: LdapEntry) => void): void;
  on(event: "error", cb: (err: Error) => void): void;
  on(event: "end", cb: () => void): void;
}
interface LdapClient {
  on(event: "error", cb: (err: Error) => void): void;
  bind(dn: string, pw: string, cb: (err: Error | null) => void): void;
  search(
    base: string,
    opts: { filter: string; scope: string; attributes: string[] },
    cb: (err: Error | null, res: LdapSearchResult) => void,
  ): void;
  destroy(): void;
}
