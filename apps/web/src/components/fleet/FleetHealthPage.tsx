import { useEffect, useMemo, useState } from "react";
import type { FleetAgentHealthDTO } from "../../contracts/dashboard.dto";
import { fetchFleetHealth } from "../../lib/api";
import { HealthBadge } from "../ui/HealthBadge";

function formatPercent(value: number) {
  return `${(value * 100).toFixed(1)}%`;
}

export function FleetHealthPage() {
  const [agents, setAgents] = useState<FleetAgentHealthDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadFleetHealth() {
    try {
      setError(null);
      const data = await fetchFleetHealth();
      setAgents(data);
    } catch (err: any) {
      setError(err.message ?? "Failed to load fleet health");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadFleetHealth();
    const interval = window.setInterval(loadFleetHealth, 5000);
    return () => window.clearInterval(interval);
  }, []);

  const metrics = useMemo(() => {
    const activeAgents = agents.length;
    const failures = agents.reduce((sum, agent) => sum + agent.failedRuns, 0);
    const avgEval = agents.length === 0 ? 0 : agents.reduce((sum, agent) => sum + (agent.avgEvalScore ?? 0), 0) / agents.length;
    const totalCost = agents.reduce((sum, agent) => sum + agent.estimatedCostUsd, 0);
    const healthy = agents.filter((a) => a.healthState === "healthy").length;
    const fleetHealth = agents.length === 0 ? 0 : Math.round((healthy / agents.length) * 100);
    return { activeAgents, failures, avgEval, totalCost, fleetHealth };
  }, [agents]);

  return (
    <main className="page">
      <header className="header">
        <div>
          <p className="eyebrow">AI Agent Dashboard</p>
          <h1>Fleet Health</h1>
        </div>
        <div className="live-pill">Live ● Refresh 5s</div>
      </header>

      {error && <div className="error-box">{error}</div>}

      <section className="metric-grid">
        <Metric title="Fleet Health" value={loading ? "..." : `${metrics.fleetHealth}%`} />
        <Metric title="Active Agents" value={String(metrics.activeAgents)} />
        <Metric title="Failures" value={String(metrics.failures)} />
        <Metric title="Avg Eval" value={metrics.avgEval.toFixed(2)} />
        <Metric title="Cost Today" value={`$${metrics.totalCost.toFixed(2)}`} />
      </section>

      <section className="table-card">
        <div className="table-title"><h2>Agent Fleet</h2></div>
        {loading ? (
          <div className="loading">Loading fleet health...</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Agent</th><th>Health</th><th>Success</th><th>Latency</th><th>Cost</th><th>Eval</th><th>Security</th>
              </tr>
            </thead>
            <tbody>
              {agents.map((agent) => (
                <tr key={agent.agentId}>
                  <td>
                    <div className="agent-name">{agent.agentName}</div>
                    <div className="agent-meta">{agent.agentId} · {agent.deploymentMode} / {agent.trafficPercentage}%</div>
                  </td>
                  <td><HealthBadge state={agent.healthState} /></td>
                  <td>{formatPercent(agent.successRate)}</td>
                  <td>{Math.round(agent.avgLatencyMs)}ms</td>
                  <td>${agent.estimatedCostUsd.toFixed(3)}</td>
                  <td>{agent.avgEvalScore?.toFixed(2) ?? "—"}</td>
                  <td>
                    <div className="security-pills">
                      {agent.piiDetectedCount > 0 && <SecurityPill label="PII" />}
                      {agent.promptInjectionCount > 0 && <SecurityPill label="Injection" />}
                      {agent.replayBlockedCount > 0 && <SecurityPill label="Replay Locked" />}
                      {agent.piiDetectedCount === 0 && agent.promptInjectionCount === 0 && agent.replayBlockedCount === 0 && <span className="clear">Clear</span>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </main>
  );
}

function Metric(props: { title: string; value: string }) {
  return <div className="metric"><div className="metric-title">{props.title}</div><div className="metric-value">{props.value}</div></div>;
}

function SecurityPill(props: { label: string }) {
  return <span className="security-pill">{props.label}</span>;
}
