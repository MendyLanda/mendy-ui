"use client";
import { useMendyLocale } from "../locale-context.js";

import type { CollectionHandle } from "./filter-collection.js";
import { FilterCollection } from "./filter-collection.js";
import type { ReactNode } from "react";
import type { Choice, RuntimeField, SummaryPolicy } from "./filter-definition.js";
import type { FilterController } from "./use-filters.js";
import { useBufferedFilters } from "./use-buffered-filters.js";
import type { FilterEntry, PasteAmbiguity } from "./filter-state.js";
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  ListFilter,
  Search,
  X,
  Circle,
  ListChecks,
  Type,
  Hash,
  CalendarDays,
  SlidersHorizontal,
  Layers,
} from "lucide-react";
import { Button } from "../customization.js";
import { Input } from "../customization.js";
import { Label } from "../customization.js";
import { FilterOptionSearch } from "./filter-option-search.js";
import { FilterDateEditor } from "./filter-date-editor.js";
import { Textarea } from "../customization.js";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "../primitives/dropdown-menu.js";
import { AppliedFilter, FilterCheckboxItem, FilterChipList } from "./filters.js";
import { FilterOptionCache, useFilterOptions } from "./use-filter-options.js";
import { classifyPaste, resolvePasteAmbiguity } from "./filter-state.js";
import { cn } from "../utils.js";
import { FilterMenuPanel } from "./filter-menu-panel.js";
import type { FilterEditorSide } from "./use-menu-placement.js";

import type { DraftCache } from "./use-value-draft.js";
import { FilterDraftCache, useValueDraft } from "./use-value-draft.js";
import { MendyUIProvider, useMendyUI } from "../customization.js";
import type { FilterClassNames } from "../customization.js";

export interface FilterMenuGroup {
  id: string;
  label: string;
  fields: string[];
  separatorBefore?: boolean;
  icon?: ReactNode;
}
interface RootContext {
  direction: "ltr" | "rtl";
  filters: FilterController;
  flushSearch(): void;
  summary: SummaryPolicy;
  closeMenuOnApply: boolean;
  suggestions: "when-empty" | "always" | "never";
  groups: FilterMenuGroup[];
  editorSide: FilterEditorSide;
  disabled: boolean;
  trigger: React.RefObject<HTMLElement | null>;
  editingField: React.MutableRefObject<string | null>;
  ambiguous: PasteAmbiguity[];
  setAmbiguous(value: PasteAmbiguity[]): void;
}
const defaultGroups: FilterMenuGroup[] = [];
const defaultSummary: SummaryPolicy = { mode: "count", limit: 3 };
const subscribeHydration = () => () => {};
const clientHydrated = () => true;
const serverHydrated = () => false;
const Context = createContext<RootContext | null>(null);
function availableMenuEntries(filters: FilterController) {
  return filters.entries.filter((entry) => !entry.field.hidden && entry.field.menu !== false);
}
function hasClearableActiveField(filters: FilterController) {
  return filters.entries.some(
    ({ field, value }) =>
      !field.hidden && !field.disabled && field.removable !== false && field.isActive(value),
  );
}
function useRoot() {
  const context = useContext(Context);
  if (!context) throw new Error("Filter components must be inside FilterRoot.");
  return context;
}
export interface FilterRootProps {
  classNames?: FilterClassNames;
  filters: FilterController;
  /** Apply main search after a typing pause. Set 0 for immediate writes or an existing draft adapter. */
  searchDebounceMs?: number;
  summary?: SummaryPolicy;
  /** Keep the filter menu open for applying more filters by default. */
  closeMenuOnApply?: boolean;
  suggestions?: "when-empty" | "always" | "never";
  groups?: FilterMenuGroup[];
  /**
   * Desktop side of the anchored menu's editor, relative to the list: `"end"` is
   * right in LTR and left in RTL. `"auto"` uses the end when the editor fits there,
   * otherwise the start, decided once each time the menu opens. The list never
   * moves when an editor opens. Phones and the connected layout ignore this.
   */
  editorSide?: FilterEditorSide;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}
export type { FilterEditorSide };
export function FilterRoot({ classNames, ...props }: FilterRootProps) {
  return (
    <MendyUIProvider classNames={classNames}>
      <FilterRootContent {...props} />
    </MendyUIProvider>
  );
}
function FilterRootContent({
  filters: appliedFilters,
  searchDebounceMs = 300,
  summary = defaultSummary,
  suggestions = "always",
  closeMenuOnApply = false,
  groups = defaultGroups,
  editorSide = "auto",
  disabled: disabledProp = false,
  className,
  children,
}: FilterRootProps) {
  const { filters, flushSearch } = useBufferedFilters(appliedFilters, searchDebounceMs);
  const { classNames } = useMendyUI();
  const locale = useMendyLocale();
  // Server HTML must not accept edits that React cannot handle yet. Client-only
  // renders are ready immediately; hydration enables the existing controls.
  const hydrated = useSyncExternalStore(subscribeHydration, clientHydrated, serverHydrated);
  const disabled = disabledProp || !hydrated;
  const [cache] = useState(() => new Map());
  const [ambiguous, setAmbiguous] = useState<PasteAmbiguity[]>([]);
  const trigger = useRef<HTMLElement>(null);
  const editingField = useRef(filters.editField);
  const [direction, setDirection] = useState<"ltr" | "rtl">("ltr");
  useLayoutEffect(() => {
    editingField.current = filters.editField;
  }, [filters.editField]);
  useLayoutEffect(() => {
    if (filters.menuOpen && trigger.current)
      setDirection(getComputedStyle(trigger.current).direction === "rtl" ? "rtl" : "ltr");
  }, [filters.menuOpen]);
  const context = useMemo(
    () => ({
      direction,
      filters,
      flushSearch,
      summary,
      suggestions,
      closeMenuOnApply,
      groups,
      editorSide,
      disabled,
      trigger,
      editingField,
      ambiguous,
      setAmbiguous,
    }),
    [
      filters,
      flushSearch,
      summary,
      suggestions,
      closeMenuOnApply,
      groups,
      editorSide,
      disabled,
      ambiguous,
      direction,
    ],
  );
  return (
    <FilterOptionCache.Provider value={cache}>
      <Context.Provider value={context}>
        <div
          data-mendy-ui=""
          dir={locale.configured ? locale.direction : undefined}
          lang={locale.code}
          aria-busy={!hydrated || undefined}
          className={cn("flex flex-wrap items-center gap-2", classNames?.root, className)}
        >
          {children}
        </div>
      </Context.Provider>
    </FilterOptionCache.Provider>
  );
}
export function FilterBar({
  showClear = true,
  ...props
}: Omit<FilterRootProps, "children"> & {
  searchLabel?: string;
  searchPlaceholder?: string;
  /** Show Clear all after the applied chips. */
  showClear?: boolean;
}) {
  return (
    <FilterRoot {...props}>
      <FilterSearch label={props.searchLabel} placeholder={props.searchPlaceholder} />
      <FilterList showClear={showClear} />
      <FilterFeedback />
    </FilterRoot>
  );
}
export function FilterSearch({ label, placeholder }: { label?: string; placeholder?: string }) {
  const { filters, flushSearch, trigger, disabled, setAmbiguous, direction } = useRoot();
  const { t } = useMendyLocale();
  const { classNames } = useMendyUI();
  const anchor = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const shift = useRef(false);
  const hasMenu = availableMenuEntries(filters).length > 0;
  useLayoutEffect(() => {
    if (hasMenu) return;
    const focusTarget = input.current;
    trigger.current = focusTarget;
    return () => {
      if (trigger.current === focusTarget) trigger.current = null;
    };
  }, [hasMenu, trigger]);
  useEffect(() => {
    if (!hasMenu && filters.menuOpen) filters.setMenuOpen(false);
  }, [filters, hasMenu]);
  return (
    <DropdownMenu
      dir={direction}
      modal={false}
      open={hasMenu && filters.menuOpen}
      onOpenChange={filters.setMenuOpen}
    >
      <div
        ref={anchor}
        className={cn("relative w-full max-w-full shrink-0 sm:w-[21.875rem]", classNames?.search)}
      >
        <Search
          className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2"
          aria-hidden="true"
        />
        <Input
          ref={input}
          type="text"
          role="searchbox"
          disabled={disabled}
          aria-label={label ?? t("search")}
          placeholder={placeholder ?? t("searchOrFilter")}
          value={filters.search}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className={cn(
            "w-full ps-9 text-sm [&::-webkit-search-cancel-button]:appearance-none",
            filters.search ? (hasMenu ? "pe-16" : "pe-9") : hasMenu ? "pe-9" : "pe-3",
            classNames?.searchInput,
          )}
          onKeyDown={(event) => {
            shift.current = event.shiftKey;
            if (event.key === "Enter" && !event.nativeEvent.isComposing && !event.shiftKey) {
              const classified = classifyPaste(event.currentTarget.value, filters.entries);
              if (Object.keys(classified.changes).length || classified.ambiguous.length) {
                event.preventDefault();
                const result = filters.paste(event.currentTarget.value, { before: "", after: "" });
                setAmbiguous(result.ambiguous);
              } else {
                flushSearch();
              }
            }
          }}
          onKeyUp={(event) => {
            shift.current = event.shiftKey;
          }}
          onChange={(event) => {
            setAmbiguous([]);
            filters.setSearch(event.target.value);
          }}
          onPaste={(event) => {
            if (shift.current) return;
            const text = event.clipboardData.getData("text");
            if (!text.trim() || !filters.entries.some((entry) => entry.field.recognize)) return;
            const classified = classifyPaste(text, filters.entries);
            if (!Object.keys(classified.changes).length && !classified.ambiguous.length) return;
            event.preventDefault();
            const element = event.currentTarget;
            // Search inputs do not expose selectionStart in every browser. Track a full-field
            // replacement when selected text matches the field; otherwise append safely.
            const selected = window.getSelection()?.toString();
            const start =
              element.selectionStart ?? (selected === element.value ? 0 : element.value.length);
            const end =
              element.selectionEnd ?? (selected === element.value ? element.value.length : start);
            const result = filters.paste(text, {
              before: element.value.slice(0, start),
              after: element.value.slice(end),
            });
            setAmbiguous(result.ambiguous);
          }}
        />
        {filters.search && (
          <Button
            variant="ghost"
            size="icon"
            type="button"
            disabled={disabled}
            aria-label={t("clearSearch")}
            className={cn(
              "absolute top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-sm opacity-50 hover:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
              hasMenu ? "end-9" : "end-1",
            )}
            onClick={() => {
              setAmbiguous([]);
              filters.setSearch("");
              input.current?.focus();
            }}
          >
            <X className="size-3.5" aria-hidden="true" />
          </Button>
        )}
        {hasMenu && (
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              ref={(element) => {
                trigger.current = element;
              }}
              type="button"
              disabled={disabled}
              aria-label={t("openFilters")}
              aria-haspopup="dialog"
              className={cn(
                "absolute end-1 top-1/2 size-7 -translate-y-1/2 transition-opacity hover:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring data-[state=open]:opacity-100",
                filters.active.length ? "opacity-100" : "opacity-50",
                classNames?.menuTrigger,
              )}
            >
              <ListFilter className="size-4" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
        )}
      </div>
      {hasMenu && filters.menuOpen && <FilterMenuContent anchor={anchor} />}
    </DropdownMenu>
  );
}
/** A standalone menu button for layouts without a search field. */
export function FilterMenu({
  children,
  asChild = false,
  anchor,
}: {
  children?: ReactNode;
  asChild?: boolean;
  /** Align a standalone trigger to an application-owned search field. */
  anchor?: React.RefObject<HTMLDivElement | null>;
}) {
  const { filters, trigger, disabled, direction } = useRoot();
  const { t } = useMendyLocale();
  const { classNames } = useMendyUI();
  const hasMenu = availableMenuEntries(filters).length > 0;
  useEffect(() => {
    if (!hasMenu && filters.menuOpen) filters.setMenuOpen(false);
  }, [filters, hasMenu]);
  if (!hasMenu) return null;
  return (
    <DropdownMenu
      dir={direction}
      modal={false}
      open={filters.menuOpen}
      onOpenChange={filters.setMenuOpen}
    >
      <DropdownMenuTrigger asChild>
        <Button
          ref={(element) => {
            trigger.current = element;
          }}
          asChild={asChild}
          className={classNames?.menuTrigger}
          variant="outline"
          disabled={disabled}
          aria-haspopup="dialog"
        >
          {children ?? t("addFilter")}
        </Button>
      </DropdownMenuTrigger>
      {filters.menuOpen && <FilterMenuContent anchor={anchor} />}
    </DropdownMenu>
  );
}
const fieldIcons = {
  single: Circle,
  multi: ListChecks,
  text: Type,
  tokens: Hash,
  numberRange: Hash,
  dateRange: CalendarDays,
  custom: SlidersHorizontal,
};
function FilterMenuContent({ anchor }: { anchor?: React.RefObject<HTMLDivElement | null> }) {
  const { filters, groups, disabled, trigger, editorSide } = useRoot();
  const { t, code } = useMendyLocale();
  const [clearEpoch, setClearEpoch] = useState(0);
  const [drafts] = useState<DraftCache>(() => new Map());
  const grouped = new Set(groups.flatMap((group) => group.fields));
  const visible = availableMenuEntries(filters);
  const sections = [
    ...visible.flatMap((entry) =>
      grouped.has(entry.id)
        ? []
        : [
            {
              id: entry.id,
              label: entry.field.label,
              icon: entry.field.icon,
              entries: [entry],
              separatorBefore: false,
            },
          ],
    ),
    ...groups.flatMap((group) => {
      const entries = visible.filter((entry) => group.fields.includes(entry.id));
      return entries.length ? [{ ...group, entries }] : [];
    }),
  ].map((section) => {
    const single = section.entries.length === 1 ? section.entries[0]!.field : undefined;
    const Icon = single ? fieldIcons[single.kind] : Layers;
    const active = section.entries.some((entry) => entry.field.isActive(entry.value));
    const clearable = section.entries.filter(
      (entry) =>
        entry.field.isActive(entry.value) &&
        !entry.field.disabled &&
        entry.field.removable !== false,
    );
    return {
      id: section.id,
      separatorBefore: section.separatorBefore,
      label: section.label,
      icon: section.icon ?? <Icon />,
      editorLabel:
        single?.editorLabel ??
        (single?.kind === "text" || single?.kind === "tokens"
          ? t("setFilter", { label: section.label.toLocaleLowerCase(code) })
          : t("choose", { label: section.label.toLocaleLowerCase(code) })),
      disabled: disabled || section.entries.every((entry) => entry.field.disabled),
      active,
      clear:
        !disabled && clearable.length
          ? () => {
              const error = filters.batch(
                Object.fromEntries(clearable.map((entry) => [entry.id, entry.field.clearValue])),
                undefined,
                "remove",
              );
              if (!error) {
                for (const entry of section.entries)
                  for (const part of ["value", "text", "error", "date", "query"])
                    drafts.delete(`${entry.id}:${part}`);
                setClearEpoch((epoch) => epoch + 1);
              }
            }
          : undefined,
      content: section.entries.map((entry, index) => (
        <div
          key={entry.id}
          className={cn(
            "min-w-0",
            entry.field.menuLayout === "inline"
              ? "flex items-center justify-between gap-3 px-3 py-2"
              : "[&>div]:w-full",
            index > 0 && "border-t",
          )}
        >
          {!single && (index > 0 || entry.field.label !== section.label) && (
            <p
              className={cn(
                "text-sm",
                entry.field.menuLayout !== "inline" && "px-3 pt-3 text-xs font-medium",
              )}
            >
              {entry.field.label}
            </p>
          )}
          <FieldEditor
            key={`${entry.id}:${clearEpoch}`}
            entry={entry}
            active
            autoFocus={false}
            showDateLabel={false}
            disabled={disabled || entry.field.disabled}
            close={() => filters.setMenuOpen(false)}
            location="menu"
          />
        </div>
      )),
    };
  });
  return (
    <FilterDraftCache.Provider value={drafts}>
      <FilterMenuPanel
        sections={sections}
        selectedId={filters.openField}
        onSelect={filters.setOpenField}
        onClose={() => filters.setMenuOpen(false)}
        anchor={anchor}
        trigger={trigger}
        editorSide={editorSide}
      />
    </FilterDraftCache.Provider>
  );
}
/** Applied chips followed by Clear all. Opt out when placing FilterClear elsewhere. */
export function FilterList({ showClear = true }: { showClear?: boolean }) {
  const { filters, suggestions } = useRoot();
  return (
    <FilterChipList>
      {filters.entries.flatMap((entry) =>
        !entry.field.hidden &&
        (entry.field.isActive(entry.value) ||
          showSuggestion(entry, suggestions, filters.active.length))
          ? [<FieldChip key={entry.id} entry={entry} />]
          : [],
      )}
      {showClear && hasClearableActiveField(filters) && <FilterClear />}
    </FilterChipList>
  );
}
function summarize(
  field: RuntimeField,
  value: unknown,
  choices: Choice[],
  locale: ReturnType<typeof useMendyLocale>,
): string {
  const { t, number, date } = locale;
  if (field.kind === "numberRange" && Array.isArray(value))
    return `${value[0] == null ? t("any") : number(value[0])} – ${value[1] == null ? t("any") : number(value[1])}`;
  if (Array.isArray(value)) {
    const labels = new Map(choices.map((choice) => [choice.value, choice.label]));
    return value.map((item) => labels.get(item) ?? String(item ?? t("any"))).join(", ");
  }
  if (
    field.kind === "dateRange" &&
    value &&
    typeof value === "object" &&
    "from" in value &&
    "to" in value
  )
    return `${value.from ? date(new Date(`${value.from}T12:00:00`)) : t("any")} – ${value.to ? date(new Date(`${value.to}T12:00:00`)) : t("any")}`;
  if (value && typeof value === "object" && "from" in value && "to" in value)
    return `${value.from ?? t("any")} – ${value.to ?? t("any")}`;
  return choices.find((choice) => choice.value === value)?.label ?? String(value ?? "");
}
export function FilterField({ id }: { id: string }) {
  const { filters } = useRoot();
  const entry = filters.entries.find((entry) => entry.id === id);
  return entry ? <FieldChip entry={entry} /> : null;
}

/** Place a built-in or custom field editor in an application-defined layout. */
export function FilterFieldEditor({ id, autoFocus = true }: { id: string; autoFocus?: boolean }) {
  const { filters, disabled } = useRoot();
  const entry = filters.entries.find((entry) => entry.id === id);
  return entry ? (
    <FieldEditor
      key={id}
      entry={entry}
      active
      autoFocus={autoFocus}
      disabled={disabled || entry.field.disabled}
      close={() => filters.edit(null)}
      location="inline"
    />
  ) : null;
}
function FieldChip({ entry }: { entry: FilterEntry }) {
  const { t } = useMendyLocale();
  const { classNames } = useMendyUI();
  const { filters, summary, suggestions, disabled, trigger } = useRoot();
  const { id, field, value } = entry;
  const descriptionId = useId();
  const active = field.isActive(value);
  const chipEditor = useChipEditor(entry);
  const suggestion = showSuggestion(entry, suggestions, filters.active.length);
  const options = useFilterOptions(id, field, active ? value : field.suggestion?.value, false);
  if (field.hidden || (!active && !suggestion)) return null;
  return (
    <AppliedFilter
      label={field.label}
      data-mendy-ui=""
      data-slot={active ? "filter-chip" : "filter-suggestion"}
      data-state={active ? "applied" : "suggested"}
      className={cn(
        !active && "border border-dashed border-muted-foreground/50 bg-transparent",
        (field.summary ?? summary).mode === "all" && "h-auto min-h-9",
        classNames?.chip,
      )}
      disabled={chipDisabled(field, active, disabled)}
      removeProps={{ className: classNames?.chipRemove }}
      contentProps={{
        className: classNames?.editor,
        onCloseAutoFocus: chipEditor.onCloseAutoFocus,
      }}
      triggerProps={{
        "aria-describedby": descriptionId,
        "aria-busy": options.resolving || undefined,
        className: classNames?.chipTrigger,
      }}
      editLabel={t(active ? "editFilter" : "applyFilter", { label: field.label })}
      open={filters.editField === id}
      onOpenChange={chipEditor.onOpenChange}
      onRemove={
        active && field.removable !== false
          ? () => {
              filters.remove(id);
              requestAnimationFrame(() => trigger.current?.focus());
            }
          : undefined
      }
      editor={
        <FieldEditor
          entry={entry}
          active={filters.editField === id}
          disabled={disabled || field.disabled}
          close={() => filters.edit(null)}
          location="chip"
        />
      }
    >
      <ChipSummary
        descriptionId={descriptionId}
        field={field}
        value={value}
        active={active}
        options={options}
        summary={summary}
      />
    </AppliedFilter>
  );
}
function useChipEditor({ id, field, value }: FilterEntry) {
  const { filters, trigger, editingField } = useRoot();
  const active = field.isActive(value);
  const currentlyActive = useRef(active);
  useLayoutEffect(() => {
    currentlyActive.current = active;
  }, [active]);
  return {
    onCloseAutoFocus(event: Event) {
      // The outgoing popup must not steal focus back from its replacement.
      if (editingField.current && editingField.current !== id) {
        event.preventDefault();
      } else if (!currentlyActive.current) {
        event.preventDefault();
        trigger.current?.focus();
      }
    },
    onOpenChange(open: boolean) {
      if (open && !active && field.suggestion && "value" in field.suggestion) {
        filters.commit(id, field.suggestion.value, "suggestion");
        return;
      }
      if (open) {
        editingField.current = id;
        filters.edit(id);
      } else if (editingField.current === id) {
        editingField.current = null;
        filters.edit(null);
      }
    },
  };
}
function showSuggestion(entry: FilterEntry, mode: RootContext["suggestions"], activeCount: number) {
  return (
    !entry.field.isActive(entry.value) &&
    entry.field.suggestion &&
    !entry.field.hidden &&
    mode !== "never" &&
    (mode === "always" || activeCount === 0)
  );
}
function chipDisabled(field: RuntimeField, active: boolean, disabled: boolean) {
  return (
    disabled ||
    field.disabled ||
    (!active && (field.suggestion?.disabled || field.suggestion?.loading))
  );
}
function summaryText(
  field: RuntimeField,
  shownValue: unknown,
  choices: Choice[],
  policy: SummaryPolicy,
  locale: ReturnType<typeof useMendyLocale>,
) {
  const full = summarize(field, shownValue, choices, locale);
  let text = full;
  if (policy.mode === "count" && field.kind !== "numberRange" && Array.isArray(shownValue)) {
    const limit = Math.max(0, policy.limit ?? 3);
    if (shownValue.length > limit)
      text = limit
        ? locale.t("andMore", {
            values: summarize(field, shownValue.slice(0, limit), choices, locale),
            count: shownValue.length - limit,
          })
        : locale.t("more", { count: shownValue.length });
  }
  return text;
}
function ChipLabel({
  field,
  active,
  hasValue,
}: {
  field: RuntimeField;
  active: boolean;
  hasValue: boolean;
}) {
  return (
    <>
      {" "}
      {(field.chipLabel !== false || !active) && (
        <span
          className={cn(
            "min-w-0 shrink truncate [unicode-bidi:isolate]",
            hasValue && "max-w-[60%]",
          )}
          title={field.label}
          dir="auto"
        >
          {!active && field.suggestion?.label
            ? field.suggestion.label
            : typeof field.chipLabel === "string"
              ? field.chipLabel
              : field.label}
          {hasValue ? ":" : ""}
        </span>
      )}
    </>
  );
}

function ChipSummary({
  descriptionId,
  field,
  value,
  active,
  options,
  summary,
}: {
  descriptionId: string;
  field: RuntimeField;
  value: unknown;
  active: boolean;
  options: ReturnType<typeof useFilterOptions>;
  summary: SummaryPolicy;
}) {
  const policy = field.summary ?? summary;
  const locale = useMendyLocale();
  const { t } = locale;
  const shownValue = active ? value : field.suggestion?.value;
  const full = summarize(field, shownValue, options.selected, locale);
  const text = summaryText(field, shownValue, options.selected, policy, locale);
  return (
    <>
      <span id={descriptionId} className="sr-only">
        {options.resolving ? t("loadingSelected") : full}
      </span>
      <ChipLabel field={field} active={active} hasValue={Boolean(full)} />
      {options.resolving ? (
        <span
          data-slot="filter-summary-skeleton"
          aria-hidden="true"
          className="h-4 max-w-full shrink-0 animate-pulse rounded-sm bg-muted-foreground/20 motion-reduce:animate-none"
          style={{ width: Math.min(180, 100 + Math.max(0, options.selected.length - 1) * 40) }}
        />
      ) : field.renderSummary ? (
        field.renderSummary(shownValue, options.selected)
      ) : (
        <span
          title={full}
          dir="auto"
          className={cn(
            "min-w-0 text-foreground [overflow-wrap:anywhere] [unicode-bidi:isolate]",
            policy.mode !== "all" && "truncate",
            policy.mode === "all" && "whitespace-normal break-words py-1",
          )}
          style={policy.mode === "ellipsis" ? { maxWidth: policy.maxWidth ?? 180 } : undefined}
        >
          {text}
        </span>
      )}
    </>
  );
}
export function FilterClear({ children }: { children?: ReactNode }) {
  const { t } = useMendyLocale();
  const { classNames } = useMendyUI();
  const { filters, disabled, trigger, setAmbiguous } = useRoot();
  if (!filters.active.length && !filters.search) return null;
  return (
    <Button
      type="button"
      disabled={disabled}
      variant="ghost"
      size="sm"
      className={cn(
        "h-9 px-2 font-normal text-muted-foreground underline hover:bg-transparent",
        classNames?.clear,
      )}
      onClick={() => {
        setAmbiguous([]);
        filters.clear();
        requestAnimationFrame(() => trigger.current?.focus());
      }}
    >
      {children ?? t("clearAll")}
    </Button>
  );
}
export function FilterFeedback() {
  const { t } = useMendyLocale();
  const { filters, ambiguous, setAmbiguous } = useRoot();
  return (
    <>
      {filters.error && !filters.menuOpen && !filters.editField && (
        <p role="alert" className="w-full text-sm text-destructive">
          {filters.error}
        </p>
      )}
      {filters.persistenceMessage && (
        <p role="status" className="w-full text-xs text-muted-foreground">
          {filters.persistenceMessage}
        </p>
      )}
      {ambiguous.map((item) => (
        <div
          data-mendy-ui=""
          key={item.token}
          className="flex w-full flex-wrap items-center gap-2 rounded-md border p-2 text-sm"
        >
          <span>{t("useToken", { token: item.token })}</span>
          {item.candidates.map((candidate) => (
            <Button
              key={candidate.id}
              size="sm"
              variant="outline"
              onClick={() => {
                const entry = filters.entries.find((entry) => entry.id === candidate.id)!;
                const resolved = resolvePasteAmbiguity(filters.search, item, ambiguous);
                const error = filters.batch(
                  { [candidate.id]: entry.field.merge(entry.value, candidate.value) },
                  resolved.search,
                  "paste",
                );
                if (!error) setAmbiguous(resolved.remaining);
              }}
            >
              {candidate.label}
            </Button>
          ))}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setAmbiguous(ambiguous.filter((other) => other !== item))}
          >
            {t("keepInSearch")}
          </Button>
        </div>
      ))}
    </>
  );
}
function FieldEditor({
  entry,
  active,
  disabled,
  close,
  location,
  autoFocus = true,
  showDateLabel = true,
}: {
  autoFocus?: boolean;
  showDateLabel?: boolean;
  entry: FilterEntry;
  active: boolean;
  disabled?: boolean;
  close(): void;
  location: "menu" | "chip" | "inline";
}) {
  const { filters, trigger, closeMenuOnApply } = useRoot();
  const { field, value } = entry;
  const input = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const customRoot = useRef<HTMLDivElement>(null);
  const [draft, updateDraft] = useValueDraft(value, (current) => current, `${entry.id}:value`);
  const draftRef = useRef(value);
  useLayoutEffect(() => {
    draftRef.current = draft;
  }, [draft]);
  function setDraft(next: unknown) {
    draftRef.current = next;
    updateDraft(next);
  }
  const [text, setText] = useValueDraft(
    value,
    (value) =>
      field.kind === "tokens"
        ? Array.isArray(value)
          ? value.join(", ")
          : ""
        : typeof value === "string"
          ? value
          : "",
    `${entry.id}:text`,
  );
  const [error, setError] = useValueDraft<unknown, string | undefined>(
    value,
    () => undefined,
    `${entry.id}:error`,
  );
  const id = useId();
  const options = useFilterOptions(entry.id, field, value, active);
  useEffect(() => {
    if (!active || !autoFocus) return;
    const frame = requestAnimationFrame(() =>
      (
        input.current ??
        customRoot.current?.querySelector<HTMLElement>(
          'input:not([disabled]), textarea:not([disabled]), button:not([disabled]), [tabindex="0"]',
        )
      )?.focus(),
    );
    return () => cancelAnimationFrame(frame);
  }, [active, autoFocus]);
  function apply(next: unknown, shouldClose = true) {
    if (disabled) return;
    const problem = filters.commit(entry.id, next);
    setError(problem);
    if (!problem) {
      setDraft(field.normalize(next));
      const dismiss =
        location === "menu"
          ? (field.closeMenuOnApply ?? closeMenuOnApply)
          : shouldClose || !field.isActive(field.normalize(next));
      if (dismiss) close();
    }
    if (!problem && !field.isActive(field.normalize(next)) && location === "chip")
      requestAnimationFrame(() => trigger.current?.focus());
  }
  if (field.renderEditor)
    return (
      <div
        data-mendy-ui=""
        ref={customRoot}
        className={cn("min-w-0 max-w-full", field.editorPadding !== "none" && "p-3")}
        onKeyDown={(event) => {
          if (event.key === "Escape") return;
          if (
            event.key === "Tab" ||
            (event.target instanceof HTMLElement &&
              event.target.matches("input, textarea, select, [contenteditable=true]"))
          )
            event.stopPropagation();
        }}
      >
        {field.renderEditor({
          autoFocus,
          location,
          value,
          draft,
          setDraft,
          setValue: (next) => apply(next, false),
          apply: (next = draftRef.current) => apply(next),
          close,
        })}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    );
  if (field.kind === "single" || field.kind === "multi")
    return (
      <ChoiceEditor
        field={field}
        value={value}
        input={input}
        options={options}
        error={error}
        disabled={disabled}
        apply={apply}
        location={location}
      />
    );
  if (field.kind === "dateRange")
    return (
      <FilterDateEditor
        draftKey={`${entry.id}:date`}
        autoFocus={autoFocus}
        showLabel={showDateLabel}
        showClear={location !== "menu"}
        field={field}
        value={value}
        disabled={disabled}
        apply={apply}
        error={error}
      />
    );
  return (
    <ValueEditor
      location={location}
      field={field}
      draft={draft}
      setDraft={setDraft}
      text={text}
      setText={setText}
      input={input}
      error={error}
      id={id}
      disabled={disabled}
      apply={apply}
    />
  );
}
interface CommitEditorProps {
  field: RuntimeField;
  disabled?: boolean;
  input: React.RefObject<HTMLInputElement | HTMLTextAreaElement | null>;
  apply(value: unknown, shouldClose?: boolean): void;
}

function ChoiceEditor({
  field,
  value,
  input,
  options,
  disabled,
  apply,
  location,
  error,
}: CommitEditorProps & {
  value: unknown;
  error?: string;
  options: ReturnType<typeof useFilterOptions>;
  location: "menu" | "chip" | "inline";
}) {
  const searchable = field.searchable !== false;
  const { t, code } = useMendyLocale();
  const collection = useRef<CollectionHandle>(null);
  const selected = Array.isArray(value) ? value : value === null ? [] : [value];
  const selectedSet = new Set(selected);
  const searchLabel =
    field.searchLabel ?? t("searchField", { label: field.label.toLocaleLowerCase(code) });
  if (location === "menu" && field.menuLayout === "inline" && field.kind === "single")
    return (
      <div data-mendy-ui="" className="min-w-0">
        <div
          role="group"
          aria-label={field.label}
          className="inline-flex max-w-full flex-wrap overflow-hidden rounded-md border"
        >
          {options.items.map((choice) => (
            <Button
              key={choice.value}
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled || choice.disabled}
              aria-pressed={selectedSet.has(choice.value)}
              className="h-8 rounded-none border-s first:border-s-0 px-3 font-normal text-muted-foreground aria-pressed:bg-accent aria-pressed:text-accent-foreground"
              onClick={() => apply(singleChoiceValue(field, value, choice.value), false)}
            >
              {field.renderOption?.(choice, { selected: selectedSet.has(choice.value) }) ??
                choice.label}
            </Button>
          ))}
        </div>
        <OptionFeedback options={options} error={error} />
      </div>
    );
  return (
    <div
      data-mendy-ui=""
      data-filter-choices=""
      className="w-full"
      onKeyDown={(event) => {
        if (event.key === "Tab") event.stopPropagation();
      }}
    >
      {searchable && (
        <FilterOptionSearch
          ref={(node) => {
            input.current = node;
          }}
          aria-label={searchLabel}
          type="search"
          disabled={disabled}
          placeholder={searchLabel}
          value={options.query}
          onChange={(event) => options.setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              collection.current?.focusFirst();
            }
            if (event.key !== "Escape" && event.key !== "Tab") event.stopPropagation();
          }}
        />
      )}
      <ChoiceCollection
        field={field}
        options={options}
        value={value}
        selected={selected}
        selectedSet={selectedSet}
        disabled={disabled}
        apply={apply}
        location={location}
        collection={collection}
      />
      <OptionFeedback options={options} error={error} />
    </div>
  );
}
function ChoiceCollection({
  field,
  options,
  value,
  selected,
  selectedSet,
  disabled,
  apply,
  location,
  collection,
}: {
  field: RuntimeField;
  options: ReturnType<typeof useFilterOptions>;
  value: unknown;
  selected: unknown[];
  selectedSet: Set<unknown>;
  disabled?: boolean;
  apply(value: unknown, shouldClose?: boolean): void;
  location: "menu" | "chip" | "inline";
  collection: React.RefObject<CollectionHandle | null>;
}) {
  const { classNames } = useMendyUI();
  const choices = options.items.map((choice) => ({
    ...choice,
    key: choice.value,
    disabled: disabled || choice.disabled,
  }));
  const list = (
    <FilterCollection
      items={choices}
      role={location === "inline" ? "group" : "menu"}
      label={field.label}
      collectionRef={collection}
      initialKey={typeof selected[0] === "string" ? selected[0] : undefined}
      className="max-h-[min(20rem,var(--radix-dropdown-menu-content-available-height,20rem))]"
    >
      {(choice, index, row) => {
        const content =
          field.renderOption && choice.value !== ""
            ? field.renderOption(choice, { selected: selectedSet.has(choice.value) })
            : choice.label;
        const common = {
          ...row,
          "aria-label": choice.label,
          disabled: choice.disabled,
          className: cn(
            "items-start py-2 sm:pointer-fine:py-1.5 whitespace-normal [overflow-wrap:anywhere] [&>span:first-child]:mt-[calc(0.5lh-0.4375rem)]",
            classNames?.option,
          ),
        };
        if (location === "inline")
          return (
            <Button
              key={choice.key}
              {...common}
              variant="ghost"
              type="button"
              aria-pressed={selectedSet.has(choice.value)}
              className={cn(
                "h-auto min-h-9 w-full justify-start whitespace-normal [overflow-wrap:anywhere] text-start",
                selectedSet.has(choice.value) && "bg-accent",
                classNames?.option,
              )}
              onClick={() => {
                if (field.kind === "single")
                  apply(singleChoiceValue(field, value, choice.value), false);
                else {
                  const next = selectedSet.has(choice.value)
                    ? selected.filter((item) => item !== choice.value)
                    : [...selected, choice.value];
                  apply(next.length ? next : field.clearValue, false);
                }
              }}
            >
              {content}
            </Button>
          );
        const position =
          choices.length > 100
            ? { "aria-posinset": index + 1, "aria-setsize": choices.length }
            : {};
        if (field.kind === "single")
          return (
            <DropdownMenuRadioItem
              key={choice.key}
              {...common}
              {...position}
              value={choice.value}
              onSelect={(event) => event.preventDefault()}
            >
              {content}
            </DropdownMenuRadioItem>
          );
        return (
          <FilterCheckboxItem
            key={choice.key}
            {...common}
            {...position}
            checked={selectedSet.has(choice.value)}
            onCheckedChange={(checked) => {
              const next = checked
                ? [...new Set([...selected, choice.value])]
                : selected.filter((item) => item !== choice.value);
              apply(next.length ? next : field.clearValue, false);
            }}
          >
            {content}
          </FilterCheckboxItem>
        );
      }}
    </FilterCollection>
  );
  return field.kind === "single" && location !== "inline" ? (
    <DropdownMenuRadioGroup
      value={typeof value === "string" ? value : ""}
      onValueChange={(next) => apply(singleChoiceValue(field, value, next))}
    >
      {list}
    </DropdownMenuRadioGroup>
  ) : (
    list
  );
}

function singleChoiceValue(field: RuntimeField, current: unknown, next: string) {
  return next === current && field.removable !== false
    ? field.clearValue
    : next || field.clearValue;
}

function OptionFeedback({
  options,
  error,
}: {
  options: ReturnType<typeof useFilterOptions>;
  error?: string;
}) {
  const { t } = useMendyLocale();
  return (
    <>
      {error && (
        <p role="alert" className="px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
      {options.loading && (
        <p role="status" className="px-3 py-2 text-sm text-muted-foreground">
          {t("loadingOptions")}
        </p>
      )}
      {!options.loading && !options.error && options.items.length === 0 && (
        <p role="status" className="p-3 text-sm text-muted-foreground">
          {t("noOptions")}
        </p>
      )}
      {options.error && (
        <div data-mendy-ui="" className="space-y-2 p-3">
          <p role="alert" className="text-sm text-destructive">
            {options.error}
          </p>
          <Button size="sm" variant="outline" onClick={options.retry}>
            {t("retry")}
          </Button>
        </div>
      )}
      {options.hasMore && (
        <Button
          variant="ghost"
          className="w-full"
          disabled={options.loading}
          onClick={options.loadMore}
        >
          {t("loadMore")}
        </Button>
      )}
    </>
  );
}
function ValueEditor({
  location,
  field,
  draft,
  setDraft,
  text,
  setText,
  input,
  error,
  id,
  disabled,
  apply,
}: CommitEditorProps & {
  location: "menu" | "chip" | "inline";
  draft: unknown;
  setDraft(value: unknown): void;
  text: string;
  setText(value: string): void;
  error?: string;
  id: string;
}) {
  const [attempted, setAttempted] = useState(false);
  const { t, messages } = useMendyLocale();
  const candidate =
    field.kind === "tokens"
      ? text.split(/[\r\n\t,]+/).flatMap((item) => (item.trim() ? [item.trim()] : []))
      : field.kind === "text"
        ? text
        : draft;
  let validation: string | undefined;
  try {
    validation = field.validate(field.normalize(candidate), messages);
  } catch {
    validation = t("invalidValue");
  }
  const message =
    (text.length > 0 || attempted || field.kind === "numberRange" ? validation : undefined) ??
    error;
  return (
    <div
      data-mendy-ui=""
      className="w-full space-y-2 p-3"
      onKeyDown={(event) => {
        if (event.key === "Tab") event.stopPropagation();
      }}
    >
      {field.kind === "numberRange" ? (
        <fieldset disabled={disabled} className="m-0 min-w-0 space-y-2 border-0 p-0">
          <legend className={cn("p-0 text-sm font-medium", location === "menu" && "sr-only")}>
            {field.label}
          </legend>
          {[0, 1].map((index) => {
            const key = index === 0 ? "from" : "to";
            const rangeValue = (draft as (number | null)[] | null)?.[index];
            return (
              <Label key={key} className="block space-y-1 text-xs">
                {t(index === 0 ? "minimum" : "maximum")}
                <Input
                  ref={
                    index === 0
                      ? (node) => {
                          input.current = node;
                        }
                      : undefined
                  }
                  aria-invalid={Boolean(message)}
                  aria-describedby={message ? `${id}-error` : `${id}-hint`}
                  type="number"
                  value={rangeValue ?? ""}
                  onKeyDown={(event) => {
                    if (event.key !== "Escape" && event.key !== "Tab") event.stopPropagation();
                  }}
                  onChange={(event) => {
                    // An unfinished minus sign or exponent is not an intentional clear.
                    if (event.target.validity.badInput) return;
                    const next = event.target.value || null;
                    const range = [...((draft as (number | null)[] | null) ?? [null, null])];
                    range[index] = next === null ? null : Number(next);
                    setDraft(range);
                    apply(range, false);
                  }}
                />
              </Label>
            );
          })}
        </fieldset>
      ) : (
        <>
          <Label
            htmlFor={id}
            className={cn(
              "text-sm font-medium",
              location === "menu" && "text-xs font-normal text-muted-foreground",
            )}
          >
            {field.searchLabel ?? field.label}
          </Label>
          <Textarea
            className="resize-y"
            id={id}
            ref={(node) => {
              input.current = node;
            }}
            disabled={disabled}
            placeholder={field.placeholder}
            value={text}
            aria-invalid={Boolean(message)}
            aria-describedby={message ? `${id}-error` : `${id}-hint`}
            onChange={(event) => {
              setAttempted(false);
              setText(event.target.value);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                setAttempted(true);
                if (!validation) apply(candidate);
              }
              if (event.key !== "Escape" && event.key !== "Tab") event.stopPropagation();
            }}
          />
        </>
      )}
      <ValueEditorFeedback message={message} id={id} hasHint={field.kind !== "numberRange"} />
    </div>
  );
}

function ValueEditorFeedback({
  message,
  id,
  hasHint,
}: {
  message?: string;
  id: string;
  hasHint: boolean;
}) {
  const { t } = useMendyLocale();
  if (message)
    return (
      <p role="alert" id={`${id}-error`} className="text-xs text-destructive">
        {message}
      </p>
    );
  if (!hasHint) return null;
  return (
    <p id={`${id}-hint`} className="text-xs text-muted-foreground">
      {t("saveHint")}
    </p>
  );
}
