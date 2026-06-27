import { Router } from 'express';
import { createClient } from '@clickhouse/client';
import type { FleetAgentHealthDTO } from '../contracts/fleet.dto';

export const fleetRouter = Router();

const clickhouse = createClient({
  url: process.env.CLICKHOUSE_URL ?? "http://localhost:8123",
  username: process.env.CLICKHOUSE_USER ?? "default",
  password: process.env.CLICKHOUSE_PASSWORD ?? ""
});

// ============================================================
// IMPORTANT: This interface defines the shape of data coming
// from ClickHouse. The property names MUST match the SQL
// column aliases (AS clauses) in the query below.
// ============================================================
interface ClickHouseFleetRow {
  tenant_id: string;
  workspace_id: string;
  agent_id: string;
  agent_name: string;
  agent_version: string | null;
  deployment_mode: string;
  traffic_percentage: number;
  total_runs: number;
  failed_runs: number;
  success_rate: number;
  failure_rate: number;
  avg_latency_ms: number;
  avg_eval_score: number | null;
  total_tokens: number;
  estimated_cost_usd: number;
  cost_per_successful_run_usd: number | null;
  replay_blocked_count: number;
  pii_detected_count: number;
  prompt_injection_count: number;
  last_seen_at: string | null;
}

// DEV ONLY: In production, tenant_id and workspace_id must come from verified auth claims,
// not caller-controlled headers.
function requireTenantContext(req: any) {
  const tenantId = req.headers["x-tenant-id"];
  const workspaceId = req.headers["x-workspace-id"];

  if (!tenantId || typeof tenantId !== "string") {
    throw new Error("Missing x-tenant-id");
  }

  if (!workspaceId || typeof workspaceId !== "string") {
    throw new Error("Missing x-workspace-id");
  }

  return { tenantId, workspaceId };
}

function normalizeDeploymentMode(value: string): FleetAgentHealthDTO["deploymentMode"] {
  const allowed = new Set(["local", "dev", "staging", "shadow", "canary", "prod"]);
  if (allowed.has(value)) {
    return value as FleetAgentHealthDTO["deploymentMode"];
  }
  return "dev";
}

function deriveHealthState(params: {
  lastSeenAt: string | null;
  failureRate: number;
  avgEvalScore: number | null;
  promptInjectionCount: number;
  piiDetectedCount: number;
}): FleetAgentHealthDTO["healthState"] {
  if (!params.lastSeenAt) return "offline";

  const lastSeenMs = new Date(params.lastSeenAt).getTime();
  const ageMs = Date.now() - lastSeenMs;

  if (ageMs > 10 * 60 * 1000) return "offline";

  if (
    params.failureRate >= 0.2 ||
    params.promptInjectionCount > 0 ||
    params.piiDetectedCount > 3
  ) {
    return "critical";
  }

  if (
    params.failureRate >= 0.05 ||
    (params.avgEvalScore !== null && params.avgEvalScore < 0.75)
  ) {
    return "watch";
  }

  return "healthy";
}

fleetRouter.get("/health", async (req, res) => {
  try {
    const { tenantId, workspaceId } = requireTenantContext(req);

    const query = `
      SELECT
          tenant_id,
          workspace_id,
          agent_id,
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

          if(
            countIf(success = 1) = 0,
            NULL,
            sum(estimated_cost_usd) / countIf(success = 1)
          ) AS cost_per_successful_run_usd,

          countIf(replay_safe = 0) AS replay_blocked_count,
          countIf(pii_detected = 1) AS pii_detected_count,
          countIf(prompt_injection_detected = 1) AS prompt_injection_count,

          max(completed_at) AS last_seen_at

      FROM agent_dashboard.agent_run_summaries

      WHERE
          tenant_id = {tenant_id:String}
          AND workspace_id = {workspace_id:String}
          AND completed_at >= now() - INTERVAL 5 MINUTE

      GROUP BY
          tenant_id,
          workspace_id,
          agent_id

      ORDER BY
          failure_rate DESC,
          avg_eval_score ASC,
          estimated_cost_usd DESC
    `;

    const result = await clickhouse.query({
      query,
      query_params: {
        tenant_id: tenantId,
        workspace_id: workspaceId
      },
      format: "JSONEachRow"
    });

    // FIX: Type the rows with ClickHouseFleetRow
    const rows = await result.json<ClickHouseFleetRow[]>();

    const dto: FleetAgentHealthDTO[] = rows.map((row: ClickHouseFleetRow) => {
      const failureRate = Number(row.failure_rate ?? 0);
      const avgEvalScore = row.avg_eval_score !== null && row.avg_eval_score !== undefined
        ? Number(row.avg_eval_score)
        : null;
      const promptInjectionCount = Number(row.prompt_injection_count ?? 0);
      const piiDetectedCount = Number(row.pii_detected_count ?? 0);
      const lastSeenAt = row.last_seen_at ?? null;
      const stableLastSeenAt = lastSeenAt ?? new Date(0).toISOString();

      return {
        agentId: row.agent_id,
        agentName: row.agent_name,
        agentVersion: row.agent_version ?? null,

        tenantId: row.tenant_id,
        workspaceId: row.workspace_id,

        healthState: deriveHealthState({
          lastSeenAt,
          failureRate,
          avgEvalScore,
          promptInjectionCount,
          piiDetectedCount
        }),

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
        costPerSuccessfulRunUsd:
          row.cost_per_successful_run_usd !== null && row.cost_per_successful_run_usd !== undefined
            ? Number(row.cost_per_successful_run_usd)
            : null,

        replayBlockedCount: Number(row.replay_blocked_count ?? 0),
        piiDetectedCount,
        promptInjectionCount,

        lastSeenAt: stableLastSeenAt
      };
    });

    res.json(dto);
  } catch (error: any) {
    console.error("Fleet API error:", error);
    res.status(400).json({
      error: "fleet_health_query_failed",
      message: error.message
    });
  }
});