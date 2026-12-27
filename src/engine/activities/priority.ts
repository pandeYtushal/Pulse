import { ActivityClassification, ActivityState, type PulseActivity } from './types.ts';
import type { PulseEvent } from '../events/types.ts';
import { presentationManager } from './presentation.ts';

class PriorityEngine {
  public stop() {
    presentationManager.stop();
  }

  public expireClipboard(id: string) {
    presentationManager.expireClipboard(id);
  }

  public expireSystemActivity(id: string) {
    presentationManager.expireSystemActivity(id);
  }

  public evaluate(activity: PulseActivity, event: PulseEvent) {
    let activePriority = event.priority;
    if (activity.classification === ActivityClassification.AMBIENT) {
      activePriority = 'AMBIENT';
    }

    // High importance temporary states (like download completed or charging started)
    if (activity.classification === ActivityClassification.TEMPORARY &&
       (activity.state === ActivityState.COMPLETED || activity.state === ActivityState.ACTIVE || activity.state === ActivityState.FAILED)) {
      if (activePriority === 'NORMAL') activePriority = 'HIGH';
    }

    presentationManager.decide(activity, activePriority);
  }
}

export const priorityEngine = new PriorityEngine();
