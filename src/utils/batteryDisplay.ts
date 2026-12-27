// The Windows provider uses ACLineStatus for isCharging, including when charging is paused.
export function batteryDisplay(percentage: number, isCharging: boolean) {
  if (isCharging && percentage === 100) {
    return { state: 'full', label: 'Fully charged', detail: 'Your laptop is connected to power.' } as const;
  }
  if (isCharging) {
    return { state: 'plugged', label: 'Plugged in', detail: 'Your laptop is using external power.' } as const;
  }
  if (percentage <= 20) {
    return { state: 'low', label: 'Low battery', detail: 'Connect your charger soon.' } as const;
  }
  return { state: 'battery', label: 'On battery', detail: 'Your laptop is running on battery power.' } as const;
}
