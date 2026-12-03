import { type CodeRabbitConfig, type CodeRabbitContext, defineConfig } from "@coderabbitai/config";

const UNGATED_AUTHORS = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);
const isGated = ({ pr }: CodeRabbitContext) => !UNGATED_AUTHORS.has(pr?.authorAssociation ?? "");

const PACKAGE = "packages/gridcue/src";

// Each rule points CodeRabbit at the document that already states the rule, and at the paths it governs.
const DOC_RULES = [
  {
    files: "AGENTS.md",
    applyTo: `{${PACKAGE},registry,examples,apps/site}/**/*.{ts,tsx}`,
    instructions:
      "Hold changed code to the non-negotiables in AGENTS.md: view state only (never edit cells, export data, or trigger workflows); provider output is a proposal validated against the View Schema and adapter capabilities before preview and again before apply; unknown columns, operators, and values fail closed, and ambiguous requests ask rather than guess; raw row data is not sent to a provider by default; API keys never reach browser bundles, logs, examples, or fixtures. Flag any change that could apply the wrong view as a blocker.",
  },
  {
    files: "docs/internals/architecture.md",
    applyTo: `${PACKAGE}/**/*.{ts,tsx}`,
    instructions:
      "Hold changed code to the pipeline, trust boundaries, and entry points in docs/internals/architecture.md. The root entry imports no framework, bundler, grid, or provider; server-only code must never be reachable from a client entry.",
  },
  {
    files: "docs/internals/intent-protocol.md",
    applyTo: `{${PACKAGE}/core,${PACKAGE}/server,${PACKAGE}/mock,${PACKAGE}/testing}/**/*.ts`,
    instructions:
      "Hold protocol, operation, plan, and validation changes to docs/internals/intent-protocol.md. Operations use stable column ids, never display labels. Preview text is rendered deterministically from validated operations. A change to the intent protocol, the provider or adapter interfaces, or confirmation and confidence defaults needs a new ADR in docs/adr.",
  },
  {
    files: "docs/internals/product.md",
    applyTo: `{${PACKAGE}/core,${PACKAGE}/react,registry/registry}/**/*.{ts,tsx}`,
    instructions:
      "Hold interaction states, the confidence policy, and the clarification and unsupported paths to docs/internals/product.md. Every new way in needs its way out: cancel, undo, clarification, and the unsupported result.",
  },
  {
    files: "docs/adr/0009-grid-adapters-report-manual-changes.md",
    applyTo: `{${PACKAGE}/tanstack,${PACKAGE}/ag-grid,${PACKAGE}/core}/**/*.ts`,
    path: `{${PACKAGE}/tanstack,${PACKAGE}/ag-grid}/**/*.ts`,
    instructions:
      "Grid adapters must report manual changes as in docs/adr/0009-grid-adapters-report-manual-changes.md, apply a plan atomically, and reject a stale Revision. Every adapter passes the shared adapter contract suite.",
  },
  {
    files: "docs/adr/0008-built-in-plain-css-command-bar.md",
    applyTo: `{${PACKAGE}/react,registry/registry,examples}/**/*.{ts,tsx,css}`,
    instructions:
      "The built-in <GridCueBar /> and the shadcn registry components share the same hooks (docs/adr/0001 and 0008). Behaviour belongs in hooks and look in components, so a UI change reaches both. Check keyboard operation, visible focus, screen-reader labels, and status cues that don't rely on colour alone.",
  },
  {
    files: "docs/adr/0003-marketing-effects-stay-in-the-website.md",
    applyTo: `{${PACKAGE},registry}/**/*.{ts,tsx}`,
    instructions: "React Bits and other effect libraries stay in apps/site and never enter the package or the registry (docs/adr/0003).",
  },
  {
    files: "CONTEXT.md",
    applyTo: "{docs,apps/site/content,skills/gridcue,packages/gridcue}/**/*.{md,mdx}",
    instructions:
      "Use the terms defined in CONTEXT.md and flag the words it lists under Avoid. CONTEXT.md itself stays a glossary with no implementation detail.",
  },
  {
    files: "AGENTS.md",
    applyTo: "{docs/internals,docs/adr,docs/operations}/**/*.md",
    instructions:
      "Hold doc edits to the Documentation rules in AGENTS.md: internals keep only constraints a maintainer would get wrong from reading the code; an ADR is one short file per hard-to-reverse decision; when a documented decision changes, rewrite or remove the old text rather than appending a second account.",
  },
  {
    files: "docs/operations/release.md",
    applyTo: "{.github/workflows,packages/gridcue}/**/*.{yml,json}",
    path: "{.github/workflows/**,packages/gridcue/package.json}",
    instructions:
      "Hold release workflow and package manifest changes to docs/operations/release.md. Package exports stay explicit with no deep-import contracts.",
  },
  {
    files: "docs/operations/site.md",
    applyTo: "apps/site/**/*.{ts,tsx,json,jsonc,toml}",
    instructions: "Hold Site build and deploy changes to docs/operations/site.md. The Site is static on Workers assets (docs/adr/0016).",
  },
  {
    files: ".github/SECURITY.md",
    applyTo: `{${PACKAGE}/server,scripts}/**/*.{ts,mjs}`,
    instructions:
      "Check Server Handler, provider transport, and bundle-check changes against .github/SECURITY.md. Treat Utterances, schema descriptions, aliases, and enum labels as untrusted input.",
  },
] as const;

export default defineConfig(
  (ctx): CodeRabbitConfig => ({
    reviews: {
      high_level_summary: false,
      review_status: false,
      request_changes_workflow: false,
      allow_author_approval: !isGated(ctx),
      auto_review: {
        enabled: true,
      },
      pre_merge_checks: {
        docstrings: { mode: "off" },
        override_requested_reviewers_only: isGated(ctx),
      },
      path_instructions: [
        ...DOC_RULES.map((rule) => ({
          path: "path" in rule ? rule.path : rule.applyTo,
          instructions: rule.instructions,
        })),
        {
          path: "evals/**/*.jsonl",
          instructions:
            "Eval cases are synthetic data only. Flag a changed expected label on an existing case unless the PR states why the old label was wrong; a relabel must never lower the bar to make a run pass. evals/payloads.jsonl is the payload pin (evals/payloads.ts): a changed record needs the PR to say why the provider request changes. evals/previews.jsonl keeps each Preview as first recorded: a changed Preview belongs in CHANGED in evals/previews.test.ts, not in an edited record.",
        },
        {
          path: "**/*.test.{ts,tsx}",
          instructions:
            "Provider tests use a mocked transport. Live Jev tests need an explicit command and JEV_API_KEY, and skip cleanly without it. Request new tests only for a real gap in behaviour, not for coverage alone.",
        },
      ],
    },
    knowledge_base: {
      code_guidelines: {
        filePatterns: DOC_RULES.map(({ files, applyTo }) => ({ files, applyTo })),
      },
    },
  }),
);
