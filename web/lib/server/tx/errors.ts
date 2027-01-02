export type TxFailureClass = "conflict" | "busy" | "retryable" | "security" | "unknown_outcome" | "unavailable";

export class TransactionManagerError extends Error {
  readonly causeMessage?: string;
  constructor(
    message: string,
    readonly classification: TxFailureClass,
    readonly httpStatus: number,
    readonly causeCode?: string,
    causeMessage?: string
  ) {
    super(message);
    this.name = "TransactionManagerError";
    Object.defineProperty(this,"causeMessage",{value:causeMessage,enumerable:false});
  }
}

export function classifyPostgresError(error: unknown): TxFailureClass {
  const code = (error as { code?: string } | null)?.code;
  if (code === "42501") return "security";
  if (code === "23505" || code === "23514" || code === "23P01") return "conflict";
  if (code === "55P03" || code === "57014" || code === "40P01" || code === "40001") return "retryable";
  if (code === "08000" || code === "08003" || code === "08006" || code === "57P01") return "unknown_outcome";
  return "unavailable";
}
