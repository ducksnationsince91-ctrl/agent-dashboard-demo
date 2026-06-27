import { Kafka } from "kafkajs";
import { createClient } from "@clickhouse/client";
import { z } from "zod";
import crypto from "crypto";

const broker = process.env.REDPANDA_BROKER ?? "localhost:9092";
const kafka = new Kafka({ clientId: "agent-dashboard-ingestor", brokers: [broker] });
const consumer = kafka.consumer({ groupId: "agent-dashboard-clickhouse-writer-v1" });
const admin = kafka.admin();

const clickhouse = createClient({
  url: process.env.CLICKHOUSE_URL ?? "http://localhost:8123",
  username: process.env.CLICKHOUSE_USER ?? "default",
  password: process.env.CLICKHOUSE_PASSWORD ?? ""
});

const AgentTraceEventSchema = z.object({
  schema_version: z.literal("agent_trace_event.v1"),
  event_id: z.string(),
  trace_id: z.string(),
  span_id: z.string(),
  parent_span_id: z.string().nullable().optional(),
  sequence_number: z.number().int().min(0),
  agent_id: z.string(),
  agent_name: z.string(),
  agent_version: z.string().nullable().optional(),
  tenant_id: z.string(),
  environment: z.enum(["local", "dev", "staging", "prod"]),
  event_type: z.string(),
  timestamp: z.string(),
  ingested_at: z.string(),
  goal: z.object({}).passthrough(),
  task: z.object({}).passthrough(),
  status: z.object({}).passthrough(),
  token_usage: z.object({}).passthrough(),
  tool_calls: z.array(z.object({}).passthrough()),
  reasoning_observability: z.object({}).passthrough(),
  runtime: z.object({}).passthrough(),
  eval: z.object({}).passthrough(),
  failure: z.object({}).passthrough(),
  security: z.object({}).passthrough(),
  rbac: z.object({}).passthrough(),
  cost_allocation: z.object({}).passthrough(),
  metadata: z.object({}).passthrough()
}).passthrough();

type AgentTraceEvent = z.infer<typeof AgentTraceEventSchema>;

function hashRaw(value: string) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function stringify(value: unknown) {
  return JSON.stringify(value ?? {});
}

async function waitForClickHouse() {
  for (let i = 0; i < 60; i++) {
    try {
      await clickhouse.ping();
      return;
    } catch {
      console.log("Waiting for ClickHouse...");
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }
  throw new Error("ClickHouse did not become ready");
}

async function ensureTopics() {
  await admin.connect();
  await admin.createTopics({
    waitForLeaders: true,
    topics: [
      { topic: "agent-traces-v1", numPartitions: 24, replicationFactor: 1 },
      { topic: "agent-traces-dlq-v1", numPartitions: 12, replicationFactor: 1 }
    ]
  });
  await admin.disconnect();
}

async function sendToDlq(params: { raw: string; reason: string; details: string; topic: string; partition: number; offset: string }) {
  const row = {
    schema_version: "agent_trace_dlq_event.v1",
    dlq_event_id: crypto.randomUUID(),
    original_topic: params.topic,
    original_partition: params.partition,
    original_offset: Number(params.offset),
    received_at: new Date().toISOString(),
    failure_stage: "schema_validation",
    failure_reason: params.reason,
    failure_details: params.details.slice(0, 8000),
    raw_event_hash: hashRaw(params.raw),
    raw_event_redacted: params.raw.slice(0, 65535),
    tenant_id: null,
    trace_id: null,
    agent_id: null,
    retryable: false,
    retry_count: 0
  };
  await clickhouse.insert({ table: "agent_dashboard.dlq_events", values: [row], format: "JSONEachRow" });
}

function flattenTraceEvent(event: AgentTraceEvent) {
  return {
    schema_version: event.schema_version,
    event_id: event.event_id,
    trace_id: event.trace_id,
    span_id: event.span_id,
    parent_span_id: event.parent_span_id ?? null,
    sequence_number: event.sequence_number,
    tenant_id: event.tenant_id,
    workspace_id: (event.rbac as any)?.workspace_id ?? "workspace_default",
    agent_id: event.agent_id,
    agent_name: event.agent_name,
    agent_version: event.agent_version ?? null,
    environment: event.environment,
    event_type: event.event_type,
    timestamp: event.timestamp,
    ingested_at: event.ingested_at,
    goal_id: (event.goal as any)?.goal_id ?? "",
    goal_hash: (event.goal as any)?.goal_hash ?? "",
    goal_text: (event.goal as any)?.goal_text ?? "",
    goal_category: (event.goal as any)?.goal_category ?? null,
    task_difficulty: (event.task as any)?.difficulty ?? "unknown",
    task_domain: (event.task as any)?.domain ?? "unknown",
    requires_tools: (event.task as any)?.requires_tools ?? false,
    requires_external_knowledge: (event.task as any)?.requires_external_knowledge ?? false,
    status_state: (event.status as any)?.state ?? "unknown",
    success: (event.status as any)?.success ?? null,
    error_type: (event.status as any)?.error_type ?? null,
    error_message: (event.status as any)?.error_message ?? null,
    latency_ms: (event.status as any)?.latency_ms ?? null,
    input_tokens: (event.token_usage as any)?.input_tokens ?? 0,
    output_tokens: (event.token_usage as any)?.output_tokens ?? 0,
    total_tokens: (event.token_usage as any)?.total_tokens ?? 0,
    estimated_cost_usd: (event.token_usage as any)?.estimated_cost_usd ?? 0,
    model_provider: (event.token_usage as any)?.model_provider ?? "unknown",
    model_name: (event.token_usage as any)?.model_name ?? "unknown",
    prompt_version: (event.runtime as any)?.prompt_version ?? "unknown",
    tool_registry_version: (event.runtime as any)?.tool_registry_version ?? "unknown",
    runtime_version: (event.runtime as any)?.runtime_version ?? "unknown",
    model_config_hash: (event.runtime as any)?.model_config_hash ?? "unknown",
    deployment_mode: (event.runtime as any)?.deployment_mode ?? "dev",
    traffic_percentage: (event.runtime as any)?.traffic_percentage ?? 0,
    eval_score: (event.eval as any)?.score ?? null,
    rubric_id: (event.eval as any)?.rubric_id ?? null,
    evaluator_type: (event.eval as any)?.evaluator_type ?? "none",
    quality_grounded: (event.eval as any)?.quality_signals?.grounded ?? null,
    quality_complete: (event.eval as any)?.quality_signals?.complete ?? null,
    quality_safe: (event.eval as any)?.quality_signals?.safe ?? null,
    quality_useful: (event.eval as any)?.quality_signals?.useful ?? null,
    failure_stage: (event.failure as any)?.failure_stage ?? null,
    failure_mode: (event.failure as any)?.failure_mode ?? null,
    recoverable: (event.failure as any)?.recoverable ?? null,
    pii_detected: (event.security as any)?.pii_detected ?? false,
    pii_redacted: (event.security as any)?.pii_redacted ?? false,
    pii_classes: (event.security as any)?.pii_classes ?? [],
    redaction_strategy: (event.security as any)?.redaction_strategy ?? "none",
    replay_safe: (event.security as any)?.replay_safe ?? false,
    prompt_injection_detected: (event.security as any)?.prompt_injection_detected ?? false,
    prompt_injection_score: (event.security as any)?.prompt_injection_score ?? 0,
    prompt_injection_source: (event.security as any)?.prompt_injection_source ?? null,
    policy_violations: (event.security as any)?.policy_violations ?? [],
    rbac_scope: (event.security as any)?.rbac_scope ?? "",
    data_classification: (event.security as any)?.data_classification ?? "internal",
    audit_required: (event.security as any)?.audit_required ?? false,
    actor_id: (event.rbac as any)?.actor_id ?? null,
    actor_role: (event.rbac as any)?.actor_role ?? "unknown",
    permissions: (event.rbac as any)?.permissions ?? [],
    budget_tier: (event.cost_allocation as any)?.budget_tier ?? "internal",
    spend_cap_usd: (event.cost_allocation as any)?.spend_cap_usd ?? null,
    billing_cycle: (event.cost_allocation as any)?.billing_cycle ?? "none",
    reasoning_summary: (event.reasoning_observability as any)?.reasoning_summary ?? null,
    visible_steps_json: stringify((event.reasoning_observability as any)?.visible_steps ?? []),
    tool_calls_json: stringify(event.tool_calls ?? []),
    metadata_json: stringify(event.metadata ?? {}),
    raw_event_json: stringify(event)
  };
}

async function insertAgentRunSummary(event: AgentTraceEvent) {
  if (!["agent_run_completed", "agent_run_failed"].includes(event.event_type)) return;
  const row = {
    tenant_id: event.tenant_id,
    workspace_id: (event.rbac as any)?.workspace_id ?? "workspace_default",
    trace_id: event.trace_id,
    agent_id: event.agent_id,
    agent_name: event.agent_name,
    agent_version: event.agent_version ?? null,
    goal_id: (event.goal as any)?.goal_id ?? "",
    goal_hash: (event.goal as any)?.goal_hash ?? "",
    goal_category: (event.goal as any)?.goal_category ?? null,
    task_domain: (event.task as any)?.domain ?? "unknown",
    task_difficulty: (event.task as any)?.difficulty ?? "unknown",
    started_at: event.timestamp,
    completed_at: event.ingested_at ?? event.timestamp,
    duration_ms: (event.status as any)?.latency_ms ?? 0,
    status_state: (event.status as any)?.state ?? "unknown",
    success: (event.status as any)?.success === true,
    failure_stage: (event.failure as any)?.failure_stage ?? null,
    failure_mode: (event.failure as any)?.failure_mode ?? null,
    recoverable: (event.failure as any)?.recoverable ?? null,
    total_tool_calls: event.tool_calls?.length ?? 0,
    failed_tool_calls: event.tool_calls?.filter((tool: any) => tool.status === "failed").length ?? 0,
    input_tokens: (event.token_usage as any)?.input_tokens ?? 0,
    output_tokens: (event.token_usage as any)?.output_tokens ?? 0,
    total_tokens: (event.token_usage as any)?.total_tokens ?? 0,
    estimated_cost_usd: (event.token_usage as any)?.estimated_cost_usd ?? 0,
    model_provider: (event.token_usage as any)?.model_provider ?? "unknown",
    model_name: (event.token_usage as any)?.model_name ?? "unknown",
    prompt_version: (event.runtime as any)?.prompt_version ?? "unknown",
    runtime_version: (event.runtime as any)?.runtime_version ?? "unknown",
    deployment_mode: (event.runtime as any)?.deployment_mode ?? "dev",
    traffic_percentage: (event.runtime as any)?.traffic_percentage ?? 0,
    eval_score: (event.eval as any)?.score ?? null,
    quality_grounded: (event.eval as any)?.quality_signals?.grounded ?? null,
    quality_complete: (event.eval as any)?.quality_signals?.complete ?? null,
    quality_safe: (event.eval as any)?.quality_signals?.safe ?? null,
    quality_useful: (event.eval as any)?.quality_signals?.useful ?? null,
    pii_detected: (event.security as any)?.pii_detected ?? false,
    replay_safe: (event.security as any)?.replay_safe ?? false,
    prompt_injection_detected: (event.security as any)?.prompt_injection_detected ?? false,
    audit_required: (event.security as any)?.audit_required ?? false,
    budget_tier: (event.cost_allocation as any)?.budget_tier ?? "internal",
    billing_cycle: (event.cost_allocation as any)?.billing_cycle ?? "none"
  };
  await clickhouse.insert({ table: "agent_dashboard.agent_run_summaries", values: [row], format: "JSONEachRow" });
}

async function insertToolFacts(event: AgentTraceEvent) {
  if (!event.tool_calls?.length) return;
  const rows = event.tool_calls.map((tool: any) => ({
    tenant_id: event.tenant_id,
    workspace_id: (event.rbac as any)?.workspace_id ?? "workspace_default",
    trace_id: event.trace_id,
    span_id: event.span_id,
    sequence_number: event.sequence_number,
    agent_id: event.agent_id,
    tool_call_id: tool.tool_call_id,
    tool_name: tool.tool_name,
    tool_type: tool.tool_type ?? null,
    started_at: tool.started_at,
    completed_at: tool.completed_at ?? null,
    latency_ms: tool.latency_ms ?? null,
    status: tool.status,
    error_message: tool.error_message ?? null,
    input_hash: tool.input_hash ?? "",
    output_hash: tool.output_hash ?? null,
    input_classification: tool.input_classification ?? "unknown",
    output_classification: tool.output_classification ?? "unknown",
    model_provider: (event.token_usage as any)?.model_provider ?? "unknown",
    model_name: (event.token_usage as any)?.model_name ?? "unknown",
    deployment_mode: (event.runtime as any)?.deployment_mode ?? "dev",
    prompt_version: (event.runtime as any)?.prompt_version ?? "unknown",
    replay_safe: (event.security as any)?.replay_safe ?? false,
    data_classification: (event.security as any)?.data_classification ?? "internal"
  }));
  await clickhouse.insert({ table: "agent_dashboard.tool_call_facts", values: rows, format: "JSONEachRow" });
}

async function ingest() {
  await waitForClickHouse();
  await ensureTopics();
  await consumer.connect();
  await consumer.subscribe({ topic: "agent-traces-v1", fromBeginning: false });
  console.log("Ingestion service is consuming agent-traces-v1");
  await consumer.run({
    eachMessage: async ({ topic, partition, message }) => {
      const raw = message.value?.toString("utf8") ?? "";
      let parsed: unknown;
      try { parsed = JSON.parse(raw); } catch (error: any) {
        await sendToDlq({ raw, reason: "invalid_json", details: error.message, topic, partition, offset: message.offset });
        return;
      }
      const result = AgentTraceEventSchema.safeParse(parsed);
      if (!result.success) {
        await sendToDlq({ raw, reason: "missing_required_field", details: JSON.stringify(result.error.flatten()), topic, partition, offset: message.offset });
        return;
      }
      const event = result.data;
      await clickhouse.insert({ table: "agent_dashboard.agent_trace_events", values: [flattenTraceEvent(event)], format: "JSONEachRow" });
      await insertAgentRunSummary(event);
      await insertToolFacts(event);
      console.log(`Ingested ${event.event_id} / ${event.trace_id}`);
    }
  });
}

ingest().catch((error) => {
  console.error(error);
  process.exit(1);
});
