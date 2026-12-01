"use server";

import {
  NEUTRAL_FOUNDATION_INFORMATION_REQUEST_RESULT,
  foundationInformationRequestActionDependencies,
} from "@/lib/foundation-information-request-action-support";
import {
  foundationInformationRequestSchema,
  type FoundationInformationRequestInput,
} from "@/lib/validation/schemas";
import { alertPublicSubmissionFailure } from "@/lib/email/alert-public-submission-failure";

export type FoundationInformationRequestResult =
  | { success: true; message: string }
  | { success: false; error: string };

function getClientIp(headerList: Headers): string {
  return (
    headerList
      .get("x-forwarded-for")
      ?.split(",")[0]
      ?.trim() || "unknown"
  );
}

function toFoundationInformationRequestInput(
  input: FoundationInformationRequestInput | FormData,
): unknown {
  if (input instanceof FormData) {
    return {
      name: input.get("name"),
      email: input.get("email"),
      organization: input.get("organization"),
      phone: input.get("phone"),
      message: input.get("message"),
      website: input.get("website"),
    };
  }

  return input;
}

function isHoneypotTripped(raw: unknown): boolean {
  if (!raw || typeof raw !== "object") return false;
  const value = (raw as { website?: unknown }).website;
  return typeof value === "string" && value.trim().length > 0;
}

export async function submitFoundationInformationRequest(
  input: FoundationInformationRequestInput | FormData,
): Promise<FoundationInformationRequestResult> {
  const headerList = await foundationInformationRequestActionDependencies.headers();
  const ip = getClientIp(headerList);
  const { success: withinLimit } =
    await foundationInformationRequestActionDependencies.checkRateLimit(
      `${ip}:foundation-info-request`,
      {
        limit: 5,
        windowMs: 10 * 60_000,
      },
    );

  if (!withinLimit) {
    return {
      success: false,
      error: "Too many submissions. Please try again later.",
    };
  }

  const raw = toFoundationInformationRequestInput(input);

  // Bots that fill the hidden honeypot field get the same neutral success
  // message as real submitters, with no notification sent and no signal
  // that they were caught.
  if (isHoneypotTripped(raw)) {
    return NEUTRAL_FOUNDATION_INFORMATION_REQUEST_RESULT;
  }

  const parsed = foundationInformationRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: "Please check the form and try again." };
  }

  let chapter;
  try {
    chapter = await foundationInformationRequestActionDependencies.getCurrentChapter();
  } catch (error) {
    await alertPublicSubmissionFailure({ form: "Foundation inquiry", stage: "resolve chapter", error });
    return { success: false, error: "We could not deliver your inquiry. Please try again later." };
  }

  let submitterError: unknown;
  let adminError: unknown;
  try {
    const result = await foundationInformationRequestActionDependencies.sendFoundationInformationRequestNotification(
      {
        to: parsed.data.email,
        submitterName: parsed.data.name,
        submitterEmail: parsed.data.email,
        nonprofitName: chapter.name,
        organization: parsed.data.organization || undefined,
        phone: parsed.data.phone || undefined,
        message: parsed.data.message,
      },
    );
    submitterError = result.submitterError;
    adminError = result.adminError;
  } catch (error) {
    await alertPublicSubmissionFailure({ form: "Foundation inquiry", stage: "deliver inquiry to chapter", error });
    return { success: false, error: "We could not deliver your inquiry. Please try again later." };
  }

  if (submitterError || adminError) {
    console.error("[foundation-information-request] notification failed", {
      submitterError,
      adminError,
    });
    if (adminError) {
      await alertPublicSubmissionFailure({ form: "Foundation inquiry", stage: "deliver inquiry to chapter", error: adminError });
      return { success: false, error: "We could not deliver your inquiry. Please try again later." };
    }
  }

  return NEUTRAL_FOUNDATION_INFORMATION_REQUEST_RESULT;
}

export async function submitFoundationInformationRequestFormAction(
  _previousState: FoundationInformationRequestResult,
  formData: FormData,
): Promise<FoundationInformationRequestResult> {
  return submitFoundationInformationRequest(formData);
}
