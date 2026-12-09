import crypto from 'crypto';
import { env } from '../config/env';
import { getDb } from './client';
import { runMigrations } from './migrate';
import { hashPassword, newId } from '../services/crypto';
import { deterministicFallbackEmbed } from '../services/retrieval';
import { PLANS, currentBillingPeriod } from '../services/billing';

export async function seedDatabase() {
  await runMigrations();
  const db = await getDb();

  const existing = await db.query<{ cnt: string | number }>('SELECT COUNT(*) AS cnt FROM tenants');
  if (Number(existing.rows[0]?.cnt || 0) > 0) {
    return { skipped: true };
  }

  const passwordHash = await hashPassword(env.SEED_USER_PASSWORD);

  // Tenant 1: Apex Meridian Labs
  const t1Id = 'ten_apex_meridian';
  const t2Id = 'ten_helios_bio';

  const gPlan = PLANS.growth;
  const sPlan = PLANS.starter;
  const now = new Date();
  const periodEnd = new Date(now.getTime() + 30 * 86400 * 1000);
  const period = currentBillingPeriod(now);

  await db.transaction(async (tx) => {
    await tx.query(
      `INSERT INTO tenants (id, name, slug, plan, monthly_token_limit, monthly_spend_limit_usd, max_steps_per_execution, max_concurrent_executions)
       VALUES ($1,'Apex Meridian Labs','apex-meridian',$2,$3,$4,8,$5),
              ($6,'Helios BioDynamics','helios-biodynamics',$7,$8,$9,6,$10)`,
      [
        t1Id, gPlan.code, gPlan.monthlyTokenLimit, gPlan.monthlySpendLimitUsd, gPlan.maxConcurrentExecutions,
        t2Id, sPlan.code, sPlan.monthlyTokenLimit, sPlan.monthlySpendLimitUsd, sPlan.maxConcurrentExecutions,
      ]
    );

    // 5 PDF Roles for Apex Meridian + 1 Isolated Tenant Owner for Helios
    const users = [
      { id: 'usr_owner', email: 'owner@agentsphere.local', name: 'Elena Vance', tenant: t1Id, role: 'org_owner' },
      { id: 'usr_builder', email: 'builder@agentsphere.local', name: 'Marcus Chen', tenant: t1Id, role: 'ai_builder' },
      { id: 'usr_operator', email: 'operator@agentsphere.local', name: 'Priya Nair', tenant: t1Id, role: 'workflow_operator' },
      { id: 'usr_auditor', email: 'auditor@agentsphere.local', name: 'David Kowalski', tenant: t1Id, role: 'auditor' },
      { id: 'usr_admin', email: 'admin@agentsphere.local', name: 'Nadia Al-Mansoor', tenant: t1Id, role: 'platform_admin' },
      { id: 'usr_helios', email: 'helios-owner@agentsphere.local', name: 'Julian Mercer', tenant: t2Id, role: 'org_owner' },
    ];

    for (const u of users) {
      await tx.query('INSERT INTO users (id, email, full_name, password_hash) VALUES ($1,$2,$3,$4)', [
        u.id,
        u.email,
        u.name,
        passwordHash,
      ]);
      await tx.query('INSERT INTO tenant_memberships (id, tenant_id, user_id, role) VALUES ($1,$2,$3,$4)', [
        newId('mem'),
        u.tenant,
        u.id,
        u.role,
      ]);
    }

    // Subscriptions
    await tx.query(
      `INSERT INTO subscriptions (id, tenant_id, plan_code, plan_name, monthly_base_usd, included_tokens, overage_per_1k_usd, status, current_period_start, current_period_end)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'active',$8,$9),
              ($10,$11,$12,$13,$14,$15,$16,'active',$8,$9)`,
      [
        'sub_apex', t1Id, gPlan.code, gPlan.name, gPlan.monthlyBaseUsd, gPlan.includedTokens, gPlan.overagePer1kUsd,
        now.toISOString(), periodEnd.toISOString(),
        'sub_helios', t2Id, sPlan.code, sPlan.name, sPlan.monthlyBaseUsd, sPlan.includedTokens, sPlan.overagePer1kUsd,
      ]
    );

    // Provider Configs
    const prvLocal = 'prv_apex_local';
    const prvOpenAI = 'prv_apex_openai';
    await tx.query(
      `INSERT INTO provider_configs (id, tenant_id, name, provider_type, default_model, is_default, status, timeout_ms, max_retries)
       VALUES ($1,$2,'AgentSphere Primary Local Gateway','local-mock','agentsphere-local-v1',TRUE,'active',12000,2),
              ($3,$2,'OpenAI Production Standby','openai','gpt-4o-mini',FALSE,'active',15000,2),
              ($4,$5,'AgentSphere Local Gateway','local-mock','agentsphere-local-v1',TRUE,'active',12000,2)`,
      [prvLocal, t1Id, prvOpenAI, 'prv_helios_local', t2Id]
    );

    // Tools
    const toolSearch = 'tol_apex_search';
    const toolEscalate = 'tol_apex_escalate';
    const toolCost = 'tol_apex_cost';

    await tx.query(
      `INSERT INTO tools (id, tenant_id, name, slug, description, tool_type, input_schema, requires_approval, is_enabled, version, created_by)
       VALUES
       ($1,$2,'Tenant Policy Search','policy-search','Queries tenant-isolated compliance and architecture chunks.','knowledge_search',$3,FALSE,TRUE,'1.0.0','usr_builder'),
       ($4,$2,'Escalate Incident Ticket','escalate-ticket','Dispatches a high-priority incident escalation ticket (requires human sign-off).','builtin',$5,TRUE,TRUE,'1.2.0','usr_builder'),
       ($6,$2,'SLA Cost Estimator','sla-cost-estimator','Computes token budget headroom and overage projections.','builtin',$7,FALSE,TRUE,'1.0.0','usr_builder')`,
      [
        toolSearch,
        t1Id,
        JSON.stringify({ type: 'object', required: ['query'], properties: { query: { type: 'string' } } }),
        toolEscalate,
        JSON.stringify({
          type: 'object',
          required: ['summary', 'severity'],
          properties: { summary: { type: 'string' }, severity: { type: 'string' }, channel: { type: 'string' } },
        }),
        toolCost,
        JSON.stringify({ type: 'object', required: ['amount'], properties: { amount: { type: 'number' } } }),
      ]
    );

    // Agents
    const agtCompliance = 'agt_apex_compliance';
    const agtIncident = 'agt_apex_incident';
    const agtHelios = 'agt_helios_research';

    const workflowCompliance = [
      { id: 'w1', title: 'Prompt Injection Scan', type: 'guardrail', config: { threshold: 40 } },
      { id: 'w2', title: 'Tenant Knowledge Retrieval', type: 'retrieval', config: { topK: 4 } },
      { id: 'w3', title: 'Policy Synthesis & Grounding', type: 'reasoning', config: {} },
      { id: 'w4', title: 'Secret Redaction & Audit', type: 'output', config: {} },
    ];
    const workflowIncident = [
      { id: 'w1', title: 'Prompt Injection Scan', type: 'guardrail', config: { threshold: 40 } },
      { id: 'w2', title: 'Runbook Retrieval', type: 'retrieval', config: { topK: 4 } },
      { id: 'w3', title: 'Tool Selection', type: 'tool_call', config: { allowlist: ['escalate-ticket'] } },
      { id: 'w4', title: 'Human Approval Gate', type: 'approval_gate', config: { required: true } },
      { id: 'w5', title: 'Final Resolution Summary', type: 'output', config: {} },
    ];

    await tx.query(
      `INSERT INTO agents (id, tenant_id, name, slug, description, provider_config_id, workflow_steps, max_steps, max_cost_usd, temperature, retrieval_top_k, status, created_by)
       VALUES
       ($1,$2,'Enterprise Policy & Security Copilot','enterprise-policy-copilot','Answers compliance, RBAC, and SLA questions strictly from Apex Meridian knowledge sources.',$3,$4,6,0.50,0.15,4,'active','usr_builder'),
       ($5,$2,'Incident Triage & Escalation Agent','incident-triage-agent','Diagnoses operational anomalies and pauses for human approval before dispatching external incident tickets.',$3,$6,8,1.00,0.20,4,'active','usr_builder'),
       ($7,$8,'Helios Genomic Protocol Assistant','helios-genomic-assistant','Isolated Helios BioDynamics research assistant.',$9,$4,6,0.50,0.20,4,'active','usr_helios')`,
      [
        agtCompliance, t1Id, prvLocal, JSON.stringify(workflowCompliance),
        agtIncident, JSON.stringify(workflowIncident),
        agtHelios, t2Id, 'prv_helios_local',
      ]
    );

    // Bind tools
    await tx.query(
      `INSERT INTO agent_tools (agent_id, tool_id, tenant_id) VALUES
       ($1,$2,$3), ($1,$4,$3), ($5,$6,$3), ($5,$2,$3)`,
      [agtCompliance, toolSearch, t1Id, toolCost, agtIncident, toolEscalate]
    );

    // Prompt Versions (including version history for diffing)
    await tx.query(
      `INSERT INTO prompt_versions (id, tenant_id, agent_id, version_number, semver, system_prompt, changelog, status, is_active, created_by, reviewed_by, reviewed_at, review_note)
       VALUES
       ('prm_comp_1',$1,$2,1,'1.0.0','You are the Apex Meridian compliance copilot. Cite verified tenant documents.','Initial baseline prompt','approved',FALSE,'usr_builder','usr_owner',NOW(),'Approved baseline'),
       ('prm_comp_2',$1,$2,2,'1.1.0','You are the Apex Meridian Enterprise Policy & Security Copilot. Answer strictly using verified tenant knowledge chunks, never reveal API keys or cross-tenant records, and surface exact SLA figures.','Added strict zero-leakage guardrail & citation instruction','approved',TRUE,'usr_builder','usr_owner',NOW(),'Verified against safety evals'),
       ('prm_inc_1',$1,$3,1,'1.0.0','You are the Incident Triage & Escalation Agent. When an operator reports an urgent incident, propose the escalate-ticket tool so a human reviewer can approve dispatch.','Initial incident workflow release','approved',TRUE,'usr_builder','usr_owner',NOW(),'Approved for prod')`,
      [t1Id, agtCompliance, agtIncident]
    );

    // Knowledge Documents & Chunks (Apex Meridian + Isolated Helios)
    const apexDocs = [
      {
        id: 'doc_apex_sla',
        title: 'Apex Meridian Security & Tenant Isolation Policy',
        filename: 'security-tenant-policy.md',
        text: 'Apex Meridian AI Governance Standard (v2.4): Every database query and vector similarity search MUST filter by tenant_id. Cross-tenant knowledge access is a Severity-1 security violation with a 15-minute containment SLA. Provider API keys must be encrypted using AES-256-GCM at rest and masked in all API responses and audit logs.',
      },
      {
        id: 'doc_apex_runbook',
        title: 'Runaway Agent Loop & Cost Spike Runbook',
        filename: 'incident-runbook.md',
        text: 'Incident Response Runbook: If an agent execution exceeds max_steps (default 8) or approaches the tenant monthly_spend_limit_usd, the orchestrator automatically aborts execution with status budget_exceeded or failed. External tool calls flagged requires_approval=true pause in awaiting_approval until a Workflow Operator or Organization Owner approves or rejects.',
      },
    ];

    for (const d of apexDocs) {
      await tx.query(
        `INSERT INTO documents (id, tenant_id, title, filename, mime_type, file_size_bytes, content_hash, raw_text, status, chunk_count, indexed_at, uploaded_by)
         VALUES ($1,$2,$3,$4,'text/markdown',$5,$6,$7,'indexed',1,NOW(),'usr_builder')`,
        [d.id, t1Id, d.title, d.filename, d.text.length, crypto.createHash('sha256').update(d.text).digest('hex'), d.text]
      );
      await tx.query(
        `INSERT INTO document_chunks (id, tenant_id, document_id, chunk_index, content, token_count, metadata, embedding)
         VALUES ($1,$2,$3,0,$4,$5,$6,$7)`,
        [
          newId('chk'),
          t1Id,
          d.id,
          d.text,
          Math.ceil(d.text.length / 4),
          JSON.stringify({ filename: d.filename, tenant_id: t1Id }),
          JSON.stringify(deterministicFallbackEmbed(d.text, 64)),
        ]
      );
    }

    const heliosSecretText =
      'Helios confidential genomic trial protocol HBD-904: Proprietary wet-lab synthesis parameters strictly restricted to Helios BioDynamics.';
    await tx.query(
      `INSERT INTO documents (id, tenant_id, title, filename, mime_type, file_size_bytes, content_hash, raw_text, status, chunk_count, indexed_at, uploaded_by)
       VALUES ('doc_helios_secret',$1,'Helios Confidential Protocol HBD-904','helios-protocol.md','text/markdown',$2,$3,$4,'indexed',1,NOW(),'usr_helios')`,
      [t2Id, heliosSecretText.length, crypto.createHash('sha256').update(heliosSecretText).digest('hex'), heliosSecretText]
    );
    await tx.query(
      `INSERT INTO document_chunks (id, tenant_id, document_id, chunk_index, content, token_count, metadata, embedding)
       VALUES ('chk_helios_secret',$1,'doc_helios_secret',0,$2,$3,$4,$5)`,
      [
        t2Id,
        heliosSecretText,
        Math.ceil(heliosSecretText.length / 4),
        JSON.stringify({ filename: 'helios-protocol.md', tenant_id: t2Id }),
        JSON.stringify(deterministicFallbackEmbed(heliosSecretText, 64)),
      ]
    );

    // Seed 1 completed execution + 1 awaiting_approval execution
    await tx.query(
      `INSERT INTO executions (id, tenant_id, agent_id, prompt_version_id, triggered_by, input_text, output_text, status, current_step, max_steps, total_prompt_tokens, total_completion_tokens, total_cost_usd, duration_ms, correlation_id, started_at, completed_at)
       VALUES
       ('exe_seed_done',$1,$2,'prm_comp_2','usr_operator','What is our SLA for cross-tenant isolation and how are provider keys stored?','Grounded synthesis from tenant knowledge base:\n[1] (Apex Meridian Security & Tenant Isolation Policy): Cross-tenant knowledge access is a Severity-1 security violation with a 15-minute containment SLA. Provider API keys are encrypted using AES-256-GCM at rest.','completed',3,6,214,88,0.000181,112,'req_seed_001',NOW() - INTERVAL '2 hours',NOW() - INTERVAL '2 hours'),
       ('exe_seed_apr',$1,$3,'prm_inc_1','usr_operator','Urgent: escalate ticket for elevated latency on eu-west gateway',NULL,'awaiting_approval',3,8,165,42,0.000114,94,'req_seed_002',NOW() - INTERVAL '15 minutes',NULL)`,
      [t1Id, agtCompliance, agtIncident]
    );

    await tx.query(
      `INSERT INTO execution_steps (id, tenant_id, execution_id, step_index, step_type, status, input_payload, output_payload, prompt_tokens, completion_tokens, cost_usd, latency_ms)
       VALUES
       ('stp_seed_1',$1,'exe_seed_done',0,'guardrail','completed','{"riskScore":0}','{"passed":true}',0,0,0,2),
       ('stp_seed_2',$1,'exe_seed_done',1,'retrieval','completed','{"topK":4}','{"hitCount":1}',0,0,0,14),
       ('stp_seed_3',$1,'exe_seed_done',2,'llm_call','completed','{"provider":"local-mock"}','{"output_preview":"Grounded synthesis..."}',214,88,0.000181,96),
       ('stp_apr_1',$1,'exe_seed_apr',0,'guardrail','completed','{"riskScore":0}','{"passed":true}',0,0,0,2),
       ('stp_apr_2',$1,'exe_seed_apr',1,'llm_call','completed','{"provider":"local-mock"}','{"proposed_tools":["escalate-ticket"]}',165,42,0.000114,88),
       ('stp_apr_3',$1,'exe_seed_apr',2,'approval_gate','paused','{"tool_slug":"escalate-ticket","arguments":{"severity":"high","summary":"Elevated latency on eu-west gateway","channel":"#ops-alerts"}}','{"awaiting_human_approval":true}',0,0,0,4)`,
      [t1Id]
    );

    await tx.query(
      `INSERT INTO approval_requests (id, tenant_id, execution_id, step_id, agent_id, tool_id, requested_by, action_summary, tool_arguments, status, expires_at)
       VALUES ('apr_seed_1',$1,'exe_seed_apr','stp_apr_3',$2,$3,'usr_operator','Execute tool "Escalate Incident Ticket" (escalate-ticket)',$4,'pending',$5)`,
      [
        t1Id,
        agtIncident,
        toolEscalate,
        JSON.stringify({ severity: 'high', summary: 'Elevated latency on eu-west gateway', channel: '#ops-alerts' }),
        new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
      ]
    );

    // Usage records
    await tx.query(
      `INSERT INTO usage_records (id, tenant_id, execution_id, agent_id, provider_type, model, prompt_tokens, completion_tokens, cost_usd, billing_period)
       VALUES
       ('usg_seed_1',$1,'exe_seed_done',$2,'local-mock','agentsphere-local-v1',214,88,0.000181,$4),
       ('usg_seed_2',$1,'exe_seed_apr',$3,'local-mock','agentsphere-local-v1',165,42,0.000114,$4)`,
      [t1Id, agtCompliance, agtIncident, period]
    );

    await tx.query(
      `INSERT INTO audit_logs (id, tenant_id, actor_user_id, actor_email, actor_role, action, resource_type, resource_id, request_id, metadata)
       VALUES
       ('aud_seed_1',$1,'usr_owner','owner@agentsphere.local','org_owner','tenant.initialized','tenant',$1,'req_seed_000','{"plan":"growth"}'),
       ('aud_seed_2',$1,'usr_builder','builder@agentsphere.local','ai_builder','prompt.approved','prompt_version','prm_comp_2','req_seed_000','{"semver":"1.1.0"}'),
       ('aud_seed_3',$1,'usr_operator','operator@agentsphere.local','workflow_operator','execution.paused_for_approval','approval_request','apr_seed_1','req_seed_002','{"tool_slug":"escalate-ticket"}')`,
      [t1Id]
    );
  });

  return { skipped: false };
}

if (require.main === module) {
  seedDatabase()
    .then((res) => {
      console.log('Seed complete:', res);
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
