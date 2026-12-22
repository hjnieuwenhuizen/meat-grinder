export const DATE_RX = /^\d{4}-\d{2}-\d{2}$/
export const MEAL_IDS = ['breakfast', 'snack1', 'lunch', 'snack2', 'supper', 'snack3']

export const slotForNow = (): string => {
    const now = new Date()
    const h = now.getHours() + now.getMinutes() / 60
    if (h < 10.5) return 'breakfast'
    if (h < 12) return 'snack1'
    if (h < 14.5) return 'lunch'
    if (h < 17) return 'snack2'
    if (h < 20.5) return 'supper'
    return 'snack3'
}

export const localDateKey = (): string => {
    const d = new Date()
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${y}-${m}-${day}`
}
