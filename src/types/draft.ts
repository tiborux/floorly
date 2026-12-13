// A plan JSON as the live editor handles it: only the walls are required, everything else is whatever the plan has so far.
import type { RawPlan } from './plan';

export type PlanDraft = Pick<RawPlan, 'walls'> & Partial<Omit<RawPlan, 'walls'>>;
