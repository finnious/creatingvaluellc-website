import assert from "node:assert/strict";
import test from "node:test";
import { onRequest as onBeacon } from "../functions/a659ddef8d003.js";
import { onRequest as onScript } from "../functions/64f223d4c7cec.js.js";
import {
	CLICKY_SCRIPT_URL,
	beaconTarget,
	beaconUpstreamHeaders,
	clickyCookieHeader,
	clientForwardedFor,
	filteredProxyResponse,
	scriptUpstreamHeaders,
} from "./clicky-proxy.js";

test("script URL is the generated first-party Clicky path", () => {
	assert.equal(
		CLICKY_SCRIPT_URL,
		"https://static.getclicky.com/js?in=%2Fa659ddef8d003",
	);
});

test("client IP prefers CF-Connecting-IP over X-Forwarded-For", () => {
	const request = new Request("https://www.creatingvaluellc.com/", {
		headers: {
			"CF-Connecting-IP": "203.0.113.9",
			"X-Forwarded-For": "198.51.100.4, 203.0.113.9",
		},
	});
	assert.equal(clientForwardedFor(request), "203.0.113.9");
});

test("client IP falls back to existing X-Forwarded-For", () => {
	const request = new Request("https://www.creatingvaluellc.com/", {
		headers: { "X-Forwarded-For": "198.51.100.4, 10.0.0.1" },
	});
	assert.equal(clientForwardedFor(request), "198.51.100.4, 10.0.0.1");
});

test("script proxy forwards X-Forwarded-For and never the Cookie header", () => {
	const request = new Request("https://www.creatingvaluellc.com/64f223d4c7cec.js", {
		headers: {
			"CF-Connecting-IP": "203.0.113.9",
			Cookie: "_cky_ignore=1; session=secret",
			"User-Agent": "TestAgent",
		},
	});
	const headers = scriptUpstreamHeaders(request);
	assert.equal(headers.get("X-Forwarded-For"), "203.0.113.9");
	assert.equal(headers.has("Cookie"), false);
	assert.equal(headers.has("User-Agent"), false);
});

test("beacon cookie header is empty unless _cky_ignore is present", () => {
	assert.equal(clickyCookieHeader(null), "");
	assert.equal(clickyCookieHeader(""), "");
	assert.equal(clickyCookieHeader("session=abc; other=1"), "");
	assert.equal(clickyCookieHeader("_cky_osa=1"), "");
});

test("beacon forwards only _cky_ignore and _cky_osa when opted out", () => {
	assert.equal(
		clickyCookieHeader("_cky_ignore=1; session=secret; _cky_osa=0; theme=dark"),
		"_cky_ignore=1; _cky_osa=0",
	);
	assert.equal(clickyCookieHeader("a=1; _cky_ignore=yes"), "_cky_ignore=yes");
});

test("beacon headers match Clicky's proxy contract", () => {
	const request = new Request(
		"https://www.creatingvaluellc.com/a659ddef8d003?site_id=101462603&type=click",
		{
			method: "POST",
			headers: {
				Host: "www.creatingvaluellc.com",
				"CF-Connecting-IP": "203.0.113.9",
				"X-Forwarded-For": "1.2.3.4",
				"User-Agent": "TestAgent/1.0",
				Referer: "https://www.creatingvaluellc.com/contact",
				Cookie: "session=nope; _cky_ignore=1; _cky_osa=2",
				"Content-Type": "application/x-www-form-urlencoded",
			},
			body: "x=1",
		},
	);

	const headers = beaconUpstreamHeaders(request);
	assert.equal(headers.get("X-Forwarded-Proto"), "https");
	assert.equal(headers.get("X-Forwarded-Host"), "www.creatingvaluellc.com");
	assert.equal(headers.get("X-Forwarded-For"), "203.0.113.9");
	assert.equal(headers.get("User-Agent"), "TestAgent/1.0");
	assert.equal(headers.get("Referer"), "https://www.creatingvaluellc.com/contact");
	assert.equal(headers.get("Cookie"), "_cky_ignore=1; _cky_osa=2");
	assert.equal(headers.get("Content-Type"), "application/x-www-form-urlencoded");
	assert.equal(
		beaconTarget(request.url),
		"https://in.getclicky.com/in.php?site_id=101462603&type=click",
	);
});

test("beacon sends an empty Cookie header when the visitor has not opted out", () => {
	const request = new Request("https://www.creatingvaluellc.com/a659ddef8d003", {
		headers: { Cookie: "session=secret", Host: "www.creatingvaluellc.com" },
	});
	const headers = beaconUpstreamHeaders(request);
	assert.equal(headers.has("Cookie"), true);
	assert.equal(headers.get("Cookie"), "");
});

test("script response keeps content-type and cache headers and drops cookies", () => {
	const upstream = new Response("console.log(1)", {
		status: 200,
		headers: {
			"Content-Type": "application/javascript; charset=utf-8",
			"Cache-Control": "public, max-age=3600",
			ETag: '"abc"',
			"Set-Cookie": "nope=1",
			"Content-Encoding": "gzip",
			"X-Upstream-Secret": "should-not-pass",
		},
	});
	const response = filteredProxyResponse(upstream, {
		fallbackContentType: "application/javascript; charset=utf-8",
	});
	assert.equal(
		response.headers.get("Content-Type"),
		"application/javascript; charset=utf-8",
	);
	assert.equal(response.headers.get("Cache-Control"), "public, max-age=3600");
	assert.equal(response.headers.get("ETag"), '"abc"');
	assert.equal(response.headers.has("Set-Cookie"), false);

	const varied = filteredProxyResponse(
		new Response("ok", {
			headers: [
				["Vary", "Accept-Encoding"],
				["Vary", "Accept-Encoding"],
			],
		}),
	);
	assert.equal(varied.headers.get("Vary"), "Accept-Encoding");
	assert.equal(response.headers.has("Content-Encoding"), false);
	assert.equal(response.headers.has("X-Upstream-Secret"), false);
});

test("script handler proxies GET without cookies and keeps cache headers", async () => {
	const captured = await withMockFetch(
		new Response("var clicky = 1;", {
			status: 200,
			headers: {
				"Content-Type": "text/javascript; charset=utf-8",
				"Cache-Control": "max-age=604800",
				"Last-Modified": "Fri, 18 Dec 2026 16:32:20 GMT",
				Vary: "Accept-Encoding",
				"Set-Cookie": "leak=1",
			},
		}),
		() =>
			onScript({
				request: new Request("https://www.creatingvaluellc.com/64f223d4c7cec.js?ignored=1", {
					headers: {
						"CF-Connecting-IP": "203.0.113.10",
						Cookie: "session=secret; _cky_ignore=1",
					},
				}),
			}),
	);

	assert.equal(captured.url, CLICKY_SCRIPT_URL);
	assert.equal(captured.method, "GET");
	assert.equal(captured.headers.get("X-Forwarded-For"), "203.0.113.10");
	assert.equal(captured.headers.has("Cookie"), false);
	assert.equal(captured.response.status, 200);
	assert.equal(
		captured.response.headers.get("Content-Type"),
		"text/javascript; charset=utf-8",
	);
	assert.equal(captured.response.headers.get("Cache-Control"), "max-age=604800");
	assert.equal(
		captured.response.headers.get("Last-Modified"),
		"Fri, 18 Dec 2026 16:32:20 GMT",
	);
	assert.equal(captured.response.headers.has("Set-Cookie"), false);
	assert.equal(await captured.response.text(), "var clicky = 1;");
});

test("script handler rejects non-GET methods", async () => {
	let called = false;
	const original = globalThis.fetch;
	globalThis.fetch = async () => {
		called = true;
		return new Response("nope");
	};
	try {
		const response = await onScript({
			request: new Request("https://www.creatingvaluellc.com/64f223d4c7cec.js", {
				method: "POST",
			}),
		});
		assert.equal(response.status, 405);
		assert.equal(response.headers.get("Allow"), "GET, HEAD");
		assert.equal(called, false);
	} finally {
		globalThis.fetch = original;
	}
});

test("beacon handler preserves method, body, and query string", async () => {
	const captured = await withMockFetch(
		new Response('{"c":{}}', {
			status: 200,
			headers: { "Content-Type": "application/json" },
		}),
		() =>
			onBeacon({
				request: new Request(
					"https://www.creatingvaluellc.com/a659ddef8d003?site_id=101462603&type=goal&f=1",
					{
						method: "POST",
						headers: {
							Host: "www.creatingvaluellc.com",
							"CF-Connecting-IP": "203.0.113.10",
							"User-Agent": "UA",
							Referer: "https://www.creatingvaluellc.com/contact",
							Cookie: "session=secret",
							"Content-Type": "text/plain",
						},
						body: "payload",
					},
				),
			}),
	);

	assert.equal(
		captured.url,
		"https://in.getclicky.com/in.php?site_id=101462603&type=goal&f=1",
	);
	assert.equal(captured.method, "POST");
	assert.equal(captured.bodyText, "payload");
	assert.equal(captured.headers.get("X-Forwarded-Proto"), "https");
	assert.equal(captured.headers.get("X-Forwarded-Host"), "www.creatingvaluellc.com");
	assert.equal(captured.headers.get("X-Forwarded-For"), "203.0.113.10");
	assert.equal(captured.headers.get("User-Agent"), "UA");
	assert.equal(captured.headers.get("Referer"), "https://www.creatingvaluellc.com/contact");
	assert.equal(captured.headers.get("Cookie"), "");
	assert.equal(captured.headers.get("Content-Type"), "text/plain");
	assert.equal(captured.response.headers.get("Content-Type"), "application/json");
	assert.equal(captured.response.headers.get("Cache-Control"), "no-store");
	assert.equal(await captured.response.text(), '{"c":{}}');
});

async function withMockFetch(upstream, run) {
	const original = globalThis.fetch;
	const captured = {};
	globalThis.fetch = async (url, init) => {
		captured.url = String(url);
		captured.method = init.method;
		captured.headers = init.headers;
		captured.bodyText = init.body ? await new Response(init.body).text() : "";
		return upstream;
	};
	try {
		captured.response = await run();
		return captured;
	} finally {
		globalThis.fetch = original;
	}
}

test("beacon response forwards set-cookie and is not cached", () => {
	const upstream = new Response(null, {
		status: 200,
		headers: [
			["Content-Type", "image/gif"],
			["Cache-Control", "public, max-age=86400"],
			["Set-Cookie", "_cky_sess=abc; Path=/; Secure"],
			["Set-Cookie", "other=nope; Path=/"],
		],
	});
	const response = filteredProxyResponse(upstream, {
		forwardSetCookie: true,
		forceCacheControl: "no-store",
	});
	assert.equal(response.headers.get("Content-Type"), "image/gif");
	assert.equal(response.headers.get("Cache-Control"), "no-store");
	assert.deepEqual(response.headers.getSetCookie(), [
		"_cky_sess=abc; Path=/; Secure",
		"other=nope; Path=/",
	]);
});
