import { useState } from "react";
import { AiConsentBox, AiConsentReason } from "@/components/ai/ai-consent-box";
import { useAiConsent } from "@/hooks/use-ai-consent";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Plus, Trash2, Search, Loader2, FlaskConical } from "lucide-react";
import {
  useBiomarkersLibrary,
  BiomarkerDefinition,
} from "@/hooks/useBiomarkersLibrary";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

export interface BiomarkerEntry {
  biomarkerName: string;
  value: number | string;
  unit: string;
}

interface BiomarkerInputFormProps {
  onSubmit: (
    readings: BiomarkerEntry[],
    gender?: "male" | "female",
    age?: number,
  ) => void;
  isLoading: boolean;
}

/** Each name is one the biomarker library holds, so its unit fills in. */
export const COMMON_PANELS = [
  {
    name: "Full Blood Count",
    biomarkers: [
      "Haemoglobin",
      "Red Blood Cell Count",
      "White Blood Cells",
      "Platelets",
      "Haematocrit",
    ],
  },
  {
    name: "Lipid Profile",
    biomarkers: [
      "Total Cholesterol",
      "HDL Cholesterol",
      "LDL Cholesterol",
      "Triglycerides",
    ],
  },
  {
    name: "Thyroid Panel",
    biomarkers: ["TSH", "Free T4", "Free T3"],
  },
  {
    name: "Liver Function",
    biomarkers: ["ALT", "AST", "ALP", "GGT", "Total Bilirubin", "Albumin"],
  },
  {
    name: "Kidney Function",
    biomarkers: ["Creatinine", "Urea", "eGFR"],
  },
  {
    name: "Diabetes Markers",
    biomarkers: ["HbA1c", "Glucose"],
  },
];

/** What a control in a row is called: its biomarker, or the row's number. */
const rowName = (entry: BiomarkerEntry, index: number): string =>
  entry.biomarkerName || `biomarker ${index + 1}`;

export function BiomarkerInputForm({
  onSubmit,
  isLoading,
}: BiomarkerInputFormProps) {
  const [entries, setEntries] = useState<BiomarkerEntry[]>([
    { biomarkerName: "", value: "", unit: "" },
  ]);
  const [gender, setGender] = useState<"male" | "female" | undefined>();
  const [age, setAge] = useState<number | undefined>();
  const [openBiomarkerIndex, setOpenBiomarkerIndex] = useState<number | null>(
    null,
  );
  const [searchQuery, setSearchQuery] = useState("");

  const {
    searchBiomarkers,
    getBiomarkerInfo,
    isLoading: isLibraryLoading,
    isError: isLibraryError,
  } = useBiomarkersLibrary();

  const consent = useAiConsent("google");

  const addEntry = () => {
    setEntries([...entries, { biomarkerName: "", value: "", unit: "" }]);
  };

  const removeEntry = (index: number) => {
    if (entries.length > 1) {
      setEntries(entries.filter((_, i) => i !== index));
    }
  };

  const updateEntry = (index: number, change: Partial<BiomarkerEntry>) => {
    setEntries((prev) =>
      prev.map((entry, i) => (i === index ? { ...entry, ...change } : entry)),
    );
  };

  const selectBiomarker = (index: number, biomarker: BiomarkerDefinition) => {
    updateEntry(index, {
      biomarkerName: biomarker.biomarker_name,
      // The unit of the biomarker chosen before would be wrong for this one.
      unit: biomarker.unit_of_measurement ?? "",
    });
    setOpenBiomarkerIndex(null);
    setSearchQuery("");
  };

  const addPanel = (panelBiomarkers: string[]) => {
    const newEntries = panelBiomarkers.map((name) => {
      const info = getBiomarkerInfo(name);
      return {
        biomarkerName: name,
        value: "",
        unit: info?.unit_of_measurement || "",
      };
    });

    // Filter out empty entries and add panel biomarkers
    const nonEmptyEntries = entries.filter((e) => e.biomarkerName.trim());
    setEntries([...nonEmptyEntries, ...newEntries]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading || !consent.maySend()) return;

    const validEntries = entries
      .filter(
        (e) =>
          e.biomarkerName.trim() && e.value !== "" && !isNaN(Number(e.value)),
      )
      .map((e) => ({
        biomarkerName: e.biomarkerName,
        value: Number(e.value),
        unit: e.unit,
      }));

    if (validEntries.length === 0) return;

    onSubmit(validEntries, gender, age);
  };

  const isValid = entries.some(
    (e) => e.biomarkerName.trim() && e.value !== "" && !isNaN(Number(e.value)),
  );

  const searchResults = searchBiomarkers(searchQuery);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FlaskConical className="h-5 w-5 text-primary" />
          Enter Your Biomarker Readings
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Quick Add Panels */}
          <div className="space-y-2">
            <p id="quick-add-label" className="text-sm font-medium">
              Quick Add Common Panels
            </p>
            <div
              role="group"
              aria-labelledby="quick-add-label"
              className="flex flex-wrap gap-2"
            >
              {COMMON_PANELS.map((panel) => (
                <Button
                  key={panel.name}
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isLibraryLoading}
                  onClick={() => addPanel(panel.biomarkers)}
                >
                  + {panel.name}
                </Button>
              ))}
            </div>
          </div>

          {/* Demographics */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="gender">Gender (for reference ranges)</Label>
              <Select
                value={gender}
                onValueChange={(v) => setGender(v as "male" | "female")}
              >
                <SelectTrigger id="gender">
                  <SelectValue placeholder="Select gender" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="male">Male</SelectItem>
                  <SelectItem value="female">Female</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="age">Age (optional)</Label>
              <Input
                id="age"
                type="number"
                min={1}
                max={120}
                value={age || ""}
                onChange={(e) =>
                  setAge(e.target.value ? Number(e.target.value) : undefined)
                }
                placeholder="Your age"
              />
            </div>
          </div>

          {/* Biomarker Entries */}
          <div className="space-y-4">
            <p className="text-sm font-medium">Biomarker Readings</p>

            {entries.map((entry, index) => (
              <div key={index} className="flex gap-2 items-start">
                <div className="flex-1">
                  <Popover
                    open={openBiomarkerIndex === index}
                    onOpenChange={(open) => {
                      setOpenBiomarkerIndex(open ? index : null);
                      setSearchQuery("");
                    }}
                  >
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        type="button"
                        role="combobox"
                        aria-expanded={openBiomarkerIndex === index}
                        aria-label={
                          entry.biomarkerName
                            ? `Biomarker ${index + 1}: ${entry.biomarkerName}`
                            : `Select biomarker ${index + 1}`
                        }
                        className="w-full justify-between"
                      >
                        {entry.biomarkerName || "Select biomarker..."}
                        <Search className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-[300px] p-0" align="start">
                      {/* searchBiomarkers has filtered: a second filter on the
                          name would drop matches on a code or synonym. */}
                      <Command shouldFilter={false} label="Search biomarkers">
                        <CommandInput
                          placeholder="Search biomarkers..."
                          value={searchQuery}
                          onValueChange={setSearchQuery}
                        />
                        <CommandList>
                          <CommandEmpty>
                            {isLibraryLoading
                              ? "Loading biomarkers..."
                              : isLibraryError
                                ? "We could not load the biomarkers. Reload the page to try again."
                                : "No biomarker found."}
                          </CommandEmpty>
                          <CommandGroup>
                            {searchResults.map((bio) => (
                              <CommandItem
                                key={bio.id}
                                value={bio.id}
                                onSelect={() => selectBiomarker(index, bio)}
                              >
                                <div className="flex flex-col">
                                  <span className="font-medium">
                                    {bio.biomarker_name}
                                  </span>
                                  <span className="text-xs text-muted-foreground">
                                    {bio.category} •{" "}
                                    {bio.unit_of_measurement || "Various units"}
                                  </span>
                                </div>
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                </div>

                <div className="w-24">
                  <Input
                    type="number"
                    step="any"
                    value={entry.value}
                    onChange={(e) =>
                      updateEntry(index, { value: e.target.value })
                    }
                    aria-label={`Value for ${rowName(entry, index)}`}
                    placeholder="Value"
                  />
                </div>

                <div className="w-20">
                  <Input
                    type="text"
                    value={entry.unit}
                    onChange={(e) =>
                      updateEntry(index, { unit: e.target.value })
                    }
                    aria-label={`Unit for ${rowName(entry, index)}`}
                    placeholder="Unit"
                  />
                </div>

                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => removeEntry(index)}
                  disabled={entries.length === 1}
                  aria-label={`Remove ${rowName(entry, index)}`}
                  className="shrink-0"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            ))}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addEntry}
              className="w-full"
            >
              <Plus className="h-4 w-4 mr-2" />
              Add Another Biomarker
            </Button>
          </div>

          {/* Submit */}
          <AiConsentBox consent={consent} />
          <AiConsentReason consent={consent} />
          <Button
            type="submit"
            aria-disabled={!isValid || isLoading || undefined}
            {...consent.sendProps}
            className="w-full aria-disabled:opacity-60"
          >
            {isLoading ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Analysing Your Results...
              </>
            ) : (
              "Analyse My Results"
            )}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
