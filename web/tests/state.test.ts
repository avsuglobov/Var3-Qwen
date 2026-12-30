import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EmptyState, ErrorState } from "@/components/ui/state";

describe("shared empty and error states", () => {
  it.each([
    ["empty", undefined],
    ["no-results", undefined],
    ["section-empty", undefined],
    ["error", "alert"],
    ["forbidden", "status"]
  ] as const)("keeps %s distinct", (variant, expectedRole) => {
    const html = renderToStaticMarkup(createElement(EmptyState, {
      title: "Заголовок",
      hint: "Пояснение",
      variant
    }));
    expect(html).toContain('data-state-variant="' + variant + '"');
    if (expectedRole) expect(html).toContain('role="' + expectedRole + '"');
    else expect(html).not.toMatch(/role="(alert|status)"/);
  });

  it("renders a centered forbidden state with heading, icon, detail and safe action slot", () => {
    const html = renderToStaticMarkup(createElement(EmptyState, {
      title: "Нет доступа",
      hint: "Описание раздела",
      details: "Обратитесь к администратору.",
      variant: "forbidden",
      action: createElement("a", { href: "/overview" }, "Обзор"),
      testId: "no-access"
    }));
    expect(html).toContain('data-testid="no-access"');
    expect(html).toContain('data-testid="empty-state-icon"');
    expect(html).toContain("<h1");
    expect(html).toContain("Обратитесь к администратору.");
    expect(html).toContain('href="/overview"');
  });

  it("composes retryable errors through the shared error variant", () => {
    const html = renderToStaticMarkup(createElement(ErrorState, {
      message: "Сервис недоступен",
      onRetry: () => undefined
    }));
    expect(html).toContain('role="alert"');
    expect(html).toContain('data-state-variant="error"');
    expect(html).toContain("Сервис недоступен");
    expect(html).toContain("Повторить");
  });
});
