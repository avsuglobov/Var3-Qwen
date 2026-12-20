import { describe, expect, it } from "vitest";
import { contrast, cssBlock, read, tokens } from "./helpers";

const css = read("styles/globals.css");
const light = tokens(cssBlock(css, ":root"));
const dark = tokens(cssBlock(css, ".dark"));

const REQUIRED = [
  "background", "card", "popover", "foreground", "muted", "muted-foreground", "border", "input", "ring", "primary", "primary-foreground", "destructive",
  "elevated", "status", "critical", "font-heading", "font-ui", "font-data", "radius-sm", "radius-md", "shadow-pop"
];

describe("токены тем («Тёплая редакция»: одна дизайн-система в обеих темах)", () => {
  it("обе темы определяют одинаковый набор токенов", () => {
    const keys = (t: Record<string, string>) => Object.keys(t).filter((k) => !["sidebar-w", "sidebar-w-collapsed", "topbar-h", "content-max", "radius-card"].includes(k));
    const onlyLight = Object.keys(light).filter((k) => !(k in dark) && !["sidebar-w", "sidebar-w-collapsed", "topbar-h", "content-max"].includes(k));
    const onlyDark = Object.keys(dark).filter((k) => !(k in light));
    expect(onlyLight).toEqual([]);
    expect(onlyDark).toEqual([]);
    expect(keys(light).length).toBeGreaterThan(20);
  });

  it("есть все обязательные токены shadcn и собственные", () => {
    for (const k of REQUIRED) {
      expect(light[k], `light: ${k}`).toBeTruthy();
      expect(dark[k], `dark: ${k}`).toBeTruthy();
    }
  });

  it("светлая «Тёплая редакция»: цвета ровно по спецификации", () => {
    expect(light).toMatchObject({
      background: "#FAF7F2", card: "#FFFFFF", muted: "#F3EEE5", elevated: "#F3EEE5", border: "#E7E1D6", foreground: "#1A1A17",
      "muted-foreground": "#6B675F", primary: "#B8431A", "primary-foreground": "#FFFFFF", critical: "#B3261E", status: "#1F5C4A"
    });
    expect(light["radius-card"]).toBe("12px");
    expect(light["radius-sm"]).toBe("8px");
    expect(light["shadow-pop"]).toBe("0 8px 24px rgba(26, 26, 23, 0.12)");
  });

  it("тёмная «Тёплая редакция»: тёплый уголь с коричневым подтоном (не чёрный, не синий), терракотовый акцент", () => {
    expect(dark).toMatchObject({
      background: "#1C1714", card: "#241E19", muted: "#2C261F", elevated: "#2C261F", border: "#37302A", foreground: "#EFE9DF",
      "muted-foreground": "#A79C8D", primary: "#DC7F5B", "primary-foreground": "#1C1714", critical: "#B3261E", status: "#85AF96",
      "chart-human": "#9C9285", "critical-text": "#F09184"
    });
  });

  it("темы равноправны: радиусы, анимации и структура теней одинаковы, отличается только цвет", () => {
    for (const k of ["radius-sm", "radius-md", "radius-chip", "radius-card", "motion-fast", "motion-base", "ease", "font-heading", "font-ui", "font-data", "font-label"]) {
      expect(dark[k], `dark == light: ${k}`).toBe(light[k]);
    }
    expect(light["radius-sm"]).toBe("8px");
    expect(light["radius-card"]).toBe("12px");
    expect(light["radius-chip"]).toBe("999px");
    expect(light["ease"]).toBe("cubic-bezier(0.22, 1, 0.36, 1)");
    // у поповеров одна тень, в тёмной — тёплая и сдержанная (глубина в остальном ступенями поверхностей)
    expect(dark["shadow-pop"]).toBe("0 4px 16px rgba(12, 9, 7, 0.5)");
  });

  it("шкала типографики, контролов и отступов одинакова в обеих темах", () => {
    const scale = ["control-height", "control-height-compact", "control-touch-target", "control-icon-size", "icon-nav-size", "text-xs", "text-sm", "text-base", "text-card-title", "text-dialog-title", "space-card-mobile", "space-card-x", "space-card-top", "space-card-bottom", "space-card-content-top", "space-dialog-mobile", "space-dialog-desktop", "space-page-stack", "space-section-stack"];
    for (const key of scale) {
      expect(light[key], `light: ${key}`).toBeTruthy();
      expect(dark[key], `dark: ${key}`).toBe(light[key]);
    }
    expect(light["control-touch-target"]).toBe("44px");
    expect(light["space-card-mobile"]).toBe("16px");
    expect(light["space-page-stack"]).toBe("24px");
  });

  it("шрифты одни в обеих темах: заголовки Source Serif 4 (AppSerif), интерфейс Geist (AppSans), данные Geist Mono (AppMono)", () => {
    // Правка приёмки п.1: одна family на семейство (лица с unicode-range объявлены в @font-face),
    // промежуточных переменных подмножеств больше нет — иначе metric-fallback перехватывал кириллицу.
    for (const t of [light, dark]) {
      expect(t["font-heading"]).toContain('"AppSerif"');
      expect(t["font-ui"]).toContain('"AppSans"');
      expect(t["font-data"]).toContain('"AppMono"');
      // метки — тем же интерфейсным шрифтом, что и остальной UI (не моноширинным, не капсом)
      expect(t["font-label"]).toBe("var(--font-ui)");
    }
    // моноширинный — только для кода/номеров/идентификаторов: ни тема, ни метки его не навязывают
    expect(css).not.toMatch(/\.section-label[^}]*--font-data/);
    // промежуточных переменных подмножеств в стеках больше нет
    expect(css).not.toMatch(/--font-serif-|--font-geist-/);
  });

  it("без визуального шума: ни UPPERCASE-меток, ни зерна, ни лампы — в обеих темах", () => {
    // метки секций в обычном регистре, единственное правило без тёмного переопределения
    expect(css).toMatch(/\.section-label\s*\{[^}]*font-family:\s*var\(--font-label\)[^}]*\}/);
    expect(css).not.toMatch(/\.dark\s+\.section-label/);
    expect(css).not.toMatch(/\.section-label[^}]*text-transform/);
    expect(css).not.toMatch(/\[cmdk-group-heading\][^}]*text-transform/);
    // «Fincher Monitor»-эффекты удалены
    expect(css).not.toMatch(/grain/i);
    expect(css).not.toMatch(/--lamp/);
    expect(css).not.toMatch(/radial-gradient\(ellipse 70% 40% at 50% 0%/);
  });

  it("цвета только в блоках токенов: вне :root/.dark нет hex-литералов", () => {
    let rest = css;
    for (const sel of [":root", ".dark"]) {
      const b = cssBlock(rest, sel);
      rest = rest.replace(b, "");
    }
    expect(rest.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).toEqual([]);
  });
});

describe("контраст токенов (WCAG AA)", () => {
  const themes = { light, dark } as const;
  for (const [name, t] of Object.entries(themes)) {
    it(`${name}: текст на основных поверхностях ≥ 4.5:1`, () => {
      expect(contrast(t["foreground"] as string, t["background"] as string)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t["foreground"] as string, t["card"] as string)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t["muted-foreground"] as string, t["background"] as string)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t["muted-foreground"] as string, t["card"] as string)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t["primary-foreground"] as string, t["primary"] as string)).toBeGreaterThanOrEqual(4.5);
    });
    it(`${name}: вторичный текст на приподнятых поверхностях (muted-foreground-strong) ≥ 4.5:1`, () => {
      expect(contrast(t["muted-foreground-strong"] as string, t["muted"] as string)).toBeGreaterThanOrEqual(4.5);
    });
    it(`${name}: акцент годится и как текст, и как заливка; статус и график-серия различимы`, () => {
      // primary как текст (ссылки, активные пункты, чипы на accent-soft) и как заливка с primary-foreground
      expect(contrast(t["primary"] as string, t["card"] as string)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t["primary"] as string, t["background"] as string)).toBeGreaterThanOrEqual(4.5);
      // чипы/бейджи: primary-текст на подложке accent-soft поверх карточки — самый тяжёлый реальный случай
      // (rgba поверх card: dark rgba(220,127,91,.08)+#241E19 → #362820; light rgba(184,67,26,.08)+#FFFFFF → #F9F0ED)
      const softOnCard = name === "dark" ? "#362820" : "#F9F0ED";
      expect(contrast(t["primary"] as string, softOnCard)).toBeGreaterThanOrEqual(4.5);
      // статус («в сети», «ОК») как текст на карточке
      expect(contrast(t["status"] as string, t["card"] as string)).toBeGreaterThanOrEqual(4.5);
      // серия «Человек» на графике — не-текстовый графический объект, ≥ 3:1
      expect(contrast(t["chart-human"] as string, t["card"] as string)).toBeGreaterThanOrEqual(3);
    });
  }
  it("тёмная: muted-foreground проходит AA на основных поверхностях (фон, карточка, muted)", () => {
    expect(contrast(dark["muted-foreground"] as string, dark["background"] as string)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(dark["muted-foreground"] as string, dark["card"] as string)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(dark["muted-foreground"] as string, dark["muted"] as string)).toBeGreaterThanOrEqual(4.5);
  });
  it("тёмная: critical не годится для мелкого текста (< 4.5), только заливка/граница/точка; критический текст — отдельным токеном", () => {
    expect(contrast(dark["critical"] as string, dark["card"] as string)).toBeLessThan(4.5);
    expect(contrast(dark["on-critical"] as string, dark["destructive"] as string)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(dark["critical-text"] as string, dark["card"] as string)).toBeGreaterThanOrEqual(4.5);
  });
  it("тёмная: поверхности ступенями (canvas → surface → elevated), каждая различима", () => {
    // ступени — вместо теней: фон, карточка и приподнятая поверхность не сливаются
    expect(contrast(dark["card"] as string, dark["background"] as string)).toBeGreaterThanOrEqual(1.05);
    expect(contrast(dark["muted"] as string, dark["card"] as string)).toBeGreaterThanOrEqual(1.05);
  });
});

describe("UI-полировка: компактность и сенсорные области", () => {
  it("мобильные карточки используют компактный горизонтальный отступ", () => {
    expect(css).toMatch(/--space-card-mobile:\s*16px/);
  });

  it("сенсорная цель управления соответствует 44px", () => {
    expect(css).toMatch(/--control-touch-target:\s*44px/);
  });

  it("вертикальный ритм использует общие токены", () => {
    expect(css).toMatch(/--space-page-stack:\s*24px/);
    expect(css).toMatch(/--space-section-stack:\s*16px/);
  });

  it("базовая типографика использует общую шкалу токенов", () => {
    expect(css).toMatch(/body\s*\{[^}]*font-size:\s*var\(--text-base\)/s);
    expect(css).toMatch(/\.section-label\s*\{[^}]*font-size:\s*var\(--text-xs\)/);
    expect(css).toMatch(/\[cmdk-group-heading\]\s*\{[^}]*font-size:\s*var\(--text-xs\)/);
  });

  it("ссылка интеграций имеет достаточную область нажатия", () => {
    expect(css).toMatch(/settings-channels-integrations-link[\s\S]*?min-height:\s*24px/);
    expect(css).toMatch(/settings-channels-integrations-link[\s\S]*?min-height:\s*var\(--control-touch-target\)/);
  });
});
