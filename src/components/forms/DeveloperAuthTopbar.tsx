import { DeveloperBrandMark } from "../brand/DeveloperBrandMark";
// Matches PesaGuard App's auth topbar while keeping the developer home link local.
export function DeveloperAuthTopbar({ contactPage = false }: { contactPage?: boolean } = {}) {
  return (
    <header className="public-auth-header">
      <a className="public-auth-brand" href="/" aria-label="PesaGuard developer home">
        <DeveloperBrandMark width="34" height="36" />
        <span className="public-auth-brand-wordmark"><span>Pesa</span><span>Guard</span></span>
      </a>
      <span className="public-auth-header-help">
        Need help? {contactPage ? <a href="/faqs">Browse FAQs</a> : <a href="/contact">Contact support</a>}
      </span>
    </header>
  );
}
