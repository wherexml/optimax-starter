import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Settings2 } from "lucide-react";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { isLockedColumn, reorderColumns } from "./column-settings-utils";
import { TABLE_DENSITIES, TABLE_DENSITY_LABELS, type TableDensity } from "./table-density";

const DENSITY_OPTIONS = TABLE_DENSITIES.map((value) => ({
  value,
  label: TABLE_DENSITY_LABELS[value],
}));

type ColumnConfig = { visible: boolean; width: number };

interface SortableColumnItemProps {
  columnKey: string;
  visible: boolean;
  label: string;
  onToggle: () => void;
}

function SortableColumnItem({ columnKey, visible, label, onToggle }: SortableColumnItemProps) {
  const checkboxId = useId();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: columnKey,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      className="flex items-center gap-2 p-2 hover:bg-accent rounded"
    >
      <div {...listeners} className="cursor-move touch-none">
        <GripVertical className="h-4 w-4 text-muted-foreground" />
      </div>
      <Checkbox id={checkboxId} checked={visible} onCheckedChange={onToggle} />
      <label htmlFor={checkboxId} className="text-sm flex-1 cursor-pointer">
        {label}
      </label>
    </div>
  );
}

interface ColumnSettingsProps {
  columns: Record<string, ColumnConfig>;
  columnOrder: string[];
  columnLabels: Record<string, string>;
  onColumnsChange: (columns: Record<string, ColumnConfig>, order: string[]) => void;
  translations?: {
    columnSettings?: string;
    dragToReorder?: string;
  };
  /** Row density; the row height section renders only when both props are provided. */
  density?: TableDensity;
  onDensityChange?: (next: TableDensity) => void;
}

export function ColumnSettings({
  columns,
  columnOrder,
  columnLabels,
  onColumnsChange,
  translations = {},
  density,
  onDensityChange,
}: ColumnSettingsProps) {
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const toggleColumn = (columnKey: string) => {
    const newColumns = {
      ...columns,
      [columnKey]: {
        ...columns[columnKey],
        visible: !(columns[columnKey]?.visible ?? true),
      },
    };
    onColumnsChange(newColumns, columnOrder);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    const activeId = String(active.id);
    const overId = over ? String(over.id) : null;

    if (isLockedColumn(activeId) || (overId && isLockedColumn(overId))) {
      return;
    }

    if (overId && activeId !== overId) {
      onColumnsChange(columns, reorderColumns(columnOrder, activeId, overId));
    }
  };

  const sortableColumns = columnOrder.filter((col) => !isLockedColumn(col));

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1.5"
          onClick={(e) => e.stopPropagation()}
        >
          <Settings2 className="size-3.5" />
          {translations.columnSettings || "Column Settings"}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 max-h-[500px] overflow-auto">
        <div className="flex flex-col gap-4">
          {density && onDensityChange && (
            <div className="flex flex-col gap-2">
              <h4 className="m-0 font-semibold text-sm">行高</h4>
              <SegmentedControl
                label="行高"
                size="sm"
                value={density}
                onValueChange={onDensityChange}
                options={DENSITY_OPTIONS}
              />
            </div>
          )}
          <h4 className="font-semibold text-sm">
            {translations.dragToReorder || "Drag to Reorder"}
          </h4>
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext items={sortableColumns} strategy={verticalListSortingStrategy}>
              {sortableColumns.map((columnKey) => (
                <SortableColumnItem
                  key={columnKey}
                  columnKey={columnKey}
                  visible={columns[columnKey]?.visible ?? true}
                  label={columnLabels[columnKey] || columnKey}
                  onToggle={() => toggleColumn(columnKey)}
                />
              ))}
            </SortableContext>
          </DndContext>
        </div>
      </PopoverContent>
    </Popover>
  );
}
