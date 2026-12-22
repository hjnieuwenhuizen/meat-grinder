import { useEffect, useId, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react'

export function CopyButton({ text, label = 'Copy for LLM' }: { text: string | (() => string); label?: string }) {
    const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle')
    useEffect(() => {
        if (status === 'idle') return
        const timeout = setTimeout(() => setStatus('idle'), 2500)
        return () => clearTimeout(timeout)
    }, [status])
    return (
        <button
            type="button"
            aria-live="polite"
            onClick={async () => {
                try {
                    await navigator.clipboard.writeText(typeof text === 'function' ? text() : text)
                    setStatus('copied')
                } catch {
                    setStatus('failed')
                }
            }}
            className="flex items-center gap-1.5 rounded-full border border-edge bg-raise px-3 py-1.5 text-xs font-medium text-mist transition hover:border-grind/50 hover:text-bone"
        >
            {status === 'failed' ? (
                'Copy failed'
            ) : status === 'copied' ? (
                <>
                    <Check className="size-3.5 text-grind" /> Copied
                </>
            ) : (
                <>
                    <Clipboard className="size-3.5" /> {label}
                </>
            )}
        </button>
    )
}

const MODAL_SIZES = {
    md: 'max-w-md',
    lg: 'max-w-md sm:max-w-2xl',
    xl: 'max-w-md sm:max-w-4xl',
} as const

export function Modal({
    title,
    onClose,
    children,
    size = 'md',
}: {
    title: string
    onClose: () => void
    children: ReactNode
    size?: keyof typeof MODAL_SIZES
}) {
    const ref = useRef<HTMLDialogElement>(null)
    const titleId = useId()
    useEffect(() => {
        const dialog = ref.current
        if (!dialog) return
        dialog.showModal()
        const field = dialog.querySelector<HTMLElement>('input[data-focus],textarea[autofocus]')
        field?.focus()
        return () => dialog.close()
    }, [])
    return (
        <dialog
            ref={ref}
            aria-labelledby={titleId}
            onCancel={onClose}
            className={`m-0 mx-auto max-h-[80dvh] w-full ${MODAL_SIZES[size]} overflow-y-auto overscroll-contain rounded-b-2xl border border-edge bg-panel p-5 pt-[calc(1.25rem+env(safe-area-inset-top))] text-bone shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-sm sm:my-auto sm:max-h-[88dvh] sm:rounded-2xl sm:p-6`}
        >
            <div className="mb-4 flex items-center justify-between gap-3">
                <h2 id={titleId} className="text-lg font-semibold">
                    {title}
                </h2>
                <button
                    type="button"
                    aria-label="Close"
                    onClick={onClose}
                    className="grid size-11 shrink-0 place-items-center rounded-full text-mist hover:bg-raise hover:text-bone"
                >
                    <X className="size-5" />
                </button>
            </div>
            {children}
        </dialog>
    )
}

export function Field({ label, ...props }: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
    return (
        <label className="block">
            <span className="mb-1 block text-xs font-medium uppercase tracking-wider text-mist">{label}</span>
            <input
                {...props}
                data-focus={props.autoFocus || undefined}
                className="w-full rounded-lg border border-edge bg-ink px-3 py-2 text-bone outline-none transition focus:border-grind/60"
            />
        </label>
    )
}

export const Panel = ({ className = '', children }: { className?: string; children: ReactNode }) => (
    <div className={`rounded-2xl border border-edge bg-panel ${className}`}>{children}</div>
)

export const svg = (path: ReactNode) =>
    function Icon({ className = '' }: { className?: string }) {
        return (
            <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className={className}
            >
                {path}
            </svg>
        )
    }

export const Clipboard = svg(
    <>
        <rect x="8" y="2" width="8" height="4" rx="1" />
        <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
    </>,
)
export const Check = svg(<path d="M20 6 9 17l-5-5" />)
export const X = svg(<path d="M18 6 6 18M6 6l12 12" />)
export const Plus = svg(<path d="M12 5v14M5 12h14" />)
export const Trash = svg(
    <>
        <path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
    </>,
)
export const ChevronLeft = svg(<path d="m15 18-6-6 6-6" />)
export const ChevronRight = svg(<path d="m9 18 6-6-6-6" />)
export const Pencil = svg(<path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />)
export const Pulse = svg(<path d="M2 12h5l3-9 4 18 3-9h5" />)
