import type { AgentFeedbackMode } from "@t3tools/contracts";
import type { V2TurnStartParams__AdditionalContextEntry } from "effect-codex-app-server/schema";
import { buildRuntimeInstructions } from "@t3tools/provider-core/server/runtimeInstructions";

import { t3CodeOrchestrationSections } from "@t3tools/provider-core/server/orchestrationInstructions";

/** Codex silently truncates additionalContext values over 1,000 tokens, counted as UTF-8 bytes / 4. */
export const CODEX_ADDITIONAL_CONTEXT_VALUE_MAX_BYTES = 4_000;

export interface T3CodeToolAvailability {
  readonly browser: boolean;
  readonly device: boolean;
  readonly nativeSubagents?: boolean;
}

const normalizeAvailability = (
  availability: boolean | T3CodeToolAvailability,
): T3CodeToolAvailability =>
  typeof availability === "boolean" ? { browser: availability, device: false } : availability;

const discoveryInstructions = (
  tools: T3CodeToolAvailability,
): string => `T3 Code tools are loaded on demand. Use tool_search to find a tool by exact name or purpose, then follow its returned instructions and invoke it with tool_call. Search before using a new capability; do not dump the tool catalog. Ordinary coding needs no T3 tools.
Search covers threads, projects, worktrees, linked environments, schedules, pull requests, attachments, request_secret${tools.browser ? ", browser preview_*" : ""}${tools.device ? ", device_*" : ""}, and html_preview/html_render.
Call delegate_task and t3_thread_wait directly, never through tool_call or Code Mode. Search orchestrator_capabilities before the first delegate_task.
For credentials only the user can supply, search request_secret and use it instead of asking in chat.
${tools.browser ? "For browser tasks use T3 preview tools; search first for their operating instructions. Never use preview tools unasked to verify your edits." : ""}
${tools.device ? "For simulator/emulator interaction use T3 device tools; search first for their operating instructions." : ""}
Retrieve only task-relevant information with bounded searches and excerpts; expand a search when evidence is missing.`;

export interface CodexRuntimeInfo {
  readonly agentFeedback?: AgentFeedbackMode;
  readonly model: string;
  readonly modelName?: string | undefined;
  readonly reasoningEffort?: string | undefined;
}

/** Keep this outside collaboration mode; model-catalog mode text overrides client developer_instructions. */
export function buildCodexAdditionalContext(
  runtime: CodexRuntimeInfo,
  toolsAvailable: boolean | T3CodeToolAvailability = true,
): Record<string, V2TurnStartParams__AdditionalContextEntry> {
  const availability = normalizeAvailability(toolsAvailable);
  const tools = discoveryInstructions(availability);
  // Split values to fit per-entry caps; number keys because Codex emits them in key order.
  return {
    ...Object.fromEntries(
      t3CodeOrchestrationSections(availability.nativeSubagents)
        .slice(0, 1)
        .map((section, index) => [
          `t3_code_orchestration_${String(index + 1).padStart(2, "0")}`,
          { kind: "application" as const, value: section },
        ]),
    ),
    t3_code_runtime: {
      kind: "application",
      value: buildRuntimeInstructions({ harness: "Codex", ...runtime }),
    },
    ...(tools ? { t3_code_tools: { kind: "application", value: tools } } : {}),
  };
}
