import { serveFile } from "@std/http/file-server";
import { loadConfig } from "./src/config.ts";
import { forms } from "./src/forms.ts";
import { Archive, newSubmissionId, type Submission } from "./src/archive.ts";
import { createMailer, renderBody } from "./src/mail.ts";
import { parse, validate } from "./src/submit.ts";
import { renderError, renderForm, renderIndex, renderThanks } from "./src/render.ts";

const cfg = loadConfig(Deno.env.toObject(), Deno.args);
const archive = new Archive(cfg.dataDir);
const mailer = createMailer(cfg);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const htmlResponse = (body: string, status = 200) =>
  new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8" } });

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
    testRedirect: cfg.testRedirect || undefined,
    mail: "pending",
  };
  // Archive before sending: a crash mid-send must not lose the evaluation.
  await archive.save(submission);

  let text = renderBody({ form, values, uploadUrl, baseUrl: cfg.baseUrl });

  // In test mode nothing reaches the real recipients: everything is redirected
  // to one inbox, and a banner records who it would have gone to so routing is
  // still verifiable.
  const to = cfg.testRedirect ? [cfg.testRedirect] : recipients.map((r) => r.email);
  if (cfg.testRedirect) {
    const would = recipients.map((r) => `  - ${r.email} (${r.role})`).join("\n");
    text = `*** TEST MODE — redirected to ${cfg.testRedirect} ***\n` +
      `In normal operation this would have been sent to:\n${would}\n\n${text}`;
  }

  let mailOk = true;
  try {
    await mailer.send({
      from: cfg.mailFrom,
      to,
      replyTo: recipients[0]?.email,
      subject: cfg.testRedirect ? `[TEST] ${form.subject(values)}` : form.subject(values),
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
  return htmlResponse(
    renderThanks(form, recipients, mailOk, form.subject(values), text, cfg.testRedirect),
  );
}

async function handler(req: Request): Promise<Response> {
  const path = new URL(req.url).pathname;

  if (path === "/" && req.method === "GET") return htmlResponse(renderIndex());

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

  const formMatch = path.match(/^\/(writing|ta|practicum-se)$/);
  if (formMatch) {
    const form = forms[formMatch[1]];
    if (req.method === "GET") return htmlResponse(renderForm(form, {}, {}));
    if (req.method === "POST") return await handleSubmit(form.id, req);
  }

  return htmlResponse(renderError(404, "Not found."), 404);
}

if (import.meta.main) {
  if (cfg.testRedirect) {
    console.warn(`[test] TEST MODE — all mail is redirected to ${cfg.testRedirect}`);
  }
  console.log(`phd-prog-tools listening on :${cfg.port} (mail mode: ${cfg.mailMode})`);
  Deno.serve({ port: cfg.port }, handler);
}
