INSERT INTO agent_dashboard.agent_run_summaries
(
    tenant_id, workspace_id, trace_id, agent_id, agent_name, agent_version,
    goal_id, goal_hash, goal_category, task_domain, task_difficulty,
    started_at, completed_at, duration_ms, status_state, success,
    failure_stage, failure_mode, recoverable, total_tool_calls, failed_tool_calls,
    input_tokens, output_tokens, total_tokens, estimated_cost_usd,
    model_provider, model_name, prompt_version, runtime_version, deployment_mode, traffic_percentage,
    eval_score, quality_grounded, quality_complete, quality_safe, quality_useful,
    pii_detected, replay_safe, prompt_injection_detected, audit_required, budget_tier, billing_cycle
)
VALUES
('tenant_internal','workspace_default','trc_research_001','agent_research_001','Research Agent','0.1.0','goal_research_001','hash_research_001','account_research','research','medium',now64(3)-INTERVAL 9 SECOND,now64(3)-INTERVAL 1 SECOND,842,'succeeded',1,NULL,NULL,NULL,1,0,4821,1268,6089,1.42,'openai','gpt-5.5-thinking','prompt_research_agent_v1.3.2','agent_runtime_v0.4.0','canary',10,0.91,1,1,1,1,0,1,0,0,'internal','daily'),
('tenant_internal','workspace_default','trc_proposal_001','agent_proposal_001','Proposal Agent','0.2.1','goal_proposal_001','hash_proposal_001','proposal_support','sales','high',now64(3)-INTERVAL 2 MINUTE,now64(3)-INTERVAL 1 MINUTE,1800,'succeeded',1,NULL,NULL,NULL,3,0,9200,2400,11600,3.09,'openai','gpt-5.5-thinking','prompt_proposal_agent_v0.9.0','agent_runtime_v0.4.0','prod',100,0.84,1,1,1,1,2,1,0,1,'internal','daily'),
('tenant_internal','workspace_default','trc_crm_001','agent_crm_001','CRM Agent','0.1.4','goal_crm_001','hash_crm_001','crm_update','operations','medium',now64(3)-INTERVAL 3 MINUTE,now64(3)-INTERVAL 2 MINUTE,3200,'failed',0,'tool_execution','auth_error',1,2,1,2100,800,2900,0.72,'openai','gpt-5.5-thinking','prompt_crm_agent_v0.4.1','agent_runtime_v0.4.0','prod',100,0.61,1,0,1,0,4,0,1,1,'internal','daily');
