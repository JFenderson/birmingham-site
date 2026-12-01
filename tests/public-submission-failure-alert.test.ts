import assert from "node:assert/strict";
import { test, mock } from "node:test";
import {
  alertPublicSubmissionFailure,
  submissionFailureAlertDependencies,
} from "../src/lib/email/alert-public-submission-failure";

test("technical submission failures email the form, stage, and reference without applicant data", async () => {
  const previousKey = process.env.RESEND_API_KEY;
  process.env.RESEND_API_KEY = "test-key";
  const send = mock.method(submissionFailureAlertDependencies, "send", async () => ({ error: null }));
  const log = mock.method(console, "error", () => {});
  try {
    await alertPublicSubmissionFailure({
      form: "Scholarship", stage: "save upload intent", reference: "test-reference",
      error: { code: "PGRST205", message: "Table not found" },
    });
    assert.equal(send.mock.callCount(), 1);
    const [, recipient, subject, body] = send.mock.calls[0]!.arguments;
    assert.ok(body);
    assert.equal(recipient, "josephfenderson@gmail.com");
    assert.equal(subject, "[Site] Scholarship submission failed");
    assert.match(body, /Stage: save upload intent/);
    assert.match(body, /Reference: test-reference/);
    assert.match(body, /Error code: PGRST205/);
    assert.doesNotMatch(body, /applicantName|applicantEmail|payload/i);
  } finally {
    send.mock.restore();
    log.mock.restore();
    if (previousKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = previousKey;
  }
});

test("alert delivery failure leaves the form error available to the caller", async () => {
  const previousKey = process.env.RESEND_API_KEY;
  process.env.RESEND_API_KEY = "test-key";
  const send = mock.method(submissionFailureAlertDependencies, "send", async () => { throw new Error("mail unavailable"); });
  const log = mock.method(console, "error", () => {});
  try {
    await assert.doesNotReject(alertPublicSubmissionFailure({ form: "Foundation inquiry", stage: "deliver inquiry" }));
    assert.equal(send.mock.callCount(), 1);
  } finally {
    send.mock.restore();
    log.mock.restore();
    if (previousKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = previousKey;
  }
});
