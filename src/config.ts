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
  adminsPracticum: string[];
  smtp: { host: string; port: number; user: string; pass: string };
  maxPdfBytes: number;
  /**
   * When set, every message goes only to this address instead of its real
   * recipients — for smoke-testing delivery without mailing real students and
   * advisors. Empty means normal delivery.
   */
  testRedirect: string;
}

/** Where `--test` sends mail when no PHDFORMS_TEST_REDIRECT is given. */
const DEFAULT_TEST_REDIRECT = "ckaestne@andrew.cmu.edu";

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

export function loadConfig(env = Deno.env.toObject(), args: string[] = []): Config {
  const problems: string[] = [];
  const get = (key: string) => env[`PHDFORMS_${key}`] ?? "";

  const mailModeRaw = get("MAIL_MODE") || "dev";
  if (mailModeRaw !== "dev" && mailModeRaw !== "smtp") {
    problems.push(`MAIL_MODE: expected "dev" or "smtp", got "${mailModeRaw}"`);
  }

  // `--test` (or PHDFORMS_TEST_REDIRECT=addr) redirects all mail to one inbox.
  const testRedirect = get("TEST_REDIRECT") ||
    (args.includes("--test") ? DEFAULT_TEST_REDIRECT : "");
  if (testRedirect && !EMAIL.test(testRedirect)) {
    problems.push(`TEST_REDIRECT: "${testRedirect}" is not an email address`);
  }

  const mailFrom = get("MAIL_FROM") || "S3D PhD Forms <no-reply@s3d.cmu.edu>";
  const adminsWriting = addressList(get("ADMINS_WRITING"), "ADMINS_WRITING", problems);
  const adminsTa = addressList(get("ADMINS_TA"), "ADMINS_TA", problems);
  const adminsPracticum = addressList(get("ADMINS_PRACTICUM"), "ADMINS_PRACTICUM", problems);

  const cfg: Config = {
    port: intVar(get("PORT"), 8080, "PORT", problems),
    baseUrl: (get("BASE_URL") || "http://localhost:8080").replace(/\/$/, ""),
    dataDir: get("DATA_DIR") || "data",
    mailMode: mailModeRaw as MailMode,
    mailFrom,
    adminsWriting,
    adminsTa,
    adminsPracticum,
    smtp: {
      host: get("SMTP_HOST"),
      port: intVar(get("SMTP_PORT"), 587, "SMTP_PORT", problems),
      user: get("SMTP_USER"),
      pass: get("SMTP_PASS"),
    },
    maxPdfBytes: intVar(get("MAX_PDF_BYTES"), 30 * 1024 * 1024, "MAX_PDF_BYTES", problems),
    testRedirect,
  };

  if (cfg.mailMode === "smtp" && !cfg.smtp.host) {
    problems.push("SMTP_HOST is required when MAIL_MODE=smtp");
  }

  if (problems.length > 0) {
    throw new Error(
      `Invalid configuration:\n${problems.map((p) => `  - PHDFORMS_${p}`).join("\n")}`,
    );
  }
  return Object.freeze(cfg);
}
