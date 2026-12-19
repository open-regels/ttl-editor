import { act, renderHook, waitFor } from '@testing-library/react';

import { iknowMappings } from '../config/iknow-mappings';
import { DEFAULT_SERVICE } from '../utils/constants';
import { fetchAllRonlConcepts } from '../utils/ronlHelper';
import { EMPTY_RULE_VERSIONS } from '../utils/ruleVersions';
import { fetchPublishTarget, fetchReadTarget } from '../utils/triplydbHelper';
import { useEditorState } from './useEditorState';

vi.mock('../utils/ronlHelper');
vi.mock('../utils/triplydbHelper', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchPublishTarget: vi.fn(),
  fetchReadTarget: vi.fn(),
}));

const RONL_URL = 'https://triply.example.org/datasets/acme/RONL/services/RONL/sparql';

beforeEach(() => {
  localStorage.clear();
  fetchReadTarget.mockResolvedValue({
    baseUrl: 'https://triply.example.org',
    account: 'acme',
    endpoints: { dmnDiscovery: 'https://d.example.org', ronl: RONL_URL, facts: 'https://f' },
  });
  fetchAllRonlConcepts.mockResolvedValue({ analysisConcepts: [], methodConcepts: [] });
  fetchPublishTarget.mockResolvedValue(null);
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('useEditorState — initial defaults', () => {
  test('every state slot starts at its documented default', async () => {
    const { result } = renderHook(() => useEditorState());
    // Let the RONL-concepts-loading effect settle before returning — it's not
    // under test here, but its async state update would otherwise land after
    // this test body returns, outside of act().
    await waitFor(() => expect(result.current.ronlConceptsLoading).toBe(false));

    expect(result.current.service).toMatchObject({ identifier: '', name: '', customSector: '' });
    expect(result.current.organization).toMatchObject({ identifier: '', name: '' });
    expect(result.current.legalResource).toMatchObject({ bwbId: '' });
    expect(result.current.ronlAnalysis).toBe('');
    expect(result.current.ronlMethod).toBe('');
    expect(result.current.temporalRules).toEqual([]);
    expect(result.current.parameters).toEqual([]);
    expect(result.current.cprmvRules).toEqual([]);
    expect(result.current.concepts).toEqual([]);
    expect(result.current.cost).toMatchObject({ currency: 'EUR' });
    expect(result.current.output).toMatchObject({ identifier: '' });
    expect(result.current.dmnData).toMatchObject({
      isImported: false,
      deployed: false,
      validationStatus: 'not-validated',
    });
    expect(result.current.ruleVersions).toEqual(EMPTY_RULE_VERSIONS);
    expect(result.current.vendorService.selectedVendor).toBe('');
    expect(result.current.iknowMappingConfig).toEqual({ mappings: {} });
  });

  test('loads the available iKnow mappings on mount', async () => {
    const { result } = renderHook(() => useEditorState());
    await waitFor(() => expect(result.current.availableIKnowMappings).toEqual(iknowMappings));
  });

  test('falls back to the default TriplyDB config when localStorage has nothing saved', async () => {
    const { result } = renderHook(() => useEditorState());
    await waitFor(() => expect(result.current.ronlConceptsLoading).toBe(false));
    expect(result.current.triplyDBConfig).toBeDefined();
  });
});

describe('useEditorState — RONL concepts loading', () => {
  test('transitions loading -> success and populates both concept lists', async () => {
    fetchAllRonlConcepts.mockResolvedValue({
      analysisConcepts: [{ uri: 'a1', label: 'Analysis 1' }],
      methodConcepts: [{ uri: 'm1', label: 'Method 1' }],
    });

    const { result } = renderHook(() => useEditorState());

    await waitFor(() => expect(result.current.ronlConceptsLoading).toBe(false));
    expect(result.current.ronlAnalysisConcepts).toEqual([{ uri: 'a1', label: 'Analysis 1' }]);
    expect(result.current.ronlMethodConcepts).toEqual([{ uri: 'm1', label: 'Method 1' }]);
    expect(result.current.ronlConceptsFailed).toBe(false);
  });

  test("loads the concepts from the backend's read target, not a built-in URL", async () => {
    const { result } = renderHook(() => useEditorState());

    await waitFor(() => expect(result.current.ronlConceptsLoading).toBe(false));
    expect(fetchAllRonlConcepts).toHaveBeenCalledWith(RONL_URL);
    expect(result.current.ronlConceptsUnconfigured).toBe(false);
  });

  test('without a read target makes no request and flags it as unconfigured, not failed', async () => {
    fetchReadTarget.mockResolvedValue(null);

    const { result } = renderHook(() => useEditorState());

    await waitFor(() => expect(result.current.ronlConceptsUnconfigured).toBe(true));
    await waitFor(() => expect(result.current.ronlConceptsLoading).toBe(false));
    expect(fetchAllRonlConcepts).not.toHaveBeenCalled();
    expect(result.current.ronlConceptsFailed).toBe(false);
  });

  test('flags the failure when the fetch fails, leaving the wording to the tabs', async () => {
    fetchAllRonlConcepts.mockRejectedValue(new Error('network down'));

    const { result } = renderHook(() => useEditorState());

    await waitFor(() => expect(result.current.ronlConceptsLoading).toBe(false));
    expect(result.current.ronlConceptsFailed).toBe(true);
    expect(result.current.ronlAnalysisConcepts).toEqual([]);
  });
});

describe('useEditorState — clearAllData', () => {
  test('resets service, organization, array fields, and dmnData to their defaults', async () => {
    const { result } = renderHook(() => useEditorState());
    await waitFor(() => expect(result.current.ronlConceptsLoading).toBe(false));

    act(() => {
      result.current.setService({ identifier: 'svc', name: 'Test Service', customSector: 'x' });
      result.current.setTemporalRules([{ id: 1, identifier: 'r1' }]);
      result.current.setRonlAnalysis('https://regels.overheid.nl/termen/analysis');
      result.current.setDmnData((prev) => ({ ...prev, isImported: true, fileName: 'x.dmn' }));
      result.current.setRuleVersions((prev) => ({ ...prev, current: '2026.1', notes: 'x' }));
    });

    expect(result.current.service.identifier).toBe('svc');
    expect(result.current.temporalRules).toHaveLength(1);

    act(() => result.current.clearAllData());

    expect(result.current.service).toMatchObject({ identifier: '', name: '', customSector: '' });
    expect(result.current.ronlAnalysis).toBe('');
    expect(result.current.temporalRules).toEqual([]);
    expect(result.current.dmnData).toMatchObject({ isImported: false, fileName: '' });
    expect(result.current.ruleVersions).toEqual(EMPTY_RULE_VERSIONS);
  });

  test('each reset gets its own requires array, never the shared default (#229)', async () => {
    const { result } = renderHook(() => useEditorState());
    await waitFor(() => expect(result.current.ronlConceptsLoading).toBe(false));

    const initial = result.current.service.requires;
    act(() => result.current.clearAllData());
    const afterClear = result.current.service.requires;

    expect(initial).toEqual([]);
    expect(afterClear).toEqual([]);
    // A later in-place push must not leak into the next reset.
    expect(initial).not.toBe(DEFAULT_SERVICE.requires);
    expect(afterClear).not.toBe(DEFAULT_SERVICE.requires);
    expect(afterClear).not.toBe(initial);
  });

  test('does NOT reset the TriplyDB config — intentional, per the code comment', async () => {
    const { result } = renderHook(() => useEditorState());
    await waitFor(() => expect(result.current.ronlConceptsLoading).toBe(false));

    act(() => {
      result.current.setTriplyDBConfig({ dataset: 'kept-across-clear' });
    });

    act(() => result.current.clearAllData());

    expect(result.current.triplyDBConfig.dataset).toBe('kept-across-clear');
  });
});

describe('useEditorState — the concepts fetch is cancelled on unmount', () => {
  /**
   * The effect sets pieces of state after each await, so it guards each
   * continuation with a cancelled flag set by its cleanup. Without those
   * guards, a hook unmounted while the request is in flight — a tab closed, a
   * navigation, React's development double-invoke — would set state on a
   * component that no longer exists.
   *
   * Both outcomes have to be covered separately: resolve and reject take
   * different paths out of the try block, and each has its own guard.
   */
  const deferred = () => {
    let settle;
    const promise = new Promise((resolve, reject) => {
      settle = { resolve, reject };
    });
    return { promise, ...settle };
  };

  test('a fetch that resolves after unmount sets no state', async () => {
    const { promise, resolve } = deferred();
    fetchAllRonlConcepts.mockReturnValue(promise);

    const { unmount } = renderHook(() => useEditorState());
    await waitFor(() => expect(fetchAllRonlConcepts).toHaveBeenCalled());
    unmount();

    await act(async () => {
      resolve({ analysisConcepts: [{ uri: 'a1' }], methodConcepts: [{ uri: 'm1' }] });
      await promise;
    });

    // Reaching here without React warning about an update on an unmounted
    // component is the assertion; the guard is what makes that true.
    expect(fetchAllRonlConcepts).toHaveBeenCalledTimes(1);
  });

  test('a fetch that rejects after unmount sets no error', async () => {
    const { promise, reject } = deferred();
    promise.catch(() => {}); // keep the rejection from surfacing as unhandled
    fetchAllRonlConcepts.mockReturnValue(promise);

    const { unmount } = renderHook(() => useEditorState());
    await waitFor(() => expect(fetchAllRonlConcepts).toHaveBeenCalled());
    unmount();

    await act(async () => {
      reject(new Error('network down'));
      await promise.catch(() => {});
    });

    expect(fetchAllRonlConcepts).toHaveBeenCalledTimes(1);
  });

  test('an unmount while the read target is pending makes no concepts request', async () => {
    const { promise, resolve } = deferred();
    fetchReadTarget.mockReturnValue(promise);

    const { unmount } = renderHook(() => useEditorState());
    unmount();

    await act(async () => {
      resolve({
        baseUrl: 'https://triply.example.org',
        account: 'acme',
        endpoints: { dmnDiscovery: 'https://d', ronl: RONL_URL, facts: 'https://f' },
      });
      await promise;
    });

    expect(fetchAllRonlConcepts).not.toHaveBeenCalled();
  });
});

describe('useEditorState — the required-services picker config (#234)', () => {
  test("combines the backend's publish target with the stored dataset", async () => {
    localStorage.setItem('triplydb_config', JSON.stringify({ dataset: 'Mine' }));
    fetchPublishTarget.mockResolvedValue({
      baseUrl: 'https://api.open-regels.triply.cc',
      account: 'stevengort',
    });

    const { result } = renderHook(() => useEditorState());

    await waitFor(() =>
      expect(result.current.pickerConfig).toEqual({
        baseUrl: 'https://api.open-regels.triply.cc',
        account: 'stevengort',
        dataset: 'Mine',
      })
    );
    expect(fetchPublishTarget).toHaveBeenCalledTimes(1);
  });

  test('has only the dataset while publishing is not configured, so the picker shows unconfigured', async () => {
    const { result } = renderHook(() => useEditorState());

    await waitFor(() => expect(fetchPublishTarget).toHaveBeenCalled());
    expect(result.current.pickerConfig).toEqual({ dataset: 'DMN-discovery' });
  });

  test('follows a dataset the user changes', async () => {
    fetchPublishTarget.mockResolvedValue({ baseUrl: 'https://b', account: 'a' });
    const { result } = renderHook(() => useEditorState());
    await waitFor(() => expect(result.current.pickerConfig.account).toBe('a'));

    act(() => result.current.setTriplyDBConfig({ dataset: 'Other' }));

    expect(result.current.pickerConfig).toEqual({
      baseUrl: 'https://b',
      account: 'a',
      dataset: 'Other',
    });
  });
});
