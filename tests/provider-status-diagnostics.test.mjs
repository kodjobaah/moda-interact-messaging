import assert from "node:assert/strict";
import { test } from "node:test";
import { providerStatusErrorDiagnostics } from "../app/lib/whatsapp/provider-status-diagnostics.ts";

test("retains Meta error codes and diagnostic text, not arbitrary fields", () => {
  assert.deepEqual(
    providerStatusErrorDiagnostics({
      errors: [
        {
          code: 131049,
          title: "Delivery restricted",
          message: "Marketing limit",
          error_data: {
            details: "Recipient-level policy",
            secret: "not logged",
          },
        },
      ],
    }),
    {
      providerErrorCount: 1,
      providerErrorsTruncated: false,
      errors: [
        {
          code: 131049,
          title: "Delivery restricted",
          message: "Marketing limit",
          details: "Recipient-level policy",
        },
      ],
    },
  );
});

test("bounds and redacts error text and multiple errors", () => {
  const result = providerStatusErrorDiagnostics({
    errors: Array.from({ length: 11 }, () => ({
      code: "131049",
      title: "Bearer secret-one",
      message:
        "customer@example.com +447700900000 client_secret=secret-two https://example.com/?key=secret-three",
      error_data: { details: "x".repeat(2000) },
    })),
  });
  assert.equal(result.providerErrorCount, 11);
  assert.equal(result.providerErrorsTruncated, true);
  assert.equal(result.errors.length, 10);
  assert.equal(result.errors[0].code, "131049");
  assert.match(result.errors[0].details, /\[Truncated\]$/);
  assert.doesNotMatch(
    JSON.stringify(result),
    /secret-one|secret-two|secret-three|customer@example.com|447700900000/,
  );
});

test("absent and malformed diagnostic fields do not prevent status handling", () => {
  assert.deepEqual(providerStatusErrorDiagnostics(null), {
    providerErrorCount: 0,
    providerErrorsTruncated: false,
    errors: [],
  });
  assert.deepEqual(
    providerStatusErrorDiagnostics({
      errors: [null, { code: {}, title: {}, error_data: { details: [] } }],
    }).errors,
    Array.from({ length: 2 }, () => ({
      code: null,
      title: null,
      message: null,
      details: null,
    })),
  );
});
