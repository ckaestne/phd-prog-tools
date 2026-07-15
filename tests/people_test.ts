import { assert, assertEquals, assertThrows } from "@std/assert";
import { dedupeEmails, emailFor, isAndrewId, normalizeAndrewId } from "../src/people.ts";

Deno.test("valid andrewIDs are accepted", () => {
  for (const id of ["jdoe", "kaestner", "ab", "a1b2c3", "x".repeat(20)]) {
    assert(isAndrewId(id), `${id} should be valid`);
  }
});

Deno.test("andrewID validation rejects anything that isn't a bare id", () => {
  // This is the control that keeps the app from mailing arbitrary addresses,
  // so it needs to reject everything that could smuggle one through.
  const bad = [
    "",
    "a",
    "1jdoe",
    "JDoe",
    "j doe",
    "jdoe@andrew.cmu.edu",
    "jdoe@evil.com",
    "../etc/passwd",
    "jdoe,attacker",
    "jdoe\nBcc: attacker@evil.com",
    "x".repeat(21),
  ];
  for (const id of bad) assert(!isAndrewId(id), `${id} should be rejected`);
});

Deno.test("normalizeAndrewId trims and lowercases", () => {
  assertEquals(normalizeAndrewId("  JDoe "), "jdoe");
});

Deno.test("emailFor derives the andrew address", () => {
  assertEquals(emailFor("jdoe"), "jdoe@andrew.cmu.edu");
});

Deno.test("emailFor refuses an invalid id rather than building a bad address", () => {
  assertThrows(() => emailFor("jdoe@evil.com"));
});

Deno.test("dedupeEmails is case-insensitive and order-preserving", () => {
  assertEquals(
    dedupeEmails(["a@x.edu", "B@x.edu", "", "  ", "a@X.edu", "c@x.edu"]),
    ["a@x.edu", "B@x.edu", "c@x.edu"],
  );
});
