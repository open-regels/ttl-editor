import { useEffect, useMemo, useState } from 'react';

import { getConfig } from '../config';
import { iknowMappings } from '../config/iknow-mappings';
import {
  createDefaultService,
  DEFAULT_COST,
  DEFAULT_LEGAL_RESOURCE,
  DEFAULT_ORGANIZATION,
  DEFAULT_OUTPUT,
  EMPTY_DMN_DATA,
} from '../utils';
import { fetchAllRonlConcepts } from '../utils/ronlHelper';
import { EMPTY_RULE_VERSIONS } from '../utils/ruleVersions';
import { fetchPublishTarget, fetchReadTarget, loadTriplyDBConfig } from '../utils/triplydbHelper';

export const useEditorState = () => {
  // Service state
  const [service, setService] = useState(createDefaultService);

  // Organization state
  const [organization, setOrganization] = useState(DEFAULT_ORGANIZATION);

  // Legal Resource state
  const [legalResource, setLegalResource] = useState(DEFAULT_LEGAL_RESOURCE);

  const [ronlAnalysis, setRonlAnalysis] = useState('');
  const [ronlMethod, setRonlMethod] = useState('');

  // Temporal Rules state
  const [temporalRules, setTemporalRules] = useState([]);

  // Parameters state
  const [parameters, setParameters] = useState([]);

  // CPRMV Rules state
  const [cprmvRules, setCprmvRules] = useState([]);

  // Concepts state
  const [concepts, setConcepts] = useState([]);

  // Cost state
  const [cost, setCost] = useState(DEFAULT_COST);

  // Output state
  const [output, setOutput] = useState(DEFAULT_OUTPUT);

  // DMN state
  const [dmnData, setDmnData] = useState({
    fileName: '',
    content: '',
    decisionKey: '',
    deployed: false,
    deploymentId: null,
    deployedAt: null,
    apiEndpoint: `${getConfig().operatonUrl}/engine-rest`,
    lastTestResult: null,
    lastTestTimestamp: null,
    testBody: null,
    importedDmnBlocks: null, // Raw TTL blocks (string)
    isImported: false, // Flag to disable DMN tab

    // Ensure validation fields always have string defaults (not undefined)
    validationStatus: 'not-validated',
    validatedBy: '',
    validatedAt: '',
    validationNote: '',
  });

  // The published versions of the rules, with the notes on the one being edited
  const [ruleVersions, setRuleVersions] = useState(EMPTY_RULE_VERSIONS);

  // Vendor state - Blueriq as a first
  const [vendorService, setVendorService] = useState({
    selectedVendor: '',
    contact: {
      organizationName: '',
      contactPerson: '',
      email: '',
      phone: '',
      website: '',
      logo: '',
    },
    serviceNotes: '',
    technical: {
      serviceUrl: '',
      license: '',
      accessType: 'fair-use',
    },
    certification: {
      status: 'not-certified',
      certifiedBy: '',
      certifiedAt: '',
      certificationNote: '',
    },
  });

  // iKnow state
  const [iknowMappingConfig, setIknowMappingConfig] = useState({ mappings: {} });
  // Seeded directly rather than assigned by an effect on mount: iknowMappings is
  // a static import, so there is nothing to synchronise and an effect only
  // guaranteed a second render with the real value.
  const [availableIKnowMappings, setAvailableIKnowMappings] = useState(iknowMappings);

  // TriplyDB configuration state (NEW)
  const [triplyDBConfig, setTriplyDBConfig] = useState(() => loadTriplyDBConfig());

  // Where the LDE backend publishes to, without the token (#234). The editor
  // keeps only the dataset name; the "required services" picker needs the base
  // URL and account too, to build its SPARQL URL. Null while unknown, or when
  // the backend has no publish target: the picker then shows unconfigured.
  const [publishTarget, setPublishTarget] = useState(null);
  useEffect(() => {
    let cancelled = false;
    fetchPublishTarget().then((target) => {
      if (!cancelled) setPublishTarget(target);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const pickerConfig = useMemo(
    () =>
      publishTarget
        ? { ...publishTarget, dataset: triplyDBConfig.dataset }
        : { dataset: triplyDBConfig.dataset },
    [publishTarget, triplyDBConfig.dataset]
  );

  // RONL concepts — fetched once on App mount, consumed by LegalTab and VendorTab
  const [ronlAnalysisConcepts, setRonlAnalysisConcepts] = useState([]);
  const [ronlMethodConcepts, setRonlMethodConcepts] = useState([]);
  const [ronlConceptsLoading, setRonlConceptsLoading] = useState(false);
  // Whether the RONL vocabulary fetch failed — not a message.
  //
  // One fetch populates two tabs: Legal calls the results "concepts", Vendor
  // calls them "vendors". A single sentence stored here was shown verbatim in
  // both, so the Vendor tab reported a failure to load "concepts" directly
  // above its own "Loading vendors from TriplyDB..." line. Each tab now words
  // its own message and this only says whether there is one to show.
  const [ronlConceptsFailed, setRonlConceptsFailed] = useState(false);
  // The backend has no TriplyDB configured, so there was nothing to ask. Not a
  // failure: the tabs word it differently. Reads can be on while publishing is
  // off, so this does not share the publish-target effect.
  const [ronlConceptsUnconfigured, setRonlConceptsUnconfigured] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const loadConcepts = async () => {
      setRonlConceptsLoading(true);
      setRonlConceptsFailed(false);
      setRonlConceptsUnconfigured(false);

      try {
        const target = await fetchReadTarget();
        if (cancelled) return;
        if (!target) {
          setRonlConceptsUnconfigured(true);
          return;
        }
        const { analysisConcepts, methodConcepts } = await fetchAllRonlConcepts(
          target.endpoints.ronl
        );
        if (cancelled) return;
        setRonlAnalysisConcepts(analysisConcepts);
        setRonlMethodConcepts(methodConcepts);
        console.log('Loaded RONL concepts:', {
          analysis: analysisConcepts.length,
          method: methodConcepts.length,
        });
      } catch (error) {
        if (cancelled) return;
        console.error('Failed to load RONL concepts:', error);
        setRonlConceptsFailed(true);
      } finally {
        if (!cancelled) setRonlConceptsLoading(false);
      }
    };

    loadConcepts();
    return () => {
      cancelled = true;
    };
  }, []);

  // Clear all data
  const clearAllData = () => {
    setService(createDefaultService());
    setOrganization(DEFAULT_ORGANIZATION);
    setLegalResource(DEFAULT_LEGAL_RESOURCE);
    setRonlAnalysis('');
    setRonlMethod('');
    setTemporalRules([]);
    setParameters([]);
    setCprmvRules([]);
    setConcepts([]);
    setCost(DEFAULT_COST);
    setOutput(DEFAULT_OUTPUT);
    setRuleVersions(EMPTY_RULE_VERSIONS);
    setDmnData({
      ...EMPTY_DMN_DATA,
      // Clear All returns the tab to its first-run default rather than blank.
      apiEndpoint: `${getConfig().operatonUrl}/engine-rest`,
    });
    setVendorService({
      selectedVendor: '',
      contact: {
        organizationName: '',
        contactPerson: '',
        email: '',
        phone: '',
        website: '',
        logo: '',
      },
      serviceNotes: '',
      technical: {
        serviceUrl: '',
        license: '',
        accessType: 'fair-use',
      },
      certification: {
        status: 'not-certified',
        certifiedBy: '',
        certifiedAt: '',
        certificationNote: '',
      },
    });
    setIknowMappingConfig({ mappings: {} });
    // Note: We don't clear TriplyDB config on clear all
  };

  return {
    // Service
    service,
    setService,
    // Organization
    organization,
    setOrganization,
    // Legal Resource
    legalResource,
    setLegalResource,
    // Legal Analysis and Method
    ronlAnalysis,
    setRonlAnalysis,
    ronlMethod,
    setRonlMethod,
    // Temporal Rules
    temporalRules,
    setTemporalRules,
    // Parameters
    parameters,
    setParameters,
    // CPRMV Rules
    cprmvRules,
    setCprmvRules,
    // Cost
    cost,
    setCost,
    // Output
    output,
    setOutput,
    // DMN
    dmnData,
    setDmnData,
    ruleVersions,
    setRuleVersions,
    concepts,
    setConcepts,
    // Vendor
    vendorService,
    setVendorService,
    // iKnow
    iknowMappingConfig,
    setIknowMappingConfig,
    availableIKnowMappings,
    setAvailableIKnowMappings,
    // TriplyDB (NEW)
    triplyDBConfig,
    setTriplyDBConfig,
    pickerConfig,
    // RONL concepts
    ronlAnalysisConcepts,
    ronlMethodConcepts,
    ronlConceptsLoading,
    ronlConceptsFailed,
    ronlConceptsUnconfigured,
    // Actions
    clearAllData,
  };
};
