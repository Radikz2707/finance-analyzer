/**
 * Собрать markdown-шаблон отчёта о ребалансировке портфеля.
 *
 * Формирует итоговый текст отчёта: дата анализа, рыночная стоимость
 * ценных бумаг, свободные средства, текущий сплит по классам активов
 * и перечень защитных лимитов/дефицитов по инструментам.
 *
 * @param date               Дата анализа (строка, уже отформатированная).
 * @param cleanSecurities    Бумаги по чистой цене, руб.
 * @param accruedInterest    НКД, руб.
 * @param dirtySecurities    Бумаги по грязной цене (чистая + НКД), руб.
 * @param cash               Свободные средства, руб.
 * @param totalCapital       Полный капитал (грязная оценка + кэш), руб.
 * @param stocks             Доля акций в сплите, %.
 * @param bonds              Доля облигаций в сплите, %.
 * @param assetsList         Markdown-список анализа лимитов/дефицитов по инструментам.
 * @param buildId            Идентификатор сборки (опционально).
 * @returns Полный markdown-текст отчёта.
 */
export function getMarkdownTemplate(
  date: string,
  cleanSecurities: string,
  accruedInterest: string,
  dirtySecurities: string,
  cash: string,
  totalCapital: string,
  stocks: number,
  bonds: number,
  assetsList: string,
  buildId?: string,
): string {
  return (
    '# 📊 ОТЧЕТ ПО РЕБАЛАНСИРОВКЕ ПОРТФЕЛЯ\n\n' +
    '**Дата анализа:** ' +
    date +
    '\n' +
    '**Бумаги (чистая цена):** ' +
    cleanSecurities +
    ' руб.\n' +
    '**НКД (ожидаемые поступления, не денежный поток):** ' +
    accruedInterest +
    ' руб.\n' +
    '**Бумаги (грязная оценка = чистая + НКД):** ' +
    dirtySecurities +
    ' руб.\n' +
    '**Кэш:** ' +
    cash +
    ' руб.\n' +
    '**Полный капитал:** ' +
    totalCapital +
    ' руб.\n' +
    (buildId ? '**Сборка:** build: ' + buildId + '\n' : '') +
    '\n' +
    '## 📈 Текущий сплит классов активов\n' +
    '* Акции: ' +
    stocks +
    '%\n' +
    '* Облигации: ' +
    bonds +
    '%\n\n' +
    '## 🔍 Анализ защитных лимитов и дефицитов по инструментам:\n' +
    assetsList
  );
}
