// A static preview must never collect a real password, authenticator secret or
// recovery code. Hand off to the dedicated Developer Portal's existing flows.
const portal = "https://developers.pesaguard.co.ke";
export const developerAccountLinks = {
 changePassword: portal + "/?page=account-settings",
 connectedSignIn: portal + "/?page=account-settings",
 resetPassword: portal + "/forgot-password",
 authenticator: portal + "/?page=security-center",
} as const;
