import crypto from "node:crypto";
import { Resend } from "resend";
import { getEmailFrom, getResendApiKey } from "./config";

const FAILURE_RECIPIENT = "josephfenderson@gmail.com";

export type PublicSubmissionForm =
  | "Scholarship"
  | "Initiative tracker"
  | "Membership interest"
  | "Member access request"
  | "Sigma Beta interest"
  | "Foundation inquiry"
  | "Shoes for Kids";

export type SubmissionFailure = {
  form: PublicSubmissionForm;
  stage: string;
  reference?: string;
  error?: unknown;
};

function errorSummary(error: unknown) {
  if (!error || typeof error !== "object") return { code: "unknown", type: "unknown" };
  const value = error as { code?: unknown; name?: unknown };
  return {
    code: String(value.code ?? "unknown").slice(0, 100),
    type: String(value.name ?? "unknown").slice(0, 100),
  };
}

export const submissionFailureAlertDependencies = {
  send: async (apiKey: string, recipient: string, subject: string, body: string) =>
    new Resend(apiKey).emails.send({
      from: getEmailFrom(),
      to: recipient,
      subject,
      text: body,
    }),
};

/** Best effort: alert delivery must not replace the original form error. */
export async function alertPublicSubmissionFailure(failure: SubmissionFailure) {
  const reference = failure.reference ?? crypto.randomUUID();
  const { code, type } = errorSummary(failure.error);
  console.error("[public-submission] failed", {
    form: failure.form, stage: failure.stage, reference, code, type,
  });

  const apiKey = getResendApiKey();
  if (!apiKey) {
    console.error("[public-submission] failure alert unavailable: RESEND_API_KEY is missing", { reference });
    return;
  }

  try {
    const result = await submissionFailureAlertDependencies.send(
      apiKey,
      FAILURE_RECIPIENT,
      `[Site] ${failure.form} submission failed`,
      [
        `Form: ${failure.form}`,
        `Stage: ${failure.stage}`,
        `Reference: ${reference}`,
        `Time: ${new Date().toISOString()}`,
        `Error code: ${code}`,
        `Error type: ${type}`,
        "",
        "Check the hosting logs using the reference above. No applicant details or uploaded files are included.",
      ].join("\n"),
    );
    if (result.error) console.error("[public-submission] failure alert delivery failed", { reference, error: result.error });
  } catch (error) {
    console.error("[public-submission] failure alert delivery failed", { reference, error });
  }
}
