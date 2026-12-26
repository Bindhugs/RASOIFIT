const NUTRIENTS = ["calories", "carbs", "protein", "fats", "fibre", "sugar", "sodium"];

export class VisionAnalysisError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "VisionAnalysisError";
    this.status = status;
  }
}

const PROVIDER_CODES = new Set([
  "credit_balance_exhausted", "insufficient_quota", "invalid_api_key",
  "rate_limit_exceeded", "model_not_found", "invalid_request_error",
  "unsupported_value", "invalid_value", "invalid_image", "invalid_image_format",
  "image_parse_error", "server_error", "billing_hard_limit_reached",
]);
const PROVIDER_PARAMS = new Set(["model", "messages", "response_format", "messages[0].content", "messages[0].content[1].image_url"]);
const DEFAULT_GEMINI_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
const MAX_ATTEMPTS = 3;
const MAX_RETRY_DELAY_MS = 5000;
const BASE_BACKOFF_MS = 250;
const TRANSIENT_STATUSES = new Set([429, 500, 502, 503, 504]);

const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

function retryAfterMilliseconds(value, now = Date.now()) {
  if (typeof value !== "string" || !value.trim()) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(MAX_RETRY_DELAY_MS, seconds * 1000);
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return null;
  return Math.min(MAX_RETRY_DELAY_MS, Math.max(0, timestamp - now));
}

function isRetryableProviderFailure(status, payload) {
  if (!TRANSIENT_STATUSES.has(status)) return false;
  const envelope = Array.isArray(payload) ? payload[0] : payload;
  const error = envelope?.error || {};
  const identifiers = [error.code, error.status, error.type].filter(value => typeof value === "string").join(" ").toLowerCase();
  const message = typeof error.message === "string" ? error.message : "";
  // Explicit permanent provider diagnoses take precedence over a transient HTTP status.
  if (/invalid[_ -]?api[_ -]?key|api[_ -]?key[_ -]?invalid|unauthori[sz]ed|permission[_ -]?denied/.test(identifiers) || /invalid.{0,20}api.?key|api.?key.{0,20}invalid|unauthori[sz]ed|permission denied/i.test(message)) return false;
  if (/quota|billing|credit[_ -]?balance|resource_exhausted/.test(identifiers) || /quota|billing|credit balance/i.test(message)) return false;
  if (/invalid[_ -]?image|image[_ -]?(parse|format|invalid)|unsupported[_ -]?image|malformed[_ -]?request|invalid[_ -]?request/.test(identifiers) || /invalid image|unsupported image|malformed request/i.test(message)) return false;
  return true;
}

export function decodeFoodImage(imageData) {
  const match = typeof imageData === "string"
    ? imageData.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/)
    : null;
  if (!match) throw new VisionAnalysisError("Upload a valid JPEG, PNG or WebP image.", 400);
  const [, mime, encoded] = match;
  const bytes = Buffer.from(encoded, "base64");
  if (!bytes.length || bytes.toString("base64") !== encoded) {
    throw new VisionAnalysisError("The uploaded image data is invalid. Select the image again.", 400);
  }
  const signatures = {
    jpeg: bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
    png: bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
    webp: bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP",
  };
  if (!signatures[mime]) throw new VisionAnalysisError("The uploaded file does not match its JPEG, PNG or WebP image type.", 400);
  if (bytes.length > 5 * 1024 * 1024) throw new VisionAnalysisError("Image size must be 5 MB or smaller.", 400);
  return { mime: `image/${mime}`, bytes };
}

function safeProviderCode(value) {
  if (typeof value === "string" && /^[A-Z][A-Z0-9_]{1,63}$/.test(value)) return value;
  return PROVIDER_CODES.has(value) ? value : null;
}

function providerFailure(status, payload) {
  const envelope = Array.isArray(payload) ? payload[0] : payload;
  const error = envelope?.error || {};
  // Only known diagnostic identifiers are logged. Provider messages may echo inputs.
  const code = safeProviderCode(error.code);
  const type = safeProviderCode(error.status) || safeProviderCode(error.type);
  const param = PROVIDER_PARAMS.has(error.param) ? error.param : null;
  const providerMessage = typeof error.message === "string" ? error.message : "";
  const billing = [code, type].some(value => ["credit_balance_exhausted", "insufficient_quota", "billing_hard_limit_reached", "RESOURCE_EXHAUSTED"].includes(value)) ||
    /quota|billing|credit balance/i.test(providerMessage);
  const imageIssue = ["invalid_image", "invalid_image_format", "image_parse_error"].includes(code) ||
    (typeof error.param === "string" && error.param.includes("image_url")) ||
    (status === 400 && /image|mime|media|unsupported file/i.test(providerMessage));
  let message = "The vision provider could not complete the request. Please try again later.";
  let responseStatus = 502;
  if (billing || status === 402) {
    message = "Photo analysis is unavailable because the vision provider has no available API credits. Check the provider billing balance.";
    responseStatus = 503;
  } else if (status === 401 || status === 403 || /api.?key|unauthori[sz]ed|permission denied/i.test(providerMessage)) {
    message = "The vision provider could not authenticate this request. Check the backend API configuration.";
    responseStatus = 503;
  } else if (status === 429) {
    message = "The vision provider is receiving too many requests. Please try again later.";
    responseStatus = 503;
  } else if (status === 503 || type === "UNAVAILABLE") {
    message = "Gemini is temporarily busy. Please try again in a moment.";
    responseStatus = 503;
  } else if (imageIssue || status === 415) {
    message = "The vision provider could not process this image. Try a different JPEG, PNG or WebP photo.";
    responseStatus = 422;
  } else if (status === 404 || param === "model" || code === "model_not_found" || /model.+(not found|unsupported|invalid)/i.test(providerMessage)) {
    message = "The configured Gemini model is unavailable. Check VISION_MODEL and confirm it is enabled for this API key.";
    responseStatus = 503;
  } else if (status === 400 || status === 422) {
    message = "The vision provider rejected the request format. Check the configured model and endpoint.";
  }
  const providerCode = typeof error.code === "number" ? error.code : code;
  console.warn("Food vision provider request failed", { status, providerCode, providerStatus: type, param, category: billing ? "billing" : imageIssue ? "image" : responseStatus === 503 ? "configuration_or_capacity" : "provider" });
  return new VisionAnalysisError(message, responseStatus);
}

export async function analyzeFoodImage(imageData, retryOptions = {}) {
  decodeFoodImage(imageData);
  const model = process.env.VISION_MODEL;
  const key = process.env.VISION_API_KEY;
  if (!model || !key) {
    throw new VisionAnalysisError("Photo analysis is not configured. Set VISION_MODEL and VISION_API_KEY on the backend.", 503);
  }
  const endpoint = process.env.VISION_API_URL || DEFAULT_GEMINI_ENDPOINT;
  const requestOptions = {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    signal: null,
    body: JSON.stringify({
        model,
        response_format: { type: "json_object" },
        messages: [{
          role: "user",
          content: [
            { type: "text", text: 'Analyze the food photograph conservatively. Return a JSON object with identified (boolean), items (array of objects with name and ingredients array of ingredients that are visible or reasonably inferable), portionGrams (estimated total grams), nutrition (estimated total portion values: calories in kcal, carbs, protein, fats, fibre, sugar in grams, sodium in mg), and notes (short explanation of uncertainty). Use null for unavailable nutrients. If food or portion cannot be identified reliably, return identified false. Do not invent nutritional values. Do not claim an allergen or ingredient is absent because it is not visible. State that hidden ingredients cannot be confirmed and users must check with the preparer or package.' },
            { type: "image_url", image_url: { url: imageData } },
          ],
        }],
    }),
  };
  const sleep = retryOptions.sleep || delay;
  const random = retryOptions.random || Math.random;
  const now = retryOptions.now || Date.now;
  let response;
  let successPayload;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      response = await fetch(endpoint, { ...requestOptions, signal: AbortSignal.timeout(60000) });
    } catch {
      console.warn("Food vision provider connection failed");
      throw new VisionAnalysisError("The photo analysis service could not be reached. Please try again.", 503);
    }
    if (response.ok) {
      successPayload = await response.json().catch(() => null);
      break;
    }
    const payload = await response.json().catch(() => null);
    if (!isRetryableProviderFailure(response.status, payload) || attempt === MAX_ATTEMPTS) {
      throw providerFailure(response.status, payload);
    }
    const retryAfter = retryAfterMilliseconds(response.headers?.get?.("retry-after"), now());
    const exponentialCeiling = Math.min(MAX_RETRY_DELAY_MS, BASE_BACKOFF_MS * (2 ** (attempt - 1)));
    const jitteredBackoff = Math.floor(Math.max(0, Math.min(1, random())) * exponentialCeiling);
    const retryDelay = retryAfter === null ? jitteredBackoff : retryAfter;
    console.info("Retrying transient Gemini request", { attempt, nextAttempt: attempt + 1, maxAttempts: MAX_ATTEMPTS, status: response.status, delayMs: retryDelay });
    await sleep(retryDelay);
  }
  let result;
  try {
    result = JSON.parse(successPayload?.choices?.[0]?.message?.content);
  } catch {
    throw new VisionAnalysisError("The photo analysis service returned an unreadable result.", 502);
  }
  if (!result || typeof result.identified !== "boolean") {
    throw new VisionAnalysisError("The vision service returned an invalid analysis response. Try another photo.", 502);
  }
  if (result.identified === false || !Array.isArray(result.items) || !result.items.length) {
    throw new VisionAnalysisError("No food could be identified in this photo. Try a clearer image.", 422);
  }
  const items = result.items.filter(item => typeof item?.name === "string" && item.name.trim())
    .map(item => ({
      name: item.name.trim().slice(0, 120),
      ingredients: Array.isArray(item.ingredients) ? item.ingredients.filter(value => typeof value === "string").map(value => value.slice(0, 100)) : [],
    }));
  const positive = value => typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
  const nutrition = Object.fromEntries(NUTRIENTS.map(key => [key, positive(result.nutrition?.[key])]));
  if (!items.length || nutrition.calories === null || !positive(result.portionGrams) || result.portionGrams > 10000) {
    throw new VisionAnalysisError("The service could not estimate this food and portion. Try another photo.", 422);
  }
  return { items, portionGrams: result.portionGrams, nutrition, notes: typeof result.notes === "string" ? result.notes.slice(0, 500) : "" };
}
