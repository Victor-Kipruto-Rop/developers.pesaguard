// Matches PesaGuard App's auth topbar while keeping the developer home link local.
export function DeveloperAuthTopbar() {
  return (
    <header className="public-auth-header">
      <a className="public-auth-brand" href="/" aria-label="PesaGuard developer home">
        <img src="/pesaguard-brand-mark.svg" alt="" width="34" height="36" />
        <span className="public-auth-brand-wordmark"><span>Pesa</span><span>Guard</span></span>
      </a>
      <span className="public-auth-header-help">
        Need help? <a href="mailto:support@pesaguard.co.ke">Contact support</a>
      </span>
    </header>
  );
}
