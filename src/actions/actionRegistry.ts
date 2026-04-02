import type { ActionConfig } from "../types.js";

export class ActionRegistry {
  private readonly byId: Map<string, ActionConfig>;

  constructor(actions: ActionConfig[]) {
    this.byId = new Map(actions.map((action) => [action.id, action]));
  }

  list(): ActionConfig[] {
    return [...this.byId.values()];
  }

  get(actionId: string): ActionConfig | undefined {
    return this.byId.get(actionId);
  }
}
