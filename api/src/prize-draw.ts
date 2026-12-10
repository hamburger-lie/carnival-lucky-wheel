export type PrizeRow = { id: number; remaining: number; name?: string };
export type RateRow = { prize_id: number; basis_points: number };

const SCALE = 1_000_000;

export function prizeRate(rates: RateRow[], prizeId: number) {
  return rates.find((r) => r.prize_id === prizeId)?.basis_points || 0;
}

/**
 * 资格池：权重管机会、库存管份数。库存不乘进权重。
 * 售罄奖退出盘面，其配置权重仍留在「奖品带」里，按剩余奖的相对权重分给还在的奖。
 * 「谢谢参与」= 100% − 全部奖品配置权重之和，不因售罄变大。
 */
export function pickQualificationPrize(
  prizes: PrizeRow[],
  rates: RateRow[],
  random: (maxExclusive: number) => number,
): PrizeRow | undefined {
  const live = prizes.filter((p) => p.remaining > 0);
  if (!live.length) return undefined;
  const poolPoints = prizes.reduce(
    (sum, p) => sum + prizeRate(rates, p.id),
    0,
  );
  if (poolPoints <= 0) return undefined;
  if (random(SCALE) >= poolPoints) return undefined;
  const weighted = live.map((p) => ({ p, w: prizeRate(rates, p.id) }));
  const liveTotal = weighted.reduce((sum, item) => sum + item.w, 0);
  if (liveTotal <= 0) return live[random(live.length)];
  let ticket = random(liveTotal);
  for (const item of weighted) {
    if (item.w <= 0) continue;
    ticket -= item.w;
    if (ticket < 0) return item.p;
  }
  return weighted.at(-1)?.p;
}
