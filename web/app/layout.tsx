import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Providers } from "@/components/providers";
import { ThemeProvider } from "@/components/theme/theme-provider";
import { APP_NAME, APP_TAGLINE } from "@/lib/config";
import "@/styles/globals.css";

export const metadata: Metadata = {
  title: { default: `${APP_NAME} — ${APP_TAGLINE}`, template: `%s · ${APP_NAME}` },
  description: APP_TAGLINE
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover"
};

/*
 * Шрифты — @font-face в styles/globals.css (файлы в public/fonts). Раньше был next/font/local
 * с раздельными family на подмножество: его автоматические metric-fallback-лица (src: local("Arial"),
 * без unicode-range) вставали в стек МЕЖДУ латинским и кириллическим файлами и перехватывали
 * кириллицу — заголовки на кириллице рисовались системным sans, латиница — Source Serif 4.
 * Теперь у каждого семейства одна family с двумя лицами и непересекающимися unicode-range —
 * как в CSS Google Fonts: браузер сам берёт глиф из нужного файла, лишних подстановок нет.
 * Blanket-preload всех шести файлов не делаем: не на каждой странице нужны все подмножества
 * (на «Календаре» нет моноширинных ID) — Chrome ругался «preloaded but not used» в консоли.
 */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru" suppressHydrationWarning>
      <body>
        <ThemeProvider>
          <Providers>{children}</Providers>
        </ThemeProvider>
      </body>
    </html>
  );
}
