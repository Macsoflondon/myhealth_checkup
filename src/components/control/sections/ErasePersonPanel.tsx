import { useId, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import {
  erasePersonData,
  findPersonData,
  HELD_LABELS,
  type Person,
  type PersonData,
} from "@/api/supabase/person-data.api";
import { ERASE_REASON_LENGTH } from "@/api/supabase/complaints.api";
import { BusyButton } from "@/components/control/busy-button";
import { Input } from "@/components/ui/input";
import { errorText } from "@/lib/admin/read-error";
import { formatInt } from "@/lib/os/format";
import { ConfirmButton } from "../confirm-button";

/** What was found, and whether there is anything here to erase. */
function Found({ found }: { found: PersonData }) {
  const held = Object.entries(found.held);
  return (
    <div className="space-y-2 text-sm">
      {held.length === 0 && found.account !== "member" ? (
        <p>Nothing that can be erased here is kept under this.</p>
      ) : (
        <ul className="list-disc space-y-1 pl-5">
          {held.map(([store, rows]) => (
            <li key={store}>
              {HELD_LABELS[store] ?? store}: {formatInt(rows)}
            </li>
          ))}
          {found.account === "member" && (
            <li>A member account, with everything saved in it</li>
          )}
        </ul>
      )}
      {found.account === "staff" && (
        <p>
          This address has an administrator or moderator account. That account
          stays: remove it in Supabase.
        </p>
      )}
      {found.alert_recipient && (
        <p>
          This address receives alerts. Remove it under Alert routing if it
          should go too.
        </p>
      )}
    </div>
  );
}

/** What is true once the database has answered: a file goes later than a row. */
function erasedWords({ files_waiting: files = 0 }: PersonData): string {
  if (files === 0) return "Erased. Nothing listed is left.";
  return files === 1
    ? "Erased, but for 1 uploaded file. A job deletes it within the hour. If that fails, the job tries again every hour and the alert addresses get an email."
    : `Erased, but for ${formatInt(files)} uploaded files. A job deletes them within the hour. If that fails, the job tries again every hour and the alert addresses get an email.`;
}

/** Finds everything kept under one person's address, then erases it. */
export function ErasePersonPanel() {
  const queryClient = useQueryClient();
  const id = useId();
  const [email, setEmail] = useState("");
  const [session, setSession] = useState("");
  const [reason, setReason] = useState("");
  // The person the counts on screen belong to: erasing uses these, never what
  // was typed after the look.
  const [looked, setLooked] = useState<Person | null>(null);

  const find = useMutation({ mutationFn: findPersonData });
  const erase = useMutation({
    mutationFn: (person: Person) => erasePersonData(person, reason.trim()),
    onSuccess: (done) => {
      toast.success(done.files_waiting ? "Erased, files to follow" : "Erased", {
        description: "The change log keeps the counts and your reason.",
      });
      setLooked(null);
      setEmail("");
      setSession("");
      setReason("");
      find.reset();
      return queryClient.invalidateQueries({ queryKey: ["control"] });
    },
  });

  const nothingTyped = email.trim() === "" && session.trim() === "";
  const look = (event: FormEvent) => {
    event.preventDefault();
    // Enter in a field sends the form past a button that only looks disabled.
    if (find.isPending || nothingTyped) return;
    const person = { email: email.trim(), session: session.trim() };
    erase.reset();
    setLooked(person);
    find.mutate(person);
  };
  const changed = () => {
    setLooked(null);
    find.reset();
    erase.reset();
  };
  const found = looked ? find.data : undefined;
  const canErase =
    found !== undefined &&
    (Object.keys(found.held).length > 0 || found.account === "member");

  return (
    <details className="mt-6 rounded-xl border bg-card p-4">
      <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold">
        Erase a person&apos;s data
      </summary>
      <div className="mt-2 space-y-4">
        <p className="text-sm text-muted-foreground">
          Use this when someone asks us to erase what we hold about them. Check
          first that the request comes from the person. If they only want our
          emails to stop, ask them to use the unsubscribe link: erasing also
          deletes the record that they opted out.
        </p>
        <p className="text-sm text-muted-foreground">
          Only the address you type is searched. Capital letters make no
          difference. An address with an extra dot or a plus sign counts as a
          different one, so ask the person which addresses they used and look up
          each.
        </p>
        <form onSubmit={look} className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <label htmlFor={`${id}-email`} className="text-xs font-medium">
              Email address
            </label>
            <Input
              id={`${id}-email`}
              type="email"
              autoComplete="off"
              maxLength={254}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                changed();
              }}
            />
          </div>
          <div className="space-y-1">
            <label htmlFor={`${id}-session`} className="text-xs font-medium">
              Test finder session id, if they gave one
            </label>
            <Input
              id={`${id}-session`}
              autoComplete="off"
              maxLength={128}
              value={session}
              onChange={(e) => {
                setSession(e.target.value);
                changed();
              }}
            />
          </div>
          <BusyButton
            type="submit"
            variant="outline"
            size="sm"
            className="h-10 sm:col-span-2 sm:justify-self-start"
            busy={find.isPending}
            busyText="Looking for what we hold"
            disabled={nothingTyped}
          >
            {find.isPending ? "Looking" : "Find what we hold"}
          </BusyButton>
        </form>

        {find.isError && looked && (
          <p role="alert" className="break-words text-sm text-rose-700">
            Not read. {errorText(find.error)}
          </p>
        )}
        <div role="status">
          {found && <Found found={found} />}
          {erase.isSuccess && !looked && (
            <p className="text-sm">{erasedWords(erase.data)}</p>
          )}
        </div>

        {canErase && looked && (
          <div className="space-y-2">
            <label htmlFor={`${id}-reason`} className="text-xs font-medium">
              Reason, at least {ERASE_REASON_LENGTH} characters
            </label>
            <div className="flex flex-wrap gap-2">
              <Input
                id={`${id}-reason`}
                value={reason}
                maxLength={500}
                aria-describedby={`${id}-help`}
                onChange={(e) => setReason(e.target.value)}
                className="h-10 min-w-0 flex-1 basis-60"
              />
              <ConfirmButton
                size="sm"
                variant="outline"
                className="h-10"
                destructive
                icon={<Trash2 aria-hidden />}
                pending={erase.isPending}
                disabled={reason.trim().length < ERASE_REASON_LENGTH}
                title="Erase everything listed?"
                description="This deletes it for good. It cannot be undone."
                confirmLabel="Erase"
                onConfirm={() => erase.mutate(looked)}
              >
                Erase
              </ConfirmButton>
            </div>
            <p id={`${id}-help`} className="text-xs text-muted-foreground">
              The change log keeps your reason. Leave out the person&apos;s name
              and address. Emails in the support mailbox and the email
              service&apos;s own log are separate copies: delete them there too.
            </p>
            {erase.isError && (
              <p role="alert" className="break-words text-sm text-rose-700">
                Not erased. {errorText(erase.error)}
              </p>
            )}
          </div>
        )}
      </div>
    </details>
  );
}
