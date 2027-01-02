import {
  conversationSchema,
  leadSchema,
  type Conversation,
  type Lead
} from "@/lib/schemas";

/**
 * Legacy DTOs are accepted from TC only as complete, explicitly versioned projections.
 * This module intentionally does not infer defaults from normalized TC columns.
 */
export interface VersionedLegacyProjection {
  version: 1;
  dto: unknown;
}

function projection(data: unknown, kind: "lead" | "conversation"): unknown {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("TC " + kind + " has no legacy projection metadata");
  }
  const candidate = (data as Record<string, unknown>).legacyProjection;
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
    throw new Error("TC " + kind + " has no legacy projection metadata");
  }
  const envelope = candidate as Record<string, unknown>;
  if (envelope.version !== 1 || !("dto" in envelope)) {
    throw new Error("Unsupported TC " + kind + " projection version");
  }
  return envelope.dto;
}

export function parseTcLegacyLeadProjection(data: unknown): Lead {
  const parsed = leadSchema.safeParse(projection(data, "lead"));
  if (!parsed.success) {
    throw new Error("TC Lead is not compatible with the canonical legacy Lead DTO: " +
      parsed.error.issues.map((issue) => issue.path.join(".") || "root").join(", "));
  }
  return parsed.data;
}

export function parseTcLegacyConversationProjection(data: unknown): Conversation {
  const parsed = conversationSchema.safeParse(projection(data, "conversation"));
  if (!parsed.success) {
    throw new Error("TC Conversation is not compatible with the canonical legacy Conversation DTO: " +
      parsed.error.issues.map((issue) => issue.path.join(".") || "root").join(", "));
  }
  return parsed.data;
}
