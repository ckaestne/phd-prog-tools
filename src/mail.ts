/**
 * Sending is deliberately behind a small interface: CMU's relay is not decided
 * yet, and swapping it in must not touch anything else.
 *
 * There is no attachment support. The uploaded paper is linked from the email,
 * not attached, which keeps messages small and avoids relay size limits.
 */

import { join } from "@std/path";
import type { Config } from "./config.ts";
import type { FormDef, Values } from "./forms.ts";

export interface Message {
  from: string;
  to: string[];
  replyTo?: string;
  subject: string;
  text: string;
}

export interface Mailer {
  send(msg: Message): Promise<void>;
}

/** Writes a real .eml so it can be opened in a mail client and checked properly. */
export class DevMailer implements Mailer {
  constructor(private dataDir: string) {}

  async send(msg: Message): Promise<void> {
    const dir = join(this.dataDir, "outbox");
    await Deno.mkdir(dir, { recursive: true });
    const eml = [
      `From: ${msg.from}`,
      `To: ${msg.to.join(", ")}`,
      msg.replyTo ? `Reply-To: ${msg.replyTo}` : null,
      `Subject: ${msg.subject}`,
      `Date: ${new Date().toUTCString()}`,
      "MIME-Version: 1.0",
      "Content-Type: text/plain; charset=utf-8",
      "",
      msg.text,
      "",
    ].filter((l) => l !== null).join("\r\n");

    const name = `${new Date().toISOString().replace(/[:.]/g, "-")}.eml`;
    await Deno.writeTextFile(join(dir, name), eml);
    console.log(`[dev mail] wrote ${join(dir, name)} -> ${msg.to.join(", ")}`);
  }
}

/**
 * Sends over SMTP. In production this is relay.andrew.cmu.edu:25, which
 * authorizes by source IP and so takes no credentials — SMTP_USER is left unset
 * and no auth is attempted. The same code also handles an authenticated relay
 * (set SMTP_USER/_PASS) and a local test server such as MailHog.
 */
export class SmtpMailer implements Mailer {
  constructor(private cfg: Config) {}

  async send(msg: Message): Promise<void> {
    const { default: nodemailer } = await import("nodemailer");
    const { host, port, user, pass } = this.cfg.smtp;
    const secure = port === 465;

    const transport = nodemailer.createTransport({
      host,
      port,
      secure,
      // Upgrade to TLS opportunistically (STARTTLS), and require it whenever we
      // are authenticating so a password never crosses the wire in the clear.
      // The IP-authorized relay has no password, so opportunistic is enough.
      requireTLS: !!user && !secure,
      auth: user ? { user, pass } : undefined,
    });

    try {
      await transport.sendMail({
        from: this.cfg.mailFrom,
        to: msg.to.join(", "),
        replyTo: msg.replyTo,
        subject: msg.subject,
        text: msg.text,
      });
    } finally {
      transport.close();
    }
  }
}

function addressOf(from: string): string {
  return from.match(/<([^>]+)>/)?.[1] ?? from;
}

export function createMailer(cfg: Config): Mailer {
  if (cfg.mailMode !== "smtp") return new DevMailer(cfg.dataDir);

  // An authenticated relay (e.g. Gmail) often rewrites a From address that is
  // not the account it authenticated as, which is confusing to debug after the
  // fact. The IP-authorized CMU relay has no user, so this never fires there.
  if (cfg.smtp.user && addressOf(cfg.mailFrom).toLowerCase() !== cfg.smtp.user.toLowerCase()) {
    console.warn(
      `[mail] MAIL_FROM address (${addressOf(cfg.mailFrom)}) is not the SMTP account ` +
        `(${cfg.smtp.user}); some relays rewrite the From to the authenticated account. ` +
        `The display name is free; the address may not be.`,
    );
  }
  return new SmtpMailer(cfg);
}

// ------------------------------------------------------------ email body ---

export interface BodyContext {
  form: FormDef;
  values: Values;
  uploadUrl: string | null;
  baseUrl: string;
}

function display(field: { kind: string; id: string }, ctx: BodyContext): string {
  const v = ctx.values[field.id] ?? "";
  if (field.kind === "andrewid" && v) return `${v}@andrew.cmu.edu`;
  if (field.kind === "person" && v) return v.includes("@") ? v : `${v}@andrew.cmu.edu`;
  return v;
}

/** Free text is quoted, so it stays readable however many lines it runs to. */
function blockquote(value: string): string[] {
  return value.replace(/\r\n/g, "\n").split("\n").map((line) => `> ${line}`.trimEnd());
}

/**
 * The message is plain text — mail clients render it consistently, there is
 * nothing to escape, and it stays readable in any reader. The headings and
 * quotes happen to be valid Markdown, which costs nothing.
 *
 * Walks the form definition, so a question added to the schema can never be
 * silently missing from the email.
 */
export function renderBody(ctx: BodyContext): string {
  const out: string[] = [ctx.form.title, "=".repeat(ctx.form.title.length)];

  for (const section of ctx.form.sections) {
    out.push("", section.title, "-".repeat(section.title.length));

    for (const field of section.fields) {
      // The upload sits at its own position in the form and carries its own
      // label, so it needs no special casing at the end of the message.
      if (field.kind === "pdf") {
        if (!ctx.uploadUrl) continue;
        out.push("", `${field.label}: ${ctx.uploadUrl}`);
        continue;
      }

      // A checkbox label is a whole sentence, so "<sentence>: yes" reads badly.
      // Tick it instead — unambiguous either way, and it always states the vote
      // rather than omitting it when unchecked.
      if (field.kind === "checkbox") {
        out.push("", `[${ctx.values[field.id] ? "x" : " "}] ${field.label}`);
        continue;
      }

      const value = display(field, ctx);
      if (!value) continue;

      // A comment box with no caption belongs to the rating just above it, so
      // it is quoted directly under that line rather than starting a new block.
      if (field.kind === "paragraph") {
        if (!field.hideLabel) out.push("", field.label);
        out.push(...blockquote(value));
        continue;
      }
      out.push("", `${field.label}: ${value}`);
    }
  }

  out.push(
    "",
    "--",
    `Submitted via ${ctx.baseUrl}. This address is not monitored; reply to the sender.`,
  );
  return out.join("\n");
}
