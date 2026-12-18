import { useEffect, useRef, useState } from "react";
import { ArrowDownToLine, ClipboardList, GitCompareArrows, RefreshCw, ShieldCheck, TriangleAlert } from "lucide-react";
import { PageHeader } from "../../components/ui/PageHeader";
import { useToast } from "../../components/ui/ToastProvider";
import { ApiError, apiBlob, apiData } from "../../lib/api";
import { financeBase, financePageSize, financeSections, parseFinancePage, verifyFinanceExport, type FinanceAvailability, type FinancePage as Results, type Section } from "./financeAccess";
import "./finance.css";

const views = [
  { id: "reconciliation", icon: ClipboardList },
  { id: "three-way-match", icon: GitCompareArrows },
  { id: "exceptions", icon: TriangleAlert },
] as const;
const maxOffset = 10_000;
type Format = "csv" | "json";
type RecordState = { result?: Results; error?: string; loading: boolean };
const empty: RecordState = { loading: true };
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function exportError(error: unknown) {
  if (error instanceof ApiError && (error.code === "FINANCE_EXPORT_TOO_LARGE" || error.status === 413)) {
    return "The requested export could not be generated. The API supports up to 1,000 records per export and never silently truncates a file.";
  }
  if (error instanceof ApiError && [401, 403].includes(error.status)) return "You no longer have access to download these records.";
  return "Could not download this export. Verify the workspace connection and try again.";
}

export function FinancePage({ availability, refreshAvailability }: { availability: FinanceAvailability; refreshAvailability: () => void }) {
  const { showToast } = useToast();
  const [section, setSection] = useState<Section>("reconciliation");
  const [offset, setOffset] = useState(0);
  const [records, setRecords] = useState<RecordState>(empty);
  const [download, setDownload] = useState<Format | null>(null);
  const [downloadError, setDownloadError] = useState("");
  const pendingDownload = useRef<AbortController | null>(null);
  const available = availability.state === "ready" && availability.eligible && availability.available;
  const { title, help, fields } = financeSections[section];

  useEffect(() => {
    if (!available) {
      setRecords(empty);
      return;
    }
    const controller = new AbortController();
    setRecords(empty);
    const query = new URLSearchParams({ limit: String(financePageSize), offset: String(offset) });
    void apiData<unknown>(financeBase + "/" + section + "?" + query, { signal: controller.signal })
      .then((data) => parseFinancePage(data, section, offset))
      .then((result) => { if (!controller.signal.aborted) setRecords({ loading: false, result }); })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setRecords({ loading: false, error: error instanceof ApiError && [401, 403].includes(error.status)
          ? "You no longer have permission to view these records."
          : "Could not verify this data from Core. No financial records are shown." });
      });
    return () => controller.abort();
  }, [available, offset, section]);

  useEffect(() => () => {
    pendingDownload.current?.abort();
    pendingDownload.current = null;
  }, []);

  function stopDownload() {
    pendingDownload.current?.abort();
    pendingDownload.current = null;
    setDownload(null);
    setDownloadError("");
  }
  function select(next: Section) {
    if (next === section) return;
    stopDownload();
    setRecords(empty);
    setOffset(0);
    setSection(next);
  }
  function refresh() {
    stopDownload();
    setRecords(empty);
    setOffset(0);
    refreshAvailability();
  }
  function paginate(nextOffset: number) {
    if (nextOffset < 0 || nextOffset > maxOffset || records.loading) return;
    stopDownload();
    setOffset(nextOffset);
    setRecords(empty);
  }
  async function downloadRecords(format: Format) {
    if (!available || !records.result?.items.length || pendingDownload.current) return;
    const controller = new AbortController();
    pendingDownload.current = controller;
    setDownload(format);
    setDownloadError("");
    let url: string | undefined;
    try {
      const file = await apiBlob(financeBase + "/" + section + "/export?format=" + format, {
        signal: controller.signal, headers: { Accept: format === "json" ? "application/json" : "text/csv, application/csv" },
      });
      if (controller.signal.aborted) return;
      await verifyFinanceExport(file, section, format);
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = `pesaguard-${section}.${format}`;
      document.body.append(link);
      link.click();
      link.remove();
      showToast({ kind: "success", title: "Export ready", message: "The download was handed to your browser." });
    } catch (error) {
      if (!controller.signal.aborted) setDownloadError(exportError(error));
    } finally {
      if (url) {
        const href = url;
        window.setTimeout(() => URL.revokeObjectURL(href), 2000);
      }
      if (pendingDownload.current === controller) {
        pendingDownload.current = null;
        setDownload(null);
      }
    }
  }

  return <div className="finance-page page-content">
    <PageHeader eyebrow="WORKSPACE FINANCE" title="Finance"
      description="Read approved Core reconciliation records and exports for this workspace. No write actions or credentials are available here."
      action={<button type="button" className="button button--secondary" onClick={refresh} disabled={availability.state === "checking"}><RefreshCw size={15} aria-hidden="true" />Refresh</button>} />
    {availability.state === "checking" ? <div className="panel finance-unavailable" role="status">Checking your finance access…</div>
      : availability.state === "error" ? <div className="panel finance-unavailable" role="alert"><h2>Finance access could not be verified</h2><p>No Core records or downloads are shown until the API confirms access. Try refreshing.</p></div>
      : !availability.eligible ? <div className="panel finance-unavailable" role="status"><h2>Finance access is not available to this seat</h2><p>Ask your workspace owner to verify your role and production scope.</p></div>
      : !availability.available ? <div className="panel finance-unavailable" role="status"><h2>Core finance records unavailable</h2><p>An authorized Core finance connection could not be confirmed for this workspace. No records or exports are shown.</p></div>
      : <>
        <div className="finance-connected"><ShieldCheck size={16} aria-hidden="true" /> Authorized Core connection · Read only</div>
        <nav className="workspace-section-nav finance-tabs" aria-label="Finance views">
          {views.map(({ id, icon: Icon }) => <button type="button" key={id} onClick={() => select(id)} aria-current={id === section ? "page" : undefined}>
            <Icon size={15} aria-hidden="true" />{financeSections[id].title}
          </button>)}
        </nav>
        <section className="panel finance-panel" aria-labelledby="finance-view-title" aria-busy={records.loading}>
          <header className="finance-panel-header">
            <div><h2 id="finance-view-title">{title}</h2><p>{help}</p></div>
            {Boolean(records.result?.items.length) && <div className="finance-actions" role="group" aria-label="Export records">
              <button type="button" className="button button--secondary" disabled={Boolean(download)} onClick={() => void downloadRecords("csv")}>
                <ArrowDownToLine size={15} aria-hidden="true" />{download === "csv" ? "Preparing CSV…" : "Export CSV"}</button>
              <button type="button" className="button button--secondary" disabled={Boolean(download)} onClick={() => void downloadRecords("json")}>
                <ArrowDownToLine size={15} aria-hidden="true" />{download === "json" ? "Preparing JSON…" : "Export JSON"}</button>
              <small>Exports cover this view, not just the current page. Limit: 1,000 records.</small>
            </div>}
          </header>
          {downloadError && <p className="finance-error" role="alert">{downloadError}</p>}
          {records.loading ? <p className="finance-message" role="status">Loading {title.toLowerCase()}…</p>
            : records.error ? <p className="finance-error" role="alert">{records.error}</p>
            : !records.result?.items.length ? <p className="finance-message">{offset ? "No more records are available at this position." : financeSections[section].empty}</p>
            : <div className="finance-table-frame"><table className="finance-table" aria-label={title} role="table">
              <thead role="rowgroup"><tr role="row">{fields.map((column) => <th scope="col" role="columnheader" key={column.name}>{column.label}</th>)}</tr></thead>
              <tbody role="rowgroup">{records.result.items.map((row) => <tr role="row" key={row.id}>{fields.map((column, index) => {
                const value = row[column.name];
                const content = value === null ? <span className="finance-unrecorded">Not recorded</span>
                  : column.kind === "time" ? <time dateTime={value}>{dateFormat.format(Date.parse(value))}</time>
                  : column.kind === "status" ? <span className="finance-pill">{value.replaceAll("_", " ")}</span>
                  : value;
                return index === 0 ? <th scope="row" role="rowheader" key={column.name} data-label={column.label}>{content}</th>
                  : <td role="cell" key={column.name} data-label={column.label} data-format={column.kind}>{content}</td>;
              })}</tr>)}</tbody>
            </table></div>}
          {Boolean(records.result && (offset > 0 || records.result.hasMore)) && <footer className="finance-pagination">
            <button type="button" className="button button--secondary" disabled={offset === 0} onClick={() => paginate(offset - financePageSize)}>Previous</button>
            <span>Page {Math.floor(offset / financePageSize) + 1}</span>
            <button type="button" className="button button--secondary" disabled={!records.result?.hasMore || offset + financePageSize > maxOffset} onClick={() => paginate(offset + financePageSize)}>Next</button>
          </footer>}
        </section>
      </>}
    </div>;
}
