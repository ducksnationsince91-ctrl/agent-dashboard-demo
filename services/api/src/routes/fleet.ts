import { Router } from "express";
import { createClient } from "@clickhouse/client";
import type { FleetAgentHealthDTO } from "../fleet.dto.js";

export const fleetRouter = Router();

const clickhouse = createClient({
  url: process.env.CLICKHOUSE_URL ?? "http://localhost:8123",
  username: process.env.CLICKHOUSE_USER ?? "default",
  password: process.env.CLICKHOUSE_PASSWORD ?? ""
});

function requireTenantContext(req: any) {
  // DEV ONLY: In production, tenant/workspace must come from verified JWT claims.
  const tenantId = req.headers["x-tenant-id"];
  const workspaceId = req.headers["x-workspace-id"];
  if (!tenantId || typeof tenantId !== "string") throw new Error("Missing x-tenant-id");
  if (!workspaceId || typeof workspaceId !== "string") throw new Error("Missing x-workspace-id");
  return { tenantId, workspaceId };
}

function normalizeDeploymentMode(value: string): FleetAgentHealthDTO["deploymentMode"] {
  const allowed = new Set(["local", "dev", "staging", "shadow", "canary", "prod"]);
  return allowed.has(value) ? (value as FleetAgentHealthDTO["deploymentMode"]) : "dev";
}

function deriveHealthState(params: {
  lastSeenAt: string | null;
  failureRate: number;
  avgEvalScore: number | null;
  promptInjectionCount: number;
  piiDetectedCount: number;
}): FleetAgentHealthDTO["healthState"] {
  if (!params.lastSeenAt) return "offline";
  const ageMs = Date.now() - new Date(params.lastSeenAt).getTime();
  if (ageMs > 10 * 60 * 1000) return "offline";
  if (params.failureRate >= 0.2 || params.promptInjectionCount > 0 || params.piiDetectedCount > 3) return "critical";
  if (params.failureRate >= 0.05 || (params.avgEvalScore !== null && params.avgEvalScore < 0.75)) return "watch";
  return "healthy";
}

fleetRouter.get("/health", async (req, res) => {
  try {
    const { tenantId, workspaceId } = requireTenantContext(req);
    const result = await clickhouse.query({
      query: `
        SELECT
          tenant_id, workspace_id, agent_id,
          anyLast(agent_name) AS agent_name,
          anyLast(agent_version) AS agent_version,
          anyLast(deployment_mode) AS deployment_mode,
          anyLast(traffic_percentage) AS traffic_percentage,
          count() AS total_runs,
          countIf(success = 0) AS failed_runs,
          if(total_runs = 0, 0, countIf(success = 1) / total_runs) AS success_rate,
          if(total_runs = 0, 0, countIf(success = 0) / total_runs) AS failure_rate,
          avg(duration_ms) AS avg_latency_ms,
          avg(eval_score) AS avg_eval_score,
          sum(total_tokens) AS total_tokens,
          sum(estimated_cost_usd) AS estimated_cost_usd,
          if(countIf(success = 1) = 0, NULL, sum(estimated_cost_usd) / countIf(success = 1)) AS cost_per_successful_run_usd,
          countIf(replay_safe = 0) AS replay_blocked_count,
          countIf(pii_detected = 1) AS pii_detected_count,
          countIf(prompt_injection_detected = 1) AS prompt_injection_count,
          max(completed_at) AS last_seen_at
        FROM agent_dashboard.agent_run_summaries
        WHERE tenant_id = {tenant_id:String}
          AND workspace_id = {workspace_id:String}
          AND completed_at >= now() - INTERVAL 15 MINUTE
        GROUP BY tenant_id, workspace_id, agent_id
        ORDER BY failure_rate DESC, avg_eval_score ASC, estimated_cost_usd DESC
      `,
      query_params: { tenant_id: tenantId, workspace_id: workspaceId },
      format: "JSONEachRow"
    });

    const rows = await result.json<any[]>();
    const dto: FleetAgentHealthDTO[] = rows.map((row) => {
      const failureRate = Number(row.failure_rate ?? 0);
      const avgEvalScore = row.avg_eval_score == null ? null : Number(row.avg_eval_score);
      const promptInjectionCount = Number(row.prompt_injection_count ?? 0);
      const piiDetectedCount = Number(row.pii_detected_count ?? 0);
      const lastSeenAt = row.last_seen_at ?? null;
      return {
        agentId: row.agent_id,
        agentName: row.agent_name,
        agentVersion: row.agent_version ?? null,
        tenantId: row.tenant_id,
        workspaceId: row.workspace_id,
        healthState: deriveHealthState({ lastSeenAt, failureRate, avgEvalScore, promptInjectionCount, piiDetectedCount }),
        deploymentMode: normalizeDeploymentMode(row.deployment_mode),
        trafficPercentage: Number(row.traffic_percentage ?? 0),
        successRate: Number(row.success_rate ?? 0),
        failureRate,
        avgLatencyMs: Number(row.avg_latency_ms ?? 0),
        avgEvalScore,
        totalRuns: Number(row.total_runs ?? 0),
        failedRuns: Number(row.failed_runs ?? 0),
        totalTokens: Number(row.total_tokens ?? 0),
        estimatedCostUsd: Number(row.estimated_cost_usd ?? 0),
        costPerSuccessfulRunUsd: row.cost_per_successful_run_usd == null ? null : Number(row.cost_per_successful_run_usd),
        replayBlockedCount: Number(row.replay_blocked_count ?? 0),
        piiDetectedCount,
        promptInjectionCount,
        lastSeenAt: lastSeenAt ?? new Date(0).toISOString()
      };
    });
    res.json(dto);
  } catch (error: any) {
    res.status(400).json({ error: "fleet_health_query_failed", message: error.message });
  }
});
