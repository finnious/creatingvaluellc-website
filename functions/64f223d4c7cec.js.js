import {
	CLICKY_SCRIPT_URL,
	filteredProxyResponse,
	scriptUpstreamHeaders,
} from "../lib/clicky-proxy.js";

// GET /64f223d4c7cec.js → https://static.getclicky.com/js?in=%2Fa659ddef8d003
export async function onRequest(context) {
	const { request } = context;

	if (request.method !== "GET" && request.method !== "HEAD") {
		return new Response("Method Not Allowed", {
			status: 405,
			headers: { Allow: "GET, HEAD" },
		});
	}

	try {
		const upstream = await fetch(CLICKY_SCRIPT_URL, {
			method: request.method,
			headers: scriptUpstreamHeaders(request),
			redirect: "manual",
		});

		return filteredProxyResponse(upstream, {
			fallbackContentType: "application/javascript; charset=utf-8",
		});
	} catch {
		console.error("Clicky script proxy failed");
		return new Response("Bad Gateway", { status: 502 });
	}
}
