import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import {
  CONTACT_REFUSED,
  contactInputSchema,
  type ContactInput,
} from "./contact.shared";

/** The form's fields, or one sentence. Never the list of failed rules. */
export function readContactInput(data: unknown): ContactInput {
  const parsed = contactInputSchema.safeParse(data);
  // A filled hidden field is a robot. It is told the form was refused: the
  // answer never claims a message was sent when none was.
  if (!parsed.success || parsed.data.hp) throw new Error(CONTACT_REFUSED);
  return parsed.data;
}

/**
 * The browser loads this file too, so the server code is imported inside the
 * handler, which the browser's copy leaves out. In an exported function here
 * the same import stopped the whole contact page from loading.
 */
export const submitContactMessage = createServerFn({ method: "POST" })
  .inputValidator(readContactInput)
  .handler(async ({ data }) => {
    const { handleContactMessage } = await import("./contact-handler.server");
    return handleContactMessage(data, getRequest());
  });
