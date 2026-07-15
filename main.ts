import { serveFile } from "@std/http/file-server";
import { loadConfig } from "./src/config.ts";
import { forms } from "./src/forms.ts";
import { Archive, newSubmissionId, type Submission } from "./src/archive.ts";
import { createMailer, renderBody } from "./src/mail.ts";
import { parse, validate } from "./src/submit.ts";
import { renderError, renderForm, renderIndex, renderThanks } from "./src/render.ts";
import {
  checkLookup,
  isAndrewId,
  LdapNameLookup,
  type NameLookup,
  NoNameLookup,
  normalizeAndrewId,
} from "./src/people.ts";

const cfg = loadConfig();
const archive = new Archive(cfg.dataDir);
const mailer = createMailer(cfg);

let lookup: NameLookup = cfg.ldap.enabled ? new LdapNameLookup(cfg.ldap) : new NoNameLookup();
/**
 * Whether name lookup is actually returning data. The form only says "no such
 * andrewID" when this is true — otherwise a lookup that silently returns nothing
 * would tell every reviewer their own correct andrewID does not exist.
 */
let lookupWorks = false;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const htmlResponse = (body: string, status = 200) =>
  new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8" } });

/**
 * /api/name is an unauthenticated andrewID -> name endpoint, which is a
 * scrapeable surface. A per-IP cap keeps normal form use unaffected while making
 * bulk enumeration impractical. In-memory and best-effort by design.
 */
const RATE_LIMIT = 60;
const RATE_WINDOW_MS = 60_000;
const hits = new Map<string, { count: number; resetAt: number }>();

function rateLimited(ip: string, now = Date.now()): boolean {
  const entry = hits.get(ip);
  if (!entry || now > entry.resetAt) {
    hits.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return false;
  }
  entry.count++;
  return entry.count > RATE_LIMIT;
}

// nginx is the only ingress, so X-Forwarded-For is trustworthy here.
const clientIp = (req: Request, info: Deno.ServeHandlerInfo): string =>
  req.headers.get("x-forwarded-for")?.split(",")[0].trim() ??
    (info.remoteAddr as Deno.NetAddr).hostname;

async function handleSubmit(formId: string, req: Request): Promise<Response> {
  const form = forms[formId];
  const data = await req.formData();
  const { values, upload } = await parse(form, data);
  const errors = validate(form, values, upload, cfg.maxPdfBytes);

  if (Object.keys(errors).length > 0) {
    return htmlResponse(renderForm(form, values, errors), 422);
  }

  const id = newSubmissionId(form.id);
  const recipients = form.recipients(values, cfg);

  let uploadRecord: Submission["upload"] = null;
  let uploadUrl: string | null = null;
  if (upload) {
    const uuid = crypto.randomUUID();
    await archive.saveUpload(uuid, upload.bytes);
    uploadRecord = { uuid, filename: upload.filename, bytes: upload.bytes.length };
    uploadUrl = `${cfg.baseUrl}/uploads/${uuid}.pdf`;
  }

  const submission: Submission = {
    id,
    formId: form.id,
    submittedAt: new Date().toISOString(),
    values,
    recipients,
    upload: uploadRecord,
    mail: "pending",
  };
  // Archive before sending: a crash mid-send must not lose the evaluation.
  await archive.save(submission);

  // Name resolution is cosmetic and must never fail a submission.
  const names: Record<string, string> = {};
  for (const field of form.sections.flatMap((s) => s.fields)) {
    if (field.kind !== "andrewid") continue;
    const andrewId = values[field.id];
    if (!andrewId) continue;
    try {
      const name = await lookup.name(andrewId);
      if (name) names[andrewId] = name;
    } catch { /* ignore */ }
  }

  const text = renderBody({
    form,
    values,
    names,
    uploadUrl,
    baseUrl: cfg.baseUrl,
  });

  let mailOk = true;
  try {
    await mailer.send({
      from: cfg.mailFrom,
      to: recipients.map((r) => r.email),
      replyTo: recipients[0]?.email,
      subject: form.subject(values),
      text,
    });
    submission.mail = "sent";
  } catch (err) {
    mailOk = false;
    submission.mail = `failed: ${err instanceof Error ? err.message : String(err)}`;
    console.error(`[mail] submission ${id} failed to send:`, err);
  }
  await archive.save(submission);

  // Show exactly what went out, to exactly whom.
  return htmlResponse(renderThanks(form, recipients, mailOk, form.subject(values), text));
}

async function handler(req: Request, info: Deno.ServeHandlerInfo): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname;

  if (path === "/" && req.method === "GET") return htmlResponse(renderIndex());

  if (path === "/api/name" && req.method === "GET") {
    if (rateLimited(clientIp(req, info))) {
      return Response.json({ name: null, error: "rate limited" }, { status: 429 });
    }
    const id = normalizeAndrewId(url.searchParams.get("id") ?? "");
    if (!isAndrewId(id)) {
      return Response.json({ name: null, enabled: lookupWorks }, { status: 400 });
    }
    try {
      // `enabled` lets the client tell "no such person" apart from "lookup is
      // unavailable" — without it a typo'd andrewID would look identical to a
      // disabled lookup, and the hint could never warn about one.
      return Response.json({ name: await lookup.name(id), enabled: lookupWorks });
    } catch {
      return Response.json({ name: null, enabled: false });
    }
  }

  const uploadMatch = path.match(/^\/uploads\/([^/]+)\.pdf$/);
  if (uploadMatch && req.method === "GET") {
    // The uuid comes straight from the URL: validate before touching the disk.
    const uuid = uploadMatch[1];
    if (!UUID.test(uuid)) return htmlResponse(renderError(404, "Not found."), 404);
    try {
      return await serveFile(req, archive.uploadPath(uuid));
    } catch {
      return htmlResponse(renderError(404, "Not found."), 404);
    }
  }

  if (path.startsWith("/static/")) {
    return await serveFile(req, `.${path}`);
  }

  const formMatch = path.match(/^\/(writing|ta)$/);
  if (formMatch) {
    const form = forms[formMatch[1]];
    if (req.method === "GET") return htmlResponse(renderForm(form, {}, {}));
    if (req.method === "POST") return await handleSubmit(form.id, req);
  }

  return htmlResponse(renderError(404, "Not found."), 404);
}

/**
 * Confirm name lookup can actually read the directory before trusting it. An
 * anonymous bind to CMU's LDAP succeeds but reads nothing, so "configured" is
 * not the same as "working", and getting this wrong is user-visible: the form
 * would tell everyone their correct andrewID does not exist.
 */
async function initLookup(): Promise<void> {
  if (!cfg.ldap.enabled) return;
  lookupWorks = await checkLookup(lookup, cfg.ldap.canary);
  if (lookupWorks) {
    console.log(`[ldap] name lookup enabled via ${cfg.ldap.url}`);
    return;
  }
  lookup = new NoNameLookup();
  console.warn(
    `[ldap] DISABLED: ${cfg.ldap.url} did not resolve a name for the canary andrewID ` +
      `"${cfg.ldap.canary}". An anonymous bind to CMU's directory can read nothing under ` +
      `${cfg.ldap.base}; set PHDFORMS_LDAP_BIND_DN/_PW to a service account. ` +
      `Names will not be shown; the forms work normally.`,
  );
}

if (import.meta.main) {
  await initLookup();
  console.log(`phd-prog-tools listening on :${cfg.port} (mail mode: ${cfg.mailMode})`);
  Deno.serve({ port: cfg.port }, handler);
}
