import { FUNCTION_MAP } from "@/lib/commands";

/** Placeholder for a function tab whose release is still ahead (e.g. STRS in v0.3). */
export function ComingSoonView({ code }: { code: string }) {
  const fn = FUNCTION_MAP.get(code);
  return (
    <div className="flex h-full items-center justify-center p-4">
      <div className="max-w-sm border border-line-strong p-4 text-center">
        <div className="mb-1 text-[10px] uppercase tracking-widest text-muted">arrives in {fn?.version ?? "a later version"}</div>
        <div className="mb-2 text-lg text-amber">
          {code} · {fn?.title ?? code}
        </div>
        <div className="text-muted">{fn?.description}</div>
        <div className="mt-3 text-[10px] text-dim">See the roadmap in the README.</div>
      </div>
    </div>
  );
}
