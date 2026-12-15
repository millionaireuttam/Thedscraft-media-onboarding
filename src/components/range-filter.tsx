// Plain GET form: works without client JavaScript and keeps filters in the URL.
export function RangeFilter({
  from,
  to,
  clients,
  clientId,
  extra,
}: {
  from: string;
  to: string;
  clients?: Array<{ id: string; name: string }>;
  clientId?: string | null;
  extra?: React.ReactNode;
}) {
  return (
    <form className="mb-5 flex flex-wrap items-end gap-3" method="get">
      {clients && (
        <label className="flex flex-col gap-1 text-xs text-zinc-600">
          Client
          <select name="client" defaultValue={clientId ?? ""} className="input min-w-48">
            <option value="">All clients</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="flex flex-col gap-1 text-xs text-zinc-600">
        From
        <input type="date" name="from" defaultValue={from} className="input" />
      </label>
      <label className="flex flex-col gap-1 text-xs text-zinc-600">
        To
        <input type="date" name="to" defaultValue={to} className="input" />
      </label>
      {extra}
      <button className="btn" type="submit">
        Apply
      </button>
    </form>
  );
}
