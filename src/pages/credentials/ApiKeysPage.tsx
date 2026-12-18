import "./api-key-inventory.css";
import { ActionFeedback, useToast } from "../../components/ui/ToastProvider";
import { ProductionAccessPanel, useProductionAccess } from "./ProductionAccessPanel";
import { canIssueProductionKey, selectProductionRequest, type ProductionRequest } from "./productionAccess";
import { ValidatedForm } from "../../components/forms/ValidatedForm";
import { getUserMessage } from "../../lib/errors";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Check,
  Copy,
  KeyRound,
  MoreVertical,
  Pencil,
  Plus,
  RotateCw,
  ScrollText,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { externalLinks } from "../../app/routes";
import type { PageId } from "../../app/routes";
import { PageHeader } from "../../components/ui/PageHeader";
import { useAuth } from "../../context/AuthContext";
import { ApiError, apiData } from "../../lib/api";
import { copyTextToClipboard } from "../../lib/clipboard";
import { generateIdempotencyKey } from "../../lib/idempotency";
import {
  readActiveEnvironmentId,
  readActiveProjectId,
  setActiveEnvironment,
  setActiveProject,
} from "../../lib/activeEnvironment";

interface Project {
  id: string;
  name: string;
  status: string;
  description?: string;
}

interface Environment {
  id: string;
  projectId: string;
  name: string;
  type: string;
  status: string;
  baseUrl: string;
}

interface ApiKey {
  id: string;
  projectId: string;
  environmentId: string;
  name: string;
  description?: string | null;
  prefix: string;
  scopes: string[];
  status: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
  lastUsedIp: string | null;
  lastUsedCountry: string | null;
  lastUsedDevice: string | null;
  requestCount: number;
  rotatedFromId: string | null;
  ipAllowlist: string[];
  createdAt: string;
}

interface ApiScope {
  name: string;
  description: string;
  category: string;
  apiKeyAssignable: boolean;
  deprecated: boolean;
  restricted: boolean;
}

interface IssuancePolicy {
  environmentId: string;
  environmentType: string;
  canIssue: boolean;
  reason: string | null;
  allowedScopes: string[];
  defaultExpiresIn: string;
}
type IssuanceState = { state: "checking" | "legacy" | "unavailable" } | { state: "ready"; policy: IssuancePolicy };
const descriptionLimit = 500;

function validLifetime(value: unknown): value is string {
  return typeof value === "string" && /^(?:P[1-9]\d{0,5}D|PT[1-9]\d{0,5}H)$/.test(value);
}

function displayLifetime(value: string) {
  const hours = Number(value.match(/\d+/)?.[0] ?? 0) * (value.endsWith("D") ? 24 : 1);
  const days = hours / 24;
  return hours % 24 === 0 ? `${days} ${days === 1 ? "day" : "days"}` : `${hours} ${hours === 1 ? "hour" : "hours"}`;
}

type KeyAction = "rotate" | "revoke";
const expirationChoices = [
  { label: "30 days", value: "PT720H" },
  { label: "90 days", value: "PT2160H" },
  { label: "365 days", value: "PT8760H" },
];

function formatDate(value: string | null) {
  if (!value) return "Never";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unknown" : date.toLocaleString();
}

function statusLabel(status: string) {
  if (status === "EXPIRING") return "Expiring";
  return status.charAt(0) + status.slice(1).toLowerCase();
}

function statusClass(status: string) {
  if (status === "ACTIVE") return "credential-status--active";
  if (status === "EXPIRING") return "credential-status--expiring";
  if (status === "COMPROMISED" || status === "REVOKED" || status === "EXPIRED") {
    return "credential-status--terminal";
  }
  return "credential-status--other";
}

export function ApiKeysPage({ onNavigate, productionEnabled = true }: { onNavigate: (page: PageId, apiKeyId?: string) => void; productionEnabled?: boolean }) {
  const { showToast } = useToast();
  const { isAuthenticated, hasPermission, organization, permissionsLoaded } = useAuth();
  const canRead = hasPermission("credential:read");
  const canCreate = hasPermission("credential:create");
  const canRotate = hasPermission("credential:rotate");
  const canRevoke = hasPermission("credential:revoke");
  const canUpdate = hasPermission("credential:update");
  const canReadUsage = hasPermission("usage:read");
  const [projects, setProjects] = useState<Project[]>([]);
  const [environments, setEnvironments] = useState<Environment[]>([]);
  const [scopes, setScopes] = useState<ApiScope[]>([]);
  const [loadedKeys, setKeys] = useState<ApiKey[]>([]);
  const [projectId, setProjectId] = useState("");
  const [environmentId, setEnvironmentId] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [customPermissions, setCustomPermissions] = useState(false);
  const [query, setQuery] = useState("");
  const [permissionFilter, setPermissionFilter] = useState("");
  const [inventoryResult, setInventoryResult] = useState<{ identity: string; ok: boolean }>();
  const [issuanceResult, setIssuanceResult] = useState<{ identity: string; value: IssuanceState }>();
  const [policyRefresh, setPolicyRefresh] = useState(0);
  const [liveIntent, setLiveIntent] = useState("");
  const requestInFlight = useRef(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const menuPortalRef = useRef<HTMLDivElement>(null);
  const [expiresIn, setExpiresIn] = useState("PT2160H");
  const [selectedScopes, setSelectedScopes] = useState<string[]>([]);
  const [createdScope, setCreatedScope] = useState("");
  const [selectedKey, setSelectedKey] = useState<ApiKey | null>(null);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [createIdempotencyKey, setCreateIdempotencyKey] = useState("");
  const [createRequestFingerprint, setCreateRequestFingerprint] = useState("");
  const [revealedKey, setRevealedKey] = useState("");
  const [revealedName, setRevealedName] = useState("");
  const [revealedBaseUrl, setRevealedBaseUrl] = useState("");
  const [pendingAction, setPendingAction] = useState<KeyAction | null>(null);
  const [workingKeyId, setWorkingKeyId] = useState("");
  const [copied, setCopied] = useState(false);
  const [openMenuKeyId, setOpenMenuKeyId] = useState("");
  const [copiedReferenceId, setCopiedReferenceId] = useState("");
  const [menuPosition, setMenuPosition] = useState({ top: 0, right: 0 });
  const [renameTarget, setRenameTarget] = useState<ApiKey | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renameDescription, setRenameDescription] = useState("");
  const [editScope, setEditScope] = useState("");
  const [renaming, setRenaming] = useState(false);

  const activeEnvironmentIds = useMemo(
    () => new Set(environments.filter((environment) => environment.status === "ACTIVE").map((environment) => environment.id)),
    [environments],
  );
  const projectEnvironments = useMemo(
    () => environments.filter((environment) => environment.projectId === projectId),
    [environments, projectId],
  );
  const selectedEnvironment = projectEnvironments.find((environment) => environment.id === environmentId);
  const selectedProject = projects.find((project) => project.id === projectId);
  const isProduction = selectedEnvironment?.type === "PRODUCTION";
  const canRequestProduction = hasPermission("production_access:request");
  const canViewProduction = productionEnabled && isAuthenticated && permissionsLoaded && (canRequestProduction || hasPermission("production_access:review"));
  const access = useProductionAccess(projectId, environmentId, organization?.id ?? "", isProduction && canViewProduction);
  const assignableScopes = scopes.filter((scope) => scope.apiKeyAssignable && !scope.deprecated && !scope.restricted);
  const grantedNames = access.request?.requestedScopes?.split(",").map((scope) => scope.trim()) ?? [];
  const scopeIdentity = JSON.stringify([organization?.id, projectId, environmentId]);
  const keyListPath = projectId && environmentId
    ? `/api/v1/projects/${encodeURIComponent(projectId)}/environments/${encodeURIComponent(environmentId)}/api-keys`
    : "";
  const policyIdentity = JSON.stringify([scopeIdentity, policyRefresh]);
  const issuance: IssuanceState = issuanceResult?.identity === policyIdentity ? issuanceResult.value : { state: "checking" };
  const simplePolicy = issuance.state === "ready" ? issuance.policy : undefined;
  const legacy = issuance.state === "legacy";
  const canEditDetails = Boolean(simplePolicy);
  const keyScopes = simplePolicy
    ? assignableScopes.filter((scope) => simplePolicy.allowedScopes.includes(scope.name))
    : isProduction ? assignableScopes.filter((scope) => grantedNames.includes(scope.name)) : assignableScopes;
  const readScopes = keyScopes.filter((scope) => /(?:[:.])read$/.test(scope.name)).map((scope) => scope.name);
  const hasLiveIntent = !isProduction || liveIntent === scopeIdentity;
  const canStartCreation = canCreate && !loading && selectedProject?.status === "ACTIVE"
    && selectedEnvironment?.status === "ACTIVE" && keyScopes.length > 0 && hasLiveIntent
    && (isProduction ? productionEnabled : selectedEnvironment?.type === "SANDBOX" || selectedEnvironment?.type === "STAGING")
    && (simplePolicy ? simplePolicy.canIssue : legacy && (!isProduction || access.canIssue));
  const openCreate = () => {
    if (!canStartCreation) return;
    setError("");
    setNotice("");
    setCreatedScope(scopeIdentity);
    setSelectedScopes([]);
    setCustomPermissions(false);
    setName("");
    setDescription("");
    setExpiresIn(simplePolicy?.defaultExpiresIn ?? "PT2160H");
    setCreateIdempotencyKey("");
    setCreateRequestFingerprint("");
    setCreateDialogOpen(true);
  };
  const keys = inventoryResult?.identity === scopeIdentity && inventoryResult.ok
    ? loadedKeys.filter((key) => key.projectId === projectId && key.environmentId === environmentId && Array.isArray(key.scopes)) : [];
  const permissionOptions = [...new Set(keys.flatMap((key) => key.scopes))].sort();
  const filteredKeys = keys.filter((key) => (!permissionFilter || key.scopes.includes(permissionFilter))
    && (!query.trim() || [key.name, key.prefix, key.description, ...key.scopes].some((value) =>
      value?.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))));

  useEffect(() => {
    if (!isAuthenticated || !permissionsLoaded || (!canRead && !canCreate && !canUpdate) || !selectedEnvironment || !keyListPath) return;
    const controller = new AbortController();
    void apiData<IssuancePolicy>(`${keyListPath}/issuance`, { signal: controller.signal }).then((policy) => {
      if (!policy || policy.environmentId !== selectedEnvironment.id || policy.environmentType !== selectedEnvironment.type
        || typeof policy.canIssue !== "boolean" || !Array.isArray(policy.allowedScopes)
        || policy.allowedScopes.some((scope) => typeof scope !== "string")
        || !validLifetime(policy.defaultExpiresIn)) throw new Error("Invalid key issuance policy");
      if (!controller.signal.aborted) setIssuanceResult({ identity: policyIdentity, value: { state: "ready", policy } });
    }).catch((cause: unknown) => {
      if (controller.signal.aborted) return;
      setIssuanceResult({ identity: policyIdentity, value: { state: cause instanceof ApiError && cause.status === 404 ? "legacy" : "unavailable" } });
    });
    return () => controller.abort();
  }, [isAuthenticated, permissionsLoaded, canRead, canCreate, canUpdate, selectedEnvironment, keyListPath, policyIdentity]);

  useEffect(() => {
    setQuery("");
    setPermissionFilter("");
    setError("");
    setNotice("");
    setOpenMenuKeyId("");
    setPendingAction(null);
    setSelectedKey(null);
    setRenameTarget(null);
    setRevealedKey("");
    setRevealedName("");
    setRevealedBaseUrl("");
    setCopied(false);
  }, [scopeIdentity]);

  useEffect(() => {
    let current = true;
    if (!isAuthenticated || (!canRead && !canCreate && !canViewProduction)) {
      setProjects([]);
      setEnvironments([]);
      setScopes([]);
      setKeys([]);
      setProjectId("");
      setEnvironmentId("");
      return () => { current = false; };
    }

    setLoading(true);
    setError("");
    Promise.all([
      apiData<{ items: Project[] }>("/api/v1/projects?page=0&size=100"),
      apiData<ApiScope[]>("/api/v1/scopes"),
    ])
      .then(async ([projectPayload, scopePayload]) => {
        const nextProjects = projectPayload.items;
        const nextScopes = scopePayload;
        const environmentPayloads = await Promise.all(nextProjects.map((project) =>
          apiData<Environment[]>(
            `/api/v1/projects/${encodeURIComponent(project.id)}/environments`,
          )));
        const nextEnvironments = environmentPayloads.flat();
        if (!current) return;
        setProjects(nextProjects);
        setEnvironments(nextEnvironments);
        setScopes(nextScopes);
        const activeProjectId = readActiveProjectId();
        setProjectId((selected) => nextProjects.some((project) => project.id === activeProjectId)
          ? activeProjectId
          : nextProjects.some((project) => project.id === selected) ? selected : nextProjects[0]?.id ?? "");
      })
      .catch((requestError: unknown) => {
        if (current) setError(getUserMessage(requestError, "Could not load projects and credential scopes."));
      })
      .finally(() => {
        if (current) setLoading(false);
      });

    return () => { current = false; };
  }, [isAuthenticated, canRead, canCreate, canViewProduction, organization?.id]);

  useEffect(() => {
    if (!projectEnvironments.some((environment) => environment.id === environmentId)) {
      const savedEnvironmentId = readActiveEnvironmentId(projectId);
      const selected = projectEnvironments.find((environment) => environment.id === savedEnvironmentId)
        ?? projectEnvironments.find((environment) => environment.type === "SANDBOX" && environment.status === "ACTIVE")
        ?? projectEnvironments.find((environment) => environment.type !== "PRODUCTION" && environment.status === "ACTIVE")
        ?? projectEnvironments.find((environment) => environment.type !== "PRODUCTION");
      setEnvironmentId(selected?.id ?? "");
      const project = projects.find((item) => item.id === projectId);
      if (project && selected) setActiveEnvironment(project, selected);
    }
  }, [projectId, environments, environmentId, projects]);

  useEffect(() => {
    function syncEnvironmentSelection() {
      const nextProjectId = readActiveProjectId();
      if (projects.some((project) => project.id === nextProjectId)) {
        setProjectId(nextProjectId);
        const nextEnvironmentId = readActiveEnvironmentId(nextProjectId);
        setEnvironmentId(environments.some((environment) => environment.projectId === nextProjectId && environment.id === nextEnvironmentId)
          ? nextEnvironmentId : "");
      }
    }
    window.addEventListener("pesaguard:active-context-changed", syncEnvironmentSelection);
    return () => window.removeEventListener("pesaguard:active-context-changed", syncEnvironmentSelection);
  }, [projects, environments]);

  function selectProject(projectId: string) {
    const project = projects.find((item) => item.id === projectId);
    if (!project) return;
    setProjectId(project.id);
    setLiveIntent("");
    setEnvironmentId("");
    setActiveProject(project);
  }

  function selectEnvironment(environmentId: string) {
    const project = projects.find((item) => item.id === projectId);
    const environment = projectEnvironments.find((item) => item.id === environmentId);
    if (!project || !environment) return;
    setEnvironmentId(environment.id);
    setLiveIntent(environment.type === "PRODUCTION" ? JSON.stringify([organization?.id, project.id, environment.id]) : "");
    setActiveEnvironment(project, environment);
  }

  useEffect(() => {
    let current = true;
    if (!isAuthenticated || !canRead || !projectId || !environmentId) {
      setKeys([]);
      return () => { current = false; };
    }
    setLoading(true);
    apiData<ApiKey[]>(
      `/api/v1/projects/${encodeURIComponent(projectId)}/environments/${encodeURIComponent(environmentId)}/api-keys`,
    )
      .then((payload) => {
        if (!Array.isArray(payload)) throw new Error("Invalid key inventory");
        if (current) {
          setKeys(payload);
          setInventoryResult({ identity: scopeIdentity, ok: true });
        }
      })
      .catch((requestError: unknown) => {
        if (current) {
          setInventoryResult({ identity: scopeIdentity, ok: false });
          setError(getUserMessage(requestError, "Could not load API keys."));
        }
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => { current = false; };
  }, [canRead, environmentId, isAuthenticated, projectId, scopeIdentity]);

  useEffect(() => {
    if (createDialogOpen && createdScope !== scopeIdentity) {
      setSelectedScopes([]);
      setCreateDialogOpen(false);
    }
  }, [createDialogOpen, createdScope, scopeIdentity]);

  const dialogOpen = createDialogOpen || Boolean(revealedKey || pendingAction || renameTarget);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialogOpen && dialog && !dialog.open) dialog.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  }, [dialogOpen]);

  useEffect(() => {
    if (!openMenuKeyId) return;
    const closeMenu = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest("[data-key-action-menu]")) setOpenMenuKeyId("");
    };
    const positionMenu = () => {
      const anchor = menuTriggerRef.current;
      if (!anchor?.isConnected || !anchor.getClientRects().length) { setOpenMenuKeyId(""); return; }
      const rect = anchor.getBoundingClientRect();
      const height = menuPortalRef.current?.offsetHeight ?? 125;
      if (rect.bottom < 0 || rect.top > window.innerHeight) { setOpenMenuKeyId(""); return; }
      const top = rect.bottom + height + 8 <= window.innerHeight ? rect.bottom + 5 : Math.max(8, rect.top - height - 5);
      setMenuPosition({ top, right: Math.max(8, window.innerWidth - rect.right) });
    };
    positionMenu();
    menuPortalRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({ preventScroll: true });
    document.addEventListener("pointerdown", closeMenu);
    window.addEventListener("scroll", positionMenu, true);
    window.addEventListener("resize", positionMenu);
    return () => {
      document.removeEventListener("pointerdown", closeMenu);
      window.removeEventListener("scroll", positionMenu, true);
      window.removeEventListener("resize", positionMenu);
    };
  }, [openMenuKeyId]);

  function keyBasePath(key: ApiKey) {
    return `/api/v1/projects/${encodeURIComponent(key.projectId)}/environments/${encodeURIComponent(key.environmentId)}/api-keys`;
  }

  async function createKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || requestInFlight.current || !canStartCreation || createdScope !== scopeIdentity) return;
    if (isProduction && legacy && !canIssueProductionKey(access.request)) {
      setError("This environment does not have confirmed active production access. Refresh your access status.");
      return;
    }
    if (!projectId || !environmentId || !name.trim()) {
      setError("Choose a project and environment, and enter a key name.");
      return;
    }
    if (!activeEnvironmentIds.has(environmentId)) {
      setError("API keys can only be issued for an active environment.");
      return;
    }
    if (selectedScopes.length === 0 || selectedScopes.some((name) => !keyScopes.some((scope) => scope.name === name))) {
      setError("Select at least one API scope for this key.");
      return;
    }
    requestInFlight.current = true;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      if (isProduction && legacy) {
        // Reconfirm the exact grant before issuing; the key endpoint still enforces its own policy.
        const requests = await apiData<ProductionRequest[]>("/api/v1/production-access/requests");
        if (!Array.isArray(requests)) throw new Error("Production access could not be checked.");
        const currentRequest = selectProductionRequest(requests, projectId, environmentId);
        const currentScopes = currentRequest?.requestedScopes?.split(",").map((scope) => scope.trim()) ?? [];
        if (!canIssueProductionKey(currentRequest) || selectedScopes.some((scope) => !currentScopes.includes(scope))) {
          setError("Production access or its scopes have changed. Check the refreshed status before creating a key.");
          setCreateDialogOpen(false);
          access.refresh();
          return;
        }
      }
      const body = {
        name: name.trim(),
        scopes: [...selectedScopes].sort(),
        expiresIn: simplePolicy?.defaultExpiresIn ?? expiresIn,
        ...(simplePolicy ? { expectedEnvironmentType: simplePolicy.environmentType } : {}),
        ...(simplePolicy && description.trim() ? { description: description.trim() } : {}),
      };
      const fingerprint = JSON.stringify([projectId, environmentId, body]);
      const idempotencyKey = createRequestFingerprint === fingerprint && createIdempotencyKey
        ? createIdempotencyKey
        : generateIdempotencyKey();
      setCreateRequestFingerprint(fingerprint);
      setCreateIdempotencyKey(idempotencyKey);
      const created = await apiData<{
        id: string; name: string; key: string; prefix: string; scopes: string[]; expiresAt: string; baseUrl: string;
      }>(
        `${keyListPath}`,
        {
          method: "POST",
          headers: { "Idempotency-Key": idempotencyKey },
          body: JSON.stringify(body),
          requestPolicy: { timeoutMs: 30000, retryCount: 0 },
        },
      );
      const baseUrl = created.baseUrl?.trim() || selectedEnvironment?.baseUrl?.trim() || "";
      if (!created.key || typeof created.key !== "string") throw new Error("The server did not return the one-time secret.");
      setRevealedKey(created.key);
      setRevealedName(created.name);
      setRevealedBaseUrl(baseUrl);
      setName("");
      setDescription("");
      setCreateIdempotencyKey("");
      setCreateRequestFingerprint("");
      setCreateDialogOpen(false);
      setNotice("API key created. Copy the secret now; it will not be shown again.");
      try {
        await loadKeys();
      } catch (refreshError) {
        const refreshMessage = getUserMessage(refreshError, "The key list could not be refreshed.");
        setError(`The API key was created, but its list could not be refreshed. ${refreshMessage}`);
      }
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.code === "API_KEY_ENVIRONMENT_CHANGED") {
        setLiveIntent("");
        setCreateDialogOpen(false);
        setPolicyRefresh((current) => current + 1);
        setError("The environment changed while this form was open. Reload the workspace and confirm the environment before creating a key.");
        return;
      }
      const message = getUserMessage(requestError, "Could not create the API key.");
      setError(requestError instanceof ApiError && requestError.supportReference
        ? `${message} (Reference: ${requestError.supportReference})`
        : message);
    } finally {
      requestInFlight.current = false;
      setSaving(false);
    }
  }

  async function loadKeys() {
    if (!keyListPath || !canRead) return;
    const nextKeys = await apiData<ApiKey[]>(keyListPath);
    if (!Array.isArray(nextKeys)) throw new Error("Invalid key inventory");
    setKeys(nextKeys);
    setInventoryResult({ identity: scopeIdentity, ok: true });
  }

  function beginAction(key: ApiKey, action: KeyAction) {
    setSelectedKey(key);
    setPendingAction(action);
    setError("");
  }

  async function confirmAction() {
    if (!selectedKey || !pendingAction || workingKeyId || requestInFlight.current
        || selectedKey.projectId !== projectId || selectedKey.environmentId !== environmentId
        || (pendingAction === "rotate" ? !canRotate : !canRevoke)) return;
    requestInFlight.current = true;
    const key = selectedKey;
    const action = pendingAction;
    setWorkingKeyId(key.id);
    setError("");
    setNotice("");
    try {
      if (action === "rotate") {
        const created = await apiData<{
          id: string; name: string; key: string; prefix: string; scopes: string[]; expiresAt: string; baseUrl: string;
        }>(`${keyBasePath(key)}/${encodeURIComponent(key.id)}/rotate`, { method: "POST" });
        const environment = environments.find((item) => item.id === key.environmentId);
        const baseUrl = created.baseUrl?.trim() || environment?.baseUrl?.trim() || "";
        if (!created.key || typeof created.key !== "string") throw new Error("The server did not return the replacement key.");
        setRevealedKey(created.key);
        setRevealedName(created.name);
        setRevealedBaseUrl(baseUrl);
        setNotice("Key rotated. The old secret has been revoked; copy the replacement now.");
      } else {
        await apiData<void>(`${keyBasePath(key)}/${encodeURIComponent(key.id)}`, { method: "DELETE" });
        setNotice(`${key.name} was revoked. Its audit history is retained.`);
      }
      setPendingAction(null);
      setSelectedKey(null);
      await loadKeys();
    } catch (requestError) {
      setError(getUserMessage(requestError, `Could not ${action} the API key.`));
    } finally {
      requestInFlight.current = false;
      setWorkingKeyId("");
    }
  }

  async function copySecret() {
    try {
      await copyTextToClipboard(revealedKey);
      showToast({ kind: "success", title: "API key copied" });
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Clipboard access is unavailable. Select and copy the displayed key manually.");
    }
  }

  async function copyBaseUrl(baseUrl: string) {
    try {
      await copyTextToClipboard(baseUrl);
      showToast({ kind: "success", title: "Base URL copied" });
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Clipboard access is unavailable. Select and copy the Base URL manually.");
    }
  }

  async function copyKeyReference(key: ApiKey) {
    try {
      await copyTextToClipboard(key.prefix);
      showToast({ kind: "success", title: "Key reference copied" });
      setCopiedReferenceId(key.id);
      window.setTimeout(() => setCopiedReferenceId((current) => current === key.id ? "" : current), 1800);
    } catch {
      setError("Clipboard access is unavailable. Select and copy the visible key reference manually.");
    }
  }

  async function renameKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!renameTarget || renameValue.trim().length < 2 || !canUpdate || renaming || requestInFlight.current
        || editScope !== scopeIdentity || renameTarget.projectId !== projectId || renameTarget.environmentId !== environmentId) return;
    requestInFlight.current = true;
    setRenaming(true);
    setError("");
    try {
      const renamed = await apiData<ApiKey>(
        `${keyBasePath(renameTarget)}/${encodeURIComponent(renameTarget.id)}/${canEditDetails ? "details" : "name"}`,
        { method: canEditDetails ? "PATCH" : "PUT", body: JSON.stringify({ name: renameValue.trim(),
          ...(canEditDetails ? { description: renameDescription.trim() || null } : {}) }) },
      );
      if (renamed.id !== renameTarget.id || renamed.projectId !== projectId || renamed.environmentId !== environmentId) {
        throw new Error("Could not confirm the key update.");
      }
      setKeys((current) => current.map((key) => key.id === renamed.id ? renamed : key));
      setNotice(canEditDetails ? "API key details saved." : `API key renamed to ${renamed.name}.`);
      setRenameTarget(null);
      setRenameValue("");
    } catch (requestError) {
      setError(getUserMessage(requestError, "Could not rename the API key."));
    } finally {
      requestInFlight.current = false;
      setRenaming(false);
    }
  }

  function closeReveal() {
    setRevealedKey("");
    setRevealedName("");
    setRevealedBaseUrl("");
    setCopied(false);
  }

  function renderKeyActions(key: ApiKey, surface: "table" | "card") {
    const menuId = `${surface}:${key.id}`;
    const terminal = key.status === "REVOKED"
      || key.status === "EXPIRED"
      || key.status === "COMPROMISED";
    const disabled = terminal || workingKeyId === key.id;
    return (
      <div className="credential-row-actions" aria-label={`Actions for ${key.name}`}>
        <span className="credential-copy-action">
          <button className="credential-icon-action" type="button" onClick={() => void copyKeyReference(key)} aria-label={`Copy visible key reference for ${key.name}`} title="Copy key reference"><Copy size={15} /></button>
          {copiedReferenceId === key.id && <span className="credential-copy-feedback" aria-hidden="true">Copied!</span>}
        </span>
        {canReadUsage && canRead && <>
          <button className="credential-icon-action" type="button" onClick={() => onNavigate("usage", key.id)} aria-label={`View usage for ${key.name}`} title="Usage"><Activity size={15} /></button>
          <button className="credential-icon-action" type="button" onClick={() => onNavigate("logs", key.id)} aria-label={`View logs for ${key.name}`} title="Logs"><ScrollText size={15} /></button>
        </>}
        <div className="credential-key-menu-wrap" data-key-action-menu>
          <button className="credential-icon-action" type="button" aria-label={`More actions for ${key.name}`}
            aria-haspopup="menu" aria-expanded={openMenuKeyId === menuId}
            onClick={(event) => {
              if (openMenuKeyId === menuId) {
                setOpenMenuKeyId("");
                return;
              }
              menuTriggerRef.current = event.currentTarget;
              const rect = event.currentTarget.getBoundingClientRect();
              const estimatedMenuHeight = 125;
              const top = rect.bottom + estimatedMenuHeight > window.innerHeight
                ? Math.max(8, rect.top - estimatedMenuHeight - 5)
                : rect.bottom + 5;
              setMenuPosition({ top, right: Math.max(8, window.innerWidth - rect.right) });
              setOpenMenuKeyId(menuId);
            }}>
            <MoreVertical size={17} />
          </button>
          {openMenuKeyId === menuId && createPortal(<div className="credential-key-menu" data-key-action-menu role="menu" aria-label={`Actions for ${key.name}`} style={menuPosition} ref={menuPortalRef}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                menuTriggerRef.current?.focus({ preventScroll: true });
                setOpenMenuKeyId("");
              } else if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
                const choices = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
                if (!choices.length) return;
                event.preventDefault();
                const current = choices.indexOf(document.activeElement as HTMLButtonElement);
                const index = event.key === "Home" ? 0 : event.key === "End" ? choices.length - 1
                  : (current + (event.key === "ArrowDown" ? 1 : -1) + choices.length) % choices.length;
                choices[index]?.focus();
              }
            }}>
            {canUpdate && (legacy || canEditDetails) && <button type="button" role="menuitem" onClick={() => {
              setRenameTarget(key);
              setRenameValue(key.name);
              setRenameDescription(key.description || "");
              setEditScope(scopeIdentity);
              setOpenMenuKeyId("");
            }}><Pencil size={14} />{canEditDetails ? "Edit details" : "Rename"}</button>}
            {canRotate && <button type="button" role="menuitem" disabled={disabled} onClick={() => {
              setOpenMenuKeyId("");
              beginAction(key, "rotate");
            }}><RotateCw size={14} />Rotate key</button>}
            {canRevoke && <button className="credential-key-menu__danger" type="button" role="menuitem" disabled={disabled} onClick={() => {
              setOpenMenuKeyId("");
              beginAction(key, "revoke");
            }}><Trash2 size={14} />Revoke key</button>}
            {!canUpdate && !canRotate && !canRevoke && <span>No management actions available</span>}
          </div>, document.body)}
        </div>
      </div>
    );
  }

  const environmentBadge = isProduction ? "Live" : selectedEnvironment ? (selectedEnvironment.type === "SANDBOX" ? "Test" : selectedEnvironment.type === "STAGING" ? "Staging" : "Non-production") : "No environment";
  const policyReason = simplePolicy?.reason ? ({
    PROJECT_INACTIVE: "This project is not active.",
    ENVIRONMENT_INACTIVE: "This environment is not active.",
    ISSUANCE_NOT_PERMITTED: "Your workspace permissions don’t allow creating keys here.",
    NO_ACTIVE_PRODUCTION_GRANT: "An active Production grant is required before you can add a Live key.",
    NO_ASSIGNABLE_SCOPES: "No approved permissions are available for this environment.",
  } as Record<string, string>)[simplePolicy.reason] ?? "The server has not authorized key creation for this environment." : "";
  const inventoryMessage = !selectedEnvironment ? "Choose an environment to view its keys."
    : inventoryResult?.identity !== scopeIdentity ? "Loading keys…"
    : !inventoryResult.ok ? "Key inventory is unavailable. Refresh to try again."
    : keys.length === 0 ? "No API keys in this environment yet."
    : "No keys match the current filters.";
  const canDismissDialog = !saving && !renaming && !workingKeyId;
  function dismissDialog() {
    if (!canDismissDialog) return;
    setCreateDialogOpen(false);
    setPendingAction(null);
    setSelectedKey(null);
    setRenameTarget(null);
    closeReveal();
    setError("");
  }

  if (!isAuthenticated) return <><PageHeader eyebrow="CREDENTIALS" title="API keys" description="Sign in to load and manage real API credentials." /><section className="panel backend-capability-state"><span className="backend-capability-icon"><KeyRound size={18} /></span><h2>Authentication required</h2><p>API key data is private. Sign in to view keys returned by the system; no example credentials are displayed.</p></section></>;

  return (
    <>
      <PageHeader
        eyebrow="BUILD"
        title="API Keys"
        description="Manage credentials for your selected project and environment."
        action={<div className="credential-header-actions">
          {canCreate && (!isProduction || !legacy) && <button
            disabled={!canStartCreation}
            className="button button--primary"
            type="button"
            aria-haspopup="dialog"
            aria-expanded={createDialogOpen}
            onClick={openCreate}
          ><Plus size={15} aria-hidden="true" />{legacy ? "Create API key" : isProduction ? "Add Live API key" : "Add API key"}</button>}
          <a className="button button--secondary api-keys-guide" href={`${externalLinks.docs}/security/`} target="_blank" rel="noreferrer">Key security guide <ArrowUpRight size={14} aria-hidden="true" /></a>
        </div>}
      />

      <div className="credential-page api-keys-inventory">
      <ActionFeedback kind={error ? "error" : "success"} message={error || notice} />

      <div className="credential-environment-flow">
        <div className="api-keys-context">
          <strong className={`api-keys-env-badge${isProduction ? " api-keys-env-badge--live" : ""}`}>{environmentBadge}</strong>
          <span>{selectedProject?.name || "Choose a project"}{selectedEnvironment?.name ? ` · ${selectedEnvironment.name}` : ""}</span>
          {simplePolicy && simplePolicy.canIssue && <small>New keys expire in {displayLifetime(simplePolicy.defaultExpiresIn)} by policy.</small>}
          {isProduction && !hasLiveIntent && <button type="button" className="button button--secondary"
            onClick={() => setLiveIntent(scopeIdentity)}>Use Live for key creation</button>}
        </div>
        {selectedEnvironment && canCreate && issuance.state === "unavailable" &&
          <div className="api-keys-policy-note" role="status"><span>Key creation policy is unavailable. No key can be issued until it is confirmed.</span>
            <button type="button" className="button button--secondary" onClick={() => setPolicyRefresh((current) => current + 1)}>Retry policy check</button></div>}
        {canCreate && simplePolicy && !simplePolicy.canIssue && policyReason && <p className="api-keys-policy-note" role="status">{policyReason}</p>}
        {projects.length > 0 && <div className="credential-selectors">
                <label><span>Project</span><select className="field-control" value={projectId} onChange={(event) => selectProject(event.target.value)} disabled={saving || loading || projects.length === 0}>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>
                <label><span>Environment</span><select className="field-control" value={environmentId} onChange={(event) => selectEnvironment(event.target.value)} disabled={saving || loading || projectEnvironments.length === 0}>{!environmentId && <option value="">Choose environment</option>}{projectEnvironments.map((environment) => <option key={environment.id} value={environment.id}>{environment.name} · {environment.type}</option>)}</select></label>
              </div>}
      {selectedProject && projectEnvironments.length > 0 && <div className="production-access-actions" aria-label="API key environment">
        {["SANDBOX", "PRODUCTION"].map((type) => {
          const matching = projectEnvironments.filter((item) => item.type === type);
          if (!matching.length) return null;
          return <button key={type} type="button" className={`button button--${selectedEnvironment?.type === type ? "primary" : "secondary"}`}
            aria-pressed={selectedEnvironment?.type === type} disabled={saving} onClick={() => {
              if (selectedEnvironment?.type === type) {
                if (type === "PRODUCTION") setLiveIntent(scopeIdentity);
                return;
              }
              selectEnvironment((matching.find((item) => item.status === "ACTIVE") ?? matching[0]).id);
            }}>{type === "PRODUCTION" ? "Production" : "Sandbox"}</button>;
        })}
      </div>}
      {selectedProject && !projectEnvironments.some((item) => item.type === "PRODUCTION") && productionEnabled && canViewProduction && !loading &&
        <div className="production-access-actions"><p className="field-help">No Production environment is configured for this project.</p><button type="button" className="button button--secondary" onClick={() => onNavigate("environments")}>Manage environments</button></div>}
      {isProduction && !productionEnabled && <section className="panel production-access-panel"><h2>Production access is temporarily unavailable</h2><p>Production key creation is paused. You can still use Sandbox.</p></section>}
      {isProduction && productionEnabled && selectedProject && selectedEnvironment && <ProductionAccessPanel key={scopeIdentity}
        access={{ ...access, refresh: () => { access.refresh(); setPolicyRefresh((current) => current + 1); },
          record: (item) => { access.record(item); setPolicyRefresh((current) => current + 1); } }} project={selectedProject} environment={selectedEnvironment} organizationName={organization?.name ?? ""}
        scopes={assignableScopes} canRequest={canRequestProduction} canView={canViewProduction}
        onCreate={legacy && canStartCreation ? openCreate : undefined}
        onGoLive={() => onNavigate("go-live")} showReadiness={hasPermission("production:view")}
      />}
      {isProduction && ((simplePolicy?.canIssue === true) || (legacy && access.canIssue)) && canCreate && keyScopes.length === 0 && <p className="field-help">No assignable API scopes match this grant. Ask Developer Support to review the approved scope list.</p>}
      </div>
      {canRead ? <section className="panel api-keys-sheet" aria-label="API key inventory">
        <div className="api-keys-toolbar">
          <h2>Keys <span>{inventoryResult?.identity === scopeIdentity && inventoryResult.ok ? keys.length : ""}</span></h2>
          <div className="api-keys-filters">
            <label className="api-keys-search"><Search size={15} aria-hidden="true" />
              <span className="visually-hidden">Search keys</span>
              <input className="field-control" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search keys…" type="search" />
            </label>
            <label><span className="visually-hidden">Filter by permission</span>
              <select className="field-control" value={permissionFilter} onChange={(event) => setPermissionFilter(event.target.value)}>
                <option value="">All permissions</option>
                {permissionOptions.map((permission) => <option value={permission} key={permission}>{permission}</option>)}
              </select>
            </label>
          </div>
        </div>
        <div className="table-scroll api-keys-desktop-inventory">
          <table className="data-table api-keys-table">
            <thead><tr><th>Name</th><th>Permissions</th><th>Last used</th><th>Created</th><th><span className="visually-hidden">Actions</span></th></tr></thead>
            <tbody>
              {filteredKeys.map((key) => <tr key={key.id}>
                <td><div className="api-keys-identity"><strong>{key.name}</strong>
                  <span className={`credential-status ${statusClass(key.status)}`}><i />{statusLabel(key.status)}</span></div>
                  <code className="masked-key">{key.prefix}••••••••</code>
                  {key.description && <small>{key.description}</small>}
                </td>
                <td><div className="api-keys-scope-tags">
                  {key.scopes.map((scope) => <span key={scope}>{scope}</span>)}
                  {!key.scopes.length && <small>No scopes reported</small>}
                </div></td>
                <td>{key.lastUsedAt ? formatDate(key.lastUsedAt) : "Never"}</td>
                <td>{key.createdAt ? formatDate(key.createdAt) : "Unknown"}</td>
                <td>{renderKeyActions(key, "table")}</td>
              </tr>)}
              {filteredKeys.length === 0 && <tr><td colSpan={5} className="credential-empty-row">{inventoryMessage}</td></tr>}
            </tbody>
          </table>
        </div>
        <ul className="api-keys-mobile-inventory" aria-label="Keys">
          {filteredKeys.map((key) => <li className="api-keys-card" key={key.id}>
            <div className="api-keys-identity"><strong>{key.name}</strong>
              <span className={`credential-status ${statusClass(key.status)}`}><i />{statusLabel(key.status)}</span></div>
            <code className="masked-key">{key.prefix}••••••••</code>
            {key.description && <p>{key.description}</p>}
            <dl>
              <div><dt>Permissions</dt><dd>{key.scopes.join(", ") || "No scopes reported"}</dd></div>
              <div><dt>Last used</dt><dd>{key.lastUsedAt ? formatDate(key.lastUsedAt) : "Never"}</dd></div>
              <div><dt>Created</dt><dd>{key.createdAt ? formatDate(key.createdAt) : "Unknown"}</dd></div>
            </dl>
            {renderKeyActions(key, "card")}
          </li>)}
          {filteredKeys.length === 0 && <li className="credential-empty-row">{inventoryMessage}</li>}
        </ul>
        <p className="api-keys-footer" aria-live="polite">{inventoryResult?.identity === scopeIdentity && inventoryResult.ok ? `${filteredKeys.length} of ${keys.length} shown · ` : ""}Only key references are listed.</p>
      </section> : <section className="panel backend-capability-state"><h2>Key inventory access is not granted</h2><p>You can issue credentials in the permitted project scope, but cannot view existing key metadata.</p></section>}
      </div>

      {dialogOpen && (
        <dialog className="api-keys-native-dialog" aria-label={createDialogOpen ? (legacy ? isProduction ? "Create production key" : "Create API key" : isProduction ? "Add Live API key" : "Add API key") : revealedKey ? "Copy your new API key" : pendingAction ? "Confirm key action" : canEditDetails ? "Edit API key" : "Rename API key"}
          ref={dialogRef} onCancel={(event) => { event.preventDefault(); dismissDialog(); }}>
          {createDialogOpen && canCreate && createdScope === scopeIdentity ? (
            <section className="credential-modal credential-create-modal credential-create panel">
              <div className="panel-heading">
                <div className="credential-create-heading">
                  <span className="credential-modal-icon"><KeyRound size={18} /></span>
                  <div><span className="section-eyebrow">ONE-TIME SECRET</span><h2 id="credential-create-title">{legacy ? isProduction ? "Create production key" : "Create API key" : isProduction ? "Add Live API key" : "Add API key"}</h2><p>{selectedProject?.name} · {selectedEnvironment?.name}. Select only the access this key needs.</p></div>
                </div>
                <button className="credential-modal-close" type="button" aria-label="Close create API key dialog" disabled={saving} onClick={() => { setCreateDialogOpen(false); setError(""); }}><X size={18} /></button>
              </div>
              <ValidatedForm onSubmit={(event) => void createKey(event)}>
                <div className="credential-create-fields">
                  <div>
                    <label className="field-label" htmlFor="credential-name">Key name</label>
                    <input id="credential-name" className="field-control" value={name} onChange={(event) => setName(event.target.value)} autoFocus minLength={2} maxLength={120} placeholder="e.g. Payments system" required />
                  </div>
                  {legacy ? <div>
                    <label className="field-label" htmlFor="credential-expiration">Expiration</label>
                    <select id="credential-expiration" className="field-control" value={expiresIn} onChange={(event) => setExpiresIn(event.target.value)}>
                      {expirationChoices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
                    </select>
                  </div> : <div>
                    <label className="field-label" htmlFor="credential-description">Description <small>(optional)</small></label>
                    <textarea id="credential-description" className="field-control" value={description} rows={2}
                      maxLength={descriptionLimit} onChange={(event) => setDescription(event.target.value)} placeholder="What uses this key?" />
                  </div>}
                </div>
                <fieldset className="credential-scope-fieldset">
                  <legend>{legacy ? "Allowed API scopes" : "Permissions"}</legend>
                  {legacy ? <p className="field-help">Only the selected scopes will be attached to this credential.</p> :
                    <div className="api-key-permission-choices">
                      {readScopes.length > 0 && <button className="button button--secondary" type="button"
                        aria-pressed={!customPermissions && selectedScopes.length > 0}
                        onClick={() => { setSelectedScopes(readScopes); setCustomPermissions(false); }}>Read-only</button>}
                      <button className="button button--secondary" type="button" aria-pressed={customPermissions}
                        onClick={() => { setSelectedScopes([]); setCustomPermissions(true); }}>Custom</button>
                    </div>}
                  {!legacy && !customPermissions && selectedScopes.length > 0 && <p className="field-help">Selected: {selectedScopes.join(", ")}</p>}
                  {(legacy || customPermissions) && <div className="credential-scope-list">{keyScopes.map((scope) => (
                    <label className="credential-scope" key={scope.name}>
                      <input type="checkbox" checked={selectedScopes.includes(scope.name)}
                        onChange={(event) => setSelectedScopes((current) => event.target.checked
                          ? [...current, scope.name] : current.filter((item) => item !== scope.name))} />
                      <span><strong>{scope.name}</strong><small>{scope.description}</small></span>
                    </label>
                  ))}</div>}
                </fieldset>
                {simplePolicy && <p className="field-help">Scope: {environmentBadge}. Expires in {displayLifetime(simplePolicy.defaultExpiresIn)} by policy. {isProduction ? "Launching live traffic is a separate Go Live step." : ""}</p>}
                {error && <p className="api-keys-policy-note" role="alert">{error}</p>}
                {selectedEnvironment && selectedEnvironment.status !== "ACTIVE" && <p className="field-help">This environment is not active, so key issuance is disabled.</p>}
                <div className="credential-modal-actions">
                  <button className="button button--secondary" type="button" disabled={saving} onClick={() => { setCreateDialogOpen(false); setError(""); }}>Cancel</button>
                  <button className="button button--primary" type="submit" disabled={saving || !canStartCreation || createdScope !== scopeIdentity || selectedScopes.length === 0}>
                    <Plus size={15} />{saving ? "Creating…" : legacy ? "Create API key" : isProduction ? "Add Live API key" : "Add API key"}
                  </button>
                </div>
              </ValidatedForm>
            </section>
          ) : revealedKey ? (
            <section className="credential-modal panel">
              <button className="credential-modal-close" type="button" aria-label="Close one-time reveal" onClick={closeReveal}><X size={18} /></button>
              <div className="credential-modal-icon"><KeyRound size={19} /></div>
              <h2 id="credential-reveal-title">Copy your new API key</h2>
              <p><strong>{revealedName}</strong> — this secret is displayed once. Close this view only after storing it securely.</p>
              <div className="credential-secret-box"><code>{revealedKey}</code><button className="button button--secondary" type="button" onClick={() => void copySecret()}>{copied ? <Check size={15} /> : <Copy size={15} />}{copied ? "Copied" : "Copy secret"}</button></div>
              <div className="credential-reveal-integration">
                {revealedBaseUrl && <div><span>Environment Base URL</span><code>{revealedBaseUrl}</code><button className="text-button" type="button" onClick={() => void copyBaseUrl(revealedBaseUrl)}><Copy size={13} />Copy URL</button></div>}
                <div><span>Authentication</span><code>Authorization: Bearer &lt;API_KEY&gt;</code></div>
              </div>
              <p className="credential-warning"><AlertTriangle size={15} />After closing this view, the full secret cannot be retrieved. If lost, rotate the key.</p>
              <button className="button button--primary credential-submit" type="button" onClick={closeReveal}>I’ve stored this key</button>
            </section>
          ) : pendingAction ? (
            <section className="credential-modal panel">
              <button className="credential-modal-close" type="button" aria-label="Cancel action" disabled={!!workingKeyId} onClick={() => setPendingAction(null)}><X size={18} /></button>
              <div className="credential-modal-icon credential-modal-icon--warning"><AlertTriangle size={19} /></div>
              <h2 id="credential-action-title">{pendingAction === "rotate" ? "Rotate this API key?" : "Revoke this API key?"}</h2>
              <p>{pendingAction === "rotate"
                ? `The current secret for “${selectedKey?.name}” will stop working immediately. The replacement secret is shown only once.`
                : `“${selectedKey?.name}” will be disabled immediately. Its audit history will be retained.`}</p>
              {error && <p className="api-keys-policy-note" role="alert">{error}</p>}
              <div className="credential-modal-actions"><button className="button button--secondary" type="button" disabled={!!workingKeyId} onClick={() => setPendingAction(null)}>Cancel</button><button className="button button--danger" type="button" disabled={workingKeyId === selectedKey?.id} onClick={() => void confirmAction()}>{workingKeyId ? "Working…" : pendingAction === "rotate" ? "Rotate key" : "Revoke key"}</button></div>
            </section>
          ) : renameTarget ? (
            <section className="credential-modal panel">
              <button className="credential-modal-close" type="button" aria-label="Close key edit dialog" disabled={renaming} onClick={() => setRenameTarget(null)}><X size={18} /></button>
              <div className="credential-modal-icon"><Pencil size={18} /></div>
              <h2 id="credential-rename-title">{canEditDetails ? "Edit API key" : "Rename API key"}</h2>
              <p>Update the details for <strong>{renameTarget.name}</strong>. Its secret and access remain unchanged.</p>
              <ValidatedForm onSubmit={(event) => void renameKey(event)}>
                <label className="field-label" htmlFor="credential-rename-name">Key name</label>
                <input id="credential-rename-name" className="field-control" value={renameValue} onChange={(event) => setRenameValue(event.target.value)} minLength={2} maxLength={120} required autoFocus />
                {canEditDetails && <label className="field-label api-key-edit-description">Description <small>(optional)</small>
                  <textarea className="field-control" rows={2} maxLength={descriptionLimit} value={renameDescription}
                    onChange={(event) => setRenameDescription(event.target.value)} />
                </label>}
                {error && <p className="api-keys-policy-note" role="alert">{error}</p>}
                <div className="credential-modal-actions"><button className="button button--secondary" type="button" disabled={renaming} onClick={() => setRenameTarget(null)}>Cancel</button><button className="button button--primary" type="submit" disabled={renaming || renameValue.trim().length < 2}>{renaming ? "Saving…" : canEditDetails ? "Save details" : "Save name"}</button></div>
              </ValidatedForm>
            </section>
          ) : null}
        </dialog>
      )}
    </>
  );
}
