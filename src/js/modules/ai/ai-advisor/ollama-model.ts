/**
 * Единая точка управления именем локальной модели Ollama.
 *
 * Модель задаётся ОДИН раз в .env (OLLAMA_MODEL) и используется во всех
 * местах кода:
 *   - ai-config.ts        → AI_MODELS[ollama].modelName (основной AI-конвейер);
 *   - review-agent.ts     → модель ревизоров (conservative/aggressive/risk);
 *   - ollama-client.ts    → дефолт модели Director;
 *   - browser-director.ts → модель Director (RAG + чат).
 *
 * Чтобы сменить модель — достаточно изменить OLLAMA_MODEL в .env
 * (или переопределить при запуске: set OLLAMA_MODEL=... && npm run pipeline).
 *
 * 💡 ТЕКУЩАЯ КОНФИГУРАЦИЯ (32 ГБ RAM, RTX 4050 6GB):
 *   - Модель: qwen3.6:35b-a3b (квантованная, ~22 ГБ)
 *   - num_ctx: 16384 (ai-config.ts) + num_predict: 4096 (ollama-stream.ts) → ~17k токенов
 *   - temperature: 0.2 (детерминированный анализ)
 *   - Streaming: включён — ответ приходит частями в реальном времени
 *   - 32768 контекста приводит к OOM (std::bad_alloc) на 32 ГБ RAM — не использовать.
 *
 * ⚠️ qwen3.6:35b-a3b (20 ГБ) НЕ помещается в свободную RAM (~19.4 ГБ)
 *   на Windows+CUDA (mmap disabled). Для 35B нужен Q3_K_M квантование
 *   или ≥48 ГБ RAM.
 *
 * 💡 ПОЧЕМУ qwen3.5:9b?
 *   - Влезает в 6 ГБ VRAM + ~4 ГБ RAM
 *   - Достаточно для финансового анализа и Markdown-ответов
 *   - Быстрее 35B при сопоставимом качестве для структурированных промптов
 *   - Контекст 16384 токенов — хватает на промпт ~12k + ответ 4k
 *
 * Модуль намеренно НЕ имеет зависимостей (без axios, без Node-модулей),
 * чтобы безопасно импортироваться и в Node-код, и в браузерный бандл
 * (browser-director работает в браузере, где process.env уже подставляется
 * сборщиком — как и в ollama-client.ts).
 */
export const OLLAMA_MODEL_NAME: string =
  process.env.OLLAMA_MODEL || 'qwen3.6:35b-a3b';
