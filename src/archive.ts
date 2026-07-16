/**
 * One JSON file per submission. No index and no database: the filename carries a
 * timestamp and a random suffix, and this form sees roughly one submission a week.
 *
 * Submissions are written *before* the email is attempted, so a crash mid-send
 * loses an email, never an evaluation.
 */

import { join } from "@std/path";
import type { Recipient, Values } from "./forms.ts";

export interface Submission {
  id: string;
  formId: string;
  submittedAt: string;
  values: Values;
  /** Addresses with the role each person was mailed in. */
  recipients: Recipient[];
  /** Set only in test mode: the single inbox all mail was redirected to. */
  testRedirect?: string;
  upload: { uuid: string; filename: string; bytes: number } | null;
  mail: string;
}

export function newSubmissionId(formId: string, now = new Date()): string {
  const stamp = now.toISOString().replace(/[:.]/g, "-").replace(/Z$/, "Z");
  const suffix = crypto.randomUUID().slice(0, 6);
  return `${stamp}_${formId}_${suffix}`;
}

export class Archive {
  constructor(private dataDir: string) {}

  private get submissionsDir() {
    return join(this.dataDir, "submissions");
  }
  private get uploadsDir() {
    return join(this.dataDir, "uploads");
  }

  async save(sub: Submission): Promise<void> {
    await Deno.mkdir(this.submissionsDir, { recursive: true });
    const path = join(this.submissionsDir, `${sub.id}.json`);
    await Deno.writeTextFile(path, JSON.stringify(sub, null, 2));
  }

  async saveUpload(uuid: string, bytes: Uint8Array): Promise<void> {
    await Deno.mkdir(this.uploadsDir, { recursive: true });
    await Deno.writeFile(join(this.uploadsDir, `${uuid}.pdf`), bytes);
  }

  /** `uuid` is user-controlled; callers must validate it before calling this. */
  uploadPath(uuid: string): string {
    return join(this.uploadsDir, `${uuid}.pdf`);
  }
}
