import './App.css';

import {
  AlertCircle,
  BookOpen,
  Building2,
  CheckCircle,
  Clock,
  Cloud,
  Database,
  Download,
  FileText,
  FileUp,
  History,
  Plus,
  Scale,
  Trash2,
  Upload,
} from 'lucide-react';
import { lazy, Suspense, useMemo, useState } from 'react';

import LockedAction from './components/LockedAction';
import PreviewPanel from './components/PreviewPanel';
import PublishDialog from './components/PublishDialog';
import SignInMenu from './components/SignInMenu';
import {
  ConceptsTab,
  LegalTab,
  OrganizationTab,
  ParametersTab,
  RulesTab,
  ServiceTab,
} from './components/tabs';
import {
  useConceptsHandlers,
  useCprmvRulesHandlers,
  useParametersHandlers,
  useTemporalRulesHandlers,
} from './hooks/useArrayHandlers';
import { useDsoImport } from './hooks/useDsoImport';
import { useEditorState } from './hooks/useEditorState';
import { sanitizeFilename, validateForm } from './utils';
import { flattenCprmvRules } from './utils/cprmvImport';
import { buildServiceUri, validateDMNData } from './utils/dmnHelpers';
import { handleTTLImport } from './utils/importHandler';
import { prepareRuleVersions } from './utils/publishRuleVersions';
import { mergeRuleVersions, ownRuleVersion, todayIso } from './utils/ruleVersions';
import { buildGraphIRI, publishToTriplyDB, saveTriplyDBConfig } from './utils/triplydbHelper';
import { generateTTL } from './utils/ttlGenerator';

// Heavy tabs, fetched on first use rather than shipped in the entry chunk.
//
// These four carry most of the bundle. ChangelogTab and CPRMVTab each import a
// large build-time JSON blob — changelog.json (~158 kB, and it grows with every
// release) and cprmv-example.json (~69 kB). DMNTab and VendorTab are the two
// largest components, and VendorTab pulls IKnowMappingTab along with it.
//
// The lazy() call alone does nothing: these four are also absent from
// ./components/tabs for this to have any effect, because a static re-export
// there pins the module into the entry chunk regardless. See that file, and
// no-eager-tabs.test.js, which guards both halves.
const ChangelogTab = lazy(() => import('./components/tabs/ChangelogTab'));
const CPRMVTab = lazy(() => import('./components/tabs/CPRMVTab'));
const DMNTab = lazy(() => import('./components/tabs/DMNTab'));
const VendorTab = lazy(() => import('./components/tabs/VendorTab'));

function App() {
  // Set states
  const {
    service,
    setService,
    organization,
    setOrganization,
    legalResource,
    setLegalResource,
    ronlAnalysis,
    setRonlAnalysis,
    ronlMethod,
    setRonlMethod,
    temporalRules,
    setTemporalRules,
    parameters,
    setParameters,
    cprmvRules,
    setCprmvRules,
    concepts,
    setConcepts,
    cost,
    setCost,
    output,
    setOutput,
    dmnData,
    setDmnData,
    ruleVersions,
    setRuleVersions,
    vendorService,
    setVendorService,
    iknowMappingConfig,
    setIknowMappingConfig, // ← used by IKnowMappingTab
    availableIKnowMappings, // ← passed to IKnowMappingTab
    // setAvailableIKnowMappings! ← Not needed in App.js
    triplyDBConfig,
    setTriplyDBConfig,
    pickerConfig,
    ronlAnalysisConcepts,
    ronlMethodConcepts,
    ronlConceptsLoading,
    ronlConceptsFailed,
    ronlConceptsUnconfigured,
    clearAllData,
  } = useEditorState();

  // These are UI-specific, not moved to hook
  const [activeTab, setActiveTab] = useState('service');

  // Tabs opened at least once this session.
  //
  // Only DMNTab reads this, and only because it stays mounted while hidden (see
  // its render site). Being lazy, it must not render before its first visit —
  // otherwise React resolves the import on mount and the chunk ships on every
  // page load anyway. "Has it ever been open" is exactly that condition.
  //
  // Updated from the tab button's click handler rather than an effect. An effect
  // watching activeTab would be a setState-in-effect cascade, which is the shape
  // issue #87 removed from this file.
  const [visitedTabs, setVisitedTabs] = useState(() => new Set(['service']));

  const openTab = (tab) => {
    setActiveTab(tab);
    setVisitedTabs((visited) => (visited.has(tab) ? visited : new Set(visited).add(tab)));
  };
  const [showPreviewPanel, setShowPreviewPanel] = useState(false);
  // CPRMV vocabulary version that preview, download and publish target.
  // '0.4.1' = RuleSet/hasPart model; '0.3.2' = flat cprmv:Rule + cprmv:Dataset.
  const [cprmvVersion, setCprmvVersion] = useState('0.4.1');
  const [importStatus, setImportStatus] = useState({
    show: false,
    success: false,
    message: '',
  });
  const [showClearDialog, setShowClearDialog] = useState(false);

  // ADD: Array handlers using custom hooks
  const {
    handleAdd: addTemporalRule,
    handleUpdateField: updateTemporalRule,
    handleRemove: removeTemporalRule,
  } = useTemporalRulesHandlers(temporalRules, setTemporalRules);

  const {
    handleAdd: addParameter,
    handleUpdateField: updateParameter,
    handleRemove: removeParameter,
  } = useParametersHandlers(parameters, setParameters);

  const {
    handleAdd: addCPRMVRule,
    handleUpdateField: updateCPRMVRule,
    handleRemove: removeCPRMVRule,
  } = useCprmvRulesHandlers(cprmvRules, setCprmvRules);

  const { handleUpdateField: updateConcept, handleRemove: removeConcept } = useConceptsHandlers(
    concepts,
    setConcepts
  );

  // The version that the DMN in the editor is, from its version tag
  const ownVersion = useMemo(() => ownRuleVersion(dmnData, ruleVersions), [dmnData, ruleVersions]);

  // The list as a publish would leave it, for the preview and the download. Left
  // out while this version cannot be published, for instance before its deployment.
  const draftRuleVersionList = () => {
    if (!ownVersion) return undefined;
    try {
      return mergeRuleVersions(ruleVersions, ownVersion, todayIso());
    } catch {
      return undefined;
    }
  };

  // Helper to build state object for TTL generator
  const buildStateForTTL = (ruleVersionList = draftRuleVersionList()) => ({
    ruleVersionList,
    service, // ← Use destructured variable
    organization, // ← Use destructured variable
    legalResource,
    ronlAnalysis,
    ronlMethod,
    temporalRules,
    parameters,
    cprmvRules,
    cost,
    output,
    dmnData,
    concepts,
    vendorService,
    cprmvVersion,
  });

  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState(''); // 'success' | 'warning' | 'error' | 'info'
  const [publishingState, setPublishingState] = useState(null);

  // state variables for Publish dialog
  const [showPublishDialog, setShowPublishDialog] = useState(false);
  // Bumped by Clear All to remount the DMN tab (see handleClearAll).
  const [dmnTabGeneration, setDmnTabGeneration] = useState(0);

  // Consume the DSO → DMN deep-link handoff from the Linked Data Explorer.
  // Prefills DMN/Service/Organization tabs from ?dsoImport=dmn&… and reuses the
  // existing message banner for status. Deploy + publish stay in the normal flow.
  // It gets openTab, not setActiveTab: switching to the DMN tab has to count as
  // a visit, or the lazy DMN tab is marked active but never rendered.
  useDsoImport({
    setDmnData,
    setService,
    setOrganization,
    setActiveTab: openTab,
    notify: ({ type, message: text }) => {
      setMessage(text);
      setMessageType(type);
    },
  });

  // Helper to get TTL content
  const getTTLContent = () => generateTTL(buildStateForTTL());

  const downloadTTL = async () => {
    const ttl = getTTLContent();
    const suggestedName =
      sanitizeFilename(service.name || service.identifier || 'service') + '.ttl';

    // Check if File System Access API is supported (Chrome, Edge, Opera)
    if ('showSaveFilePicker' in window) {
      try {
        // Show native Save As dialog
        const fileHandle = await window.showSaveFilePicker({
          suggestedName: suggestedName,
          types: [
            {
              description: 'Turtle RDF Files',
              accept: {
                'text/turtle': ['.ttl'],
              },
            },
          ],
        });

        // Create a writable stream
        const writable = await fileHandle.createWritable();

        // Write the TTL content
        await writable.write(ttl);

        // Close the file
        await writable.close();

        // Success message
        setMessage(`File saved successfully as ${fileHandle.name}`);
        setMessageType('success');
        setTimeout(() => {
          setMessage('');
          setMessageType('');
        }, 5000);
      } catch (error) {
        // User cancelled or error occurred
        if (error.name !== 'AbortError') {
          console.error('Error saving file:', error);
          setMessage('Error saving file. Using fallback download...');
          setMessageType('warning');

          // Fallback to traditional download
          fallbackDownload(ttl, suggestedName);

          setTimeout(() => {
            setMessage('');
            setMessageType('');
          }, 5000);
        }
        // If AbortError, user cancelled - do nothing
      }
    } else {
      // Browser doesn't support File System Access API
      // Use traditional download
      fallbackDownload(ttl, suggestedName);
    }
  };

  // Helper function for traditional download (fallback)
  const fallbackDownload = (content, filename) => {
    const blob = new Blob([content], { type: 'text/turtle' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (event) => {
    const setters = {
      setService,
      setOrganization,
      setLegalResource,
      setRonlAnalysis,
      setRonlMethod,
      setTemporalRules,
      setParameters,
      setCprmvRules,
      setConcepts,
      setCost,
      setOutput,
      setDmnData,
      setIknowMappingConfig,
      setVendorService,
      setRuleVersions,
    };

    handleTTLImport(event, setters, setImportStatus);

    // Reset the file input so the same file can be imported again
    event.target.value = null;
  };

  // Handle iKnow XML import with mapping
  const handleIKnowImport = (mappedData) => {
    try {
      // Populate tabs from mapped data
      if (mappedData.service) {
        setService((prev) => ({ ...prev, ...mappedData.service }));
      }
      if (mappedData.organization) {
        setOrganization((prev) => ({ ...prev, ...mappedData.organization }));
      }
      if (mappedData.legal) {
        setLegalResource((prev) => ({ ...prev, ...mappedData.legal }));
      }
      if (mappedData.rules && mappedData.rules.length > 0) {
        setTemporalRules(mappedData.rules);
      }
      if (mappedData.parameters && mappedData.parameters.length > 0) {
        setParameters(mappedData.parameters);
      }

      // Show success message
      setImportStatus({
        show: true,
        success: true,
        message: 'iKnow data imported successfully! Fields have been populated.',
      });
      setTimeout(() => setImportStatus({ show: false, success: false, message: '' }), 5000);

      // Switch to service tab to show results
      setActiveTab('service');
    } catch (error) {
      setImportStatus({
        show: true,
        success: false,
        message: error.message || 'Failed to import iKnow data.',
      });
      setTimeout(() => setImportStatus({ show: false, success: false, message: '' }), 5000);
    }
  };

  // Handle JSON import for CPRMV tab only
  const handleImportJSON = (event) => {
    const file = event.target.files[0];
    if (!file) return;

    if (!file.name.endsWith('.json')) {
      setImportStatus({
        show: true,
        success: false,
        message: 'Please select a .json file',
      });
      setTimeout(() => setImportStatus({ show: false, success: false, message: '' }), 4000);
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const content = e.target.result;
        const jsonData = JSON.parse(content);

        // Accepts the CPRMV 0.4.1 API shape (array of RuleSet objects with nested
        // hasPart maps) as well as legacy flat-array exports. flattenCprmvRules
        // walks and flattens both into the editor's flat rule model.
        const mappedRules = flattenCprmvRules(jsonData);

        if (mappedRules.length === 0) {
          throw new Error('No CPRMV rules found in the JSON file.');
        }

        setCprmvRules(mappedRules);

        setImportStatus({
          show: true,
          success: true,
          message: `Successfully imported ${mappedRules.length} CPRMV rules from JSON!`,
        });

        setTimeout(() => setImportStatus({ show: false, success: false, message: '' }), 5000);
      } catch (error) {
        setImportStatus({
          show: true,
          success: false,
          message: error.message || 'Failed to import JSON file.',
        });
        setTimeout(() => setImportStatus({ show: false, success: false, message: '' }), 5000);
      }
    };

    reader.onerror = () => {
      setImportStatus({
        show: true,
        success: false,
        message: 'Error reading file. Please try again.',
      });
      setTimeout(() => setImportStatus({ show: false, success: false, message: '' }), 4000);
    };

    reader.readAsText(file);
    event.target.value = '';
  };

  // Clear all data
  const handleClearAll = () => {
    // 1. Clear data (delegated to hook)
    clearAllData();
    // The DMN tab stays mounted while hidden and keeps the loaded file in its
    // own state, so clearing dmnData alone leaves it showing. A new key
    // remounts it empty.
    setDmnTabGeneration((n) => n + 1);

    // 2. UI updates (stays in App.js)
    setShowClearDialog(false);
    setImportStatus({
      show: true,
      success: true,
      message: 'All fields have been cleared successfully!',
    });
    setTimeout(() => setImportStatus({ show: false, success: false, message: '' }), 4000);
    setActiveTab('service');
  };

  // Validate form
  const handleValidate = () => {
    const { isValid, errors } = validateForm({
      service,
      organization,
      legalResource,
      ronlAnalysis,
      ronlMethod,
      temporalRules,
      parameters,
      vendorService,
    });

    // DMN validation
    const dmnValidation = validateDMNData(dmnData);
    if (!dmnValidation.valid) {
      errors.push(...dmnValidation.errors.map((err) => `DMN: ${err}`));
    }

    if (!isValid) {
      alert('Validation errors:\n' + errors.join('\n'));
    } else {
      alert('✅ Validation successful! All required fields are filled correctly.');
    }
  };

  // Returns progress updates for the dialog to display

  const handlePublish = async (config) => {
    // Don't close dialog immediately - keep it open for progress display
    // setShowPublishDialog(false); // ← Remove this line if it exists

    // Initialize publishing state
    setPublishingState({
      isPublishing: true,
      currentStep: 'validating',
      progress: 0,
      stepStatus: 'loading',
      error: null,
    });

    try {
      // Step 1: Validate form (0-20%)
      setPublishingState({
        isPublishing: true,
        currentStep: 'Validating form...',
        progress: 10,
        stepStatus: 'loading',
        error: null,
      });

      const { isValid, errors } = validateForm({
        service,
        organization,
        legalResource,
        ronlAnalysis,
        ronlMethod,
        temporalRules,
        parameters,
      });

      const dmnValidation = validateDMNData(dmnData);
      if (!dmnValidation.valid) {
        errors.push(...dmnValidation.errors.map((err) => `DMN: ${err}`));
      }

      if (!isValid || !dmnValidation.valid) {
        setPublishingState({
          isPublishing: false,
          currentStep: 'Validation failed',
          progress: 0,
          stepStatus: 'error',
          error: errors.join(', '),
        });

        setMessage(`Validation failed: ${errors.join(', ')}`);
        setMessageType('error');

        // Close dialog after 5 seconds
        setTimeout(() => {
          setShowPublishDialog(false);
          setPublishingState(null);
        }, 5000);

        // Clear message after 8 seconds
        setTimeout(() => {
          setMessage('');
          setMessageType('');
        }, 8000);

        return;
      }

      // Step 2: Check the versions that the dataset holds (20-30%)
      setPublishingState({
        isPublishing: true,
        currentStep: 'Checking published versions...',
        progress: 20,
        stepStatus: 'loading',
        error: null,
      });

      const { list: ruleVersionList, warning: versionsWarning } = await prepareRuleVersions({
        config: { ...pickerConfig, dataset: config.dataset },
        serviceUri: buildServiceUri(service.identifier),
        own: ownVersion,
        state: ruleVersions,
        cprmvVersion,
      });

      // Step 3: Generate TTL (30-40%)
      setPublishingState({
        isPublishing: true,
        currentStep: 'Generating TTL...',
        progress: 30,
        stepStatus: 'loading',
        error: null,
      });

      const ttlContent = generateTTL(buildStateForTTL(ruleVersionList));

      if (!ttlContent || ttlContent.trim().length === 0) {
        setPublishingState({
          isPublishing: false,
          currentStep: 'TTL generation failed',
          progress: 0,
          stepStatus: 'error',
          error: 'Generated TTL content is empty',
        });

        setMessage('Cannot publish: Generated TTL content is empty.');
        setMessageType('error');

        setTimeout(() => {
          setShowPublishDialog(false);
          setPublishingState(null);
        }, 5000);

        setTimeout(() => {
          setMessage('');
          setMessageType('');
        }, 8000);

        return;
      }

      const filename = sanitizeFilename(service.identifier || service.name || 'service');

      // Step 4: Publish through the LDE backend (40-100%). Since #234 this is
      // one call, made as the signed-in author: the backend uploads the TTL and
      // the logos, syncs the service and logs who published. The editor holds
      // no TriplyDB token; it sends only the dataset the user chose.
      const graphIRI = buildGraphIRI({
        organizationIdentifier: organization.identifier,
        serviceIdentifier: service.identifier,
      });

      const logos = [];
      if (organization.logo && organization.logo.startsWith('data:')) {
        const orgId = organization.identifier.startsWith('http')
          ? organization.identifier.split('/').pop()
          : organization.identifier;
        logos.push({ fileName: `${orgId}_logo.png`, dataUrl: organization.logo });
      }
      if (vendorService.contact.logo && vendorService.contact.logo.startsWith('data:')) {
        // Vendor name from its URI, e.g. "Blueriq"
        const vendorName = vendorService.selectedVendor.split('/').pop();
        logos.push({
          fileName: `${vendorName}_vendor_logo.png`,
          dataUrl: vendorService.contact.logo,
        });
      }

      setPublishingState({
        isPublishing: true,
        currentStep: 'Publishing to TriplyDB...',
        progress: 60,
        stepStatus: 'loading',
        error: null,
      });

      const publishResult = await publishToTriplyDB({
        dataset: config.dataset,
        graph: graphIRI,
        filename,
        ttl: ttlContent,
        organization: organization.identifier,
        service: service.identifier,
        logos,
      });

      // A 200 without readable JSON is unconfirmed (#282). It is not a failure:
      // a proxy can answer a publish that worked that way (#336 in
      // linked-data-explorer). Nor is it a success: a host that is not the
      // backend, such as a misconfigured VITE_BACKEND_URL serving an HTML page,
      // answers the same, and nothing shows the graph went up. So say neither,
      // and keep no dataset choice that may not have been used.
      if (publishResult.answerUnreadable) {
        const unconfirmed =
          "The backend's answer could not be read, so it is unknown whether the graph reached TriplyDB. Check the dataset in TriplyDB before publishing again";
        setPublishingState({
          isPublishing: false,
          currentStep: 'Publish not confirmed',
          progress: 100,
          stepStatus: 'warning',
          error: unconfirmed,
        });
        setMessage(`Publish not confirmed: ${unconfirmed}.`);
        setMessageType('warning');

        setTimeout(() => {
          setShowPublishDialog(false);
          setPublishingState(null);
        }, 5000);
        setTimeout(() => {
          setMessage('');
          setMessageType('');
        }, 15000);
        return;
      }

      // The publish worked, so the dataset choice is worth keeping.
      const keptConfig = { dataset: config.dataset };
      saveTriplyDBConfig(keptConfig);
      setTriplyDBConfig(keptConfig);
      // A download now has the same list as the dataset.
      if (ruleVersionList) setRuleVersions((prev) => ({ ...prev, ...ruleVersionList }));

      // The graph is in TriplyDB once the call returns. What can still have
      // gone wrong is reported per part: the service sync, and each logo the
      // backend could not upload (#249). Each is a WARNING, not an error:
      // re-publishing the graph would not help.
      const failedLogos = (publishResult.logos ?? []).filter((logo) => !logo.ok);
      const warnings = [
        ...(versionsWarning ? [versionsWarning] : []),
        ...(publishResult.serviceUpdated
          ? []
          : [`Service update failed: ${publishResult.serviceError}`]),
        ...failedLogos.map((logo) => `Logo not uploaded: ${logo.fileName}`),
      ];

      if (warnings.length === 0) {
        setPublishingState({
          isPublishing: false,
          currentStep: 'Published successfully! ✓',
          progress: 100,
          stepStatus: 'success',
          error: null,
        });

        // Set success message under title (GREEN)
        setMessage(`Published successfully! View at: ${publishResult.url || 'TriplyDB'}`);
        setMessageType('success');

        // Close dialog after 2 seconds
        setTimeout(() => {
          setShowPublishDialog(false);
          setPublishingState(null);
        }, 2000);

        // Clear message after 10 seconds
        setTimeout(() => {
          setMessage('');
          setMessageType('');
        }, 10000);
      } else {
        const warningText = warnings.join('. ');
        setPublishingState({
          isPublishing: false,
          currentStep: 'Published with warning',
          progress: 100,
          stepStatus: 'warning',
          error: warningText,
        });

        // Set warning message under title (YELLOW/ORANGE)
        setMessage(
          `Published successfully! ${warningText}. View at: ${publishResult.url || 'TriplyDB'}`
        );
        setMessageType('warning');

        // Close dialog after 3 seconds
        setTimeout(() => {
          setShowPublishDialog(false);
          setPublishingState(null);
        }, 3000);

        // Clear message after 12 seconds
        setTimeout(() => {
          setMessage('');
          setMessageType('');
        }, 12000);
      }
    } catch (error) {
      console.error('Publish error:', error);

      setPublishingState({
        isPublishing: false,
        currentStep: 'Publish failed',
        progress: 0,
        stepStatus: 'error',
        error: error.message,
      });

      // Set error message under title (RED)
      setMessage(`Publish failed: ${error.message}`);
      setMessageType('error');

      // Close dialog after 5 seconds
      setTimeout(() => {
        setShowPublishDialog(false);
        setPublishingState(null);
      }, 5000);

      // Clear message after 8 seconds
      setTimeout(() => {
        setMessage('');
        setMessageType('');
      }, 8000);
    }
  };

  // Render functions

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 py-8 px-4">
      <div
        className={`grid ${showPreviewPanel ? 'grid-cols-[minmax(0,1fr),500px]' : 'grid-cols-1'} gap-4`}
      >
        {/* LEFT SIDE: Main Editor (all existing content) */}
        <div className="container mx-auto px-4 py-8 max-w-7xl">
          {/* Header */}
          <div className="bg-white rounded-lg shadow-lg p-6 mb-6">
            {/* Sign-in on its own line (#163 in linked-data-explorer), so the
                toolbar below keeps its width whatever the sign-in state. */}
            <div className="flex justify-end -mt-2 mb-2">
              <SignInMenu />
            </div>
            {/* Wraps when the editor column is narrow (the preview open below
                1600 px, #304): the title and the controls each take their own row,
                and the controls wrap among themselves, rather than run under the panel. */}
            <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
              <div className="flex items-center gap-3">
                {/* Replace FileText icon with turtle SVG */}
                <img src="/favicon.svg" alt="Turtle icon" className="w-10 h-10" />
                <div>
                  <h1 className="text-3xl font-bold text-gray-800">Core Public Service Editor</h1>
                  <p className="text-gray-600 text-sm">
                    Generate CPSV-AP compliant Terse RDF Triple Language files for government
                    services
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="file"
                  id="ttl-import"
                  accept=".ttl"
                  onChange={handleImportFile}
                  className="hidden"
                />
                <label
                  htmlFor="ttl-import"
                  className="flex items-center gap-2 px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 cursor-pointer shadow-md transition-colors whitespace-nowrap"
                >
                  <Upload size={20} />
                  Import TTL File
                </label>

                {/* CPRMV target version — applies to preview, download and publish.
                    Styled as a toolbar control matching the action buttons
                    (px-4 py-2, rounded-lg, shadow-md, solid colour, white text). */}
                <div
                  className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg shadow-md"
                  title="CPRMV vocabulary version for preview, export and publish"
                >
                  <label htmlFor="cprmv-version" className="text-sm font-semibold">
                    CPRMV
                  </label>
                  <select
                    id="cprmv-version"
                    value={cprmvVersion}
                    onChange={(e) => setCprmvVersion(e.target.value)}
                    className="text-sm font-medium bg-white text-gray-800 rounded px-2 py-1 border-0 cursor-pointer focus:outline-none focus:ring-2 focus:ring-white/60"
                  >
                    <option value="0.4.1">0.4.1</option>
                    <option value="0.3.2">0.3.2</option>
                  </select>
                </div>

                {/* Toggle Preview Button */}
                <button
                  onClick={() => setShowPreviewPanel(!showPreviewPanel)}
                  className={`flex items-center gap-2 px-4 py-2 rounded-lg shadow-md transition-colors whitespace-nowrap ${
                    showPreviewPanel
                      ? 'bg-green-600 text-white hover:bg-green-700'
                      : 'bg-gray-600 text-white hover:bg-gray-700'
                  }`}
                  title={showPreviewPanel ? 'Hide preview panel' : 'Show preview panel'}
                >
                  <FileUp size={20} />
                  {showPreviewPanel ? 'Hide Preview' : 'Show Preview'}
                </button>

                <button
                  onClick={() => setShowClearDialog(true)}
                  className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 shadow-md transition-colors whitespace-nowrap"
                  title="Clear all fields"
                >
                  <Trash2 size={20} />
                  Clear All
                </button>
              </div>
            </div>

            {/* Import Status Messages */}
            {/* Keep importStatus as-is */}
            {importStatus.show && (
              <div
                className={`mt-4 p-4 rounded-lg flex items-center gap-3 ${
                  importStatus.success
                    ? 'bg-green-50 border border-green-200'
                    : 'bg-red-50 border border-red-200'
                }`}
              >
                {importStatus.success ? (
                  <CheckCircle className="text-green-600" size={24} />
                ) : (
                  <AlertCircle className="text-red-600" size={24} />
                )}
                <p className={importStatus.success ? 'text-green-800' : 'text-red-800'}>
                  {importStatus.message}
                </p>
              </div>
            )}

            {/* NEW: Unified message system for publish status */}
            {message && (
              <div
                className={`mt-4 p-4 rounded-lg flex items-center gap-3 ${
                  messageType === 'success'
                    ? 'bg-green-50 border border-green-200'
                    : messageType === 'warning'
                      ? 'bg-yellow-50 border border-yellow-200'
                      : messageType === 'error'
                        ? 'bg-red-50 border border-red-200'
                        : 'bg-blue-50 border border-blue-200'
                }`}
              >
                <span className="flex-shrink-0">
                  {messageType === 'success' && (
                    <CheckCircle className="text-green-600" size={24} />
                  )}
                  {messageType === 'warning' && (
                    <AlertCircle className="text-yellow-600" size={24} />
                  )}
                  {messageType === 'error' && <AlertCircle className="text-red-600" size={24} />}
                  {messageType === 'info' && <Cloud className="text-blue-600" size={24} />}
                </span>
                <p
                  className={`flex-1 text-sm ${
                    messageType === 'success'
                      ? 'text-green-800'
                      : messageType === 'warning'
                        ? 'text-yellow-800'
                        : messageType === 'error'
                          ? 'text-red-800'
                          : 'text-blue-800'
                  }`}
                >
                  {message}
                </p>
                <button
                  onClick={() => {
                    setMessage('');
                    setMessageType('');
                  }}
                  className="text-gray-400 hover:text-gray-600 transition-colors flex-shrink-0"
                  aria-label="Close message"
                >
                  <span className="text-xl">✕</span>
                </button>
              </div>
            )}
          </div>

          {/* Tabs and Content */}
          <div className="bg-white rounded-lg shadow-lg overflow-hidden">
            <div className="flex border-b overflow-x-auto">
              {[
                'service',
                'organization',
                'legal',
                'rules',
                'parameters',
                'cprmv',
                'dmn',
                'concepts',
                'vendor',
                'changelog',
              ].map((tab) => {
                // Determine active color based on RPP layer
                let activeColor = 'bg-white text-gray-900 font-bold border-b-2 border-gray-900'; // default

                if (tab === 'rules') {
                  activeColor = 'bg-white text-blue-600 border-b-2 border-blue-600'; // Rules - Blue
                } else if (tab === 'cprmv') {
                  activeColor = 'bg-white text-purple-600 border-b-2 border-purple-600'; // Policy - Purple
                } else if (tab === 'parameters') {
                  activeColor = 'bg-white text-green-600 border-b-2 border-green-600'; // Parameters - Green
                }

                return (
                  <button
                    key={tab}
                    data-tab-id={tab}
                    onClick={() => openTab(tab)}
                    className={`flex-shrink-0 px-3 py-2.5 text-sm font-medium transition-colors ${
                      activeTab === tab
                        ? activeColor
                        : 'text-gray-600 hover:text-gray-800 hover:bg-gray-50'
                    }`}
                  >
                    {tab === 'service' && (
                      <span className="flex items-center justify-center gap-1.5">
                        <FileText size={18} />
                        Service
                      </span>
                    )}
                    {tab === 'organization' && (
                      <span className="flex items-center justify-center gap-1.5">
                        <Building2 size={18} />
                        Organization
                      </span>
                    )}
                    {tab === 'legal' && (
                      <span className="flex items-center justify-center gap-1.5">
                        <Scale size={18} />
                        Legal
                      </span>
                    )}
                    {tab === 'rules' && (
                      <span className="flex items-center justify-center gap-1.5">
                        <Clock size={18} />
                        Rules
                      </span>
                    )}
                    {tab === 'parameters' && (
                      <span className="flex items-center justify-center gap-1.5">
                        <Plus size={18} />
                        Parameters
                      </span>
                    )}
                    {tab === 'cprmv' && (
                      <span className="flex items-center justify-center gap-1.5">
                        <Database size={18} />
                        Policy
                      </span>
                    )}
                    {tab === 'concepts' && (
                      <span className="flex items-center justify-center gap-1.5">
                        <BookOpen size={18} />
                        Concepts
                        {concepts.length > 0 ? (
                          <span className="ml-2 px-2 py-0.5 bg-purple-600 text-white text-xs rounded font-medium">
                            {concepts.length}
                          </span>
                        ) : (
                          <span className="ml-2 px-2 py-0.5 bg-gray-400 text-white text-xs rounded font-medium">
                            Needs DMN
                          </span>
                        )}
                      </span>
                    )}
                    {tab === 'dmn' && (
                      <span className="flex items-center justify-center gap-1.5">
                        <FileUp size={18} />
                        DMN
                        {dmnData.isImported && (
                          <span className="ml-2 px-2 py-0.5 bg-blue-800 text-white text-xs rounded font-medium">
                            Imported
                          </span>
                        )}
                      </span>
                    )}
                    {tab === 'vendor' && (
                      <span className="flex items-center justify-center gap-1.5">
                        <Upload size={18} />
                        Vendor
                      </span>
                    )}
                    {tab === 'changelog' && (
                      <span className="flex items-center justify-center gap-1.5">
                        <History size={18} />
                        Changelog
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="p-6 min-h-[600px]">
              {activeTab === 'service' && (
                <ServiceTab
                  service={service}
                  setService={setService}
                  cost={cost}
                  setCost={setCost}
                  output={output}
                  setOutput={setOutput}
                  triplyDBConfig={pickerConfig}
                />
              )}{' '}
              {activeTab === 'organization' && (
                <OrganizationTab
                  organization={organization}
                  setOrganization={setOrganization}
                  dmnData={dmnData}
                  setDmnData={setDmnData}
                />
              )}
              {activeTab === 'legal' && (
                <LegalTab
                  legalResource={legalResource}
                  setLegalResource={setLegalResource}
                  ronlAnalysis={ronlAnalysis}
                  setRonlAnalysis={setRonlAnalysis}
                  ronlMethod={ronlMethod}
                  setRonlMethod={setRonlMethod}
                  analysisConcepts={ronlAnalysisConcepts}
                  methodConcepts={ronlMethodConcepts}
                  loadingConcepts={ronlConceptsLoading}
                  conceptsFailed={ronlConceptsFailed}
                  conceptsUnconfigured={ronlConceptsUnconfigured}
                />
              )}
              {activeTab === 'rules' && (
                <RulesTab
                  temporalRules={temporalRules}
                  addTemporalRule={addTemporalRule}
                  removeTemporalRule={removeTemporalRule}
                  updateTemporalRule={updateTemporalRule}
                />
              )}
              {activeTab === 'parameters' && (
                <ParametersTab
                  parameters={parameters}
                  addParameter={addParameter}
                  removeParameter={removeParameter}
                  updateParameter={updateParameter}
                />
              )}
              {activeTab === 'cprmv' && (
                <Suspense fallback={null}>
                  <CPRMVTab
                    cprmvRules={cprmvRules}
                    addCPRMVRule={addCPRMVRule}
                    removeCPRMVRule={removeCPRMVRule}
                    updateCPRMVRule={updateCPRMVRule}
                    handleImportJSON={handleImportJSON}
                    setCprmvRules={setCprmvRules}
                    legalResource={legalResource}
                  />
                </Suspense>
              )}
              {/* DMN tab stays mounted (hidden when inactive) so an uploaded file,
                  deployment status and test-case run results survive tab switches.
                  Being lazy, it renders only once the tab has been visited — before
                  that there is no state to preserve, and rendering it eagerly would
                  fetch the chunk on every page load and save nothing.

                  Its Suspense boundary is its own rather than shared with the
                  tabs above. A boundary that re-suspends hides everything already
                  inside it, so a shared one would blank this always-mounted subtree
                  every time another lazy tab was opened for the first time. React
                  preserves hidden children's state, so nothing would actually be
                  lost — keeping the boundaries separate simply means the two tabs'
                  loading states never interact. */}
              {visitedTabs.has('dmn') && (
                <div className={activeTab === 'dmn' ? '' : 'hidden'}>
                  <Suspense fallback={null}>
                    <DMNTab
                      key={dmnTabGeneration}
                      dmnData={dmnData}
                      setDmnData={setDmnData}
                      setConcepts={setConcepts}
                      ownVersion={ownVersion}
                      ruleVersions={ruleVersions}
                      setRuleVersions={setRuleVersions}
                    />
                  </Suspense>
                </div>
              )}
              {activeTab === 'concepts' && (
                <ConceptsTab
                  concepts={concepts}
                  removeConcept={removeConcept}
                  updateConcept={updateConcept}
                  setConcepts={setConcepts}
                />
              )}
              {activeTab === 'vendor' && (
                <Suspense fallback={null}>
                  <VendorTab
                    mappingConfig={iknowMappingConfig}
                    setMappingConfig={setIknowMappingConfig}
                    availableMappings={availableIKnowMappings}
                    onImportComplete={handleIKnowImport}
                    vendorService={vendorService}
                    setVendorService={setVendorService}
                    service={service}
                    organization={organization}
                    vendorConcepts={ronlMethodConcepts}
                    loadingVendors={ronlConceptsLoading}
                    vendorsFailed={ronlConceptsFailed}
                    vendorsUnconfigured={ronlConceptsUnconfigured}
                  />
                </Suspense>
              )}
              {activeTab === 'changelog' && (
                <Suspense fallback={null}>
                  <ChangelogTab />
                </Suspense>
              )}
            </div>
          </div>

          {/* Button Row - Buttons aligned to the RIGHT */}
          <div className="flex flex-wrap items-center justify-end gap-3 mt-6">
            {/* Validate Button */}
            <button
              onClick={handleValidate}
              className="flex items-center gap-2 px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
            >
              <CheckCircle size={20} />
              Validate
            </button>

            {/* Publish Button: needs lde-author (#163 in linked-data-explorer) */}
            <LockedAction
              verb="publish"
              onClick={() => setShowPublishDialog(true)}
              className="flex items-center gap-2 px-6 py-3 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors"
            >
              <Cloud size={20} />
              Publish
            </LockedAction>

            {/* Download Button */}
            <button
              onClick={downloadTTL}
              className="flex items-center gap-2 px-6 py-3 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors"
            >
              <Download size={20} />
              Download TTL
            </button>
          </div>
        </div>

        {/* RIGHT SIDE: Live Preview Panel (conditionally rendered) */}
        {showPreviewPanel && (
          <div className="fixed right-0 top-0 h-screen w-[500px] z-50">
            <PreviewPanel ttlContent={getTTLContent()} />
          </div>
        )}
      </div>
      {/* Clear Confirmation Dialog */}
      {showClearDialog && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 px-4">
          <div className="bg-white rounded-lg shadow-xl max-w-md w-full p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="bg-red-100 rounded-full p-3">
                <AlertCircle className="text-red-600" size={24} />
              </div>
              <h3 className="text-xl font-bold text-gray-800">Clear All Fields?</h3>
            </div>

            <p className="text-gray-600 mb-6">
              This will permanently delete all data in all tabs (Service, Organization, Legal,
              Rules, Parameters, CPRMV, DMN, Cost, and Output). This action cannot be undone.
            </p>

            <div className="flex gap-3 justify-end">
              <button
                onClick={() => setShowClearDialog(false)}
                className="px-4 py-2 bg-gray-200 text-gray-800 rounded-lg hover:bg-gray-300 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleClearAll}
                className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors flex items-center gap-2"
              >
                <Trash2 size={18} />
                Clear All Data
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Publish Dialog.
          Rendered only while open, rather than mounted permanently and hiding
          itself. That is what lets the dialog be ordinary React: it no longer
          needs effects to synchronise a prop into state or to reset results on
          close, because unmounting does both. See issue #87.

          config is triplyDBConfig itself, not a copy. That state already lived
          here, had exactly one consumer — this dialog — and the publish flow
          already wrote back to it, so a local copy plus a syncing effect was
          duplication. Holding it here is also what keeps an unsaved edit alive
          across a close, which unmounting would otherwise discard.

          No fallback: loadTriplyDBConfig() returns {...DEFAULT_CONFIG} when
          storage is empty rather than null, so triplyDBConfig is always an
          object and the previous `|| { ... }` here could never fire. */}
      {showPublishDialog && (
        <PublishDialog
          onClose={() => {
            setShowPublishDialog(false);
            setPublishingState(null); // Reset state on close
          }}
          onPublish={handlePublish}
          config={triplyDBConfig}
          onConfigChange={setTriplyDBConfig}
          publishingState={publishingState}
          ttlContent={getTTLContent()}
        />
      )}
    </div>
  );
}

export default App;
