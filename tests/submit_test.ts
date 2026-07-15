import { assert, assertEquals } from "@std/assert";
import { taForm, writingForm } from "../src/forms.ts";
import { parse, type Upload, validate } from "../src/submit.ts";

const MAX = 30 * 1024 * 1024;
const pdf = (extra = 0): Upload => ({
  filename: "paper.pdf",
  bytes: new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, ...new Array(extra).fill(0)]),
});

function validWriting(): Record<string, string> {
  const v: Record<string, string> = {
    paperTitle: "A Paper",
    studentId: "jdoe",
    reviewerId: "kaestner",
    q1: "message",
    q2: "strengths",
    q3: "weaknesses",
  };
  for (let i = 4; i <= 13; i++) v[`q${i}_rating`] = "good";
  return v;
}

Deno.test("a complete writing submission validates", () => {
  assertEquals(validate(writingForm, validWriting(), null, MAX), {});
});

Deno.test("missing required fields are reported", () => {
  const v = validWriting();
  v.paperTitle = "";
  v.q1 = "";
  const errors = validate(writingForm, v, null, MAX);
  assertEquals(errors.paperTitle, "This field is required.");
  assertEquals(errors.q1, "This field is required.");
});

Deno.test("a bad andrewID is rejected", () => {
  const v = validWriting();
  v.studentId = "jdoe@evil.com";
  assert(validate(writingForm, v, null, MAX).studentId);
});

Deno.test("a tampered radio value is rejected", () => {
  const v = validWriting();
  v.q4_rating = "superb";
  assertEquals(validate(writingForm, v, null, MAX).q4_rating, "Invalid selection.");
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

Deno.test("TA ratings are optional but overall is required", () => {
  const base = {
    instructorId: "prof",
    studentId: "jdoe",
    advisorId: "kaestner",
    courseNumber: "17-514",
    courseTitle: "Principles of Software Construction",
    semester: "Fall",
    year: "2026",
  };
  assertEquals(validate(taForm, { ...base, overall: "good" }, null, MAX), {});
  assert(validate(taForm, { ...base, overall: "" }, null, MAX).overall);
  // "no basis to judge" is a real selectable option, not an error.
  assertEquals(
    validate(taForm, { ...base, overall: "good", prep: "no basis to judge" }, null, MAX),
    {},
  );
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
