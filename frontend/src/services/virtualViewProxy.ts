import type { ArchitectureSnapshot, ArchitectureView, ViewEnvelope } from "../types/architecture";
import { fetchArchitectureView } from "./apiClient";

type ViewLoader = (snapshot: ArchitectureSnapshot, key: string) => Promise<ViewEnvelope>;

/** Host-independent Virtual Proxy. A descriptor can be listed without loading its view. */
export class VirtualViewProxy {
  private readonly views = new Map<string, ArchitectureView>();
  private readonly pending = new Map<string, Promise<ArchitectureView>>();

  constructor(private readonly load: ViewLoader = fetchArchitectureView, private readonly limit = 64) {}

  peek(snapshot: ArchitectureSnapshot, key: string): ArchitectureView | undefined {
    const version = snapshot.view_catalog?.[key]?.version;
    return version ? this.views.get(version) : snapshot.views[key];
  }

  get(snapshot: ArchitectureSnapshot, key: string): Promise<ArchitectureView> {
    const version = snapshot.view_catalog?.[key]?.version;
    const cached = this.peek(snapshot, key);
    if (cached) {
      if (version) {
        this.views.delete(version);
        this.views.set(version, cached);
      }
      return Promise.resolve(cached);
    }
    if (!version) return Promise.reject(new Error(`View '${key}' is unavailable.`));
    const current = this.pending.get(version);
    if (current) return current;

    const request = this.load(snapshot, key).then((envelope) => {
      if (envelope.version !== version || envelope.key !== key || envelope.revision !== snapshot.view_revision) {
        throw new Error("The requested view belongs to a different architecture revision.");
      }
      this.views.set(version, envelope.view);
      if (this.views.size > this.limit) {
        const oldest = this.views.keys().next().value;
        if (oldest !== undefined) this.views.delete(oldest);
      }
      return envelope.view;
    }).finally(() => this.pending.delete(version));
    this.pending.set(version, request);
    return request;
  }
}
