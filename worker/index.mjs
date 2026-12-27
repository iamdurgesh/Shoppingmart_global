import site from "../src/app/seo/site.config.json" with { type: "json" };
import { withHeaders } from "./http.mjs";
import { handleQuoteRequest } from "./quote-route.mjs";
import { deleteExpiredQuoteRequests } from "./quote-repository.mjs";
import { retryQuoteNotifications } from "./quote-notifications.mjs";

const CANONICAL_HOST = new URL(site.origin).hostname;
const PUBLIC_ROUTES = new Set(site.languages.flatMap(language => site.pages.map(page =>
  '/' + [language === 'en' ? '' : language, page.path].filter(Boolean).join('/'),
)));

async function fetchAsset(env, request, assetPath) {
  const url = new URL(request.url);
  url.pathname = assetPath;
  url.search = '';
  return env.ASSETS.fetch(new Request(url, request));
}

function wantsHtml(request) {
  return ['GET', 'HEAD'].includes(request.method) &&
    (request.headers.get('accept') ?? '').includes('text/html');
}

function getCanonicalRedirect(requestUrl) {
  const sourceUrl = new URL(requestUrl);
  const canonicalUrl = new URL(sourceUrl);
  let shouldRedirect = false;

  if ([CANONICAL_HOST, `www.${CANONICAL_HOST}`].includes(sourceUrl.hostname)) {
    canonicalUrl.protocol = "https:";
    canonicalUrl.hostname = CANONICAL_HOST;
    canonicalUrl.port = "";
    shouldRedirect = canonicalUrl.origin !== sourceUrl.origin;
  }

  if (sourceUrl.pathname.length > 1 && sourceUrl.pathname.endsWith("/")) {
    const pathWithoutTrailingSlash = sourceUrl.pathname.replace(/\/+$/, "");

    if (PUBLIC_ROUTES.has(pathWithoutTrailingSlash)) {
      canonicalUrl.pathname = pathWithoutTrailingSlash;
      shouldRedirect = true;
    }
  }

  return shouldRedirect ? canonicalUrl : null;
}

function getRetentionDays(value) {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isInteger(parsed) && parsed >= 30 && parsed <= 3650 ? parsed : 365;
}

export default {
  async fetch(request, env, context) {
    const requestUrl = new URL(request.url);
    const canonicalRedirect = getCanonicalRedirect(requestUrl);

    if (canonicalRedirect) {
      return Response.redirect(canonicalRedirect, 308);
    }

    if (requestUrl.pathname === "/api/quote-requests") {
      return handleQuoteRequest(request, env, context);
    }

    let response = await fetchAsset(env, request, requestUrl.pathname);

    if (response.status === 404 && wantsHtml(request)) {
      const notFound = await fetchAsset(env, request, '/404');
      if (notFound.ok) {
        response = new Response(notFound.body, { status: 404, headers: notFound.headers });
      }
    } else if (requestUrl.pathname === '/404' && response.ok) {
      response = new Response(response.body, { status: 404, headers: response.headers });
    }

    return withHeaders(response, request, requestUrl.pathname);
  },
  scheduled(controller, env, context) {
    if (controller.cron === "*/5 * * * *") {
      context.waitUntil(retryQuoteNotifications(env).catch(() => {
        console.error("quote.notification_retry_job_failed");
      }));
      return;
    }
    const retentionDays = getRetentionDays(env.QUOTE_RETENTION_DAYS);

    context.waitUntil(
      deleteExpiredQuoteRequests(env.QUOTE_DB, retentionDays)
        .then((deletedCount) => {
          console.log("quote.retention_cleanup_completed", { deletedCount });
        })
        .catch((error) => {
          console.error("quote.retention_cleanup_failed", {
            errorName: error instanceof Error ? error.name : "UnknownError",
          });
          throw error;
        }),
    );
  },
};
