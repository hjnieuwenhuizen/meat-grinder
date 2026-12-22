// Preserve watch averages until the user corrects an input they depend on.
export function editedMetrics(
    type: string,
    minutes: number | null,
    km: number | null,
): { paceMinKm: number | null; speedKmh: number | null } {
    const pace = minutes && minutes > 0 && km && km > 0 ? minutes / km : null
    return {
        paceMinKm: ['run', 'walk', 'hike'].includes(type) ? pace : null,
        speedKmh: type === 'ride' && pace ? Math.round(600 / pace) / 10 : null,
    }
}
