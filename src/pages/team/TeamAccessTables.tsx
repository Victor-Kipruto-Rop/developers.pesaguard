import { useEffect, useState, type ReactNode } from "react";
import { Activity, ShieldCheck, ShieldMinus } from "lucide-react";
import { ApiError, apiData } from "../../lib/api";
import { auditActions, countdown, isAuditId, label, organizationPath, parseMatrix, when, type AuditPage, type Invitation, type Matrix, type Member } from "./teamAccess";

export function MemberBadge({ status }: { status: Member["status"] }) {
  return <span className="team-pill" data-status={status}>{status === "REVOKED" ? "Removed" : label(status)}</span>;
}
export function TeamMemberTable({ members, userId, access, actions }: { members: Member[]; userId?: string;
  access: (member: Member) => ReactNode; actions: (member: Member) => ReactNode }) {
  return <div className="team-table-frame"><table className="team-data-table" role="table" aria-label="Workspace members">
    <thead role="rowgroup"><tr role="row">{["Name", "Email", "Role / status", "Scope", "2FA", "Last active", "Actions"].map((title) => <th key={title} scope="col" role="columnheader">{title}</th>)}</tr></thead>
    <tbody role="rowgroup">{members.map((member) => <tr key={member.id} role="row">
      <th scope="row" role="rowheader"><div className="team-person"><span className="team-avatar" aria-hidden="true">{(member.displayName || member.email).trim().split(/\s+/).slice(0, 2).map((part) => part.slice(0, 1)).join("").toUpperCase()}</span>
        <strong>{member.displayName || member.email}{member.userId === userId ? " (you)" : ""}</strong></div></th>
      <td role="cell" data-label="Email">{member.email}</td>
      <td role="cell" data-label="Role / status"><div className="team-stacked">{access(member)}<MemberBadge status={member.status} /></div></td>
      <td role="cell" data-label="Scope"><span className="team-pill">{label(member.environmentScope)}</span></td>
      <td role="cell" data-label="2FA"><span className={member.mfaVerified ? "team-factor team-factor--verified" : "team-factor"}>
        {member.mfaVerified ? <ShieldCheck size={15} aria-hidden="true" /> : <ShieldMinus size={15} aria-hidden="true" />}
        {member.mfaVerified === true ? "Verified" : member.mfaVerified === false ? "Not verified" : "Unavailable"}
      </span></td>
      <td role="cell" data-label="Last active">{member.lastActivityAt ? <time dateTime={member.lastActivityAt}>{when(member.lastActivityAt)}</time> : "Not recorded"}</td>
      <td role="cell" data-label="Actions"><div className="team-actions">{actions(member)}</div></td>
    </tr>)}</tbody>
  </table></div>;
}

export function TeamInviteTable({ invitations, actions }: { invitations: Invitation[]; actions: (invitation: Invitation) => ReactNode }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  return <div className="team-table-frame"><table className="team-data-table" role="table" aria-label="Workspace invitations">
    <thead role="rowgroup"><tr role="row">{["Email", "Role", "Scope", "Sent date", "Expiration", "Status", "Actions"].map((title) => <th key={title} scope="col" role="columnheader">{title}</th>)}</tr></thead>
    <tbody role="rowgroup">{invitations.map((invitation) => <tr key={invitation.id} role="row">
      <th scope="row" role="rowheader">{invitation.email}</th>
      <td role="cell" data-label="Role">{label(invitation.role)}</td>
      <td role="cell" data-label="Scope">{label(invitation.environmentScope)}</td>
      <td role="cell" data-label="Sent date">{invitation.sentAt ? <time dateTime={invitation.sentAt}>{when(invitation.sentAt)}</time> : "Not recorded"}</td>
      <td role="cell" data-label="Expiration"><div className="team-stacked"><time dateTime={invitation.expiresAt}>{when(invitation.expiresAt)}</time>
        {invitation.status === "PENDING" && <small>{countdown(invitation.expiresAt, now)}</small>}</div></td>
      <td role="cell" data-label="Status"><div className="team-stacked"><span className="team-pill" data-status={invitation.status}>{label(invitation.status)}</span>
        {invitation.deliveryStatus && <small>{label(invitation.deliveryStatus)}</small>}
        {invitation.requireMfa === true && <small><ShieldCheck size={13} aria-hidden="true" /> 2FA required</small>}</div></td>
      <td role="cell" data-label="Actions"><div className="team-actions">{actions(invitation)}</div></td>
    </tr>)}</tbody>
  </table></div>;
}

export function TeamMatrix() {
  const [state, setState] = useState<{ value?: Matrix; error?: string }>({});
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void apiData<Matrix>("/api/v1/rbac/team-matrix", { signal: controller.signal }).then(parseMatrix).then((value) => {
      if (!controller.signal.aborted) setState({ value });
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setState({ error: cause instanceof ApiError && cause.status === 403 ? "Your role cannot view the permission matrix." : "The permission matrix could not be verified. No capabilities are assumed." });
    });
    return () => controller.abort();
  }, [revision]);
  return <>
    <div className="team-section-heading"><h2>Permission matrix</h2><p>These capabilities are reported by the Developer API. A Sandbox + Prod assignment does not replace production approvals, credential permissions, or workspace policy.</p></div>
    {state.error ? <><p className="team-message" role="alert">{state.error}</p><button type="button" className="button button--secondary" onClick={() => { setState({}); setRevision((value) => value + 1); }}>Retry matrix</button></>
      : !state.value ? <p className="team-message" role="status">Loading permission matrix…</p>
      : <>
        <div className="team-table-frame team-matrix-frame" role="region" aria-label="Scrollable workspace permission matrix" tabIndex={0}>
          <table className="team-matrix" aria-label="Workspace permission matrix">
            <thead><tr><th scope="col">Capability</th>{state.value.roles.map((role) => <th key={role} scope="col">{label(role)}</th>)}</tr></thead>
            <tbody>{state.value.capabilities.map((item) => <tr key={item.id}><th scope="row">{item.label}</th>{state.value?.roles.map((role) => <td key={role}>{item.access[role]}</td>)}</tr>)}</tbody>
          </table>
        </div>
        {!!state.value.notes.length && <ul className="team-matrix-notes">{state.value.notes.map((note) => <li key={note}>{note}</li>)}</ul>}
      </>}
  </>;
}

const noFilter = { action: "", actorUserId: "", targetId: "", ipAddress: "", from: "", to: "" };
export function TeamAudit({ members, invitations }: { members: Member[]; invitations: Invitation[] }) {
  const [draft, setDraft] = useState(noFilter);
  const [filters, setFilters] = useState(noFilter);
  const [page, setPage] = useState(0);
  const [state, setState] = useState<{ value?: AuditPage; error?: string }>({});
  const [formError, setFormError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ page: String(page), size: "25" });
    Object.entries(filters).forEach(([key, value]) => { if (value) query.set(key, value); });
    void apiData<AuditPage>(organizationPath + "/team-audit?" + query, { signal: controller.signal }).then((value) => {
      if (!value || !Array.isArray(value.items) || typeof value.hasNext !== "boolean") throw new Error("Invalid audit response");
      if (!controller.signal.aborted) setState({ value });
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setState({ error: cause instanceof ApiError && cause.status === 403 ? "Your role cannot access workspace audit records." : "Could not load the workspace audit trail." });
    });
    return () => controller.abort();
  }, [filters, page, revision]);

  function filter() {
    const actorUserId = draft.actorUserId.trim(), targetId = draft.targetId.trim();
    if (!isAuditId(actorUserId) || !isAuditId(targetId)) {
      setFormError("Enter a valid actor or target ID, or leave it blank.");
      return;
    }
    const ipAddress = draft.ipAddress.trim();
    if (ipAddress && !/^[0-9A-Fa-f:.]{1,45}$/.test(ipAddress)) {
      setFormError("Enter an IPv4 or IPv6 address, or leave it blank.");
      return;
    }
    const from = draft.from ? new Date(draft.from) : null;
    const to = draft.to ? new Date(draft.to) : null;
    if ((from && Number.isNaN(from.valueOf())) || (to && Number.isNaN(to.valueOf())) || (from && to && to <= from)) {
      setFormError("The end time must be later than the start time.");
      return;
    }
    setFormError("");
    setState({});
    setFilters({ action: draft.action, actorUserId, targetId, ipAddress, from: from?.toISOString() ?? "", to: to?.toISOString() ?? "" });
    setPage(0);
  }
  function go(next: number) { setState({}); setPage(next); }
  return <>
    <div className="team-section-heading"><h2>Audit trail</h2><p>Review recorded workspace access changes. Actor IDs and target IDs stay visible even if the associated person or invitation is no longer present.</p></div>
    <form className="team-audit-form" data-pesaguard-no-unsaved-warning onSubmit={(event) => { event.preventDefault(); filter(); }}>
      <div className="team-field"><label htmlFor="team-audit-action">Action</label><select id="team-audit-action" value={draft.action} onChange={(event) => setDraft({ ...draft, action: event.target.value })}>
        <option value="">All actions</option>{auditActions.map((action) => <option value={action} key={action}>{action}</option>)}</select></div>
      <label>Actor ID<input value={draft.actorUserId} onChange={(event) => setDraft({ ...draft, actorUserId: event.target.value })} placeholder="User UUID" list="team-audit-actors" maxLength={36} /></label>
      <datalist id="team-audit-actors">{members.map((member) => <option value={member.userId} key={member.id}>{member.displayName || member.email}</option>)}</datalist>
      <label>Target ID<input value={draft.targetId} onChange={(event) => setDraft({ ...draft, targetId: event.target.value })} placeholder="Record UUID" maxLength={36} /></label>
      <label>IP address<input value={draft.ipAddress} onChange={(event) => setDraft({ ...draft, ipAddress: event.target.value })} placeholder="Exact address" maxLength={45} /></label>
      <label>From (local time)<input type="datetime-local" value={draft.from} onChange={(event) => setDraft({ ...draft, from: event.target.value })} /></label>
      <label>Before (local time)<input type="datetime-local" value={draft.to} onChange={(event) => setDraft({ ...draft, to: event.target.value })} /></label>
      <div className="team-actions"><button className="button button--primary" type="submit">Apply filters</button>
        <button className="button button--secondary" type="button" onClick={() => { setDraft(noFilter); setFilters({ ...noFilter }); setState({}); setFormError(""); setPage(0); }}>Clear filters</button></div>
    </form>
    {formError && <p className="team-inline-error" role="alert">{formError}</p>}
    {state.error ? <><p className="team-message" role="alert">{state.error}</p><button className="button button--secondary" type="button" onClick={() => { setState({}); setRevision((value) => value + 1); }}>Retry audit</button></>
      : !state.value ? <p className="team-message" role="status">Loading audit trail…</p>
      : <>
        {!state.value.items.length ? <p className="team-message">No audit events match these filters.</p> : <div className="team-table-frame">
          <table className="team-data-table" role="table" aria-label="Workspace audit events">
            <thead role="rowgroup"><tr role="row">{["Action", "Actor", "Target", "IP and metadata", "Timestamp"].map((title) => <th scope="col" role="columnheader" key={title}>{title}</th>)}</tr></thead>
            <tbody role="rowgroup">{state.value.items.map((item) => {
              const actor = members.find((member) => member.userId === item.actorUserId);
              const targetMember = members.find((member) => member.id === item.targetId);
              const targetName = (targetMember?.displayName || targetMember?.email)
                ?? invitations.find((invitation) => invitation.id === item.targetId)?.email;
              return <tr key={item.id} role="row">
                <th scope="row" role="rowheader"><div className="team-person"><Activity size={16} aria-hidden="true" />{item.action}</div></th>
                <td role="cell" data-label="Actor"><div className="team-stacked">{actor && <strong>{actor.displayName || actor.email}</strong>}<span>{item.actorUserId || "Not recorded"}</span></div></td>
                <td role="cell" data-label="Target"><div className="team-stacked">{targetName && <strong>{targetName}</strong>}<span>{item.targetId || "Not recorded"}</span></div></td>
                <td role="cell" data-label="IP and metadata"><div className="team-stacked"><span>{item.ipAddress || "IP not recorded"}</span>
                  {item.metadata !== null && typeof item.metadata === "object" && Object.keys(item.metadata).length > 0 && <details><summary>Event metadata</summary><pre>{JSON.stringify(item.metadata, null, 2)}</pre></details>}</div></td>
                <td role="cell" data-label="Timestamp"><time dateTime={item.createdAt}>{when(item.createdAt)}</time></td>
              </tr>;
            })}</tbody>
          </table>
        </div>}
        <div className="team-audit-pagination"><button className="button button--secondary" type="button" disabled={page === 0} onClick={() => go(page - 1)}>Previous</button><span>Page {page + 1}</span><button className="button button--secondary" type="button" disabled={!state.value.hasNext} onClick={() => go(page + 1)}>Next</button></div>
      </>}
  </>;
}
