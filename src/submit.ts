/**
 * Parsing and validation are both driven by the form definition. Values are
 * pulled field-by-field from the FormData, so anything the client invents that
 * isn't in the schema is simply never read.
 */

import { fieldsOf, type FormDef, type Values } from "./forms.ts";
import type { Errors } from "./render.ts";
import { isAndrewId, isPerson, normalizeAndrewId, normalizePerson } from "./people.ts";

export interface Upload {
  filename: string;
  bytes: Uint8Array;
}

export interface Parsed {
  values: Values;
  upload: Upload | null;
}

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // "%PDF-"

export async function parse(form: FormDef, data: FormData): Promise<Parsed> {
  const values: Values = {};
  let upload: Upload | null = null;

  for (const field of fieldsOf(form)) {
    if (field.kind === "pdf") {
      const file = data.get(field.id);
      if (file instanceof File && file.size > 0) {
        upload = { filename: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
      }
      continue;
    }
    const raw = data.get(field.id);
    const str = typeof raw === "string" ? raw : "";
    values[field.id] = field.kind === "andrewid"
      ? normalizeAndrewId(str)
      : field.kind === "person"
      ? normalizePerson(str)
      : str.trim();
  }
  return { values, upload };
}

export function validate(
  form: FormDef,
  values: Values,
  upload: Upload | null,
  maxPdfBytes: number,
): Errors {
  const errors: Errors = {};

  for (const field of fieldsOf(form)) {
    const v = values[field.id] ?? "";

    if (field.kind === "pdf") {
      if (!upload) continue;
      if (upload.bytes.length > maxPdfBytes) {
        errors[field.id] = `That file is larger than ${Math.floor(maxPdfBytes / 1024 / 1024)} MB.`;
      } else if (!PDF_MAGIC.every((b, i) => upload.bytes[i] === b)) {
        errors[field.id] = "That file is not a PDF.";
      }
      continue;
    }

    if (field.kind === "checkbox") continue;

    if ("required" in field && field.required && !v) {
      errors[field.id] = "This field is required.";
      continue;
    }
    if (!v) continue;

    switch (field.kind) {
      case "andrewid":
        if (!isAndrewId(v)) {
          errors[field.id] = "Not a valid andrewID (letters and digits, e.g. jdoe).";
        }
        break;
      case "person":
        if (!isPerson(v)) {
          errors[field.id] = "Enter an andrewID (e.g. jdoe) or an email address.";
        }
        break;
      case "radio":
      case "select":
        // Rejects tampering and stale bookmarks.
        if (!field.options.includes(v)) errors[field.id] = "Invalid selection.";
        break;
      case "text":
        if (field.maxLength && v.length > field.maxLength) {
          errors[field.id] = `Please keep this under ${field.maxLength} characters.`;
        } else if (field.pattern && !field.pattern.re.test(v)) {
          errors[field.id] = field.pattern.message;
        }
        break;
      case "paragraph":
        if (field.maxLength && v.length > field.maxLength) {
          errors[field.id] = `Please keep this under ${field.maxLength} characters.`;
        }
        break;
    }
  }
  return errors;
}
