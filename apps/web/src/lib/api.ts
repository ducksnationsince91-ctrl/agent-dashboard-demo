import type { FleetAgentHealthDTO } from "../contracts/dashboard.dto";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3001";

export async function fetchFleetHealth(): Promise<FleetAgentHealthDTO[]> {
  const response = await fetch(`${API_BASE_URL}/api/fleet/health`, {
    headers: {
      "x-tenant-id": "tenant_internal",
      "x-workspace-id": "workspace_default"
    }
  });
  if (!response.ok) throw new Error(`Fleet health request failed: ${response.status}`);
  return response.json();
}
