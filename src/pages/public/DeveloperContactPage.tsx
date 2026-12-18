import { useRef, useState, type FormEvent } from "react";
import { ArrowRight, LoaderCircle } from "lucide-react";
import { DeveloperAuthTopbar } from "../../components/forms/DeveloperAuthTopbar";
import { FloatingField } from "../../components/forms/FloatingField";
import { invalidFormToast, useToast } from "../../components/ui/ToastProvider";
import { useAuth } from "../../context/AuthContext";
import { apiData, ApiError } from "../../lib/api";
import "./developer-contact.css";

const topics = [
  ["API", "APIs and integrations"],
  ["API_KEYS", "API credentials"],
  ["WEBHOOKS", "Webhook delivery"],
  ["ACCOUNT_ACCESS", "Account or workspace access"],
  ["BUG_REPORT", "Report a problem"],
  ["OTHER", "Something else"],
] as const;

type Topic = typeof topics[number][0];
const MAX_SUBJECT = 180;
const MAX_MESSAGE = 8000;

function DeveloperContactForm() {
  const { organization } = useAuth();
  const { showToast } = useToast();
  const [topic, setTopic] = useState<Topic | "">("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [ticketId, setTicketId] = useState("");
  const pending = useRef(false);
  const topicInvalid = attempted && !topic;
  const subjectInvalid = attempted && (!subject.trim() || subject.trim().length > MAX_SUBJECT);
  const messageInvalid = attempted && (!message.trim() || message.trim().length > MAX_MESSAGE);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || ticketId || unconfirmed) return;
    setAttempted(true);
    if (!topic || !subject.trim() || subject.trim().length > MAX_SUBJECT ||
        !message.trim() || message.trim().length > MAX_MESSAGE) {
      showToast(invalidFormToast);
      return;
    }
    pending.current = true;
    setBusy(true);
    try {
      // This is the existing developer support workflow, not a Core or public-site request.
      const result = await apiData<{ id: string }>("/api/v1/support/tickets", {
        method: "POST",
        body: JSON.stringify({ category: topic, subject: subject.trim(), description: message.trim(), priority: "NORMAL" }),
      });
      if (!result || typeof result.id !== "string" || !result.id.trim()) {
        throw new Error("Support ticket reference missing from response");
      }
      setTicketId(result.id);
      setSubject("");
      setMessage("");
      showToast({ kind: "success", title: "Support request submitted", message: "Reference: " + result.id });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        showToast({ kind: "warning", title: "Your session expired", message: "Sign in again before sending a support request." });
      } else if (error instanceof ApiError && error.status === 403) {
        showToast({ kind: "error", title: "This account cannot submit the request", message: "Check that you’re signed in to the right workspace." });
      } else if (error instanceof ApiError && error.status === 429) {
        showToast({ kind: "warning", title: "Too many requests", message: "Wait a moment before trying again." });
      } else {
        setUnconfirmed(true);
        showToast({ kind: "error", title: "Could not confirm submission", message: "Check your support tickets before trying again." });
      }
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  if (ticketId) return (
    <div className="developer-contact-result">
      <p role="status">Request reference: <strong>{ticketId}</strong></p>
      <a href={"/support/tickets?ticket=" + encodeURIComponent(ticketId)}>View your support ticket <ArrowRight size={16} aria-hidden="true" /></a>
    </div>
  );

  return (
    <form className="public-auth-form developer-contact-form" onSubmit={(event) => void submit(event)} aria-busy={busy} noValidate>
      {organization?.name && <p className="developer-contact-workspace">Sending as a member of <strong>{organization.name}</strong>.</p>}
      <FloatingField id="developer-contact-topic" label="Topic" searchIcon={false}>
        <select id="developer-contact-topic" value={topic} onChange={(event) => setTopic(event.target.value as Topic | "")}
          required aria-invalid={topicInvalid || undefined} aria-describedby={topicInvalid ? "developer-contact-topic-error" : undefined}>
          <option value="" disabled>Choose a topic</option>
          {topics.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </FloatingField>
      {topicInvalid && <p className="public-auth-field-error" id="developer-contact-topic-error">Choose a topic.</p>}

      <FloatingField id="developer-contact-subject" label="Subject" searchIcon={false}>
        <input id="developer-contact-subject" placeholder="e.g. Sandbox webhook not received" required maxLength={MAX_SUBJECT}
          value={subject} onChange={(event) => setSubject(event.target.value)} aria-invalid={subjectInvalid || undefined}
          aria-describedby={subjectInvalid ? "developer-contact-subject-error" : undefined} />
      </FloatingField>
      {subjectInvalid && <p className="public-auth-field-error" id="developer-contact-subject-error">Enter a subject of up to 180 characters.</p>}

      <FloatingField id="developer-contact-message" label="Message" className="developer-contact-message" searchIcon={false}>
        <textarea id="developer-contact-message" rows={5} placeholder="Describe what happened and what you expected." required maxLength={MAX_MESSAGE}
          value={message} onChange={(event) => setMessage(event.target.value)} aria-invalid={messageInvalid || undefined}
          aria-describedby={messageInvalid ? "developer-contact-message-error developer-contact-safety" : "developer-contact-safety"} />
      </FloatingField>
      {messageInvalid && <p className="public-auth-field-error" id="developer-contact-message-error">Enter a message of up to 8,000 characters.</p>}
      <p className="developer-contact-hint" id="developer-contact-safety">Do not include passwords, API keys, verification codes, or customer payment data.</p>
      {unconfirmed ? <div className="developer-contact-result">
        <p role="status">The service didn’t confirm whether it created a ticket. Your message is still here.</p>
        <a href="/support/tickets" target="_blank" rel="noopener noreferrer">Check your support tickets (opens in a new tab)</a>
        <button className="public-auth-secondary" type="button" onClick={() => setUnconfirmed(false)}>Continue editing or retry</button>
      </div> : <button className="public-auth-submit" type="submit" disabled={busy}>
        {busy ? <><LoaderCircle className="public-auth-spinner" size={17} aria-hidden="true" /> Sending…</> : "Send support request"}
      </button>}
    </form>
  );
}

export function DeveloperContactPage({ canSubmit, temporarilyUnavailable }: { canSubmit: boolean; temporarilyUnavailable: boolean }) {
  const { isAuthenticated, user, organization } = useAuth();
  return (
    <main className="public-auth public-auth--flow developer-contact">
      <DeveloperAuthTopbar contactPage />
      <div className="public-auth-layout developer-contact-layout">
        <section className="public-auth-panel developer-contact-panel" aria-labelledby="developer-contact-title">
          <div className="public-auth-panel-heading">
            <span className="public-auth-eyebrow">DEVELOPER SUPPORT</span>
            <h1 id="developer-contact-title">Contact PesaGuard</h1>
            <p>Get help with your developer account, sandbox, or integration.</p>
          </div>
          {!isAuthenticated ? <div className="developer-contact-guest">
            <p>Sign in to send a secure support request. We’ll save it under your developer account so you can track the reply.</p>
            <a className="public-auth-submit" href="/login?return=contact">Sign in to contact support <ArrowRight size={16} aria-hidden="true" /></a>
            <p><a href="/forgot-password">Reset your password</a> · <a href="/faqs">Browse developer FAQs</a></p>
          </div> : canSubmit
            ? <DeveloperContactForm key={(user?.id ?? "") + ":" + (organization?.id ?? "")} />
            : <p role="status">{temporarilyUnavailable
              ? "The developer support form is temporarily unavailable. Please check again shortly."
              : "Select a developer workspace before submitting a support request."}</p>}
        </section>
      </div>
      <footer className="public-auth-bottom public-auth-bottom--login public-auth-bottom--flow">
        <nav aria-label="Contact page quick links"><a href="/">Developer home</a><a href="/terms">Terms</a><a href="/privacy">Policy</a></nav>
      </footer>
    </main>
  );
}
