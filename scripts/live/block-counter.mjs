/**
 * Keep a live check's visits out of the visit counter. public/tracker.js has no
 * test or headless exclusion, so every page a check opens goes through this
 * before it loads anything.
 *
 * The block is made inside the page (`sendBeacon` and `fetch`), not with
 * Playwright's routing, which would turn off the HTTP cache and so change how
 * every check loads. With `record`, for a check that reads what the page tried
 * to send, every beacon and every counter fetch is handed to it and nothing is
 * sent; the counter's address is routed to abort as well.
 */
export const COUNTER = "https://ssc-ops.netlify.app/.netlify/functions/track";

/**
 * @param {any} target a Playwright page or browser context, before its first load
 * @param {{ record?: (body: string) => void }} [options]
 */
export async function blockCounter(target, { record } = {}) {
  if (record) {
    await target.exposeFunction("__ocRecord", record);
    await target.route(COUNTER, (route) => route.abort());
  }
  await target.addInitScript(({ counter, recording }) => {
    let keep = () => {};
    if (recording) {
      // Keep each Blob's text as it is made, so a payload sent while the page unloads is not lost.
      const NativeBlob = window.Blob;
      const texts = new WeakMap();
      window.Blob = function Blob(parts, options) {
        const blob = new NativeBlob(parts, options);
        if (Array.isArray(parts) && parts.every((part) => typeof part === "string")) texts.set(blob, parts.join(""));
        return blob;
      };
      window.Blob.prototype = NativeBlob.prototype;
      keep = (body) => {
        if (texts.has(body)) window.__ocRecord(texts.get(body));
        else if (body instanceof NativeBlob) body.text().then((text) => window.__ocRecord(text));
        else window.__ocRecord(String(body));
      };
    }
    const beacon = navigator.sendBeacon;
    navigator.sendBeacon = function (url, body) {
      if (!recording && String(url) !== counter) return beacon.call(this, url, body);
      keep(body);
      return true;
    };
    const nativeFetch = window.fetch;
    window.fetch = function (input, init) {
      const url = typeof input === "string" ? input : (input?.url ?? String(input));
      if (url !== counter) return nativeFetch.call(this, input, init);
      keep(init?.body);
      return Promise.resolve(new Response(null, { status: 204 }));
    };
  }, { counter: COUNTER, recording: !!record });
}
