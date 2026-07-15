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
  html: string;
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
    const boundary = `_b_${crypto.randomUUID()}`;
    const eml = [
      `From: ${msg.from}`,
      `To: ${msg.to.join(", ")}`,
      msg.replyTo ? `Reply-To: ${msg.replyTo}` : null,
      `Subject: ${msg.subject}`,
      `Date: ${new Date().toUTCString()}`,
      "MIME-Version: 1.0",
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      "",
      `--${boundary}`,
      "Content-Type: text/plain; charset=utf-8",
      "",
      msg.text,
      `--${boundary}`,
      "Content-Type: text/html; charset=utf-8",
      "",
      msg.html,
      `--${boundary}--`,
      "",
    ].filter((l) => l !== null).join("\r\n");

    const name = `${new Date().toISOString().replace(/[:.]/g, "-")}.eml`;
    await Deno.writeTextFile(join(dir, name), eml);
    console.log(`[dev mail] wrote ${join(dir, name)} -> ${msg.to.join(", ")}`);
  }
}

/**
 * Placeholder until CMU tells us which relay to use. Implement here with
 * npm:nodemailer once the host, port and auth are known; nothing else changes.
 */
export class SmtpMailer implements Mailer {
  constructor(private cfg: Config) {}

  send(_msg: Message): Promise<void> {
    return Promise.reject(
      new Error(
        `SMTP is not implemented yet (host ${this.cfg.smtp.host}). ` +
          `Run with PHDFORMS_MAIL_MODE=dev until the CMU relay is configured.`,
      ),
    );
  }
}

export function createMailer(cfg: Config): Mailer {
  return cfg.mailMode === "smtp" ? new SmtpMailer(cfg) : new DevMailer(cfg.dataDir);
}

// ------------------------------------------------------------ email body ---

function escapeHtml(s: string): string {
  return s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export interface BodyContext {
  form: FormDef;
  values: Values;
  /** andrewID -> display name, where known. */
  names: Record<string, string>;
  uploadUrl: string | null;
  baseUrl: string;
}

function display(field: { kind: string; id: string }, ctx: BodyContext): string {
  const v = ctx.values[field.id] ?? "";
  if (field.kind === "checkbox") return v ? "yes" : "no";
  if (field.kind === "andrewid" && v) {
    const name = ctx.names[v];
    return name ? `${name} (${v}@andrew.cmu.edu)` : `${v}@andrew.cmu.edu`;
  }
  return v;
}

/**
 * Walks the form definition, so a question added to the schema can never be
 * silently missing from the email.
 */
export function renderBody(ctx: BodyContext): { text: string; html: string } {
  const text: string[] = [];
  const html: string[] = [`<div style="font-family:sans-serif;max-width:40rem">`];

  html.push(`<h1 style="font-size:1.3rem">${escapeHtml(ctx.form.title)}</h1>`);
  text.push(ctx.form.title, "=".repeat(ctx.form.title.length), "");

  for (const section of ctx.form.sections) {
    text.push("", section.title, "-".repeat(section.title.length));
    html.push(
      `<h2 style="font-size:1.1rem;margin-top:1.5rem">${escapeHtml(section.title)}</h2><dl>`,
    );

    for (const field of section.fields) {
      if (field.kind === "pdf") continue;
      const value = display(field, ctx);
      if (!value) continue;
      text.push(`${field.label}: ${value}`);
      html.push(
        `<dt style="font-weight:bold;margin-top:.75rem">${escapeHtml(field.label)}</dt>` +
          `<dd style="margin:0 0 0 1rem;white-space:pre-wrap">${escapeHtml(value)}</dd>`,
      );
    }
    html.push(`</dl>`);
  }

  if (ctx.uploadUrl) {
    text.push("", `Paper: ${ctx.uploadUrl}`);
    html.push(
      `<p style="margin-top:1.5rem"><a href="${ctx.uploadUrl}">Download the paper (PDF)</a></p>`,
    );
  }

  const footer =
    `Submitted via ${ctx.baseUrl}. This address is not monitored; reply to the sender.`;
  text.push("", "--", footer);
  html.push(
    `<hr style="margin-top:2rem"><p style="color:#666;font-size:.85rem">${
      escapeHtml(footer)
    }</p></div>`,
  );

  return { text: text.join("\n"), html: html.join("\n") };
}
