import { Plus } from 'lucide-react';

import { runChecks } from '../checks';
import { channelIri } from '../model';
import { Badge, dangerLink, secondaryButton, Section } from '../ui';
import { CHANNEL_TYPES, channelTypeByKey, PROCESSES } from '../vocab';

const FIELD_LABELS = {
  url: 'URL',
  phone: 'Phone number',
  email: 'E-mail address',
  address: 'Address',
  openingHours: 'Opening hours',
};

function ChannelEditor({ draft, update, processKey, index }) {
  const channel = draft.processes[processKey].channels[index];
  const type = channelTypeByKey(channel.type);
  const set = (field, value) =>
    update((d) => (d.processes[processKey].channels[index][field] = value));
  const prefix = `v2-channel-${processKey}-${index}`;
  return (
    <li className="py-4">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div>
          <label htmlFor={`${prefix}-id`} className="block text-xs text-gray-600">
            Identifier
          </label>
          <input
            id={`${prefix}-id`}
            className="w-full px-2 py-1 border border-gray-300 rounded"
            value={channel.id}
            onChange={(e) => set('id', e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))}
          />
        </div>
        <div>
          <label htmlFor={`${prefix}-type`} className="block text-xs text-gray-600">
            Type (Europass channel types)
          </label>
          <select
            id={`${prefix}-type`}
            className="w-full px-2 py-1 border border-gray-300 rounded"
            value={channel.type}
            onChange={(e) => set('type', e.target.value)}
          >
            {CHANNEL_TYPES.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
        <label className="flex items-center gap-2 text-sm md:mt-5">
          <input
            type="checkbox"
            checked={Boolean(channel.ownedByOrganisation)}
            onChange={(e) => set('ownedByOrganisation', e.target.checked)}
          />
          Run by the organisation itself
        </label>
        <div className="md:col-span-3">
          <label htmlFor={`${prefix}-description`} className="block text-xs text-gray-600">
            Description <span className="font-mono">@nl</span>
          </label>
          <input
            id={`${prefix}-description`}
            className="w-full px-2 py-1 border border-gray-300 rounded"
            value={channel.description}
            onChange={(e) => set('description', e.target.value)}
          />
        </div>
        {type.fields.map((field) => (
          <div key={field}>
            <label htmlFor={`${prefix}-${field}`} className="block text-xs text-gray-600">
              {FIELD_LABELS[field]}
              {field !== 'openingHours' && (
                <span className="ml-1">
                  <Badge color="amber" title="Open decision D5: cv:ContactPoint or foaf:page">
                    D5
                  </Badge>
                </span>
              )}
            </label>
            <input
              id={`${prefix}-${field}`}
              className="w-full px-2 py-1 border border-gray-300 rounded"
              value={channel[field] ?? ''}
              onChange={(e) => set(field, e.target.value)}
            />
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between mt-2">
        <span className="font-mono text-xs text-gray-500 break-all">
          {channelIri(draft, processKey, channel.id) ?? ''}
        </span>
        <button
          type="button"
          className={dangerLink}
          onClick={() => update((d) => d.processes[processKey].channels.splice(index, 1))}
        >
          Remove
        </button>
      </div>
    </li>
  );
}

function PraReadiness({ draft }) {
  const usesPra = draft.processes.execution.channels.some((c) => c.type === 'pra');
  if (!usesPra) return null;
  const findings = runChecks(draft).filter((f) => f.message.startsWith('PRA channel'));
  const blocking = findings.filter((f) => f.level === 'error');
  return (
    <div
      className={`mb-6 p-4 rounded-lg border ${
        blocking.length ? 'border-amber-300 bg-amber-50' : 'border-green-300 bg-green-50'
      }`}
    >
      <h3 className="font-medium text-gray-900">PRA readiness</h3>
      <p className="text-sm text-gray-700">
        The PRA needs a decision model in execution, and an explanation in every language the
        service is offered in.
      </p>
      {blocking.length === 0 && <p className="text-sm text-green-800 mt-1">Ready.</p>}
      {findings.length > 0 && (
        <ul className="list-disc ml-5 mt-1 text-sm">
          {findings.map((f) => (
            <li
              key={f.message}
              className={f.level === 'error' ? 'text-amber-900' : 'text-gray-600'}
            >
              {f.message.replace('PRA channel: ', '')}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function ChannelsTab({ draft, update }) {
  return (
    <div>
      <PraReadiness draft={draft} />
      {PROCESSES.map((p) => (
        <Section
          key={p.key}
          title={p.label}
          hint={p.hint}
          actions={
            <button
              type="button"
              className={secondaryButton}
              aria-label={`Add a channel to ${p.label}`}
              onClick={() =>
                update((d) => {
                  const channels = d.processes[p.key].channels;
                  channels.push({
                    id: `kanaal-${channels.length + 1}`,
                    type: 'web',
                    description: '',
                  });
                })
              }
            >
              <Plus size={16} /> Channel
            </button>
          }
        >
          {draft.processes[p.key].channels.length === 0 ? (
            <p className="text-sm text-gray-500">No channels.</p>
          ) : (
            <ul className="divide-y divide-gray-100">
              {draft.processes[p.key].channels.map((c, i) => (
                <ChannelEditor key={i} draft={draft} update={update} processKey={p.key} index={i} />
              ))}
            </ul>
          )}
        </Section>
      ))}
    </div>
  );
}
