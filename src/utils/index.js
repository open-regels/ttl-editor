// Export all utility functions from a single location
// Usage: import { escapeTTLString, DEFAULT_SERVICE } from "./utils"

// Constants and defaults
export {
  BASE_URIS,
  CONFIDENCE_LEVELS,
  CPRMV_RULE_BASE,
  createDefaultService,
  CURRENCY_OPTIONS,
  DEFAULT_COST,
  DEFAULT_CPRMV_RULE,
  DEFAULT_LEGAL_RESOURCE,
  DEFAULT_ORGANIZATION,
  DEFAULT_OUTPUT,
  DEFAULT_PARAMETER,
  DEFAULT_SERVICE,
  DEFAULT_TEMPORAL_RULE,
  EMPTY_DMN_DATA,
  LANGUAGE_OPTIONS,
  SECTOR_OPTIONS,
  TTL_NAMESPACES,
  UNIT_OPTIONS,
} from './constants';

// TTL string helpers
export {
  buildResourceUri,
  encodeURIComponentTTL,
  escapeTTLString,
  formatTTLDate,
  formatTTLLiteral,
  formatTTLUri,
  isValidUri,
  sanitizeFilename,
  sanitizeIri,
  sanitizeRuleIdPath,
} from './ttlHelpers';

// Validation functions
export {
  isValidDate,
  validateForm,
  validateLegalResource,
  validateOrganization,
  validateParameter,
  validateService,
  validateTemporalRule,
} from './validators';

// iKnow parser utilities
export {
  applyMapping,
  extractValue,
  getAvailableFields,
  parseCognitatieAnnotation,
  parseIKnowXML,
  parseSemanticsExport,
} from './iknowParser';

// TriplyDB helpers
export {
  fetchPublishTarget,
  fetchReadTarget,
  loadTriplyDBConfig,
  publishToTriplyDB,
  saveTriplyDBConfig,
  testTriplyDBConnection,
  validateTriplyDBConfig,
} from './triplydbHelper';
