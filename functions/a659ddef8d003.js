import {
	beaconTarget,
	beaconUpstreamHeaders,
	filteredProxyResponse,
} from "../lib/clicky-proxy.js";

// /a659ddef8d003 → https://in.getclicky.com/in.php (method, body, query preserved)
export async function onRequest(context) {
	const { request } = context;
	const method = request.method;
	const hasBody = method !== "GET" && method !== "HEAD";

	try {
		const upstream = await fetch(beaconTarget(request.url), {
			method,
			headers: beaconUpstreamHeaders(request),
			body: hasBody ? request.body : undefined,
			redirect: "manual",
		});

		return filteredProxyResponse(upstream, {
			forwardSetCookie: true,
			forceCacheControl: "no-store",
		});
	} catch {
		console.error("Clicky beacon proxy failed");
		return new Response("Bad Gateway", { status: 502 });
	}
}
