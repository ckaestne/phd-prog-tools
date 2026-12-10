import { assertEquals } from "@std/assert";
import { dedupeRecipients, forms, practicumForm, taForm, writingForm } from "../src/forms.ts";
import type { Config } from "../src/config.ts";

const cfg = { admins: ["admin@s3d.cmu.edu"] } as Config;

Deno.test("writing form mails reviewer, author and admins, each with a role", () => {
  assertEquals(
    writingForm.recipients({ reviewerId: "kaestner", studentId: "jdoe" }, cfg),
    [
      { email: "kaestner@andrew.cmu.edu", role: "reviewer" },
      { email: "jdoe@andrew.cmu.edu", role: "author" },
      { email: "admin@s3d.cmu.edu", role: "program administrator" },
    ],
  );
});

Deno.test("TA form mails instructor, student, advisor and admins", () => {
  assertEquals(
    taForm.recipients({ instructorId: "prof", studentId: "jdoe", advisorId: "kaestner" }, cfg),
    [
      { email: "prof@andrew.cmu.edu", role: "instructor" },
      { email: "jdoe@andrew.cmu.edu", role: "student" },
      { email: "kaestner@andrew.cmu.edu", role: "advisor" },
      { email: "admin@s3d.cmu.edu", role: "program administrator" },
    ],
  );
});

Deno.test("TA form includes every advisor a co-advised student has", () => {
  const to = taForm.recipients({
    instructorId: "prof",
    studentId: "jdoe",
    advisorId: "kaestner",
    advisorId2: "aldrich",
    advisorId3: "bogart",
  }, cfg);
  assertEquals(to.filter((r) => r.role === "advisor").map((r) => r.email), [
    "kaestner@andrew.cmu.edu",
    "aldrich@andrew.cmu.edu",
    "bogart@andrew.cmu.edu",
  ]);
});

Deno.test("blank optional advisors are skipped, not mailed", () => {
  const to = taForm.recipients({
    instructorId: "prof",
    studentId: "jdoe",
    advisorId: "kaestner",
    advisorId2: "",
    advisorId3: "",
  }, cfg);
  assertEquals(to.length, 4);
});

Deno.test("TA form instructor and advisors may be external email addresses", () => {
  assertEquals(
    taForm.recipients({
      instructorId: "prof@example.com",
      studentId: "jdoe",
      advisorId: "kaestner",
      advisorId2: "coadvisor@uni.edu",
    }, cfg),
    [
      { email: "prof@example.com", role: "instructor" },
      { email: "jdoe@andrew.cmu.edu", role: "student" },
      { email: "kaestner@andrew.cmu.edu", role: "advisor" },
      { email: "coadvisor@uni.edu", role: "advisor" },
      { email: "admin@s3d.cmu.edu", role: "program administrator" },
    ],
  );
});

Deno.test("someone who is both instructor and advisor is mailed once, with both roles", () => {
  assertEquals(
    taForm.recipients({ instructorId: "kaestner", studentId: "jdoe", advisorId: "kaestner" }, cfg),
    [
      { email: "kaestner@andrew.cmu.edu", role: "instructor, advisor" },
      { email: "jdoe@andrew.cmu.edu", role: "student" },
      { email: "admin@s3d.cmu.edu", role: "program administrator" },
    ],
  );
});

Deno.test("dedupeRecipients is case-insensitive, order-preserving and drops empties", () => {
  assertEquals(
    dedupeRecipients([
      { email: "a@x.edu", role: "reviewer" },
      { email: "B@x.edu", role: "author" },
      { email: "", role: "nobody" },
      { email: "A@X.edu", role: "advisor" },
    ]),
    [
      { email: "a@x.edu", role: "reviewer, advisor" },
      { email: "B@x.edu", role: "author" },
    ],
  );
});

Deno.test("a repeated role is not listed twice for the same person", () => {
  assertEquals(
    dedupeRecipients([
      { email: "a@x.edu", role: "advisor" },
      { email: "a@x.edu", role: "advisor" },
    ]),
    [{ email: "a@x.edu", role: "advisor" }],
  );
});

Deno.test("every field id is unique within a form", () => {
  for (const form of Object.values(forms)) {
    const ids = form.sections.flatMap((s) => s.fields).map((f) => f.id);
    assertEquals(new Set(ids).size, ids.length, `${form.id} has duplicate field ids`);
  }
});

Deno.test("only the overall rating is required on the writing form", () => {
  const required = writingForm.sections
    .flatMap((s) => s.fields)
    .filter((f) => f.kind === "radio" && f.required)
    .map((f) => f.id);
  assertEquals(required, ["overall_rating"]);
});

Deno.test("the pass vote is the very last thing on the writing form, after the PDF", () => {
  const fields = writingForm.sections.flatMap((s) => s.fields);
  assertEquals(fields[fields.length - 1].id, "passVote");
  assertEquals(fields[fields.length - 2].kind, "pdf");
});

Deno.test("practicum form mails approver, student and admins, each with a role", () => {
  assertEquals(
    practicumForm.recipients(
      { approverId: "kaestner", studentId: "jdoe", approve: "yes" },
      cfg,
    ),
    [
      { email: "kaestner@andrew.cmu.edu", role: "approver" },
      { email: "jdoe@andrew.cmu.edu", role: "student" },
      { email: "admin@s3d.cmu.edu", role: "program administrator" },
    ],
  );
});

Deno.test("practicum subject reflects the approve/reject decision", () => {
  const values = {
    approverId: "kaestner",
    studentId: "jdoe",
    practicumTitle: "A talk on flaky tests",
    practicumKind: "talk",
    approve: "yes",
  };
  assertEquals(
    practicumForm.subject(values),
    "[Practicum Approval] A talk on flaky tests — jdoe (approved)",
  );
  assertEquals(
    practicumForm.subject({ ...values, approve: "no" }),
    "[Practicum Approval] A talk on flaky tests — jdoe (not approved)",
  );
});
