/**
 * Full navigation to the login screen after the backend refused the session while a dialog was
 * calling a Server Action as a function (a `redirect()` thrown there would be caught by the
 * dialog and shown as a failed search). The DAL has already cleared the cookie, so the login
 * screen cannot loop. Kept in its own module so tests can replace it (jsdom cannot navigate).
 */
export function irParaEntrar(): void {
  window.location.assign("/entrar?expirou=1");
}
