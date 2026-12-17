import { normalizeOrigin, validEmail, validateInquiry } from "./validation.ts";

function assertEquals(actual: unknown, expected: unknown): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`Expected ${JSON.stringify(expected)}, received ${JSON.stringify(actual)}`);
  }
}

Deno.test("normalizeOrigin accepts HTTPS origins and strips paths", () => {
  assertEquals(normalizeOrigin("https://cedgroup.example/path"), "https://cedgroup.example");
});

Deno.test("normalizeOrigin rejects insecure origins and credentials", () => {
  assertEquals(normalizeOrigin("http://cedgroup.example"), null);
  assertEquals(normalizeOrigin("https://user:pass@cedgroup.example"), null);
  assertEquals(normalizeOrigin("not a URL"), null);
});

Deno.test("normalizeOrigin allows localhost for local development", () => {
  assertEquals(normalizeOrigin("http://localhost:54321"), "http://localhost:54321");
});

Deno.test("validEmail checks format and maximum length", () => {
  assertEquals(validEmail("hello@example.com"), true);
  assertEquals(validEmail("not-an-email"), false);
  assertEquals(validEmail("a".repeat(250) + "@x.com"), false);
});

Deno.test("validateInquiry trims fields and preserves the Turnstile token", () => {
  assertEquals(validateInquiry({
    name: "  Alex Doe ",
    email: " alex@example.com ",
    service: " Website ",
    goal: " I need a new business website. ",
    turnstileToken: "0123456789-token",
  }), {
    name: "Alex Doe",
    email: "alex@example.com",
    service: "Website",
    goal: "I need a new business website.",
    turnstileToken: "0123456789-token",
  });
});

Deno.test("validateInquiry rejects missing, malformed, and oversized fields", () => {
  assertEquals(validateInquiry({}), null);
  assertEquals(validateInquiry({
    name: "A", email: "bad", service: "x", goal: "short", turnstileToken: "tiny",
  }), null);
  assertEquals(validateInquiry({
    name: "Alex", email: "alex@example.com", service: "Web",
    goal: "x".repeat(5_001), turnstileToken: "0123456789-token",
  }), null);
  assertEquals(validateInquiry({
    name: "Alex", email: "alex@example.com", service: "Web",
    goal: "I need a website.", turnstileToken: "x".repeat(2_049),
  }), null);
});
