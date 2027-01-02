import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { AlertTriangle, ClipboardList, Search, Target } from "lucide-react";
import { detectGaps } from "@/api/supabase/gapDetector.api";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAiConsent } from "@/hooks/use-ai-consent";
import { AiConsentBox, AiConsentReason } from "./ai-consent-box";
import { GapResults } from "./gap-results";

// Keep the ages, values and length in step with
// supabase/functions/hidden-gap-detector/validate.ts. Under 18 the function
// answers with GP advice and no tests, so the form lets the age through.
const AGE_MIN = 0;
const AGE_MAX = 100;
const CONDITIONS_MAX = 200;

const GENDER_OPTIONS = [
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
  { value: "other", label: "Prefer not to say" },
];

const LIFESTYLE_OPTIONS = [
  { value: "sedentary", label: "Mostly sitting (desk job, little exercise)" },
  { value: "lightly-active", label: "Lightly active (some exercise)" },
  { value: "moderate", label: "Moderately active (once or twice a week)" },
  { value: "active", label: "Active (three or four times a week)" },
  { value: "very-active", label: "Very active (most days)" },
];

const CHECKUP_OPTIONS = [
  { value: "0", label: "Within the last year" },
  { value: "1", label: "1 to 2 years ago" },
  { value: "3", label: "3 to 5 years ago" },
  { value: "5", label: "More than 5 years ago" },
  { value: "never", label: "I have never had one" },
];

const STEPS = [
  {
    icon: ClipboardList,
    title: "Tell us a little",
    detail: "Your age, gender and how active you are",
  },
  {
    icon: Search,
    title: "We compare",
    detail: "With NHS check ages and what a usual check covers",
  },
  {
    icon: Target,
    title: "See the gaps",
    detail: "And listed tests from every provider we compare",
  },
];

function SelectField({
  id,
  label,
  value,
  options,
  onChange,
  optional = false,
}: {
  id: string;
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
  optional?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>
        {label}
        {optional ? " (optional)" : ""}
      </Label>
      <select
        id={id}
        required={!optional}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 w-full rounded-md border bg-background px-3 py-2 text-sm"
      >
        <option value="">Please choose</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

const HiddenGapDetector = () => {
  const [age, setAge] = useState("");
  const [gender, setGender] = useState("");
  const [lifestyle, setLifestyle] = useState("");
  const [lastCheckup, setLastCheckup] = useState("");
  const [conditions, setConditions] = useState("");
  const [showResults, setShowResults] = useState(false);
  const consent = useAiConsent("anthropic");

  const detection = useMutation({
    mutationFn: detectGaps,
    onSuccess: () => {
      setShowResults(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (detection.isPending || !consent.maySend()) return;
    detection.mutate({
      age: Number(age),
      gender,
      lifestyle: lifestyle || null,
      lastCheckupYears: lastCheckup || null,
      existingConditions: conditions.trim() || null,
    });
  };

  if (showResults && detection.data)
    return (
      <GapResults
        result={detection.data}
        onRestart={() => {
          setShowResults(false);
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
      />
    );

  return (
    <div className="mx-auto max-w-2xl space-y-6 p-4 sm:p-6">
      <div className="space-y-3 text-center">
        <h1 className="font-heading text-2xl font-bold text-brand-navy sm:text-3xl">
          Hidden gap detector
        </h1>
        <p className="mx-auto max-w-md text-sm text-brand-navy/80 sm:text-base">
          See which free checks the NHS offers at your age, and which areas a
          usual health check often leaves out.
        </p>
      </div>

      <Alert className="border-amber-200 bg-amber-50">
        <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
        <AlertDescription className="text-sm text-amber-900">
          <strong>Information only.</strong> This tool cannot see your medical
          records and does not give medical advice. If you have symptoms, please
          speak to your GP.
        </AlertDescription>
      </Alert>

      <ol className="grid grid-cols-1 gap-3 text-center sm:grid-cols-3">
        {STEPS.map(({ icon: Icon, title, detail }) => (
          <li key={title} className="space-y-1 rounded-xl bg-muted/50 p-3">
            <Icon
              className="mx-auto h-5 w-5 text-brand-navy"
              aria-hidden="true"
            />
            <p className="text-sm font-semibold text-brand-navy">{title}</p>
            <p className="text-xs text-brand-navy/70">{detail}</p>
          </li>
        ))}
      </ol>

      <Card className="border-2 p-6">
        <form onSubmit={submit} className="space-y-5">
          <h2 className="font-heading text-lg font-semibold text-brand-navy">
            About you
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="gap-age">Age</Label>
              <Input
                id="gap-age"
                type="number"
                inputMode="numeric"
                required
                min={AGE_MIN}
                max={AGE_MAX}
                step={1}
                value={age}
                onChange={(event) => setAge(event.target.value)}
              />
            </div>
            <SelectField
              id="gap-gender"
              label="Gender"
              value={gender}
              options={GENDER_OPTIONS}
              onChange={setGender}
            />
          </div>
          <SelectField
            id="gap-lifestyle"
            label="How active are you?"
            value={lifestyle}
            options={LIFESTYLE_OPTIONS}
            onChange={setLifestyle}
            optional
          />
          <SelectField
            id="gap-checkup"
            label="When did you last have a full health check?"
            value={lastCheckup}
            options={CHECKUP_OPTIONS}
            onChange={setLastCheckup}
            optional
          />
          <div className="space-y-1.5">
            <Label htmlFor="gap-conditions">
              Health conditions or concerns (optional)
            </Label>
            <Textarea
              id="gap-conditions"
              rows={3}
              maxLength={CONDITIONS_MAX}
              value={conditions}
              onChange={(event) => setConditions(event.target.value)}
              placeholder="E.g. my mum has osteoporosis, or I often feel tired"
              aria-describedby="gap-conditions-help gap-conditions-notice"
            />
            <p id="gap-conditions-help" className="text-xs text-brand-navy/70">
              Up to {CONDITIONS_MAX} characters. We do not store your answers.
            </p>
          </div>
          <AiConsentBox consent={consent} id="gap-conditions-notice" />
          {detection.isError && (
            <p role="alert" className="text-sm font-medium text-destructive">
              {detection.error.message}
            </p>
          )}
          <AiConsentReason consent={consent} />
          <Button
            type="submit"
            size="lg"
            className="w-full aria-disabled:opacity-60"
            aria-disabled={detection.isPending || undefined}
            {...consent.sendProps}
          >
            {detection.isPending ? "Checking for gaps" : "Show my gaps"}
          </Button>
        </form>
      </Card>

      <p className="text-center text-xs text-brand-navy/70">
        NHS check ages come from GOV.UK (January 2026).
      </p>
    </div>
  );
};

export default HiddenGapDetector;
