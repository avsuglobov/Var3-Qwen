import { describe, expect, it } from "vitest";
import { payPageMethods } from "@/lib/server/billing";

/**
 * Focused-тест pure-решения способов оплаты публичной страницы /pay/<токен>
 * (DESIGN-приёмка 2026-12-29: закрытие PARTIAL-состояния этапа 078 — «Реквизиты
 * ещё не настроены»). Решение не делает серверных вызовов: страница передаёт
 * статус счёта, цифры карты из секретов workspace и флаг провайдера.
 */
describe("payPageMethods", () => {
  it("счёт ждёт оплаты и карта настроена — рендерится блок реквизитов, без дублирующих сообщений", () => {
    expect(payPageMethods({ status: "sent", digits: "4111111111111111", onlineReady: false })).toEqual({
      requisites: true,
      online: false,
      awaitingSetup: false
    });
  });

  it("claimed с картой — реквизиты доступны, отметка клиентом не блокируется", () => {
    expect(payPageMethods({ status: "claimed", digits: "4111111111111111", onlineReady: false })).toEqual({
      requisites: true,
      online: false,
      awaitingSetup: false
    });
  });

  it("провайдер включён (без карты) — онлайн-блок без противоречивого «реквизиты не настроены»", () => {
    expect(payPageMethods({ status: "sent", digits: "", onlineReady: true })).toEqual({
      requisites: false,
      online: true,
      awaitingSetup: false
    });
  });

  it("провайдер и карта вместе — оба способа: онлайн + перевод по карте", () => {
    expect(payPageMethods({ status: "sent", digits: "4111111111111111", onlineReady: true })).toEqual({
      requisites: true,
      online: true,
      awaitingSetup: false
    });
  });

  it("счёт ждёт оплаты, но ни карта, ни провайдер не настроены — honest-состояние awaitingSetup (этап 078)", () => {
    // Восстановленное поведение: раньше такая страница рендерилась пустой — без способов
    // оплаты и без пояснения; сообщение pay-no-requisites показывалось только при
    // включённом провайдере (инверсия условия из Волны 4, Шаг 15).
    expect(payPageMethods({ status: "sent", digits: "", onlineReady: false })).toEqual({
      requisites: false,
      online: false,
      awaitingSetup: true
    });
    expect(payPageMethods({ status: "claimed", digits: "", onlineReady: false })).toEqual({
      requisites: false,
      online: false,
      awaitingSetup: true
    });
  });

  it("оплаченный и отменённый счёт — все блоки способов оплаты погашены (только статус)", () => {
    for (const status of ["paid", "cancelled"]) {
      expect(payPageMethods({ status, digits: "4111111111111111", onlineReady: true })).toEqual({
        requisites: false,
        online: false,
        awaitingSetup: false
      });
      expect(payPageMethods({ status, digits: "", onlineReady: false })).toEqual({
        requisites: false,
        online: false,
        awaitingSetup: false
      });
    }
  });

  it("пустые/неизвестные статусы (счёт не найден) — ничего не рендерится", () => {
    for (const status of ["", "unknown", "SENT"]) {
      expect(payPageMethods({ status, digits: "4111111111111111", onlineReady: false })).toEqual({
        requisites: false,
        online: false,
        awaitingSetup: false
      });
    }
  });

  it("пробельная «карта» не считается настроенными реквизитами — awaitingSetup честно просит связаться с продавцом", () => {
    expect(payPageMethods({ status: "sent", digits: "   ", onlineReady: false }).awaitingSetup).toBe(true);
  });
});
