// Issue #29: editable carer display names. Stored schedules keep the fixed keys;
// only the names shown in the app change.
export type CarerKey = 'Youn' | 'Lach' | 'Childcare' | 'Shared' | 'Unassigned';
export type CarerNames = Partial<Record<Exclude<CarerKey, 'Unassigned'>, string>>;

/** Carers whose name can be edited, in display order. */
export const editableCarers = ['Youn', 'Lach', 'Childcare', 'Shared'] as const;
export const defaultCarerNames: Record<Exclude<CarerKey, 'Unassigned'>, string> = {
  Youn: 'Yeon',
  Lach: 'Lach',
  Childcare: 'Sage',
  Shared: '',
};
export const MAX_CARER_NAME = 30;

/** Keep only known keys with a non-empty trimmed name (max 30 chars). Anything else falls back to the default. */
export function normalizeCarerNames(raw: unknown): CarerNames {
  const out: CarerNames = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const key of editableCarers) {
    const v = (raw as Record<string, unknown>)[key];
    if (typeof v !== 'string') continue;
    const name = v.trim().slice(0, MAX_CARER_NAME);
    if (name) out[key] = name;
  }
  return out;
}

/** Short name, e.g. "Yeon", "Sage". Shared defaults to "<Youn> & <Lach>". */
export function carerName(carer: CarerKey, names: CarerNames = {}): string {
  if (carer === 'Unassigned') return 'Unassigned';
  const own = names[carer]?.trim();
  if (own) return own;
  if (carer === 'Shared') return `${carerName('Youn', names)} & ${carerName('Lach', names)}`;
  return defaultCarerNames[carer];
}

/** Daily label, e.g. "Tanji with Yeon", "Tanji at Sage". */
export function carerLabel(carer: CarerKey, names: CarerNames = {}): string {
  if (carer === 'Unassigned') return 'Tanji · Unassigned';
  return `Tanji ${carer === 'Childcare' ? 'at' : 'with'} ${carerName(carer, names)}`;
}
