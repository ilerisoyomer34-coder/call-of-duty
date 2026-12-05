// Operatör kimlikleri (src/data/operators.json): çevrim içi el sıkışmada oyuncunun seçtiği operatör gelir, sunucu
// yalnız bilinen kimliği kabul eder (bilinmeyen → '': ötekiler varsayılan dost/düşman üniformasını görür).
// Saf modül (shared/ kuralı): DOM, THREE, saat ve rastgelelik yok.
import OPS from '../../src/data/operators.json' with { type: 'json' };

export const OPERATOR_IDS = OPS.operators.map((o) => o.id);
const KNOWN = new Set(OPERATOR_IDS);

export function validOperator(id) {
  return typeof id === 'string' && KNOWN.has(id) ? id : '';
}
