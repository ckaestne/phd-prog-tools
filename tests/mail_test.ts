import { assert, assertEquals, assertStringIncludes } from "@std/assert";
import { renderBody } from "../src/mail.ts";
import { taForm, writingForm } from "../src/forms.ts";

const base = { baseUrl: "https://phd-prog-tools.s3d.cmu.edu", uploadUrl: null, names: {} };

Deno.test("free text is quoted, including every line of a multi-line answer", () => {
  const text = renderBody({
    ...base,
    form: writingForm,
    values: {
      paperTitle: "A Paper",
      reviewerId: "kaestner",
      studentId: "jdoe",
      mainMessage: "First line.\nSecond line.\n\nAfter a gap.",
      overall_rating: "good",
    },
  });
  assertStringIncludes(text, "> First line.\n> Second line.\n>\n> After a gap.");
});

Deno.test("a rating is followed directly by its own quoted comment", () => {
  // Derive the ids from the schema rather than hard-coding them: the questions
  // get reworded and renumbered, but the rating/comment pairing must hold.
  const rating = writingForm.sections
    .flatMap((s) => s.fields)
    .find((f) => f.kind === "radio" && f.id.endsWith("_rating"))!;
  const text = renderBody({
    ...base,
    form: writingForm,
    values: {
      [rating.id]: "fair",
      [rating.id.replace("_rating", "_comment")]: "Section 3 is dense.",
    },
  });
  // The comment box has no caption, so it must attach to the rating above it
  // rather than appear as a stray "Comments:" block.
  assertStringIncludes(text, `${rating.label}: fair\n> Section 3 is dense.`);
  assert(!text.includes("Comments:"));
});

Deno.test("andrewIDs render as an address, with the name when known", () => {
  const values = { reviewerId: "kaestner", studentId: "jdoe" };
  assertStringIncludes(
    renderBody({ ...base, form: writingForm, values }),
    "Your andrewID: kaestner@andrew.cmu.edu",
  );
  assertStringIncludes(
    renderBody({ ...base, form: writingForm, values, names: { kaestner: "Christian Kästner" } }),
    "Your andrewID: Christian Kästner (kaestner@andrew.cmu.edu)",
  );
});

Deno.test("the upload appears only when there is one, at its own field's place", () => {
  const values = { paperTitle: "A Paper" };
  assert(!renderBody({ ...base, form: writingForm, values }).includes("Additional comments"));
  assertStringIncludes(
    renderBody({ ...base, form: writingForm, values, uploadUrl: "https://x/uploads/u.pdf" }),
    "Additional comments (PDF, optional): https://x/uploads/u.pdf",
  );
});

Deno.test("the pass vote is always stated, ticked or not", () => {
  const v = { paperTitle: "P" };
  assertStringIncludes(
    renderBody({ ...base, form: writingForm, values: { ...v, passVote: "yes" } }),
    "[x] As a reviewer, I support passing the author",
  );
  // Crucially, an unchecked vote still appears — silence would be ambiguous.
  assertStringIncludes(
    renderBody({ ...base, form: writingForm, values: { ...v, passVote: "" } }),
    "[ ] As a reviewer, I support passing the author",
  );
});

Deno.test("skipped fields are left out entirely", () => {
  const text = renderBody({
    ...base,
    form: taForm,
    values: { instructorId: "prof", studentId: "jdoe", advisorId: "kaestner", overall: "good" },
  });
  assert(!text.includes("Recitations"));
  assert(!text.includes("Second advisor"));
  assertStringIncludes(text, "Your overall evaluation: good");
});

Deno.test("every section heading appears, so nothing is silently dropped", () => {
  for (const form of [writingForm, taForm]) {
    const text = renderBody({ ...base, form, values: {} });
    for (const section of form.sections) assertStringIncludes(text, section.title);
    assertStringIncludes(text, "This address is not monitored");
  }
});

Deno.test("the body is plain text with no HTML in it", () => {
  const text = renderBody({
    ...base,
    form: writingForm,
    values: { paperTitle: "A Paper", mainMessage: "Nothing <b>bold</b> here." },
  });
  assertEquals(typeof text, "string");
  assert(!/<(div|dl|dt|dd|p|h1|h2|a) /.test(text));
  // User text is passed through verbatim: plain text has nothing to escape.
  assertStringIncludes(text, "> Nothing <b>bold</b> here.");
});
