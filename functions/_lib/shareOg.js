const CALLABLE_URL =
  "https://us-central1-focushift-eeb60.cloudfunctions.net/getPublicShare";

export function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function readShareTokenFromRequest(request, params) {
  const url = new URL(request.url);
  const fromQuery = (url.searchParams.get("share") || "").trim();
  if (fromQuery) return fromQuery;
  const fromParam = params && params.token ? String(params.token).trim() : "";
  if (fromParam) {
    try {
      return decodeURIComponent(fromParam);
    } catch (_e) {
      return fromParam;
    }
  }
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts[0] === "s" && parts[1]) {
    try {
      return decodeURIComponent(parts[1]);
    } catch (_e2) {
      return parts[1];
    }
  }
  return "";
}

export async function fetchPublicShare(shareId) {
  if (!shareId) return null;
  try {
    const resp = await fetch(CALLABLE_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ data: { shareId: shareId } }),
    });
    if (!resp.ok) return null;
    const json = await resp.json();
    if (json && json.result && typeof json.result === "object") return json.result;
    return null;
  } catch (_e) {
    return null;
  }
}

export function applyShareOgTags(html, options) {
  const titleRaw = options && options.title ? String(options.title).trim() : "";
  const shareId = options && options.shareId ? String(options.shareId).trim() : "";
  const pageTitle = titleRaw ? titleRaw : "A Focus Shift track";
  const description = titleRaw
    ? "Tap to listen to this Focus Shift track."
    : "Someone shared a Focus Shift track with you. Tap to listen.";
  const ogUrl = shareId
    ? "https://focusshift.app/s/" + encodeURIComponent(shareId)
    : "https://focusshift.app/";
  const safeTitle = escapeHtml(pageTitle);
  const safeDesc = escapeHtml(description);
  const safeUrl = escapeHtml(ogUrl);

  let out = String(html || "");
  out = out.replace(/<title>[^<]*<\/title>/i, "<title>" + safeTitle + (titleRaw ? " — Focus Shift" : "") + "</title>");
  out = replaceMeta(out, "name", "description", safeDesc);
  out = replaceMeta(out, "property", "og:title", safeTitle);
  out = replaceMeta(out, "property", "og:description", safeDesc);
  out = replaceMeta(out, "property", "og:url", safeUrl);
  out = replaceMeta(out, "name", "twitter:title", safeTitle);
  out = replaceMeta(out, "name", "twitter:description", safeDesc);
  return out;
}

function replaceMeta(html, attr, key, content) {
  const re = new RegExp(
    "<meta\\s+" + attr + '="' + key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + '"\\s+content="[^"]*"\\s*/?>',
    "i"
  );
  if (re.test(html)) {
    return html.replace(re, "<meta " + attr + '="' + key + '" content="' + content + '" />');
  }
  return html;
}

export async function renderShareLanding(context) {
  const shareId = readShareTokenFromRequest(context.request, context.params);
  const assetUrl = new URL("/share-link-fallback.html", context.request.url);
  const assetResp = await context.env.ASSETS.fetch(assetUrl);
  let html = await assetResp.text();
  const info = await fetchPublicShare(shareId);
  const title = info && info.title ? String(info.title).trim() : "";
  html = applyShareOgTags(html, { title: title, shareId: shareId });
  return new Response(html, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
