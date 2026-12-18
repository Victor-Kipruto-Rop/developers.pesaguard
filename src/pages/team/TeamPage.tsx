import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Activity, ArrowRightLeft, Grid2X2, Layers3, Mail, Plus, RefreshCw, ShieldCheck, Users, X } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../components/ui/ToastProvider";
import { ApiError, apiData, safeUserErrorMessage } from "../../lib/api";
import { copyTextToClipboard } from "../../lib/clipboard";
import type { WorkspaceSummary } from "../../types/auth";
import "./team.css";

import { TeamAudit, TeamInviteTable, TeamMatrix, TeamMemberTable } from "./TeamAccessTables";
import { isScope, label, organizationPath as base, parsePolicy, statusAction as verb, verifiedCopyLink, when,
  type AccessScope, type Invitation, type InvitationPolicy, type Member } from "./teamAccess";

type Team = { id: string; name: string; description: string | null; createdAt: string; memberIds: string[] };
type Delivery = { deliveryStatus: string };
type Tab = "members" | "invitations" | "matrix" | "audit" | "teams";
type Dialog = { kind: "invite" } | { kind: "team"; team?: Team } | { kind: "team-members"; team: Team }
  | { kind: "member-status"; member: Member; status: Member["status"] }
  | { kind: "role"; member: Member; proposedRole?: string }
  | { kind: "transfer" }
  | { kind: "resend" | "revoke" | "copy-link"; invitation: Invitation };
type Collection<T> = { rows: T[]; loading: boolean; error: string };
const clean = <T,>(): Collection<T> => ({ rows: [], loading: true, error: "" });
const id = (value: string) => encodeURIComponent(value);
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
  const [policyState, setPolicyState] = useState<{ policy?: InvitationPolicy; error?: string }>({});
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
  const [scope, setScope] = useState<AccessScope | "">("");
  const [expiresInHours, setExpiresInHours] = useState("");
  const [targetMember, setTargetMember] = useState("");
  const [confirmOwnership, setConfirmOwnership] = useState(false);
  const [issuedLink, setIssuedLink] = useState<{ url: string; expiresAt: string } | null>(null);
  const [copyStatus, setCopyStatus] = useState("");
  const [reason, setReason] = useState("");
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const modal = useRef<HTMLDialogElement | null>(null);
  const writeInFlight = useRef(false);
  const invitationAttempt = useRef<{ payload: string; key: string } | null>(null);

  const self = members.rows.find((member) => member.userId === user?.id && member.status === "ACTIVE");
  const owner = self?.role === "OWNER";
  const teamWriter = canManageTeams && (owner || self?.role === "ADMIN");
  const memberWriter = canManageMembers && (owner || self?.role === "ADMIN");
  const canAudit = (owner || self?.role === "ADMIN") && hasPermission("audit:read");
  const currentTab = (tab === "invitations" && !canInvite) || (tab === "audit" && !canAudit) ? "members" : tab;
  const policy = policyState.policy;
  const roleOptions = policy?.roles ?? [];
  const allowedScopes = policy?.environmentScopes ?? [];
  const transferTargets = members.rows.filter((member) => member.userId !== user?.id && member.role !== "OWNER"
    && member.status === "ACTIVE" && member.mfaVerified === true);
  const canTransfer = owner && self.mfaVerified === true && Boolean(policy);
  const editable = (member: Member) => owner && Boolean(policy) && member.role !== "OWNER" && member.userId !== user?.id
    && member.status === "ACTIVE" && isScope(member.environmentScope);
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
    setPolicyState({});
    if (canInvite) void apiData<InvitationPolicy>(base + "/invitations/policy", { signal }).then(parsePolicy).then((policy) => {
      if (!signal.aborted) setPolicyState({ policy });
    }).catch(() => {
      if (!signal.aborted) setPolicyState({ error: "Current invitation and access rules could not be verified. These changes are unavailable until the API confirms them." });
    });
    return () => controller.abort();
  }, [organization?.id, canInvite, revision]);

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
    setRole(next.kind === "role" ? next.proposedRole ?? next.member.role : roleOptions.includes("DEVELOPER") ? "DEVELOPER" : "");
    setScope(next.kind === "role" ? next.member.environmentScope ?? "" : allowedScopes.includes("SANDBOX") ? "SANDBOX" : "");
    setExpiresInHours(policy ? String(policy.defaultExpiresInHours) : "");
    setTargetMember("");
    setConfirmOwnership(false);
    setIssuedLink(null);
    setCopyStatus("");
    setReason("");
    setMemberIds(next.kind === "team-members"
      ? next.team.memberIds.filter((membershipId) => members.rows.some((member) => member.id === membershipId && member.status === "ACTIVE")) : []);
    setEditor(next);
  }

  function close() {
    if (writeInFlight.current) return;
    modal.current?.close();
    setIssuedLink(null);
    setCopyStatus("");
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
        if (!canInvite || !policy) throw new Error("Invitation permissions changed");
        let delivery: Delivery;
        if (editor.kind === "invite") {
          if (!roleOptions.includes(role) || !scope || !allowedScopes.includes(scope)) throw new Error("Role or scope is no longer assignable");
          const expiry = Number(expiresInHours);
          if (!Number.isInteger(expiry) || expiry < policy.minExpiresInHours || expiry > policy.maxExpiresInHours) {
            setError("Choose an expiration within the workspace’s allowed range.");
            return;
          }
          const payload = JSON.stringify({ email: email.trim().toLowerCase(), role, environmentScope: scope, expiresInHours: expiry });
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
      } else if (editor.kind === "copy-link") {
        if (!canInvite || !policy || issuedLink || editor.invitation.status !== "PENDING") throw new Error("Invitation is no longer eligible");
        const link = await apiData<{ url: string; expiresAt: string }>(base + "/invitations/" + id(editor.invitation.id) + "/copy-link", request("POST"));
        const url = verifiedCopyLink(link?.url);
        setIssuedLink({ url, expiresAt: link.expiresAt });
        setRevision((value) => value + 1);
        await copyTextToClipboard(url).then(() => setCopyStatus("Link copied to your clipboard."), () => setCopyStatus("Select and copy the new link below."));
        return;
      } else if (editor.kind === "revoke") {
        if (!canInvite || !policy) throw new Error("Invitation permissions changed");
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
        if (!editable(editor.member) || !scope || !allowedScopes.includes(scope)
          || (!roleOptions.includes(role) && role !== editor.member.role)
          || (role === editor.member.role && scope === editor.member.environmentScope)) throw new Error("Role or scope is no longer assignable");
        await apiData<Member>(base + "/members/" + id(editor.member.id) + "/role", request("PATCH", { role, environmentScope: scope }));
        success = "Member access updated";
      } else if (editor.kind === "transfer") {
        if (!canTransfer || !confirmOwnership || !transferTargets.some((member) => member.id === targetMember)) throw new Error("No eligible successor selected");
        await apiData<void>(base + "/ownership/transfer", request("POST", { membershipId: targetMember }));
        success = "Workspace ownership transferred";
        notice = "Both accounts must sign in again to use their updated access.";
      }
      showToast({ kind: toastKind, title: success, message: notice });
      setRevision((value) => value + 1);
      writeInFlight.current = false;
      close();
    } catch (cause) {
      const message = cause instanceof ApiError && cause.code === "OWNERSHIP_MFA_REQUIRED"
        ? "A fresh password sign-in and email code are required. Sign out, sign in again, then return to this workspace."
        : cause instanceof ApiError && cause.code === "OWNERSHIP_TARGET_MFA_REQUIRED" ? "That member needs to complete the sign-in code before they can become the owner."
        : safeUserErrorMessage(cause, "Could not save this change. Check your workspace access and try again.");
      setError(message);
    } finally {
      writeInFlight.current = false;
      setBusy(false);
    }
  }

  const editorTitle = !editor ? "" : editor.kind === "invite" ? "Invite a member"
    : editor.kind === "team" ? editor.team ? "Edit team" : "Create a team"
    : editor.kind === "team-members" ? "Manage team members" : editor.kind === "role" ? "Edit member access"
    : editor.kind === "member-status" ? verb(editor.status) + " member"
    : editor.kind === "transfer" ? "Transfer workspace ownership"
    : editor.kind === "copy-link" ? issuedLink ? "New invitation link" : "Copy invitation link"
    : editor.kind === "resend" ? "Resend invitation" : "Revoke invitation";
  const visibleRoleOptions = editor?.kind === "role" && !roleOptions.includes(editor.member.role)
    ? [editor.member.role, ...roleOptions] : roleOptions;
  const rolePicker = <label>Workspace role
    <select required value={visibleRoleOptions.includes(role) ? role : ""} onChange={(event) => setRole(event.target.value)}>
      <option value="">Choose a role</option>
      {visibleRoleOptions.map((option) => <option key={option} value={option}>{label(option)}</option>)}
    </select>
  </label>;
  const scopePicker = <label>Environment scope
    <select required value={scope} onChange={(event) => { if (isScope(event.target.value)) setScope(event.target.value); }}>
      <option value="">Choose scope</option>
      {allowedScopes.map((option) => <option key={option} value={option}>{label(option)}</option>)}
    </select>
  </label>;
  const activeMembers = members.rows.filter((member) => member.status === "ACTIVE");

  return <div className="team-page page-content">
    <header className="team-header">
      <div><span className="team-kicker"><Users size={15} aria-hidden="true" /> Workspace access</span>
        <h1>Team &amp; Members</h1><p>Manage who can access {organization?.name || "this workspace"} and organize active members into teams.</p></div>
      <div className="team-actions">
        <button className="button button--secondary" type="button" onClick={() => { setWorkspaceId(""); setWorkspaceError(""); setWorkspaces(clean<WorkspaceSummary>()); setWorkspacePickerOpen(true); }}><ArrowRightLeft size={16} aria-hidden="true" />Switch workspace</button>
        {canInvite && <button className="button button--primary" type="button" disabled={!policy || !roleOptions.length} onClick={() => open({ kind: "invite" })}><Mail size={16} aria-hidden="true" />Invite member</button>}
        {teamWriter && <button className="button button--secondary" type="button" disabled={teams.loading || Boolean(teams.error)} onClick={() => open({ kind: "team" })}><Plus size={16} aria-hidden="true" />Create team</button>}
      </div>
    </header>
    {policyState.error && canInvite && <p role="alert" className="team-message">{policyState.error}</p>}
    <section className="panel team-panel" aria-label="Workspace people">
      <header className="team-controls">
        <nav aria-label="Team views" className="workspace-section-nav team-tabs">
          <button type="button" aria-current={currentTab === "members" ? "page" : undefined} onClick={() => setTab("members")}><Users size={15} aria-hidden="true" />Members</button>
          {canInvite && <button type="button" aria-current={currentTab === "invitations" ? "page" : undefined} onClick={() => setTab("invitations")}><Mail size={15} aria-hidden="true" />Invitations</button>}
          <button type="button" aria-current={currentTab === "matrix" ? "page" : undefined} onClick={() => setTab("matrix")}><Grid2X2 size={15} aria-hidden="true" />Permission matrix</button>
          {canAudit && <button type="button" aria-current={currentTab === "audit" ? "page" : undefined} onClick={() => setTab("audit")}><Activity size={15} aria-hidden="true" />Audit trail</button>}
          <button type="button" aria-current={currentTab === "teams" ? "page" : undefined} onClick={() => setTab("teams")}><Layers3 size={15} aria-hidden="true" />Teams</button>
        </nav>
        <button type="button" className="button button--secondary" onClick={() => setRevision((value) => value + 1)}><RefreshCw size={15} aria-hidden="true" />Refresh</button>
      </header>
      {currentTab === "members" && <>
        <div className="team-section-heading"><h2>Members</h2><p>Roles control actions. Environment scope sets the maximum tier without granting production privileges by itself.</p></div>
        {owner && <div className="team-owner-callout"><ShieldCheck size={18} aria-hidden="true" /><p>The current owner is protected. Transfer ownership to another active member with verified 2FA before changing the owner’s access.</p>
          <button className="button button--secondary" type="button" disabled={!canTransfer || !transferTargets.length} onClick={() => open({ kind: "transfer" })}>Transfer ownership</button></div>}
        <CollectionState data={members} title="members" empty="No members were returned for this workspace.">
          <TeamMemberTable members={members.rows} userId={user?.id} access={(member) => editable(member)
            ? <select className="team-row-role" value={member.role} aria-label={`Role for ${member.displayName || member.email}`} onChange={(event) => open({ kind: "role", member, proposedRole: event.target.value })}>
              {[...new Set([member.role, ...roleOptions])].map((option) => <option key={option} value={option}>{label(option)}</option>)}
            </select> : <strong>{label(member.role)}</strong>}
            actions={(member) => <>
              {editable(member) && <button className="button button--secondary" type="button" onClick={() => open({ kind: "role", member })}>Edit access</button>}
              {memberWriter && member.role !== "OWNER" && member.userId !== user?.id && (member.status === "ACTIVE" ? <>
                <button className="button button--secondary" type="button" onClick={() => open({ kind: "member-status", member, status: "SUSPENDED" })}>Suspend</button>
                <button className="button button--secondary team-danger" type="button" onClick={() => open({ kind: "member-status", member, status: "REVOKED" })}>Remove</button>
              </> : member.status === "SUSPENDED" && <button className="button button--secondary" type="button" onClick={() => open({ kind: "member-status", member, status: "ACTIVE" })}>Restore</button>)}
              {member.role === "OWNER" && <span className="team-muted">Protected</span>}
            </>} />
        </CollectionState>
      </>}
      {currentTab === "invitations" && <>
        <div className="team-section-heading"><h2>Invitations</h2><p>Pending invitations don’t grant access. Recipients must sign in, verify a separate email code, and accept the invitation.</p></div>
        <CollectionState data={invitations} title="invitations" empty="No invitations yet. Invite a colleague to get started.">
          <TeamInviteTable invitations={invitations.rows} actions={(invitation) => policy && (invitation.status === "PENDING" || invitation.status === "EXPIRED") && <>
            <button className="button button--secondary" type="button" onClick={() => open({ kind: "resend", invitation })}>Resend</button>
            {invitation.status === "PENDING" && <>
              <button className="button button--secondary" type="button" onClick={() => open({ kind: "copy-link", invitation })}>Copy link</button>
              <button className="button button--secondary team-danger" type="button" onClick={() => open({ kind: "revoke", invitation })}>Revoke</button>
            </>}
          </>} />
        </CollectionState>
      </>}
      {currentTab === "matrix" && <TeamMatrix key={revision} />}
      {currentTab === "audit" && canAudit && <TeamAudit key={revision} members={members.rows} invitations={invitations.rows} />}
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
            {rolePicker}{scopePicker}
            {policy && <label>Expires after (hours)<input type="number" required min={policy.minExpiresInHours} max={policy.maxExpiresInHours} step={1} value={expiresInHours} onChange={(event) => setExpiresInHours(event.target.value)} /></label>}
            <label className="team-required-factor"><input type="checkbox" checked disabled />Require 2FA on first sign-in</label>
            <p>PesaGuard emails a private, single-use link. The recipient must complete a separate sign-in code before accepting.</p>
          </>}
          {editor.kind === "role" && <><p>Updating {editor.member.email}’s role or environment scope ends their existing workspace sessions.</p>{rolePicker}{scopePicker}</>}
          {editor.kind === "transfer" && <>
            <p>The new owner will gain full ownership. You will become a Developer, and both workspace sessions will end. This action requires a fresh sign-in verification code.</p>
            <div className="team-field"><label htmlFor="team-new-owner">New owner</label><select id="team-new-owner" required value={targetMember} onChange={(event) => setTargetMember(event.target.value)}>
              <option value="">Choose an active member with verified 2FA</option>
              {transferTargets.map((member) => <option key={member.id} value={member.id}>{member.displayName || member.email} ({member.email})</option>)}
            </select></div>
            <label className="team-required-factor"><input type="checkbox" required checked={confirmOwnership} onChange={(event) => setConfirmOwnership(event.target.checked)} />I understand I will lose ownership.</label>
          </>}
          {editor.kind === "copy-link" && (!issuedLink
            ? <p>Generate a fresh link for <strong>{editor.invitation.email}</strong>? This invalidates the previous link, including any link already emailed. Share the replacement only with the invited recipient.</p>
            : <>
              <p>The replacement link expires {when(issuedLink.expiresAt)}. Anyone you share it with still needs the invited account and a fresh sign-in code.</p>
              <label>New invitation link<input type="text" readOnly value={issuedLink.url} onFocus={(event) => event.target.select()} /></label>
              <p role="status">{copyStatus}</p>
            </>)}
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
        <div className="team-actions team-dialog-actions">
          <button className="button button--secondary" type="button" disabled={busy} onClick={close}>{issuedLink ? "Done" : "Cancel"}</button>
          {issuedLink ? <button className="button button--primary" type="button" disabled={busy} onClick={() => void copyTextToClipboard(issuedLink.url).then(
            () => setCopyStatus("Link copied to your clipboard."), () => setCopyStatus("Select and copy the new link above."))}>Copy new link</button>
            : <button className={`button button--primary${editor.kind === "revoke" || editor.kind === "transfer" || (editor.kind === "member-status" && editor.status !== "ACTIVE") ? " team-danger" : ""}`}
              type="submit" disabled={busy || (editor.kind === "role" && role === editor.member.role && scope === editor.member.environmentScope)
                || (editor.kind === "transfer" && (!targetMember || !confirmOwnership))}>
              {busy ? "Saving…" : editor.kind === "invite" ? "Send invitation" : editor.kind === "team-members" ? "Save members"
                : editor.kind === "role" ? "Save access" : editor.kind === "copy-link" ? "Generate and copy link"
                : editor.kind === "team" && editor.team ? "Save changes" : editorTitle}</button>}
        </div>
      </form>
    </dialog>}
  </div>;
}
