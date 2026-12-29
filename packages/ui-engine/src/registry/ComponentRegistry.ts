import type { UIComponentDefinition } from "../types/index";

/**
 * Flat registry of component definitions keyed by semantic `type`
 * (e.g. `"meter"`, `"hotbar"`, `"gauge.speed"`).
 */
export class ComponentRegistry {
  private readonly definitions = new Map<string, UIComponentDefinition<any, any>>();

  register<TState, TProps extends Record<string, unknown>>(
    definition: UIComponentDefinition<TState, TProps>,
    options: { allowOverride?: boolean } = {},
  ): void {
    if (!options.allowOverride && this.definitions.has(definition.type)) {
      throw new Error(
        `[ComponentRegistry] Duplicate component type: "${definition.type}"`,
      );
    }
    this.definitions.set(definition.type, definition);
  }

  registerAll(
    definitions: Iterable<UIComponentDefinition<any, any>>,
    options: { allowOverride?: boolean } = {},
  ): void {
    for (const def of definitions) {
      this.register(def, options);
    }
  }

  unregister(type: string): boolean {
    return this.definitions.delete(type);
  }

  get<TState = unknown, TProps extends Record<string, unknown> = Record<string, unknown>>(
    type: string,
  ): UIComponentDefinition<TState, TProps> | undefined {
    return this.definitions.get(type);
  }

  has(type: string): boolean {
    return this.definitions.has(type);
  }

  list(): UIComponentDefinition<any, any>[] {
    return Array.from(this.definitions.values());
  }

  listTypes(): string[] {
    return Array.from(this.definitions.keys());
  }

  clear(): void {
    this.definitions.clear();
  }
}
