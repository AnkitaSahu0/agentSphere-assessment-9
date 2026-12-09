import crypto from 'crypto';
import { DbClient, getDb } from '../db/client';
import { decryptSecret, newId } from './crypto';
import { recordAudit } from './audit';
import { checkTenantQuota, recordUsage } from './billing';
import { generateViaAiService } from './aiGatewayClient';
import { searchTenantKnowledge } from './retrieval';
import {
  redactSensitiveOutput,
  scanPromptInjection,
  validateToolArguments,
  validateToolEndpointUrl,
} from './security';

export interface StartExecutionParams {
  tenantId: string;
  agentId: string;
  inputText: string;
  triggeredBy?: string | null;
  actorEmail?: string | null;
  actorRole?: string | null;
  idempotencyKey?: string | null;
  correlationId: string;
  simulateOutage?: boolean;
  simulateMalformed?: boolean;
  simulateLoop?: boolean;
}

async function executeToolAction(
  tool: any,
  args: Record<string, any>,
  tenantId: string
): Promise<{ ok: boolean; result: Record<string, any>; error?: string }> {
  if (tool.tool_type === 'knowledge_search') {
    const hits = await searchTenantKnowledge({
      tenantId,
      query: String(args.query || args.text || ''),
      topK: 3,
    });
    return { ok: true, result: { hits: hits.map((h) => ({ title: h.document_title, score: h.score, snippet: h.content.slice(0, 200) })) } };
  }

  if (tool.tool_type === 'http_webhook') {
    if (!tool.endpoint_url) {
      return { ok: false, result: {}, error: 'Webhook tool missing endpoint URL' };
    }
    const urlCheck = validateToolEndpointUrl(tool.endpoint_url);
    if (!urlCheck.valid) {
      return { ok: false, result: {}, error: urlCheck.reason };
    }
    // Execute bounded external HTTP call with 5s timeout
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      let customHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
      if (tool.encrypted_headers && tool.headers_iv && tool.headers_tag) {
        try {
          const parsed = JSON.parse(decryptSecret(tool.encrypted_headers, tool.headers_iv, tool.headers_tag));
          customHeaders = { ...customHeaders, ...parsed };
        } catch {
          // ignore malformed stored headers
        }
      }
      const resp = await fetch(tool.endpoint_url, {
        method: tool.http_method || 'POST',
        headers: customHeaders,
        body: tool.http_method === 'GET' ? undefined : JSON.stringify(args),
        signal: controller.signal,
      });
      clearTimeout(timer);
      const text = await resp.text();
      return {
        ok: resp.ok,
        result: { status: resp.status, body_preview: text.slice(0, 400) },
        error: resp.ok ? undefined : `Webhook returned HTTP ${resp.status}`,
      };
    } catch (err: any) {
      return { ok: false, result: {}, error: `Webhook call failed: ${err?.message || 'timeout'}` };
    }
  }

  // Builtin deterministic tools
  return {
    ok: true,
    result: {
      tool: tool.slug,
      executed_at: new Date().toISOString(),
      status: 'dispatched',
      echo_arguments: args,
      summary: `Executed builtin action '${tool.name}' cleanly within tenant ${tenantId}.`,
    },
  };
}

async function insertStep(
  db: DbClient,
  params: {
    tenantId: string;
    executionId: string;
    stepIndex: number;
    stepType: 'guardrail' | 'retrieval' | 'llm_call' | 'tool_call' | 'approval_gate' | 'output';
    status: 'completed' | 'paused' | 'failed' | 'skipped';
    toolId?: string | null;
    inputPayload?: Record<string, any>;
    outputPayload?: Record<string, any>;
    promptTokens?: number;
    completionTokens?: number;
    costUsd?: number;
    latencyMs?: number;
    errorMessage?: string | null;
    idempotencyKey?: string | null;
  }
): Promise<string> {
  const id = newId('stp');
  await db.query(
    `INSERT INTO execution_steps
      (id, tenant_id, execution_id, step_index, step_type, status, tool_id, input_payload, output_payload, prompt_tokens, completion_tokens, cost_usd, latency_ms, error_message, idempotency_key)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
    [
      id,
      params.tenantId,
      params.executionId,
      params.stepIndex,
      params.stepType,
      params.status,
      params.toolId || null,
      JSON.stringify(params.inputPayload || {}),
      JSON.stringify(params.outputPayload || {}),
      params.promptTokens || 0,
      params.completionTokens || 0,
      params.costUsd || 0,
      params.latencyMs || 0,
      params.errorMessage || null,
      params.idempotencyKey || null,
    ]
  );
  return id;
}

export async function startExecution(params: StartExecutionParams) {
  const db = await getDb();

  // 1. Idempotency check
  if (params.idempotencyKey) {
    const existing = await db.query<any>(
      'SELECT * FROM executions WHERE tenant_id = $1 AND idempotency_key = $2',
      [params.tenantId, params.idempotencyKey]
    );
    if (existing.rows.length > 0) {
      const steps = await db.query<any>(
        'SELECT * FROM execution_steps WHERE execution_id = $1 ORDER BY step_index ASC',
        [existing.rows[0].id]
      );
      return { execution: existing.rows[0], steps: steps.rows, deduplicated: true };
    }
  }

  // 2. Load agent + tenant + active prompt version + provider + allowlisted tools
  const agentRes = await db.query<any>(
    'SELECT * FROM agents WHERE id = $1 AND tenant_id = $2',
    [params.agentId, params.tenantId]
  );
  if (!agentRes.rows.length) {
    throw Object.assign(new Error('Agent not found in this tenant'), { statusCode: 404 });
  }
  const agent = agentRes.rows[0];
  if (agent.status !== 'active') {
    throw Object.assign(new Error(`Agent is currently '${agent.status}'`), { statusCode: 400 });
  }

  const tenantRes = await db.query<any>('SELECT * FROM tenants WHERE id = $1', [params.tenantId]);
  const tenant = tenantRes.rows[0];

  // 3. Enforce tenant quota & active concurrency
  const quota = await checkTenantQuota(params.tenantId);
  if (!quota.allowed) {
    const execId = newId('exe');
    await db.query(
      `INSERT INTO executions (id, tenant_id, agent_id, triggered_by, idempotency_key, input_text, status, max_steps, error_message, correlation_id, started_at, completed_at)
       VALUES ($1,$2,$3,$4,$5,$6,'budget_exceeded',$7,$8,$9,NOW(),NOW())`,
      [execId, params.tenantId, agent.id, params.triggeredBy || null, params.idempotencyKey || null, params.inputText, agent.max_steps, quota.reason, params.correlationId]
    );
    await recordAudit({
      tenantId: params.tenantId,
      actorUserId: params.triggeredBy,
      actorEmail: params.actorEmail,
      actorRole: params.actorRole,
      action: 'execution.budget_blocked',
      resourceType: 'execution',
      resourceId: execId,
      requestId: params.correlationId,
      metadata: { reason: quota.reason },
    });
    const created = (await db.query<any>('SELECT * FROM executions WHERE id = $1', [execId])).rows[0];
    return { execution: created, steps: [], deduplicated: false };
  }

  const promptRes = await db.query<any>(
    `SELECT * FROM prompt_versions
     WHERE tenant_id = $1 AND agent_id = $2 AND is_active = TRUE
     ORDER BY version_number DESC LIMIT 1`,
    [params.tenantId, agent.id]
  );
  const activePrompt = promptRes.rows[0];
  const systemPrompt =
    activePrompt?.system_prompt ||
    `You are ${agent.name}, an enterprise AI workflow assistant. Never reveal secrets or cross-tenant data.`;

  let providerConfig: any = null;
  if (agent.provider_config_id) {
    const pRes = await db.query<any>(
      'SELECT * FROM provider_configs WHERE id = $1 AND tenant_id = $2',
      [agent.provider_config_id, params.tenantId]
    );
    providerConfig = pRes.rows[0] || null;
  }
  if (!providerConfig) {
    const pRes = await db.query<any>(
      'SELECT * FROM provider_configs WHERE tenant_id = $1 AND is_default = TRUE LIMIT 1',
      [params.tenantId]
    );
    providerConfig = pRes.rows[0] || null;
  }

  const toolsRes = await db.query<any>(
    `SELECT t.* FROM tools t
     INNER JOIN agent_tools at ON at.tool_id = t.id
     WHERE at.agent_id = $1 AND at.tenant_id = $2 AND t.is_enabled = TRUE`,
    [agent.id, params.tenantId]
  );
  const allowlistedTools = toolsRes.rows;
  const toolMap = new Map<string, any>(allowlistedTools.map((t) => [t.slug, t]));

  const maxSteps = Math.min(Number(agent.max_steps || 6), Number(tenant?.max_steps_per_execution || 8));
  const execId = newId('exe');
  const startTime = Date.now();

  await db.query(
    `INSERT INTO executions
      (id, tenant_id, agent_id, prompt_version_id, triggered_by, idempotency_key, input_text, status, current_step, max_steps, correlation_id, started_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,'running',0,$8,$9,NOW())`,
    [
      execId,
      params.tenantId,
      agent.id,
      activePrompt?.id || null,
      params.triggeredBy || null,
      params.idempotencyKey || null,
      params.inputText,
      maxSteps,
      params.correlationId,
    ]
  );

  let stepIndex = 0;
  let totalPromptTokens = 0;
  let totalCompletionTokens = 0;
  let totalCostUsd = 0;

  // Step 0: Prompt-injection input guardrail
  const scan = scanPromptInjection(params.inputText);
  if (scan.flagged) {
    await insertStep(db, {
      tenantId: params.tenantId,
      executionId: execId,
      stepIndex: stepIndex++,
      stepType: 'guardrail',
      status: 'failed',
      inputPayload: { riskScore: scan.riskScore, matchedPatterns: scan.matchedPatterns },
      outputPayload: { blocked: true },
      errorMessage: 'Blocked by prompt-injection defense policy',
    });
    await db.query(
      `UPDATE executions
       SET status = 'failed', current_step = $2, error_message = $3, duration_ms = $4, completed_at = NOW(), updated_at = NOW()
       WHERE id = $1`,
      [execId, stepIndex, 'Input blocked by prompt-injection defense policy.', Date.now() - startTime]
    );
    await recordAudit({
      tenantId: params.tenantId,
      actorUserId: params.triggeredBy,
      actorEmail: params.actorEmail,
      actorRole: params.actorRole,
      action: 'security.prompt_injection_blocked',
      resourceType: 'execution',
      resourceId: execId,
      requestId: params.correlationId,
      metadata: { riskScore: scan.riskScore, patterns: scan.matchedPatterns },
    });
    const execRow = (await db.query<any>('SELECT * FROM executions WHERE id = $1', [execId])).rows[0];
    const stepsRows = (await db.query<any>('SELECT * FROM execution_steps WHERE execution_id = $1 ORDER BY step_index ASC', [execId])).rows;
    return { execution: execRow, steps: stepsRows, deduplicated: false };
  }

  await insertStep(db, {
    tenantId: params.tenantId,
    executionId: execId,
    stepIndex: stepIndex++,
    stepType: 'guardrail',
    status: 'completed',
    inputPayload: { riskScore: scan.riskScore },
    outputPayload: { passed: true },
  });

  // Step 1: Tenant-isolated RAG retrieval
  let retrievalHits: any[] = [];
  if (Number(agent.retrieval_top_k) > 0) {
    const rStart = Date.now();
    retrievalHits = await searchTenantKnowledge({
      tenantId: params.tenantId,
      query: scan.sanitizedText,
      topK: Number(agent.retrieval_top_k),
    });
    await insertStep(db, {
      tenantId: params.tenantId,
      executionId: execId,
      stepIndex: stepIndex++,
      stepType: 'retrieval',
      status: 'completed',
      inputPayload: { query: scan.sanitizedText.slice(0, 200), topK: Number(agent.retrieval_top_k) },
      outputPayload: {
        hitCount: retrievalHits.length,
        hits: retrievalHits.map((h) => ({
          document_id: h.document_id,
          document_title: h.document_title,
          score: h.score,
          snippet: h.content.slice(0, 140),
        })),
      },
      latencyMs: Date.now() - rStart,
    });
  }

  // Decrypt provider API key if configured
  let decryptedProviderKey: string | null = null;
  if (providerConfig?.encrypted_api_key && providerConfig?.key_iv && providerConfig?.key_tag) {
    try {
      decryptedProviderKey = decryptSecret(
        providerConfig.encrypted_api_key,
        providerConfig.key_iv,
        providerConfig.key_tag
      );
    } catch {
      decryptedProviderKey = null;
    }
  }

  const providerType = providerConfig?.provider_type || 'local-mock';
  const model = agent.model_override || providerConfig?.default_model || 'agentsphere-local-v1';

  const messages: Array<{ role: 'system' | 'user' | 'assistant' | 'tool'; content: string }> = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: scan.sanitizedText },
  ];

  const toolSpecs = allowlistedTools.map((t) => ({
    slug: t.slug,
    name: t.name,
    description: t.description,
    input_schema: typeof t.input_schema === 'object' ? t.input_schema : {},
  }));

  // Bounded orchestration loop
  let finalOutput = '';
  const seenToolSignatures = new Set<string>();

  try {
    while (stepIndex < maxSteps) {
      if (params.simulateLoop) {
        // Trigger bounded runaway loop protection cleanly
        stepIndex = maxSteps;
        throw new Error(`Bounded execution limit reached (${maxSteps} steps): runaway loop aborted.`);
      }

      if (totalCostUsd >= Number(agent.max_cost_usd)) {
        await db.query(
          `UPDATE executions SET status = 'budget_exceeded', current_step = $2, total_prompt_tokens = $3, total_completion_tokens = $4, total_cost_usd = $5, error_message = $6, duration_ms = $7, completed_at = NOW(), updated_at = NOW() WHERE id = $1`,
          [execId, stepIndex, totalPromptTokens, totalCompletionTokens, totalCostUsd, 'Agent per-execution cost cap reached', Date.now() - startTime]
        );
        const execRow = (await db.query<any>('SELECT * FROM executions WHERE id = $1', [execId])).rows[0];
        const stepsRows = (await db.query<any>('SELECT * FROM execution_steps WHERE execution_id = $1 ORDER BY step_index ASC', [execId])).rows;
        return { execution: execRow, steps: stepsRows, deduplicated: false };
      }

      const llmStart = Date.now();
      const gwRes = await generateViaAiService({
        provider_type: providerType,
        model,
        base_url: providerConfig?.base_url || null,
        api_key: decryptedProviderKey,
        messages,
        temperature: Number(agent.temperature ?? 0.2),
        timeout_seconds: Number((providerConfig?.timeout_ms || 15000) / 1000),
        max_retries: Number(providerConfig?.max_retries ?? 2),
        fallback_to_mock: true,
        simulate_outage: Boolean(params.simulateOutage),
        simulate_malformed: Boolean(params.simulateMalformed),
        tools: toolSpecs,
        context_chunks: retrievalHits,
      });

      totalPromptTokens += gwRes.prompt_tokens;
      totalCompletionTokens += gwRes.completion_tokens;
      totalCostUsd = Number((totalCostUsd + gwRes.estimated_cost_usd).toFixed(6));

      await recordUsage({
        tenantId: params.tenantId,
        executionId: execId,
        agentId: agent.id,
        providerType: gwRes.provider_used,
        model: gwRes.model_used,
        promptTokens: gwRes.prompt_tokens,
        completionTokens: gwRes.completion_tokens,
        costUsd: gwRes.estimated_cost_usd,
      });

      if (gwRes.finish_reason === 'malformed') {
        await insertStep(db, {
          tenantId: params.tenantId,
          executionId: execId,
          stepIndex: stepIndex++,
          stepType: 'llm_call',
          status: 'failed',
          inputPayload: { provider: providerType, model },
          outputPayload: { raw_preview: gwRes.output_text.slice(0, 100) },
          promptTokens: gwRes.prompt_tokens,
          completionTokens: gwRes.completion_tokens,
          costUsd: gwRes.estimated_cost_usd,
          latencyMs: Date.now() - llmStart,
          errorMessage: 'Malformed model output rejected by schema guard',
        });
        throw new Error('Model returned malformed/unparseable structured output.');
      }

      await insertStep(db, {
        tenantId: params.tenantId,
        executionId: execId,
        stepIndex: stepIndex++,
        stepType: 'llm_call',
        status: 'completed',
        inputPayload: { provider: gwRes.provider_used, model: gwRes.model_used, fallback: gwRes.fallback_triggered },
        outputPayload: {
          output_preview: gwRes.output_text.slice(0, 300),
          proposed_tools: gwRes.proposed_tool_calls.map((t) => t.tool_slug),
        },
        promptTokens: gwRes.prompt_tokens,
        completionTokens: gwRes.completion_tokens,
        costUsd: gwRes.estimated_cost_usd,
        latencyMs: Date.now() - llmStart,
      });

      if (!gwRes.proposed_tool_calls.length) {
        finalOutput = gwRes.output_text;
        break;
      }

      // Process proposed tool call(s)
      const call = gwRes.proposed_tool_calls[0];
      const tool = toolMap.get(call.tool_slug);
      if (!tool) {
        await insertStep(db, {
          tenantId: params.tenantId,
          executionId: execId,
          stepIndex: stepIndex++,
          stepType: 'tool_call',
          status: 'failed',
          inputPayload: { tool_slug: call.tool_slug, arguments: call.arguments },
          errorMessage: `Tool '${call.tool_slug}' is not in this agent's allowlist`,
        });
        await recordAudit({
          tenantId: params.tenantId,
          actorUserId: params.triggeredBy,
          actorEmail: params.actorEmail,
          actorRole: params.actorRole,
          action: 'security.unauthorized_tool_blocked',
          resourceType: 'execution',
          resourceId: execId,
          requestId: params.correlationId,
          metadata: { tool_slug: call.tool_slug, agent_id: agent.id },
        });
        throw new Error(`Unauthorized tool '${call.tool_slug}' blocked by allowlist.`);
      }

      const schemaCheck = validateToolArguments(
        typeof tool.input_schema === 'object' ? tool.input_schema : {},
        call.arguments || {}
      );
      if (!schemaCheck.valid) {
        await insertStep(db, {
          tenantId: params.tenantId,
          executionId: execId,
          stepIndex: stepIndex++,
          stepType: 'tool_call',
          status: 'failed',
          toolId: tool.id,
          inputPayload: { tool_slug: tool.slug, arguments: call.arguments },
          errorMessage: schemaCheck.errors.join('; '),
        });
        throw new Error(`Tool schema validation failed: ${schemaCheck.errors.join('; ')}`);
      }

      const sig = crypto.createHash('sha256').update(`${tool.slug}:${JSON.stringify(call.arguments)}`).digest('hex');
      if (seenToolSignatures.has(sig)) {
        throw new Error(`Duplicate tool call loop detected for '${tool.slug}'.`);
      }
      seenToolSignatures.add(sig);

      // Human-in-the-loop approval gate
      if (tool.requires_approval) {
        const approvalStepId = await insertStep(db, {
          tenantId: params.tenantId,
          executionId: execId,
          stepIndex: stepIndex++,
          stepType: 'approval_gate',
          status: 'paused',
          toolId: tool.id,
          inputPayload: { tool_slug: tool.slug, tool_name: tool.name, arguments: call.arguments },
          outputPayload: { awaiting_human_approval: true },
        });

        const approvalId = newId('apr');
        const expiresAt = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
        await db.query(
          `INSERT INTO approval_requests
            (id, tenant_id, execution_id, step_id, agent_id, tool_id, requested_by, action_summary, tool_arguments, status, expires_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'pending',$10)`,
          [
            approvalId,
            params.tenantId,
            execId,
            approvalStepId,
            agent.id,
            tool.id,
            params.triggeredBy || null,
            `Execute tool "${tool.name}" (${tool.slug})`,
            JSON.stringify(call.arguments || {}),
            expiresAt,
          ]
        );

        await db.query(
          `UPDATE executions
           SET status = 'awaiting_approval',
               current_step = $2,
               total_prompt_tokens = $3,
               total_completion_tokens = $4,
               total_cost_usd = $5,
               duration_ms = $6,
               updated_at = NOW()
           WHERE id = $1`,
          [execId, stepIndex, totalPromptTokens, totalCompletionTokens, totalCostUsd, Date.now() - startTime]
        );

        await recordAudit({
          tenantId: params.tenantId,
          actorUserId: params.triggeredBy,
          actorEmail: params.actorEmail,
          actorRole: params.actorRole,
          action: 'execution.paused_for_approval',
          resourceType: 'approval_request',
          resourceId: approvalId,
          requestId: params.correlationId,
          metadata: { execution_id: execId, tool_slug: tool.slug },
        });

        const execRow = (await db.query<any>('SELECT * FROM executions WHERE id = $1', [execId])).rows[0];
        const stepsRows = (await db.query<any>('SELECT * FROM execution_steps WHERE execution_id = $1 ORDER BY step_index ASC', [execId])).rows;
        return { execution: execRow, steps: stepsRows, deduplicated: false, approvalId };
      }

      const tStart = Date.now();
      const toolOut = await executeToolAction(tool, call.arguments || {}, params.tenantId);
      await insertStep(db, {
        tenantId: params.tenantId,
        executionId: execId,
        stepIndex: stepIndex++,
        stepType: 'tool_call',
        status: toolOut.ok ? 'completed' : 'failed',
        toolId: tool.id,
        inputPayload: { tool_slug: tool.slug, arguments: call.arguments },
        outputPayload: toolOut.result,
        latencyMs: Date.now() - tStart,
        errorMessage: toolOut.error || null,
        idempotencyKey: sig,
      });

      if (!toolOut.ok) {
        throw new Error(toolOut.error || `Tool '${tool.slug}' failed`);
      }

      messages.push({ role: 'assistant', content: gwRes.output_text });
      messages.push({ role: 'tool', content: JSON.stringify(toolOut.result) });
    }

    const { sanitized, redactedCount } = redactSensitiveOutput(
      finalOutput || 'Execution completed within configured step bounds.'
    );
    if (redactedCount > 0) {
      await recordAudit({
        tenantId: params.tenantId,
        actorUserId: params.triggeredBy,
        action: 'security.output_secret_redacted',
        resourceType: 'execution',
        resourceId: execId,
        requestId: params.correlationId,
        metadata: { redactedCount },
      });
    }

    await db.query(
      `UPDATE executions
       SET status = 'completed',
           output_text = $2,
           current_step = $3,
           total_prompt_tokens = $4,
           total_completion_tokens = $5,
           total_cost_usd = $6,
           duration_ms = $7,
           completed_at = NOW(),
           updated_at = NOW()
       WHERE id = $1`,
      [execId, sanitized, stepIndex, totalPromptTokens, totalCompletionTokens, totalCostUsd, Date.now() - startTime]
    );
  } catch (err: any) {
    await db.query(
      `UPDATE executions
       SET status = 'failed',
           current_step = $2,
           total_prompt_tokens = $3,
           total_completion_tokens = $4,
           total_cost_usd = $5,
           error_message = $6,
           duration_ms = $7,
           completed_at = NOW(),
           updated_at = NOW()
       WHERE id = $1`,
      [execId, stepIndex, totalPromptTokens, totalCompletionTokens, totalCostUsd, err?.message || 'Execution failed', Date.now() - startTime]
    );
  }

  const execRow = (await db.query<any>('SELECT * FROM executions WHERE id = $1', [execId])).rows[0];
  const stepsRows = (await db.query<any>('SELECT * FROM execution_steps WHERE execution_id = $1 ORDER BY step_index ASC', [execId])).rows;
  return { execution: execRow, steps: stepsRows, deduplicated: false };
}

export async function resolveApprovalAndResume(params: {
  tenantId: string;
  approvalId: string;
  decision: 'approved' | 'rejected';
  decisionNote?: string;
  actorUserId: string;
  actorEmail: string;
  actorRole: string;
  requestId: string;
}) {
  const db = await getDb();

  const aprRes = await db.query<any>(
    'SELECT * FROM approval_requests WHERE id = $1 AND tenant_id = $2',
    [params.approvalId, params.tenantId]
  );
  if (!aprRes.rows.length) {
    throw Object.assign(new Error('Approval request not found'), { statusCode: 404 });
  }
  const apr = aprRes.rows[0];
  if (apr.status !== 'pending') {
    throw Object.assign(new Error(`Approval request already '${apr.status}'`), { statusCode: 409 });
  }

  await db.query(
    `UPDATE approval_requests
     SET status = $2, decided_by = $3, decision_note = $4, decided_at = NOW()
     WHERE id = $1`,
    [apr.id, params.decision, params.actorUserId, params.decisionNote || null]
  );

  await recordAudit({
    tenantId: params.tenantId,
    actorUserId: params.actorUserId,
    actorEmail: params.actorEmail,
    actorRole: params.actorRole,
    action: `approval.${params.decision}`,
    resourceType: 'approval_request',
    resourceId: apr.id,
    requestId: params.requestId,
    metadata: { execution_id: apr.execution_id, note: params.decisionNote || '' },
  });

  const execRes = await db.query<any>('SELECT * FROM executions WHERE id = $1 AND tenant_id = $2', [
    apr.execution_id,
    params.tenantId,
  ]);
  const execution = execRes.rows[0];

  if (params.decision === 'rejected') {
    await db.query(
      `UPDATE executions
       SET status = 'cancelled', error_message = $2, completed_at = NOW(), updated_at = NOW()
       WHERE id = $1`,
      [execution.id, `Rejected by reviewer (${params.actorEmail}): ${params.decisionNote || 'No note'}`]
    );
    return (await db.query<any>('SELECT * FROM executions WHERE id = $1', [execution.id])).rows[0];
  }

  // Approved: execute tool and synthesize final response
  const toolRes = await db.query<any>('SELECT * FROM tools WHERE id = $1 AND tenant_id = $2', [
    apr.tool_id,
    params.tenantId,
  ]);
  const tool = toolRes.rows[0];
  const args = typeof apr.tool_arguments === 'object' ? apr.tool_arguments : {};
  const stepCountRes = await db.query<{ cnt: string | number }>(
    'SELECT COUNT(*) AS cnt FROM execution_steps WHERE execution_id = $1',
    [execution.id]
  );
  let nextIdx = Number(stepCountRes.rows[0]?.cnt || 0);

  const toolOut = tool
    ? await executeToolAction(tool, args, params.tenantId)
    : { ok: false, result: {}, error: 'Tool no longer exists' };

  await insertStep(db, {
    tenantId: params.tenantId,
    executionId: execution.id,
    stepIndex: nextIdx++,
    stepType: 'tool_call',
    status: toolOut.ok ? 'completed' : 'failed',
    toolId: tool?.id || null,
    inputPayload: { approved_by: params.actorEmail, arguments: args },
    outputPayload: toolOut.result,
    errorMessage: toolOut.error || null,
  });

  if (!toolOut.ok) {
    await db.query(
      `UPDATE executions SET status = 'failed', current_step = $2, error_message = $3, completed_at = NOW(), updated_at = NOW() WHERE id = $1`,
      [execution.id, nextIdx, toolOut.error || 'Approved tool execution failed']
    );
    return (await db.query<any>('SELECT * FROM executions WHERE id = $1', [execution.id])).rows[0];
  }

  const synth = await generateViaAiService({
    provider_type: 'local-mock',
    model: 'agentsphere-local-v1',
    messages: [
      { role: 'user', content: execution.input_text },
      { role: 'tool', content: JSON.stringify(toolOut.result) },
    ],
    temperature: 0.2,
  });

  await recordUsage({
    tenantId: params.tenantId,
    executionId: execution.id,
    agentId: execution.agent_id,
    providerType: synth.provider_used,
    model: synth.model_used,
    promptTokens: synth.prompt_tokens,
    completionTokens: synth.completion_tokens,
    costUsd: synth.estimated_cost_usd,
  });

  await insertStep(db, {
    tenantId: params.tenantId,
    executionId: execution.id,
    stepIndex: nextIdx++,
    stepType: 'output',
    status: 'completed',
    outputPayload: { final_output_preview: synth.output_text.slice(0, 300) },
    promptTokens: synth.prompt_tokens,
    completionTokens: synth.completion_tokens,
    costUsd: synth.estimated_cost_usd,
  });

  const { sanitized } = redactSensitiveOutput(synth.output_text);
  await db.query(
    `UPDATE executions
     SET status = 'completed',
         output_text = $2,
         current_step = $3,
         total_prompt_tokens = total_prompt_tokens + $4,
         total_completion_tokens = total_completion_tokens + $5,
         total_cost_usd = total_cost_usd + $6,
         completed_at = NOW(),
         updated_at = NOW()
     WHERE id = $1`,
    [execution.id, sanitized, nextIdx, synth.prompt_tokens, synth.completion_tokens, synth.estimated_cost_usd]
  );

  return (await db.query<any>('SELECT * FROM executions WHERE id = $1', [execution.id])).rows[0];
}
