  const WATCH_CANDIDATE_WORKFLOW_STATES = ["ready", "review", "duplicate", "submitted", "handled", "rejected"];
  function cleanText(value) {
    return String(value ?? "")
      .replace(/\s+/g, " ")
      .trim();
  }
  function normalizeUrlValue(value) {
    const raw = cleanText(value);
    return /^https?:\/\//i.test(raw) ? raw : "";
  }
  function normalizeWatchPersistenceUrl(value) {
    const raw = normalizeUrlValue(value);
    if (!raw) return "";
    try {
      const parsed = new URL(raw);
      parsed.hash = "";
      parsed.hostname = parsed.hostname.toLowerCase();
      if ((parsed.protocol === "https:" && parsed.port === "443") || (parsed.protocol === "http:" && parsed.port === "80")) {
        parsed.port = "";
      }
      return parsed.toString().replace(/\/$/, "");
    } catch {
      return "";
    }
  }
  function normalizeIsoDate(value) {
    const match = String(value || "").match(/^(20[0-9]{2})-[0-9]{2}-[0-9]{2}$/);
    return match ? match[0] : "";
  }
  function normalizeForCompare(value) {
    return cleanText(value)
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }
  async function createWatchPersistenceHash(namespace, value) {
    if (!globalThis.crypto?.subtle || typeof TextEncoder !== "function") {
      throw new Error("Calcul d’identité indisponible");
    }
    const bytes = new TextEncoder().encode(String(value || ""));
    const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
    const hex = [...new Uint8Array(digest)]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
    return `${namespace}:${hex}`;
  }
  function isUuid(value) {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value || "");
  }
  function normalizeControlledImportTimestamp(value) {
    if (!value) return "";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "" : date.toISOString();
  }
export   async function buildWatchCandidatePersistencePayload(item, workflowStatus = getControlledImportCandidateWorkflow(item)) {
    const originUrl = cleanText(item?.origin_url || item?.sourceUrl || item?.officialUrl);
    const canonicalUrl = normalizeWatchPersistenceUrl(
      item?.canonical_origin_url || item?.canonicalOriginUrl || originUrl
    );
    const title = cleanText(item?.title);
    const startDate = normalizeIsoDate(item?.start_date || item?.startDate || item?.date || "");
    const city = cleanText(item?.city);
    if (!canonicalUrl || !title || !/^20[0-9]{2}-[0-9]{2}-[0-9]{2}$/.test(startDate) || !city) {
      return null;
    }

    const identitySeed = [
      canonicalUrl,
      normalizeForCompare(title),
      startDate,
      normalizeForCompare(city)
    ].join("|");
    const identityKey = cleanText(item?.identity_key || item?.identityKey) ||
      await createWatchPersistenceHash("legacy-watch-v2", identitySeed);
    const payload = {
      identity_key: identityKey,
      origin_url: originUrl || canonicalUrl,
      canonical_origin_url: canonicalUrl,
      official_url: cleanText(item?.official_url || item?.officialUrl) || null,
      title,
      type: cleanText(item?.type) || null,
      start_date: startDate,
      end_date: normalizeIsoDate(item?.end_date || item?.endDate) || null,
      city,
      country: cleanText(item?.country) || null,
      venue: cleanText(item?.venue) || null,
      address: cleanText(item?.address) || null,
      description: cleanText(item?.description) || null,
      image_url: cleanText(item?.image_url || item?.imageUrl) || null,
      workflow_status: WATCH_CANDIDATE_WORKFLOW_STATES.includes(workflowStatus) ? workflowStatus : "review"
    };

    const duplicateEventId = item?.duplicate_event_id || item?.duplicateEventId;
    const submittedEventId = item?.submitted_event_id || item?.submittedEventId;
    if (isUuid(duplicateEventId)) payload.duplicate_event_id = duplicateEventId;
    if (isUuid(submittedEventId)) payload.submitted_event_id = submittedEventId;

    const lastSeenAt = normalizeControlledImportTimestamp(
      item?.last_seen_at || item?.lastSeenAt || item?.handledAt
    );
    if (lastSeenAt) payload.last_seen_at = lastSeenAt;
    return payload;
  }