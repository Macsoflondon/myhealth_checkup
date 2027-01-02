import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MEDICHECKS_SORTS, type MedichecksSort } from "@/lib/listing-order";

export type MedichecksSortOption = MedichecksSort;

interface SortControlProps {
  value: MedichecksSortOption;
  onChange: (value: MedichecksSortOption) => void;
  resultCount?: number;
}

const SortControl = ({ value, onChange, resultCount }: SortControlProps) => {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 py-4">
      {resultCount !== undefined && (
        <p className="text-sm text-muted-foreground">
          {resultCount} product{resultCount !== 1 ? "s" : ""}
        </p>
      )}
      <div className="flex items-center gap-2 ml-auto">
        <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Sort By
        </span>
        <Select
          value={value}
          onValueChange={(v) => onChange(v as MedichecksSortOption)}
        >
          <SelectTrigger className="w-[200px] bg-background">
            <SelectValue placeholder="Most biomarkers" />
          </SelectTrigger>
          <SelectContent>
            {MEDICHECKS_SORTS.map(({ value: key, label }) => (
              <SelectItem key={key} value={key}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
};

export default SortControl;
