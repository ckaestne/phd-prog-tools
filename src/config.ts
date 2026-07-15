/**
 * Config comes from env vars and is validated once at boot. A typo'd admin
 * address should crash startup, not silently drop a recipient months later.
 */

export type MailMode = "dev" | "smtp";

export interface Config {
  port: number;
  baseUrl: string;
  dataDir: string;
  mailMode: MailMode;
  mailFrom: string;
  adminsWriting: string[];
  adminsTa: string[];
  ldap: {
    enabled: boolean;
    url: string;
    base: string;
    attr: string;
    bindDn: string;
    bindPw: string;
    timeoutMs: number;
    /** An andrewID known to exist, used to verify lookup really works at boot. */
    canary: string;
  };
  smtp: { host: string; port: number; user: string; pass: string };
  maxPdfBytes: number;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function addressList(raw: string, key: string, problems: string[]): string[] {
  const list = raw.split(",").map((s) => s.trim()).filter(Boolean);
  for (const addr of list) {
    if (!EMAIL.test(addr)) problems.push(`${key}: "${addr}" is not an email address`);
  }
  return list;
}

function intVar(
  raw: string | undefined,
  fallback: number,
  key: string,
  problems: string[],
): number {
  if (raw === undefined || raw === "") return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) problems.push(`${key}: "${raw}" is not a positive integer`);
  return n;
}

export function loadConfig(env = Deno.env.toObject()): Config {
  const problems: string[] = [];
  const get = (key: string) => env[`PHDFORMS_${key}`] ?? "";

  const mailModeRaw = get("MAIL_MODE") || "dev";
  if (mailModeRaw !== "dev" && mailModeRaw !== "smtp") {
    problems.push(`MAIL_MODE: expected "dev" or "smtp", got "${mailModeRaw}"`);
  }

  const mailFrom = get("MAIL_FROM") || "S3D PhD Forms <no-reply@s3d.cmu.edu>";
  const adminsWriting = addressList(get("ADMINS_WRITING"), "ADMINS_WRITING", problems);
  const adminsTa = addressList(get("ADMINS_TA"), "ADMINS_TA", problems);

  const cfg: Config = {
    port: intVar(get("PORT"), 8080, "PORT", problems),
    baseUrl: (get("BASE_URL") || "http://localhost:8080").replace(/\/$/, ""),
    dataDir: get("DATA_DIR") || "data",
    mailMode: mailModeRaw as MailMode,
    mailFrom,
    adminsWriting,
    adminsTa,
    ldap: {
      enabled: get("LDAP") === "on",
      // ldap.andrew.cmu.edu does not resolve; ldap.cmu.edu is the real host.
      url: get("LDAP_URL") || "ldap://ldap.cmu.edu:389",
      base: get("LDAP_BASE") || "ou=Person,dc=cmu,dc=edu",
      attr: get("LDAP_ATTR") || "cmuAndrewId",
      bindDn: get("LDAP_BIND_DN"),
      bindPw: get("LDAP_BIND_PW"),
      timeoutMs: intVar(get("LDAP_TIMEOUT_MS"), 2000, "LDAP_TIMEOUT_MS", problems),
      canary: get("LDAP_CANARY"),
    },
    smtp: {
      host: get("SMTP_HOST"),
      port: intVar(get("SMTP_PORT"), 587, "SMTP_PORT", problems),
      user: get("SMTP_USER"),
      pass: get("SMTP_PASS"),
    },
    maxPdfBytes: intVar(get("MAX_PDF_BYTES"), 30 * 1024 * 1024, "MAX_PDF_BYTES", problems),
  };

  if (cfg.mailMode === "smtp" && !cfg.smtp.host) {
    problems.push("SMTP_HOST is required when MAIL_MODE=smtp");
  }
  if (cfg.ldap.enabled && !cfg.ldap.canary) {
    // Without a canary we cannot tell a working lookup from one that silently
    // returns nothing, and the form would call every real andrewID unknown.
    problems.push("LDAP_CANARY (an andrewID known to exist) is required when LDAP=on");
  }

  if (problems.length > 0) {
    throw new Error(
      `Invalid configuration:\n${problems.map((p) => `  - PHDFORMS_${p}`).join("\n")}`,
    );
  }
  return Object.freeze(cfg);
}
