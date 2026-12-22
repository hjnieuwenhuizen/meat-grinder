import { useEffect, type ReactNode } from 'react'
import { svg } from './ui'

const icons = {
    Diary: svg(<path d="M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15" />),
    Compete: svg(<path d="M6 4h12v5a6 6 0 0 1-12 0V4Zm0 2H2q0 6 5 6m11-6h4q0 6-5 6m-5 3v5m-5 1h10" />),
    Reports: svg(<path d="M4 20V9m8 11V4m8 16v-7" />),
    Library: svg(<path d="M4 4v16M9 4v16m5-15 6 14" />),
    Settings: svg(
        <path d="M3 6h5m4 0h9M3 18h10m4 0h4M12 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm5 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z" />,
    ),
}

export function Brand() {
    return (
        <div className="flex items-center text-lg font-bold uppercase tracking-tighter">
            <svg className="mr-2 h-5 w-7 text-grind" fill="currentColor" viewBox="0 0 28 20" aria-hidden="true">
                <path d="M6 0h6L6 20H0zM14 0h6l-4 13h-6zM22 0h6l-6 20h-6z" />
            </svg>
            Meat<span className="text-grind">Grinder</span>
        </div>
    )
}

interface Props<T extends keyof typeof icons> {
    tabs: readonly T[]
    current: T
    onTab: (tab: T) => void
    children: ReactNode
}

export function Navigation<T extends keyof typeof icons>({ tabs, current, onTab, children }: Props<T>) {
    useEffect(() => {
        window.scrollTo(0, 0)
    }, [current])
    return (
        <header className="mb-3 flex items-center justify-between gap-2 border-b border-edge py-4 md:mb-4">
            <h1>
                <Brand />
            </h1>
            <nav
                aria-label="Main"
                className="fixed inset-x-0 bottom-0 z-40 flex justify-evenly border-t border-edge bg-panel pb-[env(safe-area-inset-bottom)] md:static md:gap-1 md:border-none md:bg-transparent md:pb-0"
            >
                {tabs.map((tab) => {
                    const Icon: ReturnType<typeof svg> = icons[tab]
                    return (
                        <button
                            key={tab}
                            type="button"
                            onClick={() => onTab(tab)}
                            aria-current={tab === current ? 'page' : undefined}
                            className="flex flex-1 flex-col items-center gap-1 rounded-xl py-3 text-[11px] font-semibold text-mist hover:text-bone aria-[current=page]:text-grind md:flex-row md:gap-1.5 md:px-2 lg:px-3 md:text-sm md:aria-[current=page]:bg-grind-soft"
                        >
                            <Icon className="size-5 md:hidden lg:block lg:size-4" />
                            {tab}
                        </button>
                    )
                })}
            </nav>
            {children}
        </header>
    )
}
