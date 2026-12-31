import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  fetchClinicalSafety,
  freezePriceSyncs,
  releasePriceSyncs,
  SAFETY_DAYS,
  type ClinicalSafety,
} from "@/api/supabase/clinicalSafety.api";
import { ConfirmButton } from "@/components/control/confirm-button";
import { ReadState } from "@/components/control/read-state";
import { errorText } from "@/lib/admin/read-error";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertTriangle,
  ShieldAlert,
  Activity,
  Brain,
  Volume2,
  VolumeX,
  Lock,
  Unlock,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { createAlertTone, type AlertTone } from "@/lib/admin/alert-tone";
import { unannouncedCritical } from "@/lib/admin/critical-announcer";
import {
  countBySeverity,
  SAFETY_SEVERITIES,
  type SafetySeverity,
} from "@/lib/admin/clinical-safety";
import { formatDateTimeYear, formatTime } from "@/lib/os/format";

const severityStyle: Record<SafetySeverity, string> = {
  critical: "bg-red-600 text-white border-red-700",
  high: "bg-orange-500 text-white border-orange-600",
  medium: "bg-amber-400 text-black border-amber-500",
  low: "bg-slate-300 text-black border-brand-navy",
};

const REFRESH_MS = 30_000;
const REASON_LENGTH = 10;
const SHORT_REASON = `Give a reason of at least ${REASON_LENGTH} characters`;

export function ClinicalSafetyDashboard() {
  const [soundOn, setSoundOn] = useState(false);
  const safety = useQuery({
    queryKey: ["control", "clinical-safety"],
    queryFn: () => fetchClinicalSafety(),
    staleTime: REFRESH_MS / 2,
    refetchInterval: REFRESH_MS,
    // With the sound on the list is also read while this tab is in the
    // background: a sound nobody can hear until they come back is no alert.
    refetchIntervalInBackground: soundOn,
    refetchOnWindowFocus: true,
  });
  return (
    <ReadState query={safety} what="The safety signals" rows={6}>
      {(data) => (
        <Dashboard
          data={data}
          updatedAt={safety.dataUpdatedAt}
          onChanged={() => void safety.refetch()}
          soundOn={soundOn}
          onSoundChange={setSoundOn}
        />
      )}
    </ReadState>
  );
}

function Dashboard({
  data: { events, matching, freeze },
  updatedAt,
  onChanged,
  soundOn,
  onSoundChange,
}: {
  data: ClinicalSafety;
  updatedAt: number;
  onChanged: () => void;
  soundOn: boolean;
  onSoundChange: (on: boolean) => void;
}) {
  const [filter, setFilter] = useState<Set<SafetySeverity>>(
    new Set(SAFETY_SEVERITIES),
  );
  const [emergencyReason, setEmergencyReason] = useState("");
  const [unfreezeReason, setUnfreezeReason] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [loading, setLoading] = useState(false);
  const announced = useRef<Set<string>>(new Set());
  const tone = useRef<AlertTone | null>(null);

  // One string for the set of critical ids, so the effect runs when an
  // incident arrives or leaves and not when two of them swap places.
  const criticalKey = events
    .filter((e) => e.severity === "critical")
    .map((e) => e.id)
    .sort()
    .join("\n");
  useEffect(() => {
    if (!soundOn) return;
    const fresh = unannouncedCritical(
      criticalKey ? criticalKey.split("\n") : [],
      announced.current,
    );
    if (fresh.length === 0) return;
    for (const id of fresh) announced.current.add(id);
    tone.current?.play();
  }, [soundOn, criticalKey]);
  useEffect(() => () => tone.current?.close(), []);

  const toggleSound = () => {
    if (soundOn) {
      onSoundChange(false);
      return;
    }
    tone.current ??= createAlertTone();
    if (!tone.current.arm()) {
      toast({
        title: "This browser cannot play the alert sound",
        variant: "destructive",
      });
      return;
    }
    // It plays once now, so you hear what a critical alert sounds like. The
    // alerts already on screen are not announced a second time.
    tone.current.play();
    if (criticalKey)
      for (const id of criticalKey.split("\n")) announced.current.add(id);
    onSoundChange(true);
  };

  const filtered = events.filter((e) => filter.has(e.severity));
  const counts = countBySeverity(events);

  /** Runs a freeze or a release and says what happened. */
  const change = async (
    run: () => Promise<{ logged: boolean }>,
    done: string,
    failed: string,
  ): Promise<boolean> => {
    setLoading(true);
    try {
      const { logged } = await run();
      toast({
        title: done,
        description: logged
          ? "The change log has it."
          : "The change log could not be written. Note the time and the reason.",
      });
      onChanged();
      return true;
    } catch (error) {
      toast({
        title: failed,
        description: errorText(error),
        variant: "destructive",
      });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const triggerEmergencyFreeze = async () => {
    if (confirmText !== "FREEZE ALL") {
      toast({ title: "Type FREEZE ALL to confirm", variant: "destructive" });
      return;
    }
    if (emergencyReason.trim().length < REASON_LENGTH) {
      toast({ title: SHORT_REASON, variant: "destructive" });
      return;
    }
    if (
      await change(
        () => freezePriceSyncs(emergencyReason.trim()),
        "The price syncs are frozen",
        "The freeze was not set",
      )
    ) {
      setEmergencyReason("");
      setConfirmText("");
    }
  };

  const releaseFreeze = async () => {
    if (
      await change(
        () => releasePriceSyncs(unfreezeReason.trim()),
        "The price syncs run again from their next time",
        "The freeze was not released",
      )
    )
      setUnfreezeReason("");
  };

  const toggleSev = (s: SafetySeverity) => {
    const next = new Set(filter);
    if (next.has(s)) next.delete(s);
    else next.add(s);
    setFilter(next);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 flex-1 basis-60 text-sm text-muted-foreground">
          Incidents open now, with AI calls that failed in the last{" "}
          {SAFETY_DAYS} days. Last updated at{" "}
          {formatTime(new Date(updatedAt).toISOString(), { seconds: true })}.
          {matching > events.length
            ? ` The newest ${events.length} of ${matching} are counted.`
            : ""}
          {soundOn
            ? " The sound plays once for each new critical incident, also while this tab is in the background. A browser can delay it there by a minute or more."
            : ""}
        </p>
        <Button
          variant="outline"
          size="sm"
          aria-pressed={soundOn}
          onClick={toggleSound}
        >
          {soundOn ? (
            <Volume2 className="mr-2 h-4 w-4" />
          ) : (
            <VolumeX className="mr-2 h-4 w-4" />
          )}
          Critical alert sound: {soundOn ? "on" : "off"}
        </Button>
      </div>

      {freeze && (
        <Alert className="border-red-600 bg-red-50 dark:bg-red-950/30">
          <Lock className="h-4 w-4" />
          <AlertTitle className="text-red-700 dark:text-red-300">
            The price syncs are frozen
          </AlertTitle>
          <AlertDescription className="space-y-3">
            <p className="break-words text-sm">
              Since {formatDateTimeYear(freeze.created_at)}. {freeze.reason}
            </p>
            <div className="flex flex-wrap gap-2">
              <Input
                placeholder="Why it can be released"
                aria-label="Why it can be released, at least 10 characters"
                value={unfreezeReason}
                onChange={(e) => setUnfreezeReason(e.target.value)}
                className="max-w-md"
              />
              <ConfirmButton
                variant="outline"
                icon={<Unlock aria-hidden />}
                pending={loading}
                disabled={unfreezeReason.trim().length < REASON_LENGTH}
                title="Let the price syncs run again?"
                description="Each provider's sync runs at its next time and can change prices on the site."
                confirmLabel="Release the freeze"
                onConfirm={() => void releaseFreeze()}
              >
                Release
              </ConfirmButton>
            </div>
          </AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {SAFETY_SEVERITIES.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={filter.has(s)}
            onClick={() => toggleSev(s)}
            className={`rounded-lg border-2 p-4 text-left transition ${filter.has(s) ? severityStyle[s] : "opacity-40 border-dashed"}`}
          >
            <div className="text-xs uppercase tracking-widest">{s}</div>
            <div className="text-3xl font-bold">{counts[s]}</div>
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Activity className="h-4 w-4" /> Signals ({filtered.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="max-h-[600px] overflow-y-auto space-y-2">
            {filtered.length === 0 && (
              <p className="text-sm text-muted-foreground">
                {events.length === 0
                  ? `No incident is open, and no AI call failed in the last ${SAFETY_DAYS} days.`
                  : "No signal has the severities you picked."}
              </p>
            )}
            {filtered.map((e) => (
              <div
                key={e.id}
                className="flex items-start gap-3 rounded border p-3"
              >
                <Badge className={severityStyle[e.severity]}>
                  {e.severity}
                </Badge>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    {e.source === "ai_operation" && (
                      <Brain className="h-3 w-3" />
                    )}
                    {e.source === "soc_incident" && (
                      <ShieldAlert className="h-3 w-3" />
                    )}
                    <span className="min-w-0 break-words">{e.title}</span>
                  </div>
                  {e.detail && (
                    <div className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                      {e.detail}
                    </div>
                  )}
                  <div className="mt-1 text-[10px] uppercase text-muted-foreground">
                    {formatDateTimeYear(e.at)}
                  </div>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className={freeze ? "border-brand-navy" : "border-red-300"}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <AlertTriangle className="h-4 w-4 text-red-600" /> Emergency
              override
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-muted-foreground">
              Stops every price sync from its next run, on schedule or started
              by hand, so no sync can write a price or hide a test. A run under
              way finishes. The site keeps the last stored prices. Test
              matching, clean-up jobs and the AI tools carry on. The change log
              records who froze the syncs and why.
            </p>
            <Textarea
              placeholder="Why are you freezing it? At least 10 characters"
              aria-label="Reason for the freeze, at least 10 characters"
              value={emergencyReason}
              onChange={(e) => setEmergencyReason(e.target.value)}
              rows={3}
              disabled={!!freeze}
            />
            <Input
              placeholder='Type "FREEZE ALL" to confirm'
              aria-label="Type FREEZE ALL to confirm"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              disabled={!!freeze}
            />
            <Button
              variant="destructive"
              className="w-full"
              onClick={triggerEmergencyFreeze}
              disabled={loading || !!freeze}
            >
              <Lock className="mr-2 h-4 w-4" />
              {freeze ? "The price syncs are frozen" : "Freeze the price syncs"}
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
