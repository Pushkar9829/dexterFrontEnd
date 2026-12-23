// Keeps one broken screen from blanking the whole app: shows a friendly message with "Try again" / "Go home".
import { Component, type ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'

type Props = { children: ReactNode; onHome: () => void }
export class ScreenBoundary extends Component<Props, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  componentDidCatch(error: Error) {
    console.error('[mobile] screen crashed:', error)
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="flex flex-col items-center px-6 py-14 text-center">
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-rose-50 text-rose-500">
          <AlertTriangle size={26} />
        </span>
        <p className="mt-3 text-[16px] font-semibold text-slate-900">This screen could not open</p>
        <p className="mt-1 text-[13px] text-slate-500">Try again. If it keeps happening, call the help desk.</p>
        <div className="mt-5 flex gap-2">
          <button
            type="button"
            onClick={() => this.setState({ error: null })}
            className="h-11 rounded-xl bg-[#1453ca] px-4 text-[14px] font-semibold text-white"
          >
            Try again
          </button>
          <button
            type="button"
            onClick={() => (this.setState({ error: null }), this.props.onHome())}
            className="h-11 rounded-xl border border-slate-200 bg-white px-4 text-[14px] font-semibold text-slate-800"
          >
            Go home
          </button>
        </div>
      </div>
    )
  }
}
