/**
 * Server-rendered HTML. The `html` tag escapes every interpolation by default;
 * use raw() only for markup we authored ourselves.
 */

import type { Field, FormDef, Preamble, Recipient, Section, Values } from "./forms.ts";

class Raw {
  constructor(readonly value: string) {}
}

export function raw(s: string): Raw {
  return new Raw(s);
}

function escape(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function stringify(v: unknown): string {
  if (v instanceof Raw) return v.value;
  if (Array.isArray(v)) return v.map(stringify).join("");
  if (v === null || v === undefined || v === false) return "";
  return escape(String(v));
}

export function html(strings: TemplateStringsArray, ...values: unknown[]): Raw {
  let out = strings[0];
  for (let i = 0; i < values.length; i++) out += stringify(values[i]) + strings[i + 1];
  return new Raw(out);
}

export function layout(title: string, body: Raw): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<link rel="icon" href="data:,">
<link rel="stylesheet" href="/static/bulma.min.css">
</head>
<body>
<section class="section">
<div class="container" style="max-width:50rem">
${body.value}
</div>
</section>
</body>
</html>`;
}

export type Errors = Record<string, string>;

/**
 * `grouped` renders the label as a <legend> inside a <fieldset>, which is what a
 * set of radios needs: they share a name rather than carrying the field id, so a
 * <label for=...> would point at no element.
 */
function fieldShell(field: Field, control: Raw, errors: Errors, grouped = false): Raw {
  const help = field.help
    ? html`
      <p class="help">${field.help}</p>
    `
    : "";
  const error = errors[field.id]
    ? html`
      <p class="help is-danger">${errors[field.id]}</p>
    `
    : "";
  const required = field.required
    ? html`
      <span class="has-text-danger" title="required">*</span>
    `
    : "";

  if (field.hideLabel) {
    return html`
      <div class="field">${control}${error}</div>
    `;
  }
  if (grouped) {
    return html`
      <fieldset class="field">
        <legend class="label">${field.label} ${required}</legend>
        ${help}${control}${error}
      </fieldset>
    `;
  }
  return html`
    <div class="field">
      <label class="label" for="${field.id}">${field.label} ${required}</label>
      ${help}${control}${error}
    </div>
  `;
}

function renderField(field: Field, values: Values, errors: Errors): Raw {
  const v = values[field.id] ?? "";
  const danger = errors[field.id] ? " is-danger" : "";
  const maxLength = "maxLength" in field && field.maxLength
    ? raw(` maxlength="${field.maxLength}"`)
    : "";

  switch (field.kind) {
    case "text":
      return fieldShell(
        field,
        html`
          <div class="control">
            <input
              class="input${raw(danger)}"
              type="text"
              id="${field.id}"
              name="${field.id}"
              value="${v}"
              ${maxLength}${field.pattern?.inputMode
                ? raw(` inputmode="${field.pattern.inputMode}"`)
                : ""}
            >
          </div>
        `,
        errors,
      );

    case "andrewid":
      return fieldShell(
        field,
        html`
          <div class="control">
            <input
              class="input${raw(danger)}"
              type="text"
              id="${field.id}"
              name="${field.id}"
              value="${v}"
              autocapitalize="off"
              autocorrect="off"
              spellcheck="false"
              maxlength="9"
              placeholder="e.g. jdoe"
            >
          </div>
        `,
        errors,
      );

    case "person":
      // type="text", not "email": browser email validation would reject a bare
      // andrewID.
      return fieldShell(
        field,
        html`
          <div class="control">
            <input
              class="input${raw(danger)}"
              type="text"
              id="${field.id}"
              name="${field.id}"
              value="${v}"
              autocapitalize="off"
              autocorrect="off"
              spellcheck="false"
              maxlength="254"
              placeholder="e.g. jdoe or jane@example.com"
            >
          </div>
        `,
        errors,
      );

    case "paragraph":
      return fieldShell(
        field,
        html`
          <div class="control">
            <textarea
              class="textarea${raw(danger)}"
              id="${field.id}"
              name="${field.id}"
              rows="${String(field.rows ?? 4)}"
              placeholder="${field.placeholder ?? ""}"
              ${maxLength}
            >${v}</textarea>
          </div>
        `,
        errors,
      );

    case "radio":
      return fieldShell(
        field,
        html`
          <div class="control">${field.options.map((opt) =>
            html`
              <label class="radio" style="margin-right:1rem">
                <input type="radio" name="${field.id}" value="${opt}" ${v === opt
                  ? raw("checked")
                  : ""}>
                ${opt}
              </label>
            `
          )}</div>
        `,
        errors,
        true,
      );

    case "select":
      return fieldShell(
        field,
        html`
          <div class="control">
            <div class="select${raw(danger)} is-fullwidth">
              <select id="${field.id}" name="${field.id}">
                <option value=""></option>
                ${field.options.map((opt) =>
                  html`
                    <option value="${opt}" ${v === opt ? raw("selected") : ""}>${opt}</option>
                  `
                )}
              </select>
            </div>
          </div>
        `,
        errors,
      );

    case "checkbox":
      return html`
        <div class="field">
          <div class="control">
            <label class="checkbox">
              <input type="checkbox" name="${field.id}" value="yes" ${v ? raw("checked") : ""}>
              <strong>${field.label}</strong>
            </label>
          </div>
        </div>
      `;

    case "pdf":
      return fieldShell(
        field,
        html`
          <div class="control">
            <input
              class="input${raw(danger)}"
              type="file"
              id="${field.id}"
              name="${field.id}"
              accept="application/pdf"
            >
          </div>
        `,
        errors,
      );
  }
}

/**
 * Consecutive fields sharing a `row` are laid out side by side. Grouping happens
 * here and nowhere else, so the fields themselves stay a flat list.
 */
function renderFields(fields: Field[], values: Values, errors: Errors): Raw[] {
  const out: Raw[] = [];
  for (let i = 0; i < fields.length;) {
    const row = fields[i].row;
    if (!row) {
      out.push(renderField(fields[i], values, errors));
      i++;
      continue;
    }
    const group: Field[] = [];
    while (i < fields.length && fields[i].row === row) group.push(fields[i++]);

    // A row may be captioned once as a whole (e.g. "Advisor andrewID(s)" over
    // three boxes); the fields in it then render without captions of their own.
    const head = group[0];
    const columns = html`
      <div class="columns">${group.map((f) =>
        html`
          <div class="column ${f.width ?? ""}">${renderField(
            head.rowLabel ? { ...f, hideLabel: true } : f,
            values,
            errors,
          )}</div>
        `
      )}</div>
    `;

    if (!head.rowLabel) {
      out.push(columns);
      continue;
    }
    out.push(html`
      <div class="field">
        <label class="label" for="${head.id}">${head.rowLabel} ${head.required
          ? html`
            <span class="has-text-danger" title="required">*</span>
          `
          : ""}</label>
        ${head.help
          ? html`
            <p class="help">${head.help}</p>
          `
          : ""} ${columns}
      </div>
    `);
  }
  return out;
}

function renderSection(section: Section, values: Values, errors: Errors): Raw {
  return html`
    <div class="box">
      <h2 class="title is-5">${section.title}</h2>
      ${section.description
        ? html`
          <p class="content is-italic">${section.description}</p>
        `
        : ""} ${renderFields(section.fields, values, errors)}
    </div>
  `;
}

function audienceNotice(form: FormDef): Raw {
  return html`
    <div class="notification is-info is-light">
      <p><strong>When you submit, this ${form.title.toLowerCase().replace(
        / form$/,
        "",
      )} is emailed to:</strong></p>
      <ul style="margin-top:.5rem">${form.audience.map((a) =>
        html`
          <li>${a}</li>
        `
      )}</ul>
    </div>
  `;
}

function renderPreamble(p: Preamble): Raw {
  return html`
    <div class="content">
      ${p.link
        ? html`
          <p>
            <a href="${p.link.href}" target="_blank" rel="noopener">${p.link.label}</a>
          </p>
        `
        : ""}
      ${p.lead
        ? html`
          <p>${p.lead}</p>
        `
        : ""}
      ${p.bullets && p.bullets.length > 0
        ? html`
          <ul>${p.bullets.map((b) =>
            html`
              <li>${b}</li>
            `
          )}</ul>
        `
        : ""}
    </div>
  `;
}

export function renderForm(form: FormDef, values: Values, errors: Errors): string {
  const summary = Object.keys(errors).length > 0
    ? html`
      <div class="notification is-danger">
        Please correct the highlighted fields below. Nothing has been sent yet.
      </div>
    `
    : "";

  // Everyone on both forms is identified by andrewID, and the app has no
  // directory of its own, so point at the one place to look an id or an advisor
  // up. Stated once, rather than repeated under every andrewID box.
  const directoryNote = html`
    <p class="content is-size-7 has-text-grey">
      CMU people are identified by their andrewID. Look up an andrewID — or who a student's advisors are —
      in the
      <a href="https://directory.andrew.cmu.edu" target="_blank" rel="noopener">CMU directory</a>.
    </p>
  `;

  const body = html`
    <h1 class="title">${form.title}</h1>
    <p class="subtitle is-6">Carnegie Mellon University · S3D PhD Programs</p>
    <div class="content">${form.intro.split("\n").map((l) => l.trim()).join(" ")}</div>
    ${form.preamble ? renderPreamble(form.preamble) : ""} ${directoryNote} ${summary}
    <form method="post" enctype="multipart/form-data" novalidate>
      ${form.sections.map((s) => renderSection(s, values, errors))} ${audienceNotice(form)}
      <button class="button is-link is-medium" type="submit">Send</button>
    </form>
  `;

  return layout(form.title, body);
}

function recipientList(recipients: Recipient[]): Raw {
  return html`
    <table class="table is-fullwidth is-narrow">
      <tbody>${recipients.map((r) =>
        html`
          <tr>
            <td><code>${r.email}</code></td>
            <td class="has-text-grey">${r.role}</td>
          </tr>
        `
      )}</tbody>
    </table>
  `;
}

/** `messageText` is the exact plain-text body that was mailed, shown verbatim. */
export function renderThanks(
  form: FormDef,
  recipients: Recipient[],
  mailOk: boolean,
  subject: string,
  messageText: string,
  testRedirect = "",
): string {
  const testBanner = testRedirect
    ? html`
      <div class="notification is-warning">
        <strong>Test mode.</strong> Nothing was sent to the recipients below — the message went only to
        <code>${testRedirect}</code>.
      </div>
    `
    : "";

  const body = html`
    <h1 class="title">${mailOk ? "Thank you" : "Recorded, but not sent"}</h1>
    ${testBanner} ${mailOk
      ? html`
        <div class="notification is-success">
          Your ${form.title.toLowerCase()} was recorded and emailed to the people below.
        </div>
      `
      : html`
        <div class="notification is-warning">
          Your ${form.title
            .toLowerCase()} was <strong>recorded</strong>, but email delivery failed. Please contact the
          program administrators — the submission is saved and can be re-sent. It was meant to reach the
          people below.
        </div>
      `}
    <h2 class="title is-5">${mailOk
      ? (testRedirect ? "Would have been sent to" : "Sent to")
      : "Intended recipients"}</h2>
    ${recipientList(recipients)}
    <h2 class="title is-5">${mailOk ? "The message that was sent" : "The message"}</h2>
    <div class="box">
      <p class="has-text-grey" style="margin-bottom:.75rem">
        <strong>Subject:</strong> ${subject}
      </p>
      <pre style="white-space:pre-wrap;word-break:break-word">${messageText}</pre>
    </div>
    <a class="button" href="/">Back</a>
  `;
  return layout("Thank you", body);
}

export function renderIndex(): string {
  const body = html`
    <h1 class="title">PhD Program Forms</h1>
    <p class="subtitle is-6">Carnegie Mellon University · S3D PhD Programs</p>
    <div class="content">
      <p>Each submission is emailed to everyone who needs it and archived.</p>
      <ul>
        <li><a href="/writing">Writing Review Form</a></li>
        <li><a href="/ta">Faculty TA Evaluation Form</a></li>
        <li><a href="/practicum-se">Practicum approval (SE)</a></li>
      </ul>
    </div>
  `;
  return layout("PhD Program Forms", body);
}

export function renderError(status: number, message: string): string {
  return layout(
    `${status}`,
    html`
      <h1 class="title">${String(status)}</h1><p class="content">${message}</p>
      <a class="button" href="/">Back</a>
    `,
  );
}
