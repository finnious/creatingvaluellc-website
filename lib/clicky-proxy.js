/**
 * First-party reverse proxy helpers for Clicky's anti-adblock tracker.
 * Public path hashes only — no site key, API secret, or session replay config.
 */

export const CLICKY_SCRIPT_URL =
	"https://static.getclicky.com/js?in=%2Fa659ddef8d003";

export const CLICKY_BEACON_URL = "https://in.getclicky.com/in.php";

const RESPONSE_HEADER_ALLOWLIST = [
	"content-type",
	"cache-control",
	"expires",
	"etag",
	"last-modified",
	"vary",
	"location",
];

/**
 * Visitor IP Clicky should attribute the hit to.
 * Cloudflare sets CF-Connecting-IP. Fall back to an existing X-Forwarded-For
 * when that header is absent (local preview, non-CF front door).
 */
export function clientForwardedFor(request) {
	const cfIp = request.headers.get("CF-Connecting-IP");
	if (cfIp && cfIp.trim()) return cfIp.trim();

	const existing = request.headers.get("X-Forwarded-For");
	if (existing && existing.trim()) return existing.trim();

	return "";
}

/**
 * Clicky only wants its own opt-out cookies, and only when the visitor has
 * actually opted out (`_cky_ignore` present). Otherwise the Cookie header
 * must be empty so the rest of the site's cookies never reach Clicky.
 */
export function clickyCookieHeader(cookieHeader) {
	if (!cookieHeader) return "";

	const jar = new Map();
	for (const part of cookieHeader.split(";")) {
		const idx = part.indexOf("=");
		if (idx === -1) continue;
		const name = part.slice(0, idx).trim();
		const value = part.slice(idx + 1).trim();
		if (name) jar.set(name, value);
	}

	if (!jar.has("_cky_ignore")) return "";

	const parts = [`_cky_ignore=${jar.get("_cky_ignore")}`];
	if (jar.has("_cky_osa")) {
		parts.push(`_cky_osa=${jar.get("_cky_osa")}`);
	}
	return parts.join("; ");
}

export function scriptUpstreamHeaders(request) {
	const headers = new Headers();
	const forwardedFor = clientForwardedFor(request);
	if (forwardedFor) headers.set("X-Forwarded-For", forwardedFor);
	// Do not copy Cookie. static.getclicky.com must not see visitor cookies.
	return headers;
}

export function beaconUpstreamHeaders(request) {
	const headers = new Headers();
	headers.set("X-Forwarded-Proto", "https");

	const host = request.headers.get("Host") || new URL(request.url).host;
	if (host) headers.set("X-Forwarded-Host", host);

	const forwardedFor = clientForwardedFor(request);
	if (forwardedFor) headers.set("X-Forwarded-For", forwardedFor);

	const userAgent = request.headers.get("User-Agent");
	if (userAgent) headers.set("User-Agent", userAgent);

	const referer = request.headers.get("Referer");
	if (referer) headers.set("Referer", referer);

	const contentType = request.headers.get("Content-Type");
	if (contentType) headers.set("Content-Type", contentType);

	// Always set Cookie. Empty string when _cky_ignore is absent.
	headers.set("Cookie", clickyCookieHeader(request.headers.get("Cookie")));
	return headers;
}

export function beaconTarget(requestUrl) {
	const incoming = new URL(requestUrl);
	const target = new URL(CLICKY_BEACON_URL);
	target.search = incoming.search;
	return target.toString();
}

export function filteredProxyResponse(upstream, options = {}) {
	const {
		forwardSetCookie = false,
		fallbackContentType,
		fallbackCacheControl,
		forceCacheControl,
	} = options;

	const headers = new Headers();
	for (const name of RESPONSE_HEADER_ALLOWLIST) {
		const value = upstream.headers.get(name);
		if (!value) continue;
		// Upstream sometimes repeats Vary. Collapse duplicates so caches
		// see a single clean header after we drop Content-Encoding.
		if (name === "vary") {
			const unique = [];
			for (const part of value.split(",")) {
				const item = part.trim();
				if (item && !unique.includes(item)) unique.push(item);
			}
			if (unique.length) headers.set(name, unique.join(", "));
			continue;
		}
		headers.set(name, value);
	}

	if (!headers.has("content-type") && fallbackContentType) {
		headers.set("content-type", fallbackContentType);
	}

	if (forceCacheControl) {
		headers.set("cache-control", forceCacheControl);
	} else if (!headers.has("cache-control") && fallbackCacheControl) {
		headers.set("cache-control", fallbackCacheControl);
	}

	if (forwardSetCookie && typeof upstream.headers.getSetCookie === "function") {
		for (const cookie of upstream.headers.getSetCookie()) {
			headers.append("set-cookie", cookie);
		}
	}

	return new Response(upstream.body, {
		status: upstream.status,
		statusText: upstream.statusText,
		headers,
	});
}
