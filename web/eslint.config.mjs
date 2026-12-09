import { FlatCompat } from "@eslint/eslintrc";

const compat = new FlatCompat({ baseDirectory: import.meta.dirname });

const config = [
  { ignores: [".next/**", "node_modules/**", "next-env.d.ts", "e2e/**", "scripts/**", "coverage/**"] },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    // Промпт 2.2: скриптовая заглушка scripted-reply.ts разрешена только в unit/e2e-тестах.
    // Серверный и клиентский код не имеет права импортировать демо-ответы: в продакшене
    // (NODE_ENV=production) любой путь без провайдера обязан давать честную 503
    // ai_not_configured + handoff (lib/server/ai/production-guard.ts).
    files: ["**/*.{ts,tsx,js,mjs}"],
    ignores: ["tests/**", "e2e/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@/lib/scripted-reply",
              message: "Промпт 2.2: scripted-заглушка разрешена только в тестах (tests/**). Боевой код обязан отвечать через LLM-шлюз или честной ошибкой ai_not_configured + handoff."
            },
            {
              name: "../../lib/scripted-reply",
              message: "Промпт 2.2: scripted-заглушка разрешена только в тестах (tests/**)."
            }
          ]
        }
      ]
    }
  }
];

export default config;
