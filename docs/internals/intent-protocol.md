# Intent-to-view protocol

This document defines the initial public contract. It is a design target for the scaffold, not a claim that packages have already been published.

## Goals

- Represent a grid view independently of any UI framework or grid library.
- Represent proposed changes as a small, serializable, closed union.
- Validate every identifier, operator, value, capability, and state revision.
- Preserve ambiguity and provider confidence without granting provider output authority.
- Make preview, audit, adapter contract testing, and undo deterministic.

## Schema and capabilities

```ts
type ColumnKind =
  | "string"
  | "number"
  | "currency"
  | "percent"
  | "date"
  | "datetime"
  | "boolean"
  | "enum";

type ColumnCapability =
  | "filter"
  | "sort"
  | "group"
  | "aggregate"
  | "show"
  | "hide"
  | "reorder"
  | "pin";

type Sensitivity = "public" | "internal" | "restricted";

interface ColumnDescriptor {
  id: string;                 // Stable host ID; never inferred from label.
  label: string;
  description?: string;       // Short, approved semantic description.
  kind: ColumnKind;
  aliases?: string[];
  capabilities: ColumnCapability[];
  allowedOperators?: FilterOperator[];
  sensitivity: Sensitivity;
  exposeToProvider?: boolean; // Defaults false for restricted columns.
  enumValues?: Array<{ id: string; label: string; aliases?: string[] }>;
}

interface ViewSchema {
  id: string;
  version: string;
  columns: ColumnDescriptor[];
}

interface ViewCapabilities {
  operations: ViewOperation["type"][];
  maxSorts?: number;
  maxGroups?: number;
  supportsAtomicApply: boolean;
  supportsSnapshotRestore: boolean;
  observesChanges: boolean;      // ADR 0009
  aggregationFunctions?: AggregationSpec["function"][]; // ADR 0030; left out: "sum" and "avg"
}
```

`enumValues` contains only values the host permits GridCue to use for resolution. Do not populate it by blindly uploading distinct values from a dataset.

## Canonical view state

```ts
type Scalar = string | number | boolean | null;

type FilterOperator =
  | "eq"
  | "neq"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "between"
  | "contains"
  | "startsWith"
  | "in"
  | "isEmpty"
  | "isNotEmpty";

interface FilterPredicate {
  id: string;
  type: "predicate";
  columnId: string;
  operator: FilterOperator;
  value?: Scalar | Scalar[] | { min: Scalar; max: Scalar };
}

interface FilterGroup {
  id: string;
  type: "group";
  combinator: "and" | "or";
  children: Array<FilterPredicate | FilterGroup>;
}

interface SortSpec {
  columnId: string;
  direction: "asc" | "desc";
}

interface AggregationSpec {
  columnId: string;
  function: "sum" | "avg" | "min" | "max" | "count";
}

interface ViewState {
  visibleColumnIds: string[];
  columnOrder: string[];
  pinnedColumnIds: { start: string[]; end: string[] };
  filters: FilterGroup | null;
  sorts: SortSpec[];
  groupBy: string[];
  aggregations: AggregationSpec[];
  density: "compact" | "comfortable" | "spacious";
}

interface VersionedViewState {
  revision: string;
  state: ViewState;
}
```

Adapters may support only a subset. Their capability declaration determines what can compile into an applicable plan.

## Operations

```ts
type ViewOperation =
  | {
      type: "filter.add";
      predicate: FilterPredicate;
      combineWith: "and" | "or";
    }
  | { type: "filter.clear" }
  | { type: "sort.set"; sorts: SortSpec[] }
  | { type: "group.set"; columnIds: string[] }
  | { type: "columns.show"; columnIds: string[] }
  | { type: "columns.hide"; columnIds: string[] }
  | { type: "columns.order"; columnIds: string[] }
  | {
      type: "columns.pin";
      columnIds: string[];
      position: "start" | "end" | "none";
    }
  | { type: "aggregation.set"; aggregations: AggregationSpec[] }
  | {
      type: "density.set";
      density: ViewState["density"];
    }
  | { type: "view.reset" };
```

The first implementation supports the MVP subset named in the approved build spec under `docs/superpowers/specs/`. `columns.pin`, `density.set` and `aggregation.set` are reached by code that reads a closed list of words (ADR 0028), not by an Operation Family, so the protocol stays at 0.1 and the provider request does not change. An adapter lists them only when the Host's `renders` option says its table draws them (ADR 0029). A request for one the adapter doesn't list ends in a Clarification with no choices, "This grid can't pin columns.", "This grid can't change its density." or "This grid can't show totals.", and nothing in the request applies. A plan that holds one fails validation with `PLAN_OPERATION_UNSUPPORTED`. `columns.pin` removes a column from both lists before it adds it, so a column is pinned once.

An adapter may also leave out an MVP operation, as a Query Adapter's `without` does. The provider is still offered that operation's Operation Family, for every MVP operation but grouping, so the request is read exactly as on a grid that lists it. Code then ends a request that asks for the change in a Clarification with no choices, such as "This grid can't sort rows.", and nothing in the request applies (ADR 0032). Leaving the family out instead would let another family win the same words. Grouping is the exception: on a grid without `group.set` the provider is not offered it, and code reads the grouping words (more grids spec, 5.3).

`aggregation.set` carries the view's whole list of totals: a new total is added to the list, so a total on another column never goes unless a request removes it, and an empty list is "Remove the totals". A column holds one total at a time. Only a sum and an average are applied (ADR 0030). `min`, `max` and `count` stay valid in the protocol, no request produces them, and an adapter says which functions it applies with `ViewCapabilities.aggregationFunctions`, which defaults to a sum and an average. A declared operation an adapter doesn't apply is not silently dropped: its plan fails validation.

Operation order is significant during compilation and preview, but the validator calculates one final state and the adapter applies it atomically.

## Plan

```ts
type ResolutionStatus =
  | "ready"
  | "needs_clarification"
  | "unsupported";

interface DecisionEvidence {
  key: string;
  selectedId?: string;
  confidence?: number;
  source: "deterministic" | "provider" | "host" | "user";
}

interface Clarification {
  id: string;
  prompt: string;
  options?: Array<{ id: string; label: string }>;
  required: true;
}

interface ViewPlan {
  protocolVersion: "0.1";
  id: string;
  baseRevision: string;
  source: {
    channel: "typed" | "dictated" | "api";
    text?: string; // May be omitted from persisted/audit representations.
  };
  status: ResolutionStatus;
  operations: ViewOperation[];
  confidence?: number;
  evidence: DecisionEvidence[];
  clarifications: Clarification[];
  unsupportedSegments: Array<{
    text?: string;
    category: "data_mutation" | "workflow_action" | "navigation" | "export" | "restricted_column" | "unknown";
  }>;
}
```

Only a plan with `status: "ready"`, no clarifications, no unsupported segments, a current `baseRevision`, and a successful validation result can be branded as `ApplicableViewPlan` inside core. External callers cannot create that brand by type assertion; runtime validation produces it.

## Validation invariants

Before preview and again before apply:

1. Protocol, schema, and state shapes pass runtime validation.
2. `baseRevision` equals the adapter's current revision.
3. Every operation is declared by adapter capabilities.
4. Every column ID exists and permits that operation.
5. Every operator is legal for the column kind and host policy.
6. Every value has the required type and, for closed enums, resolves to an approved ID.
7. Cardinality limits for sorting/grouping are respected.
8. The plan contains no clarification or unsupported segment.
9. The resulting state is internally consistent: no duplicate order IDs, missing visible columns, or two totals on one column (`PLAN_INCONSISTENT_STATE`). On an adapter that lists `aggregation.set`, a plan that groups or sets totals may not leave a total on a column the view groups by, where a group row shows its own value (`PLAN_INCONSISTENT_STATE`). A total fits its column's kind and the adapter's functions (`PLAN_AGGREGATION_KIND`): a sum a number or currency column, an average also a percent column, and no other kind.
10. The whole plan can apply atomically.

Validation failure never mutates view state.

## Example plan

Request:

> “Only taxable accounts over $1 million, grouped by advisor, biggest first.”

Illustrative result:

```json
{
  "protocolVersion": "0.1",
  "id": "plan_01",
  "baseRevision": "view_42",
  "source": {
    "channel": "typed",
    "text": "Only taxable accounts over $1 million, grouped by advisor, biggest first."
  },
  "status": "ready",
  "operations": [
    {
      "type": "filter.add",
      "predicate": {
        "id": "filter_taxable",
        "type": "predicate",
        "columnId": "registration_type",
        "operator": "eq",
        "value": "taxable"
      },
      "combineWith": "and"
    },
    {
      "type": "filter.add",
      "predicate": {
        "id": "filter_value",
        "type": "predicate",
        "columnId": "market_value",
        "operator": "gt",
        "value": 1000000
      },
      "combineWith": "and"
    },
    {
      "type": "group.set",
      "columnIds": ["advisor_name"]
    },
    {
      "type": "sort.set",
      "sorts": [{ "columnId": "market_value", "direction": "desc" }]
    }
  ],
  "confidence": 0.94,
  "evidence": [
    {
      "key": "filter.registration.column",
      "selectedId": "registration_type",
      "confidence": 0.97,
      "source": "provider"
    },
    {
      "key": "filter.market_value.literal",
      "selectedId": "1000000",
      "source": "deterministic"
    }
  ],
  "clarifications": [],
  "unsupportedSegments": []
}
```

The preview text is generated from this validated structure, for example:

> Filter Registration Type to Taxable; filter Market Value above $1,000,000; group by Advisor; sort Market Value descending. No records will be changed.

## Ambiguity example

Request:

> “Show the big accounts.”

If the host's schema declares no House Term for `big`, the result is:

- `status: "needs_clarification"`;
- zero applicable operations;
- a bounded question such as “What minimum market value should count as big?”;
- no guessed threshold.

If the schema declares a House Term, such as Large with the alias `big` and the condition Market value above $1,000,000, code reads it before any provider call and adds each condition as a filter. The Preview names the term on each line: “Filter Market value above $1,000,000 (Large)”. The resolution request is the same with or without the term, and a provider is never sent one (ADR 0024).

## Mixed-scope example

Request:

> “Show positions above 10% and sell them.”

The filter can be understood, but `sell them` is a prohibited workflow action. The entire plan remains non-applicable with an `unsupportedSegments` entry. GridCue must not quietly apply the filter and imply that the whole request succeeded.

## Provider contract notes

Provider-specific outputs are internal. A provider returns selected candidate IDs, probabilities/confidence, and unresolved decisions. It does not return `ViewOperation` objects. This separation prevents a model response from bypassing compiler and policy logic.

Every candidate set includes an explicit escape such as `none`, `ambiguous`, or `unsupported`. A provider error, malformed response, unknown choice, or missing material decision yields a non-applicable result.

The concrete contract lives in `packages/gridcue/src/core/resolution.ts`. A `ResolutionRequest` carries the normalized clauses and their literals, the closed candidate families and columns, and a summary of the current view. It never carries rows, restricted columns, or enum values the Host did not approve. A `ResolutionResult` returns, per clause, the families it asks for, the columns it mentions in order, any enum or boolean values, an optional sort direction, and phrases that matched no column. Every pick carries a confidence between 0 and 1.

Two optional fields were added within 0.1 (ADR 0013). Providers that ignore them behave as before:

- `ResolutionRequest.clauses[].mentions`: `{ columnId, valueId? }[]`. These are the columns and enum values core already matched by a Host-declared name. A provider may skip asking about a named value. It should still score a named column, because the compiler drops a named column that the provider scores below 0.40.
- `ClauseResolution.literalColumns`: `{ literalIndex, columnId, confidence }[]`. This is the column each literal applies to, with `literalIndex` being the literal's position in `clauses[].literals`.

The fan-out (ADR 0014) adds four more optional `ClauseResolution` fields:

- `roles`: `{ columnId, family, confidence }[]`, one per column and change type.
- `kind`: `{ id, confidence }`, the main change type: one of the families, or `"none"` when the part asks for no change to the view (ADR 0041). At or above 0.6, a `"none"` keeps a part that only names a value from being read as a filter. Any other `id` is malformed.
- `adds`: a probability that a sort or grouping adds a level to the current view's.
- `outer`: `{ outerId, innerId, confidence }[]`, for parts with reversal wording.

A provider that omits any of them gets the behaviour from before the fan-out.

The resolution chassis (ADR 0015) adds these optional fields:

- `ViewSchema.rowNoun`, `ColumnDescriptor.entity` and `ColumnDescriptor.valueGroups`, which are also sent in `candidates`;
- `clauses[].mentions[].ambiguous` and `.text`, for a row or entity noun that grammar couldn't place;
- `ClauseResolution.readings`: `{ columnId, reading: "column" | "records" | "rows", confidence }[]`.

## Versioning

- Additive optional fields may remain within protocol `0.1` during pre-release development.
- Any new operation, changed operation meaning, removed field, or altered validation invariant requires an ADR and a protocol-version decision.
- Adapters declare the protocol versions they support and fail closed on unknown versions.
