import { assert, assertEquals, assertThrows } from "@std/assert";
import {
  addressFor,
  emailFor,
  isAndrewId,
  isEmail,
  isPerson,
  normalizeAndrewId,
  normalizePerson,
} from "../src/people.ts";

Deno.test("valid andrewIDs are accepted", () => {
  for (const id of ["jdoe", "kaestner", "ab", "a1b2c3", "x".repeat(9)]) {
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
    "x".repeat(10),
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

Deno.test("plain email addresses are accepted", () => {
  for (const e of ["jane@example.com", "Jane.Doe+ta@cs.uni-x.de", "o'neil@mit.edu"]) {
    assert(isEmail(e), `${e} should be valid`);
  }
});

Deno.test("email validation rejects anything that could name a second recipient", () => {
  const bad = [
    "",
    "jdoe",
    "jane@example",
    "@example.com",
    "jane@@example.com",
    "jane doe@example.com",
    "jane@example.com,attacker@evil.com",
    "jane@example.com attacker@evil.com",
    "Jane <jane@example.com>",
    "jane@example.com\nBcc: attacker@evil.com",
    '"jane"@example.com',
    `${"x".repeat(250)}@example.com`,
  ];
  for (const e of bad) assert(!isEmail(e), `${e} should be rejected`);
});

Deno.test("a person is an andrewID or an email address", () => {
  assert(isPerson("jdoe"));
  assert(isPerson("jane@example.com"));
  assert(!isPerson("not an id"));
});

Deno.test("normalizePerson lowercases andrewIDs but keeps email addresses as typed", () => {
  assertEquals(normalizePerson("  JDoe "), "jdoe");
  assertEquals(normalizePerson(" Jane@Example.com "), "Jane@Example.com");
});

Deno.test("addressFor maps andrewIDs and passes email addresses through", () => {
  assertEquals(addressFor("jdoe"), "jdoe@andrew.cmu.edu");
  assertEquals(addressFor("jane@example.com"), "jane@example.com");
  assertThrows(() => addressFor("jane@example.com,attacker@evil.com"));
});
