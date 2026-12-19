// Helper functions for TTL string manipulation

/**
 * Escape special characters in TTL strings
 * Handles quotes, backslashes, newlines, carriage returns, and tabs
 * @param {string} str - Input string to escape
 * @returns {string} - Escaped string safe for TTL
 */
export function escapeTTLString(str) {
  if (!str) return '';
  return str
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\t/g, '\\t');
}

/**
 * Whether a line ends its statement: with string literals and IRIs blanked out,
 * and a trailing comment dropped, the last character is the full stop. Looking at
 * the whole line instead dropped an entity whose closing literal contains ";" and
 * closed one early on `<https://x.nl/a> ,` (#258).
 * @param {string} line
 * @returns {boolean}
 */
export const endsStatement = (line) =>
  /\.$/.test(
    line
      .replace(/"(?:[^"\\]|\\.)*"/g, '""')
      .replace(/<[^>\s]*>/g, '<>')
      .replace(/#.*$/, '')
      .trimEnd()
  );

/**
 * Encode URI components for TTL URIs
 * Currently handles spaces, can be extended for other characters
 * @param {string} str - Input string to encode
 * @returns {string} - URI-encoded string
 */
export function encodeURIComponentTTL(str) {
  if (!str) return '';
  return str.replace(/ /g, '%20');
}

/**
 * Sanitize a string for use as a filename
 * Removes or replaces characters that are invalid in filenames
 * @param {string} str - Input string
 * @returns {string} - Sanitized filename
 */
export function sanitizeFilename(str) {
  if (!str) return 'service';
  return str
    .replace(/%20/g, '-')
    .replace(/\s+/g, '-')
    .replace(/[^a-zA-Z0-9-_]/g, '');
}

/**
 * Sanitize ruleIdPath to create a unique, URL-safe identifier
 * Converts: "BWBR0015703_2026-01-01_0, Artikel 20, lid 1, onderdeel a."
 * To: "BWBR0015703_2026-01-01_0_Artikel-20_lid-1_onderdeel-a"
 *
 * @param {string} ruleIdPath - Full hierarchical path from CPRMV
 * @returns {string} - URL-safe identifier
 */
export function sanitizeRuleIdPath(ruleIdPath) {
  if (!ruleIdPath) return 'incomplete';

  return ruleIdPath
    .replace(/,\s*/g, '_') // Replace ", " with "_"
    .replace(/\s+/g, '-') // Replace spaces with "-"
    .replace(/\./g, '') // Remove periods
    .replace(/[()]/g, '') // Remove parentheses
    .replace(/:/g, '-') // Replace colons with "-"
    .replace(/_+/g, '_') // Collapse multiple underscores
    .replace(/-+/g, '-') // Collapse multiple hyphens
    .replace(/^[-_]+|[-_]+$/g, ''); // Trim leading/trailing separators
}

/**
 * Make a string safe to use inside a Turtle IRI reference (`<...>`): replace runs
 * of whitespace with a single underscore (readable, and round-trips cleanly through
 * the lenient importer), and percent-encode the few remaining characters that are
 * illegal in an IRI reference (`<>"{}|^\`\\`). Structural characters (scheme, `/`,
 * `:`, `#`, `?`) are left intact, so it is safe for both full IRIs and single path
 * segments. Idempotent: re-running on already-sanitized input is a no-op.
 *
 * @param {string} iri - URI or path segment
 * @returns {string} - IRI-safe string
 */
export function sanitizeIri(iri) {
  return String(iri ?? '')
    .replace(/\s+/g, '_')
    .replace(
      /[<>"{}|^`\\]/g,
      (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`
    );
}

/**
 * Format a date string for TTL xsd:date format
 * @param {string} dateStr - Date string (YYYY-MM-DD format expected)
 * @returns {string} - Formatted date with xsd:date type
 */
export function formatTTLDate(dateStr) {
  if (!dateStr) return null;
  return `"${dateStr}"^^xsd:date`;
}

/**
 * Format a value as TTL literal with optional language tag
 * @param {string} value - The value to format
 * @param {string} language - Optional language tag (e.g., 'nl', 'en')
 * @returns {string} - Formatted TTL literal
 */
export function formatTTLLiteral(value, language = null) {
  if (!value) return null;
  const escaped = escapeTTLString(value);
  if (language) {
    return `"${escaped}"@${language}`;
  }
  return `"${escaped}"`;
}

/**
 * Format a URI for TTL output
 * @param {string} uri - The URI to format
 * @returns {string} - URI wrapped in angle brackets
 */
export function formatTTLUri(uri) {
  if (!uri) return null;
  return `<${uri}>`;
}

/**
 * Check if a string is a valid URI
 * @param {string} str - String to check
 * @returns {boolean} - True if string starts with http:// or https://
 */
export function isValidUri(str) {
  if (!str) return false;
  return str.startsWith('http://') || str.startsWith('https://');
}

/**
 * Build a URI for an organization
 * If the identifier is already a full URI, return it as-is
 * Otherwise, construct a URI using the base path
 * @param {string} identifier - Organization identifier or full URI
 * @param {string} basePath - Base path for constructing URIs
 * @returns {string} - Complete URI
 */
export function buildResourceUri(
  identifier,
  basePath = 'https://regels.overheid.nl/organizations/'
) {
  if (!identifier) return null;

  // If it's already a full URI, use it directly
  if (isValidUri(identifier)) {
    return identifier;
  }

  // Otherwise, construct the URI with encoding
  return `${basePath}${encodeURIComponentTTL(identifier)}`;
}
