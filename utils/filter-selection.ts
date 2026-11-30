import type {
  FilterGroupConfig,
  FilterSelection,
} from "@/components/common/FilterPanel/types";

// How many values are selected, counting only the groups on screen.
export const countSelected = <G extends string>(
  groups: readonly FilterGroupConfig<G>[],
  selected: FilterSelection<G>,
): number =>
  groups.reduce(
    (total, group) => total + (selected[group.key]?.length ?? 0),
    0,
  );

export const isSelected = <G extends string>(
  selected: FilterSelection<G>,
  group: G,
  value: string,
): boolean => selected[group]?.includes(value) ?? false;

// Adds the value to the group, or removes it when it is already there. Values
// stay in the order of the group's options, so the same selection always looks
// the same whatever order it was picked in. A value that is not an option of
// the group changes nothing (the same object comes back).
export const toggleSelected = <G extends string>(
  groups: readonly FilterGroupConfig<G>[],
  selected: FilterSelection<G>,
  group: G,
  value: string,
): FilterSelection<G> => {
  const options = groups.find((entry) => entry.key === group)?.options;

  if (!options?.some((option) => option.value === value)) {
    return selected;
  }
  const current = selected[group] ?? [];
  const next = current.includes(value)
    ? current.filter((entry) => entry !== value)
    : [...current, value];

  return {
    ...selected,
    [group]: options
      .map((option) => option.value)
      .filter((entry) => next.includes(entry)),
  };
};

// The selection a screen can act on: only groups that are on screen and only
// values that are still options of their group. Stale choices (a group or
// option that has since left the list) are dropped, so they neither filter nor
// count nor hide without a chip.
export const pruneSelection = <G extends string>(
  groups: readonly FilterGroupConfig<G>[],
  selected: FilterSelection<G>,
): FilterSelection<G> => {
  const pruned: { [K in G]?: readonly string[] } = {};

  for (const group of groups) {
    const values = (selected[group.key] ?? []).filter((value) =>
      group.options.some((option) => option.value === value),
    );

    if (values.length > 0) {
      pruned[group.key] = values;
    }
  }
  return pruned;
};
