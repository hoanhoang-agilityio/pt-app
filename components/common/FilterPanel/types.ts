// Domain-free filter config shared by FilterButton, FilterPanel and
// ActiveFilterChips. A screen builds its groups (with translated labels) and
// keeps the selection as { [groupKey]: selected values }.
export interface FilterOption {
  value: string;
  label: string;
}

export interface FilterGroupConfig<G extends string = string> {
  key: G;
  label: string;
  options: readonly FilterOption[];
}

export type FilterSelection<G extends string = string> = {
  readonly [K in G]?: readonly string[];
};
