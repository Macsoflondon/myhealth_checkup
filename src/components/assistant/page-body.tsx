import type { ReactNode } from "react";
import { useShowsAssistant } from "@/hooks/use-shows-assistant";
import { LAUNCHER_PAGE_CLEARANCE } from "./site-assistant";

/** The document's body, with space at its end where the assistant's button shows. */
export function PageBody({ children }: { children: ReactNode }) {
  const showsAssistant = useShowsAssistant();
  return (
    <body className={showsAssistant ? LAUNCHER_PAGE_CLEARANCE : undefined}>
      {children}
    </body>
  );
}
