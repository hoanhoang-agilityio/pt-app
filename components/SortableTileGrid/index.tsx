"use client";

import {
  type Announcements,
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  type UniqueIdentifier,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import clsx from "clsx";
import { type HTMLAttributes, type ReactNode, useId } from "react";

// Spread on the element that should grab the tile (a button): it carries the
// keyboard and screen reader wiring of dnd-kit.
export type TileHandleProps = HTMLAttributes<HTMLElement> & {
  ref: (node: HTMLElement | null) => void;
};

export interface TileRenderState {
  isDragging: boolean;
  // Only while editing.
  handleProps?: TileHandleProps;
}

// Screen reader texts, already translated. `name` is `getLabel(item)`,
// `position` is 1-based.
type TilePosition = {
  name: string;
  position: number;
  total: number;
};

export interface SortableTileGridAnnouncements {
  start: (info: TilePosition) => string;
  over: (info: TilePosition) => string;
  end: (info: TilePosition) => string;
  cancel: (info: TilePosition) => string;
}

interface SortableTileGridProps<T> {
  // In display order.
  items: T[];
  getKey: (item: T) => string;
  // Plain-text name of an item, for the drag announcements.
  getLabel: (item: T) => string;
  renderItem: (item: T, state: TileRenderState) => ReactNode;
  isEditing: boolean;
  // Fired once per drop, with every key in the new order.
  onReorder: (keys: string[]) => void;
  announcements: SortableTileGridAnnouncements;
  className?: string;
}

interface SortableCellProps {
  id: string;
  children: (state: TileRenderState) => ReactNode;
}

const SortableCell = ({ id, children }: SortableCellProps) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });

  return (
    <div
      ref={setNodeRef}
      // Grabbing anywhere on the tile drags it (a touch needs the 150 ms
      // hold, so a swipe still scrolls: touch-action stays pan-y until the
      // drag starts); the handle adds the keyboard path.
      {...listeners}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={clsx(
        "relative flex touch-pan-y [&>*]:flex-1",
        isDragging && "z-10 opacity-90 shadow-lg",
      )}
    >
      {children({
        isDragging,
        handleProps: { ...attributes, ref: setActivatorNodeRef },
      })}
    </div>
  );
};

// A grid of tiles the user can reorder by drag and drop (pointer, touch or
// keyboard). Not editing, it is a plain grid and no drag code is wired.
export const SortableTileGrid = <T,>({
  items,
  getKey,
  getLabel,
  renderItem,
  isEditing,
  onReorder,
  announcements,
  className,
}: SortableTileGridProps<T>) => {
  const dndId = useId();
  const keys = items.map(getKey);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 150, tolerance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  if (!isEditing) {
    return (
      <div className={className}>
        {items.map((item) => (
          <div key={getKey(item)} className="contents">
            {renderItem(item, { isDragging: false })}
          </div>
        ))}
      </div>
    );
  }

  const describe = (id: UniqueIdentifier, overId?: UniqueIdentifier) => {
    const index = keys.indexOf(String(overId ?? id));

    return {
      name: getLabel(items[keys.indexOf(String(id))]),
      position: index + 1,
      total: keys.length,
    };
  };

  const announce: Announcements = {
    onDragStart: ({ active }) => announcements.start(describe(active.id)),
    onDragOver: ({ active, over }) =>
      over
        ? announcements.over({
            ...describe(active.id),
            position: keys.indexOf(String(over.id)) + 1,
          })
        : undefined,
    onDragEnd: ({ active, over }) =>
      announcements.end(describe(active.id, over?.id)),
    onDragCancel: ({ active }) => announcements.cancel(describe(active.id)),
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    const from = keys.indexOf(String(active.id));
    const to = over ? keys.indexOf(String(over.id)) : -1;

    if (to !== -1 && from !== to) {
      onReorder(arrayMove(keys, from, to));
    }
  };

  return (
    <DndContext
      id={dndId}
      sensors={sensors}
      collisionDetection={closestCenter}
      accessibility={{ announcements: announce }}
      onDragEnd={handleDragEnd}
    >
      <SortableContext items={keys} strategy={rectSortingStrategy}>
        <div className={className}>
          {items.map((item) => (
            <SortableCell key={getKey(item)} id={getKey(item)}>
              {(state) => renderItem(item, state)}
            </SortableCell>
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );
};
