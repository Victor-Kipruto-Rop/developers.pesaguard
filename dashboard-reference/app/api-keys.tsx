"use client";

import * as Dialog from "@radix-ui/react-dialog";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Ellipsis, Pencil, Plus, Trash2, X } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { KEY_SCOPES, mockApi, type Key, type KeyType } from "../lib/mock-api";
import { NotificationSlot, useNotification } from "./notifications";
import {useShellIntent} from "./use-shell-intent";
import type { Environment } from "../lib/navigation";

const PAGE_SIZES = [40, 80, 120] as const;

type Action = { mode: "create" } | { mode: "edit" | "delete"; key: Key } | { mode: "reveal"; value: string };

export function ApiKeys({ env,projectId="prj_default" }: { env: Environment;projectId?:string }) {
  const keyQuery = useQuery({ queryKey: ["keys", env,projectId], queryFn: () => mockApi.keys(env,projectId) });
  const client = useQueryClient();
  const [pageSize, setPageSize] = useState<number>(40);
  const [page, setPage] = useState(1);
  const [action, setAction] = useState<Action | null>(null);
  const [name, setName] = useState("");
  const [type, setType] = useState<KeyType>("Secret");
  const [scope, setScope] = useState<string>("items:write");
  const notify = useNotification();
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const create = useRef<HTMLButtonElement>(null);
  const restore = useRef<HTMLButtonElement | null>(null);
  const isTest = env === "test";
  const keys = keyQuery.data ?? [];
  const pageCount = Math.max(1, Math.ceil(keys.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageKeys = keys.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  function open(next: Action, trigger: HTMLButtonElement | null) {
    if (!isTest || writing.current) return;
    restore.current = trigger;
    const key = "key" in next ? next.key : undefined;
    setName(key?.name ?? ""); setType(key?.type ?? "Secret"); setScope(key?.scope ?? "items:write");
    setAction(next);
  }

  useShellIntent("action",isTest,value=>{if(value!=="create")return false;open({mode:"create"},create.current);return true;});
  useShellIntent("focus",!!keyQuery.data,id=>{
    const index=keys.findIndex(k=>k.id===id);if(index<0)return false;
    setPage(Math.floor(index/pageSize)+1);
    requestAnimationFrame(()=>{const row=document.getElementById("sh-key-"+id);row?.focus();row?.scrollIntoView({block:"nearest"});});
    return true;
  });

  async function copy(value: string, message: string) {
    try {
      await navigator.clipboard.writeText(value);
      notify("success",message);
    } catch {
      notify("warning","Clipboard isn’t available. Select the displayed value and copy it manually.");
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action || !isTest || writing.current || action.mode === "reveal") return;
    writing.current = true; setBusy(true);
    try {
      if (action.mode === "create") {
        const value = await mockApi.issue(env, name, scope, type,projectId);
        await client.invalidateQueries({ queryKey: ["keys", env,projectId] });
        setPage(1); setAction({ mode: "reveal", value }); notify("success","Sample key created.");
      } else if (action.mode === "edit") {
        await mockApi.editKey(env, action.key.id, name, scope,projectId);
        await client.invalidateQueries({ queryKey: ["keys", env,projectId] });
        setAction(null); notify("success","Sample key updated.");
      } else if (action.mode === "delete") {
        await mockApi.deleteKey(env, action.key.id,projectId);
        restore.current = create.current;
        await client.invalidateQueries({ queryKey: ["keys", env,projectId] });
        setPage(Math.min(currentPage, Math.max(1, Math.ceil((keys.length - 1) / pageSize))));
        setAction(null); notify("success","Sample key deleted.");
      }
    } catch (err) {
      notify("error",err instanceof Error ? err.message : "Could not change the sample key.");
    } finally { writing.current = false; setBusy(false); }
  }

  const title = action?.mode === "create" ? "Create API key" : action?.mode === "edit" ? "Edit API key" :
    action?.mode === "delete" ? "Delete API key" : "Copy your sample key";
  const description = action?.mode === "create" ? "Choose a type and permission for this test key." :
    action?.mode === "edit" ? "Update the name or permission. The key value won’t change." :
    action?.mode === "delete" ? `Delete “${action.key.name}”? This sample key can’t be restored.` :
    "Shown once. This local sample cannot authenticate a real request.";

  return <>
    <div className="keys-heading">
      <div className="page-heading">
        <h1>API keys</h1>
        <p>Authenticate requests to the API. Treat secret keys like passwords.</p>
      </div>
      <button ref={create} type="button" className="primary key-create" disabled={!isTest}
        onClick={e => open({ mode:"create" }, e.currentTarget)}><Plus aria-hidden="true" size={14}/> Create API key</button>
    </div>
    <section className="panel keys-panel" aria-labelledby="key-list-heading">
      <div className="card-head"><h2 id="key-list-heading">{isTest ? "Test mode keys" : "Live keys"}</h2>
        <span className={isTest ? "pill warn" : "pill"}>{isTest ? "Test mode" : "Live"}</span>
      </div>
      {!isTest && <p className="muted">Live mode is read-only in this preview.</p>}
      {keyQuery.isError ? <p role="alert" className="state">Couldn’t load sample keys. <button className="text-link" type="button" onClick={() => void keyQuery.refetch()}>Retry</button></p> :
        keyQuery.isPending ? <p role="status" className="state">Loading keys…</p> :
        !keyQuery.data.length ? <p className="state">No keys in this environment.</p> :
        <><div className="table-scroll keys-scroll" role="region" aria-label="API key inventory" tabIndex={0}>
          <table className="keys-table">
            <thead><tr>{["Name","Key","Type","Created","Last used"].map(label => <th key={label} scope="col">{label}</th>)}<th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{pageKeys.map(key =>
              <tr key={key.id} id={"sh-key-"+key.id} tabIndex={-1}>
                <td><strong>{key.name}</strong></td>
                <td><div className="key-value"><code>{key.masked}</code><button type="button" className="text-link"
                  title="Copy the masked reference, not a credential" aria-label={`Copy masked reference for ${key.name}`}
                  onClick={() => void copy(key.masked, "Masked key reference copied.")}>Copy</button></div></td>
                <td><span className={`pill ${key.type === "Secret" ? "key-secret-badge" : ""}`}>{key.type}</span></td>
                <td>{key.date}</td><td>{key.used}</td>
                <td>{isTest && <KeyActions keyRow={key} onAction={open}/>}</td>
              </tr>)}</tbody>
          </table>
        </div>
        <nav className="key-pagination" aria-label="API key pagination">
          <span>Page {currentPage} of {pageCount} · {keys.length} {keys.length === 1 ? "key" : "keys"}</span>
          <Dropdown.Root>
            <Dropdown.Trigger type="button" className="key-page-size" aria-label={`Keys per page: ${pageSize}`}>
              {pageSize} items <ChevronDown aria-hidden="true" size={14}/>
            </Dropdown.Trigger>
            <Dropdown.Portal>
              <Dropdown.Content className="key-action-menu" align="end" sideOffset={4} collisionPadding={8}>
                <Dropdown.RadioGroup value={String(pageSize)} onValueChange={value => {
                  const size = Number(value);
                  if (PAGE_SIZES.some(option => option === size)) { setPageSize(size); setPage(1); }
                }}>
                  {PAGE_SIZES.map(size => <Dropdown.RadioItem className="key-action-item key-page-option" value={String(size)} key={size}>
                    {size} items <Dropdown.ItemIndicator><Check aria-hidden="true" size={14}/></Dropdown.ItemIndicator>
                  </Dropdown.RadioItem>)}
                </Dropdown.RadioGroup>
              </Dropdown.Content>
            </Dropdown.Portal>
          </Dropdown.Root>
          {pageCount > 1 && <>
            <button type="button" className="icon-button key-action-trigger" aria-label="Previous page" disabled={currentPage === 1}
              onClick={() => setPage(currentPage - 1)}><ChevronLeft aria-hidden="true" size={16}/></button>
            <button type="button" className="icon-button key-action-trigger" aria-label="Next page" disabled={currentPage === pageCount}
              onClick={() => setPage(currentPage + 1)}><ChevronRight aria-hidden="true" size={16}/></button>
          </>}
        </nav></>}
    </section>

    <Dialog.Root open={!!action} onOpenChange={isOpen => { if (!isOpen && !writing.current) setAction(null); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay"/>
        <Dialog.Content className="dialog key-dialog" onCloseAutoFocus={event => {
          event.preventDefault();
          (restore.current?.isConnected ? restore.current : create.current)?.focus();
        }}>
          <div className="card-head"><Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close className="icon-button" aria-label="Close dialog" disabled={busy}><X size={18}/></Dialog.Close>
          </div>
          <Dialog.Description className="muted">{description}</Dialog.Description>
          {action?.mode === "reveal" ? <>
            <pre className="secret" key={action.value}>{action.value}</pre>
            <div className="key-dialog-actions">
              <Dialog.Close type="button" className="secondary">Done</Dialog.Close>
              <button type="button" className="primary" onClick={() => void copy(action.value,"Sample key copied.")}>Copy key</button>
            </div>
          </> : <form className="form" onSubmit={submit}>
            {action?.mode !== "delete" && <>
              <label>Key name<input required maxLength={80} value={name} onChange={e => setName(e.target.value)} placeholder="e.g. CI pipeline"/></label>
              {action?.mode === "create" && <label>Key type<select value={type} onChange={e => {
                const next = e.target.value === "Publishable" ? "Publishable" : "Secret";
                setType(next); if (next === "Publishable") setScope("items:read");
              }}><option>Secret</option><option>Publishable</option></select></label>}
              <label>Permission<select value={scope} onChange={e => setScope(e.target.value)}>{KEY_SCOPES.filter(s => type === "Secret" || s === "items:read").map(s => <option key={s}>{s}</option>)}</select></label>
            </>}
            <div className="key-dialog-actions">
              <Dialog.Close type="button" className="secondary" disabled={busy}>Cancel</Dialog.Close>
              <button type="submit" className={action?.mode === "delete" ? "primary key-danger" : "primary"}
                disabled={busy || (action?.mode !== "delete" && !name.trim())}>
                {busy ? "Saving…" : action?.mode === "delete" ? "Delete key" : action?.mode === "edit" ? "Save changes" : "Create key"}
              </button>
            </div>
          </form>}
          <NotificationSlot/>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </>;
}

function KeyActions({ keyRow, onAction }: { keyRow: Key;
  onAction: (action: Action, trigger: HTMLButtonElement | null) => void }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const selection = useRef(false);
  return <Dropdown.Root onOpenChange={open => { if (open) selection.current = false; }}>
    <Dropdown.Trigger ref={trigger} type="button" className="icon-button key-action-trigger"
      aria-label={`Actions for ${keyRow.name}`}><Ellipsis aria-hidden="true" size={16}/></Dropdown.Trigger>
    <Dropdown.Portal>
      <Dropdown.Content className="key-action-menu" align="end" sideOffset={6} collisionPadding={8}
        onCloseAutoFocus={event => { if (selection.current) event.preventDefault(); }}>
        <Dropdown.Item className="key-action-item" onSelect={() => {
          selection.current = true; onAction({ mode:"edit", key:keyRow }, trigger.current);
        }}><Pencil aria-hidden="true" size={15}/> Edit</Dropdown.Item>
        <Dropdown.Item className="key-action-item key-action-delete" onSelect={() => {
          selection.current = true; onAction({ mode:"delete", key:keyRow }, trigger.current);
        }}><Trash2 aria-hidden="true" size={15}/> Delete</Dropdown.Item>
      </Dropdown.Content>
    </Dropdown.Portal>
  </Dropdown.Root>;
}
