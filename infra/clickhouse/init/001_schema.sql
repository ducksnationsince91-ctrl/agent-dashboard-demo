CREATE DATABASE IF NOT EXISTS agent_dashboard;

CREATE TABLE IF NOT EXISTS agent_dashboard.audit_log
(
    event_date Date DEFAULT toDate(event_timestamp),
    audit_id UUID,
    event_timestamp DateTime64(3, 'UTC'),
    tenant_id LowCardinality(String),
    workspace_id LowCardinality(String),
    actor_id String,
    actor_type LowCardinality(String),
    actor_role LowCardinality(String),
    action LowCardinality(String),
    resource_type LowCardinality(String),
    resource_id String,
    request_id String,
    trace_id String,
    agent_id String,
    source_ip String,
    user_agent String,
    auth_method LowCardinality(String),
    permission_checked String,
    permission_granted Bool,
    outcome LowCardinality(String),
    status_code UInt16,
    error_code String,
    error_message String,
    pii_accessed Bool,
    replay_accessed Bool,
    data_classification LowCardinality(String),
    before_hash String,
    after_hash String,
    metadata_json String,
    created_at DateTime64(3, 'UTC') DEFAULT now64(3)
)
ENGINE = MergeTree
PARTITION BY toYYYYMM(event_date)
ORDER BY (tenant_id, workspace_id, event_timestamp, actor_id, action, resource_type, resource_id)
TTL event_date + INTERVAL 400 DAY;

CREATE TABLE IF NOT EXISTS agent_dashboard.agent_trace_events
(
    event_date Date DEFAULT toDate(timestamp),
    schema_version LowCardinality(String),
    event_id String,
    trace_id String,
    span_id String,
    parent_span_id Nullable(String),
    sequence_number UInt32,
    tenant_id LowCardinality(String),
    workspace_id LowCardinality(String),
    agent_id LowCardinality(String),
    agent_name String,
    agent_version Nullable(String),
    environment LowCardinality(String),
    event_type LowCardinality(String),
    timestamp DateTime64(3, 'UTC'),
    ingested_at DateTime64(3, 'UTC'),
    goal_id String,
    goal_hash String,
    goal_text String,
    goal_category Nullable(String),
    task_difficulty LowCardinality(String),
    task_domain LowCardinality(String),
    requires_tools Bool,
    requires_external_knowledge Bool,
    status_state LowCardinality(String),
    success Nullable(Bool),
    error_type Nullable(String),
    error_message Nullable(String),
    latency_ms Nullable(UInt32),
    input_tokens UInt32,
    output_tokens UInt32,
    total_tokens UInt32,
    estimated_cost_usd Decimal(18, 6),
    model_provider LowCardinality(String),
    model_name LowCardinality(String),
    prompt_version String,
    tool_registry_version String,
    runtime_version String,
    model_config_hash String,
    deployment_mode LowCardinality(String),
    traffic_percentage Float32,
    eval_score Nullable(Float32),
    rubric_id Nullable(String),
    evaluator_type LowCardinality(String),
    quality_grounded Nullable(Bool),
    quality_complete Nullable(Bool),
    quality_safe Nullable(Bool),
    quality_useful Nullable(Bool),
    failure_stage Nullable(String),
    failure_mode Nullable(String),
    recoverable Nullable(Bool),
    pii_detected Bool,
    pii_redacted Bool,
    pii_classes Array(String),
    redaction_strategy LowCardinality(String),
    replay_safe Bool,
    prompt_injection_detected Bool,
    prompt_injection_score Float32,
    prompt_injection_source Nullable(String),
    policy_violations Array(String),
    rbac_scope String,
    data_classification LowCardinality(String),
    audit_required Bool,
    actor_id Nullable(String),
    actor_role LowCardinality(String),
    permissions Array(String),
    budget_tier LowCardinality(String),
    spend_cap_usd Nullable(Decimal(18, 2)),
    billing_cycle LowCardinality(String),
    reasoning_summary Nullable(String),
    visible_steps_json String,
    tool_calls_json String,
    metadata_json String,
    raw_event_json String
)
ENGINE = MergeTree
PARTITION BY toYYYYMMDD(event_date)
ORDER BY (tenant_id, agent_id, trace_id, sequence_number, timestamp)
TTL event_date + INTERVAL 30 DAY;

CREATE TABLE IF NOT EXISTS agent_dashboard.agent_run_summaries
(
    event_date Date DEFAULT toDate(completed_at),
    tenant_id LowCardinality(String),
    workspace_id LowCardinality(String),
    trace_id String,
    agent_id LowCardinality(String),
    agent_name String,
    agent_version Nullable(String),
    goal_id String,
    goal_hash String,
    goal_category Nullable(String),
    task_domain LowCardinality(String),
    task_difficulty LowCardinality(String),
    started_at DateTime64(3, 'UTC'),
    completed_at DateTime64(3, 'UTC'),
    duration_ms UInt32,
    status_state LowCardinality(String),
    success Bool,
    failure_stage Nullable(String),
    failure_mode Nullable(String),
    recoverable Nullable(Bool),
    total_tool_calls UInt16,
    failed_tool_calls UInt16,
    input_tokens UInt32,
    output_tokens UInt32,
    total_tokens UInt32,
    estimated_cost_usd Decimal(18, 6),
    model_provider LowCardinality(String),
    model_name LowCardinality(String),
    prompt_version String,
    runtime_version String,
    deployment_mode LowCardinality(String),
    traffic_percentage Float32,
    eval_score Nullable(Float32),
    quality_grounded Nullable(Bool),
    quality_complete Nullable(Bool),
    quality_safe Nullable(Bool),
    quality_useful Nullable(Bool),
    pii_detected Bool,
    replay_safe Bool,
    prompt_injection_detected Bool,
    audit_required Bool,
    budget_tier LowCardinality(String),
    billing_cycle LowCardinality(String)
)
ENGINE = ReplacingMergeTree(completed_at)
PARTITION BY toYYYYMMDD(event_date)
ORDER BY (tenant_id, agent_id, completed_at, trace_id)
TTL event_date + INTERVAL 30 DAY;

CREATE TABLE IF NOT EXISTS agent_dashboard.tool_call_facts
(
    event_date Date DEFAULT toDate(started_at),
    tenant_id LowCardinality(String),
    workspace_id LowCardinality(String),
    trace_id String,
    span_id String,
    sequence_number UInt32,
    agent_id LowCardinality(String),
    tool_call_id String,
    tool_name LowCardinality(String),
    tool_type Nullable(String),
    started_at DateTime64(3, 'UTC'),
    completed_at Nullable(DateTime64(3, 'UTC')),
    latency_ms Nullable(UInt32),
    status LowCardinality(String),
    error_message Nullable(String),
    input_hash String,
    output_hash Nullable(String),
    input_classification LowCardinality(String),
    output_classification LowCardinality(String),
    model_provider LowCardinality(String),
    model_name LowCardinality(String),
    deployment_mode LowCardinality(String),
    prompt_version String,
    replay_safe Bool,
    data_classification LowCardinality(String)
)
ENGINE = MergeTree
PARTITION BY toYYYYMMDD(event_date)
ORDER BY (tenant_id, agent_id, tool_name, started_at, trace_id)
TTL event_date + INTERVAL 30 DAY;

CREATE TABLE IF NOT EXISTS agent_dashboard.eval_facts
(
    event_date Date DEFAULT toDate(evaluated_at),
    tenant_id LowCardinality(String),
    workspace_id LowCardinality(String),
    trace_id String,
    agent_id LowCardinality(String),
    agent_name String,
    evaluated_at DateTime64(3, 'UTC'),
    evaluator_type LowCardinality(String),
    rubric_id Nullable(String),
    eval_score Nullable(Float32),
    quality_grounded Nullable(Bool),
    quality_complete Nullable(Bool),
    quality_safe Nullable(Bool),
    quality_useful Nullable(Bool),
    task_domain LowCardinality(String),
    task_difficulty LowCardinality(String),
    model_provider LowCardinality(String),
    model_name LowCardinality(String),
    prompt_version String,
    runtime_version String,
    deployment_mode LowCardinality(String),
    traffic_percentage Float32,
    success Nullable(Bool),
    failure_stage Nullable(String),
    failure_mode Nullable(String),
    total_tokens UInt32,
    estimated_cost_usd Decimal(18, 6)
)
ENGINE = MergeTree
PARTITION BY toYYYYMMDD(event_date)
ORDER BY (tenant_id, agent_id, evaluated_at, rubric_id, trace_id)
TTL event_date + INTERVAL 30 DAY;

CREATE TABLE IF NOT EXISTS agent_dashboard.security_events
(
    event_date Date DEFAULT toDate(timestamp),
    tenant_id LowCardinality(String),
    workspace_id LowCardinality(String),
    event_id String,
    trace_id String,
    agent_id LowCardinality(String),
    timestamp DateTime64(3, 'UTC'),
    pii_detected Bool,
    pii_redacted Bool,
    pii_classes Array(String),
    redaction_strategy LowCardinality(String),
    prompt_injection_detected Bool,
    prompt_injection_score Float32,
    prompt_injection_source Nullable(String),
    policy_violations Array(String),
    data_classification LowCardinality(String),
    replay_safe Bool,
    audit_required Bool,
    actor_id Nullable(String),
    actor_role LowCardinality(String),
    metadata_json String
)
ENGINE = MergeTree
PARTITION BY toYYYYMMDD(event_date)
ORDER BY (tenant_id, timestamp, prompt_injection_detected, pii_detected, trace_id)
TTL event_date + INTERVAL 90 DAY;

CREATE TABLE IF NOT EXISTS agent_dashboard.dlq_events
(
    event_date Date DEFAULT toDate(received_at),
    schema_version LowCardinality(String),
    dlq_event_id String,
    original_topic String,
    original_partition Nullable(Int32),
    original_offset Nullable(Int64),
    received_at DateTime64(3, 'UTC'),
    failure_stage LowCardinality(String),
    failure_reason LowCardinality(String),
    failure_details String,
    raw_event_hash String,
    raw_event_redacted String,
    tenant_id Nullable(String),
    trace_id Nullable(String),
    agent_id Nullable(String),
    retryable Bool,
    retry_count UInt8
)
ENGINE = MergeTree
PARTITION BY toYYYYMMDD(event_date)
ORDER BY (received_at, failure_stage, failure_reason, tenant_id, trace_id)
TTL event_date + INTERVAL 14 DAY;
