import { FUNCTION_MAP } from "@/lib/commands";

/** Placeholder for a function tab whose release is still ahead (e.g. STRS in v0.3). */
export function ComingSoonView({ code }: { code: string }) {
  const fn = FUNCTION_MAP.get(code);
  return (
    <div className="flex h-full items-center justify-center p-4">
      <div className="max-w-sm border border-line-strong bg-panel-2 p-6">
        <div className="mb-2 text-lg">
          <span className="num font-semibold text-fg">{code}</span> <span className="text-muted">{fn?.title ?? code}</span>
        </div>
        <div className="text-fg">{fn?.description}</div>
        <div className="mt-4 text-2xs text-muted">
          Arrives in <span className="num">{fn?.version ?? "a later version"}</span>. See the roadmap in the README.
        </div>
      </div>
    </div>
  );
}
