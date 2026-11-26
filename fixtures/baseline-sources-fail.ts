import type { AssetAnalysis } from '../src/js/modules/portfolio/portfolio-math/portfolio-math.js';
import { baselineFull } from './baseline-full.js';

export function injectSourcesFail(assets: AssetAnalysis[]): AssetAnalysis[] {
  return assets.map((a) => {
    const copy = { ...a };
    if (copy.assetType === 'BOND') {
      copy.couponRub = undefined;
      copy.nkdRub = null as unknown as number;
    }
    return copy;
  });
}

export function getBaselineSourcesFail(): AssetAnalysis[] {
  return injectSourcesFail(baselineFull);
}

export { baselineFullTurnovers as baselineSourcesFailTurnovers } from './baseline-full.js';