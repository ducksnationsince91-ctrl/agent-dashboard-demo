export type HealthState = "healthy" | "watch" | "critical" | "offline";

export type FleetAgentHealthDTO = {
  agentId: string;
  agentName: string;
  agentVersion?: string | null;
  tenantId: string;
  workspaceId: string;
  healthState: HealthState;
  deploymentMode: "local" | "dev" | "staging" | "shadow" | "canary" | "prod";
  trafficPercentage: number;
  successRate: number;
  failureRate: number;
  avgLatencyMs: number;
  avgEvalScore: number | null;
  totalRuns: number;
  failedRuns: number;
  totalTokens: number;
  estimatedCostUsd: number;
  costPerSuccessfulRunUsd: number | null;
  replayBlockedCount: number;
  piiDetectedCount: number;
  promptInjectionCount: number;
  lastSeenAt: string;
};
