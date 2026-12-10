import type { NormalizedWhatsAppStatus } from "@modainteract/moda-interact-shared/billing";
import type { NormalizedWhatsAppInboundMessage } from "@modainteract/moda-interact-shared/whatsapp";

import { normalizeInboundMessageFromWebhook } from "./inbound-message-normalizer";
import { normalizeProviderStatusFromWebhook } from "./provider-status-normalizer";
import { providerStatusErrorDiagnostics } from "./provider-status-diagnostics";
import { normalizeTemplateStatusChange } from "./template-status-normalizer";
import type { PreparedTemplateStatusFields } from "./template-status-normalizer";

export type PreparedWhatsAppEvent =
  | { kind: "inbound"; event: NormalizedWhatsAppInboundMessage }
  | {
      kind: "status";
      event: NormalizedWhatsAppStatus;
      diagnostics: ReturnType<typeof providerStatusErrorDiagnostics>;
    }
  | { kind: "template-status"; event: PreparedTemplateStatusFields };

type RejectedEventReason =
  | "invalid_entry"
  | "invalid_changes"
  | "invalid_change"
  | "invalid_message_change"
  | "invalid_messages"
  | "invalid_statuses"
  | "invalid_inbound"
  | "invalid_status"
  | "invalid_template_status";

export type WhatsAppPreflightResult =
  | {
      valid: true;
      events: PreparedWhatsAppEvent[];
      rejectedCounts: Partial<Record<RejectedEventReason, number>>;
    }
  | { valid: false };

const invalidPayload = { valid: false } as const;

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Normalize each event after validating the authenticated envelope. */
export function preflightWhatsAppWebhook(
  payload: unknown,
): WhatsAppPreflightResult {
  if (!isObjectRecord(payload) || !Array.isArray(payload.entry))
    return invalidPayload;

  const events: PreparedWhatsAppEvent[] = [];
  const rejectedCounts: Partial<Record<RejectedEventReason, number>> = {};
  const reject = (reason: RejectedEventReason) => {
    rejectedCounts[reason] = (rejectedCounts[reason] ?? 0) + 1;
  };

  for (const entry of payload.entry) {
    if (!isObjectRecord(entry)) {
      reject("invalid_entry");
      continue;
    }
    const changes = entry.changes;
    if (changes == null) continue;
    if (!Array.isArray(changes)) {
      reject("invalid_changes");
      continue;
    }

    for (const change of changes) {
      if (!isObjectRecord(change)) {
        reject("invalid_change");
        continue;
      }
      if (
        change.field === "message_template_status_update" &&
        payload.object === "whatsapp_business_account"
      ) {
        const normalized = normalizeTemplateStatusChange({ entry, change });
        if (normalized)
          events.push({ kind: "template-status", event: normalized });
        else reject("invalid_template_status");
        continue;
      }
      if (change.field !== "messages") continue;
      if (!isObjectRecord(change.value)) {
        reject("invalid_message_change");
        continue;
      }

      const { messages, statuses } = change.value;
      if (messages != null && !Array.isArray(messages))
        reject("invalid_messages");
      if (statuses != null && !Array.isArray(statuses))
        reject("invalid_statuses");

      // Retain messages-first order for valid events.
      for (const message of Array.isArray(messages) ? messages : []) {
        const normalized = normalizeInboundMessageFromWebhook({
          entry,
          change,
          message,
        });
        if (normalized) events.push({ kind: "inbound", event: normalized });
        else reject("invalid_inbound");
      }
      for (const status of Array.isArray(statuses) ? statuses : []) {
        const normalized = normalizeProviderStatusFromWebhook({
          entry,
          change,
          status,
        });
        if (normalized)
          events.push({
            kind: "status",
            event: normalized,
            diagnostics: providerStatusErrorDiagnostics(status),
          });
        else reject("invalid_status");
      }
    }
  }
  return { valid: true, events, rejectedCounts };
}
