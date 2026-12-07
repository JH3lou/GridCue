import { type GridAdapter, operationsAskedFor } from "./adapter";
import { type CodeReadFilter, readCodeFilters } from "./code-read";
import { isExposed, operatorsFor } from "./columns";
import { type ConfidencePolicy, compile } from "./compile";
import { calendarZone, todayIn } from "./dates";
import { GridCueError, type Issue, isGridCueError } from "./errors";
import { indexLocalValues, type LocalValueColumn, type LocalValueIndex, type LocalValuesPart, readLocalValueParts } from "./local-values";
import { type Mention, matchMentions } from "./mentions";
import { type NormalizedInput, normalize, withoutNamedSizes } from "./normalize";
import { screenRestricted } from "./policy";
import { type AuditEvent, type AuditPolicy, type Preview, renderPreview, toAuditEvent } from "./preview";
import type { FilterGroup, VersionedViewState, ViewPlan, ViewSchema } from "./protocol";
import { buildResolutionRequest, type IntentProvider, MAX_UTTERANCE_LENGTH, ResolutionResult } from "./resolution";
import { type ApplicableViewPlan, resultingState, validatePlan } from "./validate";

export type InteractionStatus = "idle" | "resolving" | "ready" | "needs_clarification" | "unsupported" | "applying" | "applied" | "error";

export interface ControllerState {
  status: InteractionStatus;
  utterance: string;
  plan: ViewPlan | null;
  preview: Preview | null;
  /** A short, user-facing message for the current status. */
  message: string | null;
  issues: Issue[];
  canUndo: boolean;
}

/**
 * Where GridCue reads Local Values from (named filters spec, 5.4; ADR 0025): for each text column the Host names, a
 * function that returns that column's values from the grid's own rows. For a grid that pages, that is the Host's own
 * list, not the page. GridCue calls each function when a request is made, in the User's browser, and keeps its index
 * while the function returns the same array, so a Host returns a new array when its values change: a change made in
 * place to the same array is not seen. Nothing about the values is sent to an Intent Provider.
 */
export type LocalValues = Record<string, () => readonly unknown[]>;

export interface GridCueOptions {
  adapter: GridAdapter;
  provider: IntentProvider;
  /** Defaults to the adapter's schema. Its Calendar must be the one the grid filters rows with. */
  schema?: ViewSchema;
  confidence?: ConfidencePolicy;
  audit?: { onEvent: (event: AuditEvent) => void; policy?: AuditPolicy };
  /** The longest request the Controller accepts, in characters. Default 500; at most 2000, the protocol's limit. */
  maxUtteranceLength?: number;
  /**
   * How long a provider may take before GridCue gives up and returns to idle with the request kept. Default 8000 ms;
   * 0 turns the limit off. A live Jev call once hung for 78 s through the SDK's own retries (v1 grill, Q1).
   */
  providerTimeoutMs?: number;
  /**
   * Local Values, off unless set: a function for each text column whose values GridCue may read in the browser. Each
   * column must be a text column that is exposed, not restricted, and may be filtered to exact text (its operators
   * include "eq" and "in"); anything else throws `INPUT_CONFIG` here. A function that throws stops the request with `INPUT_LOCAL_VALUES`, and the view doesn't
   * change. A whole value in a request is read as an exact filter; one word of a value only ever asks.
   */
  localValues?: LocalValues;
  /**
   * The clock date words are read with (named filters spec, 5.5; ADR 0026): "last 90 days" is worked out from today in
   * the Calendar's time zone, once, when the request is made, and the view keeps the two days. Defaults to the system
   * clock; tests pass a fixed one. It is called only for a request that holds a relative date form. One that throws, or
   * returns anything but a valid `Date`, stops the request with `INPUT_CLOCK`, and the view doesn't change.
   */
  now?: () => Date;
}

export interface GridCueController {
  getState(): ControllerState;
  subscribe(listener: () => void): () => void;
  propose(text: string, options?: { channel?: ViewPlan["source"]["channel"] }): Promise<ViewPlan | null>;
  answer(clarificationId: string, optionId: string): ViewPlan | null;
  apply(): Promise<boolean>;
  cancel(): void;
  undo(): Promise<boolean>;
  dispose(): void;
}

/** Matches the largest request the resolution protocol accepts. */
const MAX_CLAUSES = 12;

const IDLE: ControllerState = { status: "idle", utterance: "", plan: null, preview: null, message: null, issues: [], canUndo: false };

const unsupportedMessage = (plan: ViewPlan): string => {
  const segment = plan.unsupportedSegments[0];
  if (!segment) return "That request can't be applied.";
  if (segment.category === "restricted_column") return "That request mentions a restricted column, so GridCue can't use it.";
  return `GridCue only changes how the table looks, so it can't do “${segment.text ?? "that"}”. Remove that part to continue.`;
};

/** The message a request ends with when a Local Values function throws (spec 5.4). */
const LOCAL_VALUES_FAILED = "Couldn't read this grid's values. The view hasn't changed.";
/** The message a request ends with when the clock throws or gives no valid time (spec 5.5). */
const CLOCK_FAILED = "Couldn't read today's date. The view hasn't changed.";

/**
 * Today in a time zone, from a clock (spec 5.5). Throws `INPUT_CLOCK` when the clock throws, or gives anything but a
 * valid `Date` in the years 0001 to 9999.
 */
const todayFrom = (now: () => Date, timeZone: string): string => {
  try {
    const at = now();
    if (!(at instanceof Date) || Number.isNaN(at.getTime())) throw new Error("Not a time.");
    return todayIn(at, timeZone);
  } catch {
    throw new GridCueError("INPUT_CLOCK", CLOCK_FAILED);
  }
};

/**
 * Checks `localValues` when the Controller is made (spec 5.4): a function for each column, and each column a text
 * column of the schema that is exposed, not restricted, and may be filtered to exact text ("eq" and "in"). Returns the
 * columns in the order given.
 */
const localValueSources = (localValues: unknown, schema: ViewSchema): Array<{ columnId: string; read: () => readonly unknown[] }> => {
  if (localValues === undefined) return [];
  // A plain object only: a Map, an array or a class instance would read as no columns, and turn the feature off unseen.
  const plain =
    typeof localValues === "object" && localValues !== null && [Object.prototype, null].includes(Object.getPrototypeOf(localValues));
  if (!plain) {
    throw new GridCueError("INPUT_CONFIG", "localValues must be an object with a function for each column.");
  }
  return Object.entries(localValues).map(([columnId, read]) => {
    const column = schema.columns.find((c) => c.id === columnId);
    if (!column) throw new GridCueError("INPUT_CONFIG", `localValues names “${columnId}”, which is not a column of this grid.`);
    if (column.sensitivity === "restricted")
      throw new GridCueError("INPUT_CONFIG", `localValues can't read ${column.label}: it is restricted.`);
    if (!isExposed(column)) throw new GridCueError("INPUT_CONFIG", `localValues can't read ${column.label}: it is not exposed.`);
    if (column.kind !== "string")
      throw new GridCueError("INPUT_CONFIG", `localValues can read only text columns, and ${column.label} isn't one.`);
    if (!column.capabilities.includes("filter")) {
      throw new GridCueError("INPUT_CONFIG", `localValues can't read ${column.label}: it may not be filtered.`);
    }
    // A value is read as an exact filter, and several as one "any of" filter. A column the Host limits to other
    // operators ("contains" alone) could never take one, and every name would end in a question.
    const allowed = operatorsFor(column);
    if (!allowed.includes("eq") || !allowed.includes("in")) {
      throw new GridCueError(
        "INPUT_CONFIG",
        `localValues can't read ${column.label}: a value is filtered as exact text, and its allowedOperators leave out “eq” or “in”.`,
      );
    }
    if (typeof read !== "function") throw new GridCueError("INPUT_CONFIG", `localValues needs a function for ${column.label}.`);
    return { columnId, read: read as () => readonly unknown[] };
  });
};

/** The one object a Host creates to wire a grid to GridCue. */
export const createGridCue = (options: GridCueOptions): GridCueController => {
  const { adapter, provider } = options;
  const schema = options.schema ?? adapter.getSchema();
  const maxLength = options.maxUtteranceLength ?? 500;
  // The protocol caps an Utterance at 2000 characters, so a larger limit would only fail later, at the Server Handler.
  if (maxLength > MAX_UTTERANCE_LENGTH) {
    throw new GridCueError("INPUT_CONFIG", `maxUtteranceLength can be at most ${MAX_UTTERANCE_LENGTH}.`);
  }
  const sources = localValueSources(options.localValues, schema);
  if (options.now !== undefined && typeof options.now !== "function") {
    throw new GridCueError("INPUT_CONFIG", "now must be a function that returns the current time.");
  }
  const now = options.now ?? (() => new Date());
  // Each column's index, kept while its function returns the same array.
  const indexes = new Map<string, { values: readonly unknown[]; index: LocalValueIndex }>();
  /**
   * Every column's Local Values, read now and indexed. Throws when a function throws or returns something other than
   * an array, and then keeps no index from this call: GridCue never reads a request with half its values.
   */
  const readLocalValues = (): LocalValueColumn[] => {
    const read = sources.map(({ columnId, read }) => {
      const values = read();
      if (!Array.isArray(values)) throw new Error("Not an array.");
      const kept = indexes.get(columnId);
      return { columnId, values, index: kept && kept.values === values ? kept.index : indexLocalValues(values) };
    });
    for (const { columnId, values, index } of read) indexes.set(columnId, { values, index });
    return read.map(({ columnId, index }) => ({ columnId, index }));
  };
  const providerTimeoutMs = options.providerTimeoutMs ?? 8000;
  let state: ControllerState = IDLE;
  let inflight: AbortController | null = null;
  let session: {
    input: NormalizedInput;
    resolution: ResolutionResult;
    base: VersionedViewState;
    channel: ViewPlan["source"]["channel"];
    answers: Record<string, string>;
    restricted: ReturnType<typeof screenRestricted>;
    mentions: Mention[];
    codeRead: CodeReadFilter[];
    localValues: LocalValuesPart[];
  } | null = null;
  let applicable: ApplicableViewPlan | null = null;
  // Every applied plan can be undone, newest first. An entry is undoable while the grid still shows what that plan
  // produced (its revision); a manual change in between ends the chain there (user feedback on the live demo).
  type UndoEntry = { before: VersionedViewState; appliedRevision: string; plan: ViewPlan };
  const undoStack: UndoEntry[] = [];
  const MAX_UNDO = 20;
  let undoing: Promise<boolean> | null = null;
  let ids = 0;
  const listeners = new Set<() => void>();

  const set = (next: Partial<ControllerState>) => {
    // A grid that can't be read can't be undone either; reading it must never break a state update.
    let revision: string | undefined;
    try {
      revision = adapter.getState().revision;
    } catch {
      revision = undefined;
    }
    const top = undoStack.at(-1);
    state = { ...state, ...next, canUndo: top !== undefined && revision === top.appliedRevision };
    for (const l of listeners) l();
  };
  const audit = (plan: ViewPlan, outcome: Parameters<typeof toAuditEvent>[1], extra?: Parameters<typeof toAuditEvent>[3]) =>
    options.audit?.onEvent(toAuditEvent(plan, outcome, options.audit.policy, extra, options.confidence));

  const unsubscribeAdapter = adapter.subscribe(() => set({}));

  const present = (): ViewPlan => {
    if (!session) throw new Error("No active request.");
    const { operations, aggregationFunctions } = adapter.getCapabilities();
    const plan = compile({
      input: session.input,
      resolution: session.resolution,
      schema,
      state: session.base.state,
      baseRevision: session.base.revision,
      channel: session.channel,
      text: state.utterance,
      restricted: session.restricted,
      mentions: session.mentions,
      codeRead: session.codeRead,
      localValues: session.localValues,
      answers: session.answers,
      operations,
      ...(aggregationFunctions ? { aggregationFunctions } : {}),
      defaultState: adapter.getDefaultState(),
      ...(options.confidence ? { confidence: options.confidence } : {}),
      newId: (prefix) => `${prefix}_${++ids}`,
    });
    applicable = null;
    const preview = plan.operations.length > 0 ? renderPreview(plan, schema, session.base.state) : null;
    if (plan.status === "ready") {
      const result = validatePlan(plan, {
        schema,
        capabilities: adapter.getCapabilities(),
        current: session.base,
        defaultState: adapter.getDefaultState(),
      });
      if (result.ok) {
        applicable = result.plan;
        set({ status: "ready", plan, preview, message: null, issues: [] });
      } else {
        set({
          status: "unsupported",
          plan,
          preview,
          message: result.issues[0]?.message ?? "That change isn't allowed here.",
          issues: result.issues,
        });
      }
    } else if (plan.status === "needs_clarification") {
      set({ status: "needs_clarification", plan, preview: null, message: plan.clarifications[0]?.prompt ?? null, issues: [] });
    } else {
      set({ status: "unsupported", plan, preview, message: unsupportedMessage(plan), issues: [] });
    }
    return plan;
  };

  const undoOnce = async (): Promise<boolean> => {
    const entry = undoStack.at(-1);
    if (!entry) return false;
    let current: VersionedViewState;
    try {
      current = adapter.getState();
    } catch {
      set({
        status: "error",
        message: "The grid couldn't undo that change.",
        issues: [{ code: "ADAPTER_FAILED", message: "The grid couldn't undo that change." }],
      });
      return false;
    }
    if (current.revision !== entry.appliedRevision) {
      undoStack.length = 0;
      set({
        status: "error",
        message: "The view changed after that update, so undo would erase newer changes.",
        issues: [{ code: "PLAN_STALE_REVISION", message: "Stale undo." }],
      });
      return false;
    }
    let result: Awaited<ReturnType<typeof adapter.restore>>;
    try {
      result = await adapter.restore(entry.before);
    } catch {
      undoStack.length = 0;
      set({
        status: "error",
        message: "The grid couldn't undo that change.",
        issues: [{ code: "ADAPTER_FAILED", message: "The grid couldn't undo that change." }],
      });
      return false;
    }
    undoStack.pop();
    if (!result.ok) {
      undoStack.length = 0;
      set({ status: "error", message: "Couldn't undo that change.", issues: [{ code: result.code, message: result.message }] });
      return false;
    }
    // The earlier entry stays undoable only if nothing changed the grid between the two applies: then the view
    // just restored is exactly what that earlier plan produced, now under a new revision.
    const earlier = undoStack.at(-1);
    if (earlier && earlier.appliedRevision === entry.before.revision) earlier.appliedRevision = result.state.revision;
    else undoStack.length = 0;
    audit(entry.plan, "undone", { newRevision: result.state.revision });
    set({ ...IDLE, utterance: state.utterance, message: "Change undone." });
    return true;
  };

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    async propose(text, { channel = "typed" } = {}) {
      const utterance = text.trim();
      if (!utterance) return null;
      inflight?.abort();
      if (utterance.length > maxLength) {
        set({
          ...IDLE,
          status: "error",
          utterance,
          message: `Keep requests under ${maxLength} characters.`,
          issues: [{ code: "INPUT_TOO_LONG", message: "Request too long." }],
        });
        return null;
      }
      const controller = new AbortController();
      inflight = controller;
      set({ ...IDLE, status: "resolving", utterance });
      // Past the time limit, abort and return to idle with the request kept. A newer request also aborts this one,
      // silently; only the limit reports anything.
      let expired = false;
      const timer =
        providerTimeoutMs > 0
          ? setTimeout(() => {
              expired = true;
              controller.abort();
            }, providerTimeoutMs)
          : undefined;
      const stopped = () => {
        if (expired) {
          set({
            ...IDLE,
            utterance,
            message: "That took too long. Try again.",
            issues: [{ code: "PROVIDER_TIMEOUT", message: "The provider took too long." }],
          });
        }
        return null;
      };
      // A provider that ignores the signal still can't hold the request past the limit.
      const abandoned = new Promise<never>((_, reject) =>
        controller.signal.addEventListener("abort", () => reject(new GridCueError("PROVIDER_TIMEOUT", "Aborted.")), { once: true }),
      );
      abandoned.catch(() => {});
      const normalized = normalize(utterance);
      if (normalized.clauses.length > MAX_CLAUSES) {
        clearTimeout(timer);
        set({
          status: "error",
          message: `Try fewer parts at once. GridCue handles up to ${MAX_CLAUSES} in one request.`,
          issues: [{ code: "INPUT_TOO_COMPLEX", message: "Too many clauses." }],
        });
        if (inflight === controller) inflight = null;
        return null;
      }
      const base = adapter.getState();
      const restricted = screenRestricted(normalized, schema);
      const mentions =
        restricted.length === 0 ? matchMentions(normalized.clauses, schema.columns.filter(isExposed), { rowNoun: schema.rowNoun }) : [];
      const input = withoutNamedSizes(normalized, mentions);
      // Today, read from the clock once, and only when a relative date form needs it (spec 5.5).
      let today: string | undefined;
      const readToday = () => {
        today ??= todayFrom(now, calendarZone(schema.calendar));
        return today;
      };
      try {
        let resolution: ResolutionResult = { clauses: [] };
        let localValues: LocalValuesPart[] = [];
        let codeRead: CodeReadFilter[] = [];
        if (restricted.length === 0) {
          // The provider is offered every change a User may ask for but grouping, listed or not, so a part that asks for
          // one the grid doesn't list reads as on a grid that does, and the compiler ends it in "This grid can't …".
          const capabilities = adapter.getCapabilities();
          const asked = { ...capabilities, operations: operationsAskedFor(capabilities.operations) };
          const request = buildResolutionRequest(input, schema, asked, base.state, mentions);
          // Code-read filters are read from the same input as the provider's request, and change nothing in it (ADR
          // 0023). A date form's days are worked out here, after the request is built: the request is the same with
          // any clock and any Calendar (spec 4.3).
          try {
            codeRead = readCodeFilters(input, mentions, schema, { today: readToday });
          } catch (error) {
            // A clock that cancelled this request, or made a newer one, before it failed leaves that state alone.
            if (controller.signal.aborted) return stopped();
            if (!isGridCueError(error) || error.code !== "INPUT_CLOCK") throw error;
            set({ status: "error", message: CLOCK_FAILED, issues: [{ code: "INPUT_CLOCK", message: CLOCK_FAILED }] });
            return null;
          }
          if (controller.signal.aborted) return stopped();
          // Local Values are read only once the request is built, and nothing read from them reaches it: the provider
          // is sent the same request, and called once, whether or not the grid holds a name (spec 4.3; ADR 0025).
          if (sources.length > 0) {
            let columns: LocalValueColumn[];
            try {
              columns = readLocalValues();
            } catch {
              // A function that cancelled this request, or made a newer one, before it threw leaves that state alone.
              if (controller.signal.aborted) return stopped();
              set({
                status: "error",
                message: LOCAL_VALUES_FAILED,
                issues: [{ code: "INPUT_LOCAL_VALUES", message: LOCAL_VALUES_FAILED }],
              });
              return null;
            }
            localValues = readLocalValueParts(input, mentions, codeRead, schema, columns);
            if (controller.signal.aborted) return stopped();
          }
          const raw = await Promise.race([provider.resolve(request, controller.signal), abandoned]);
          if (controller.signal.aborted) return stopped();
          const parsed = ResolutionResult.safeParse(raw);
          if (!parsed.success) throw new GridCueError("PROVIDER_MALFORMED", "The provider returned an unexpected response.");
          resolution = parsed.data;
        }
        session = { input, resolution, base, channel, answers: {}, restricted, mentions, codeRead, localValues };
        return present();
      } catch (error) {
        if (controller.signal.aborted) return stopped();
        const code = isGridCueError(error) ? error.code : "PROVIDER_FAILED";
        // A provider (local or remote) can find a request too complex on its own terms, with its own limit,
        // so name no number here; the local clause-count check above states GridCue's own.
        const message =
          code === "PROVIDER_TOO_COMPLEX" ? "Try fewer parts at once." : "Couldn't interpret that request. The view hasn't changed.";
        set({
          status: "error",
          message,
          issues: [{ code, message: "Provider failed." }],
        });
        return null;
      } finally {
        clearTimeout(timer);
        if (inflight === controller) inflight = null;
      }
    },

    answer(clarificationId, optionId) {
      if (!session || state.status !== "needs_clarification" || !state.plan) return null;
      const clarification = state.plan.clarifications.find((c) => c.id === clarificationId);
      if (!clarification) return null;
      if (clarification.options && !clarification.options.some((o) => o.id === optionId)) return null;
      session.answers[clarificationId] = optionId;
      return present();
    },

    async apply() {
      const plan = applicable;
      if (state.status !== "ready" || !plan) return false;
      set({ status: "applying" });
      const failed = (message: string) => {
        audit(plan, "failed", { errorCode: "ADAPTER_FAILED" });
        set({ status: "error", message, issues: [{ code: "ADAPTER_FAILED", message }] });
        return false;
      };
      // Every adapter call sits inside a try, so a throwing adapter can never leave the controller on "applying".
      let before: VersionedViewState;
      let recheck: ReturnType<typeof validatePlan>;
      try {
        before = adapter.getState();
        recheck = validatePlan(plan, {
          schema,
          capabilities: adapter.getCapabilities(),
          current: before,
          defaultState: adapter.getDefaultState(),
        });
      } catch {
        return failed("The grid couldn't apply that change. Nothing was changed.");
      }
      if (!recheck.ok) {
        audit(plan, "rejected", { errorCode: recheck.issues[0]?.code ?? "PLAN_INVALID" });
        set({ status: "error", message: "The view changed since this preview. Preview the request again.", issues: recheck.issues });
        return false;
      }
      let result: Awaited<ReturnType<typeof adapter.apply>>;
      try {
        result = await adapter.apply(recheck.plan);
      } catch {
        // A write that throws part-way may have changed the grid, and a grid that updates later may have taken a newer
        // change while the adapter waited for it (spec 5.1). Each part of the view counts as GridCue's own only when it
        // holds its old value, or the value this plan wrote there. Put the previous view back only when every part is
        // GridCue's own: any other value is a newer change, such as the User's header click, and restoring would erase it.
        // The visible columns are judged as a set. Their order is the column order's, judged on its own, so a write that
        // stops after the column order but before the visibility still counts as GridCue's own. The filters are judged
        // the way a grid that keeps one entry per column holds them, grouped by column, each column in its own order.
        let restored = false;
        let untouched = false;
        try {
          const now = adapter.getState().state;
          const after = resultingState(recheck.plan);
          const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
          const byColumn = (f: FilterGroup | null) => {
            if (!f) return f;
            const first = (c: FilterGroup["children"][number]) =>
              f.children.findIndex((d) => "columnId" in d && "columnId" in c && d.columnId === c.columnId);
            return { ...f, children: [...f.children].sort((a, b) => first(a) - first(b)) };
          };
          const part = (s: typeof now, k: keyof typeof now) =>
            k === "visibleColumnIds" ? [...s.visibleColumnIds].sort() : k === "filters" ? byColumn(s.filters) : s[k];
          untouched = same(now, before.state);
          const ours = (Object.keys(now) as Array<keyof typeof now>).every(
            (k) => same(part(now, k), part(before.state, k)) || same(part(now, k), part(after, k)),
          );
          if (!untouched && ours) restored = (await adapter.restore(before)).ok;
        } catch {
          restored = false;
        }
        return failed(
          untouched
            ? "The grid couldn't apply that change. Nothing was changed."
            : restored
              ? "The grid couldn't apply that change. The previous view is back."
              : "The grid couldn't apply that change, and the view changed meanwhile, so GridCue left it as it is.",
        );
      }
      if (!result.ok) {
        audit(plan, "failed", { errorCode: result.code });
        set({
          status: "error",
          message: "The grid couldn't apply that change. Nothing was changed.",
          issues: [{ code: result.code, message: result.message }],
        });
        return false;
      }
      undoStack.push({ before, appliedRevision: result.state.revision, plan });
      if (undoStack.length > MAX_UNDO) undoStack.shift();
      applicable = null;
      audit(plan, "applied", { newRevision: result.state.revision });
      set({ status: "applied", message: "View updated." });
      return true;
    },

    cancel() {
      inflight?.abort();
      inflight = null;
      if (state.plan && state.status !== "applied") audit(state.plan, "cancelled");
      applicable = null;
      session = null;
      set({ ...IDLE, utterance: state.utterance });
    },

    undo() {
      // A second press while an undo is running gets the same result. Starting another would read the first
      // one's restore as a newer change and drop the rest of the history (review fix).
      undoing ??= undoOnce().finally(() => {
        undoing = null;
      });
      return undoing;
    },

    dispose() {
      inflight?.abort();
      unsubscribeAdapter();
      listeners.clear();
    },
  };
};
