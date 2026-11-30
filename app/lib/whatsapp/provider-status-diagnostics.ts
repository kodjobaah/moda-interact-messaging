const MAX_ERRORS = 10;
const MAX_ERROR_TEXT = 1024;

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function diagnosticText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const redacted = value
    .replace(/\bBearer\s+[^\s,;]+/gi, "Bearer [REDACTED]")
    .replace(
      /\b((?:access[_-]?token|refresh[_-]?token|verify[_-]?token|api[_-]?key|client[_-]?secret|app[_-]?secret|private[_-]?key|token|password|secret|authorization)["']?\s*[=:]\s*)["']?[^\s,;"'&]+["']?/gi,
      "$1[REDACTED]",
    )
    .replace(/\bEAA[A-Za-z0-9_-]{20,}\b/g, "[REDACTED]")
    .replace(/https?:\/\/[^\s<>"']+/gi, "[REDACTED_URL]")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[REDACTED]")
    .replace(/\+?\d[\d\s().-]{7,}\d/g, "[REDACTED]");
  return redacted.length > MAX_ERROR_TEXT
    ? `${redacted.slice(0, MAX_ERROR_TEXT)}…[Truncated]`
    : redacted;
}

/** Project only the provider's diagnostic fields, never the raw webhook. */
export function providerStatusErrorDiagnostics(rawStatus: unknown) {
  const errors = record(rawStatus)?.errors;
  const entries = Array.isArray(errors) ? errors : [];
  return {
    providerErrorCount: entries.length,
    providerErrorsTruncated: entries.length > MAX_ERRORS,
    errors: entries.slice(0, MAX_ERRORS).map((entry) => {
      const error = record(entry);
      const code = error?.code;
      return {
        code:
          typeof code === "number" && Number.isSafeInteger(code)
            ? code
            : diagnosticText(code),
        title: diagnosticText(error?.title),
        message: diagnosticText(error?.message),
        details: diagnosticText(record(error?.error_data)?.details),
      };
    }),
  };
}
