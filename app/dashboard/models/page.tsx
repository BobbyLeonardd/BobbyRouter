import { requireUser } from "@/lib/session";
import { listPublicModels, markup } from "@/lib/models";
import { usd } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function ModelsPage() {
  await requireUser();
  const m = markup();
  const models = listPublicModels();

  const groups = new Map<string, typeof models>();
  for (const model of models) {
    const list = groups.get(model.provider) ?? [];
    list.push(model);
    groups.set(model.provider, list);
  }

  return (
    <>
      <div className="page-head">
        <div>
          <p className="mono" style={{ marginBottom: "0.5rem" }}>
            Catalog
          </p>
          <h1 className="h2">{models.length} models available.</h1>
        </div>
        <span className="mono">markup ×{m.toFixed(2)} applied</span>
      </div>

      <div className="stack">
        {[...groups.entries()].map(([provider, list]) => (
          <section className="panel" key={provider}>
            <div className="panel-head">
              <span className="mono">{provider}</span>
              <span className="mono">{list.length} models</span>
            </div>
            <div className="table-scroll" style={{ border: 0 }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Model</th>
                    <th className="num">Input / 1M</th>
                    <th className="num">Output / 1M</th>
                    <th className="num">Context</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((x) => (
                    <tr key={x.id}>
                      <td className="model-id">{x.display_name}</td>
                      <td className="num">{usd(x.input_cents_per_mtok, m)}</td>
                      <td className="num">{usd(x.output_cents_per_mtok, m)}</td>
                      <td className="num">
                        {x.context_window ? `${Math.round(x.context_window / 1000)}K` : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
