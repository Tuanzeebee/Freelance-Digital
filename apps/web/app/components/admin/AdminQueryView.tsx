'use client';
import React, { useEffect, useState } from 'react';

import { useAdminQuery, type QuerySpec } from '../../../lib/adminQuery';
import { ErrorBox, type Lang } from '../marketplace/ui';
import DataTable from './DataTable';
import QueryBuilder, { runnable } from './QueryBuilder';

/** The Query tab: a builder and its result, run 400 ms after the last change. */
export default function AdminQueryView({ lang }: { lang: Lang }) {
  const [spec, setSpec] = useState<QuerySpec>({ dataset: '' });
  const [run, setRun] = useState<QuerySpec | null>(null);
  useEffect(() => {
    const id = setTimeout(() => setRun(runnable(spec)), 400);
    return () => clearTimeout(id);
  }, [spec]);
  const { item, isLoading, error, refetch } = useAdminQuery(run);

  return (
    <div className="space-y-5">
      <QueryBuilder value={spec} onChange={setSpec} lang={lang} />
      {item?.error && <ErrorBox lang={lang} error={new Error(item.error.message)} />}
      {run && !item?.error && (
        <DataTable
          result={item?.data}
          loading={isLoading}
          error={error}
          onRetry={() => refetch()}
          spec={run}
          dataset={run.dataset}
          lang={lang}
          sort={run.sort?.[0]}
          onSort={(s) => setSpec({ ...spec, sort: [s] })}
        />
      )}
    </div>
  );
}
