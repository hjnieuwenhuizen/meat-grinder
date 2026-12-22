import { useEffect, useState } from 'react'
import { useDay } from '../hooks/useData'
import { useExercises, bumpExercises } from '../hooks/useExercises'
import { publishScore, type PublishTargets } from '../hooks/useFamily'
import { useSyncing } from '../hooks/useSync'
import { todayKey } from '../lib/dates'
import { Journal, type JournalProps } from './diary/Journal'

interface TodayProps extends Pick<JournalProps, 'settings' | 'foods' | 'addFood' | 'updateFood' | 'saveSettings'> {
    uid: string
    publish: PublishTargets
}

export default function Today(props: TodayProps) {
    const [date, onDate] = useState(todayKey)
    const syncing = useSyncing()
    const exercises = useExercises()
    // Remount the subscription and open forms together so edits can't cross dates.
    return <LiveDay key={date} {...props} date={date} onDate={onDate} syncing={syncing} exercises={exercises} />
}

function LiveDay({
    uid,
    publish,
    ...props
}: TodayProps & Pick<JournalProps, 'date' | 'onDate' | 'syncing' | 'exercises'>) {
    const { date, settings } = props
    const { day, saveDay, error } = useDay(uid, date)
    useEffect(() => {
        if ((!publish.code && !publish.global) || !day) return
        const timer = setTimeout(() => {
            void publishScore(date).catch(() => console.warn('Score refresh failed'))
        }, 800)
        return () => clearTimeout(timer)
    }, [publish, uid, date, day, settings])

    return (
        <>
            {error && (
                <p role="alert" className="p-4 text-over">
                    {error}
                </p>
            )}
            {day ? (
                <Journal
                    {...props}
                    day={day}
                    saveDay={saveDay}
                    onExercises={(names) => void bumpExercises(uid, names).catch(() => {})}
                />
            ) : (
                !error && (
                    <p role="status" className="p-10 text-center text-mist">
                        Loading diary…
                    </p>
                )
            )}
        </>
    )
}
