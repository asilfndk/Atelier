import { app } from "electron";

/**
 * Without this, Electron answers any site that asks with the first certificate
 * of the user's keychain. Null continues without one. App-wide, because requests
 * of service workers, product images and `net.fetch` never reach a window's own
 * event.
 */
export function refuseClientCertificates(): void {
  app.on("select-client-certificate", (e, _wc, _url, _list, cb) => {
    e.preventDefault();
    (cb as unknown as (certificate: null) => void)(null);
  });
}
