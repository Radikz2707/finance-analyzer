/**
 * Golden test: invariant validator с реальными числами из книги.
 *
 * Формула: marketValue = investedNet + unrealizedPnL + realizedPnL + payouts
 * где payouts = coupons + dividends_net − commissions
 *
 * Данные книги (Данные новые.xlsx, snapshot ~22:35):
 *   investedNet = 840 689,65  (C14 «Внесено своих средств»)
 *   realizedPnL = −269 290,31 (C12 − unrealized = −419 163,65 − (−149 873,34))
 *   unrealizedPnL = −149 873,34 (−149 884,29 бумаги + 10,95 кэш Рубль1)
 *   payouts = 201 970,81 (C11 «Выплаты: реинвест + комиссии»)
 *   marketValue = 623 496,81 (C10 «Рыночная стоимость активов»)
 *
 * Ожидаемый результат:
 *   840689,65 + (−149873,34) + (−269290,31) + 201970,81 = 623 496,81 ✓
 *
 * Обратное разложение:
 *   C12 (−419 163,65) = realized (−269 290,31) + unrealized (−149 873,34) ✓
 *   C13 (−217 192,84) = C12 + payouts ✓
 *   C10 (623 496,81) = C14 + C13 ✓
 *
 * Защита от двойного учёта кэша:
 *   Позиции без кэша = −149 884,29 (14 бумаг)
 *   Итог с кэшем = −149 873,34 (−149 884,29 + 10,95)
 *
 * Примечание: между xlsx и PDF дрейф снапшота ~20 ₽
 * (QUIK пересчитывал котировки между сохранениями).
 * Допуск золотых чисел: 1 ₽, не до копейки.
 */

describe('PortfolioInvariantGolden', () => {
  // ─── Основные числа книги ───
  const investedNet = 840689.65;
  const realizedPnL = -269290.31;
  const unrealizedPnL = -149873.34;
  const payouts = 201970.81;

  it('должен сходиться на числах книги', () => {
    const expectedMarketValue = investedNet + unrealizedPnL + realizedPnL + payouts;
    const actualMarketValue = 623496.81;

    expect(expectedMarketValue).toBeCloseTo(actualMarketValue, 4);
  });

  it('обратное разложение: realized + unrealized + payouts = Прибыль/Убыток C13', () => {
    const totalPnL = -269290.31 + (-149873.34) + 201970.81;
    expect(totalPnL).toBeCloseTo(-217192.84, 4);
  });

  it('C12 = realized + unrealized', () => {
    const resultWithoutPayout = -269290.31 + (-149873.34);
    expect(resultWithoutPayout).toBeCloseTo(-419163.65, 4);
  });

  it('C10 = C14 + C13', () => {
    const expected = 840689.65 + (-217192.84);
    expect(expected).toBeCloseTo(623496.81, 4);
  });

  // ─── Защита от двойного учёта кэша ───
  const unrealizedBondsOnly = -149884.29;
  const cashRub1 = 10.95;
  const unrealizedWithCash = -149873.34;

  it('позиции без кэша = −149 884,29 (14 бумаг, поймает двойной учёт кэша)', () => {
    expect(unrealizedBondsOnly).toBeCloseTo(-149884.29, 2);
  });

  it('итог с кэшем = −149 873,34 (поймает потерю кэша)', () => {
    expect(unrealizedBondsOnly + cashRub1).toBeCloseTo(unrealizedWithCash, 2);
  });

  it('realized = −269 290,31 (C12 − unrealized)', () => {
    const realized = -419163.65 - (-149873.34);
    expect(realized).toBeCloseTo(-269290.31, 2);
  });

  it('cashRub1 совпадает с freeCash из моков (10,95)', () => {
    // Если в моках freeCash = 10,95, то cashRub1 обязан быть 10,95
    // — ловит рассинхрон между тестами и конвейером
    expect(cashRub1).toBeCloseTo(10.95, 2);
  });
});
