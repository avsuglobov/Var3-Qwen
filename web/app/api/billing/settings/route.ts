import { ApiError } from "@/lib/api/types";
import { guardTenantApi } from "@/lib/server/auth";
import { digitsOnly, luhnOk, maskCard, readBillingBlock, writeBillingBlock } from "@/lib/server/billing";
import { errorResponse, readJsonBody } from "@/lib/server/store";

/**
 * GET /api/billing/settings — состояние реквизитов (только маска, номер не покидает сервер).
 * PUT /api/billing/settings {cardNumber, cardHolder?, publicBaseUrl?} — сохранение (только админ).
 * Номер проверяется алгоритмом Луна; в secrets.json попадают только цифры.
 */
export async function GET(req: Request) {
  const denied = await guardTenantApi(req);
  if (denied) return denied;
  try {
    const block = readBillingBlock();
    return Response.json(
      block
        ? { configured: true, cardMask: maskCard(digitsOnly(block.cardNumber)), cardHolder: block.cardHolder ?? "", publicBaseUrl: block.publicBaseUrl ?? "", updatedAt: block.updatedAt }
        : { configured: false, cardMask: "", cardHolder: "", publicBaseUrl: "", updatedAt: null }
    );
  } catch (e) {
    return errorResponse(e);
  }
}

export async function PUT(req: Request) {
  const denied = await guardTenantApi(req, "admin");
  if (denied) return denied;
  try {
    const body = (await readJsonBody(req)) as { cardNumber?: unknown; cardHolder?: unknown; publicBaseUrl?: unknown };
    const digits = digitsOnly(typeof body.cardNumber === "string" ? body.cardNumber : "");
    if (!luhnOk(digits)) {
      throw new ApiError("validation", "Номер карты некорректный — проверьте 13–19 цифр и контрольную цифру");
    }
    const holder = typeof body.cardHolder === "string" ? body.cardHolder.trim().slice(0, 120) : "";
    const base = typeof body.publicBaseUrl === "string" ? body.publicBaseUrl.trim().slice(0, 300) : "";
    if (base && !/^https?:\/\/.+/i.test(base)) {
      throw new ApiError("validation", "Публичный адрес должен начинаться с http(s):// — он попадает в QR");
    }
    const block = writeBillingBlock({ cardNumber: digits, ...(holder ? { cardHolder: holder } : {}), ...(base ? { publicBaseUrl: base } : {}) });
    return Response.json({ ok: true, cardMask: maskCard(digits), updatedAt: block.updatedAt });
  } catch (e) {
    return errorResponse(e);
  }
}
