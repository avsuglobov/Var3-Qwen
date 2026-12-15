"use client";

import { useEffect, useState } from "react";
import { Check, Loader2, Plus, Server, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { useAiStatus, useSaveAiGateway, type AiGatewayProfileView } from "@/lib/api/hooks";

const FIELD = "h-9 w-full rounded-sm border border-input bg-card px-2.5 text-sm focus-visible:outline-2 focus-visible:outline-ring";

/** Юрисдикции для подписей (Промпт 2.1). */
const JURISDICTION_LABELS: Record<AiGatewayProfileView["jurisdiction"], string> = {
  ru: "РФ (152-ФЗ)",
  cn: "Китай",
  "us-eu": "США / Европа",
  local: "Локальный сервер"
};

const PROTOCOL_LABELS: Record<AiGatewayProfileView["protocol"], string> = {
  "openai-compatible": "OpenAI-совместимый",
  anthropic: "Anthropic /v1/messages",
  "yandex-gpt": "YandexGPT Foundation Models",
  zai: "z-ai SDK"
};

/** Подсказки популярных моделей по протоколу (datalist в форме). */
const MODEL_HINTS: Record<AiGatewayProfileView["protocol"], string[]> = {
  "openai-compatible": ["gpt-4o-mini", "deepseek-chat", "qwen-plus", "glm-4.6", "mistral-large-latest", "llama-3.3-70b-versatile", "llama3.1"],
  anthropic: ["claude-sonnet-4-5", "claude-opus-4-1", "claude-3-5-haiku-latest"],
  "yandex-gpt": ["yandexgpt", "yandexgpt-lite", "gpt://<folder>/yandexgpt"],
  zai: ["GLM-4.7"]
};

/**
 * Быстрые шаблоны «Добавить провайдер» (Промпт 2.1): автоподстановка Base URL и формата API
 * для провайдеров РФ, Китая, США/Европы/агрегаторов и локальных моделей; Custom — свой URL.
 */
const PRESETS: Array<{ label: string; name: string; protocol: AiGatewayProfileView["protocol"]; baseUrl: string; model: string; jurisdiction: AiGatewayProfileView["jurisdiction"]; folder?: boolean }> = [
  { label: "РФ: YandexGPT (Foundation Models)", name: "YandexGPT", protocol: "yandex-gpt", baseUrl: "https://llm.api.cloud.yandex.net", model: "yandexgpt", jurisdiction: "ru", folder: true },
  { label: "РФ: GigaChat (OpenAI-совместимый шлюз)", name: "GigaChat", protocol: "openai-compatible", baseUrl: "https://gigachat.devices.sberbank.ru/api/v1", model: "GigaChat", jurisdiction: "ru" },
  { label: "РФ: Cloud.ru / Selectel AI", name: "Cloud.ru AI", protocol: "openai-compatible", baseUrl: "", model: "", jurisdiction: "ru" },
  { label: "РФ: локальный Ollama / vLLM", name: "Локальный Ollama", protocol: "openai-compatible", baseUrl: "http://127.0.0.1:11434/v1", model: "llama3.1", jurisdiction: "local" },
  { label: "Китай: DeepSeek", name: "DeepSeek API", protocol: "openai-compatible", baseUrl: "https://api.deepseek.com/v1", model: "deepseek-chat", jurisdiction: "cn" },
  { label: "Китай: Qwen / DashScope", name: "Qwen (DashScope)", protocol: "openai-compatible", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", model: "qwen-plus", jurisdiction: "cn" },
  { label: "Китай: Moonshot Kimi", name: "Moonshot Kimi", protocol: "openai-compatible", baseUrl: "https://api.moonshot.cn/v1", model: "moonshot-v1-8k", jurisdiction: "cn" },
  { label: "Китай: Zhipu GLM", name: "Zhipu GLM", protocol: "openai-compatible", baseUrl: "https://open.bigmodel.cn/api/paas/v4", model: "glm-4.6", jurisdiction: "cn" },
  { label: "США/ЕС: OpenAI", name: "OpenAI GPT-4o", protocol: "openai-compatible", baseUrl: "https://api.openai.com/v1", model: "gpt-4o", jurisdiction: "us-eu" },
  { label: "США/ЕС: Anthropic Claude", name: "Anthropic Claude", protocol: "anthropic", baseUrl: "https://api.anthropic.com", model: "claude-sonnet-4-5", jurisdiction: "us-eu" },
  { label: "США/ЕС: Mistral", name: "Mistral", protocol: "openai-compatible", baseUrl: "https://api.mistral.ai/v1", model: "mistral-large-latest", jurisdiction: "us-eu" },
  { label: "Агрегатор: OpenRouter", name: "OpenRouter", protocol: "openai-compatible", baseUrl: "https://openrouter.ai/api/v1", model: "", jurisdiction: "us-eu" },
  { label: "Агрегатор: Groq", name: "Groq", protocol: "openai-compatible", baseUrl: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile", jurisdiction: "us-eu" },
  { label: "Свой произвольный URL (Custom)", name: "Свой провайдер", protocol: "openai-compatible", baseUrl: "", model: "", jurisdiction: "us-eu" }
];

/**
 * Карточка «LLM-шлюз воркспейса» (Промпт 2.1, только admin): список подключённых провайдеров
 * любых юрисдикций, основной и резервный (fallback), таймаут, суточные лимиты и тумблер
 * обезличивания ПДн. Ключи хранятся в зашифрованных секретах воркспейса, в браузер — маски.
 */
export function AiGatewayCard() {
  const statusQ = useAiStatus();
  const save = useSaveAiGateway();
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  // Черновик нового провайдера
  const [preset, setPreset] = useState<number>(-1);
  const [name, setName] = useState("");
  const [protocol, setProtocol] = useState<AiGatewayProfileView["protocol"]>("openai-compatible");
  const [baseUrl, setBaseUrl] = useState("");
  const [model, setModel] = useState("");
  const [keyInput, setKeyInput] = useState("");
  const [jurisdiction, setJurisdiction] = useState<AiGatewayProfileView["jurisdiction"]>("us-eu");
  const [pii, setPii] = useState<boolean | null>(null); // null — «авто»
  // Волна 3 (Шаг 12): тумблер «Поддержка изображений (Vision)» нового профиля.
  const [vision, setVision] = useState(false);
  const [folderId, setFolderId] = useState("");

  const gw = statusQ.data?.gateway ?? null;

  useEffect(() => {
    if (preset < 0) return;
    const p = PRESETS[preset]!;
    setName(p.name);
    setProtocol(p.protocol);
    setBaseUrl(p.baseUrl);
    setModel(p.model);
    setJurisdiction(p.jurisdiction);
    // Авто-дефолт ПДн: юрисдикция не РФ и не Локальный сервер — обезличивание включено
    setPii(p.jurisdiction !== "ru" && p.jurisdiction !== "local");
    setKeyInput("");
    setFolderId("");
  }, [preset]);

  if (statusQ.isLoading) {
    return (
      <Card data-testid="ai-gateway-card">
        <CardContent className="space-y-2 pt-4">
          <Skeleton className="h-6 w-2/5" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-3/4" />
        </CardContent>
      </Card>
    );
  }

  const applyPiiAuto = (j: AiGatewayProfileView["jurisdiction"]): void => {
    setJurisdiction(j);
    setPii(j !== "ru" && j !== "local");
  };

  const resetForm = (): void => {
    setFormOpen(false);
    setPreset(-1);
    setName("");
    setProtocol("openai-compatible");
    setBaseUrl("");
    setModel("");
    setKeyInput("");
    setJurisdiction("us-eu");
    setPii(null);
    setVision(false);
    setFolderId("");
  };

  const addProvider = (): void => {
    if (!name.trim()) {
      setError("Укажите название профиля провайдера");
      return;
    }
    if (!baseUrl.trim() && protocol !== "zai") {
      setError("Укажите Base URL эндпоинта");
      return;
    }
    setError("");
    const existing = gw?.providers ?? [];
    const next: Array<Partial<AiGatewayProfileView> & { name: string; protocol: AiGatewayProfileView["protocol"] }> = [
      ...existing.map((p) => ({ id: p.id, name: p.name, protocol: p.protocol, baseUrl: p.baseUrl ?? undefined, model: p.model ?? undefined, jurisdiction: p.jurisdiction, piiScrubbingExplicit: p.piiScrubbingExplicit as boolean | null, visionSupport: p.visionSupport, yandexFolderId: p.yandexFolderId ?? undefined })),
      {
        name: name.trim(),
        protocol,
        ...(baseUrl.trim() ? { baseUrl: baseUrl.trim() } : {}),
        ...(model.trim() ? { model: model.trim() } : {}),
        ...(keyInput.trim() ? { apiKey: keyInput.trim() } : {}),
        jurisdiction,
        piiScrubbingExplicit: pii as boolean | null,
        visionSupport: vision,
        ...(protocol === "yandex-gpt" && folderId.trim() ? { yandexFolderId: folderId.trim() } : {})
      }
    ];
    save.mutate(
      {
        providers: next.map((p) => ({ ...p, ...(p.piiScrubbingExplicit === null ? {} : { piiScrubbing: p.piiScrubbingExplicit }) })),
        ...(gw?.primaryId ? { primaryId: gw.primaryId } : {}),
        ...(gw?.fallbackId ? { fallbackId: gw.fallbackId } : {}),
        ...(gw ? { timeoutMs: gw.timeoutMs, maxRequestsPerDay: gw.maxRequestsPerDay, maxTokensPerDay: gw.maxTokensPerDay } : {})
      },
      {
        onSuccess: () => {
          resetForm();
          setFeedback("Провайдер добавлен — шлюз действует сразу, без перезапуска");
        },
        onError: (e) => setError(e.message)
      }
    );
  };

  const removeProvider = (id: string): void => {
    if (!gw) return;
    const providers = gw.providers.filter((p) => p.id !== id).map((p) => ({ id: p.id, name: p.name, protocol: p.protocol, jurisdiction: p.jurisdiction }));
    if (providers.length === 0) {
      setError("Последний провайдер удалить нельзя — шлюз станет пустым");
      return;
    }
    setError("");
    save.mutate(
      {
        providers,
        ...(gw.primaryId && gw.primaryId !== id ? { primaryId: gw.primaryId } : {}),
        ...(gw.fallbackId && gw.fallbackId !== id ? { fallbackId: gw.fallbackId } : {}),
        timeoutMs: gw.timeoutMs,
        maxRequestsPerDay: gw.maxRequestsPerDay,
        maxTokensPerDay: gw.maxTokensPerDay
      },
      {
        onSuccess: () => setFeedback("Провайдер удалён"),
        onError: (e) => setError(e.message)
      }
    );
  };

  const setRole = (primaryId: string | undefined, fallbackId: string | undefined): void => {
    if (!gw) return;
    setError("");
    save.mutate(
      {
        providers: gw.providers.map((p) => ({ id: p.id, name: p.name, protocol: p.protocol, jurisdiction: p.jurisdiction })),
        ...(primaryId ? { primaryId } : {}),
        ...(fallbackId ? { fallbackId } : {}),
        timeoutMs: gw.timeoutMs,
        maxRequestsPerDay: gw.maxRequestsPerDay,
        maxTokensPerDay: gw.maxTokensPerDay
      },
      {
        onSuccess: () => setFeedback("Роли провайдеров обновлены (основной / резервный)"),
        onError: (e) => setError(e.message)
      }
    );
  };

  return (
    <Card data-testid="ai-gateway-card">
      <CardContent className="space-y-3 pt-4">
        <div className="flex items-center gap-2">
          <Server className="size-4 text-muted-foreground" aria-hidden />
          <p className="text-sm font-medium" data-testid="ai-gateway-title">LLM-шлюз воркспейса</p>
        </div>
        <p className="text-xs text-muted-foreground">
          Универсальный шлюз: подключайте любые провайдеры по API-ключу — РФ, Китай, США/Европа, агрегаторы и локальные модели.
          При временной ошибке (429/5xx/таймаут) вызов повторяется и автоматически уходит на резервного провайдера. Ключи
          хранятся только на сервере (шифрованные секреты воркспейса) — в браузер уходит маска.
        </p>

        {feedback ? <p role="status" aria-live="polite" className="text-[12.5px]" data-testid="ai-gateway-feedback">{feedback}</p> : null}
        {error ? <p role="alert" aria-live="polite" className="text-[12.5px] text-critical" data-testid="ai-gateway-error">{error}</p> : null}

        {!gw || gw.providers.length === 0 ? (
          <p className="text-[12.5px] text-muted-foreground" data-testid="ai-gateway-empty">Провайдеры шлюза не заданы — используется одиночный профиль ниже.</p>
        ) : (
          <div className="overflow-x-auto" data-testid="ai-gateway-list">
            <table className="w-full min-w-[560px] text-left text-[12.5px]">
              <thead>
                <tr className="border-b border-border text-left">
                  <th scope="col" className="py-2 pr-3 font-medium">Профиль</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Протокол</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Контур</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Ключ</th>
                  <th scope="col" className="py-2 pr-3 font-medium">ПДн</th>
                  <th scope="col" className="py-2 font-medium" />
                </tr>
              </thead>
              <tbody>
                {gw.providers.map((p) => (
                  <tr key={p.id} className="border-b border-border last:border-0">
                    <td className="py-2 pr-3">
                      <span className="font-medium">{p.name}</span>
                      <span className="block text-muted-foreground">{p.model ?? "модель — дефолт"}</span>
                    </td>
                    <td className="py-2 pr-3">{PROTOCOL_LABELS[p.protocol]}</td>
                    <td className="py-2 pr-3">{JURISDICTION_LABELS[p.jurisdiction]}</td>
                    <td className="py-2 pr-3 font-mono text-[11.5px]">{p.apiKeyMask ?? "не задан"}</td>
                    <td className="py-2 pr-3">
                      <Badge>{p.piiScrubbing ? "Обезличивание вкл" : "Без изменений"}</Badge>
                      {p.visionSupport ? <span className="ml-1"><Badge>Vision</Badge></span> : null}
                    </td>
                    <td className="py-2 text-right">
                      <span className="mr-1">
                        {gw.primaryId === p.id ? <Badge>Основной</Badge> : (
                          <Button variant="secondary" size="sm" onClick={() => setRole(p.id, gw.fallbackId ?? undefined)} disabled={save.isPending}>Сделать основным</Button>
                        )}
                      </span>
                      {gw.fallbackId !== p.id && gw.primaryId !== p.id ? (
                        <span className="mr-1">
                          <Button variant="secondary" size="sm" onClick={() => setRole(gw.primaryId ?? p.id, p.id)} disabled={save.isPending}>Резервный</Button>
                        </span>
                      ) : null}
                      <Button variant="secondary" size="sm" aria-label={`Удалить ${p.name}`} onClick={() => removeProvider(p.id)} disabled={save.isPending}>
                        <Trash2 aria-hidden />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {gw ? (
          <p className="text-[12.5px] text-muted-foreground" data-testid="ai-gateway-limits">
            Лимиты в сутки: {gw.maxRequestsPerDay} запросов / {gw.maxTokensPerDay.toLocaleString("ru-RU")} токенов. Таймаут: {Math.round(gw.timeoutMs / 1000)} с.
            Расход сегодня: {gw ? `${statusQ.data?.usageToday?.requests ?? 0} запросов / ${(statusQ.data?.usageToday?.totalTokens ?? 0).toLocaleString("ru-RU")} токенов` : "—"}.
          </p>
        ) : null}

        {!formOpen ? (
          <Button size="sm" onClick={() => { setFormOpen(true); }} data-testid="ai-gateway-add">
            <Plus aria-hidden />
            Добавить провайдер
          </Button>
        ) : (
          <div className="space-y-2 rounded-sm border border-border p-3" data-testid="ai-gateway-form">
            <label className="block space-y-1 text-xs text-muted-foreground">
              Быстрый шаблон (автоподстановка адреса и формата API)
              <select className={FIELD} value={preset} onChange={(e) => setPreset(Number(e.target.value))} aria-label="Шаблон провайдера" data-testid="ai-gateway-preset">
                <option value={-1}>— выберите шаблон —</option>
                {PRESETS.map((p, i) => (
                  <option key={p.label} value={i}>{p.label}</option>
                ))}
              </select>
            </label>
            <div className="grid min-0 gap-2 sm:grid-cols-2">
              <label className="space-y-1 text-xs text-muted-foreground">
                Название профиля
                <input className={FIELD} value={name} onChange={(e) => setName(e.target.value)} placeholder="Например: YandexGPT Продакшн" aria-label="Название профиля" data-testid="ai-gateway-name" />
              </label>
              <label className="space-y-1 text-xs text-muted-foreground">
                Формат API
                <select className={FIELD} value={protocol} onChange={(e) => setProtocol(e.target.value as AiGatewayProfileView["protocol"])} aria-label="Формат API" data-testid="ai-gateway-protocol">
                  <option value="openai-compatible">openai-compatible (95% провайдеров)</option>
                  <option value="anthropic">anthropic (x-api-key)</option>
                  <option value="yandex-gpt">yandex-gpt (Api-Key + x-folder-id)</option>
                  <option value="zai">z-ai SDK</option>
                </select>
              </label>
              <label className="space-y-1 text-xs text-muted-foreground sm:col-span-2">
                Base URL (произвольный адрес эндпоинта)
                <input className={FIELD} value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://api.example.com/v1" aria-label="Base URL провайдера" data-testid="ai-gateway-baseurl" />
              </label>
              <label className="space-y-1 text-xs text-muted-foreground">
                Модель (подсказки — популярные)
                <input className={FIELD} value={model} onChange={(e) => setModel(e.target.value)} list="ai-gateway-models" placeholder="например, deepseek-chat" aria-label="Модель" data-testid="ai-gateway-model" />
                <datalist id="ai-gateway-models">
                  {MODEL_HINTS[protocol].map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              </label>
              <label className="space-y-1 text-xs text-muted-foreground">
                Юрисдикция / контур данных
                <select className={FIELD} value={jurisdiction} onChange={(e) => applyPiiAuto(e.target.value as AiGatewayProfileView["jurisdiction"])} aria-label="Юрисдикция" data-testid="ai-gateway-jurisdiction">
                  <option value="ru">РФ (152-ФЗ)</option>
                  <option value="cn">Китай</option>
                  <option value="us-eu">США / Европа</option>
                  <option value="local">Локальный сервер</option>
                </select>
              </label>
              {protocol === "yandex-gpt" ? (
                <label className="space-y-1 text-xs text-muted-foreground">
                  Каталог Yandex Cloud (x-folder-id)
                  <input className={FIELD} value={folderId} onChange={(e) => setFolderId(e.target.value)} placeholder="b1g…" aria-label="Каталог Yandex Cloud" data-testid="ai-gateway-folder" />
                </label>
              ) : null}
              <label className="space-y-1 text-xs text-muted-foreground">
                API-ключ (вводится только здесь, хранится шифрованным)
                <input className={FIELD} type="password" autoComplete="off" value={keyInput} onChange={(e) => setKeyInput(e.target.value)} placeholder="sk-…" aria-label="API-ключ провайдера" data-testid="ai-gateway-key" />
              </label>
              <label className="flex items-center gap-2 text-xs text-muted-foreground sm:col-span-2" data-testid="ai-gateway-vision-row">
                <input type="checkbox" checked={vision} onChange={(e) => setVision(e.target.checked)} aria-label="Поддержка изображений (Vision)" data-testid="ai-gateway-vision" />
                Поддержка изображений (Vision) — включайте только для vision-совместимых моделей (GPT-4o, Claude, GLM-4V и т.п.): без тумблера изображения из вложений не отправляются, шлюз честно помечает «изображения пропущены».
              </label>
              <label className="flex items-center gap-2 text-xs text-muted-foreground sm:col-span-2" data-testid="ai-gateway-pii-row">
                <input type="checkbox" checked={pii === true} onChange={(e) => setPii(e.target.checked)} aria-label="Обезличивать ПДн перед отправкой" data-testid="ai-gateway-pii" />
                Обезличивать ПДн перед отправкой во внешний LLM (телефоны РФ и email → [ТЕЛЕФОН_N] / [EMAIL_N], в ответе восстанавливаются).
                {pii === null ? <span>По умолчанию: включено для внешних контуров, выключено для РФ и локальных серверов.</span> : null}
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" disabled={save.isPending} onClick={addProvider} data-testid="ai-gateway-save">
                {save.isPending ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Check className="size-3.5" aria-hidden />}
                Добавить
              </Button>
              <Button variant="secondary" size="sm" onClick={resetForm} data-testid="ai-gateway-cancel">Отмена</Button>
            </div>
          </div>
        )}

        <p className="text-[12.5px] text-muted-foreground" role="note">
          Превышение суточных лимитов не роняет диалог: он переводится в режим «Требует человека», менеджер получает колокольчик.
          Каждый вызов фиксируется в журнале трассировки (раздел «AI-сотрудники», только admin).
        </p>
      </CardContent>
    </Card>
  );
}
