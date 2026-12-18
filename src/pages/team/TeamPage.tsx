import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowRightLeft, Layers3, Mail, Plus, RefreshCw, Users, X } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../components/ui/ToastProvider";
import { ApiError, apiData, safeUserErrorMessage } from "../../lib/api";
import type { WorkspaceSummary } from "../../types/auth";
import "./team.css";

const base = "/api/v1/organization";
type Member = { id: string; userId: string; email: string; displayName: string; role: string; status: "ACTIVE" | "SUSPENDED" | "REVOKED"; createdAt: string };
type Invitation = { id: string; email: string; role: string; status: "PENDING" | "ACCEPTED" | "DECLINED" | "REVOKED" | "EXPIRED" | "CANCELLED"; expiresAt: string; createdAt: string; deliveryStatus?: string | null };
type Team = { id: string; name: string; description: string | null; createdAt: string; memberIds: string[] };
type Role = { name: string; kind: string; status: string };
type Delivery = { deliveryStatus: string };
type Tab = "members" | "invitations" | "teams";
type Dialog = { kind: "invite" } | { kind: "team"; team?: Team } | { kind: "team-members"; team: Team }
  | { kind: "member-status"; member: Member; status: Member["status"] }
  | { kind: "role"; member: Member }
  | { kind: "resend" | "revoke"; invitation: Invitation };
type Collection<T> = { rows: T[]; loading: boolean; error: string };
const clean = <T,>(): Collection<T> => ({ rows: [], loading: true, error: "" });
const labels: Record<string, string> = {
  OWNER: "Owner", ADMIN: "Admin", DEVELOPER: "Developer", SECURITY: "Security",
  ANALYST: "Analyst", VIEWER: "Viewer", READ_ONLY: "Read only", FINANCE: "Finance", AUDITOR: "Auditor",
  ACTIVE: "Active", SUSPENDED: "Suspended", REVOKED: "Revoked", PENDING: "Pending", ACCEPTED: "Accepted",
  DECLINED: "Declined", EXPIRED: "Expired", CANCELLED: "Cancelled",
  QUEUED: "Email queued", SENT: "Handed to email provider", FAILED: "Email failed", DELIVERED: "Email delivered",
};
const label = (value: string) => labels[value] ?? value;
const verb = (status: Member["status"]) => ({ ACTIVE: "Restore", SUSPENDED: "Suspend", REVOKED: "Remove" })[status];
const id = (value: string) => encodeURIComponent(value);
const when = (value: string) => Number.isFinite(Date.parse(value))
  ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(Date.parse(value))
  : "Unavailable";
const request = (method: string, value?: unknown, headers?: HeadersInit): RequestInit =>
  ({ method, ...(value !== undefined ? { body: JSON.stringify(value) } : {}), ...(headers ? { headers } : {}) });

function CollectionState<T>({ data, title, empty, children }: { data: Collection<T>; title: string; empty: string; children: ReactNode }) {
  if (data.loading) return <p className="team-message" role="status">Loading {title}…</p>;
  if (data.error) return <p className="team-message" role="alert">{data.error}</p>;
  return data.rows.length ? <>{children}</> : <p className="team-message">{empty}</p>;
}

export function TeamPage() {
  const { organization, user, hasPermission, switchWorkspace } = useAuth();
  const { showToast } = useToast();
  const canInvite = hasPermission("workspace:invite");
  const canManageTeams = hasPermission("organization:update");
  const canManageMembers = hasPermission("workspace_member:remove");
  const [tab, setTab] = useState<Tab>("members");
  const [members, setMembers] = useState(clean<Member>);
  const [invitations, setInvitations] = useState(clean<Invitation>);
  const [teams, setTeams] = useState(clean<Team>);
  const [roles, setRoles] = useState(clean<Role>);
  const [revision, setRevision] = useState(0);
  const [editor, setEditor] = useState<Dialog | null>(null);
  const [workspacePickerOpen, setWorkspacePickerOpen] = useState(false);
  const [workspaces, setWorkspaces] = useState(clean<WorkspaceSummary>);
  const [switchingWorkspace, setSwitchingWorkspace] = useState(false);
  const [workspaceId, setWorkspaceId] = useState("");
  const [workspaceError, setWorkspaceError] = useState("");
  const workspaceModal = useRef<HTMLDialogElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("");
  const [reason, setReason] = useState("");
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const modal = useRef<HTMLDialogElement | null>(null);
  const writeInFlight = useRef(false);
  const invitationAttempt = useRef<{ payload: string; key: string } | null>(null);

  const self = members.rows.find((member) => member.userId === user?.id && member.status === "ACTIVE");
  const owner = self?.role === "OWNER";
  const teamWriter = canManageTeams && (owner || self?.role === "ADMIN");
  const memberWriter = canManageMembers && (owner || self?.role === "ADMIN");
  const currentTab = tab === "invitations" && !canInvite ? "members" : tab;
  const roleOptions = roles.rows.filter((item) => item.kind === "BUILT_IN" && item.status === "ACTIVE"
    && item.name !== "OWNER" && (item.name !== "ADMIN" || owner));

  useEffect(() => {
    if (!organization) return;
    const controller = new AbortController();
    const { signal } = controller;
    const load = <T,>(path: string, setter: (next: Collection<T>) => void, noun: string) => {
      setter(clean<T>());
      void apiData<T[]>(path, { signal }).then((rows) => {
        if (!Array.isArray(rows)) throw new Error("Not a collection");
        if (!signal.aborted) setter({ rows, loading: false, error: "" });
      }).catch((cause: unknown) => {
        if (!signal.aborted) setter({ rows: [], loading: false, error: cause instanceof ApiError && cause.status === 403
          ? `Your role cannot view ${noun}.`
          : `Could not load ${noun}. Refresh to try again.` });
      });
    };
    load<Member>(base + "/members", setMembers, "members");
    load<Team>(base + "/teams", setTeams, "teams");
    if (canInvite) load<Invitation>(base + "/invitations", setInvitations, "invitations");
    else setInvitations({ rows: [], loading: false, error: "" });
    if (canInvite || canManageMembers) load<Role>("/api/v1/rbac/roles/built-in", setRoles, "assignable roles");
    else setRoles({ rows: [], loading: false, error: "" });
    return () => controller.abort();
  }, [organization?.id, canInvite, canManageMembers, revision]);

  useEffect(() => {
    const dialog = modal.current;
    if (editor && dialog && !dialog.open) dialog.showModal();
  }, [editor]);

  useEffect(() => {
    if (!workspacePickerOpen) return;
    const controller = new AbortController();
    const dialog = workspaceModal.current;
    dialog?.showModal();
    void apiData<WorkspaceSummary[]>("/api/v1/workspaces", { signal: controller.signal }).then((rows) => {
      if (!Array.isArray(rows)) throw new Error("Not a workspace collection");
      if (!controller.signal.aborted) setWorkspaces({ rows, loading: false, error: "" });
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setWorkspaces({
        rows: [], loading: false, error: safeUserErrorMessage(cause, "Could not load your workspaces."),
      });
    });
    return () => controller.abort();
  }, [workspacePickerOpen, organization?.id]);

  function closeWorkspacePicker() {
    if (switchingWorkspace) return;
    workspaceModal.current?.close();
    setWorkspacePickerOpen(false);
  }

  async function changeWorkspace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (switchingWorkspace || !workspaceId || !workspaces.rows.some((item) => item.id === workspaceId && item.status === "ACTIVE" && item.id !== organization?.id)) return;
    setSwitchingWorkspace(true);
    setWorkspaceError("");
    try {
      await switchWorkspace(workspaceId);
    } catch (cause) {
      setWorkspaceError(safeUserErrorMessage(cause, "Could not switch workspaces."));
      setSwitchingWorkspace(false);
    }
  }

  function open(next: Dialog) {
    setError("");
    setName(next.kind === "team" ? next.team?.name ?? "" : "");
    setDescription(next.kind === "team" ? next.team?.description ?? "" : "");
    setEmail("");
    setRole(next.kind === "role" ? next.member.role : roleOptions.some((item) => item.name === "DEVELOPER") ? "DEVELOPER" : "");
    setReason("");
    setMemberIds(next.kind === "team-members"
      ? next.team.memberIds.filter((membershipId) => members.rows.some((member) => member.id === membershipId && member.status === "ACTIVE")) : []);
    setEditor(next);
  }

  function close() {
    if (writeInFlight.current) return;
    modal.current?.close();
    setEditor(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || writeInFlight.current || !organization) return;
    writeInFlight.current = true;
    setBusy(true);
    setError("");
    let success = "";
    let notice = "";
    let toastKind: "success" | "warning" | "info" = "success";
    try {
      if (editor.kind === "invite" || editor.kind === "resend") {
        if (!canInvite) throw new Error("Invitation permissions changed");
        let delivery: Delivery;
        if (editor.kind === "invite") {
          if (!roleOptions.some((item) => item.name === role)) throw new Error("Role is no longer assignable");
          const payload = JSON.stringify({ email: email.trim().toLowerCase(), role });
          if (invitationAttempt.current?.payload !== payload) {
            invitationAttempt.current = { payload, key: crypto.randomUUID() };
          }
          delivery = await apiData<Delivery>(base + "/invitations", {
            method: "POST", body: payload, headers: { "Idempotency-Key": invitationAttempt.current.key },
          });
          invitationAttempt.current = null;
          setTab("invitations");
        } else {
          delivery = await apiData<Delivery>(base + "/invitations/" + id(editor.invitation.id) + "/resend", request("POST"));
        }
        success = editor.kind === "invite" ? "Invitation created" : "Invitation renewed";
        if (["QUEUED", "PENDING"].includes(delivery.deliveryStatus)) {
          notice = "The email is queued. Delivery is not confirmed.";
          toastKind = "info";
        } else if (delivery.deliveryStatus === "SENT" || delivery.deliveryStatus === "DELIVERED") {
          notice = label(delivery.deliveryStatus) + ".";
        } else {
          toastKind = "warning";
          notice = "Email delivery could not be confirmed. Check the invitation before trying again.";
        }
      } else if (editor.kind === "revoke") {
        if (!canInvite) throw new Error("Invitation permissions changed");
        await apiData<void>(base + "/invitations/" + id(editor.invitation.id), request("DELETE"));
        success = "Invitation revoked";
      } else if (editor.kind === "team") {
        if (!teamWriter) throw new Error("Team permissions changed");
        const cleanName = name.trim();
        if (cleanName.length < 2) { setError("Enter a team name with at least 2 characters."); return; }
        await apiData<Team>(base + "/teams" + (editor.team ? "/" + id(editor.team.id) : ""), request(editor.team ? "PATCH" : "POST", {
          name: cleanName, description: description.trim() || null,
        }));
        setTab("teams");
        success = editor.team ? "Team updated" : "Team created";
      } else if (editor.kind === "team-members") {
        if (!teamWriter) throw new Error("Team permissions changed");
        if (memberIds.length > 100) { setError("Choose up to 100 active members."); return; }
        await apiData<Team>(base + "/teams/" + id(editor.team.id) + "/members", request("PUT", { membershipIds: memberIds }));
        success = "Team members updated";
      } else if (editor.kind === "member-status") {
        if (!memberWriter) throw new Error("Membership permissions changed");
        if (!reason.trim()) { setError("Enter a reason for the workspace audit log."); return; }
        await apiData<Member>(base + "/members/" + id(editor.member.id) + "/status", request("PATCH", {
          status: editor.status, reason: reason.trim(),
        }));
        success = ({ ACTIVE: "Member restored", SUSPENDED: "Member suspended", REVOKED: "Member removed" })[editor.status];
      } else if (editor.kind === "role") {
        if (!owner || !roleOptions.some((item) => item.name === role) || role === editor.member.role) throw new Error("Role is no longer assignable");
        await apiData<Member>(base + "/members/" + id(editor.member.id) + "/role", request("PATCH", { role }));
        success = "Member role updated";
      }
      showToast({ kind: toastKind, title: success, message: notice });
      setRevision((value) => value + 1);
      writeInFlight.current = false;
      close();
    } catch (cause) {
      setError(safeUserErrorMessage(cause, "Could not save this change. Check your workspace access and try again."));
    } finally {
      writeInFlight.current = false;
      setBusy(false);
    }
  }

  const editorTitle = !editor ? "" : editor.kind === "invite" ? "Invite a member"
    : editor.kind === "team" ? editor.team ? "Edit team" : "Create a team"
    : editor.kind === "team-members" ? "Manage team members" : editor.kind === "role" ? "Change member role"
    : editor.kind === "member-status" ? verb(editor.status) + " member"
    : editor.kind === "resend" ? "Resend invitation" : "Revoke invitation";
  const rolePicker = <label>Workspace role
    <select required value={roleOptions.some((item) => item.name === role) ? role : ""} onChange={(event) => setRole(event.target.value)}>
      <option value="">Choose a role</option>
      {roleOptions.map((option) => <option key={option.name} value={option.name}>{label(option.name)}</option>)}
    </select>
  </label>;
  const activeMembers = members.rows.filter((member) => member.status === "ACTIVE");

  return <div className="team-page page-content">
    <header className="team-header">
      <div><span className="team-kicker"><Users size={15} aria-hidden="true" /> Workspace access</span>
        <h1>Team</h1><p>Manage who can access {organization?.name || "this workspace"} and organize active members into teams.</p></div>
      <div className="team-actions">
        <button className="button button--secondary" type="button" onClick={() => { setWorkspaceId(""); setWorkspaceError(""); setWorkspaces(clean<WorkspaceSummary>()); setWorkspacePickerOpen(true); }}><ArrowRightLeft size={16} aria-hidden="true" />Switch workspace</button>
        {canInvite && <button className="button button--primary" type="button" disabled={roles.loading || !roleOptions.length} onClick={() => open({ kind: "invite" })}><Mail size={16} aria-hidden="true" />Invite member</button>}
        {teamWriter && <button className="button button--secondary" type="button" disabled={teams.loading || Boolean(teams.error)} onClick={() => open({ kind: "team" })}><Plus size={16} aria-hidden="true" />Create team</button>}
      </div>
    </header>
    {!!roles.error && (canInvite || owner) && <p role="alert" className="team-message">{roles.error}</p>}
    <section className="panel team-panel" aria-label="Workspace people">
      <header className="team-controls">
        <nav aria-label="Team views" className="workspace-section-nav team-tabs">
          <button type="button" aria-current={currentTab === "members" ? "page" : undefined} onClick={() => setTab("members")}><Users size={15} aria-hidden="true" />Members</button>
          {canInvite && <button type="button" aria-current={currentTab === "invitations" ? "page" : undefined} onClick={() => setTab("invitations")}><Mail size={15} aria-hidden="true" />Invitations</button>}
          <button type="button" aria-current={currentTab === "teams" ? "page" : undefined} onClick={() => setTab("teams")}><Layers3 size={15} aria-hidden="true" />Teams</button>
        </nav>
        <button type="button" className="button button--secondary" onClick={() => setRevision((value) => value + 1)}><RefreshCw size={15} aria-hidden="true" />Refresh</button>
      </header>
      {currentTab === "members" && <>
        <div className="team-section-heading"><h2>Members</h2><p>Roles determine workspace access. Removing a member is permanent; suspend them if access may need to be restored.</p></div>
        <CollectionState data={members} title="members" empty="No members were returned for this workspace.">
          <ul className="team-list" aria-label="Members">
            {members.rows.map((member) => <li key={member.id} className="team-row">
              <div className="team-identity"><strong>{member.displayName || member.email}{member.userId === user?.id ? " (you)" : ""}</strong><span>{member.email}</span></div>
              <div className="team-details"><span className="team-pill">{label(member.role)}</span><span className="team-pill" data-status={member.status}>{member.status === "REVOKED" ? "Removed" : label(member.status)}</span></div>
              {(memberWriter || owner) && member.role !== "OWNER" && member.userId !== user?.id && member.status !== "REVOKED" && <div className="team-actions">
                {memberWriter && (member.status === "ACTIVE" ? <>
                  <button className="button button--secondary" type="button" onClick={() => open({ kind: "member-status", member, status: "SUSPENDED" })}>Suspend</button>
                  <button className="button button--secondary" type="button" onClick={() => open({ kind: "member-status", member, status: "REVOKED" })}>Remove</button>
                </> : member.status === "SUSPENDED" && <button className="button button--secondary" type="button" onClick={() => open({ kind: "member-status", member, status: "ACTIVE" })}>Restore</button>)}
                {owner && member.status === "ACTIVE" && !roles.loading && !!roleOptions.length && <button className="button button--secondary" type="button" onClick={() => open({ kind: "role", member })}>Change role</button>}
              </div>}
            </li>)}
          </ul>
        </CollectionState>
      </>}
      {currentTab === "invitations" && <>
        <div className="team-section-heading"><h2>Invitations</h2><p>Recipients sign in and complete a separate email code before they can accept. Pending invites do not grant access.</p></div>
        <CollectionState data={invitations} title="invitations" empty="No invitations yet. Invite a colleague to get started.">
          <ul className="team-list" aria-label="Invitations">{invitations.rows.map((invitation) => <li key={invitation.id} className="team-row">
            <div className="team-identity"><strong>{invitation.email}</strong><span>{invitation.status === "EXPIRED" ? "Expired" : "Expires"} {when(invitation.expiresAt)}</span></div>
            <div className="team-details"><span className="team-pill">{label(invitation.role)}</span><span className="team-pill" data-status={invitation.status}>{label(invitation.status)}</span>
              {invitation.deliveryStatus && <span className="team-pill">{label(invitation.deliveryStatus)}</span>}</div>
            {(invitation.status === "PENDING" || invitation.status === "EXPIRED") && <div className="team-actions">
              <button className="button button--secondary" type="button" onClick={() => open({ kind: "resend", invitation })}>Resend</button>
              {invitation.status === "PENDING" && <button className="button button--secondary" type="button" onClick={() => open({ kind: "revoke", invitation })}>Revoke</button>}
            </div>}
          </li>)}</ul>
        </CollectionState>
      </>}
      {currentTab === "teams" && <>
        <div className="team-section-heading"><h2>Teams</h2><p>Teams group existing workspace members. Joining a team does not change a member’s role or permissions.</p></div>
        <CollectionState data={teams} title="teams" empty="No teams yet. A workspace admin can create one.">
          <ul className="team-list" aria-label="Teams">{teams.rows.map((team) => <li key={team.id} className="team-row">
            <div className="team-identity"><strong>{team.name}</strong>{team.description && <span>{team.description}</span>}</div>
            <div className="team-details"><span className="team-pill">{team.memberIds.length} {team.memberIds.length === 1 ? "member" : "members"}</span>
              {team.memberIds.map((memberId) => members.rows.find((member) => member.id === memberId)?.displayName).filter(Boolean).join(", ") || ""}</div>
            {teamWriter && <div className="team-actions">
              <button className="button button--secondary" type="button" onClick={() => open({ kind: "team", team })}>Edit team</button>
              <button className="button button--secondary" type="button" disabled={members.loading || Boolean(members.error)} onClick={() => open({ kind: "team-members", team })}>Manage members</button>
            </div>}
          </li>)}</ul>
        </CollectionState>
      </>}
    </section>
    {workspacePickerOpen && <dialog ref={workspaceModal} className="team-dialog" aria-labelledby="workspace-switch-title" onCancel={(event) => { event.preventDefault(); closeWorkspacePicker(); }}>
      <header><h2 id="workspace-switch-title">Switch workspace</h2><button type="button" className="button button--secondary" aria-label="Close dialog" disabled={switchingWorkspace} onClick={closeWorkspacePicker}><X size={17} aria-hidden="true" /></button></header>
      <CollectionState data={workspaces} title="your workspaces" empty="No other workspaces are available.">
        <form onSubmit={(event) => void changeWorkspace(event)} aria-busy={switchingWorkspace}>
          <fieldset disabled={switchingWorkspace}>
            {workspaces.rows.some((item) => item.status === "ACTIVE" && item.id !== organization?.id) ? <div className="team-field"><label htmlFor="team-workspace">Workspace</label>
              <select id="team-workspace" value={workspaceId} required onChange={(event) => setWorkspaceId(event.target.value)}>
                <option value="">Choose an active workspace</option>
                {workspaces.rows.filter((item) => item.status === "ACTIVE" && item.id !== organization?.id)
                  .map((item) => <option value={item.id} key={item.id}>{item.name} · {label(item.role)}</option>)}
              </select></div> : <p>No other active workspaces are available.</p>}
          </fieldset>
          {workspaceError && <p className="team-dialog-error" role="alert">{workspaceError}</p>}
          <div className="team-actions team-dialog-actions">
            <button className="button button--secondary" type="button" disabled={switchingWorkspace} onClick={closeWorkspacePicker}>Cancel</button>
            <button className="button button--primary" type="submit" disabled={!workspaceId || switchingWorkspace}>{switchingWorkspace ? "Switching…" : "Open workspace"}</button>
          </div>
        </form>
      </CollectionState>
    </dialog>}
    {editor && <dialog ref={modal} className="team-dialog" aria-labelledby="team-dialog-title" onCancel={(event) => { event.preventDefault(); close(); }}>
      <header><h2 id="team-dialog-title">{editorTitle}</h2><button type="button" className="button button--secondary" aria-label="Close dialog" disabled={busy} onClick={close}><X size={17} aria-hidden="true" /></button></header>
      <form onSubmit={(event) => void submit(event)} aria-busy={busy}>
        <fieldset disabled={busy}>
          {editor.kind === "invite" && <>
            <label>Work email address<input type="email" autoComplete="email" required maxLength={320} placeholder="colleague@example.com" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
            {rolePicker}
            <p>PesaGuard will email the recipient a private, single-use invitation.</p>
          </>}
          {editor.kind === "role" && <><p>Updating {editor.member.email}’s workspace role ends their existing workspace sessions.</p>{rolePicker}</>}
          {editor.kind === "team" && <>
            <label>Team name<input required minLength={2} maxLength={80} placeholder="e.g. Platform Engineering" value={name} onChange={(event) => setName(event.target.value)} /></label>
            <label>Description <span>(optional)</span><textarea rows={3} maxLength={300} placeholder="What does this team work on?" value={description} onChange={(event) => setDescription(event.target.value)} /></label>
          </>}
          {editor.kind === "team-members" && <>
            <p>Choose up to 100 active members for <strong>{editor.team.name}</strong>.</p>
            <div className="team-checkboxes">{activeMembers.length ? activeMembers.map((member) => <label key={member.id}>
              <input type="checkbox" disabled={memberIds.length >= 100 && !memberIds.includes(member.id)} checked={memberIds.includes(member.id)} onChange={(event) => setMemberIds((items) => event.target.checked ? [...items, member.id] : items.filter((item) => item !== member.id))} />
              <span>{member.displayName || member.email}<small>{member.email}</small></span>
            </label>) : <p>There are no active members to add.</p>}</div>
          </>}
          {editor.kind === "member-status" && <>
            <p>{editor.status === "REVOKED" ? "Permanently remove access for" : verb(editor.status) + " workspace access for"} <strong>{editor.member.email}</strong>.</p>
            <label>Reason for this change<textarea required minLength={1} rows={3} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} /></label>
          </>}
          {editor.kind === "resend" && <p>Email a new invitation to <strong>{editor.invitation.email}</strong>. The previous link will stop working.</p>}
          {editor.kind === "revoke" && <p>Revoke the invitation to <strong>{editor.invitation.email}</strong>? The link will no longer grant access.</p>}
        </fieldset>
        {error && <p className="team-dialog-error" role="alert">{error}</p>}
        <div className="team-actions team-dialog-actions"><button className="button button--secondary" type="button" disabled={busy} onClick={close}>Cancel</button>
          <button className="button button--primary" type="submit" disabled={busy || (editor.kind === "role" && role === editor.member.role)}>{busy ? "Saving…" : editor.kind === "invite" ? "Send invitation" : editor.kind === "team-members" ? "Save members" : editor.kind === "role" ? "Save role" : editor.kind === "team" && editor.team ? "Save changes" : editorTitle}</button></div>
      </form>
    </dialog>}
  </div>;
}
