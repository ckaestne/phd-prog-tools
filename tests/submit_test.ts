import { assert, assertEquals } from "@std/assert";
import { taForm, writingForm } from "../src/forms.ts";
import { parse, type Upload, validate } from "../src/submit.ts";

const MAX = 30 * 1024 * 1024;
const pdf = (extra = 0): Upload => ({
  filename: "paper.pdf",
  bytes: new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, ...new Array(extra).fill(0)]),
});

function validWriting(): Record<string, string> {
  // Only the overall rating is required; the rest may be skipped.
  return {
    paperTitle: "A Paper",
    studentId: "jdoe",
    reviewerId: "kaestner",
    mainMessage: "message",
    strengths: "strengths",
    weaknesses: "weaknesses",
    overall_rating: "good",
  };
}

Deno.test("a complete writing submission validates", () => {
  assertEquals(validate(writingForm, validWriting(), null, MAX), {});
});

Deno.test("missing required fields are reported", () => {
  const v = validWriting();
  v.paperTitle = "";
  v.mainMessage = "";
  const errors = validate(writingForm, v, null, MAX);
  assertEquals(errors.paperTitle, "This field is required.");
  assertEquals(errors.mainMessage, "This field is required.");
});

Deno.test("a bad andrewID is rejected", () => {
  const v = validWriting();
  v.studentId = "jdoe@evil.com";
  assert(validate(writingForm, v, null, MAX).studentId);
});

Deno.test("a tampered radio value is rejected", () => {
  const v = validWriting();
  v.overall_rating = "superb";
  assertEquals(validate(writingForm, v, null, MAX).overall_rating, "Invalid selection.");
});

Deno.test("ratings other than overall may be skipped", () => {
  const v = validWriting();
  assertEquals(validate(writingForm, v, null, MAX), {});
  v.overall_rating = "";
  assertEquals(validate(writingForm, v, null, MAX).overall_rating, "This field is required.");
});

Deno.test("over-length text is rejected", () => {
  const v = validWriting();
  v.paperTitle = "x".repeat(301);
  assert(validate(writingForm, v, null, MAX).paperTitle);
});

Deno.test("a non-PDF upload is rejected on its magic bytes, not its name", () => {
  const notPdf: Upload = {
    filename: "paper.pdf",
    bytes: new TextEncoder().encode("PK\x03\x04 zip"),
  };
  assertEquals(validate(writingForm, validWriting(), notPdf, MAX).paper, "That file is not a PDF.");
});

Deno.test("an oversized PDF is rejected", () => {
  assert(validate(writingForm, validWriting(), pdf(20), 10).paper);
});

Deno.test("a valid PDF passes", () => {
  assertEquals(validate(writingForm, validWriting(), pdf(), MAX), {});
});

function validTa(): Record<string, string> {
  return {
    instructorId: "prof",
    studentId: "jdoe",
    advisorId: "kaestner",
    program: "Software Engineering",
    courseNumber: "17-514",
    courseTitle: "Principles of Software Construction",
    semester: "Fall",
    year: "2026",
    overall: "good",
  };
}

Deno.test("TA ratings are optional but overall is required", () => {
  assertEquals(validate(taForm, validTa(), null, MAX), {});
  assert(validate(taForm, { ...validTa(), overall: "" }, null, MAX).overall);
  // "no basis to judge" is a real selectable option, not an error.
  assertEquals(validate(taForm, { ...validTa(), prep: "no basis to judge" }, null, MAX), {});
});

Deno.test("the year must be a four-digit year", () => {
  for (const year of ["not a year", "26", "20267", "2026a", "-1", "0"]) {
    assert(
      validate(taForm, { ...validTa(), year }, null, MAX).year,
      `${year} should be rejected`,
    );
  }
  for (const year of ["2026", "1999"]) {
    assertEquals(validate(taForm, { ...validTa(), year }, null, MAX), {});
  }
});

Deno.test("units are free text and optional", () => {
  for (const units of ["12", "6", "", "12 (variable)"]) {
    assertEquals(validate(taForm, { ...validTa(), units }, null, MAX), {}, `${units} should pass`);
  }
});

Deno.test("the PhD program is a required choice of SE or SC", () => {
  for (const program of ["Software Engineering", "Societal Computing"]) {
    assertEquals(validate(taForm, { ...validTa(), program }, null, MAX), {});
  }
  assertEquals(
    validate(taForm, { ...validTa(), program: "" }, null, MAX).program,
    "This field is required.",
  );
  assertEquals(
    validate(taForm, { ...validTa(), program: "Robotics" }, null, MAX).program,
    "Invalid selection.",
  );
});

Deno.test("a tampered semester value is rejected", () => {
  assertEquals(
    validate(taForm, { ...validTa(), semester: "Winter" }, null, MAX).semester,
    "Invalid selection.",
  );
});

Deno.test("optional advisors must still be valid andrewIDs when given", () => {
  assertEquals(validate(taForm, { ...validTa(), advisorId2: "" }, null, MAX), {});
  assert(validate(taForm, { ...validTa(), advisorId2: "not an id" }, null, MAX).advisorId2);
});

Deno.test("TA instructor and advisors accept an andrewID or an email address", () => {
  assertEquals(
    validate(taForm, { ...validTa(), instructorId: "prof@example.com" }, null, MAX),
    {},
  );
  assertEquals(
    validate(taForm, { ...validTa(), advisorId2: "coadvisor@uni.edu" }, null, MAX),
    {},
  );
  assert(validate(taForm, { ...validTa(), advisorId2: "a@b.com, c@d.com" }, null, MAX).advisorId2);
});

Deno.test("the TA student must still be an andrewID", () => {
  assert(validate(taForm, { ...validTa(), studentId: "jdoe@example.com" }, null, MAX).studentId);
});

Deno.test("parse reads only schema fields and normalizes andrewIDs", async () => {
  const data = new FormData();
  data.set("studentId", "  JDoe ");
  data.set("paperTitle", "  A Paper  ");
  data.set("evil", "should be ignored");
  const { values } = await parse(writingForm, data);
  assertEquals(values.studentId, "jdoe");
  assertEquals(values.paperTitle, "A Paper");
  assert(!("evil" in values));
});
