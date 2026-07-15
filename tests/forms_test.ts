import { assertEquals } from "@std/assert";
import { taForm, writingForm } from "../src/forms.ts";
import type { Config } from "../src/config.ts";

const cfg = {
  adminsWriting: ["writing-admin@cs.cmu.edu"],
  adminsTa: ["ta-admin@s3d.cmu.edu"],
} as Config;

Deno.test("writing form mails reviewer, student and admins", () => {
  assertEquals(
    writingForm.recipients({ reviewerId: "kaestner", studentId: "jdoe" }, cfg),
    ["kaestner@andrew.cmu.edu", "jdoe@andrew.cmu.edu", "writing-admin@cs.cmu.edu"],
  );
});

Deno.test("TA form mails instructor, student, advisor and admins", () => {
  assertEquals(
    taForm.recipients({ instructorId: "prof", studentId: "jdoe", advisorId: "kaestner" }, cfg),
    [
      "prof@andrew.cmu.edu",
      "jdoe@andrew.cmu.edu",
      "kaestner@andrew.cmu.edu",
      "ta-admin@s3d.cmu.edu",
    ],
  );
});

Deno.test("TA form does not mail the advisor twice when they are the instructor", () => {
  assertEquals(
    taForm.recipients({ instructorId: "kaestner", studentId: "jdoe", advisorId: "kaestner" }, cfg),
    ["kaestner@andrew.cmu.edu", "jdoe@andrew.cmu.edu", "ta-admin@s3d.cmu.edu"],
  );
});

Deno.test("every field id is unique within a form", () => {
  for (const form of [writingForm, taForm]) {
    const ids = form.sections.flatMap((s) => s.fields).map((f) => f.id);
    assertEquals(new Set(ids).size, ids.length, `${form.id} has duplicate field ids`);
  }
});
