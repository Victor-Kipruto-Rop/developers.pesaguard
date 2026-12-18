import "./api-key-inventory.css";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Check, Copy, KeyRound, MoreVertical, Plus, Search, X } from "lucide-react";
import { PageHeader } from "../../components/ui/PageHeader";
import { ActionFeedback } from "../../components/ui/ToastProvider";
import { ValidatedForm } from "../../components/forms/ValidatedForm";
import { useAuth } from "../../context/AuthContext";
import { apiData } from "../../lib/api";
import { getUserMessage } from "../../lib/errors";
import { generateIdempotencyKey } from "../../lib/idempotency";
import { copyTextToClipboard } from "../../lib/clipboard";
import { useDeveloperWorkspace } from "../../components/layout/AppShell";

type ApiKey = {
  id: string; projectId: string; environmentId: string; name: string; description: string | null;
  prefix: string; scopes: string[]; status: string; lastUsedAt: string | null; createdAt: string;
};
type CreatedKey = { id: string; name: string; key: string; baseUrl: string };
type Dialog = "create" | "reveal" | "edit" | "revoke" | "rotate" | null;

function validateKeys(value: ApiKey[]): ApiKey[] {
  if (!Array.isArray(value) || value.some((key) => !key || typeof key.id !== "string"
    || typeof key.projectId !== "string" || typeof key.environmentId !== "string"
    || typeof key.name !== "string" || typeof key.prefix !== "string"
    || typeof key.status !== "string" || !Array.isArray(key.scopes)
    || key.scopes.some((scope) => typeof scope !== "string"))) {
    throw new Error("The API key inventory response is invalid.");
  }
  return value;
}

function keyPath(key: ApiKey) {
  return `/api/v1/projects/${encodeURIComponent(key.projectId)}/environments/${encodeURIComponent(key.environmentId)}/api-keys/${encodeURIComponent(key.id)}`;
}
function date(value: string | null) {
  if (!value) return "Never";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "Unknown" : parsed.toLocaleString();
}

export function AccountApiKeysPage() {
  const { refreshProductionContext } = useDeveloperWorkspace();
  const { isAuthenticated, hasPermission } = useAuth();
  const canRead = hasPermission("credential:read");
  const canCreate = hasPermission("credential:create");
  const canUpdate = hasPermission("credential:update");
  const canRevoke = hasPermission("credential:revoke");
  const canRotate = hasPermission("credential:rotate");
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [target, setTarget] = useState<ApiKey | null>(null);
  const [created, setCreated] = useState<CreatedKey | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [copied, setCopied] = useState(false);
  const [requestKey, setRequestKey] = useState("");
  const inFlight = useRef(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const modal = dialogRef.current;
    if (dialog && modal && !modal.open) modal.showModal();
    if (!dialog && modal?.open) modal.close();
  }, [dialog]);

  async function load() {
    setKeys(validateKeys(await apiData<ApiKey[]>("/api/v1/api-keys")));
  }

  useEffect(() => {
    if (!isAuthenticated || (!canRead && !canCreate)) { setLoading(false); return; }
    let active = true;
    setLoading(true);
    void Promise.allSettled([
      canRead ? apiData<ApiKey[]>("/api/v1/api-keys") : Promise.resolve([]),
      canCreate ? apiData<string[]>("/api/v1/api-keys/permissions") : Promise.resolve([]),
    ]).then(([keyResult, permissionResult]) => {
      if (!active) return;
      if (keyResult.status === "fulfilled") {
        try { setKeys(validateKeys(keyResult.value)); }
        catch { setError("The API key inventory response is invalid."); }
      } else setError(getUserMessage(keyResult.reason, "Could not load API keys."));
      if (permissionResult.status === "fulfilled" && Array.isArray(permissionResult.value)) {
        setPermissions(permissionResult.value.filter((item): item is string => typeof item === "string"));
      } else if (canCreate) setError(getUserMessage(permissionResult.status === "rejected" ? permissionResult.reason : null,
        "Could not load available permissions."));
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [isAuthenticated, canRead, canCreate]);

  const choices = useMemo(() => [...new Set(keys.flatMap((key) => key.scopes))].sort(), [keys]);
  const visible = keys.filter((key) => (!filter || key.scopes.includes(filter))
    && (!query.trim() || [key.name, key.prefix, key.description || "", ...key.scopes]
      .some((value) => value.toLowerCase().includes(query.trim().toLowerCase()))));
  const readPermissions = permissions.filter((permission) => permission.endsWith(":read"));

  function openCreate() {
    setName(""); setDescription(""); setSelectedPermissions(readPermissions); setRequestKey("");
    setError(""); setNotice(""); setDialog("create");
  }
  function close() {
    if (saving) return;
    setDialog(null); setTarget(null); setCreated(null); setCopied(false); setError("");
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || !name.trim() || selectedPermissions.length === 0 ||
        selectedPermissions.some((permission) => !permissions.includes(permission))) return;
    inFlight.current = true; setSaving(true); setError("");
    const idempotencyKey = requestKey || generateIdempotencyKey();
    setRequestKey(idempotencyKey);
    try {
      const response = await apiData<CreatedKey>("/api/v1/api-keys", {
        method: "POST", headers: { "Idempotency-Key": idempotencyKey },
        body: JSON.stringify({ name: name.trim(), description: description.trim() || null,
          scopes: [...selectedPermissions].sort(), expiresIn: "PT2160H" }),
        requestPolicy: { timeoutMs: 30000, retryCount: 0 },
      });
      if (!response?.key || !response?.id) throw new Error("The API did not return the new key secret.");
      setCreated(response); setDialog("reveal"); setNotice("API key created. Copy the secret now; it is displayed once.");
      setRequestKey("");
      refreshProductionContext();
      try { await load(); } catch (failure) { setError(getUserMessage(failure, "The key was created but the list could not be refreshed.")); }
    } catch (failure) { setError(getUserMessage(failure, "Could not create the API key.")); }
    finally { inFlight.current = false; setSaving(false); }
  }

  async function update(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!target || inFlight.current) return;
    inFlight.current = true; setSaving(true); setError("");
    try {
      await apiData(`${keyPath(target)}/details`, { method: "PATCH",
        body: JSON.stringify({ name: name.trim(), description: description.trim() || null }) });
      await load(); setDialog(null); setNotice("API key details saved.");
    } catch (failure) { setError(getUserMessage(failure, "Could not update the API key.")); }
    finally { inFlight.current = false; setSaving(false); }
  }

  async function confirm() {
    if (!target || inFlight.current || !dialog) return;
    const action = dialog;
    inFlight.current = true; setSaving(true); setError("");
    try {
      if (action === "revoke") {
        await apiData(`${keyPath(target)}`, { method: "DELETE" });
        setDialog(null); setNotice("API key revoked.");
      } else if (action === "rotate") {
        const response = await apiData<CreatedKey>(`${keyPath(target)}/rotate`, { method: "POST" });
        if (!response?.key) throw new Error("The API did not return the replacement secret.");
        setCreated(response); setDialog("reveal"); setNotice("API key rotated. Copy the replacement secret now.");
      }
      await load();
    } catch (failure) { setError(getUserMessage(failure, `Could not ${action} the API key.`)); }
    finally { inFlight.current = false; setSaving(false); }
  }

  async function copySecret() {
    if (!created) return;
    try { await copyTextToClipboard(created.key); setCopied(true); }
    catch { setError("Clipboard access is unavailable. Select and copy the displayed key."); }
  }

  return <>
    <PageHeader eyebrow="BUILD" title="API keys" description="Create a key, choose its permissions, and use it with the production API."
      action={canCreate && <button className="button button--primary" type="button" onClick={openCreate}
        disabled={loading || permissions.length === 0}><Plus size={15} />Create API key</button>} />
    <div className="credential-page api-keys-inventory">
      <ActionFeedback kind={error ? "error" : "success"} message={error || notice} />
      <section className="panel api-keys-sheet" aria-label="API key inventory">
        <div className="api-keys-toolbar"><h2>Keys <span>{keys.length}</span></h2>
          <div className="api-keys-filters"><label className="api-keys-search"><Search size={15} /><span className="visually-hidden">Search keys</span>
            <input className="field-control" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search keys…" /></label>
            <label><span className="visually-hidden">Filter by permission</span><select className="field-control" value={filter}
              onChange={(event) => setFilter(event.target.value)}><option value="">All permissions</option>
              {choices.map((choice) => <option key={choice} value={choice}>{choice}</option>)}</select></label></div></div>
        <div className="table-scroll"><table className="data-table api-keys-table"><thead><tr><th>Name</th><th>Token</th><th>Permissions</th><th>Last used</th><th>Created</th><th>Actions</th></tr></thead>
          <tbody>{visible.map((key) => <tr key={key.id}><td><strong>{key.name}</strong>{key.description && <small>{key.description}</small>}</td>
            <td><code className="masked-key">{key.prefix}••••</code></td><td><div className="api-keys-scope-tags">{key.scopes.map((scope) => <span key={scope}>{scope}</span>)}</div></td>
            <td>{date(key.lastUsedAt)}</td><td>{date(key.createdAt)}</td><td>
              <details className="api-key-row-menu"><summary aria-label={`Actions for ${key.name}`}><MoreVertical size={16} /></summary>
                {canUpdate && <button type="button" onClick={() => { setTarget(key); setName(key.name); setDescription(key.description || ""); setDialog("edit"); }}>Edit API key</button>}
                {canRotate && <button type="button" onClick={() => { setTarget(key); setDialog("rotate"); }}>Rotate key</button>}
                {canRevoke && <button type="button" onClick={() => { setTarget(key); setDialog("revoke"); }}>Revoke key</button>}
              </details></td></tr>)}
            {visible.length === 0 && <tr><td colSpan={6}>{loading ? "Loading keys…" : "No API keys match your search."}</td></tr>}
          </tbody></table></div>
      </section>
    </div>
    {dialog && <dialog ref={dialogRef} className="panel api-key-dialog" aria-labelledby="api-key-dialog-title"
      onCancel={(event) => { event.preventDefault(); close(); }}>
        <button className="credential-modal-close" type="button" aria-label="Close dialog" onClick={close} disabled={saving}><X size={18} /></button>
        <div className="credential-modal-icon"><KeyRound size={19} /></div>
        {dialog === "create" && <ValidatedForm onSubmit={(event) => void create(event)}><h2 id="api-key-dialog-title">Create API key</h2>
          <label className="field-label">Name<input className="field-control" autoFocus required minLength={2} maxLength={120} value={name} onChange={(event) => { setName(event.target.value); setRequestKey(""); }} /></label>
          <label className="field-label">Description <small>(optional)</small><textarea className="field-control" maxLength={500} value={description} onChange={(event) => { setDescription(event.target.value); setRequestKey(""); }} /></label>
          <fieldset className="credential-scope-fieldset"><legend>Permissions</legend><p className="field-help">Only the selected permissions will be attached to this key.</p>
            <div className="credential-scope-list">{permissions.map((permission) => <label className="credential-scope" key={permission}>
              <input type="checkbox" checked={selectedPermissions.includes(permission)} onChange={(event) => { setRequestKey(""); setSelectedPermissions((current) => event.target.checked
                ? [...current, permission] : current.filter((item) => item !== permission)); }} /><span><strong>{permission}</strong></span>
            </label>)}</div></fieldset>
          <div className="credential-modal-actions"><button className="button button--secondary" type="button" onClick={close}>Cancel</button>
            <button className="button button--primary" type="submit" disabled={saving || !name.trim() || selectedPermissions.length === 0}>{saving ? "Creating…" : "Create API key"}</button></div>
        </ValidatedForm>}
        {dialog === "reveal" && <><h2 id="api-key-dialog-title">Copy your API key</h2><p>This secret is shown once. Store it securely.</p>
          <div className="credential-secret-box"><code>{created?.key}</code><button className="button button--secondary" type="button" onClick={() => void copySecret()}>{copied ? <Check size={15} /> : <Copy size={15} />}{copied ? "Copied" : "Copy"}</button></div>
          {created?.baseUrl && <p>Base URL: <code>{created.baseUrl}</code></p>}
          <button className="button button--primary" type="button" onClick={close}>I’ve stored it</button></>}
        {dialog === "edit" && <ValidatedForm onSubmit={(event) => void update(event)}><h2 id="api-key-dialog-title">Edit API key</h2>
          <label className="field-label">Name<input className="field-control" autoFocus required minLength={2} maxLength={120} value={name} onChange={(event) => setName(event.target.value)} /></label>
          <label className="field-label">Description <small>(optional)</small><textarea className="field-control" maxLength={500} value={description} onChange={(event) => setDescription(event.target.value)} /></label>
          <div className="credential-modal-actions"><button className="button button--secondary" type="button" onClick={close}>Cancel</button><button className="button button--primary" type="submit" disabled={saving}>Save</button></div>
        </ValidatedForm>}
        {(dialog === "revoke" || dialog === "rotate") && <><h2 id="api-key-dialog-title">{dialog === "revoke" ? "Revoke" : "Rotate"} {target?.name}?</h2>
          <p>{dialog === "revoke" ? "This key will stop working immediately." : "The old key will stop working. Copy the replacement secret when it appears."}</p>
          <div className="credential-modal-actions"><button className="button button--secondary" type="button" onClick={close}>Cancel</button>
            <button className="button button--danger" type="button" onClick={() => void confirm()} disabled={saving}>{saving ? "Working…" : "Confirm"}</button></div></>}
        {error && <p role="alert" className="api-keys-policy-note">{error}</p>}
      </dialog>}
  </>;
}
