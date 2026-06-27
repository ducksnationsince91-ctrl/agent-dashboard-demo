import type { HealthState } from "../../contracts/dashboard.dto";

type HealthBadgeProps = { state: HealthState };

const styles: Record<HealthState, string> = {
  healthy: "badge badge-healthy",
  watch: "badge badge-watch",
  critical: "badge badge-critical",
  offline: "badge badge-offline"
};

const labels: Record<HealthState, string> = {
  healthy: "Healthy",
  watch: "Watch",
  critical: "Critical",
  offline: "Offline"
};

export function HealthBadge({ state }: HealthBadgeProps) {
  return (
    <span className={styles[state]} aria-label={`Agent health: ${labels[state]}`}>
      <span className="badge-dot" />
      {labels[state]}
    </span>
  );
}
