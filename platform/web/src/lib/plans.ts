// Plans and credits. One credit pays for one task the AI runs for the agent.
// The credit count is a starting point and is easy to change here.
export const PLANS = {
  beta_solo: { label: "Beta, solo agent", priceUsd: 59, creditsPerMonth: 60 },
} as const;

export type PlanKey = keyof typeof PLANS;

export function planFor(key: string) {
  return PLANS[(key in PLANS ? key : "beta_solo") as PlanKey];
}
