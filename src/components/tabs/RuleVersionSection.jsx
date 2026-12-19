/**
 * The version of the rules being edited, on the DMN tab. The number is shown and
 * not typed: it is the camunda:versionTag of the DMN. An uploaded DMN without one
 * gets a line on how to add it.
 */
const RuleVersionSection = ({ ownVersion, hasDmnFile = false, ruleVersions, setRuleVersions }) => {
  if (!ownVersion) {
    if (!hasDmnFile) return null;
    return (
      <p className="bg-white border border-gray-300 rounded-lg p-4 text-sm text-amber-600">
        ⚠️ <strong>No version number.</strong> Add <code>camunda:versionTag</code> to the main
        decision in the DMN to publish this as a version of the rules.
      </p>
    );
  }

  const { number, notes, example } = ownVersion;
  const update = (change) =>
    setRuleVersions({ ...ruleVersions, draft: { number, notes, example, ...change } });
  const others = ruleVersions.versions.filter((version) => version.number !== number);

  return (
    <div className="bg-white border border-gray-300 rounded-lg p-4">
      <h4 className="font-semibold text-gray-800">Version {number}</h4>
      <p className="text-sm text-gray-600 mt-1">
        This number comes from the DMN. Publishing makes this version the current one; versions
        published before stay in the list.
      </p>

      <label
        htmlFor="rule-version-notes"
        className="block text-sm font-medium text-gray-700 mt-4 mb-1"
      >
        What changed
      </label>
      <textarea
        id="rule-version-notes"
        rows={2}
        value={notes}
        onChange={(e) => update({ notes: e.target.value })}
        className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent"
      />

      <label
        htmlFor="rule-version-example"
        className="flex items-center gap-2 text-sm text-gray-700 mt-3"
      >
        <input
          id="rule-version-example"
          type="checkbox"
          checked={example}
          onChange={(e) => update({ example: e.target.checked })}
        />
        Example, not for real use
      </label>

      {others.length > 0 && (
        <>
          <h5 className="text-sm font-medium text-gray-700 mt-4">Other versions in this file</h5>
          <ul className="list-disc list-inside text-sm text-gray-600 mt-1">
            {others.map((other) => (
              <li key={other.number}>
                {other.number}, published on {other.issued}
                {other.example && ' (example)'}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
};

export default RuleVersionSection;
