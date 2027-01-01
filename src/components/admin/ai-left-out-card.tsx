import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Brain } from "lucide-react";
import { ReadState } from "@/components/control/read-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { LEFT_OUT_DAYS, type AiLeftOut } from "@/lib/admin/ai-left-out";
import { adminAiLeftOut } from "@/lib/admin/control-data.functions";
import { toReadError } from "@/lib/admin/read-error";
import { formatInt } from "@/lib/os/format";

function leftOutText({ figures }: AiLeftOut): string {
  if (!figures) return "Not recorded";
  const { replies, recorded, leftOut } = figures;
  if (replies === 0) return "No reply yet";
  if (recorded === 0) return "Not recorded";
  const unknown = replies - recorded;
  return `${formatInt(leftOut)} of ${formatInt(recorded)}${
    unknown > 0 ? `, and ${formatInt(unknown)} not recorded` : ""
  }`;
}

/** How often each AI tool's rules left words of the model out of a reply. */
export function AiLeftOutCard() {
  const read = useServerFn(adminAiLeftOut);
  const tools = useQuery({
    queryKey: ["control", "ai-left-out"],
    queryFn: () =>
      read().catch((error: Error) => {
        throw toReadError(error);
      }),
    staleTime: 60_000,
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Brain className="h-4 w-4" aria-hidden /> Words left out of AI replies
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">
          The last {LEFT_OUT_DAYS} days. Each tool checks what the AI wrote and
          leaves out or replaces words its rules refuse, such as advice or a
          price that is not listed. The words are not kept.
        </p>
        <ReadState query={tools} what="The AI reply counts" rows={4}>
          {(rows) => (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tool</TableHead>
                  <TableHead className="text-right">AI replies</TableHead>
                  <TableHead className="text-right">
                    Replies with words left out
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((tool) => (
                  <TableRow key={tool.name}>
                    <TableCell>{tool.name}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {tool.figures
                        ? formatInt(tool.figures.replies)
                        : "Not recorded"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {leftOutText(tool)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </ReadState>
      </CardContent>
    </Card>
  );
}
