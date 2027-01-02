import { renderShareLanding } from "../_lib/shareOg.js";

export async function onRequestGet(context) {
  return renderShareLanding(context);
}

export async function onRequestHead(context) {
  const resp = await renderShareLanding(context);
  return new Response(null, { status: resp.status, headers: resp.headers });
}
