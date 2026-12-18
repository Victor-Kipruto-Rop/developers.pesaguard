import { DeveloperBrandMark } from "../../components/brand/DeveloperBrandMark";
import { ActionFeedback, useToast } from "../../components/ui/ToastProvider";
import { ValidatedForm } from "../../components/forms/ValidatedForm";
import { FloatingField } from "../../components/forms/FloatingField";
import { DeveloperAuthFooter } from "../../components/forms/DeveloperAuthFooter";
import { DeveloperAuthTopbar } from "../../components/forms/DeveloperAuthTopbar";
import { getUserMessage } from "../../lib/errors";
import { toUppercaseOnboardingText } from "../../lib/onboardingText";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowRight, Check, CheckCircle2, CircleHelp, Copy, Eye, EyeOff, KeyRound, LoaderCircle, LockKeyhole, Mail, ShieldCheck, Users } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { ApiError, safeUserErrorMessage } from "../../lib/api";
import { copyTextToClipboard } from "../../lib/clipboard";
import * as authApi from "../../lib/authApi";
import type { DeveloperOnboardingStatus, LoginEmailMfaChallenge, SelectableOrganization } from "../../types/auth";
import "../../styles/onboarding.css";

type Step = "auth" | "verify" | "login-mfa" | "forgot" | "reset" | "locked" | "invitation" | "security" | "profile" | "welcome" | "organization" | "workspaceReady" | "mfa-enroll";
type VerificationStatus = "idle" | "verifying" | "success" | "error" | "expired" | "locked" | "sending" | "sent";

const EMAIL_VERIFICATION_CODE_LENGTH = 6;
const stages = ["Welcome", "Organization", "API Keys"];

function visibleSetupStep(step: string | undefined): Step {
  if (step === "profile" || step === "organization" || step === "welcome") return step;
  return step ? "workspaceReady" : "welcome";
}

function redactEmailAddress(emailAddress: string): string {
  const [localPart, domain] = emailAddress.trim().split("@");
  if (!localPart || !domain) return "your email address";
  return `${localPart[0]}•••@${domain}`;
}

function invitationActionError(error: unknown, fallback: string): string {
  if (!(error instanceof ApiError)) {
    return safeUserErrorMessage(error, fallback);
  }

  switch (error.code) {
    case "INVITATION_MFA_REQUIRED":
      return "Sign in again with your password and confirm the email code before accepting this invitation.";
    case "INVITATION_EMAIL_MISMATCH":
      return "This invitation was sent to a different email address. Sign in with the invited account to continue.";
    case "INVITATION_EMAIL_NOT_VERIFIED":
      return "Verify the invited email address before accepting this invitation.";
    case "INVITATION_ACCOUNT_DEACTIVATED":
      return "Reactivate your developer account before accepting this invitation.";
    case "INVITATION_ACCOUNT_SUSPENDED":
      return "Your developer account is suspended. Contact your organization administrator for help.";
    case "INVITATION_ACCOUNT_PENDING_DELETION":
      return "Cancel the pending account deletion before accepting this invitation.";
    case "INVITATION_ACCOUNT_DELETED":
      return "This developer account has been deleted. Create a new account to continue.";
    case "MEMBER_ALREADY_EXISTS":
      return "You are already a member of this organization. Switch to it from your workspace menu.";
    default:
      return safeUserErrorMessage(error, fallback);
  }
}

export function DeveloperOnboardingPage({
  onComplete,
  setupRequired = false,
  gateError = "",
  initialMode = "signup",
  initialStep,
  nextStep,
  onboardingStatus,
}: {
  onComplete: () => Promise<boolean>;
  setupRequired?: boolean;
  gateError?: string;
  initialMode?: "signup" | "signin";
  initialStep?: "verify" | "forgot" | "reset" | "locked" | "invitation";
  nextStep?: "profile" | "organization" | "project" | "environment" | "complete";
  onboardingStatus?: DeveloperOnboardingStatus;
}) {
  const { showToast } = useToast();
  const { login, verifyLoginEmailMfa, completeRegistrationVerification, completeRegistrationVerificationByLink, resendLoginEmailMfa, register, reload, status, challenge: authChallenge, organization, user, isAuthenticated, switchWorkspace } = useAuth();
  const [invitationToken] = useState(() => {
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    if (initialStep === "invitation" || window.location.pathname.replace(/\/$/, "") === "/accept-invitation") {
      return fragment.get("token") || fragment.get("invitation") || new URLSearchParams(window.location.search).get("token");
    }
    return fragment.get("invitation");
  });
  const verificationToken = new URLSearchParams(window.location.hash.slice(1)).get("verify-email")
    || (window.location.pathname === "/verify-email" ? new URLSearchParams(window.location.search).get("token") : null);
  const resetToken = (window.location.pathname.replace(/\/$/, "") === "/reset-password" ? new URLSearchParams(window.location.search).get("token") : null)
    || new URLSearchParams(window.location.hash.slice(1)).get("reset-password");
  const [step, setStep] = useState<Step>(() => {
    if (resetToken) return "reset";
    if (status === "authenticated" && setupRequired) {
      return visibleSetupStep(onboardingStatus?.wizardStarted ? onboardingStatus.currentStep : nextStep);
    }

    return invitationToken ? "invitation" : verificationToken ? "verify"
      : status === "email_mfa_required" ? "login-mfa" : initialStep ?? "auth";
  });
  const [authMode, setAuthMode] = useState<"signup" | "signin">(initialMode);
  const [displayName, setDisplayName] = useState(user?.displayName ?? "");
  const [newOrganizationName, setNewOrganizationName] = useState(onboardingStatus?.organizationName ?? organization?.name ?? "");
  const [newOrganizationDescription, setNewOrganizationDescription] = useState(onboardingStatus?.organizationDescription ?? "");
  const [email, setEmail] = useState("");
  const [verificationDigits, setVerificationDigits] = useState<string[]>(
    () => Array.from({ length: EMAIL_VERIFICATION_CODE_LENGTH }, () => ""),
  );
  const [verificationStatus, setVerificationStatus] = useState<VerificationStatus>("idle");
  const [verificationExpiresAt, setVerificationExpiresAt] = useState<number | null>(null);
  const [resendAvailableAt, setResendAvailableAt] = useState<number | null>(null);
  const [clockNow, setClockNow] = useState(() => Date.now());
  const [invitationPreview, setInvitationPreview] = useState<authApi.InvitationPreview | null>(null);
  const [invitationAccepted, setInvitationAccepted] = useState(false);
  const [invitationReauthentication, setInvitationReauthentication] = useState(false);
  const [loginOrganizations, setLoginOrganizations] = useState<SelectableOrganization[]>([]);
  const [loginOrganizationId, setLoginOrganizationId] = useState("");
  const [invitationOrganizationId, setInvitationOrganizationId] = useState("");
  const [invitationDeclined, setInvitationDeclined] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loginMfaChallenge, setLoginMfaChallenge] = useState<LoginEmailMfaChallenge | null>(
    () => authChallenge?.kind === "email_mfa_required" ? authChallenge.challenge : null,
  );
  const [loginMfaDigits, setLoginMfaDigits] = useState<string[]>(
    () => Array.from({ length: EMAIL_VERIFICATION_CODE_LENGTH }, () => ""),
  );
  const [loginMfaStatus, setLoginMfaStatus] = useState<"idle" | "verifying" | "error" | "success">("idle");
  const [mfaEnrollmentToken, setMfaEnrollmentToken] = useState("");
  const [mfaEnrollment, setMfaEnrollment] = useState<{ secret: string; provisioningUri: string } | null>(null);
  const [mfaEnrollmentCode, setMfaEnrollmentCode] = useState("");
  const [mfaEnrollmentComplete, setMfaEnrollmentComplete] = useState(false);
  const [mfaRecoveryCodes, setMfaRecoveryCodes] = useState<string[]>([]);
  const [mfaRecoveryCodesCopied, setMfaRecoveryCodesCopied] = useState(false);
  const [mfaRecoveryCodesSaved, setMfaRecoveryCodesSaved] = useState(false);
  const [onboardingWorkflow, setOnboardingWorkflow] = useState<Awaited<ReturnType<typeof authApi.onboardingWorkflow>> | null>(null);
  const workflowLoaded = useRef(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [recoveryToken] = useState(resetToken);
  const [resetTokenExpired, setResetTokenExpired] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [verificationNotice, setVerificationNotice] = useState("");
  const verificationStarted = useRef(false);
  const verificationInFlight = useRef(false);
  const authForm = useRef<HTMLFormElement | null>(null);
  const verificationCodeInputs = useRef<Array<HTMLInputElement | null>>([]);
  const loginMfaCodeInputs = useRef<Array<HTMLInputElement | null>>([]);
  const loginMfaInFlight = useRef(false);
  const verificationCode = verificationDigits.join("");
  const loginMfaCode = loginMfaDigits.join("");
  const passwordMismatch = confirmPassword.length > 0 && confirmPassword !== password;
  const passwordMatch = confirmPassword.length > 0 && confirmPassword === password;
  const verificationSeconds = verificationExpiresAt === null
    ? 0
    : Math.max(0, Math.ceil((verificationExpiresAt - clockNow) / 1000));

  async function enterMfaEnrollment(token: string) {
    setMfaEnrollmentToken(token);
    setMfaRecoveryCodes([]);
    setMfaEnrollmentComplete(false);
    setError("");
    try {
      const enrollment = await authApi.beginMfaEnrollmentChallenge(token);
      setMfaEnrollment(enrollment);
      setMfaEnrollmentCode("");
      setStep("mfa-enroll");
      clearCredentialFields();
    } catch (enrollmentError) {
      setMfaEnrollmentToken("");
      setError(safeUserErrorMessage(enrollmentError, "Could not start MFA setup. Sign in again to request a new challenge."));
    }
  }

  async function confirmRequiredMfaEnrollment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!mfaEnrollment || !mfaEnrollmentCode.trim()) return;
    setBusy(true);
    setError("");
    try {
      const result = mfaEnrollmentToken
        ? await authApi.confirmMfaEnrollmentChallenge(mfaEnrollmentCode.trim(), mfaEnrollmentToken)
        : await authApi.confirmMfaEnrolment(mfaEnrollmentCode.trim());
      setMfaRecoveryCodes(result.codes);
      setMfaRecoveryCodesCopied(false);
      setMfaRecoveryCodesSaved(false);
      setMfaEnrollmentComplete(true);
      setMfaEnrollmentToken("");
      setMfaEnrollment(null);
      setMfaEnrollmentCode("");
    } catch (confirmationError) {
      setError(safeUserErrorMessage(confirmationError, "The authenticator code could not be verified."));
    } finally {
      setBusy(false);
    }
  }

  function startVerificationCountdown(
    expiresAt?: string | null,
    resendAt?: string | null,
    serverNow?: string | null,
  ) {
    const now = Date.now();
    const parsedExpiry = expiresAt ? Date.parse(expiresAt) : Number.NaN;
    const parsedResend = resendAt ? Date.parse(resendAt) : Number.NaN;
    const parsedServerNow = serverNow ? Date.parse(serverNow) : Number.NaN;
    const offset = Number.isFinite(parsedServerNow) ? now - parsedServerNow : 0;
    setVerificationExpiresAt(Number.isFinite(parsedExpiry)
      ? parsedExpiry + offset
      : now + 10 * 60 * 1000);
    setResendAvailableAt(Number.isFinite(parsedResend)
      ? parsedResend + offset
      : now + 60 * 1000);
    setClockNow(now);
    setVerificationDigits(Array.from({ length: EMAIL_VERIFICATION_CODE_LENGTH }, () => ""));
    setVerificationStatus("idle");
  }

  function focusVerificationCode(index = 0) {
    window.requestAnimationFrame(() => verificationCodeInputs.current[index]?.focus());
  }

  function clearVerificationCode() {
    setVerificationDigits(Array.from({ length: EMAIL_VERIFICATION_CODE_LENGTH }, () => ""));
  }

  async function verifyVerificationCode(code: string) {
    if (verificationInFlight.current || code.length !== EMAIL_VERIFICATION_CODE_LENGTH) return;
    if (verificationExpiresAt === null || verificationSeconds === 0) {
      setVerificationStatus("expired");
      return;
    }

    verificationInFlight.current = true;
    setBusy(true);
    setError("");
    setVerificationStatus("verifying");
    try {
      if (password) {
        await completeRegistrationVerification(email.trim(), code, password);
      } else {
        await authApi.verifyEmail(email.trim(), code);
      }
    } catch (verificationError) {
      const apiError = verificationError instanceof ApiError ? verificationError : null;
      if (apiError?.code === "EMAIL_OTP_EXPIRED" || apiError?.code === "EXPIRED") {
        const expiredAt = Date.now();
        setVerificationExpiresAt(expiredAt);
        setClockNow(expiredAt);
        setVerificationStatus("expired");
      } else if (apiError?.code === "RATE_LIMITED") {
        setVerificationStatus("error");
        setError(safeUserErrorMessage(apiError, "Too many requests. Wait a moment before trying again."));
        await new Promise<void>((resolve) => window.setTimeout(resolve, 520));
        setVerificationStatus("idle");
        focusVerificationCode(EMAIL_VERIFICATION_CODE_LENGTH - 1);
      } else if (apiError?.code === "EMAIL_OTP_ATTEMPTS_EXCEEDED"
        || apiError?.code === "TOO_MANY_ATTEMPTS" || apiError?.status === 429) {
        const expiredAt = Date.now();
        setVerificationExpiresAt(expiredAt);
        setClockNow(expiredAt);
        setVerificationStatus("locked");
        setError(safeUserErrorMessage(apiError, "Too many attempts. Request a new code to continue."));
      } else if (apiError?.code === "ALREADY_VERIFIED" || apiError?.code === "VERIFIED") {
        setVerificationStatus("success");
        setVerificationNotice("Your email is verified. Sign in to continue.");
        await new Promise<void>((resolve) => window.setTimeout(resolve, 650));
        setAuthMode("signin");
        setStep("auth");
      } else if (apiError?.code === "EMAIL_OTP_INVALID" || apiError?.code === "EMAIL_VERIFICATION_INVALID"
        || apiError?.code === "INVALID_CODE") {
        setVerificationStatus("error");
        setError("Invalid verification code. Check the code and try again.");
        await new Promise<void>((resolve) => window.setTimeout(resolve, 520));
        clearVerificationCode();
        setVerificationStatus("idle");
        focusVerificationCode();
      } else if (apiError?.code === "SESSION_EXPIRED") {
        setVerificationStatus("error");
        setError("Your verification session has expired. Sign in again to continue.");
        await new Promise<void>((resolve) => window.setTimeout(resolve, 520));
        clearCredentialFields();
        setVerificationNotice("Your verification session has expired. Sign in again to continue.");
        setError("");
        setAuthMode("signin");
        setStep("auth");
      } else {
        setVerificationStatus("error");
        setError(apiError?.status && apiError.status >= 500
          ? "The verification service is temporarily unavailable. Please try again."
          : safeUserErrorMessage(verificationError, "We could not verify this code. Please try again."));
        await new Promise<void>((resolve) => window.setTimeout(resolve, 520));
        setVerificationStatus("idle");
        focusVerificationCode(EMAIL_VERIFICATION_CODE_LENGTH - 1);
      }
      setBusy(false);
      verificationInFlight.current = false;
      return;
    }

    setVerificationStatus("success");
    setVerificationNotice("Your email is verified. Continuing securely…");
    await new Promise<void>((resolve) => window.setTimeout(resolve, 650));
    if (!password) {
      setVerificationNotice("Your email is verified. Sign in to continue.");
      setAuthMode("signin");
      setStep("auth");
      setBusy(false);
      verificationInFlight.current = false;
      return;
    }
    clearCredentialFields();
    if (invitationToken) {
      setInvitationReauthentication(true);
      setVerificationNotice("");
      setStep("invitation");
      setBusy(false);
      verificationInFlight.current = false;
      return;
    }
    await onComplete();
    setBusy(false);
    verificationInFlight.current = false;
  }

  function updateVerificationDigit(index: number, value: string) {
    if (busy || verificationStatus === "success" || verificationStatus === "locked"
      || verificationExpiresAt === null || verificationSeconds === 0) return;
    const digits = value.replace(/\D/g, "");
    if (!digits) {
      setVerificationDigits((current) => current.map((digit, position) => position === index ? "" : digit));
      return;
    }

    if (digits.length > 1) {
      const nextDigits = Array.from({ length: EMAIL_VERIFICATION_CODE_LENGTH }, (_, position) => digits[position] ?? "");
      setVerificationDigits(nextDigits);
      setError("");
      if (digits.length >= EMAIL_VERIFICATION_CODE_LENGTH) {
        void verifyVerificationCode(nextDigits.join(""));
      } else {
        verificationCodeInputs.current[Math.min(digits.length, EMAIL_VERIFICATION_CODE_LENGTH) - 1]?.focus();
      }
      return;
    }

    const nextDigits = verificationDigits.map((digit, position) => position === index ? digits : digit);
    setVerificationDigits(nextDigits);
    setError("");
    if (nextDigits.every(Boolean)) {
      void verifyVerificationCode(nextDigits.join(""));
      return;
    }
    if (index < EMAIL_VERIFICATION_CODE_LENGTH - 1) {
      verificationCodeInputs.current[index + 1]?.focus();
    }
  }

  function pasteVerificationCode(event: React.ClipboardEvent<HTMLInputElement>) {
    const digits = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, EMAIL_VERIFICATION_CODE_LENGTH);
    if (!digits) return;

    event.preventDefault();
    if (busy || verificationStatus === "success" || verificationStatus === "locked"
      || verificationExpiresAt === null || verificationSeconds === 0) return;
    const nextDigits = Array.from({ length: EMAIL_VERIFICATION_CODE_LENGTH }, (_, index) => digits[index] ?? "");
    setVerificationDigits(nextDigits);
    setError("");
    if (digits.length === EMAIL_VERIFICATION_CODE_LENGTH) {
      void verifyVerificationCode(nextDigits.join(""));
    } else {
      verificationCodeInputs.current[digits.length - 1]?.focus();
    }
  }

  function handleVerificationCodeKeyDown(event: React.KeyboardEvent<HTMLInputElement>, index: number) {
    if (event.key === "ArrowLeft" && index > 0) {
      event.preventDefault();
      verificationCodeInputs.current[index - 1]?.focus();
    } else if (event.key === "ArrowRight" && index < EMAIL_VERIFICATION_CODE_LENGTH - 1) {
      event.preventDefault();
      verificationCodeInputs.current[index + 1]?.focus();
    } else if (event.key === "Backspace") {
      event.preventDefault();
      if (verificationDigits[index]) {
        setVerificationDigits((current) => current.map((digit, position) => position === index ? "" : digit));
      } else if (index > 0) {
        setVerificationDigits((current) => current.map((digit, position) => position === index - 1 ? "" : digit));
        verificationCodeInputs.current[index - 1]?.focus();
      }
    } else if (event.key === "Delete") {
      event.preventDefault();
      setVerificationDigits((current) => current.map((digit, position) => position === index ? "" : digit));
    }
  }

  useEffect(() => {
    if (step !== "verify" && step !== "login-mfa") return;
    const timer = window.setInterval(() => setClockNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [step]);

  useEffect(() => {
    if (status !== "authenticated" || !setupRequired || workflowLoaded.current) return;
    workflowLoaded.current = true;
    let active = true;
    void authApi.onboardingWorkflow()
      .then(async (workflow) => {
        if (!active) return;
        setOnboardingWorkflow(workflow);
        const stepByKey: Record<string, Step> = {
          PROFILE: "profile",
          ORGANIZATION: "organization",
          COMPLETION: "workspaceReady",
        };
        if (workflow.currentStep !== "SECURITY") {
          setStep(stepByKey[workflow.currentStep] ?? "workspaceReady");
          return;
        }
        const mfa = await authApi.mfaStatus();
        if (!active) return;
        if (mfa.enabled) {
          await authApi.completeOnboardingStep("SECURITY");
          await authApi.startOnboardingStep("PROFILE");
          setStep("profile");
          return;
        }
        const enrollment = await authApi.beginMfaEnrolment();
        if (!active) return;
        setMfaEnrollmentComplete(false);
        setMfaRecoveryCodes([]);
        setMfaEnrollment(enrollment);
        setMfaEnrollmentCode("");
        setStep("security");
      })
      .catch((workflowError: unknown) => {
        if (active) setError(getUserMessage(workflowError, "Your onboarding progress could not be loaded."));
      });
    return () => { active = false; };
  }, [status, setupRequired]);

  useEffect(() => {
    if (step !== "verify" || verificationExpiresAt === null || verificationSeconds > 0
      || verificationStatus === "success" || verificationStatus === "locked"
      || verificationStatus === "expired") return;
    setVerificationStatus("expired");
    setError("");
    clearVerificationCode();
  }, [step, verificationExpiresAt, verificationSeconds, verificationStatus]);

  useEffect(() => {
    if (step !== "verify" || verificationExpiresAt === null || verificationStatus === "success") return;
    focusVerificationCode();
  }, [step, verificationExpiresAt]);

  useEffect(() => {
    if (verificationToken || resetToken || invitationToken) {
      window.history.replaceState(null, "", window.location.pathname);
    }
    if (!verificationToken || verificationStarted.current) return;
    verificationStarted.current = true;
    setBusy(true);
    void completeRegistrationVerificationByLink(verificationToken)
      .then(() => {
        if (invitationToken) setStep("invitation");
        else void onComplete();
      })
      .catch((verificationError: unknown) => {
        setError(getUserMessage(verificationError, "This verification link is invalid or has expired."));
      })
      .finally(() => setBusy(false));
  }, [completeRegistrationVerificationByLink, invitationToken, onComplete, verificationToken]);

  useEffect(() => {
    if (!invitationToken) return;
    let active = true;
    void authApi.previewInvitation(invitationToken)
      .then((preview) => {
        if (active) setInvitationPreview(preview);
      })
      .catch((previewError: unknown) => {
        if (active) setError(getUserMessage(previewError, "This invitation could not be loaded. Ask the organization administrator to send it again."));
      });
    return () => { active = false; };
  }, [invitationToken]);

  function clearCredentialFields() {
    setPassword("");
    setConfirmPassword("");
    setShowPassword(false);
    setShowConfirmPassword(false);
  }

  function changeAuthMode(mode: "signup" | "signin") {
    setAuthMode(mode);
    setLoginOrganizations([]);
    setLoginOrganizationId("");
    clearCredentialFields();
    setLoginMfaChallenge(null);
    setLoginMfaDigits(Array.from({ length: EMAIL_VERIFICATION_CODE_LENGTH }, () => ""));
    setVerificationNotice("");
    setError("");
  }

  function captureLoginMfa(loginError: unknown): boolean {
    if (!(loginError instanceof ApiError) || loginError.code !== "LOGIN_EMAIL_MFA_REQUIRED"
      || !loginError.loginChallengeId || !loginError.loginChallengeExpiresAt
      || !loginError.loginChallengeResendAvailableAt || !loginError.maskedLoginEmail) {
      return false;
    }
    setLoginMfaChallenge({
      challengeId: loginError.loginChallengeId,
      expiresAt: loginError.loginChallengeExpiresAt,
      resendAvailableAt: loginError.loginChallengeResendAvailableAt,
      maskedEmail: loginError.maskedLoginEmail,
    });
    setLoginMfaDigits(Array.from({ length: EMAIL_VERIFICATION_CODE_LENGTH }, () => ""));
    setLoginMfaStatus("idle");
    clearCredentialFields();
    setError("");
    setStep("login-mfa");
    return true;
  }

  async function submitAuth(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (authMode === "signup" && password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (authMode === "signup" && !acceptedTerms) {
      setError("Accept the terms to create an account.");
      return;
    }
    setBusy(true);
    try {
      if (authMode === "signup") {
        if (invitationToken) await registerDeveloper("Personal workspace");
        else setStep("organization");
      } else {
        const ownOrganization = invitationToken && user?.email.toLowerCase() === email.trim().toLowerCase()
          ? organization?.id : undefined;
        await login(email.trim(), password, loginOrganizationId || ownOrganization);
        showToast({ kind: "success", title: "Signed in" });
        clearCredentialFields();
        setStep(invitationToken ? "invitation" : "welcome");
      }

    } catch (authError) {
      if (invitationToken && authError instanceof ApiError && authError.code === "ORGANIZATION_SELECTION_REQUIRED"
        && authError.selectableOrganizations?.length) {
        setLoginOrganizations(authError.selectableOrganizations);
        setLoginOrganizationId("");
        setError("");
      } else if (captureLoginMfa(authError)) {
        return;
      } else if (authError instanceof ApiError && authError.code === "MFA_ENROLLMENT_REQUIRED"
        && authError.mfaEnrollmentToken) {
        await enterMfaEnrollment(authError.mfaEnrollmentToken);
      } else if (authError instanceof ApiError && (authError.code === "RATE_LIMITED" || authError.status === 429)) {
        setError(safeUserErrorMessage(authError, "Too many sign-in requests. Wait a moment before trying again."));
      } else if (authError instanceof ApiError && authError.code === "EMAIL_NOT_VERIFIED") {
        setEmail(authError.verificationEmail || email.trim());
        startVerificationCountdown(
          authError.verificationExpiresAt,
          authError.verificationResendAvailableAt,
          authError.timestamp,
        );
        setVerificationNotice(`Enter the six-digit verification code sent to ${redactEmailAddress(email)}.`);
        setStep("verify");
      } else {
        setError(safeUserErrorMessage(authError, "We could not complete authentication."));
      }
    } finally {
      setBusy(false);
    }
  }

  async function submitOrganizationStep(event: React.FormEvent<HTMLFormElement>) {
    if (status === "authenticated") {
      await saveOrganization(event);
      return;
    }
    event.preventDefault();
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (!acceptedTerms) {
      setError("Accept the terms to create an account.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await registerDeveloper(newOrganizationName.trim(), newOrganizationDescription.trim() || undefined);
    } catch (registrationError) {
      setError(safeUserErrorMessage(registrationError, "Registration failed. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  async function registerDeveloper(workspaceName: string, workspaceDescription?: string) {
    const result = await register(email.trim(), password, displayName.trim(), workspaceName, workspaceDescription, acceptedTerms);
    setEmail(result.email);
    if (result.verificationRequired) {
      startVerificationCountdown(result.verificationExpiresAt, result.verificationResendAvailableAt, result.serverNow);
      setVerificationNotice(invitationToken
        ? `Enter the six-digit verification code sent to ${redactEmailAddress(result.email)} to verify your email. You’ll sign in separately before accepting the invitation.`
        : `Enter the six-digit verification code sent to ${redactEmailAddress(result.email)} to finish creating ${result.organizationName}.`);
      setStep("verify");
    } else {
      setVerificationNotice(invitationToken
        ? "Your account is ready. Sign in and complete the email code to continue to the invitation."
        : `Your organization ${result.organizationName} is ready. Sign in with your email address.`);
      setAuthMode("signin");
      clearCredentialFields();
      setStep("auth");
    }
  }

  async function submitVerificationCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void verifyVerificationCode(verificationCode);
  }

  async function submitLoginEmailMfa(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await verifyLoginEmailMfaCode(loginMfaCode);
  }

  async function verifyLoginEmailMfaCode(code: string) {
    if (!loginMfaChallenge || code.length !== EMAIL_VERIFICATION_CODE_LENGTH || busy || loginMfaInFlight.current
      || Date.parse(loginMfaChallenge.expiresAt) <= Date.now()) return;
    loginMfaInFlight.current = true;
    setBusy(true);
    setError("");
    setLoginMfaStatus("verifying");
    try {
      await verifyLoginEmailMfa(loginMfaChallenge.challengeId, code);
      showToast({ kind: "success", title: "Signed in" });
      setLoginMfaStatus("success");
      setInvitationReauthentication(false);
      setLoginMfaChallenge(null);
      setLoginMfaDigits(Array.from({ length: EMAIL_VERIFICATION_CODE_LENGTH }, () => ""));
      clearCredentialFields();
      setStep(invitationToken ? "invitation" : "welcome");
    } catch (verificationError) {
      setLoginMfaStatus("error");
      setError(safeUserErrorMessage(verificationError, "We could not verify that sign-in code."));
    } finally {
      loginMfaInFlight.current = false;
      setBusy(false);
    }
  }

  async function resendLoginEmailCode() {
    if (!loginMfaChallenge || loginMfaResendSeconds > 0 || busy) return;
    setBusy(true);
    setError("");
    try {
      const challenge = await resendLoginEmailMfa(loginMfaChallenge.challengeId);
      showToast({ kind: "info", title: "New sign-in code requested", message: "Check your inbox for the latest code." });
      setLoginMfaChallenge(challenge);
      setLoginMfaDigits(Array.from({ length: EMAIL_VERIFICATION_CODE_LENGTH }, () => ""));
      setLoginMfaStatus("idle");
      setError("");
      setClockNow(Date.now());
    } catch (resendError) {
      setLoginMfaStatus("error");
      setError(safeUserErrorMessage(resendError, "We could not send another sign-in code."));
    } finally {
      setBusy(false);
    }
  }

  function updateLoginMfaDigit(index: number, value: string) {
    if (busy || !loginMfaChallenge || Date.parse(loginMfaChallenge.expiresAt) <= clockNow) return;
    const digits = value.replace(/\D/g, "");
    if (!digits) {
      setLoginMfaDigits((current) => current.map((digit, position) => position === index ? "" : digit));
      setLoginMfaStatus("idle");
      setError("");
      return;
    }

    if (digits.length > 1) {
      const nextDigits = Array.from({ length: EMAIL_VERIFICATION_CODE_LENGTH }, (_, position) => digits[position] ?? "");
      setLoginMfaDigits(nextDigits);
      setLoginMfaStatus("idle");
      setError("");
      if (nextDigits.every(Boolean)) {
        void verifyLoginEmailMfaCode(nextDigits.join(""));
      } else {
        loginMfaCodeInputs.current[Math.min(digits.length, EMAIL_VERIFICATION_CODE_LENGTH) - 1]?.focus();
      }
      return;
    }

    const nextDigits = loginMfaDigits.map((digit, position) => position === index ? digits : digit);
    setLoginMfaDigits(nextDigits);
    setLoginMfaStatus("idle");
    setError("");
    if (nextDigits.every(Boolean)) {
      void verifyLoginEmailMfaCode(nextDigits.join(""));
      return;
    }
    if (index < EMAIL_VERIFICATION_CODE_LENGTH - 1) {
      loginMfaCodeInputs.current[index + 1]?.focus();
    }
  }

  function pasteLoginMfaCode(event: React.ClipboardEvent<HTMLInputElement>) {
    const digits = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, EMAIL_VERIFICATION_CODE_LENGTH);
    if (!digits) return;
    event.preventDefault();
    if (busy || !loginMfaChallenge || Date.parse(loginMfaChallenge.expiresAt) <= clockNow) return;
    const nextDigits = Array.from({ length: EMAIL_VERIFICATION_CODE_LENGTH }, (_, index) => digits[index] ?? "");
    setLoginMfaDigits(nextDigits);
    setLoginMfaStatus("idle");
    setError("");
    if (nextDigits.every(Boolean)) {
      void verifyLoginEmailMfaCode(nextDigits.join(""));
    } else {
      loginMfaCodeInputs.current[digits.length - 1]?.focus();
    }
  }

  function handleLoginMfaCodeKeyDown(event: React.KeyboardEvent<HTMLInputElement>, index: number) {
    if (event.key === "ArrowLeft" && index > 0) {
      event.preventDefault();
      loginMfaCodeInputs.current[index - 1]?.focus();
    } else if (event.key === "ArrowRight" && index < EMAIL_VERIFICATION_CODE_LENGTH - 1) {
      event.preventDefault();
      loginMfaCodeInputs.current[index + 1]?.focus();
    } else if (event.key === "Backspace") {
      event.preventDefault();
      if (loginMfaDigits[index]) {
        setLoginMfaDigits((current) => current.map((digit, position) => position === index ? "" : digit));
      } else if (index > 0) {
        setLoginMfaDigits((current) => current.map((digit, position) => position === index - 1 ? "" : digit));
        loginMfaCodeInputs.current[index - 1]?.focus();
      }
    } else if (event.key === "Delete") {
      event.preventDefault();
      setLoginMfaDigits((current) => current.map((digit, position) => position === index ? "" : digit));
    }
  }

  async function resendVerificationCode() {
    if (resendSeconds > 0 || busy || !email.trim()) return;
    setBusy(true);
    setError("");
    setVerificationStatus("sending");
    try {
      await authApi.resendEmailVerification(email.trim());
      startVerificationCountdown();
      setVerificationNotice(`If this account is pending verification, a new code has been sent to ${redactEmailAddress(email)}.`);
      setVerificationStatus("sent");
      focusVerificationCode();
      window.setTimeout(() => setVerificationStatus((status) => status === "sent" ? "idle" : status), 1500);
    } catch (resendError) {
      setVerificationStatus("idle");
      setError(safeUserErrorMessage(resendError, "We could not request a new code."));
    } finally {
      setBusy(false);
    }
  }

  async function acceptInvitation() {
    if (!invitationToken) {
      setError("This invitation link is missing its token. Ask the organization administrator to send a new invitation.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await authApi.acceptInvitation(invitationToken);
      if (!result.organizationId) throw new Error("The invitation was accepted, but no organization was returned.");
      setInvitationAccepted(true);
      showToast({ kind: "success", title: "Invitation accepted", message: "Your organization membership is ready." });
      setInvitationOrganizationId(result.organizationId);
      window.history.replaceState(null, "", "/");
      try {
        await switchWorkspace(result.organizationId);
      } catch (switchError) {
        setError(safeUserErrorMessage(switchError, "Invitation accepted. Use Open invited workspace to retry."));
      }
    } catch (invitationError) {
      if (invitationError instanceof ApiError && invitationError.code === "INVITATION_MFA_REQUIRED") {
        setInvitationReauthentication(true);
      }
      setError(invitationActionError(invitationError,
        "We could not accept this invitation. Check the link and sign in with the invited email address."));
    } finally {
      setBusy(false);
    }
  }

  async function declineInvitation() {
    if (!invitationToken) return;
    setBusy(true);
    setError("");
    try {
      await authApi.declineInvitation(invitationToken);
      setInvitationDeclined(true);
    } catch (declineError) {
      setError(invitationActionError(declineError, "We could not decline this invitation."));
    } finally {
      setBusy(false);
    }
  }

  async function saveOrganization(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await authApi.updateOnboardingOrganization(newOrganizationName.trim(), newOrganizationDescription.trim());
      await authApi.completeOnboardingStep("ORGANIZATION");
      setStep("workspaceReady");
    } catch (organizationError) {
      setError(safeUserErrorMessage(organizationError, "Organization details could not be saved."));
    } finally {
      setBusy(false);
    }
  }

  async function confirmSecuritySetup() {
    setBusy(true);
    setError("");
    try {
      const workflow = await authApi.completeOnboardingStep("SECURITY");
      const nextWorkflow = await authApi.startOnboardingStep("PROFILE");
      setOnboardingWorkflow(nextWorkflow ?? workflow);
      setMfaRecoveryCodes([]);
      setStep("profile");
    } catch (securityError) {
      setError(getUserMessage(securityError, "Security setup could not be saved."));
    } finally {
      setBusy(false);
    }
  }

  async function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      await authApi.updateOnboardingProfile(displayName.trim());
      await reload();
      await authApi.completeOnboardingStep("PROFILE");
      await authApi.startOnboardingStep("ORGANIZATION");
      await authApi.updateOnboardingProgress("welcome");
      setStep("welcome");
    } catch (profileError) {
      setError(safeUserErrorMessage(profileError, "We could not save your profile."));
    } finally { setBusy(false); }
  }

  const resendSeconds = resendAvailableAt === null
    ? 0
    : Math.max(0, Math.ceil((resendAvailableAt - clockNow) / 1000));
  const verificationExpired = verificationStatus === "expired"
    || (verificationExpiresAt !== null && verificationSeconds === 0 && verificationStatus !== "success" && verificationStatus !== "locked");
  const verificationCodeDisabled = busy || verificationStatus === "success" || verificationStatus === "locked"
    || verificationExpired || verificationExpiresAt === null;
  const showVerificationInputs = !verificationNotice.startsWith("Your email") || verificationStatus === "success";
  const loginMfaResendSeconds = loginMfaChallenge
    ? Math.max(0, Math.ceil((Date.parse(loginMfaChallenge.resendAvailableAt) - clockNow) / 1000))
    : 0;
  const loginMfaExpiresAt = loginMfaChallenge ? Date.parse(loginMfaChallenge.expiresAt) : null;
  const loginMfaSeconds = loginMfaExpiresAt === null ? 0 : Math.max(0, Math.ceil((loginMfaExpiresAt - clockNow) / 1000));
  const loginMfaExpired = loginMfaExpiresAt !== null && loginMfaSeconds === 0;
  const activeStage = step === "workspaceReady" ? 2 : step === "organization" ? 1 : 0;
  const accountFlow = step === "auth" || step === "forgot" || step === "reset" || step === "verify" || step === "login-mfa" || step === "locked" || step === "invitation" || step === "mfa-enroll";
  if (status === "checking") {
    return <main className="onboarding-loading" aria-live="polite"><LoaderCircle size={20} aria-hidden="true" /> Checking your secure session…</main>;
  }

  const copyMfaRecoveryCodes = async () => {
    try {
      await copyTextToClipboard(mfaRecoveryCodes.join("\n"));
      setMfaRecoveryCodesCopied(true);
    } catch {
      setError("Clipboard access is unavailable. Select and copy the recovery codes manually.");
    }
  };

  return (
    <main className={`onboarding-page${accountFlow ? ` developer-auth-glass onboarding-page--account onboarding-page--${step}${step === "auth" ? ` onboarding-page--${authMode}` : ""}` : ""}`}>
      {accountFlow ? <DeveloperAuthTopbar /> : <header className="onboarding-topbar">
        <a className="onboarding-brand" href="/" aria-label="PesaGuard developer home">
          <DeveloperBrandMark width="34" height="36" />
          <span>PesaGuard</span>
        </a>
        <nav className="onboarding-topbar-actions" aria-label="Onboarding help">
          <span className="onboarding-security"><LockKeyhole size={15} /> Secure developer workspace</span>
          <a className="onboarding-faq-button" href="/faqs"><CircleHelp size={16} /> FAQs</a>
        </nav>
      </header>}

      <div className="onboarding-layout">
        <section className={`onboarding-card${accountFlow ? " onboarding-card--account" : ""}`} aria-labelledby="onboarding-title">
          {!accountFlow && step !== "workspaceReady" && <div className="onboarding-progress"
            aria-label={onboardingWorkflow
              ? `Onboarding progress ${onboardingWorkflow.progress.percentage} percent complete`
              : `Step ${activeStage + 1} of ${stages.length}`}>
            {stages.map((label, index) => (
              <div className={`onboarding-progress-step${index <= activeStage ? " is-active" : ""}`} key={label}>
                <span>{index < activeStage ? <Check size={13} /> : index + 1}</span>
                <small>{label}</small>
              </div>
            ))}
          </div>}
          {gateError && <p className="onboarding-error" role="alert">{gateError}</p>}
          {new URLSearchParams(window.location.search).get("logout") === "unconfirmed" && (
            <p className="onboarding-error" role="alert">
              You have been signed out on this device, but the server could not confirm session revocation. If this device is shared, sign in again when the service is available and revoke other sessions from Security Center.
            </p>
          )}

          {step === "invitation" && (
            <div className="onboarding-stage">
              <ActionFeedback kind={error ? "error" : "warning"} message={error || (!invitationToken ? "This invitation link is incomplete. Ask your organization administrator for a new one." : invitationPreview && invitationPreview.status !== "PENDING" ? "This invitation is no longer available." : "")} />
              <span className="onboarding-stage-icon"><Users size={24} /></span>
              <span className="onboarding-step-label">ORGANIZATION INVITATION</span>
              <h2 id="onboarding-title">Join your organization</h2>
              <p>Use the invited email address. A recent password sign-in and email code are required before you can accept.</p>
              {!invitationToken && <p>Ask your organization administrator for a new invitation link.</p>}
              {invitationPreview && <div className="onboarding-invitation-preview" aria-live="polite">
                <p><strong>{invitationPreview.organizationName}</strong> invited you as <strong>{invitationPreview.role}</strong>.</p>
                <p>Invited address: <strong>{invitationPreview.invitedEmailHint}</strong></p>
                <p>Invited by {invitationPreview.inviterName} · expires {new Date(invitationPreview.expiresAt).toLocaleString()}</p>
                {invitationPreview.status !== "PENDING" && <p>This invitation is {invitationPreview.status.toLowerCase()}. Ask an organization administrator for a new invitation.</p>}
              </div>}
              {invitationAccepted ? <div className="onboarding-form">
                {invitationOrganizationId && <button className="onboarding-primary" type="button" disabled={busy} onClick={() => void switchWorkspace(invitationOrganizationId).catch((switchError: unknown) => setError(safeUserErrorMessage(switchError, "Could not open the invited workspace.")))}>
                  {busy ? "Opening workspace…" : "Open invited workspace"}<ArrowRight size={17} />
                </button>}
              </div> : invitationDeclined ? <ActionFeedback kind="info" message="You declined this invitation." />
                : isAuthenticated ? <div className="onboarding-form" aria-busy={busy}>
                  <p>Signed in as <strong>{user?.email}</strong>. The system will verify this account matches the invited address before joining.</p>
                  <button className="onboarding-primary" type="button" disabled={busy || !invitationToken || invitationPreview?.status !== "PENDING"} onClick={() => {
                    if (!invitationReauthentication) { void acceptInvitation(); return; }
                    changeAuthMode("signin");
                    setEmail(user?.email ?? "");
                    setVerificationNotice("Sign in with your password and confirm the sign-in code to continue to this invitation.");
                    setStep("auth");
                  }}>
                    {busy ? "Accepting invitation…" : invitationReauthentication ? "Sign in again to accept" : "Accept invitation"}{!busy && <ArrowRight size={17} />}
                  </button>
                  <button className="onboarding-secondary" type="button" disabled={busy || !invitationToken || invitationPreview?.status !== "PENDING"} onClick={() => void declineInvitation()}>Decline invitation</button>
                  {!invitationReauthentication && invitationPreview?.status === "PENDING" && <button className="onboarding-secondary" type="button" disabled={busy} onClick={() => { changeAuthMode("signin"); setEmail(""); setStep("auth"); }}>Use a different account</button>}
                </div> : <div className="onboarding-form">
                  <button className="onboarding-primary" type="button" disabled={!invitationToken || invitationPreview?.status !== "PENDING"} onClick={() => { setError(""); setAuthMode("signup"); setStep("auth"); }}>
                    Create account to accept<ArrowRight size={17} />
                  </button>
                  <button className="onboarding-secondary" type="button" disabled={!invitationToken || invitationPreview?.status !== "PENDING"} onClick={() => { setError(""); setAuthMode("signin"); setStep("auth"); }}>Sign in to accept</button>
                </div>}
              <p className="onboarding-footnote">The invitation is single-use and may expire. If it is no longer valid, ask an organization administrator to create a new one.</p>
            </div>
          )}

          {step === "verify" && (
            <div className={`onboarding-stage onboarding-verification-stage${verificationStatus === "success" ? " is-verified" : ""}`}>
              <div
                className={`onboarding-verification-visual onboarding-verification-visual--${verificationExpired ? "expired" : verificationStatus}${verificationDigits.some(Boolean) ? " has-code" : ""}`}
                aria-hidden="true"
              >
                <svg className="onboarding-verification-progress" viewBox="0 0 56 56">
                  <circle className="onboarding-verification-progress-track" cx="28" cy="28" r="25" />
                  <circle
                    className="onboarding-verification-progress-value"
                    cx="28"
                    cy="28"
                    r="25"
                    pathLength="100"
                    strokeDashoffset={verificationStatus === "success"
                      ? 0
                      : 100 - (verificationSeconds / (10 * 60)) * 100}
                  />
                </svg>
                <span className="onboarding-verification-shield">
                  <ShieldCheck size={30} strokeWidth={1.7} />
                  <span className="onboarding-verification-lock"><LockKeyhole size={11} strokeWidth={2} /></span>
                  <span className="onboarding-verification-email"><Mail size={11} strokeWidth={2} /></span>
                </span>
                {verificationStatus === "success" && <span className="onboarding-verification-result"><Check size={12} strokeWidth={3} /></span>}
                {verificationStatus === "verifying" && <span className="onboarding-verification-scan" />}
              </div>
              <span className="onboarding-step-label">EMAIL VERIFICATION</span>
              <h2 id="onboarding-title">{verificationStatus === "success" || verificationNotice.startsWith("Your email") ? "Email verified" : "Verify your email"}</h2>
              <p role={verificationNotice ? "status" : undefined}>{verificationNotice || `Enter the six-digit code sent to ${redactEmailAddress(email)}. It expires 10 minutes after it was sent.`}</p>
              <ValidatedForm className="onboarding-form onboarding-email-form" onSubmit={submitVerificationCode} aria-busy={busy}>
                <div className="onboarding-email-redacted" aria-label={`Verification email ${redactEmailAddress(email)}`}>
                  <span>Email address</span>
                  <strong>{redactEmailAddress(email)}</strong>
                </div>
                {showVerificationInputs && <fieldset className="onboarding-code-fieldset" aria-describedby="verification-code-hint" disabled={verificationCodeDisabled}>
                  <legend>Verification code</legend>
                  <div
                    className="onboarding-code-inputs"
                    role="group"
                    aria-label="Six-digit verification code"
                    data-state={verificationStatus}
                    aria-busy={verificationStatus === "verifying"}
                    aria-invalid={verificationStatus === "error" || verificationExpired || verificationStatus === "locked"}
                  >
                    {verificationDigits.map((digit, index) => (
                      <input
                        key={index}
                        ref={(element) => { verificationCodeInputs.current[index] = element; }}
                        type="text"
                        inputMode="numeric"
                        pattern={index === 0 ? "[0-9]{1,6}" : "[0-9]"}
                        maxLength={index === 0 ? EMAIL_VERIFICATION_CODE_LENGTH : 1}
                        autoComplete={index === 0 ? "one-time-code" : "off"}
                        aria-label={`Digit ${index + 1} of ${EMAIL_VERIFICATION_CODE_LENGTH}`}
                        data-filled={digit !== ""}
                        required
                        value={digit}
                        onChange={(event) => updateVerificationDigit(index, event.target.value)}
                        onPaste={pasteVerificationCode}
                        onKeyDown={(event) => handleVerificationCodeKeyDown(event, index)}
                      />
                    ))}
                  </div>
                </fieldset>}
                <ActionFeedback
                  kind={verificationStatus === "success" ? "success" : verificationStatus === "expired" || verificationStatus === "locked" ? "warning" : error || verificationStatus === "error" ? "error" : "info"}
                  message={error || ({
                    success: "Email verified",
                    expired: "Code expired. Request a new code to continue.",
                    locked: "Too many attempts. Request a new code to continue.",
                    error: "Invalid verification code. Check the code and try again.",
                    sent: "New verification code requested. Check your inbox.",
                  } as Partial<Record<typeof verificationStatus, string>>)[verificationStatus] || verificationNotice}
                />
                {showVerificationInputs && <div id="verification-code-hint" className={`onboarding-code-status onboarding-code-status--${verificationStatus}`}>
                  {verificationStatus === "verifying" && <span role="status">Verifying code…</span>}
                  {verificationStatus === "sending" && <span role="status">Requesting a new code…</span>}
                  {verificationStatus === "idle" && !error && <span className="onboarding-code-countdown">
                    {verificationExpiresAt === null
                      ? "Request a verification code to continue."
                      : verificationExpired
                        ? "Request a fresh verification code to continue."
                        : `Code expires in ${String(Math.floor(verificationSeconds / 60)).padStart(2, "0")}:${String(verificationSeconds % 60).padStart(2, "0")}`}
                  </span>}
                </div>}
              </ValidatedForm>
              {!verificationNotice.startsWith("Your email") && verificationStatus !== "success" && <button className="onboarding-secondary onboarding-resend-code" type="button" aria-busy={verificationStatus === "sending"} onClick={() => void resendVerificationCode()} disabled={busy || resendSeconds > 0 || !email.trim()}>
                {verificationStatus === "sending"
                  ? <><LoaderCircle size={15} aria-hidden="true" /> Sending…</>
                  : verificationStatus === "sent"
                    ? <><CheckCircle2 size={15} aria-hidden="true" /> Code sent</>
                    : resendSeconds > 0
                      ? `Resend code in ${Math.floor(resendSeconds / 60)}:${String(resendSeconds % 60).padStart(2, "0")}`
                      : verificationStatus === "locked" || verificationExpired
                        ? "Request a new code"
                        : "Resend code"}
              </button>}
              {verificationNotice.startsWith("Your email") && verificationStatus !== "success" && <button className="onboarding-primary" type="button" onClick={() => { setAuthMode("signin"); setStep("auth"); }}>
                Continue to sign in <ArrowRight size={17} />
              </button>}
              {showVerificationInputs && <p className="onboarding-footnote">The code can be used once. Requesting another code invalidates the previous one.</p>}
              {!verificationNotice.startsWith("Your email") && verificationStatus !== "success" && <button className="onboarding-secondary" type="button" onClick={() => {
                setAuthMode("signin");
                setStep("auth");
                setError("");
              }}>Return to sign in</button>}
            </div>
          )}

          {step === "auth" && (
            <>
              <div className="onboarding-card-heading">
                <span className="onboarding-step-label">YOUR DEVELOPER ACCOUNT</span>
                <h2 id="onboarding-title">{authMode === "signup" ? "Create your account" : "Welcome back"}</h2>
                <p>{authMode === "signup"
                  ? invitationToken ? "Create your account using the email address that received the invitation." : "Create your developer identity, then set up your organization in the next step."
                  : invitationToken ? "Sign in with the invited email address." : "Sign in to continue to your developer workspace."}</p>
                <ActionFeedback kind="info" message={verificationNotice} />
              </div>
              <div className="onboarding-tabs" role="group" aria-label="Choose an account action">
                <button type="button" aria-pressed={authMode === "signup"} onClick={() => changeAuthMode("signup")}>Create account</button>
                <button type="button" aria-pressed={authMode === "signin"} onClick={() => changeAuthMode("signin")}>Sign in</button>
              </div>
              <ValidatedForm ref={authForm} className="onboarding-form" onSubmit={submitAuth} aria-busy={busy} key={`${step}-${authMode}`}>
                {authMode === "signup" && <>
                  <FloatingField id="account-name" label="Enter your full name"><input id="account-name" autoComplete="name" placeholder="" required minLength={2} maxLength={120} value={displayName} onChange={(event) => setDisplayName(toUppercaseOnboardingText(event.target.value))} /></FloatingField>
                </>}
                <FloatingField id="account-email" label="Enter your email address"><input id="account-email" type="email" autoComplete="email" inputMode="email" placeholder="" required value={email} onChange={(event) => { setEmail(event.target.value); setError(""); setLoginOrganizations([]); setLoginOrganizationId(""); }} /></FloatingField>
                <div className="onboarding-password-group">
                  <FloatingField id="account-password" label="Enter your password" className="onboarding-password-field floating-group--no-search" searchIcon={false} suffix={<button className="onboarding-password-toggle" type="button" aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} onClick={() => setShowPassword((visible) => !visible)}>
                      {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                    </button>}>
                    <input id="account-password" type={showPassword ? "text" : "password"} autoComplete={authMode === "signup" ? "new-password" : "current-password"} placeholder="" required value={password} onChange={(event) => setPassword(event.target.value)} />
                  </FloatingField>
                </div>
                {authMode === "signin" && loginOrganizations.length > 0 && <FloatingField id="invite-signin-workspace" label="Choose a workspace to sign in">
                  <select id="invite-signin-workspace" required value={loginOrganizationId} onChange={(event) => setLoginOrganizationId(event.target.value)}>
                    <option value="">Choose workspace</option>
                    {loginOrganizations.map((choice) => <option key={choice.id} value={choice.id}>{choice.name}</option>)}
                  </select>
                </FloatingField>}
                {authMode === "signup" && <>
                  <div className="onboarding-password-group">
                    <FloatingField id="account-password-confirm" label="Confirm your password" className="onboarding-password-field floating-group--no-search" searchIcon={false} suffix={<button className="onboarding-password-toggle" type="button" aria-label={showConfirmPassword ? "Hide confirmation password" : "Show confirmation password"} aria-pressed={showConfirmPassword} onClick={() => setShowConfirmPassword((visible) => !visible)}>
                        {showConfirmPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                      </button>}>
                      <input id="account-password-confirm" type={showConfirmPassword ? "text" : "password"} autoComplete="new-password" placeholder="" aria-invalid={passwordMismatch} aria-describedby="signup-password-match" required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
                    </FloatingField>
                    <small className={`onboarding-password-match${passwordMismatch ? " is-invalid" : passwordMatch ? " is-valid" : ""}`} id="signup-password-match" aria-live="polite">
                      {passwordMismatch ? "Passwords do not match." : passwordMatch ? "Passwords match." : "Re-enter the same password."}
                    </small>
                  </div>
                  <label className="onboarding-checkbox">
                    <input type="checkbox" required checked={acceptedTerms} onChange={(event) => setAcceptedTerms(event.target.checked)} />
                    <span>I accept the <a href="/terms">developer terms</a> and <a href="/privacy">developer privacy policy</a>.</span>
                  </label>
                </>}
                <ActionFeedback kind="error" message={error} />
                <button className="onboarding-primary" type="submit" disabled={busy}>
                  {busy ? <><LoaderCircle size={17} aria-hidden="true" /> {authMode === "signup" ? "Continuing…" : "Signing in…"}</> : <>{authMode === "signup" ? invitationToken ? "Create account" : "Continue to organization setup" : "Sign in"}<ArrowRight size={17} /></>}
                </button>
              </ValidatedForm>
              <p className="onboarding-footnote">Registration must be enabled by the platform administrator. Your password is sent only to the PesaGuard API over HTTPS.</p>
              {authMode === "signin" && (
                <div className="onboarding-auth-links">
                  <button className="onboarding-secondary" type="button" onClick={() => authForm.current?.requestSubmit()}>
                    Continue with email code
                  </button>
                  <button className="onboarding-secondary" type="button" onClick={() => { setError(""); setVerificationNotice(""); setStep("forgot"); }}>Forgot password?</button>
                </div>
              )}
            </>
          )}

          {step === "login-mfa" && <div className="onboarding-stage onboarding-verification-stage">
            <div
              className={`onboarding-verification-visual onboarding-verification-visual--${loginMfaExpired ? "expired" : loginMfaStatus}${loginMfaDigits.some(Boolean) ? " has-code" : ""}`}
              aria-hidden="true"
            >
              <svg className="onboarding-verification-progress" viewBox="0 0 56 56">
                <circle className="onboarding-verification-progress-track" cx="28" cy="28" r="25" />
                <circle
                  className="onboarding-verification-progress-value"
                  cx="28"
                  cy="28"
                  r="25"
                  pathLength="100"
                  strokeDashoffset={loginMfaStatus === "success"
                    ? 0
                    : 100 - (loginMfaSeconds / (10 * 60)) * 100}
                />
              </svg>
              <span className="onboarding-verification-shield">
                <ShieldCheck size={30} strokeWidth={1.7} />
                <span className="onboarding-verification-lock"><LockKeyhole size={11} strokeWidth={2} /></span>
                <span className="onboarding-verification-email"><Mail size={11} strokeWidth={2} /></span>
              </span>
              {loginMfaStatus === "success" && <span className="onboarding-verification-result"><Check size={12} strokeWidth={3} /></span>}
              {loginMfaStatus === "verifying" && <span className="onboarding-verification-scan" />}
            </div>
            <span className="onboarding-step-label">EMAIL SIGN-IN VERIFICATION</span>
            <h2 id="onboarding-title">Verify it’s you</h2>
            <p>{loginMfaChallenge
              ? `Enter the six-digit sign-in code sent to ${loginMfaChallenge.maskedEmail}.`
              : "Your sign-in verification has expired. Return to sign in to request a new code."}</p>
            {loginMfaChallenge ? <ValidatedForm className="onboarding-form onboarding-email-form onboarding-login-mfa-form" onSubmit={(event) => void submitLoginEmailMfa(event)} aria-busy={busy}>
              <fieldset className="onboarding-code-fieldset" aria-describedby="login-mfa-code-hint" disabled={busy || loginMfaExpired}>
                <legend>Sign-in code</legend>
                <div
                  className="onboarding-code-inputs"
                  role="group"
                  aria-label="Six-digit sign-in verification code"
                  data-state={loginMfaExpired ? "expired" : loginMfaStatus}
                  aria-busy={loginMfaStatus === "verifying"}
                  aria-invalid={loginMfaStatus === "error" || loginMfaExpired}
                >
                  {loginMfaDigits.map((digit, index) => (
                    <input
                      key={index}
                      ref={(element) => { loginMfaCodeInputs.current[index] = element; }}
                      type="text"
                      inputMode="numeric"
                      pattern={index === 0 ? "[0-9]{1,6}" : "[0-9]"}
                      maxLength={index === 0 ? EMAIL_VERIFICATION_CODE_LENGTH : 1}
                      autoComplete={index === 0 ? "one-time-code" : "off"}
                      aria-label={`Digit ${index + 1} of ${EMAIL_VERIFICATION_CODE_LENGTH}`}
                      data-filled={digit !== ""}
                      required
                      value={digit}
                      onChange={(event) => updateLoginMfaDigit(index, event.target.value)}
                      onPaste={pasteLoginMfaCode}
                      onKeyDown={(event) => handleLoginMfaCodeKeyDown(event, index)}
                    />
                  ))}
                </div>
              </fieldset>
              <ActionFeedback kind={loginMfaExpired ? "warning" : "error"} message={loginMfaExpired
                ? "Code expired. Request a new sign-in code."
                : error || (loginMfaStatus === "error" ? "Invalid code. Check the code and try again." : "")} />
              <div id="login-mfa-code-hint" className="onboarding-code-status">
                {loginMfaStatus === "verifying" && <span role="status">Verifying sign-in code…</span>}
                {loginMfaStatus === "idle" && !error && !loginMfaExpired && <span className="onboarding-code-countdown">
                  Code expires in {String(Math.floor(loginMfaSeconds / 60)).padStart(2, "0")}:{String(loginMfaSeconds % 60).padStart(2, "0")}
                </span>}
              </div>
              <button className="onboarding-primary" type="submit" disabled={busy || loginMfaExpired || loginMfaCode.length !== EMAIL_VERIFICATION_CODE_LENGTH}>
                {busy ? <><LoaderCircle size={17} aria-hidden="true" /> Verifying…</> : <>Verify and sign in<ArrowRight size={17} /></>}
              </button>
            </ValidatedForm> : <p className="onboarding-error" role="alert">This sign-in challenge is no longer available. Return to sign in to request a new code.</p>}
            <button className="onboarding-secondary onboarding-resend-code" type="button" disabled={busy || !loginMfaChallenge || loginMfaResendSeconds > 0}
              onClick={() => void resendLoginEmailCode()}>
              {loginMfaResendSeconds > 0 ? `Resend code in ${loginMfaResendSeconds}s` : "Resend sign-in code"}
            </button>
            <button className="onboarding-secondary" type="button" disabled={busy} onClick={() => {
              setLoginMfaChallenge(null);
              setLoginMfaDigits(Array.from({ length: EMAIL_VERIFICATION_CODE_LENGTH }, () => ""));
              setLoginMfaStatus("idle");
              setError("");
              setStep("auth");
            }}>Return to sign in</button>
          </div>}

          {step === "security" && <div className="onboarding-stage">
            <span className="onboarding-stage-icon"><ShieldCheck size={23} /></span>
            <span className="onboarding-step-label">SECURE YOUR ACCOUNT</span>
            <h2 id="onboarding-title">{mfaEnrollmentComplete ? "Authenticator confirmed" : "Set up an authenticator"}</h2>
            {mfaEnrollmentComplete ? <>
              <p>Store these recovery codes somewhere private. They are shown once and cannot be retrieved later.</p>
              <ul className="security-recovery-code-list">{mfaRecoveryCodes.map((code) => <li key={code}><code>{code}</code></li>)}</ul>
              <button className="onboarding-secondary" type="button" onClick={() => void copyMfaRecoveryCodes()}>
                {mfaRecoveryCodesCopied ? <><Check size={16} /> Recovery codes copied</> : <><Copy size={16} /> Copy recovery codes</>}
              </button>
              <label className="onboarding-checkbox">
                <input type="checkbox" checked={mfaRecoveryCodesSaved}
                  onChange={(event) => setMfaRecoveryCodesSaved(event.target.checked)} />
                <span>I have saved my recovery codes in a secure place.</span>
              </label>
              <ActionFeedback kind="error" message={error} />
              <button className="onboarding-primary" type="button" disabled={busy || !mfaRecoveryCodesSaved}
                onClick={() => void confirmSecuritySetup()}>
                {busy ? "Saving security setup…" : <>Continue to profile<ArrowRight size={17} /></>}
              </button>
            </> : <>
              <p>Add this account to a TOTP authenticator app, then verify a current code. The secret is only shown during setup.</p>
              {mfaEnrollment && <div className="onboarding-mfa-enrollment-details">
                <FloatingField id="security-authenticator-uri" label="Authenticator setup URI"><input id="security-authenticator-uri" placeholder="" readOnly value={mfaEnrollment.provisioningUri} /></FloatingField>
                <FloatingField id="security-authenticator-key" label="Manual setup key" searchIcon={false}><input id="security-authenticator-key" placeholder="" readOnly value={mfaEnrollment.secret} /></FloatingField>
              </div>}
              <ValidatedForm className="onboarding-form" onSubmit={(event) => void confirmRequiredMfaEnrollment(event)} aria-busy={busy}>
                <FloatingField id="security-authenticator-code" label="Enter your authenticator code"><input id="security-authenticator-code" autoComplete="one-time-code" inputMode="numeric" minLength={6}
                  maxLength={6} placeholder="" required value={mfaEnrollmentCode}
                  onChange={(event) => setMfaEnrollmentCode(event.target.value.replace(/\D/g, "").slice(0, 6))} /></FloatingField>
                <ActionFeedback kind="error" message={error} />
                <button className="onboarding-primary" type="submit"
                  disabled={busy || !mfaEnrollment || mfaEnrollmentCode.length !== 6}>
                  {busy ? "Verifying authenticator…" : "Verify authenticator"} <ArrowRight size={17} />
                </button>
              </ValidatedForm>
            </>}
          </div>}

          {step === "mfa-enroll" && <div className="onboarding-stage">
            <span className="onboarding-stage-icon"><ShieldCheck size={23} /></span>
            <span className="onboarding-step-label">SECURE YOUR ACCOUNT</span>
            <h2 id="onboarding-title">{mfaEnrollmentComplete ? "MFA is enabled" : "Set up an authenticator"}</h2>
            {mfaEnrollmentComplete
              ? <>
                <ActionFeedback message="Authenticator verified" />
                <p>Save these recovery codes somewhere private. They will not be shown again. Sign in with your password and emailed verification code to continue.</p>
                <ul className="security-recovery-code-list">{mfaRecoveryCodes.map((code) => <li key={code}><code>{code}</code></li>)}</ul>
                <button className="onboarding-secondary" type="button" onClick={() => void copyMfaRecoveryCodes()}>
                  {mfaRecoveryCodesCopied ? <><Check size={16} /> Recovery codes copied</> : <><Copy size={16} /> Copy recovery codes</>}
                </button>
                <button className="onboarding-primary" type="button" onClick={() => {
                  setMfaRecoveryCodes([]);
                  setAuthMode("signin");
                  setStep("auth");
                  setError("");
                }}>
                  Continue to email verification <ArrowRight size={17} />
                </button>
              </>
              : <>
                <p>Your workspace requires multi-factor authentication. Add this account to a TOTP authenticator app, then verify a current code to finish signing in.</p>
                {mfaEnrollment && <div className="onboarding-mfa-enrollment-details">
                  <FloatingField id="mfa-authenticator-uri" label="Authenticator setup URI"><input id="mfa-authenticator-uri" placeholder="" readOnly value={mfaEnrollment.provisioningUri} /></FloatingField>
                  <FloatingField id="mfa-authenticator-key" label="Manual setup key" searchIcon={false}><input id="mfa-authenticator-key" placeholder="" readOnly value={mfaEnrollment.secret} /></FloatingField>
                </div>}
                <ValidatedForm className="onboarding-form" onSubmit={(event) => void confirmRequiredMfaEnrollment(event)} aria-busy={busy}>
                  <FloatingField id="mfa-authenticator-code" label="Enter your authenticator code"><input id="mfa-authenticator-code" autoComplete="one-time-code" inputMode="numeric" minLength={6} maxLength={6} placeholder="" required value={mfaEnrollmentCode} onChange={(event) => setMfaEnrollmentCode(event.target.value.replace(/\D/g, "").slice(0, 6))} /></FloatingField>
                  <ActionFeedback kind="error" message={error} />
                  <button className="onboarding-primary" type="submit" disabled={busy || !mfaEnrollment || mfaEnrollmentCode.length !== 6}>
                    {busy ? "Verifying…" : "Verify authenticator and save recovery codes"} <ArrowRight size={17} />
                  </button>
                </ValidatedForm>
                <button className="onboarding-secondary" type="button" onClick={() => {
                  setMfaEnrollmentToken("");
                  setMfaEnrollment(null);
                  setMfaEnrollmentCode("");
                  setStep("auth");
                }}>Cancel and return to sign in</button>
              </>}
          </div>}
          {step === "forgot" && <div className="onboarding-stage">
            <span className={`onboarding-stage-icon${verificationNotice ? " is-success" : ""}`}>{verificationNotice ? <CheckCircle2 size={23} /> : <LockKeyhole size={23} />}</span>
            <span className="onboarding-step-label">ACCOUNT RECOVERY</span>
            <h2 id="onboarding-title">{verificationNotice ? "Check your inbox" : "Reset your password"}</h2>
            <p>Enter the email address linked to your account. If it matches, we’ll send a secure, time-limited reset link.</p>
            <ActionFeedback kind="info" message={verificationNotice} />
            <ValidatedForm className="onboarding-form onboarding-email-form" onSubmit={async (event) => {
              event.preventDefault(); setBusy(true); setError("");
              try {
                await authApi.forgotPassword({ email: email.trim() });
                setVerificationNotice("If an account exists for this address, a password reset link has been sent.");
              } catch (resetError) {
                setError(safeUserErrorMessage(resetError, "We could not request a reset link."));
              } finally { setBusy(false); }
            }} aria-busy={busy}>
              <FloatingField id="forgot-email" label="Enter your email address"><input id="forgot-email" type="email" autoComplete="email" placeholder="" required value={email} onChange={(event) => { setEmail(event.target.value); if (verificationNotice) setVerificationNotice(""); }} /></FloatingField>
              <ActionFeedback kind="error" message={error} />
              <button className="onboarding-primary" type="submit" disabled={busy}>{busy ? <><LoaderCircle size={17} aria-hidden="true" /> Checking account…</> : <>Send reset link<ArrowRight size={17} /></>}</button>
            </ValidatedForm>
            <button className="onboarding-secondary" type="button" onClick={() => { setStep("auth"); setAuthMode("signin"); }}>Return to sign in</button>
          </div>}

          {step === "reset" && <div className="onboarding-stage">
            <span className={`onboarding-stage-icon${resetTokenExpired || !recoveryToken ? " is-error" : ""}`}>{resetTokenExpired || !recoveryToken ? <LockKeyhole size={23} /> : <KeyRound size={23} />}</span>
            <span className="onboarding-step-label">ACCOUNT RECOVERY</span>
            <h2 id="onboarding-title">{resetTokenExpired ? "Reset link expired" : recoveryToken ? "Choose a new password" : "Reset link unavailable"}</h2>
            {(!recoveryToken || resetTokenExpired) && <>
              <ActionFeedback kind="warning" message={resetTokenExpired
                ? "This password reset link is invalid or has expired. Request a new link to continue."
                : "This password reset link is incomplete. Request a new link to continue."} />
              <button className="onboarding-secondary" type="button" onClick={() => { setResetTokenExpired(false); setError(""); setStep("forgot"); }}>Request a new reset link</button>
            </>}
            {recoveryToken && !resetTokenExpired && <ValidatedForm className="onboarding-form" onSubmit={async (event) => {
              event.preventDefault();
              if (!recoveryToken) { setError("This password reset link is invalid or has expired."); return; }
              if (password !== confirmPassword) { setError("Passwords do not match."); return; }
              setBusy(true); setError("");
              try {
                await authApi.resetPassword({ token: recoveryToken, newPassword: password });
                setPassword("");
                setConfirmPassword("");
                setShowPassword(false);
                setShowConfirmPassword(false);
                setVerificationNotice("Your password has changed. Sign in with your new password.");
                setAuthMode("signin"); setStep("auth");
              } catch (resetError) {
                if (resetError instanceof ApiError && resetError.code === "PASSWORD_RESET_INVALID") {
                  setResetTokenExpired(true);
                  setError("");
                } else {
                  setError(safeUserErrorMessage(resetError, "We could not reset your password."));
                }
              } finally { setBusy(false); }
            }} aria-busy={busy}>
              <div className="onboarding-password-group">
                <FloatingField id="reset-password" label="Enter your new password" className="onboarding-password-field floating-group--no-search" searchIcon={false} suffix={<button className="onboarding-password-toggle" type="button" aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} onClick={() => setShowPassword((visible) => !visible)}>
                    {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                  </button>}>
                  <input id="reset-password" type={showPassword ? "text" : "password"} autoComplete="new-password" placeholder="" required value={password} onChange={(event) => setPassword(event.target.value)} />
                </FloatingField>
              </div>
              <div className="onboarding-password-group">
                <FloatingField id="reset-password-confirm" label="Confirm your new password" className="onboarding-password-field floating-group--no-search" searchIcon={false} suffix={<button className="onboarding-password-toggle" type="button" aria-label={showConfirmPassword ? "Hide confirmation password" : "Show confirmation password"} aria-pressed={showConfirmPassword} onClick={() => setShowConfirmPassword((visible) => !visible)}>
                    {showConfirmPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                  </button>}>
                  <input id="reset-password-confirm" type={showConfirmPassword ? "text" : "password"} autoComplete="new-password" placeholder="" aria-invalid={passwordMismatch} aria-describedby="reset-password-match" required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
                </FloatingField>
                <small className={`onboarding-password-match${passwordMismatch ? " is-invalid" : passwordMatch ? " is-valid" : ""}`} id="reset-password-match" aria-live="polite">
                  {passwordMismatch ? "Passwords do not match." : passwordMatch ? "Passwords match." : "Re-enter the same password."}
                </small>
              </div>
              <ActionFeedback kind="error" message={error} />
              <button className="onboarding-primary" type="submit" disabled={busy}>{busy ? <><LoaderCircle size={17} aria-hidden="true" /> Updating password…</> : <>Update password<ArrowRight size={17} /></>}</button>
            </ValidatedForm>}
          </div>}

          {step === "locked" && <div className="onboarding-stage">
            <span className="onboarding-stage-icon"><LockKeyhole size={24} /></span>
            <span className="onboarding-step-label">SIGN IN PAUSED</span>
            <h2 id="onboarding-title">Too many sign-in attempts</h2>
            <ActionFeedback kind="warning" message="Wait before trying to sign in again." />
            <p>Sign-in attempts are temporarily paused for security. Wait before trying again, or reset your password if you think someone else tried to access the account.</p>
            <button className="onboarding-primary" type="button" onClick={() => { setStep("forgot"); setError(""); }}>Reset password <ArrowRight size={17} /></button>
            <button className="onboarding-secondary" type="button" onClick={() => { setStep("auth"); setAuthMode("signin"); }}>Return to sign in</button>
          </div>}

          {step === "welcome" && (
            <div className="onboarding-stage">
              <span className="onboarding-stage-icon"><ShieldCheck size={24} /></span>
              <span className="onboarding-step-label">WELCOME · PRODUCT INTRODUCTION</span>
              <h2 id="onboarding-title">Welcome to PesaGuard Developers</h2>
              <p>Build and test your integration safely with a Test key. You can issue a key straight from your workspace after signing in.</p>
              <ul className="onboarding-checklist">
                <li><Check size={15} /> Test against sandbox data before production</li>
                <li><Check size={15} /> Create narrowly scoped API credentials</li>
                <li><Check size={15} /> Save progress and return whenever you are ready</li>
              </ul>
              <button className="onboarding-primary" type="button" disabled={busy} onClick={() => setStep("organization")}>Continue to organization <ArrowRight size={17} /></button>
            </div>
          )}

          {step === "profile" && <>
            <div className="onboarding-card-heading">
              <span className="onboarding-step-label">DEVELOPER PROFILE</span>
              <h2 id="onboarding-title">Tell us your name</h2>
              <p>Your profile name appears in your developer workspace and activity history.</p>
            </div>
            <ValidatedForm className="onboarding-form" onSubmit={saveProfile}>
              <FloatingField id="profile-full-name" label="Enter your full name"><input id="profile-full-name" autoFocus placeholder="" required minLength={2} maxLength={120} value={displayName} onChange={(event) => setDisplayName(toUppercaseOnboardingText(event.target.value))} /></FloatingField>
              <ActionFeedback kind="error" message={error} />
              <button className="onboarding-primary" type="submit" disabled={busy}>{busy ? "Saving…" : "Save profile"}<ArrowRight size={17} /></button>
            </ValidatedForm>
          </>}

          {step === "organization" && (
            <>
              <div className="onboarding-card-heading">
                <span className="onboarding-step-label">STEP 1 · ORGANIZATION</span>
                <h2 id="onboarding-title">{status === "authenticated" && onboardingStatus?.organizationReady ? "Review your organization" : "Create your organization"}</h2>
                <p>Organizations group your team access. These details are saved only when you submit the form.</p>
              </div>
              <ValidatedForm className="onboarding-form" onSubmit={submitOrganizationStep} aria-busy={busy}>
                <FloatingField id="organization-name" label="Enter your organization name"><input id="organization-name" autoFocus placeholder="" required minLength={2} maxLength={120} value={newOrganizationName} onChange={(event) => setNewOrganizationName(toUppercaseOnboardingText(event.target.value))} /></FloatingField>
                <FloatingField id="organization-description" label="Enter an organization description" className="floating-group--textarea"><textarea id="organization-description" placeholder="" required minLength={10} maxLength={500} rows={4} value={newOrganizationDescription} onChange={(event) => setNewOrganizationDescription(toUppercaseOnboardingText(event.target.value))} /></FloatingField>
                <ActionFeedback kind="error" message={error} />
                <button className="onboarding-primary" type="submit" disabled={busy}>{busy
                  ? status === "authenticated" ? "Saving organization…" : "Creating account…"
                  : status === "authenticated" ? "Save and continue" : "Create account and organization"}<ArrowRight size={17} /></button>
              </ValidatedForm>
              {status !== "authenticated" && <button className="onboarding-secondary" type="button" disabled={busy} onClick={() => { setError(""); setStep("auth"); }}>Back to account details</button>}
            </>
          )}

          {step === "workspaceReady" && <div className="onboarding-stage">
            <span className="onboarding-stage-icon is-success"><CheckCircle2 size={24} /></span>
            <span className="onboarding-step-label">NEXT STEP</span>
            <h2 id="onboarding-title">Open your developer workspace</h2>
            <p>Go to API Keys to create a Test key when your workspace permissions allow it. The API handles Test setup automatically.</p>
            <a className="onboarding-primary" href="/?page=api-keys">Open API Keys <ArrowRight size={17} /></a>

          </div>}
        </section>
      </div>
      {accountFlow ? <DeveloperAuthFooter /> : <footer className="onboarding-footer"><span className="onboarding-footer-brand">PesaGuard developer platform</span><span aria-hidden="true">•</span><span>Sandbox actions are isolated from production</span><nav aria-label="Legal information"><a href="/terms">Terms</a><a href="/privacy">Privacy</a></nav></footer>}
    </main>
  );
}
