import type { CrmConnector, Provider } from "./contract";
import { FollowUpBossConnector } from "./follow-up-boss";

export function buildConnector(provider: Provider, secret: string): CrmConnector {
  switch (provider) {
    case "follow_up_boss":
      return new FollowUpBossConnector(secret, { baseUrl: process.env.FUB_BASE_URL });
    default:
      throw new Error(`${provider} is not available yet`);
  }
}
