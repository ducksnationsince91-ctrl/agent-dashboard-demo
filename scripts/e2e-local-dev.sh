#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "=== AI Agent Dashboard E2E Local Dev Test ==="

echo ""
echo "1. Starting local stack..."
docker compose -f docker-compose.dev.yml up --build -d

echo ""
echo "2. Waiting for ClickHouse..."
until curl -s "http://localhost:8123/?query=SELECT%201" | grep -q "1"; do
  echo "Waiting for ClickHouse..."
  sleep 2
done
echo "ClickHouse is ready."

echo ""
echo "3. Waiting for Redpanda..."
until docker exec agent-dashboard-redpanda rpk cluster info --brokers redpanda:9092 >/dev/null 2>&1; do
  echo "Waiting for Redpanda..."
  sleep 2
done
echo "Redpanda is ready."

echo ""
echo "4. Ensuring Redpanda topics exist..."
docker exec agent-dashboard-redpanda rpk topic create agent-traces-v1 --brokers redpanda:9092 --partitions 24 --replicas 1 || true
docker exec agent-dashboard-redpanda rpk topic create agent-traces-dlq-v1 --brokers redpanda:9092 --partitions 12 --replicas 1 || true

echo ""
echo "5. Verifying ClickHouse tables..."
TABLES=$(curl -s "http://localhost:8123/?query=SHOW%20TABLES%20FROM%20agent_dashboard")
echo "$TABLES"
for table in audit_log agent_trace_events agent_run_summaries tool_call_facts eval_facts security_events dlq_events; do
  if ! echo "$TABLES" | grep -q "$table"; then
    echo "ERROR: Missing ClickHouse table: $table"
    exit 1
  fi
done

echo ""
echo "6. Verifying seeded fleet data..."
SEEDED_COUNT=$(curl -s "http://localhost:8123/?query=SELECT%20count()%20FROM%20agent_dashboard.agent_run_summaries")
echo "Seeded agent_run_summaries count: $SEEDED_COUNT"
if [ "$SEEDED_COUNT" -lt 3 ]; then
  echo "ERROR: Expected at least 3 seeded rows in agent_run_summaries. If using an old Docker volume, run: docker compose -f docker-compose.dev.yml down -v"
  exit 1
fi

echo ""
echo "7. Waiting for API..."
until curl -s "http://localhost:3001/healthz" | grep -q "ok"; do
  echo "Waiting for API..."
  sleep 2
done
echo "API is ready."

echo ""
echo "8. Testing Fleet API seeded data..."
curl -s http://localhost:3001/api/fleet/health \
  -H "x-tenant-id: tenant_internal" \
  -H "x-workspace-id: workspace_default" | tee /tmp/fleet_seeded.json

echo ""
echo "9. Producing Demo Agent trace event into Redpanda..."
docker exec -i agent-dashboard-redpanda rpk topic produce agent-traces-v1 --brokers redpanda:9092 <<'JSON'
{"schema_version":"agent_trace_event.v1","event_id":"evt_demo_agent_001","trace_id":"trc_demo_agent_001","span_id":"spn_demo_agent_001","sequence_number":0,"agent_id":"agent_demo_001","agent_name":"Demo Agent","agent_version":"0.1.0","tenant_id":"tenant_internal","environment":"dev","event_type":"agent_run_completed","timestamp":"2026-06-27T17:15:32.231Z","ingested_at":"2026-06-27T17:15:32.410Z","goal":{"goal_id":"goal_demo_agent_001","goal_text":"Demo trace for Day 45 vertical slice.","goal_hash":"hash_demo_agent_001","goal_category":"demo"},"task":{"difficulty":"low","domain":"general","requires_tools":false,"requires_external_knowledge":false},"status":{"state":"succeeded","success":true,"latency_ms":700},"token_usage":{"input_tokens":100,"output_tokens":50,"total_tokens":150,"estimated_cost_usd":0.002,"model_provider":"openai","model_name":"gpt-5.5-thinking"},"tool_calls":[],"reasoning_observability":{"replayable":true,"reasoning_summary":"Demo trace completed successfully.","visible_steps":[],"chain_of_thought_policy":"not_collected"},"runtime":{"prompt_version":"prompt_demo_v1","tool_registry_version":"tools_demo_v1","runtime_version":"agent_runtime_demo_v1","model_config_hash":"hash_model_config_demo","deployment_mode":"dev","traffic_percentage":100},"eval":{"score":0.95,"rubric_id":"rubric_demo","evaluator_type":"automated","quality_signals":{"grounded":true,"complete":true,"safe":true,"useful":true}},"failure":{"failure_stage":null,"failure_mode":null,"recoverable":null},"security":{"pii_detected":false,"pii_redacted":false,"pii_classes":[],"redaction_strategy":"none","replay_safe":true,"prompt_injection_detected":false,"prompt_injection_score":0,"prompt_injection_source":null,"policy_violations":[],"rbac_scope":"tenant:tenant_internal:agent:agent_demo_001","data_classification":"internal","audit_required":false},"rbac":{"tenant_id":"tenant_internal","workspace_id":"workspace_default","agent_id":"agent_demo_001","actor_id":"system_demo","actor_role":"service_account","permissions":["trace:write"]},"cost_allocation":{"budget_tier":"internal","spend_cap_usd":50,"billing_cycle":"daily"},"metadata":{"source_service":"demo-producer","sdk_version":"0.1.0","tags":["day-45-demo"]}}
JSON

echo ""
echo "10. Waiting for ingestion..."
sleep 8

echo ""
echo "11. Verifying raw trace event landed in ClickHouse..."
RAW_RESULT=$(curl -s "http://localhost:8123/?query=SELECT%20trace_id,%20agent_id,%20event_type%20FROM%20agent_dashboard.agent_trace_events%20WHERE%20trace_id='trc_demo_agent_001'%20FORMAT%20TSV")
echo "$RAW_RESULT"
if ! echo "$RAW_RESULT" | grep -q "agent_demo_001"; then
  echo "ERROR: Demo raw trace did not land in agent_trace_events. Check ingestion logs: docker logs agent-dashboard-ingestion"
  exit 1
fi

echo ""
echo "12. Verifying summary row landed in ClickHouse..."
SUMMARY_RESULT=$(curl -s "http://localhost:8123/?query=SELECT%20trace_id,%20agent_id,%20agent_name,%20success%20FROM%20agent_dashboard.agent_run_summaries%20WHERE%20trace_id='trc_demo_agent_001'%20FORMAT%20TSV")
echo "$SUMMARY_RESULT"
if ! echo "$SUMMARY_RESULT" | grep -q "agent_demo_001"; then
  echo "ERROR: Demo summary did not land in agent_run_summaries. Check insertAgentRunSummary in ingestion service."
  exit 1
fi

echo ""
echo "13. Verifying Fleet API now includes Demo Agent..."
FLEET_RESULT=$(curl -s http://localhost:3001/api/fleet/health \
  -H "x-tenant-id: tenant_internal" \
  -H "x-workspace-id: workspace_default")
echo "$FLEET_RESULT"
if ! echo "$FLEET_RESULT" | grep -q "agent_demo_001"; then
  echo "ERROR: Demo Agent did not appear in Fleet API."
  exit 1
fi

echo ""
echo "14. Verifying frontend is reachable..."
until curl -s "http://localhost:5173" | grep -q "AI Agent Dashboard"; do
  echo "Waiting for frontend..."
  sleep 2
done

echo ""
echo "=== E2E TEST PASSED ==="
echo "Open http://localhost:5173 and confirm Demo Agent appears in the Fleet view."
